package com.physiproof.runner;

import android.os.ParcelFileDescriptor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.FileInputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

/** Real Android WebView smoke test. Does not authenticate or fabricate sensor readings. */
@RunWith(AndroidJUnit4.class)
public class AppLaunchTest {
    @Test public void launchesPinnedFoopeAndExposesOnlyTheTrustedAppBridge() throws Exception {
        // The first-launch permission rationale has its own isolated test; keep the hosted smoke view visible.
        InstrumentationRegistry.getInstrumentation().getTargetContext().getSharedPreferences(PushNotifications.PREFERENCES,0)
            .edit().putBoolean("prompt_seen",true).putString("choice","denied").commit();
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            android.content.pm.PackageInfo provider=WebView.getCurrentWebViewPackage();
            if(!WebRuntime.supports(provider==null?null:provider.versionName,
                    androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER))){
                scenario.onActivity(activity -> {
                    android.widget.TextView notice=activity.findViewById(android.R.id.content).findViewWithTag("foope-webview-update");
                    assertNotNull("An old engine must show update instructions instead of a blank page",notice);
                    assertEquals(android.view.View.VISIBLE,notice.getVisibility());
                    assertTrue(notice.getText().toString().contains("WebViewを更新してください"));
                });
                InstrumentationRegistry.getInstrumentation().waitForIdleSync();
                captureScreen();
                return;
            }
            AtomicReference<String> state = new AtomicReference<>("");
            boolean ready = false;
            for (int attempt = 0; attempt < 60; attempt++) {
                CountDownLatch observed = new CountDownLatch(1);
                scenario.onActivity(activity -> {
                    WebView web = activity.findViewById(android.R.id.content).findViewWithTag("foope-web");
                    assertNotNull(web);
                    assertFalse(web.getSettings().getAllowFileAccess());
                    assertFalse(web.getSettings().getAllowContentAccess());
                    if(web.getWidth()<=100 || web.getHeight()<=100){state.set("Waiting for layout");observed.countDown();return;}
                    assertTrue(web.getSettings().getUserAgentString().contains("FoopeAndroid/"));
                    web.evaluateJavascript("location.origin==='https://physiproof-frontend.pages.dev' && !!window.FoopeApp && !!document.body && document.body.innerText.includes('Googleでログイン')",
                        value -> { state.set(value); observed.countDown(); });
                });
                assertTrue("WebView callback missing", observed.await(5, TimeUnit.SECONDS));
                String value = state.get();
                if ("true".equals(value)) { ready = true; break; }
                Thread.sleep(1000);
            }
            assertTrue("Hosted foope sign-in did not load in the trusted native WebView: " + state.get(), ready);
            CountDownLatch painted = new CountDownLatch(1);
            scenario.onActivity(activity -> {
                WebView web = activity.findViewById(android.R.id.content).findViewWithTag("foope-web");
                web.postVisualStateCallback(1, new WebView.VisualStateCallback() {
                    @Override public void onComplete(long requestId) { web.postDelayed(painted::countDown, 500); }
                });
            });
            assertTrue("WebView did not complete its first paint", painted.await(15, TimeUnit.SECONDS));
            InstrumentationRegistry.getInstrumentation().waitForIdleSync();
            Bitmap visible = InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
            assertNotNull("Android screenshot unavailable", visible);
            int coloredPixels=0;
            for(int y=0;y<visible.getHeight();y+=4)for(int x=0;x<visible.getWidth();x+=4){
                int color=visible.getPixel(x,y);
                if(Color.green(color)>150 && Color.green(color)>Color.red(color)+20 && Color.green(color)>Color.blue(color)+20)coloredPixels++;
            }
            visible.recycle();
            // Gradle uninstalls the test app and removes its external files. The
            // test-only shell captures outside app data before that cleanup.
            captureScreen();
            assertTrue("Login DOM exists but the Android screen is blank", coloredPixels>100);
        }
    }

    private static void captureScreen() throws Exception {
        try (ParcelFileDescriptor descriptor = InstrumentationRegistry.getInstrumentation().getUiAutomation()
                .executeShellCommand("screencap -p /sdcard/Download/foope-app-launch.png");
             FileInputStream output = new FileInputStream(descriptor.getFileDescriptor())) {
            byte[] buffer = new byte[1024];
            while (output.read(buffer) != -1) { /* Wait for capture completion. */ }
        }
    }
}
