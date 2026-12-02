package com.physiproof.runner;

import java.util.HashMap;
import java.util.Map;
import org.junit.Test;
import static org.junit.Assert.*;

public class PushPayloadTest {
    private static final String BINDING="00000000-0000-4000-8000-000000000001";
    private static final String BATTLE="00000000-0000-4000-8000-000000000002";
    private static final String NOTICE="00000000-0000-4000-8000-000000000003";
    private Map<String,String> data(){return new HashMap<>(Map.of("notification_id",NOTICE,"battle_id",BATTLE,"binding_id",BINDING,"type","battle_invitation"));}
    @Test public void onlyCurrentInstallationBindingCanDisplay(){
        assertNotNull(PushPayload.parse(data(),BINDING));
        assertNull(PushPayload.parse(data(),null));
        assertNull(PushPayload.parse(data(),BATTLE));
        for(String field:new String[]{"notification_id","battle_id","binding_id","type"}){
            Map<String,String> invalid=data();invalid.remove(field);assertNull(PushPayload.parse(invalid,BINDING));
            invalid=data();invalid.put(field,"https://foreign.invalid/?access_token=bad");assertNull(PushPayload.parse(invalid,BINDING));
        }
    }
    @Test public void bodyAndTapAreFixedAndCannotCarryPrivateTextOrActions(){
        PushPayload invitation=PushPayload.parse(data(),BINDING);
        assertEquals("/dashboard?tab=team&battle_invitation="+BATTLE,invitation.path());
        assertEquals("foope：対戦の招待",invitation.title());
        assertEquals("アプリを開いて招待内容を確認してください。",invitation.body());
        Map<String,String> ended=data();ended.put("type","battle_ended");
        assertEquals("foope：対戦が終了しました",PushPayload.parse(ended,BINDING).title());
        Map<String,String> injected=data();injected.put("url","https://foreign.invalid/");
        assertNull(PushPayload.parse(injected,BINDING));
    }
    @Test public void validatesFullUuidRatherThanPermissiveHexAndDashes(){
        assertFalse(PushPayload.uuid("------------------------------------"));
        assertFalse(PushPayload.uuid(BATTLE+"&accept=true"));
        assertFalse(PushPayload.uuid("00000000-0000-4000-8000-00000000000g"));
    }
}
