import { describe, expect, it } from 'vitest';
import { battleInvitationIssue } from './battleInvitation';

const now = Date.parse('2026-12-01T00:00:00Z');
const valid = { opponentCount: 1, startsAt: '2026-12-01T01:00:00Z', endsAt: '2026-12-01T02:00:00Z', spotsEnabled: false, regionReady: false };
describe('battle invitation prerequisites', () => {
  it('explains the formerly silent disabled state without requesting GPS or sending an invitation', () => {
    expect(battleInvitationIssue({ ...valid, opponentCount: 0 }, now)).toContain('対戦相手');
    expect(battleInvitationIssue({ ...valid, spotsEnabled: true }, now)).toContain('リーダーの現在地を確認');
    expect(battleInvitationIssue({ ...valid, spotsEnabled: true, regionReady: true }, now)).toBeNull();
    expect(battleInvitationIssue(valid, now)).toBeNull();
    expect(battleInvitationIssue({...valid,chestsEnabled:true},now)).toContain('リーダーの現在地を確認');
    expect(battleInvitationIssue({...valid,chestsEnabled:true,regionReady:true},now)).toBeNull();
  });
  it('reports blank, invalid, reversed and elapsed dates before GPS / submission', () => {
    for (const startsAt of ['', 'invalid']) expect(battleInvitationIssue({ ...valid, startsAt }, now)).toContain('入力');
    expect(battleInvitationIssue({ ...valid, endsAt: '' }, now)).toContain('入力');
    expect(battleInvitationIssue({ ...valid, endsAt: valid.startsAt }, now)).toContain('より後');
    expect(battleInvitationIssue(valid, Date.parse(valid.startsAt))).toContain('未来');
  });
});
