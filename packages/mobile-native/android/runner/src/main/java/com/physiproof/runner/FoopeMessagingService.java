package com.physiproof.runner;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/** Data-only delivery. No authenticated API request, user token, GPS or dynamic text. */
public final class FoopeMessagingService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage message){
        if(message.getNotification()==null)new PushNotifications(this).receive(message.getData());
    }
    @Override public void onNewToken(String token){
        // Firebase owns its registration token. The trusted Web client re-registers on next open.
        // Never persist or retrieve Foope authentication credentials in this service.
    }
}
