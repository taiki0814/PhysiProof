import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BattleMemberManagement, { decideBattleMember, finishTeamBattle, loadBattleMembers } from './BattleMemberManagement';
import BattleRulesHelp from './BattleRulesHelp';

const battleId = '44444444-4444-4444-8444-444444444444';
const member = { user_id: '55555555-5555-4555-8555-555555555555', name: '合成データのメンバー', participation_status: 'pending', admitted_at: null };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'physiproof_access_token' ? 'synthetic-token' : null });
  vi.stubGlobal('window', { dispatchEvent: vi.fn() });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('battle management API contract', () => {
  it('finishes with authenticated POST and no JSON body', async () => {
    fetchMock.mockResolvedValue(response({ success: true }));
    await finishTeamBattle(battleId);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`/api/teams/battles/${battleId}/finish`);
    expect(options.method).toBe('POST');
    expect(options.body).toBeUndefined();
    expect(new Headers(options.headers).get('Authorization')).toBe('Bearer synthetic-token');
  });

  it('loads members with cancellation and requires an explicit true management permission', async () => {
    const controller = new AbortController();
    for (const can_manage of [true, false, undefined, 'true']) {
      fetchMock.mockResolvedValueOnce(response({ success: true, can_manage, members: [member] }));
      const result = await loadBattleMembers(battleId, controller.signal);
      expect(result.can_manage).toBe(can_manage === true);
      expect(result.members).toEqual([member]);
    }
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`/api/teams/battles/${battleId}/members`);
    expect(options.method).toBe('GET');
    expect(options.signal).toBe(controller.signal);
  });

  it.each(['accept', 'reject'] as const)('posts only the member ID and %s decision', async decision => {
    fetchMock.mockResolvedValue(response({ success: true }));
    await decideBattleMember(battleId, member.user_id, decision);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`/api/teams/battles/${battleId}/members`);
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ user_id: member.user_id, decision });
  });

  it('shows server errors and retains the shared client expired-session behavior', async () => {
    fetchMock.mockResolvedValue(response({ error: '合成データ：リーダー権限がありません' }, 401));
    await expect(finishTeamBattle(battleId)).rejects.toThrow('合成データ：リーダー権限がありません');
    expect(window.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'physiproof-session-expired' }));
    fetchMock.mockResolvedValue(response({ success: false }));
    await expect(decideBattleMember(battleId, member.user_id, 'accept')).rejects.toThrow('参加の承認・拒否を保存できませんでした');
    fetchMock.mockResolvedValue(new Response('<html>Unavailable</html>', { status: 503 }));
    await expect(finishTeamBattle(battleId)).rejects.toThrow('対戦を終了できませんでした');
  });

  it('rejects malformed membership data rather than displaying actionable rows', async () => {
    for (const members of [null, [{ ...member, participation_status: 'unexpected' }], [{ ...member, admitted_at: undefined }]]) {
      fetchMock.mockResolvedValue(response({ success: true, can_manage: true, members }));
      await expect(loadBattleMembers(battleId, new AbortController().signal)).rejects.toThrow('メンバー情報を確認できませんでした');
    }
  });
});

describe('battle management initial presentation', () => {
  it('starts collapsed and does not request members before the leader opens it', () => {
    const html = renderToStaticMarkup(<BattleMemberManagement battleId={battleId} disabled={false} onBusyChange={() => {}} />);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('途中参加メンバーを管理');
    expect(html).not.toContain('参加を承認');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('makes early settlement and late admission help discoverable', () => {
    const html = renderToStaticMarkup(<BattleRulesHelp />);
    expect(html).toContain('途中終了と得点確定');
    expect(html).toContain('新規メンバーの途中参加');
    expect(html).toContain('途中参加の承認の説明を表示');
  });
});
