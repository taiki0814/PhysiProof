package com.physiproof.runner;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.*;
import android.location.*;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.*;
import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.concurrent.*;
import java.util.function.Consumer;
import java.util.function.Supplier;

/** Online-only foreground run. Credentials/GPS stay in memory; no upload queue. */
public final class RunService extends Service implements SensorEventListener,LocationListener {
    private static final String API="https://my-app-backend.24jz0121.workers.dev/api/running/sessions/";
    private static RunService instance;
    private static String lastError=null;
    private static int startGeneration,reservedStart;
    private static Consumer<JSONObject> startReply;
    private static Supplier<TestEnvironment> testFactory;
    /** Instrumentation injects an in-memory transport and sensor source; never enabled by an Intent. */
    interface TestEnvironment {
        boolean online();
        default long connectionClock(){return SystemClock.elapsedRealtime();}
        default boolean hasStepCounter(){return true;}
        void start(RunService service);
        void stop();
        JSONObject request(String method,String suffix,String body)throws Exception;
    }
    static void setEnvironmentForTests(Supplier<TestEnvironment> factory){
        if(!BuildConfig.DEBUG)throw new IllegalStateException();
        testFactory=factory;
    }
    private static final String CANCELLED="計測を終了しました。";
    private static final String OFFLINE="オンライン計測に失敗しました。この走行は後送されません。";
    private static final long RETRY_MS=2500, CONNECTION_LIMIT_MS=85000;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final ExecutorService network=Executors.newSingleThreadExecutor();
    private final StepAccumulator counter=new StepAccumulator();
    private final RunFinish<JSONObject> finishReplies=new RunFinish<>();
    private final ArrayList<double[]> route=new ArrayList<>();
    private final ArrayList<Integer> routeBreaks=new ArrayList<>();
    private String session,token;
    private long sequence=0;
    private boolean finishing=false,posting=false;
    private boolean measuringSteps;
    private volatile boolean shuttingDown=false;
    private long sendInterval=20000;
    private long lastSuccessAt=0;
    private long lastHeartbeatAt, connectionGeneration;
    private long resumeFixNotBeforeNanos;
    private boolean paused;
    private long startedAt=0;
    private long startedAtWallMillis=0;
    private int claimedReservation;
    private TestEnvironment testEnvironment;
    private Location fix,routeFix;
    private JSONObject summary;
    private SensorManager sensors;
    private LocationManager locations;
    private PowerManager.WakeLock cpuLock;
    private ConnectivityManager connectivity;
    private final RunNetwork<Network> runNetwork=new RunNetwork<>();
    private boolean watchingNetwork;
    private final Runnable finishRetry=this::finishWhenReady;
    private double distance=0;
    private final Runnable notificationTick=new Runnable(){public void run(){
        if(finishing||shuttingDown)return;
        updateNotification();
        handler.postDelayed(this,5000);
    }};
    private final Runnable tick=new Runnable(){public void run(){
        if(finishing||shuttingDown)return;
        holdCpu();
        send(false);
        if(!shuttingDown){handler.removeCallbacks(this);handler.postDelayed(this,paused?RETRY_MS:sendInterval);}
    }};
    private final ConnectivityManager.NetworkCallback networkCallback=new ConnectivityManager.NetworkCallback(){
        @Override public void onAvailable(Network network){
            connectionChanged(currentTransport()!=null);
        }
        @Override public void onCapabilitiesChanged(Network network,NetworkCapabilities capabilities){
            // Callback data identifies a loss on the current network. A stale event for the
            // previous network is harmless when the actual replacement is already validated.
            connectionChanged(runNetwork.capabilitiesChanged(network,validated(capabilities),validatedDefault())!=null);
        }
        @Override public void onLost(Network network){
            connectionChanged(runNetwork.lost(network,validatedDefault())!=null);
        }
    };

