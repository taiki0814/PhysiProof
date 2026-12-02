package com.physiproof.runner;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Color;
import android.view.View;
import android.view.Gravity;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.webkit.GeolocationPermissions;
import android.webkit.SslErrorHandler;
import android.net.http.SslError;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.graphics.Insets;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.function.Consumer;

public class MainActivity extends Activity {
    private static final String ORIGIN = AppNavigation.ORIGIN;
    private WebView web;
    private ProgressBar progress;
    private LinearLayout connectionError;
    private Consumer<Boolean> pendingRunPermission;
    private boolean requestingRunPermission;
    private boolean activityVisible;
    private final Handler runHandler=new Handler(Looper.getMainLooper());
    private Runnable startTimeout;
    private static Consumer<WebView> initialPageForTests;
    private int reservedRunStart;
    private String startingRunSession;
    private ValueCallback<Uri[]> chooser;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;
    private HealthImport healthImport;
    private JavaScriptReplyProxy healthPermissionReply;
    private String healthPermissionId;
    private GoogleAuthFlow googleAuth;
    private String googlePageUrl;
    private PushNotifications push;
    private Consumer<JSONObject> pendingPushPermission;
    private AlertDialog firstPushPrompt;
    private int pushPageGeneration;
    private boolean trusted(Uri uri) { return AppNavigation.trusted(uri.toString()); }
    private boolean granted(String permission) { return Build.VERSION.SDK_INT < 23 || checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED; }
    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        push=new PushNotifications(this);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(18,20,22));
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        web = new WebView(this);
        web.setTag("foope-web");
        web.setBackgroundColor(Color.rgb(18,20,22));
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        FrameLayout.LayoutParams bar = new FrameLayout.LayoutParams(-1, (int)(3 * getResources().getDisplayMetrics().density), Gravity.TOP);
        root.addView(progress, bar);
        connectionError = new LinearLayout(this);
        connectionError.setOrientation(LinearLayout.VERTICAL);
        connectionError.setGravity(Gravity.CENTER);
        connectionError.setPadding(32,32,32,32);
        connectionError.setBackgroundColor(Color.rgb(18,20,22));
        TextView notice = new TextView(this);
        notice.setText("foopeに接続できません\n\nインターネット接続を確認して再試行してください。オフラインの走行は記録できません。");
        notice.setTextColor(Color.WHITE); notice.setTextSize(17); notice.setGravity(Gravity.CENTER);
        connectionError.addView(notice);
        Button retry = new Button(this); retry.setText("再読み込み");
        retry.setOnClickListener(view -> { connectionError.setVisibility(View.GONE); web.reload(); });
        connectionError.addView(retry);
        connectionError.setVisibility(View.GONE);
        root.addView(connectionError,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        android.content.pm.PackageInfo provider=WebView.getCurrentWebViewPackage();
        if(!WebRuntime.supports(provider==null?null:provider.versionName,
                WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))){
            notice.setTag("foope-webview-update");
            notice.setText("WebViewを更新してください\n\nこの端末のWeb表示機能が古いため、foopeを開けません。Google ChromeまたはAndroidシステムのWebViewを更新し、アプリを開き直してください。WebView 107以降が必要です。");
            retry.setText("Web版をブラウザーで開く");
            retry.setOnClickListener(view -> openBrowser(Uri.parse(ORIGIN)));
            progress.setVisibility(View.GONE);
            connectionError.setVisibility(View.VISIBLE);
            return;
        }
        WebSettings s=web.getSettings();
        s.setUserAgentString(s.getUserAgentString()+" FoopeAndroid/"+BuildConfig.VERSION_NAME);
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW); s.setSafeBrowsingEnabled(true);
        setGoogleCredentialProvider(new GoogleCredentialProvider(this));
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if(!request.isForMainFrame() || trusted(request.getUrl())) return false;
                if(request.hasGesture() && "https".equals(request.getUrl().getScheme())) openBrowser(request.getUrl());
                return true;
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){
                googlePageChanged(url, true);
                disarmRunStart();
                if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
            }
            @Override public void doUpdateVisitedHistory(WebView view,String url,boolean isReload){
                googlePageChanged(url, false);
            }
            @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){
                if(request.isForMainFrame())showConnectionError();
            }
            @Override public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse response){
                if(request.isForMainFrame() && response.getStatusCode()>=400)showConnectionError();
            }
            @Override public void onReceivedSslError(WebView view,SslErrorHandler handler,SslError error){ handler.cancel();showConnectionError(); }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onProgressChanged(WebView view,int percent){progress.setProgress(percent);progress.setVisibility(percent==100?View.GONE:View.VISIBLE);}
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if(!trusted(Uri.parse(origin))){callback.invoke(origin,false,false);return;}
                if(granted(Manifest.permission.ACCESS_FINE_LOCATION)){callback.invoke(origin,true,false);return;}
                if(geoCallback!=null||requestingRunPermission||healthPermissionReply!=null||pendingPushPermission!=null){callback.invoke(origin,false,false);return;}
                geoCallback=callback;geoOrigin=origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},101);
            }
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl())))return false;
                if(chooser!=null)chooser.onReceiveValue(null);
                chooser=callback;
                try{startActivityForResult(params.createIntent(),103);return true;}catch(Exception error){chooser=null;return false;}
            }
        });
        if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            WebViewCompat.addWebMessageListener(web,"FoopeApp",Collections.singleton(ORIGIN),(view,message,sourceOrigin,isMainFrame,reply)->{
                if(!isMainFrame||!trusted(sourceOrigin)||!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl())))return;
                String id="";
                try{
                    String raw=message.getData();
                    if(raw==null||raw.length()>GoogleAuthFlow.MAX_MESSAGE_LENGTH)throw new IllegalArgumentException();
                    JSONObject command=new JSONObject(raw);
                    if(!GoogleAuthFlow.validId(command.opt("id")))throw new IllegalArgumentException();
                    id=command.getString("id");
                    String action=command.getString("command");
                    if(action.equals("capabilities")){
                        respond(reply,id,new JSONObject().put("google_sign_in",true).put("push_notifications",true));
                    }else if(action.equals("notifications_status")){
                        String replyId=id;
                        int generation=pushPageGeneration;
                        push.status(value->runOnUiThread(()->{if(generation==pushPageGeneration&&trustedPage())respond(reply,replyId,value);}));
                    }else if(action.equals("notifications_request")){
                        String replyId=id;
                        if(!activityVisible||pendingPushPermission!=null||requestingRunPermission||geoCallback!=null||healthPermissionReply!=null){
                            respondError(reply,id,"アプリを開き、ほかの権限確認を閉じてから再試行してください。");return;
                        }
                        int generation=pushPageGeneration;
                        requestPush(value->{if(generation==pushPageGeneration&&trustedPage())respond(reply,replyId,value);});
                    }else if(action.equals("notifications_bind")){
                        if(!(command.opt("binding_id") instanceof String))throw new IllegalArgumentException();
                        push.bind(command.getString("binding_id"));
                        respond(reply,id,new JSONObject().put("bound",true));
                    }else if(action.equals("notifications_clear")){
                        push.clear();
                        respond(reply,id,new JSONObject().put("cleared",true));
                    }else if(action.equals("google_signin")){
                        googleAuth.signIn(id,command.opt("client_id"),command.opt("nonce"),googleReply(reply,id));
                    }else if(action.equals("cancel_google_signin")){
                        if(!GoogleAuthFlow.validId(command.opt("request_id")))throw new IllegalArgumentException();
                        respond(reply,id,new JSONObject().put("cancelled",googleAuth.cancel(command.opt("request_id"))));
                    }else if(action.equals("google_signout")){
                        googleAuth.signOut(id,googleReply(reply,id));
                    }else if(action.equals("signin")){
                        if(!openBrowser(Uri.parse(AppNavigation.signInUrl(command.getString("request_id")))))throw new IllegalStateException();
                        respond(reply,id,new JSONObject().put("opened",true));
                    }else if(action.equals("website")){
                        if(!openBrowser(Uri.parse(ORIGIN+"/dashboard")))throw new IllegalStateException();
                        respond(reply,id,new JSONObject().put("opened",true));
                    }else respondError(reply,id,"未対応のアプリ操作です。");
                }catch(Exception ignored){respondError(reply,id,"アプリ操作を完了できませんでした。再試行してください。");}
            });
            if(Build.VERSION.SDK_INT>=34)healthImport=new HealthImport(this);
            WebViewCompat.addWebMessageListener(web,"PhysiProofHealth",Collections.singleton(ORIGIN),(view,message,sourceOrigin,isMainFrame,reply)->{
                if(!isMainFrame||!trusted(sourceOrigin)||!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl())))return;
                try{
                    JSONObject command=new JSONObject(message.getData());String id=command.getString("id"),action=command.getString("command");
                    if(action.equals("status")){respond(reply,id,healthImport==null?new JSONObject().put("supported",false).put("authorized",false):healthImport.state());return;}
                    if(healthImport==null||!healthImport.supported()){respondError(reply,id,"外部連携の取り込みにはAndroid 14以降の対応端末が必要です。");return;}
                    if(action.equals("authorize")){
                        if(healthPermissionReply!=null||requestingRunPermission||geoCallback!=null||pendingPushPermission!=null){respondError(reply,id,"別の権限確認中です。閉じてから再試行してください。");return;}
                        if(healthImport.authorized()){respond(reply,id,healthImport.state());return;}
                        healthPermissionReply=reply;healthPermissionId=id;requestPermissions(HealthImport.PERMISSIONS,104);
                    }else if(action.equals("read")){
                        healthImport.read(value->{if(!isDestroyed()&&trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))respond(reply,id,value);},error->{if(!isDestroyed())respondError(reply,id,error);});
                    }else if(action.equals("settings")){
                        try{startActivity(new Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME,getPackageName()));respond(reply,id,healthImport.state());}
                        catch(Exception error){respondError(reply,id,"端末の設定アプリからHealth Connectのアプリ権限を開いてください。");}
                    }else respondError(reply,id,"未対応の外部連携操作です。");
                }catch(Exception ignored){/* Never log health data or requests. */}
            });
            WebViewCompat.addWebMessageListener(web,"PhysiProofMotion",Collections.singleton(ORIGIN),(view,message,sourceOrigin,isMainFrame,reply)->{
                if(!isMainFrame||!trusted(sourceOrigin)||!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl())))return;
                String id="";
                try {
                    JSONObject command=new JSONObject(message.getData());
                    id=command.getString("id");
                    String replyId=id,action=command.getString("command");
                    if(action.equals("capabilities")||action.equals("snapshot"))respond(reply,id,RunService.snapshot(hasCounter()));
                    else if(action.equals("start")){
                        if(!activityVisible||isFinishing()||isDestroyed()){respondError(reply,id,"アプリを開いた状態で計測を開始してください。");return;}
                        if(requestingRunPermission||geoCallback!=null||healthPermissionReply!=null||pendingPushPermission!=null){respondError(reply,id,"権限の確認中です。許可の画面を閉じてから再試行してください。");return;}
                        String session=command.optString("session_id"),token=command.optString("access_token");
                        if(!session.matches("[a-fA-F0-9-]{36}")||!token.matches("[a-f0-9]{64}")){respondError(reply,id,"走行の本人確認が必要です。");return;}
                        ArrayList<String> permissions=new ArrayList<>();
                        if(!granted(Manifest.permission.ACCESS_FINE_LOCATION)){
                            permissions.add(Manifest.permission.ACCESS_FINE_LOCATION);permissions.add(Manifest.permission.ACCESS_COARSE_LOCATION);
                        }
                        if(hasCounter()&&Build.VERSION.SDK_INT>=29&&!granted(Manifest.permission.ACTIVITY_RECOGNITION))permissions.add(Manifest.permission.ACTIVITY_RECOGNITION);
                        if(permissions.isEmpty())beginRun(command,reply,id);
                        else {
                            armRunPermission(session,proceed->{
                                if(proceed)beginRun(command,reply,replyId);
                                else respondError(reply,replyId,"計測の開始を中止しました。");
                            });
                            try {requestPermissions(permissions.toArray(new String[0]),102);}
                            catch(RuntimeException error){requestingRunPermission=false;disarmRunStart();}
                        }
                    } else if(action.equals("finish")) RunService.finish(hasCounter(),value->respond(reply,replyId,value));
                    else if(action.equals("cancel")){
                        String session=command.optString("session_id","");
                        if(session.isEmpty()||session.equals(startingRunSession))disarmRunStart();
                        RunService.cancel(session);
                        respond(reply,id,RunService.snapshot(hasCounter()));
                    }
                    else respondError(reply,id,"未対応の計測操作です。");
                } catch(Exception error){respondError(reply,id,"計測操作を確認できませんでした。");}
            });
        }
        if(BuildConfig.DEBUG&&initialPageForTests!=null)initialPageForTests.accept(web);
        else {
            String path=push.openPath(getIntent());
            web.loadUrl(ORIGIN+(path==null?"/dashboard":path));
        }
    }
    static void setInitialPageForTests(Consumer<WebView> initialPage){
        if(!BuildConfig.DEBUG)throw new IllegalStateException();
        initialPageForTests=initialPage;
    }
    private boolean trustedPage(){return !isDestroyed()&&!isFinishing()&&web!=null&&AppNavigation.trusted(web.getUrl());}
    private void pushChanged(){if(trustedPage())web.evaluateJavascript("window.dispatchEvent(new Event('foope-notifications-changed'));",null);}
    private void requestPush(Consumer<JSONObject> completion){
        if(!activityVisible||isDestroyed()||isFinishing())return;
        push.accept();
        if(Build.VERSION.SDK_INT>=33&&!granted(Manifest.permission.POST_NOTIFICATIONS)){
            pendingPushPermission=completion;
            try{requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},105);}
            catch(RuntimeException ignored){pendingPushPermission=null;push.status(value->{completion.accept(value);pushChanged();});}
        }else push.status(value->runOnUiThread(()->{completion.accept(value);pushChanged();}));
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        // Consume this navigation directly; do not replace the activity's launch identity.
        String path=push.openPath(intent);
        if(path!=null&&web!=null&&trustedPage())web.loadUrl(ORIGIN+path);
    }
    void setGoogleCredentialProvider(GoogleAuthFlow.Provider provider){
        if(googleAuth!=null)googleAuth.close();
        googleAuth=new GoogleAuthFlow(provider,()->!isDestroyed()&&!isFinishing()&&web!=null
            &&AppNavigation.trusted(web.getUrl())&&java.util.Objects.equals(googlePageUrl,web.getUrl()));
    }
    private void googlePageChanged(String url,boolean newDocument){
        if(newDocument||!java.util.Objects.equals(googlePageUrl,url))pushPageGeneration++;
        if(googleAuth!=null&&(newDocument||!java.util.Objects.equals(googlePageUrl,url)))googleAuth.pageChanged();
        googlePageUrl=url;
    }
    private GoogleAuthFlow.Reply googleReply(JavaScriptReplyProxy reply,String id){
        return new GoogleAuthFlow.Reply(){
            @Override public void success(String credential){
                try{respond(reply,id,credential==null?new JSONObject().put("cleared",true):new JSONObject().put("credential",credential));}
                catch(Exception ignored){respondError(reply,id,GoogleAuthFlow.ERROR);}
            }
            @Override public void error(String message){respondError(reply,id,message);}
        };
    }
    private boolean openBrowser(Uri uri){
        try{startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));return true;}
        catch(Exception ignored){return false;}
    }
    private void showConnectionError(){if(googleAuth!=null)googleAuth.pageChanged();progress.setVisibility(View.GONE);connectionError.setVisibility(View.VISIBLE);}
    private boolean hasCounter(){return ((SensorManager)getSystemService(SENSOR_SERVICE)).getDefaultSensor(Sensor.TYPE_STEP_COUNTER)!=null;}
    private void beginRun(JSONObject command,JavaScriptReplyProxy reply,String id){
        if(!activityVisible||isFinishing()||isDestroyed()){
            respondError(reply,id,"アプリを開いた状態で計測を開始してください。");return;
        }
        if(!granted(Manifest.permission.ACCESS_FINE_LOCATION)||(hasCounter()&&Build.VERSION.SDK_INT>=29&&!granted(Manifest.permission.ACTIVITY_RECOGNITION))){
            respondError(reply,id,"位置情報と身体活動の許可が必要です。設定を確認して再試行してください。");return;
        }
        int reservation=RunService.prepareStart();
        if(reservation==0){respondError(reply,id,"別の走行を計測中、または終了処理中です。");return;}
        reservedRunStart=reservation;
        startingRunSession=command.optString("session_id");
        Intent intent=new Intent(this,RunService.class).putExtra("session",command.optString("session_id"))
            .putExtra("token",command.optString("access_token")).putExtra("fast",command.optBoolean("high_frequency",false))
            .putExtra("reservation",reservation);
        RunService.awaitStart(reservation,value->{
            if(reservedRunStart!=reservation)return;
            clearRunStart();
            if(value.optBoolean("active"))respond(reply,id,value);
            else respondError(reply,id,value.optString("error","計測サービスを開始できませんでした。"));
        });
        startTimeout=()->{
            if(reservedRunStart!=reservation)return;
            RunService.abandonStart(reservation,"計測サービスの開始を確認できませんでした。アプリを開いて再試行してください。");
            clearRunStart();
        };
        runHandler.postDelayed(startTimeout,10000);
        // Location while-in-use permission is valid here; never launch from a background callback.
        // Reply only once the claimed service has entered foreground and started its inputs.
        try {startForegroundService(intent);}
        catch(Exception error){
            RunService.abandonStart(reservation,"計測サービスを開始できませんでした。アプリを開いて再試行してください。");
            clearRunStart();
        }
    }
    void armRunPermission(String session,Consumer<Boolean> completion){
        requestingRunPermission=true;
        startingRunSession=session;
        pendingRunPermission=completion;
    }
    private void completeRunPermission(boolean proceed){
        Consumer<Boolean> completion=pendingRunPermission;
        pendingRunPermission=null;
        if(completion!=null)completion.accept(proceed);
    }
    private void disarmRunStart(){
        completeRunPermission(false);
        int reservation=reservedRunStart;
        // abandonStart resolves the pending reply synchronously; let it clear this reservation.
        RunService.abandonStart(reservation);
        clearRunStart();
    }
    private void clearRunStart(){
        if(startTimeout!=null)runHandler.removeCallbacks(startTimeout);
        startTimeout=null;
        reservedRunStart=0;
        startingRunSession=null;
    }
    private void respond(JavaScriptReplyProxy reply,String id,JSONObject data){try{reply.postMessage(new JSONObject().put("id",id).put("data",data).toString());}catch(Exception ignored){}}
    private void respondError(JavaScriptReplyProxy reply,String id,String error){try{reply.postMessage(new JSONObject().put("id",id).put("error",error).toString());}catch(Exception ignored){}}
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] result){
        super.onRequestPermissionsResult(code,permissions,result);
        if(code==101&&geoCallback!=null){geoCallback.invoke(geoOrigin,granted(Manifest.permission.ACCESS_FINE_LOCATION),false);geoCallback=null;}
        if(code==102){
            requestingRunPermission=false;
            completeRunPermission(activityVisible&&!isFinishing()&&!isDestroyed()&&trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())));
        }
        if(code==104&&healthPermissionReply!=null){if(healthImport!=null)respond(healthPermissionReply,healthPermissionId,healthImport.state());healthPermissionReply=null;healthPermissionId=null;}
        if(code==105&&pendingPushPermission!=null){
            Consumer<JSONObject> completion=pendingPushPermission;pendingPushPermission=null;
            push.status(value->runOnUiThread(()->{if(!isDestroyed()){completion.accept(value);pushChanged();}}));
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==103&&chooser!=null){
            Uri[] selected=WebChromeClient.FileChooserParams.parseResult(result,data);
            ArrayList<Uri> readable=new ArrayList<>();
            if(selected!=null && selected.length<=16 && trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))for(Uri uri:selected){
                if(!"content".equals(uri.getScheme()) || uri.getAuthority()==null || uri.getAuthority().startsWith(getPackageName()))continue;
                try(android.content.res.AssetFileDescriptor ignored=getContentResolver().openAssetFileDescriptor(uri,"r")){if(ignored!=null)readable.add(uri);}
                catch(Exception ignored){/* Reject unreadable or private resources. */}
            }
            chooser.onReceiveValue(readable.isEmpty()?null:readable.toArray(new Uri[0]));chooser=null;
        }
    }
    @Override protected void onStart(){super.onStart();activityVisible=true;}
    @Override protected void onStop(){activityVisible=false;disarmRunStart();super.onStop();}
    @Override protected void onResume(){
        super.onResume();if(web!=null)web.onResume();
        if(!(BuildConfig.DEBUG&&initialPageForTests!=null)&&push!=null&&push.needsFirstPrompt()){
            web.post(()->{
                if(activityVisible&&!isDestroyed()&&!isFinishing()&&pendingPushPermission==null&&!requestingRunPermission&&geoCallback==null&&healthPermissionReply==null){
                    firstPushPrompt=push.firstPrompt(this,()->requestPush(value->{}));
                    if(firstPushPrompt!=null)firstPushPrompt.setOnDismissListener(dialog->pushChanged());
                }
            });
        }
    }
    @Override protected void onPause(){if(web!=null)web.onPause();super.onPause();}
    @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override public void onDestroy(){pendingPushPermission=null;if(firstPushPrompt!=null){firstPushPrompt.setOnDismissListener(null);firstPushPrompt.dismiss();firstPushPrompt=null;}if(googleAuth!=null)googleAuth.close();disarmRunStart();if(chooser!=null)chooser.onReceiveValue(null);if(healthImport!=null)healthImport.close();web.destroy();super.onDestroy();}
}
