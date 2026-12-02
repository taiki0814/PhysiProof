package com.physiproof.runner;

import java.util.Locale;
import java.util.Map;

/** Fixed, public ID-only push contract. Never interprets server-supplied text or URLs. */
final class PushPayload {
    final String notificationId,battleId,bindingId,type;
    private PushPayload(String notificationId,String battleId,String bindingId,String type){
        this.notificationId=notificationId;this.battleId=battleId;this.bindingId=bindingId;this.type=type;
    }
    static boolean uuid(String value){return value!=null&&value.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}");}
    static PushPayload parse(Map<String,String> data,String binding){
        if(data==null||data.size()!=4||!uuid(binding))return null;
        String id=data.get("notification_id"),battle=data.get("battle_id"),owner=data.get("binding_id"),type=data.get("type");
        if(!uuid(id)||!uuid(battle)||!uuid(owner)||!owner.equalsIgnoreCase(binding)
            ||!("battle_invitation".equals(type)||"battle_ended".equals(type)))return null;
        return new PushPayload(id.toLowerCase(Locale.ROOT),battle.toLowerCase(Locale.ROOT),owner.toLowerCase(Locale.ROOT),type);
    }
    String path(){return "/dashboard?tab=team&battle_invitation="+battleId;}
    String title(){return type.equals("battle_invitation")?"foope：対戦の招待":"foope：対戦が終了しました";}
    String body(){return type.equals("battle_invitation")?"アプリを開いて招待内容を確認してください。":"アプリを開いて結果を確認してください。";}
}
