package com.physiproof.runner;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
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
        shell("input keyevent KEYCODE_WAKEUP");
        shell("wm dismiss-keyguard");
        var serviceInfo=automation.getServiceInfo();
        serviceInfo.flags|=AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
        automation.setServiceInfo(serviceInfo);
        assertTrue("Cannot open the system notification shade",automation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS));
        long deadline=SystemClock.elapsedRealtime()+10000;
        String lastRoots="";
        do{
            java.util.ArrayList<AccessibilityNodeInfo> roots=new java.util.ArrayList<>();
            for(var window:automation.getWindows())if(window.getRoot()!=null)roots.add(window.getRoot());
            if(roots.isEmpty()&&automation.getRootInActiveWindow()!=null)roots.add(automation.getRootInActiveWindow());
            StringBuilder description=new StringBuilder();
            for(AccessibilityNodeInfo root:roots){
                describe(root,description,0);
                for(AccessibilityNodeInfo title:root.findAccessibilityNodeInfosByText("foope：バックグラウンドで記録中")){
                    AccessibilityNodeInfo target=title;
                    for(int depth=0;target!=null&&depth<10;depth++){
                        if(target.isClickable()&&target.performAction(AccessibilityNodeInfo.ACTION_CLICK))return;
                        target=target.getParent();
                    }
                }
            }
            lastRoots=description.toString();
            SystemClock.sleep(100);
        }while(SystemClock.elapsedRealtime()<deadline);
        shell("screencap -p /sdcard/Download/foope-notification-shade.png");
        fail("Foreground run notification was not available to tap in System UI. Synthetic emulator windows: "+lastRoots);
    }
    private static void describe(AccessibilityNodeInfo node,StringBuilder output,int depth){
        if(node==null||depth>12||output.length()>10000)return;
        output.append('[').append(node.getPackageName()).append(':').append(node.getViewIdResourceName())
            .append(':').append(node.getText()).append(':').append(node.getContentDescription()).append(']');
        for(int i=0;i<node.getChildCount();i++)describe(node.getChild(i),output,depth+1);
    }
}
