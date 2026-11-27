package com.physiproof.runner;

import android.app.*;
import android.content.Intent;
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

/** Online-only foreground run. Credentials/GPS stay in memory; no upload queue. */
public final class RunService extends Service implements SensorEventListener,LocationListener {
    private static final String API="https://my-app-backend.24jz0121.workers.dev/api/running/sessions/";
    private static RunService instance;
    private static String lastError=null;
    private static int startGeneration,reservedStart;
    private static final String CANCELLED="計測を終了しました。";
    private static final String OFFLINE="オンライン計測に失敗しました。この走行は後送されません。";
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final ExecutorService network=Executors.newSingleThreadExecutor();
    private final StepAccumulator counter=new StepAccumulator();
    private final RunFinish<JSONObject> finishReplies=new RunFinish<>();
    private final ArrayList<double[]> route=new ArrayList<>();
    private String session,token;
    private long sequence=0;
    private boolean finishing=false,posting=false;
    private volatile boolean shuttingDown=false;
    private long sendInterval=20000;
    private long lastSuccessAt=0;
    private Location fix,routeFix;
    private JSONObject summary;
    private SensorManager sensors;
    private LocationManager locations;
    private PowerManager.WakeLock cpuLock;
    private ConnectivityManager connectivity;
    private final RunNetwork<Network> runNetwork=new RunNetwork<>();
    private boolean watchingNetwork;
    private double distance=0;
    private final Runnable tick=new Runnable(){public void run(){
        if(finishing||shuttingDown)return;
        holdCpu();
        send(false);
        if(!shuttingDown)handler.postDelayed(this,sendInterval);
    }};
    private final ConnectivityManager.NetworkCallback networkCallback=new ConnectivityManager.NetworkCallback(){
        @Override public void onAvailable(Network network){
            if(currentTransport()==null)fail(OFFLINE);
        }
        @Override public void onCapabilitiesChanged(Network network,NetworkCapabilities capabilities){
            // Callback data identifies a loss on the current network. A stale event for the
            // previous network is harmless when the actual replacement is already validated.
            if(runNetwork.capabilitiesChanged(network,validated(capabilities),validatedDefault())==null)fail(OFFLINE);
        }
        @Override public void onLost(Network network){
            if(runNetwork.lost(network,validatedDefault())==null)fail(OFFLINE);
        }
    };

