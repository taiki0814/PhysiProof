import { describe, expect, it } from 'vitest';
import { battleNotificationId, battleNotificationFromSearch, battleNotificationPath } from './battleNotificationNavigation';
const id='00000000-0000-4000-8000-000000000001';
describe('battle notification navigation',()=>{
  it('uses only a battle UUID in a fixed local dashboard URL',()=>{
    expect(battleNotificationFromSearch(`?tab=team&battle_invitation=${id}`)).toBe(id);
    expect(battleNotificationPath(id.toUpperCase())).toBe(`/dashboard?tab=team&battle_invitation=${id}`);
    for(const bad of [null,{},'https://example.com',`${id}&tab=admin`,`${id}/`,`${id}#x`]){
      expect(battleNotificationId(bad)).toBeNull();
      expect(battleNotificationPath(String(bad))).toBeNull();
    }
  });
});
