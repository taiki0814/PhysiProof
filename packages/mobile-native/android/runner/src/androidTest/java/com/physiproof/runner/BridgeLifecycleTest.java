package com.physiproof.runner;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.SystemClock;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.test.core.app.ActivityScenario;
import androidx.lifecycle.Lifecycle;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Map;
import java.util.HashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.After;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

/** In-memory documents use the production origin checks. No user account or measured data is used. */
@RunWith(AndroidJUnit4.class)
public class BridgeLifecycleTest {
    @After public void resetInitialPage(){InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
        MainActivity.setInitialPageForTests(null);PushNotifications.setTokenProviderForTests(null);
        new PushNotifications(InstrumentationRegistry.getInstrumentation().getTargetContext()).clear();
    });}
    private static final String ROOT = AppNavigation.ORIGIN + "/__runner_fixture";
    private static final String SAME_FRAME = ROOT + "/frame";
    private static final String FOREIGN = "https://foope-fixture.invalid/";
    private static final String SESSION = "00000000-0000-4000-8000-000000000001";
    private static final String OTHER_SESSION = "00000000-0000-4000-8000-000000000002";
    private static final String NONCE = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    private static final String GOOGLE_INPUT = "{client_id:'" + GoogleAuthFlow.CLIENT_ID + "',nonce:'" + NONCE + "'}";
    private static final String TOP = """
        <!doctype html><title>Runner fixture</title>
        <script>
        window.replies = {};
        window.framesSeen = {};
        window.navFixture = true;
        window.send = (bridge, id, command, extra={}) =>
          window[bridge].postMessage(JSON.stringify({id, command, ...extra}));
        for (const name of ['FoopeApp', 'PhysiProofMotion', 'PhysiProofHealth']) {
          window[name].onmessage = event => {
            const reply = JSON.parse(event.data);
            replies[reply.id] = reply;
          };
        }
        addEventListener('message', event => {
          if (event.data.probe) framesSeen[event.data.probe] = event.data.bridges;
          if (event.data.unexpectedReply) window.unexpectedReply = true;
        });
        </script>
        """;
    private static final String FRAME = """
        <!doctype html><script>
        const names = ['FoopeApp', 'PhysiProofMotion', 'PhysiProofHealth'];
        const bridges = names.filter(name => !!window[name]);
        for (const name of bridges) {
          window[name].onmessage = () => parent.postMessage({unexpectedReply:true}, '*');
          const command = name === 'PhysiProofHealth' ? 'status' : 'capabilities';
          window[name].postMessage(JSON.stringify({id:'frame-probe', command}));
          if (name === 'FoopeApp') {
            for (const command of ['google_signin', 'cancel_google_signin', 'google_signout']) {
              window[name].postMessage(JSON.stringify({id:'frame-auth', command,
                client_id:'610074930398-pni2jpj7els7qnf5c7n560cmre9o25tp.apps.googleusercontent.com',
                nonce:'0123456789abcdef'.repeat(4), request_id:'top-selection'}));
            }
          }
        }
        parent.postMessage({probe:location.pathname === '/__runner_fixture/frame' ? 'same' : 'foreign', bridges}, '*');
        </script>
        """;

    @Test public void isolatesFramesAndRejectsUntrustedNavigation() throws Exception {
        String html = TOP + "<iframe src='" + SAME_FRAME + "'></iframe><iframe src='" + FOREIGN + "'></iframe>";
        FakeGoogleProvider google = new FakeGoogleProvider();
        try (ActivityScenario<MainActivity> scenario = fixture(html, google)) {
            awaitJs(scenario, "framesSeen.same?.length === 3 && framesSeen.foreign?.length === 0");
            eval(scenario, "send('PhysiProofHealth','health','status'); send('PhysiProofMotion','motion','capabilities');"
                + "send('FoopeApp','app','capabilities'); setTimeout(() => window.frameWaited=true,500);");
            awaitJs(scenario, "frameWaited && replies.health?.data && replies.motion?.data && replies.app?.data?.google_sign_in === true");
            assertEquals("false", eval(scenario, "!!window.unexpectedReply"));
            scenario.onActivity(activity -> assertTrue(google.calls.isEmpty()));

            scenario.onActivity(activity -> web(activity).loadUrl(FOREIGN));
            awaitJs(scenario, "location.origin === " + JSONObject.quote(FOREIGN.substring(0, FOREIGN.length()-1)));
            assertEquals("true", eval(scenario, "['FoopeApp','PhysiProofMotion','PhysiProofHealth'].every(name => !window[name])"));
        }
    }

    @Test public void googleProtocolValidatesInputsAndCancelsOnlyOriginalRequest() throws Exception {
        FakeGoogleProvider google = new FakeGoogleProvider();
        try (ActivityScenario<MainActivity> scenario = fixture(TOP, google)) {
            eval(scenario, "send('FoopeApp','bad-client','google_signin',{client_id:'other',nonce:'" + NONCE + "'});"
                + "send('FoopeApp','bad-nonce','google_signin',{client_id:'" + GoogleAuthFlow.CLIENT_ID + "',nonce:'" + NONCE.toUpperCase() + "'});"
                + "send('FoopeApp','number-nonce','google_signin',{client_id:'" + GoogleAuthFlow.CLIENT_ID + "',nonce:7});"
                + "send('FoopeApp','oversized','google_signin',{padding:'x'.repeat(8193)});"
                + "send('FoopeApp','bad-cancel','cancel_google_signin',{request_id:7});");
            awaitJs(scenario, "replies['bad-client']?.error && replies['bad-nonce']?.error && replies['number-nonce']?.error"
                + " && replies['']?.error && replies['bad-cancel']?.error");
            scenario.onActivity(activity -> assertTrue(google.calls.isEmpty()));

            startGoogle(scenario, "first", "started");
            scenario.onActivity(activity -> {
                assertEquals(1, google.calls.size());
                assertEquals(NONCE, google.nonces.get(0));
            });
            eval(scenario, "send('FoopeApp','unrelated','cancel_google_signin',{request_id:'different'});");
            awaitJs(scenario, "replies.unrelated?.data?.cancelled === false && !replies.first");
            scenario.onActivity(activity -> assertEquals(0, google.cancellations));
            eval(scenario, "send('FoopeApp','cancel','cancel_google_signin',{request_id:'first'});");
            awaitJs(scenario, "replies.cancel?.data?.cancelled === true && !!replies.first?.error");
            scenario.onActivity(activity -> {
                assertEquals(1, google.cancellations);
                google.calls.get(0).success("late-fixture");
            });
            assertEquals("true", eval(scenario, "!!replies.first.error && !replies.first.data"));

            startGoogle(scenario, "second", "started-second");
            scenario.onActivity(activity -> {
                google.calls.get(0).success("stale-fixture");
                google.calls.get(1).success("fixture-id-token");
            });
            awaitJs(scenario, "replies.second?.data?.credential === 'fixture-id-token'");
            assertEquals("true", eval(scenario, "Object.keys(replies.second).sort().join(',') === 'data,id'"
                + " && Object.keys(replies.second.data).join(',') === 'credential' && !location.href.includes('fixture-id-token')"));

            eval(scenario, "send('FoopeApp','clear','google_signout'); send('FoopeApp','clearing','capabilities');");
            awaitJs(scenario, "replies.clearing?.data?.google_sign_in === true && !replies.clear");
            scenario.onActivity(activity -> {
                assertEquals(1, google.clears);
                assertEquals(3, google.calls.size());
                google.calls.get(2).success(null);
            });
            awaitJs(scenario, "replies.clear?.data?.cleared === true && !replies.clear.data.credential");
        }
    }

    @Test public void googleNavigationAndHistoryChangesDiscardOldPageCallbacks() throws Exception {
        FakeGoogleProvider google = new FakeGoogleProvider();
        try (ActivityScenario<MainActivity> scenario = fixture(TOP, google)) {
            startGoogle(scenario, "old", "started");
            scenario.onActivity(activity -> web(activity).loadUrl(ROOT + "/replacement"));
            awaitJs(scenario, "location.pathname.endsWith('/replacement') && window.navFixture");
            scenario.onActivity(activity -> {
                assertEquals(1, google.cancellations);
                google.calls.get(0).success("previous-document-fixture");
            });
            assertEquals("true", eval(scenario, "!replies.old"));
            startGoogle(scenario, "old", "started-again");
            scenario.onActivity(activity -> google.calls.get(0).success("previous-generation-fixture"));
            assertEquals("true", eval(scenario, "!replies.old"));

            eval(scenario, "history.pushState({}, '', '/__runner_fixture/route');");
            awaitJs(scenario, "location.pathname.endsWith('/route')");
            scenario.onActivity(activity -> {
                assertEquals(2, google.cancellations);
                google.calls.get(1).success("previous-route-fixture");
            });
            assertEquals("true", eval(scenario, "!replies.old"));
        }
    }

    @Test public void googleDestroyCancelsSelectionAndDiscardsLateProviderResult() throws Exception {
        FakeGoogleProvider google = new FakeGoogleProvider();
        try (ActivityScenario<MainActivity> scenario = fixture(TOP, google)) {
            startGoogle(scenario, "destroy", "started");
        }
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            assertEquals(1, google.cancellations);
            assertFalse(google.calls.get(0).isActive());
            google.calls.get(0).success("destroyed-fixture");
            google.calls.get(0).failure(false);
        });
    }

    @Test public void pushBridgeValidatesBindingAndDiscardsPreviousDocumentToken()throws Exception{
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        if(android.os.Build.VERSION.SDK_INT>=33)InstrumentationRegistry.getInstrumentation().getUiAutomation()
            .grantRuntimePermission(context.getPackageName(),android.Manifest.permission.POST_NOTIFICATIONS);
        ArrayList<java.util.function.Consumer<String>> tokens=new ArrayList<>();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
            new PushNotifications(context).accept();PushNotifications.setTokenProviderForTests(tokens::add);
        });
        try(ActivityScenario<MainActivity> scenario=fixture(TOP)){
            eval(scenario,"send('FoopeApp','old','notifications_status');send('FoopeApp','caps','capabilities');"
                +"send('FoopeApp','invalid','notifications_bind',{binding_id:7});");
            awaitJs(scenario,"replies.caps?.data?.push_notifications === true && !!replies.invalid?.error");
            scenario.onActivity(activity->{assertEquals(1,tokens.size());web(activity).loadUrl(ROOT+"/replacement");});
            awaitJs(scenario,"location.pathname.endsWith('/replacement') && window.navFixture");
            scenario.onActivity(activity->tokens.get(0).accept("old-document-token"));
            assertEquals("true",eval(scenario,"!replies.old"));
            eval(scenario,"send('FoopeApp','current','notifications_status');send('FoopeApp','barrier','capabilities');");
            awaitJs(scenario,"!!replies.barrier?.data");
            scenario.onActivity(activity->{assertEquals(2,tokens.size());tokens.get(1).accept("synthetic-current-token");});
            awaitJs(scenario,"replies.current?.data?.permission === 'granted' && replies.current.data.token === 'synthetic-current-token'");
            eval(scenario,"window.pushEvents=0;addEventListener('foope-notifications-changed',()=>pushEvents++);"
                +"send('FoopeApp','request','notifications_request');send('FoopeApp','requested','capabilities');");
            awaitJs(scenario,"!!replies.requested?.data");
            scenario.onActivity(activity->{assertEquals(3,tokens.size());tokens.get(2).accept("synthetic-request-token");});
            awaitJs(scenario,"replies.request?.data?.token === 'synthetic-request-token' && pushEvents === 1");
            eval(scenario,"send('FoopeApp','bind','notifications_bind',{binding_id:'"+SESSION+"'});send('FoopeApp','clear','notifications_clear');");
            awaitJs(scenario,"replies.bind?.data?.bound === true && replies.clear?.data?.cleared === true");
            assertFalse(context.getSharedPreferences(PushNotifications.PREFERENCES,0).contains("binding_id"));
        }
    }

    @Test public void reportsGpsBackgroundCapabilityWithoutInventingSensorMeasurements() throws Exception {
        try (ActivityScenario<MainActivity> scenario = fixture(TOP)) {
            AtomicReference<Sensor> sensor = new AtomicReference<>();
            scenario.onActivity(activity -> sensor.set(activity.getSystemService(SensorManager.class)
                .getDefaultSensor(Sensor.TYPE_STEP_COUNTER)));
            assumeTrue("Requires an emulator image without a step counter", sensor.get()==null);
            eval(scenario, "send('PhysiProofMotion','caps','capabilities');"
                + "send('PhysiProofMotion','start','start');"
                + "send('PhysiProofMotion','invalid','invalid');");
            awaitJs(scenario, "replies.caps?.data?.available === false && !replies.caps.data.active"
                + " && replies.caps.data.background_supported === true"
                + " && replies.caps.data.summary === null && replies.caps.data.route.length === 0"
                + " && replies.start?.error?.includes('本人確認') && !!replies.invalid?.error");
        }
    }

    @Test public void cancelDisarmsPendingPermissionEvenWhenResultArrivesLater() throws Exception {
        try (ActivityScenario<MainActivity> scenario = fixture(TOP)) {
            AtomicReference<Boolean> completion = new AtomicReference<>();
            scenario.onActivity(activity -> activity.armRunPermission(SESSION, completion::set));
            eval(scenario, "send('PhysiProofMotion','unrelated','cancel',{session_id:'" + OTHER_SESSION + "'});");
            awaitJs(scenario, "replies.unrelated?.data?.active === false");
            assertNull(completion.get());

            eval(scenario, "send('PhysiProofMotion','cancel','cancel',{session_id:'" + SESSION + "'});");
            awaitJs(scenario, "replies.cancel?.data?.active === false");
            assertEquals(Boolean.FALSE, completion.get());
            scenario.onActivity(activity -> activity.onRequestPermissionsResult(102, new String[0], new int[0]));
            assertEquals(Boolean.FALSE, completion.get());
        }
    }

    @Test public void destroyDisarmsPendingPermission() throws Exception {
        AtomicReference<Boolean> completion = new AtomicReference<>();
        try (ActivityScenario<MainActivity> scenario = fixture(TOP)) {
            scenario.onActivity(activity -> activity.armRunPermission(SESSION, completion::set));
        }
        assertEquals(Boolean.FALSE, completion.get());
    }

    @Test public void replacingTrustedDocumentDisarmsPendingPermission() throws Exception {
        try (ActivityScenario<MainActivity> scenario = fixture(TOP)) {
            AtomicReference<Boolean> completion = new AtomicReference<>();
            scenario.onActivity(activity -> {
                activity.armRunPermission(SESSION, completion::set);
                web(activity).loadUrl(ROOT + "/replacement");
            });
            awaitJs(scenario, "location.pathname.endsWith('/replacement') && window.navFixture");
            assertEquals(Boolean.FALSE, completion.get());
            scenario.onActivity(activity -> activity.onRequestPermissionsResult(102, new String[0], new int[0]));
            assertEquals(Boolean.FALSE, completion.get());
        }
    }

    @Test public void cancelledReservationCannotBeClaimedByLateServiceIntent() {
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            int cancelled = RunService.prepareStart();
            assertNotEquals(0, cancelled);
            RunService.abandonStart(cancelled);
            int next = RunService.prepareStart();
            try {
                assertNotEquals(0, next);
                assertNotEquals(cancelled, next);
                assertFalse(RunService.claimStart(cancelled));
                assertTrue(RunService.claimStart(next));
                assertFalse(RunService.claimStart(next));
            } finally {
                RunService.abandonStart(next);
            }
        });
    }

    @Test public void handsOffOnlyRequestIdAndWarmReturnPreservesDocument() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        AtomicReference<Intent> browser = new AtomicReference<>();
        Instrumentation.ActivityMonitor monitor = new Instrumentation.ActivityMonitor() {
            @Override public Instrumentation.ActivityResult onStartActivity(Intent intent) {
                if (!Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData()==null
                    || !"https".equals(intent.getData().getScheme())) return null;
                browser.set(new Intent(intent));
                return new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null);
            }
        };
        instrumentation.addMonitor(monitor);
        try (ActivityScenario<MainActivity> scenario = fixture(TOP)) {
            eval(scenario, "send('FoopeApp','invalid','signin',{request_id:'bad'});");
            awaitJs(scenario, "!!replies.invalid?.error");
            assertNull(browser.get());

            eval(scenario, "location.assign(" + JSONObject.quote(FOREIGN) + ");"
                + "setTimeout(() => window.navigationWaited=true,300);");
            awaitJs(scenario, "window.navigationWaited && window.navFixture && location.origin === " + JSONObject.quote(AppNavigation.ORIGIN));
            assertNull("Gestureless foreign navigation opened a browser", browser.get());

            eval(scenario, "window.attempt='fixture';send('FoopeApp','good','signin',{request_id:'" + SESSION + "'});");
            awaitJs(scenario, "replies.good?.data?.opened === true");
            Intent outbound = browser.get();
            assertNotNull(outbound);
            assertEquals(Uri.parse(AppNavigation.ORIGIN + "/app-login?request=" + SESSION), outbound.getData());
            assertTrue(outbound.hasCategory(Intent.CATEGORY_BROWSABLE));
            assertNull(outbound.getExtras());

            scenario.onActivity(activity -> {
                Intent returnLink = new Intent(Intent.ACTION_VIEW, Uri.parse("foope://auth/return"))
                    .addCategory(Intent.CATEGORY_BROWSABLE).setPackage(activity.getPackageName())
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
                activity.startActivity(returnLink);
            });
            instrumentation.waitForIdleSync();
            // A browser handoff returns from a different task. Wait for the singleTask host
            // to resume before asserting/closing, rather than racing its PAUSED transition.
            scenario.moveToState(Lifecycle.State.RESUMED);
            assertEquals("true", eval(scenario, "window.attempt === 'fixture' && replies.good.data.opened"));
        } finally {
            instrumentation.removeMonitor(monitor);
        }
    }

    private static WebView web(MainActivity activity) {
        return activity.findViewById(android.R.id.content).findViewWithTag("foope-web");
    }

    private static ActivityScenario<MainActivity> fixture(String top) throws Exception {
        return fixture(top, null);
    }

    private static ActivityScenario<MainActivity> fixture(String top, GoogleAuthFlow.Provider google) throws Exception {
        android.content.pm.PackageInfo provider=WebView.getCurrentWebViewPackage();
        assumeTrue("Native bridge cases require a supported WebView; the update screen is tested separately",
            WebRuntime.supports(provider==null?null:provider.versionName,
                androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER)));
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->
            MainActivity.setInitialPageForTests(web -> {
                MainActivity activity=(MainActivity)web.getContext();
                if (google != null) activity.setGoogleCredentialProvider(google);
                WebViewClient original = web.getWebViewClient();
                Map<String,String> documents = new HashMap<>();
                documents.put(ROOT,top);documents.put(ROOT+"/replacement",TOP);documents.put(SAME_FRAME,FRAME);documents.put(FOREIGN,FRAME);
                web.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        return original.shouldOverrideUrlLoading(view, request);
                    }
                    @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                        original.onPageStarted(view,url,icon);
                    }
                    @Override public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                        original.doUpdateVisitedHistory(view,url,isReload);
                    }
                    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                        String html = documents.getOrDefault(request.getUrl().toString(), "");
                        return new WebResourceResponse("text/html", "UTF-8",
                            new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
                    }
                });
                web.loadUrl(ROOT);
            }));
        ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class);
        try {
            awaitJs(scenario, "window.navFixture && location.href === " + JSONObject.quote(ROOT));
            return scenario;
        } catch (Exception | AssertionError failure) {
            scenario.close();
            throw failure;
        }
    }

    private static void startGoogle(ActivityScenario<MainActivity> scenario, String id, String barrier) throws Exception {
        eval(scenario, "send('FoopeApp','" + id + "','google_signin'," + GOOGLE_INPUT + ");"
            + "send('FoopeApp','" + barrier + "','capabilities');");
        awaitJs(scenario, "replies['" + barrier + "']?.data?.google_sign_in === true");
    }

    private static final class FakeGoogleProvider implements GoogleAuthFlow.Provider {
        final ArrayList<GoogleAuthFlow.Completion> calls = new ArrayList<>();
        final ArrayList<String> nonces = new ArrayList<>();
        int cancellations, clears;
        @Override public void signIn(String nonce, GoogleAuthFlow.Completion completion) { record(nonce, completion); }
        @Override public void signOut(GoogleAuthFlow.Completion completion) { clears++; record(null, completion); }
        private void record(String nonce, GoogleAuthFlow.Completion completion) {
            calls.add(completion);
            nonces.add(nonce);
            completion.onCancel(() -> cancellations++);
        }
    }

    private static String eval(ActivityScenario<MainActivity> scenario, String script) throws InterruptedException {
        CountDownLatch completed = new CountDownLatch(1);
        AtomicReference<String> value = new AtomicReference<>();
        scenario.onActivity(activity -> web(activity).evaluateJavascript(script, answer -> {
            value.set(answer);
            completed.countDown();
        }));
        assertTrue("WebView evaluation timed out", completed.await(5, TimeUnit.SECONDS));
        return value.get();
    }

    private static void awaitJs(ActivityScenario<MainActivity> scenario, String condition) throws InterruptedException {
        long deadline = SystemClock.elapsedRealtime()+10000;
        do {
            if ("true".equals(eval(scenario, "Boolean(" + condition + ")"))) return;
            SystemClock.sleep(50);
        } while (SystemClock.elapsedRealtime()<deadline);
        fail("Fixture condition did not become true: " + condition);
    }
}