    public static synchronized JSONObject snapshot(boolean available){
        JSONObject out=new JSONObject();
        try{
            RunService current=instance;
            JSONArray points=new JSONArray();
            if(current!=null)for(double[] point:current.route)points.put(new JSONArray().put(point[0]).put(point[1]));
            out.put("available",current==null?available:current.measuringSteps).put("background_supported",true).put("active",current!=null&&!current.finishing)
                .put("session_id",current==null||current.session==null?JSONObject.NULL:current.session)
                .put("summary",current==null||current.summary==null?JSONObject.NULL:current.summary).put("error",lastError==null?JSONObject.NULL:lastError)
                .put("route",points).put("distance_m",current==null?0:current.distance)
                .put("route_breaks",current==null?new JSONArray():new JSONArray(current.routeBreaks))
                .put("connection_paused",current!=null&&current.paused)
                .put("elapsed_seconds",current==null?0:current.elapsedMillis()/1000)
                .put("started_at_ms",current==null?JSONObject.NULL:current.startedAtWallMillis)
                .put("measured_steps",current==null||!current.measuringSteps?JSONObject.NULL:current.counter.total());
        }catch(JSONException ignored){}
        return out;
    }
    public static synchronized void finish(boolean available,Consumer<JSONObject> done){
        RunService current=instance;
        if(current==null){done.accept(snapshot(available));return;}
        current.finishReplies.subscribe(done);
        if(current.finishing)return;
        current.finishing=true;current.removeSensors();current.handler.removeCallbacks(current.tick);
        current.handler.removeCallbacks(current.notificationTick);
        current.finishWhenReady();
    }
    private void finishWhenReady(){
        if(shuttingDown)return;
        long delay=1600-(SystemClock.elapsedRealtime()-lastSuccessAt);
        if(posting||delay>0){handler.removeCallbacks(finishRetry);handler.postDelayed(finishRetry,Math.max(200,delay));return;}
        send(true);
    }
    static synchronized void cancel(String session){
        if(session==null)return;
        if(session.isEmpty()&&reservedStart!=0)abandonStart(reservedStart);
        if(instance!=null&&(session.isEmpty()||session.equals(instance.session)))instance.fail(CANCELLED);
    }
    static synchronized int prepareStart(){
        if(instance!=null||reservedStart!=0)return 0;
        lastError=null;
        if(++startGeneration==0)++startGeneration;
        return reservedStart=startGeneration;
    }
    static synchronized void abandonStart(int reservation){
        abandonStart(reservation,CANCELLED);
    }
    static synchronized void abandonStart(int reservation,String message){
        if(reservation!=0&&reservedStart==reservation){
            reservedStart=0;lastError=message;
            Consumer<JSONObject> reply=startReply;startReply=null;
            if(reply!=null)reply.accept(snapshot(true));
        }
    }
    static synchronized void awaitStart(int reservation,Consumer<JSONObject> reply){
        if(reservation==0||reservedStart!=reservation)throw new IllegalStateException();
        startReply=reply;
    }
    private void replyStarted(){
        Consumer<JSONObject> reply;
        synchronized(RunService.class){reply=startReply;startReply=null;claimedReservation=0;}
        if(reply!=null)reply.accept(snapshot(true));
    }
    static synchronized boolean claimStart(int reservation){
        if(reservation==0||reservedStart!=reservation)return false;
        reservedStart=0;
        return true;
    }
    @Override public void onCreate(){
        super.onCreate();sensors=(SensorManager)getSystemService(SENSOR_SERVICE);locations=(LocationManager)getSystemService(LOCATION_SERVICE);
        if(BuildConfig.DEBUG&&testFactory!=null)testEnvironment=testFactory.get();
        connectivity=getSystemService(ConnectivityManager.class);
        cpuLock=((PowerManager)getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"PhysiProof:RunService");
        cpuLock.setReferenceCounted(false);
        NotificationManager manager=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
        manager.createNotificationChannel(new NotificationChannel("run","ランニング計測",NotificationManager.IMPORTANCE_LOW));
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null){stopSelf();return START_NOT_STICKY;}
        if("stop".equals(intent.getAction())){
            cancel(intent.getStringExtra("session"));
            if(instance==null&&reservedStart==0)stopSelf(startId);
            return START_NOT_STICKY;
        }
        if(instance!=null){if(shuttingDown)rejectStart(startId);return START_NOT_STICKY;}
        claimedReservation=intent.getIntExtra("reservation",0);
        if(!claimStart(claimedReservation)){rejectStart(startId);return START_NOT_STICKY;}
        session=intent.getStringExtra("session");token=intent.getStringExtra("token");lastError=null;
        sendInterval=intent.getBooleanExtra("fast",false)?4000:20000;
        startedAt=SystemClock.elapsedRealtime();
        lastHeartbeatAt=connectionClock();
        startedAtWallMillis=System.currentTimeMillis();
        Sensor sensor=sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        measuringSteps=testEnvironment==null?sensor!=null:testEnvironment.hasStepCounter();
        instance=this;
        try {
            if(Build.VERSION.SDK_INT>=29)startForeground(71,notification(),ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(71,notification());
        }
        catch(RuntimeException error){fail("計測通知を開始できません。アプリを開き、位置情報と通知の設定を確認して再試行してください。");return START_NOT_STICKY;}
        if(!watchDefaultNetwork()){fail(OFFLINE);return START_NOT_STICKY;}
        try{
            if(testEnvironment!=null)testEnvironment.start(this);
            else {
                if(measuringSteps&&!sensors.registerListener(this,sensor,SensorManager.SENSOR_DELAY_NORMAL)){fail("歩数センサーを開始できません。");return START_NOT_STICKY;}
                if(locations.isProviderEnabled(LocationManager.GPS_PROVIDER))locations.requestLocationUpdates(LocationManager.GPS_PROVIDER,3000,0,this,Looper.getMainLooper());
                if(locations.isProviderEnabled(LocationManager.NETWORK_PROVIDER))locations.requestLocationUpdates(LocationManager.NETWORK_PROVIDER,5000,0,this,Looper.getMainLooper());
            }
            holdCpu();
            handler.postDelayed(tick,2000);
            handler.post(notificationTick);
            replyStarted();
        }catch(RuntimeException error){fail("位置情報・身体活動の許可が必要です。");}
        return START_NOT_STICKY;
    }
    private void rejectStart(int startId){
        // Android can retain the foreground deadline even after stopSelf(). Complete that
        // OS handshake for a cancelled queued intent, without claiming it or starting inputs.
        Notification cancelled=new Notification.Builder(this,"run").setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("foope：計測の開始を中止しました").setContentText("アプリを開いて計測を開始してください。")
            .setOnlyAlertOnce(true).setOngoing(true).build();
        try{
            if(Build.VERSION.SDK_INT>=29)startForeground(71,cancelled,ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(71,cancelled);
        }catch(RuntimeException ignored){/* Permissions may have been revoked after launch. */}
        stopForeground(STOP_FOREGROUND_REMOVE);stopSelf(startId);
    }
    private long elapsedMillis(){return Math.max(0,SystemClock.elapsedRealtime()-startedAt);}
    private Notification notification(){
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,RunService.class).setAction("stop").putExtra("session",session),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent open=PendingIntent.getActivity(this,2,new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder builder=new Notification.Builder(this,"run").setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(paused?"foope：接続を再確認中":"foope：バックグラウンドで記録中")
            .setContentText(RunNotification.progress(elapsedMillis(),distance,measuringSteps?counter.total():null))
            .setStyle(new Notification.BigTextStyle().bigText(RunNotification.progress(elapsedMillis(),distance,measuringSteps?counter.total():null)+"\n通信が戻るまで位置と歩数の加算を停止します。"))
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setLocalOnly(true)
            .setWhen(System.currentTimeMillis()-elapsedMillis()).setUsesChronometer(true)
            .addAction(new Notification.Action.Builder(null,"中止",stop).build());
        if(Build.VERSION.SDK_INT>=31)builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return builder.build();
    }
    private void updateNotification(){((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).notify(71,notification());}
    void recordSteps(long value){if(!measuringSteps||finishing||shuttingDown||!acceptInput())return;try{counter.accept(value);}catch(IllegalStateException error){fail(error.getMessage());}}
    @Override public void onSensorChanged(SensorEvent event){recordSteps((long)event.values[0]);}
    @Override public void onAccuracyChanged(Sensor sensor,int accuracy){}
    @Override public void onLocationChanged(Location location){
        if(finishing||shuttingDown||!acceptInput()||location.getElapsedRealtimeNanos()<resumeFixNotBeforeNanos)return;
        if(!usable(location)){fix=null;routeFix=null;return;}
        fix=new Location(location);
        // A fresh fix after an outage cannot claim displacement across the unobserved gap.
        if(routeFix!=null&&!usable(routeFix))routeFix=null;
        if(routeFix!=null){
            float metres=routeFix.distanceTo(location);
            double seconds=(location.getElapsedRealtimeNanos()-routeFix.getElapsedRealtimeNanos())/1e9;
            if(seconds<=0||metres<2||metres/seconds>7)return;
            distance+=metres;
        }
        if(route.size()>=20000){fail("計測できる時間を超えました。一度終了して新しい走行を開始してください。");return;}
        if(routeFix==null&&!route.isEmpty())routeBreaks.add(route.size());
        route.add(new double[]{location.getLatitude(),location.getLongitude()});routeFix=new Location(location);
    }
    private boolean usable(Location location){
        return RunLocation.usable(Build.VERSION.SDK_INT>=31?location.isMock():location.isFromMockProvider(),
            location.hasAccuracy(),location.getAccuracy(),location.getLatitude(),location.getLongitude(),
            location.getElapsedRealtimeNanos(),SystemClock.elapsedRealtimeNanos());
    }
    private static boolean validated(NetworkCapabilities capabilities){
        return capabilities!=null&&capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            &&capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }
    private boolean watchDefaultNetwork(){
        if(testEnvironment!=null)return testEnvironment.online();
        try{
            if(currentTransport()==null)return false;
            connectivity.registerDefaultNetworkCallback(networkCallback,handler);
            watchingNetwork=true;
            return currentTransport()!=null;
        }catch(RuntimeException error){return false;}
    }
    private Network validatedDefault(){
        Network current=connectivity.getActiveNetwork();
        if(current==null)return null;
        NetworkCapabilities capabilities=connectivity.getNetworkCapabilities(current);
        Network latest=connectivity.getActiveNetwork();
        if(latest==null)return null;
        if(!latest.equals(current))capabilities=connectivity.getNetworkCapabilities(latest);
        return validated(capabilities)?latest:null;
    }
    private Network currentTransport(){
        return runNetwork.observe(validatedDefault());
    }
    private boolean online(){return testEnvironment==null?currentTransport()!=null:testEnvironment.online();}
    private long connectionClock(){return testEnvironment==null?SystemClock.elapsedRealtime():testEnvironment.connectionClock();}
    private boolean acceptInput(){
        if(!online())connectionChanged(false);
        return !paused&&!shuttingDown;
    }
    private void connectionChanged(boolean online){
        if(shuttingDown)return;
        if(!online&&!paused){
            paused=true;connectionGeneration++;fix=null;routeFix=null;counter.resetBaseline();
            updateNotification();
            scheduleRecovery();
        }else if(!online&&finishing&&connectionClock()-lastHeartbeatAt>=CONNECTION_LIMIT_MS){
            fail(OFFLINE);
        }
    }
    private void scheduleRecovery(){
        if(shuttingDown)return;
        if(connectionClock()-lastHeartbeatAt>=CONNECTION_LIMIT_MS){fail(OFFLINE);return;}
        if(finishing){handler.removeCallbacks(finishRetry);handler.postDelayed(finishRetry,RETRY_MS);}
        else {handler.removeCallbacks(tick);handler.postDelayed(tick,RETRY_MS);}
    }
    private void stopWatchingNetwork(){
        if(!watchingNetwork)return;
        watchingNetwork=false;
        connectivity.unregisterNetworkCallback(networkCallback);
    }
    private void send(boolean finalPacket){
        if(shuttingDown)return;
        if(posting&&!finalPacket)return;
        if(paused&&connectionClock()-lastHeartbeatAt>=CONNECTION_LIMIT_MS){fail(OFFLINE);return;}
        if(!online()){
            boolean wasPaused=paused;
            connectionChanged(false);
            if(wasPaused&&finalPacket)scheduleRecovery();
            return;
        }
        final long generation=connectionGeneration;
        JSONObject packet=new JSONObject();
        try{
            packet.put("sequence",sequence++).put("recorded_at_ms",System.currentTimeMillis())
                .put("source",measuringSteps?"android_step_counter":"unavailable").put("steps",measuringSteps?counter.total():JSONObject.NULL);
            if(fix==null||!usable(fix))packet.put("fix",JSONObject.NULL);
            else packet.put("fix",new JSONObject().put("latitude",fix.getLatitude()).put("longitude",fix.getLongitude()).put("accuracy_m",fix.getAccuracy())
                .put("captured_at_ms",System.currentTimeMillis()-(SystemClock.elapsedRealtimeNanos()-fix.getElapsedRealtimeNanos())/1000000)
                .put("mocked",Build.VERSION.SDK_INT>=31?fix.isMock():fix.isFromMockProvider()));
        }catch(JSONException error){fail("計測値を作成できませんでした。");return;}
        posting=true;
        network.execute(()->{
            if(shuttingDown)return;
            try{
                JSONObject value=request("POST","telemetry",packet.toString());
                if(!shuttingDown)request("POST","heartbeat","{}");
                handler.post(()->{
                    if(shuttingDown)return;
                    posting=false;
                    if(generation!=connectionGeneration||!online()){
                        connectionChanged(false);scheduleRecovery();return;
                    }
                    if(paused)resumeFixNotBeforeNanos=SystemClock.elapsedRealtimeNanos();
                    paused=false;summary=value;lastSuccessAt=SystemClock.elapsedRealtime();lastHeartbeatAt=connectionClock();
                    if(!finalPacket&&!finishing)updateNotification();
                    if(finalPacket){
                        shuttingDown=true;
                        finishReplies.resolve(snapshot(true));
                        shutdown();
                    }
                });
            }catch(Exception error){handler.post(()->{
                posting=false;
                if(shuttingDown)return;
                if(!paused)connectionChanged(false);else scheduleRecovery();
            });}
        });
    }
    private JSONObject request(String method,String suffix,String body)throws Exception{
        boolean deleting=method.equals("DELETE");
        if(!deleting&&shuttingDown)throw new IOException("Run stopped");
        if(testEnvironment!=null)return testEnvironment.request(method,suffix,body);
        // Select the validated default separately for telemetry, heartbeat, and final telemetry.
        Network transport=deleting?null:currentTransport();
        if(!deleting&&transport==null)throw new IOException("Run stopped");
        URL url=new URL(API+session+(suffix.isEmpty()?"":"/"+suffix));
        HttpURLConnection connection=(HttpURLConnection)(deleting?url.openConnection():transport.openConnection(url));
        connection.setInstanceFollowRedirects(false);connection.setRequestMethod(method);connection.setConnectTimeout(10000);connection.setReadTimeout(10000);
        connection.setRequestProperty("Authorization","Bearer "+token);connection.setRequestProperty("Content-Type","application/json");
        try{
            if(!deleting){
                byte[] bytes=body.getBytes(StandardCharsets.UTF_8);
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bytes.length);
                try(OutputStream stream=connection.getOutputStream()){
                    if(shuttingDown||currentTransport()==null)throw new IOException("Run stopped");
                    stream.write(bytes);
                }
            }
            if(connection.getResponseCode()<200||connection.getResponseCode()>=300)throw new IOException("Run request rejected");
            try(InputStream input=connection.getInputStream();ByteArrayOutputStream output=new ByteArrayOutputStream()){
                byte[] buffer=new byte[4096];int size;while((size=input.read(buffer))!=-1){output.write(buffer,0,size);if(output.size()>65536)throw new IOException("Oversized response");}
                return new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
            }
        }finally{connection.disconnect();}
    }
    private void removeSensors(){if(testEnvironment!=null){testEnvironment.stop();return;}sensors.unregisterListener(this);try{locations.removeUpdates(this);}catch(SecurityException ignored){}}
    // Bounded, foreground-run-only lease; never exempt the app from battery controls.
    private void holdCpu(){cpuLock.acquire(60000);}
    private void releaseCpu(){if(cpuLock!=null&&cpuLock.isHeld())cpuLock.release();}
    private void fail(String message){
        if(instance!=this||shuttingDown)return;
        shuttingDown=true;
        lastError=message;finishing=true;removeSensors();releaseCpu();stopWatchingNetwork();handler.removeCallbacksAndMessages(null);
        if(claimedReservation!=0)replyStarted();
        finishReplies.resolve(snapshot(true));
        stopForeground(STOP_FOREGROUND_REMOVE);
        network.execute(()->{try{request("DELETE","","");}catch(Exception ignored){}handler.post(this::shutdown);});
    }
    private void shutdown(){
        removeSensors();releaseCpu();stopWatchingNetwork();handler.removeCallbacksAndMessages(null);route.clear();fix=null;routeFix=null;
        token=null;session=null;network.shutdown();stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    @Override public void onDestroy(){
        if(instance==this){
            if(!shuttingDown)lastError="計測サービスが終了しました。走行を再開してください。";
            shuttingDown=true;
            finishing=true;
            if(claimedReservation!=0)replyStarted();
            finishReplies.resolve(snapshot(true));
            instance=null;
        }
        removeSensors();releaseCpu();stopWatchingNetwork();handler.removeCallbacksAndMessages(null);
        token=null;route.clear();network.shutdownNow();super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onProviderEnabled(String provider){}
    @Override public void onProviderDisabled(String provider){}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}
}