    public static synchronized JSONObject snapshot(boolean available){
        JSONObject out=new JSONObject();
        try{
            RunService current=instance;
            JSONArray points=new JSONArray();
            if(current!=null)for(double[] point:current.route)points.put(new JSONArray().put(point[0]).put(point[1]));
            out.put("available",available).put("active",current!=null&&!current.finishing)
                .put("session_id",current==null||current.session==null?JSONObject.NULL:current.session)
                .put("summary",current==null||current.summary==null?JSONObject.NULL:current.summary).put("error",lastError==null?JSONObject.NULL:lastError)
                .put("route",points).put("distance_m",current==null?0:current.distance);
        }catch(JSONException ignored){}
        return out;
    }
    public static synchronized void finish(boolean available,Consumer<JSONObject> done){
        RunService current=instance;
        if(current==null){done.accept(snapshot(available));return;}
        current.finishReplies.subscribe(done);
        if(current.finishing)return;
        current.finishing=true;current.removeSensors();current.handler.removeCallbacks(current.tick);
        current.finishWhenReady();
    }
    private void finishWhenReady(){
        if(shuttingDown)return;
        long delay=1600-(SystemClock.elapsedRealtime()-lastSuccessAt);
        if(posting||delay>0){handler.postDelayed(this::finishWhenReady,Math.max(200,delay));return;}
        send(true);
    }
    static synchronized void cancel(String session){
        if(session==null)return;
        if(session.isEmpty()&&reservedStart!=0){reservedStart=0;lastError=CANCELLED;}
        if(instance!=null&&(session.isEmpty()||session.equals(instance.session)))instance.fail(CANCELLED);
    }
    static synchronized int prepareStart(){
        if(instance!=null||reservedStart!=0)return 0;
        lastError=null;
        if(++startGeneration==0)++startGeneration;
        return reservedStart=startGeneration;
    }
    static synchronized void abandonStart(int reservation){
        if(reservation!=0&&reservedStart==reservation){reservedStart=0;lastError=CANCELLED;}
    }
    static synchronized boolean claimStart(int reservation){
        if(reservation==0||reservedStart!=reservation)return false;
        reservedStart=0;
        return true;
    }
    @Override public void onCreate(){
        super.onCreate();sensors=(SensorManager)getSystemService(SENSOR_SERVICE);locations=(LocationManager)getSystemService(LOCATION_SERVICE);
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
        if(instance!=null)return START_NOT_STICKY;
        if(!claimStart(intent.getIntExtra("reservation",0))){stopSelf(startId);return START_NOT_STICKY;}
        session=intent.getStringExtra("session");token=intent.getStringExtra("token");lastError=null;
        sendInterval=intent.getBooleanExtra("fast",false)?4000:20000;
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,RunService.class).setAction("stop").putExtra("session",session),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent open=PendingIntent.getActivity(this,2,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        instance=this;
        try {startForeground(71,new Notification.Builder(this,"run").setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("foope：計測中")
          .setContentText("実測歩数と位置情報を確認中。通信が途切れると記録を停止します。").setContentIntent(open).setOngoing(true)
          .addAction(new Notification.Action.Builder(null,"中止",stop).build()).build());}
        catch(RuntimeException error){fail("計測通知を開始できません。アプリを開き、位置情報と通知の設定を確認して再試行してください。");return START_NOT_STICKY;}
        Sensor sensor=sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if(sensor==null){fail("歩数センサーが利用できません。");return START_NOT_STICKY;}
        if(!watchDefaultNetwork()){fail(OFFLINE);return START_NOT_STICKY;}
        try{
            if(!sensors.registerListener(this,sensor,SensorManager.SENSOR_DELAY_NORMAL)){fail("歩数センサーを開始できません。");return START_NOT_STICKY;}
            if(locations.isProviderEnabled(LocationManager.GPS_PROVIDER))locations.requestLocationUpdates(LocationManager.GPS_PROVIDER,3000,0,this,Looper.getMainLooper());
            if(locations.isProviderEnabled(LocationManager.NETWORK_PROVIDER))locations.requestLocationUpdates(LocationManager.NETWORK_PROVIDER,5000,0,this,Looper.getMainLooper());
            holdCpu();
            handler.postDelayed(tick,2000);
        }catch(SecurityException error){fail("位置情報・身体活動の許可が必要です。");}
        return START_NOT_STICKY;
    }
    @Override public void onSensorChanged(SensorEvent event){if(finishing||shuttingDown)return;try{counter.accept((long)event.values[0]);}catch(IllegalStateException error){fail(error.getMessage());}}
    @Override public void onAccuracyChanged(Sensor sensor,int accuracy){}
    @Override public void onLocationChanged(Location location){
        if(finishing||shuttingDown)return;
        fix=new Location(location);
        boolean mocked=Build.VERSION.SDK_INT>=31?location.isMock():location.isFromMockProvider();
        long age=SystemClock.elapsedRealtimeNanos()-location.getElapsedRealtimeNanos();
        if(mocked||!location.hasAccuracy()||location.getAccuracy()>30||age<0||age>15000000000L)return;
        if(routeFix!=null){
            float metres=routeFix.distanceTo(location);
            double seconds=(location.getElapsedRealtimeNanos()-routeFix.getElapsedRealtimeNanos())/1e9;
            if(seconds<=0||metres<2||metres/seconds>7)return;
            distance+=metres;
        }
        if(route.size()>=20000){fail("計測できる時間を超えました。一度終了して新しい走行を開始してください。");return;}
        route.add(new double[]{location.getLatitude(),location.getLongitude()});routeFix=new Location(location);
    }
    private static boolean validated(NetworkCapabilities capabilities){
        return capabilities!=null&&capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            &&capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }
    private boolean watchDefaultNetwork(){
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
    private void stopWatchingNetwork(){
        if(!watchingNetwork)return;
        watchingNetwork=false;
        connectivity.unregisterNetworkCallback(networkCallback);
    }
    private void send(boolean finalPacket){
        if(shuttingDown)return;
        if(posting&&!finalPacket)return;
        if(currentTransport()==null){fail(OFFLINE);return;}
        JSONObject packet=new JSONObject();
        try{
            packet.put("sequence",sequence++).put("recorded_at_ms",System.currentTimeMillis()).put("source","android_step_counter").put("steps",counter.total());
            if(fix==null)packet.put("fix",JSONObject.NULL);
            else packet.put("fix",new JSONObject().put("latitude",fix.getLatitude()).put("longitude",fix.getLongitude()).put("accuracy_m",fix.getAccuracy())
                .put("captured_at_ms",System.currentTimeMillis()-(SystemClock.elapsedRealtimeNanos()-fix.getElapsedRealtimeNanos())/1000000)
                .put("mocked",Build.VERSION.SDK_INT>=31?fix.isMock():fix.isFromMockProvider()));
        }catch(JSONException error){fail("計測値を作成できませんでした。");return;}
        posting=true;
        network.execute(()->{
            if(shuttingDown)return;
            try{
                JSONObject value=request("POST","telemetry",packet.toString());
                if(!finalPacket&&!shuttingDown)request("POST","heartbeat","{}");
                handler.post(()->{
                    if(shuttingDown)return;
                    if(currentTransport()==null){fail(OFFLINE);return;}
                    posting=false;summary=value;lastSuccessAt=SystemClock.elapsedRealtime();
                    if(finalPacket){
                        shuttingDown=true;
                        finishReplies.resolve(snapshot(true));
                        shutdown();
                    }
                });
            }catch(Exception error){handler.post(()->fail(OFFLINE));}
        });
    }
    private JSONObject request(String method,String suffix,String body)throws Exception{
        boolean deleting=method.equals("DELETE");
        if(!deleting&&shuttingDown)throw new IOException("Run stopped");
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
    private void removeSensors(){sensors.unregisterListener(this);try{locations.removeUpdates(this);}catch(SecurityException ignored){}}
    // Bounded, foreground-run-only lease; never exempt the app from battery controls.
    private void holdCpu(){cpuLock.acquire(60000);}
    private void releaseCpu(){if(cpuLock!=null&&cpuLock.isHeld())cpuLock.release();}
    private void fail(String message){
        if(instance!=this||shuttingDown)return;
        shuttingDown=true;
        lastError=message;finishing=true;removeSensors();releaseCpu();stopWatchingNetwork();handler.removeCallbacksAndMessages(null);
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
