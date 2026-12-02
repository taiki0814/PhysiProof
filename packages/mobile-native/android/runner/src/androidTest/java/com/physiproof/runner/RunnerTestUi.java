package com.physiproof.runner;

import android.accessibilityservice.AccessibilityService;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.FileInputStream;
import static org.junit.Assert.*;

/** Test-only external user actions, without granting background-activity privileges to the app. */
final class RunnerTestUi {
    static void shell(String command)throws Exception{
        try(var descriptor=InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command);
            var stream=new FileInputStream(descriptor.getFileDescriptor())){
            byte[] buffer=new byte[1024];while(stream.read(buffer)!=-1){}
        }
    }
    static void awaitResumed(ActivityScenario<MainActivity> scenario){
        long deadline=SystemClock.elapsedRealtime()+15000;
        do{if(scenario.getState()==Lifecycle.State.RESUMED)return;SystemClock.sleep(50);}while(SystemClock.elapsedRealtime()<deadline);
        assertEquals("External user action must resume the same activity",Lifecycle.State.RESUMED,scenario.getState());
    }
    static void tapRunNotification()throws Exception{
        var automation=InstrumentationRegistry.getInstrumentation().getUiAutomation();
        assertTrue("Cannot open the system notification shade",automation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS));
        long deadline=SystemClock.elapsedRealtime()+10000;
        do{
            AccessibilityNodeInfo root=automation.getRootInActiveWindow();
            if(root!=null){
                for(AccessibilityNodeInfo title:root.findAccessibilityNodeInfosByText("foope：バックグラウンドで記録中")){
                    AccessibilityNodeInfo target=title;
                    for(int depth=0;target!=null&&depth<10;depth++){
                        if(target.isClickable()&&target.performAction(AccessibilityNodeInfo.ACTION_CLICK))return;
                        target=target.getParent();
                    }
                }
            }
            SystemClock.sleep(100);
        }while(SystemClock.elapsedRealtime()<deadline);
        fail("Foreground run notification was not available to tap in System UI");
    }
}
