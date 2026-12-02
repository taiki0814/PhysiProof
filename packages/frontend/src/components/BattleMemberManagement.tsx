import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { battleMemberListSchema, type BattleMemberList } from '@my-app/shared';
import client from '../lib/hc';

export type BattleMember = BattleMemberList['members'][number];

const managementClient = client.api.teams.battles[':id'];

async function readResult(response: Response, fallback: string): Promise<Record<string, unknown>> {
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object' || !('success' in data) || data.success !== true) {
    throw new Error(data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' ? data.error : fallback);
  }
  return data as Record<string, unknown>;
}

export async function finishTeamBattle(battleId: string): Promise<void> {
  await readResult(await managementClient.finish.$post({ param: { id: battleId } }), '対戦を終了できませんでした。');
}

export async function loadBattleMembers(battleId: string, signal: AbortSignal): Promise<BattleMemberList> {
  const data = await readResult(await managementClient.members.$get({ param: { id: battleId } }, { init: { signal } }), 'メンバーを読み込めませんでした。');
  const parsed = battleMemberListSchema.safeParse({ ...data, can_manage: data.can_manage === true });
  if (!parsed.success) throw new Error('メンバー情報を確認できませんでした。再読み込みしてください。');
  return parsed.data;
}

export async function decideBattleMember(battleId: string, userId: string, decision: 'accept' | 'reject'): Promise<void> {
  await readResult(await managementClient.members.$post({ param: { id: battleId }, json: { user_id: userId, decision } }), '参加の承認・拒否を保存できませんでした。');
}

const memberStatus = { active: '参加可', pending: '承認待ち', rejected: '参加を拒否' };

interface BattleMemberManagementProps {
  battleId: string;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}

export default function BattleMemberManagement({ battleId, disabled, onBusyChange }: BattleMemberManagementProps) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<BattleMemberList | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const panelId = useId();
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const mutation = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    try {
      const data = await loadBattleMembers(battleId, controller.signal);
      if (mounted.current && !controller.signal.aborted) setResult(data);
    } catch (e) {
      if (mounted.current && !controller.signal.aborted) {
        // A stale permission must never leave actionable controls after a failed reload.
        setResult(null);
        setError(e instanceof Error ? e.message : 'メンバーを読み込めませんでした。');
      }
    } finally {
      if (mounted.current && !controller.signal.aborted) setLoading(false);
    }
  }, [battleId]);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const refreshVisible = () => {
      if (document.visibilityState === 'visible' && !mutation.current) void refresh();
    };
    const interval = window.setInterval(refreshVisible, 30_000);
    window.addEventListener('focus', refreshVisible);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refreshVisible); request.current?.abort(); };
  }, [open, refresh]);

  const decide = async (member: BattleMember, decision: 'accept' | 'reject') => {
    if (disabled || mutation.current || loading || !result?.can_manage) return;
    mutation.current = true;
    setSaving(member.user_id);
    onBusyChange(true);
    setError(null);
    setSuccess(null);
    try {
      await decideBattleMember(battleId, member.user_id, decision);
      if (!mounted.current) return;
      setSuccess(decision === 'accept' ? `${member.name}さんの参加を承認しました。承認後に開始した走行から対戦に参加できます。` : `${member.name}さんの参加を拒否しました。通常の個人・チーム活動には影響しません。`);
      await refresh();
    } catch (e) {
      if (mounted.current) {
        setError(e instanceof Error ? e.message : '参加の承認・拒否を保存できませんでした。');
        // Recheck server permissions before permitting another decision.
        setResult(null);
      }
    } finally {
      mutation.current = false;
      onBusyChange(false);
      if (mounted.current) setSaving(null);
    }
  };

  return <section className="pp-battle-management" aria-label="自チームの途中参加メンバー">
    <button type="button" className="pp-battle-control" aria-expanded={open} aria-controls={panelId} disabled={!!saving}
      onClick={() => setOpen(value => !value)}>途中参加メンバーを{open ? '閉じる' : '管理'}</button>
    {open && <div id={panelId} className="pp-battle-management-body" aria-busy={loading || !!saving}>
      <p>自チームの新規メンバーだけを承認・拒否できます。承認後に開始した走行から対戦に参加できます。承認前の走行やスポット獲得に、対戦の距離得点・初回ボーナスはさかのぼって付きません。</p>
      <p>通常の個人・チーム活動には影響しません。共有型では、通常のチーム領域の変化や対戦外チームの干渉は従来どおり反映されます。</p>
      <button type="button" className="pp-battle-control" disabled={loading || !!saving || disabled} onClick={() => void refresh()}>メンバーを再読み込み</button>
      {loading && <p role="status">メンバーを読み込んでいます…</p>}
      {error && <p role="alert" className="pp-battle-action-error">{error}</p>}
      {success && <p role="status" className="pp-battle-action-success">{success}</p>}
      {result && <>
        {!result.can_manage && <p role="status">現在はメンバーを管理できません。自チームの現リーダーが、承認済みの開始待ち・対戦中の対戦で操作できます。</p>}
        <p>表示中の承認待ち：{result.members.filter(member => member.participation_status === 'pending').length}人</p>
        {result.members.length === 0 ? <p>表示できるメンバーはいません。</p> : <ul className="pp-battle-member-list">
          {result.members.map(member => <li key={member.user_id} className="pp-battle-member">
            <div className="pp-battle-member-heading"><strong>{member.name}</strong><span>{memberStatus[member.participation_status]}</span></div>
            {member.admitted_at && <p>{Date.parse(member.admitted_at) === 0
              ? '対戦開始時の参加メンバー'
              : `参加承認：${new Date(member.admitted_at).toLocaleString('ja-JP')}`}</p>}
            {result.can_manage && member.participation_status === 'pending' && <div className="pp-battle-control-row">
              <button type="button" className="pp-battle-control pp-battle-control-accept" aria-label={`${member.name}さんの参加を承認`}
                disabled={disabled || loading || !!saving} onClick={() => void decide(member, 'accept')}>参加を承認</button>
              <button type="button" className="pp-battle-control pp-battle-control-danger" aria-label={`${member.name}さんの参加を拒否`}
                disabled={disabled || loading || !!saving} onClick={() => void decide(member, 'reject')}>参加を拒否</button>
            </div>}
            {saving === member.user_id && <p role="status">参加の判断を保存しています…</p>}
          </li>)}
        </ul>}
      </>}
    </div>}
  </section>;
}
