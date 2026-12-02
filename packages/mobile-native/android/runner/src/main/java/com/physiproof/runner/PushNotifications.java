package com.physiproof.runner;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;
import org.json.JSONObject;

/** Persists only consent, a non-secret installation binding and bounded notification dedupe IDs. */
final class PushNotifications {
    static final String PREFERENCES="foope-push",ACTION_OPEN="com.physiproof.runner.OPEN_BATTLE";
    private static final String CHANNEL="battles",TAG="foope-push:";
    private static final Object LOCK=new Object();
    private static int generation;
    interface TokenProvider{void get(Consumer<String> completion);}
    private static TokenProvider testProvider;
    private final Context context;
    PushNotifications(Context context){this.context=context.getApplicationContext();}
    static void setTokenProviderForTests(TokenProvider provider){
        if(!BuildConfig.DEBUG)throw new IllegalStateException();
        testProvider=provider;
    }
    private SharedPreferences preferences(){return context.getSharedPreferences(PREFERENCES,Context.MODE_PRIVATE);}
    private boolean osGranted(){
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        NotificationChannel channel=manager.getNotificationChannel(CHANNEL);
        return (Build.VERSION.SDK_INT<33||context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)
            &&manager.areNotificationsEnabled()&&(channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }
    private boolean configured(){
        if(BuildConfig.DEBUG&&testProvider!=null)return true;
        // Public Firebase resources are supplied by the parent task; no google-services plugin or secrets.
        try{
            FirebaseApp app=FirebaseApp.initializeApp(context);
            if(app==null)return false;
            var options=app.getOptions();
            return present(options.getApplicationId())&&present(options.getApiKey())
                &&present(options.getProjectId())&&present(options.getGcmSenderId());
        }
        catch(RuntimeException ignored){return false;}
    }
    private static boolean present(String value){return value!=null&&!value.isEmpty();}
    String permission(){
        String choice=preferences().getString("choice","");
        if(choice.isEmpty())return "not_requested";
        return choice.equals("enabled")&&osGranted()?"granted":"denied";
    }
    void status(Consumer<JSONObject> completion){
        int expected; synchronized(LOCK){expected=generation;}
        boolean supported=configured();
        if(!supported||!permission().equals("granted")){completion.accept(state(supported,null));return;}
        Consumer<String> reply=token->{
            synchronized(LOCK){completion.accept(state(supported,expected==generation&&permission().equals("granted")?token:null));}
        };
        if(BuildConfig.DEBUG&&testProvider!=null){testProvider.get(reply);return;}
        try{
            FirebaseMessaging messaging=FirebaseMessaging.getInstance();
            messaging.setAutoInitEnabled(false);
            messaging.getToken().addOnCompleteListener(task->reply.accept(task.isSuccessful()?task.getResult():null));
        }catch(RuntimeException ignored){reply.accept(null);}
    }
    private JSONObject state(boolean supported,String token){
        JSONObject value=new JSONObject();
        try{value.put("supported",supported).put("permission",permission()).put("token",token==null?JSONObject.NULL:token);}catch(Exception ignored){}
        return value;
    }
    boolean needsFirstPrompt(){return !preferences().getBoolean("prompt_seen",false);}
    AlertDialog firstPrompt(Activity activity,Runnable request){
        if(!needsFirstPrompt())return null;
        // Record before displaying, so activity recreation or a declined prompt never causes nagging.
        preferences().edit().putBoolean("prompt_seen",true).apply();
        return new AlertDialog.Builder(activity).setTitle("アプリを閉じていても通知を受け取りますか？")
            .setMessage("対戦の招待や終了を端末に通知します。許可しなくてもアプリ内のお知らせは利用できます。通知には相手やチームの名前を表示しません。あとでアプリ内から変更できます。")
            .setPositiveButton("通知を許可",(dialog,which)->request.run())
            .setNegativeButton("今はしない",(dialog,which)->decline())
            .setOnCancelListener(dialog->decline()).show();
    }
    void accept(){preferences().edit().putBoolean("prompt_seen",true).putString("choice","enabled").apply();}
    private void decline(){preferences().edit().putString("choice","denied").apply();clear();}
    void bind(String binding){
        if(!PushPayload.uuid(binding)||!permission().equals("granted"))throw new IllegalArgumentException();
        synchronized(LOCK){
            binding=binding.toLowerCase(Locale.ROOT);
            if(!binding.equals(preferences().getString("binding_id",null)))clear();
            preferences().edit().putString("binding_id",binding).commit();
        }
    }
    void clear(){
        synchronized(LOCK){
            generation++;
            String[] known=preferences().getString("seen_ids","").split("\n");
            preferences().edit().remove("binding_id").remove("seen_ids").commit();
            NotificationManager manager=context.getSystemService(NotificationManager.class);
            // notify() is asynchronous in system_server. Cancel known IDs even if they are not
            // yet present in getActiveNotifications(), so logout cannot leave a queued alert.
            for(String id:known)if(PushPayload.uuid(id))manager.cancel(TAG+id,0);
            for(var active:manager.getActiveNotifications())if(active.getTag()!=null&&active.getTag().startsWith(TAG))manager.cancel(active.getTag(),active.getId());
        }
    }
    void receive(Map<String,String> data){
        synchronized(LOCK){
            if(!permission().equals("granted"))return;
            PushPayload payload=PushPayload.parse(data,preferences().getString("binding_id",null));
            if(payload==null)return;
            ArrayList<String> seen=new ArrayList<>(Arrays.asList(preferences().getString("seen_ids","").split("\n")));
            if(seen.contains(payload.notificationId))return;
            seen.remove("");seen.add(payload.notificationId);
            while(seen.size()>128)seen.remove(0);
            if(!preferences().edit().putString("seen_ids",String.join("\n",seen)).commit())return;
            NotificationManager manager=context.getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel(CHANNEL,"対戦のお知らせ",NotificationManager.IMPORTANCE_DEFAULT));
            Intent intent=new Intent(context,MainActivity.class).setAction(ACTION_OPEN)
                .setData(Uri.parse(AppNavigation.ORIGIN+payload.path())).putExtra("binding_id",payload.bindingId)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent open=PendingIntent.getActivity(context,0,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            Notification notification=new Notification.Builder(context,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(payload.title()).setContentText(payload.body()).setContentIntent(open)
                .setAutoCancel(true).setCategory(Notification.CATEGORY_SOCIAL).setVisibility(Notification.VISIBILITY_PRIVATE).build();
            try{manager.notify(TAG+payload.notificationId,0,notification);}catch(SecurityException ignored){}
        }
    }
    String openPath(Intent intent){
        if(intent==null||!ACTION_OPEN.equals(intent.getAction()))return null;
        Uri uri=intent.getData();
        if(uri==null||!AppNavigation.trusted(uri.toString())||!"/dashboard".equals(uri.getPath())||!"team".equals(uri.getQueryParameter("tab")))return null;
        String battle=uri.getQueryParameter("battle_invitation"),binding=intent.getStringExtra("binding_id");
        synchronized(LOCK){
            if(!PushPayload.uuid(battle)||!PushPayload.uuid(binding)||!binding.equals(preferences().getString("binding_id",null)))return null;
        }
        return "/dashboard?tab=team&battle_invitation="+battle.toLowerCase(Locale.ROOT);
    }
}
