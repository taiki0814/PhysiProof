package com.physiproof.runner;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

/** Real Activity/foreground Service lifecycle with memory-only sensor/network fixtures. No API calls. */
@RunWith(AndroidJUnit4.class)
public class RunServiceLifecycleTest {
    private static final String SESSION="00000000-0000-4000-8000-000000000091";
    private final MemoryEnvironment environment=new MemoryEnvironment();
    private final Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();

    @Before public void prepare()throws Exception{
        var automation=InstrumentationRegistry.getInstrumentation().getUiAutomation();
        if(Build.VERSION.SDK_INT>=28){
            automation.grantRuntimePermission(context.getPackageName(),Manifest.permission.ACCESS_COARSE_LOCATION);
            automation.grantRuntimePermission(context.getPackageName(),Manifest.permission.ACCESS_FINE_LOCATION);
        }else{
            shell("pm grant "+context.getPackageName()+" android.permission.ACCESS_COARSE_LOCATION");
            shell("pm grant "+context.getPackageName()+" android.permission.ACCESS_FINE_LOCATION");
        }
        if(Build.VERSION.SDK_INT>=29)automation.grantRuntimePermission(context.getPackageName(),Manifest.permission.ACTIVITY_RECOGNITION);
        if(Build.VERSION.SDK_INT>=33)automation.grantRuntimePermission(context.getPackageName(),Manifest.permission.POST_NOTIFICATIONS);
        main(()->{
            RunService.setEnvironmentForTests(()->environment);
            MainActivity.setInitialPageForTests(RunServiceLifecycleTest::loadFixture);
        });
    }
    @After public void cleanup()throws Exception{
        main(()->{RunService.cancel("");context.stopService(new Intent(context,RunService.class));});
        await(()->snapshot().isNull("session_id"));
        main(()->{RunService.setEnvironmentForTests(null);MainActivity.setInitialPageForTests(null);});
    }

