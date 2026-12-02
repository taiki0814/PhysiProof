package com.physiproof.runner;

import android.Manifest;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebViewClient;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayInputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Actual local notification UI/preferences, synthetic token provider, no Firebase or Foope requests. */
@RunWith(AndroidJUnit4.class)
public class PushNotificationsTest {
    private static final String BINDING="00000000-0000-4000-8000-000000000071";
    private static final String OTHER="00000000-0000-4000-8000-000000000072";
    private static final String BATTLE="00000000-0000-4000-8000-000000000073";
    private static final String NOTICE="00000000-0000-4000-8000-000000000074";
    private final Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final PushNotifications push=new PushNotifications(context);
    private final AtomicInteger tokenReads=new AtomicInteger();
    @Before public void prepare(){
        if(Build.VERSION.SDK_INT>=33)InstrumentationRegistry.getInstrumentation().getUiAutomation()
            .grantRuntimePermission(context.getPackageName(),Manifest.permission.POST_NOTIFICATIONS);
        main(()->{
            push.clear();preferences().edit().clear().commit();
            PushNotifications.setTokenProviderForTests(done->{tokenReads.incrementAndGet();done.accept("synthetic-fcm-token");});
            MainActivity.setInitialPageForTests(web->{
                web.setWebViewClient(new WebViewClient(){
                    @Override public WebResourceResponse shouldInterceptRequest(android.webkit.WebView view,WebResourceRequest request){
                        return new WebResourceResponse("text/html","UTF-8",new ByteArrayInputStream(new byte[0]));
                    }
                });web.loadUrl(AppNavigation.ORIGIN+"/__push_fixture");
            });
        });
    }
    @After public void cleanup(){main(()->{
        push.clear();context.getSystemService(NotificationManager.class).cancel(900);
        preferences().edit().clear().commit();
        PushNotifications.setTokenProviderForTests(null);MainActivity.setInitialPageForTests(null);
    });}
    @Test public void declinedFirstPromptPersistsAndDoesNotReadTokenOrNag(){
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            AtomicInteger requests=new AtomicInteger();
            scenario.onActivity(activity->{
                AlertDialog dialog=push.firstPrompt(activity,requests::incrementAndGet);
                assertNotNull(dialog);
                dialog.getButton(AlertDialog.BUTTON_NEGATIVE).performClick();
            });
            // AlertDialog posts its button listener through a Handler, even for performClick().
            long until=android.os.SystemClock.elapsedRealtime()+3000;
            while(!push.permission().equals("denied")&&android.os.SystemClock.elapsedRealtime()<until)android.os.SystemClock.sleep(25);
            scenario.onActivity(activity->{
                assertFalse(new PushNotifications(context).needsFirstPrompt());
                assertNull(push.firstPrompt(activity,requests::incrementAndGet));
                push.status(state->{assertEquals("denied",state.optString("permission"));assertTrue(state.isNull("token"));});
                assertEquals(0,requests.get());assertEquals(0,tokenReads.get());
            });
        }
    }
    @Test public void statusRetrievesTokenOnlyAfterExplicitConsent(){main(()->{
        push.status(state->{assertEquals("not_requested",state.optString("permission"));assertTrue(state.isNull("token"));});
        assertEquals(0,tokenReads.get());
        push.accept();
        push.status(state->{assertTrue(state.optBoolean("supported"));assertEquals("granted",state.optString("permission"));assertEquals("synthetic-fcm-token",state.optString("token"));});
        assertEquals(1,tokenReads.get());
    });}
    @Test public void validBindingShowsFixedTextAndDismissedReplayStaysDismissed(){main(()->{
        push.accept();push.bind(BINDING);
        push.receive(payload(OTHER));assertEquals(0,pushCount());
        Map<String,String> malformed=payload(BINDING);malformed.put("battle_id","https://foreign.invalid/");
        push.receive(malformed);assertEquals(0,pushCount());
        push.receive(payload(BINDING));awaitPushCount(1);
        Notification shown=pushNotification();
        assertEquals("foope：対戦の招待",shown.extras.getString(Notification.EXTRA_TITLE));
        assertEquals("アプリを開いて招待内容を確認してください。",shown.extras.getString(Notification.EXTRA_TEXT));
        context.getSystemService(NotificationManager.class).cancel("foope-push:"+NOTICE,0);
        awaitPushCount(0);
        new PushNotifications(context).receive(payload(BINDING));assertEquals(0,pushCount());
    });}
    @Test public void accountClearInvalidatesPendingTokenAndPreservesRunNotification(){main(()->{
        push.accept();push.bind(BINDING);push.receive(payload(BINDING));
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("run","計測",NotificationManager.IMPORTANCE_LOW));
        manager.notify(900,new Notification.Builder(context,"run").setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Synthetic run").build());
        awaitNotification(900);
        AtomicReference<Consumer<String>> tokenReply=new AtomicReference<>();
        AtomicReference<JSONObject> state=new AtomicReference<>();
        PushNotifications.setTokenProviderForTests(tokenReply::set);
        push.status(state::set);assertNull(state.get());
        push.clear();tokenReply.get().accept("stale-token");
        assertTrue(state.get().isNull("token"));awaitPushCount(0);
        assertFalse(preferences().contains("binding_id"));assertFalse(preferences().contains("seen_ids"));
        boolean runRetained=false;for(var active:manager.getActiveNotifications())if(active.getId()==900)runRetained=true;
        assertTrue(runRetained);
        new PushNotifications(context).receive(payload(BINDING));assertEquals(0,pushCount());
        push.bind(OTHER);push.receive(payload(BINDING));assertEquals(0,pushCount());
    });}
    @Test public void immediateClearCancelsAnAlertStillQueuedInSystemServer(){
        main(()->{push.accept();push.bind(BINDING);push.receive(payload(BINDING));push.clear();});
        // Both enqueue and cancellation are asynchronous; allow system_server to apply them.
        android.os.SystemClock.sleep(150);
        awaitPushCount(0);
        long until=android.os.SystemClock.elapsedRealtime()+500;
        do{assertEquals(0,pushCount());android.os.SystemClock.sleep(25);}while(android.os.SystemClock.elapsedRealtime()<until);
    }
    @Test public void tapAllowsOnlyFixedDashboardPathForCurrentBinding(){main(()->{
        push.accept();push.bind(BINDING);
        Intent intent=new Intent(PushNotifications.ACTION_OPEN,Uri.parse(AppNavigation.ORIGIN+"/dashboard?tab=team&battle_invitation="+BATTLE)).putExtra("binding_id",BINDING);
        assertEquals("/dashboard?tab=team&battle_invitation="+BATTLE,push.openPath(intent));
        intent.setData(Uri.parse("https://foreign.invalid/dashboard?tab=team&battle_invitation="+BATTLE));assertNull(push.openPath(intent));
        intent.setData(Uri.parse(AppNavigation.ORIGIN+"/dashboard?tab=team&battle_invitation=bad"));assertNull(push.openPath(intent));
        intent.setData(Uri.parse(AppNavigation.ORIGIN+"/dashboard?tab=team&battle_invitation="+BATTLE));
        push.clear();assertNull(push.openPath(intent));
    });}
    private android.content.SharedPreferences preferences(){return context.getSharedPreferences(PushNotifications.PREFERENCES,Context.MODE_PRIVATE);}
    private static Map<String,String> payload(String binding){
        Map<String,String> value=new HashMap<>();value.put("notification_id",NOTICE);value.put("battle_id",BATTLE);value.put("binding_id",binding);value.put("type","battle_invitation");return value;
    }
    private int pushCount(){int count=0;for(var active:context.getSystemService(NotificationManager.class).getActiveNotifications())if(active.getTag()!=null&&active.getTag().startsWith("foope-push:"))count++;return count;}
    private void awaitPushCount(int expected){
        long until=android.os.SystemClock.elapsedRealtime()+3000;
        do{if(pushCount()==expected)return;android.os.SystemClock.sleep(25);}while(android.os.SystemClock.elapsedRealtime()<until);
        assertEquals(expected,pushCount());
    }
    private void awaitNotification(int id){
        long until=android.os.SystemClock.elapsedRealtime()+3000;
        do{for(var value:context.getSystemService(NotificationManager.class).getActiveNotifications())if(value.getId()==id)return;
            android.os.SystemClock.sleep(25);}while(android.os.SystemClock.elapsedRealtime()<until);
        fail("Notification was not posted");
    }
    private Notification pushNotification(){for(var active:context.getSystemService(NotificationManager.class).getActiveNotifications())if(active.getTag()!=null&&active.getTag().startsWith("foope-push:"))return active.getNotification();throw new AssertionError("Missing push");}
    private static void main(Runnable action){InstrumentationRegistry.getInstrumentation().runOnMainSync(action);}
}
