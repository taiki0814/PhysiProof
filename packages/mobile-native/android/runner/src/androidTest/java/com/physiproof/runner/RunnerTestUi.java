package com.physiproof.runner;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.graphics.Rect;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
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
                AccessibilityNodeInfo title=findRunTitle(root);
                if(title!=null){
                    AccessibilityNodeInfo target=title;
                    for(int depth=0;target!=null&&depth<10;depth++){
                        if(target.isClickable()&&target.performAction(AccessibilityNodeInfo.ACTION_CLICK))return;
                        target=target.getParent();
                    }
                    // System UI can expose the title text without an accessibility
                    // click action on its row. Tap that observed title's real bounds,
                    // just as a user would; the app receives no background-launch grant.
                    Rect bounds=new Rect();title.getBoundsInScreen(bounds);
                    if(title.isVisibleToUser()&&!bounds.isEmpty()){
                        long at=SystemClock.uptimeMillis();
                        MotionEvent down=MotionEvent.obtain(at,at,MotionEvent.ACTION_DOWN,bounds.exactCenterX(),bounds.exactCenterY(),0);
                        MotionEvent up=MotionEvent.obtain(at,at+40,MotionEvent.ACTION_UP,bounds.exactCenterX(),bounds.exactCenterY(),0);
                        down.setSource(InputDevice.SOURCE_TOUCHSCREEN);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                        try{if(automation.injectInputEvent(down,true)&&automation.injectInputEvent(up,true))return;}
                        finally{down.recycle();up.recycle();}
                    }
                }
            }
            lastRoots=description.toString();
            SystemClock.sleep(100);
        }while(SystemClock.elapsedRealtime()<deadline);
        shell("screencap -p /sdcard/Download/foope-notification-shade.png");
        fail("Foreground run notification was not available to tap in System UI. Synthetic emulator windows: "+lastRoots);
    }
    private static AccessibilityNodeInfo findRunTitle(AccessibilityNodeInfo node){
        if(node==null)return null;
        if(node.getText()!=null&&node.getText().toString().contains("foope：バックグラウンドで記録中"))return node;
        for(int i=0;i<node.getChildCount();i++){
            AccessibilityNodeInfo found=findRunTitle(node.getChild(i));
            if(found!=null)return found;
        }
        return null;
    }
    private static void describe(AccessibilityNodeInfo node,StringBuilder output,int depth){
        if(node==null||depth>12||output.length()>10000)return;
        output.append('[').append(node.getPackageName()).append(':').append(node.getViewIdResourceName())
            .append(':').append(node.getText()).append(':').append(node.getContentDescription()).append(']');
        for(int i=0;i<node.getChildCount();i++)describe(node.getChild(i),output,depth+1);
    }
}