    @Test public void foregroundRunSurvivesStoppedAndRecreatedActivityAndNotificationReturn()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            start(scenario);
            main(()->{environment.service.recordSteps(1000);environment.service.recordSteps(1017);});
            scenario.moveToState(Lifecycle.State.CREATED); // app switch/hidden activity
            addRunningDistance();
            assertEquals(11.1,snapshot().optDouble("distance_m"),0.5);
            assertEquals(2,snapshot().optJSONArray("route").length());
            // The real service Handler continues telemetry and heartbeat with the WebView stopped.
            await(()->environment.paths.contains("heartbeat"));
            await(()->notification().extras.getString(Notification.EXTRA_TEXT).contains("17歩"));
            assertTrue(snapshot().optBoolean("active"));
            assertEquals(17,snapshot().optLong("measured_steps"));
            Notification notification=notification();
            assertTrue(notification.extras.getString(Notification.EXTRA_TITLE).contains("バックグラウンド"));
            assertTrue(notification.extras.getString(Notification.EXTRA_TEXT).contains("17歩"));
            assertNotNull(notification.contentIntent);
            // System UI is the privileged sender for a real user tap. Calling send() from
            // this stopped app is a background launch and does not model that interaction.
            RunnerTestUi.tapRunNotification();
            RunnerTestUi.awaitResumed(scenario);
            scenario.recreate();
            assertTrue(snapshot().optBoolean("active"));
            assertEquals(SESSION,snapshot().optString("session_id"));
            assertEquals(17,snapshot().optLong("measured_steps"));
            assertEquals(1,environment.starts);
            assertEquals(11.1,snapshot().optDouble("distance_m"),0.5);
        }
        // Destruction of the host document must not stop an already-claimed run.
        assertTrue(snapshot().optBoolean("active"));
        double beforeFinish=snapshot().optDouble("distance_m");
        AtomicReference<JSONObject> finished=new AtomicReference<>();
        main(()->RunService.finish(true,finished::set));
        await(()->finished.get()!=null);
        assertFalse(finished.get().optBoolean("active"));
        assertEquals(beforeFinish,finished.get().optDouble("distance_m"),0);
        assertEquals(2,finished.get().optJSONArray("route").length());
        assertTrue(finished.get().optLong("elapsed_seconds")>0);
        assertTrue(finished.get().isNull("error"));
    }

    @Test public void screenOffContinuesOnlineHeartbeatAndStopActionIsTerminal()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            start(scenario);
            shell("input keyevent KEYCODE_SLEEP");
            try{
                addRunningDistance();
                assertEquals(11.1,snapshot().optDouble("distance_m"),0.5);
                await(()->environment.paths.contains("heartbeat"));
                await(()->notification().extras.getString(Notification.EXTRA_TEXT).contains("0.01 km"));
                assertTrue(snapshot().optBoolean("active"));
                Notification notification=notification();
                main(()->{try{notification.actions[0].actionIntent.send();}catch(Exception e){throw new AssertionError(e);}});
                await(()->environment.paths.contains("DELETE"));
                await(()->!snapshot().optBoolean("active"));
            }finally{shell("input keyevent KEYCODE_WAKEUP");shell("wm dismiss-keyguard");}
        }
    }

    @Test public void offlineFailureAndDestroyedServiceCannotResurrectOrReplay()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            start(scenario);
            environment.online=false;
            await(()->snapshot().optBoolean("connection_paused"));
            environment.connectionClockOffset=86000;
            await(()->environment.paths.contains("DELETE"));
            await(()->!snapshot().optBoolean("active"));
            int uploads=environment.telemetry.size();
            environment.online=true;
            scenario.recreate();
            assertFalse(snapshot().optBoolean("active"));
            assertEquals(uploads,environment.telemetry.size());
            assertEquals(1,environment.starts);
        }
    }

    @Test public void temporaryOfflineGapPreservesRunAndExcludesGpsAndSteps()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            start(scenario);
            addRunningDistance();
            main(()->{environment.service.recordSteps(1000);environment.service.recordSteps(1010);});
            double previousDistance=snapshot().optDouble("distance_m");
            assertTrue(previousDistance>0);
            environment.online=false;
            main(()->{
                environment.service.onLocationChanged(fix(36,140,SystemClock.elapsedRealtimeNanos()));
                environment.service.recordSteps(1200);
            });
            assertTrue(snapshot().optBoolean("active"));
            assertTrue(snapshot().optBoolean("connection_paused"));
            assertEquals(10,snapshot().optLong("measured_steps"));
            assertEquals(2,snapshot().optJSONArray("route").length());
            assertFalse(environment.paths.contains("DELETE"));
            environment.online=true;
            await(()->!snapshot().optBoolean("connection_paused"));
            main(()->{
                environment.service.onLocationChanged(fix(35.01,139,SystemClock.elapsedRealtimeNanos()));
                environment.service.recordSteps(1201);
                environment.service.recordSteps(1204);
            });
            assertEquals(previousDistance,snapshot().optDouble("distance_m"),0);
            assertEquals(13,snapshot().optLong("measured_steps"));
            assertEquals(2,snapshot().optJSONArray("route_breaks").optInt(0));
            assertTrue(environment.telemetry.stream().anyMatch(packet->packet.isNull("fix")));

            environment.online=false;
            AtomicReference<JSONObject> finished=new AtomicReference<>();
            main(()->RunService.finish(true,finished::set));
            await(()->snapshot().optBoolean("connection_paused"));
            assertNull(finished.get());
            environment.online=true;
            await(()->finished.get()!=null);
            assertTrue(finished.get().isNull("error"));
            assertEquals(previousDistance,finished.get().optDouble("distance_m"),0);
            assertEquals(2,finished.get().optJSONArray("route_breaks").optInt(0));
            assertFalse(environment.paths.contains("DELETE"));
        }
    }

    @Test public void rejectedAndStalePreviousFixCannotBridgeUnobservedDistance()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            start(scenario);
            main(()->environment.service.onLocationChanged(fix(35,139,SystemClock.elapsedRealtimeNanos()-14_000_000_000L)));
            // Both inputs are fresh when received, but the first expires before the second.
            // 100m / 16s would pass the speed bound unless previous-fix freshness is checked.
            SystemClock.sleep(2100);
            main(()->environment.service.onLocationChanged(fix(35.0009,139,SystemClock.elapsedRealtimeNanos())));
            assertEquals(0,snapshot().optDouble("distance_m"),0);
            assertEquals(0,snapshot().optLong("measured_steps"));
        }
    }

    @Test public void sensorlessBridgeStartsGpsForegroundRunWithNullSteps()throws Exception{
        assumeTrue(context.getSystemService(android.hardware.SensorManager.class).getDefaultSensor(android.hardware.Sensor.TYPE_STEP_COUNTER)==null);
        var provider=WebView.getCurrentWebViewPackage();
        assumeTrue(WebRuntime.supports(provider==null?null:provider.versionName,
            androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER)));
        environment.hasSteps=false;
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            await(()->"true".equals(eval(scenario,"location.pathname==='/__background_fixture' && !!window.PhysiProofMotion")));
            eval(scenario,"window.startReply=null;PhysiProofMotion.onmessage=e=>window.startReply=JSON.parse(e.data);"
                +"PhysiProofMotion.postMessage(JSON.stringify({id:'gps-start',command:'start',session_id:'"+SESSION+"',"
                +"access_token:'0000000000000000000000000000000000000000000000000000000000000000'}));");
            await(()->"true".equals(eval(scenario,"!!window.startReply?.data?.active")));
            assertFalse(snapshot().optBoolean("available"));
            assertTrue(snapshot().optBoolean("background_supported"));
            assertTrue(snapshot().isNull("measured_steps"));
            assertTrue(snapshot().optLong("started_at_ms")>0);
            await(()->findNotification()!=null);
            scenario.moveToState(Lifecycle.State.CREATED);
            await(()->!environment.telemetry.isEmpty());
            JSONObject packet=environment.telemetry.get(0);
            assertEquals("unavailable",packet.optString("source"));
            assertTrue(packet.isNull("steps"));
            assertTrue(notification().extras.getString(Notification.EXTRA_TEXT).contains("歩数未計測"));
        }
    }

    @Test public void hiddenPermissionResultAndCancelledQueuedIntentCannotStartRun()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            AtomicReference<Boolean> result=new AtomicReference<>();
            scenario.onActivity(activity->activity.armRunPermission(SESSION,result::set));
            scenario.moveToState(Lifecycle.State.CREATED);
            main(()->assertEquals(Boolean.FALSE,result.get()));
            scenario.moveToState(Lifecycle.State.RESUMED);
            scenario.onActivity(activity->activity.onRequestPermissionsResult(102,new String[0],new int[0]));
            assertEquals(Boolean.FALSE,result.get());
            scenario.onActivity(activity->{
                int reservation=RunService.prepareStart();
                RunService.abandonStart(reservation);
                activity.startForegroundService(intent(activity,reservation));
            });
            InstrumentationRegistry.getInstrumentation().waitForIdleSync();
            assertFalse(snapshot().optBoolean("active"));
            assertEquals(0,environment.starts);
            assertTrue(environment.paths.isEmpty());
        }
    }

    private void start(ActivityScenario<MainActivity> scenario)throws Exception{
        AtomicReference<JSONObject> reply=new AtomicReference<>();
        scenario.onActivity(activity->{
            int reservation=RunService.prepareStart();assertNotEquals(0,reservation);
            RunService.awaitStart(reservation,reply::set);
            activity.startForegroundService(intent(activity,reservation));
            assertNull("start must await service promotion",reply.get());
        });
        await(()->reply.get()!=null);
        assertTrue(reply.get().optBoolean("active"));
        await(()->findNotification()!=null);
    }
    private static Intent intent(Context context,int reservation){return new Intent(context,RunService.class)
        .putExtra("reservation",reservation).putExtra("session",SESSION).putExtra("token","0000000000000000000000000000000000000000000000000000000000000000").putExtra("fast",true);}
    private Notification notification(){
        Notification value=findNotification();assertNotNull("Missing foreground notification",value);return value;
    }
    private Notification findNotification(){for(var value:context.getSystemService(NotificationManager.class).getActiveNotifications())if(value.getId()==71)return value.getNotification();return null;}
    private static Location fix(double latitude,double longitude,long elapsed){
        Location value=new Location("gps");value.setLatitude(latitude);value.setLongitude(longitude);value.setAccuracy(5);
        value.setElapsedRealtimeNanos(elapsed);value.setTime(System.currentTimeMillis());return value;
    }
    private void addRunningDistance(){
        // Real service processing while WebView is hidden/screen asleep; no actual GPS or network.
        main(()->{
            long now=SystemClock.elapsedRealtimeNanos();
            environment.service.onLocationChanged(fix(35,139,now-4_000_000_000L));
            environment.service.onLocationChanged(fix(35.0001,139,now));
        });
    }
    private static void loadFixture(WebView web){
        WebViewClient original=web.getWebViewClient();
        web.setWebViewClient(new WebViewClient(){
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){original.onPageStarted(view,url,icon);}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){return new WebResourceResponse("text/html","UTF-8",
                new ByteArrayInputStream("<!doctype html><title>Synthetic lifecycle fixture</title>".getBytes(StandardCharsets.UTF_8)));}
        });
        web.loadUrl(AppNavigation.ORIGIN+"/__background_fixture");
    }
    private static JSONObject snapshot(){AtomicReference<JSONObject> value=new AtomicReference<>();main(()->value.set(RunService.snapshot(true)));return value.get();}
    private static String eval(ActivityScenario<MainActivity> scenario,String script){
        CountDownLatch done=new CountDownLatch(1);AtomicReference<String> value=new AtomicReference<>();
        scenario.onActivity(activity->{WebView web=activity.findViewById(android.R.id.content).findViewWithTag("foope-web");
            web.evaluateJavascript(script,result->{value.set(result);done.countDown();});});
        try{assertTrue(done.await(5,TimeUnit.SECONDS));}catch(InterruptedException error){throw new AssertionError(error);}
        return value.get();
    }
    private static void main(Runnable action){InstrumentationRegistry.getInstrumentation().runOnMainSync(action);}
    private static void await(java.util.function.BooleanSupplier condition)throws Exception{
        long deadline=SystemClock.elapsedRealtime()+12000;
        do{if(condition.getAsBoolean())return;SystemClock.sleep(50);}while(SystemClock.elapsedRealtime()<deadline);
        fail("Synthetic lifecycle condition timed out");
    }
    private static void shell(String command)throws Exception{try(var result=InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command)){
        try(var input=new java.io.FileInputStream(result.getFileDescriptor())){byte[] buffer=new byte[1024];while(input.read(buffer)!=-1){}}
    }}
    private static final class MemoryEnvironment implements RunService.TestEnvironment{
        volatile boolean online=true;
        volatile long connectionClockOffset;
        volatile RunService service;
        boolean hasSteps=true;
        int starts;
        final List<String> paths=new CopyOnWriteArrayList<>();
        final List<JSONObject> telemetry=new CopyOnWriteArrayList<>();
        public boolean online(){return online;}
        public long connectionClock(){return SystemClock.elapsedRealtime()+connectionClockOffset;}
        public boolean hasStepCounter(){return hasSteps;}
        public void start(RunService service){this.service=service;starts++;}
        public void stop(){}
        public JSONObject request(String method,String suffix,String body)throws Exception{
            paths.add(method.equals("DELETE")?"DELETE":suffix);
            if(suffix.equals("telemetry"))telemetry.add(new JSONObject(body));
            return new JSONObject().put("measured_steps",0).put("eligible_steps",0);
        }
    }
}
