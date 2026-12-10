import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { MAX_TEAM_BATTLE_OPPONENTS, battleRegionResponseSchema,battleLifetimeTextSchema,parseBattleLifetimeHours,type BattleLifetimeText } from '@my-app/shared';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import type { Team, TeamBattleSummary, BattleRegionResponse } from '@my-app/shared';
import client from '../lib/hc';
import AppIcon from './AppIcon';
import InfoHint from './InfoHint';
import BattleRulesHelp from './BattleRulesHelp';
import BattleMemberManagement, { finishTeamBattle } from './BattleMemberManagement';
import { readBattleLocation } from '../lib/battleLocation';
import { battleInvitationIssue } from '../lib/battleInvitation';
import './TeamBattlesPanel.css';
import { battleChestOptionsSchema,opponentSearchResultSchema,type BattleChestOptions,type OpponentSearchResult } from '@my-app/shared';

type TeamSummary = Pick<Team, 'id' | 'name' | 'owner_id'>;

interface TeamBattlesPanelProps {
  currentUserId: string;
  currentTeam: TeamSummary | null;
  teams: TeamSummary[];
  requestedBattleId?: string | null;
}

const toDateTimeLocal = (date: Date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
};

const getDefaultPeriod = () => {
  const starts = new Date();
  starts.setMinutes(starts.getMinutes() + 5, 0, 0);
  const ends = new Date(starts);
  ends.setDate(ends.getDate() + 1);
  return { starts: toDateTimeLocal(starts), ends: toDateTimeLocal(ends) };
};

const formatDateTime = (value: string) => new Date(value).toLocaleString('ja-JP', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
});

const formatSigned = (value: number, digits: number) => `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;

const statusLabels: Record<TeamBattleSummary['display_status'], string> = {
  pending: '承認待ち',
  accepted: '承認済み',
  scheduled: '開始待ち',
  active: '対戦中',
  completed: '終了',
  rejected: '辞退により中止',
  expired: '承認期限切れ',
  cancelled: '申込取消'
};

export const TeamBattlesPanel: React.FC<TeamBattlesPanelProps> = ({ currentUserId, currentTeam, requestedBattleId }) => {
  const initialPeriod = useMemo(getDefaultPeriod, []);
  const [opponentTeamIds, setOpponentTeamIds] = useState<string[]>([]);
  const [startsAt, setStartsAt] = useState(initialPeriod.starts);
  const [endsAt, setEndsAt] = useState(initialPeriod.ends);
  const [battles, setBattles] = useState<TeamBattleSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<'isolated' | 'shared'>('isolated');
  const [spotsEnabled, setSpotsEnabled] = useState(true);
  const [chestsEnabled,setChestsEnabled]=useState(false),[buffIds,setBuffIds]=useState<string[]>([]);
  const [chestOptions,setChestOptions]=useState<BattleChestOptions>();
  const [optionsError,setOptionsError]=useState(''),[optionsRefresh,setOptionsRefresh]=useState(0);
  const [search,setSearch]=useState(''),[friendsOnly,setFriendsOnly]=useState(false),[offset,setOffset]=useState(0);
  const [opponentPage,setOpponentPage]=useState<OpponentSearchResult>({teams:[],has_more:false});
  const [searching,setSearching]=useState(false),[searchError,setSearchError]=useState('');
  const [selectedNames,setSelectedNames]=useState<Record<string,string>>({});
  const [region, setRegion] = useState<BattleRegionResponse | null>(null);
  const [preparingRegion, setPreparingRegion] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const requestInFlight = useRef(false);
  const feedbackId = useId();
  const [finishConfirmation, setFinishConfirmation] = useState<string | null>(null);
  const [finishingBattle, setFinishingBattle] = useState<string | null>(null);
  const [managingMembers, setManagingMembers] = useState(false);
  const [finishFeedback, setFinishFeedback] = useState<{ battleId: string; error: boolean; message: string } | null>(null);
  const finishInFlight = useRef(false);
  const focusedBattle = useRef<string | null>(null);
  useEffect(() => {
    if (!requestedBattleId || focusedBattle.current === requestedBattleId
      || !battles.some(battle => battle.id === requestedBattleId)) return;
    const card = document.getElementById(`team-battle-${requestedBattleId}`);
    if (card) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'start' });
      focusedBattle.current = requestedBattleId;
    }
  }, [requestedBattleId, battles]);
  const controlsBusy = isLoading || managingMembers;
  const lifetimeForm=useForm<BattleLifetimeText>({resolver:zodResolver(battleLifetimeTextSchema),defaultValues:{hours:'5'}});

  const isLeader = currentTeam?.owner_id === currentUserId;
  const opponents = opponentPage.teams;
  const invitationIssue = () => battleInvitationIssue({ opponentCount: opponentTeamIds.length, startsAt, endsAt, spotsEnabled,chestsEnabled, regionReady: !!region });
  useEffect(()=>{
    let active=true;setSearching(true);setSearchError('');
    const timer=window.setTimeout(()=>{void client.api.teams.opponents.$get({query:{q:search,friends_only:friendsOnly?'true':'false',offset}}).then(async r=>{
      const data=await r.json();if(!r.ok)throw new Error('対戦相手を検索できませんでした。');if(active)setOpponentPage(opponentSearchResultSchema.parse(data));
    }).catch(e=>{if(active){setOpponentPage({teams:[],has_more:false});setSearchError(e.message);}}).finally(()=>{if(active)setSearching(false);});},250);
    return()=>{active=false;window.clearTimeout(timer);};
  },[search,friendsOnly,offset,currentTeam?.id,currentUserId]);
  useEffect(()=>{let active=true;setChestOptions(undefined);setOptionsError('');void client.api.teams['battle-options'].$get().then(async r=>{
    if(!r.ok)throw new Error('宝箱設定を取得できません。');const options=battleChestOptionsSchema.parse(await r.json());if(active)setChestOptions(options);
  }).catch(()=>{if(active)setOptionsError('宝箱設定を取得できませんでした。');});return()=>{active=false;};},[currentUserId,currentTeam?.id,optionsRefresh]);
  useEffect(()=>{setOpponentTeamIds([]);setSelectedNames({});setBuffIds([]);setOffset(0);},[currentTeam?.id,currentUserId]);
  const hasPendingOrLiveBattle = battles.some((battle) => (
    battle.display_status === 'pending' || battle.display_status === 'scheduled' || battle.display_status === 'active'
  ));

  const refreshBattles = useCallback(async () => {
    try {
      const response = await client.api.teams.battles.$get();
      if (!response.ok) {
        setError('対戦情報を読み込めませんでした。DBマイグレーションが適用されているか確認してください。');
        return false;
      }
      const data = await response.json() as any;
      if (!data.success) throw new Error('対戦情報を読み込めませんでした。');
      setBattles(data.battles as TeamBattleSummary[]);
      return true;
    } catch (e) {
      console.error('Failed to fetch team battles:', e);
      setError('対戦情報を読み込めませんでした。');
      return false;
    }
  }, []);

  useEffect(() => {
    void refreshBattles();
    setRegion(null);
    setFinishConfirmation(null);
    setFinishFeedback(null);
  }, [refreshBattles, currentTeam?.id]);

  const handleFinishBattle = async (battleId: string) => {
    const battle = battles.find(item => item.id === battleId);
    const isHost = battle?.participants.some(participant => participant.team_id === currentTeam?.id && participant.role === 'host');
    if (controlsBusy || finishInFlight.current || finishConfirmation !== battleId || !isLeader || !isHost
      || battle?.display_status !== 'active' || battle.can_finish !== true) return;
    finishInFlight.current = true;
    setIsLoading(true);
    setFinishingBattle(battleId);
    setFinishFeedback(null);
    try {
      await finishTeamBattle(battleId);
      setFinishConfirmation(null);
      // Wait for server-settled scores; do not relabel a provisional score as final.
      setBattles(items => items.map(item => item.id === battleId ? { ...item, can_finish: false, can_manage_late_members: false } : item));
      const refreshed = await refreshBattles();
      setFinishFeedback({ battleId, error: false, message: refreshed
        ? '対戦を途中終了し、サーバーの終了時刻までの得点を確定しました。'
        : '対戦は終了しました。確定得点を読み込めませんでした。対戦情報を再読み込みしてください。' });
    } catch (e) {
      setFinishFeedback({ battleId, error: true, message: e instanceof Error ? e.message : '対戦を終了できませんでした。通信状態を確認して再試行してください。' });
    } finally {
      finishInFlight.current = false;
      setFinishingBattle(null);
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let refreshing = false;
    const refreshVisibleBattles = async () => {
      if (document.visibilityState !== 'visible' || refreshing) return;
      refreshing = true;
      try {
        await refreshBattles();
      } finally {
        refreshing = false;
      }
    };

    const interval = hasPendingOrLiveBattle ? window.setInterval(() => void refreshVisibleBattles(), 30_000) : undefined;
    window.addEventListener('focus', refreshVisibleBattles);
    document.addEventListener('visibilitychange', refreshVisibleBattles);
    return () => {
      if (interval !== undefined) window.clearInterval(interval);
      window.removeEventListener('focus', refreshVisibleBattles);
      document.removeEventListener('visibilitychange', refreshVisibleBattles);
    };
  }, [refreshBattles, hasPendingOrLiveBattle, currentTeam?.id]);

  const handlePrepareRegion = async () => {
    if (isLoading || requestInFlight.current) return;
    requestInFlight.current = true;
    setIsLoading(true); setPreparingRegion(true); setError(null); setSuccess(null); setRegion(null);
    setProgress('現在地を取得しています…');
    try {
      const location = await readBattleLocation();
      setProgress('都道府県の地図を確認しています…');
      const response = spotsEnabled?await client.api.teams['battle-region'].$post({ json: location }):await client.api.teams['chest-region'].$post({json:location});
      const data: unknown = await response.json();
      if (!response.ok) {
        const message = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' ? data.error : '都道府県を確認できませんでした。';
        throw new Error(message);
      }
      setRegion(battleRegionResponseSchema.parse(data));
    } catch (error) { setError(error instanceof Error ? error.message : '現在地を確認できませんでした。'); }
    finally { requestInFlight.current = false; setIsLoading(false); setPreparingRegion(false); setProgress(null); }
  };

  const handleCreateBattle = lifetimeForm.handleSubmit(async values => {
    if (isLoading || requestInFlight.current) return;
    setSuccess(null);
    const issue = invitationIssue();
    if (issue) { setError(issue); return; }

    requestInFlight.current = true;
    setIsLoading(true);
    setError(null);
    try {
      // Reacquire at submission so moving after preparation cannot silently
      // create a battle in a different prefecture or reuse an old GPS fix.
      setProgress(spotsEnabled ? '申し込み用の現在地を確認しています…' : '対戦を申し込んでいます…');
      const location = spotsEnabled||chestsEnabled ? await readBattleLocation() : null;
      setProgress('対戦を申し込んでいます…');
      const response = await client.api.teams.battles.$post({
        json: {
          opponent_team_ids: opponentTeamIds,
          starts_at: new Date(startsAt).toISOString(),
          ends_at: new Date(endsAt).toISOString(),
          map_mode: mapMode,
          territory_lifetime_hours:mapMode==='isolated'?parseBattleLifetimeHours(values.hours):null,
          spots_enabled: spotsEnabled,
          chests_enabled:chestsEnabled,chest_buff_ids:chestsEnabled?buffIds:[],
          ...(location && region ? { spot_scope: 'prefecture' as const,
            map_latitude: location.latitude, map_longitude: location.longitude,
            location_recorded_at: location.located_at, expected_prefecture_code: region.prefecture_code } : {}),
        }
      });
      const data = await response.json() as any;
      if (!response.ok || !data.success) {
        setError(('error' in data && data.error) || '対戦を申し込めませんでした。');
        return;
      }
      setSuccess(`${opponentTeamIds.length}チームへ対戦を申し込みました。相手チームの承認をお待ちください。`);
      setOpponentTeamIds([]);
      await refreshBattles();
    } catch (e) {
      setError(e instanceof Error ? e.message : '通信エラーが発生しました。');
    } finally {
      requestInFlight.current = false;
      setProgress(null);
      setIsLoading(false);
    }
  }, errors => {
    setSuccess(null);
    setError(errors.hours?.message || '入力内容を確認してください。');
  });

  const handleDecision = async (battleId: string, decision: 'accept' | 'reject') => {
    const battle = battles.find(b => b.id === battleId);
    if (decision === 'accept' && battle?.map_rules_version === 1 && !window.confirm(
      `${battle.map_mode === 'shared' ? '共有型：対戦外チームの領域奪取も勝敗に影響します。' : '専用型：通常マップに影響しない独立した対戦です。'}\n領域の消滅：${battle.territory_lifetime_hours==null?'期限なし':`取得から${battle.territory_lifetime_hours}時間`}\n${battle.prefecture_name ? `スポット配置県：${battle.prefecture_name}\n` : ''}スポット${battle.spots_enabled ? `${battle.spot_count}個・保持${battle.spot_holding_multiplier}倍・初回${battle.spot_capture_points}pt` : 'なし'}。\n対戦マップで配置とルールを確認しましたか？この設定で承認します。`)) return;
    setIsLoading(true);
    setSuccess(null);
    setError(null);
    try {
      const response = decision === 'accept'
        ? await client.api.teams.battles[':id'].accept.$post({ param: { id: battleId } })
        : await client.api.teams.battles[':id'].reject.$post({ param: { id: battleId } });
      const data = await response.json() as any;
      if (!response.ok || !data.success) {
        setError(('error' in data && data.error) || '対戦申請を処理できませんでした。');
        return;
      }
      await refreshBattles();
    } catch (e) {
      setError('通信エラーが発生しました。');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelBattle = async (battleId: string) => {
    if (!window.confirm('この対戦の申し込みを取り消しますか？相手チームにも中止として表示されます。')) return;

    setIsLoading(true);
    setSuccess(null);
    setError(null);
    try {
      const response = await client.api.teams.battles[':id'].$delete({ param: { id: battleId } });
      const data = await response.json() as any;
      if (!response.ok || !data.success) {
        setError(('error' in data && data.error) || '対戦申請を取り消せませんでした。');
        return;
      }
      await refreshBattles();
    } catch (e) {
      setError('通信エラーが発生しました。');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteHistory = async (battleId: string) => {
    if (!window.confirm('この対戦を自分の履歴一覧から削除しますか？対戦相手の履歴やチーム、対戦データには影響しません。')) return;

    setIsLoading(true);
    setSuccess(null);
    setError(null);
    try {
      const response = await client.api.teams.battles[':id'].history.$delete({ param: { id: battleId } });
      const data = await response.json() as any;
      if (!response.ok || !data.success) {
        setError(('error' in data && data.error) || '対戦履歴を削除できませんでした。');
        return;
      }
      await refreshBattles();
    } catch (e) {
      setError('通信エラーが発生しました。');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section className="pp-team-battles" style={{
      display: 'flex', flexDirection: 'column', gap: '1rem',
      borderRadius: '20px', border: '1px solid rgba(0, 212, 255, 0.18)',
      background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.045), rgba(255,255,255,0.015))'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
        <div>
          <div style={{ color: '#00d4ff', fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.08em' }}>TEAM BATTLE</div>
          <h3 style={{ margin: '0.25rem 0', color: '#fff', fontSize: '1.15rem' }}>チーム対戦</h3>
        </div>
        <InfoHint label="対戦ルール" text="全チームの承認で成立し、辞退で中止します。対戦中のオンライン走行・領域・保持時間で競います。詳細は下の「対戦の遊び方・得点ルール」と、各対戦カードの説明で確認してください。旧対戦のルール・得点は変更しません。" />
      </div>
      <BattleRulesHelp />
      {requestedBattleId && <p role="status" style={{color:'#9fe4d9',fontSize:'.8rem',lineHeight:1.7,margin:0}}>
        通知の対戦を強調表示しています。一覧に見つからない場合は、所属の変更や履歴の非表示などで閲覧できなくなっている可能性があります。
      </p>}

      {currentTeam && isLeader && (
        <form className="pp-team-battle-settings" noValidate onSubmit={handleCreateBattle} aria-busy={isLoading} style={{ display: 'grid', gap: '0.65rem' }}>
          <fieldset disabled={isLoading} style={{ display: 'grid', gap: '.65rem', margin: 0, padding: '.8rem', borderRadius: 10, border: '1px solid rgba(66,223,229,.25)' }}>
            <legend style={{ color: '#42dfe5', fontSize: '.8rem' }}>マップ・スポット</legend>
            <label style={{ display: 'grid', gap: '.4rem', fontSize: '.8rem', color: '#c8c8d0' }}>対戦マップ
              <select aria-label="対戦マップ形式" value={mapMode} onChange={e => {setMapMode(e.target.value as 'isolated' | 'shared');lifetimeForm.reset({hours:e.target.value==='shared'?'':'5'});}} style={{ padding: '.6rem', background: '#11131a', color: '#fff', border: '1px solid #445', borderRadius: 8, fontSize: 16, width: '100%' }}>
                <option value="isolated">専用型（参加チームのみ）</option>
                <option value="shared">共有型（外部の干渉あり）</option>
              </select>
            </label>
            {mapMode==='isolated'?<label style={{display:'grid',gap:8,color:'#c8c8d0',fontSize:14}}>領域が消えるまでの時間（時間）
              <input type="text" inputMode="decimal" placeholder="例：5、0.5（空欄は期限なし）" {...lifetimeForm.register('hours')} aria-invalid={!!lifetimeForm.formState.errors.hours} style={{width:'100%',minWidth:0,boxSizing:'border-box',minHeight:46,fontSize:16,padding:10,border:'1px solid #445',borderRadius:8,background:'#11131a',color:'#fff'}}/>
              {lifetimeForm.formState.errors.hours&&<span role="alert" style={{color:'#ffaaaa'}}>{lifetimeForm.formState.errors.hours.message}</span>}
              <InfoHint label="領域の消滅時間" text="数字を手入力します。0.5時間は30分、空欄は期限なしです。1分〜365日まで設定できます。取得した部分ごとに期限が付き、同じ場所を再び領域化するとその部分だけ更新します。失効すると支配・保持加点・スポット効果は止まりますが、それまでの保持得点と距離・個人実績は残ります。設定は申込後に変更できません。表示は約30秒ごとに更新します。"/>
            </label>:<small style={{color:'#ffd58a'}}>共有型では通常マップを消さないため、領域は期限なしです。</small>}
            {mapMode === 'shared' && <div role="note" style={{ color: '#ffd58a', fontSize: '.75rem' }}>対戦外チームの奪取も得点に影響します。古い領域はバフ対象外です。</div>}
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', color: '#fff', fontSize: '.8rem' }}><input type="checkbox" checked={spotsEnabled} onChange={e => {setSpotsEnabled(e.target.checked);setRegion(null);}} />スポットを配置する</label>
            <label><input type="checkbox" checked={chestsEnabled} disabled={!chestOptions} onChange={e=>setChestsEnabled(e.target.checked)}/>宝箱をランダム配置する{chestOptions?`（最大${chestOptions.settings.battle_count}箱）`:'（設定の読込待ち）'}</label>
            {optionsError&&<div role="alert">{optionsError}<button type="button" onClick={()=>setOptionsRefresh(v=>v+1)}>宝箱設定を再読み込み</button></div>}
            {chestsEnabled&&<div className="pp-battle-chest-options"><strong>採用するバフ（管理者設定）</strong>
              {chestOptions?.buffs.length?chestOptions.buffs.map(buff=><label key={buff.id}><input type="checkbox" checked={buffIds.includes(buff.id)} onChange={e=>setBuffIds(ids=>e.target.checked?[...ids,buff.id]:ids.filter(id=>id!==buff.id))}/><span>{buff.name} · {buff.tier==='small'?'小':buff.tier==='medium'?'中':'大'} · 保持+{buff.buff?.boost_percent}% / {buff.buff?.duration_minutes}分</span></label>):<p>管理者が公開中のバフはありません。装飾報酬だけの宝箱になります。</p>}
              <small>未選択ならバフなし。箱数・効果は管理者のみ変更できます。配置・採用バフは申し込み時に固定します。</small>
            </div>}
            {(spotsEnabled||chestsEnabled) && <>
              <button type="button" onClick={() => void handlePrepareRegion()} style={{ padding: '.6rem', borderRadius: 8, color: '#42dfe5', background: 'transparent', border: '1px solid #445' }}>{preparingRegion ? progress : 'リーダーの現在地を確認'}</button>
              <div role="status" style={{ color: region ? '#9ff3d5' : '#9ba8b9', fontSize: '.8rem', overflowWrap: 'anywhere' }}>{region ? `配置する都道府県：${region.prefecture_name}` : '現在地を確認すると、配置する都道府県を表示します。'}</div>
              <small style={{ color: '#9ba8b9', lineHeight: 1.6 }}>県全域の公開歩行路に配置。県とスポットは申込時に固定されます。</small>
              <InfoHint label="都道府県と現在地の取り扱い" text="現在地はサーバー内で都道府県の判定に使います。地図サービスには県コードだけを送り、正確な現在地は対戦相手へ表示しません。初回の地図準備は最大約90秒かかる場合があります。候補を1日間再利用し、取得先が停止中は7日以内の候補を使います。申し込み時も現在地を再取得するため、別の県へ移動した場合は再確認してください。地図を確認できない場合、申請は保存されません。1分以上待って再確認するか、スポットなしで申し込めます。" />
            </>}
          </fieldset>
          <fieldset disabled={isLoading} style={{ display: 'grid', gap: '0.45rem', margin: 0, padding: '0.7rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.12)' }}>
            <legend style={{ padding: '0 0.25rem', color: '#c8c8d0', fontSize: '0.8rem', fontWeight: 700 }}>
              対戦相手（複数選択可）
            </legend>
            <label>チーム名で検索<input type="search" maxLength={80} value={search} onChange={e=>{setSearch(e.target.value);setOffset(0);}} placeholder="チーム名の一部を入力"/></label>
            <label><input type="checkbox" checked={friendsOnly} onChange={e=>{setFriendsOnly(e.target.checked);setOffset(0);}}/>フレンドが所属するチームのみ</label>
            {searchError&&<p role="alert">{searchError}</p>}
            {searching&&<p role="status">検索しています…</p>}
            {!searching&&!searchError&&!opponents.length&&<p>一致するチームがありません。</p>}
            <div className="pp-team-battle-opponents" style={{ display: 'grid', gap: '0.35rem', maxHeight: '180px', overflowY: 'auto' }}>
              {opponents.map((team) => (
                <label key={team.id} style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.35rem', color: '#fff', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={opponentTeamIds.includes(team.id)}
                    disabled={searching || (opponentTeamIds.length >= MAX_TEAM_BATTLE_OPPONENTS && !opponentTeamIds.includes(team.id))}
                    onChange={(event) => {
                      setSelectedNames(names=>({...names,[team.id]:team.name}));
                      setOpponentTeamIds(selected=>event.target.checked?[...selected,team.id]:selected.filter(id=>id!==team.id));
                    }}
                    style={{ accentColor: '#00d4ff', width: '1rem', height: '1rem' }}
                  />
                  <span>{team.name}</span>
                </label>
              ))}
            </div>
            <div className="pp-opponent-pagination"><button type="button" disabled={searching||offset===0} onClick={()=>setOffset(v=>Math.max(0,v-30))}>前の30件</button><button type="button" disabled={searching||!opponentPage.has_more} onClick={()=>setOffset(v=>v+30)}>次の30件</button></div>
            {!!opponentTeamIds.length&&<div className="pp-opponent-selected" aria-label="選択済みチーム">{opponentTeamIds.map(id=><button type="button" key={id} onClick={()=>setOpponentTeamIds(ids=>ids.filter(value=>value!==id))}>{selectedNames[id]??'選択済み'} ×</button>)}</div>}
            <span style={{ color: '#8e8e98', fontSize: '0.72rem' }}>
              選択中: {opponentTeamIds.length}/{MAX_TEAM_BATTLE_OPPONENTS}チーム
            </span>
          </fieldset>

          <div className="pp-team-battle-period">
            <label style={{ display: 'grid', gap: '0.35rem', color: '#c8c8d0', fontSize: '0.75rem' }}>
              開始日時
              <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required disabled={isLoading}
                style={{ minWidth: 0, padding: '0.6rem', borderRadius: '9px', color: '#fff', colorScheme: 'dark', background: '#11131a', border: '1px solid rgba(255,255,255,0.12)' }} />
            </label>
            <label style={{ display: 'grid', gap: '0.35rem', color: '#c8c8d0', fontSize: '0.75rem' }}>
              終了日時
              <input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} required disabled={isLoading}
                style={{ minWidth: 0, padding: '0.6rem', borderRadius: '9px', color: '#fff', colorScheme: 'dark', background: '#11131a', border: '1px solid rgba(255,255,255,0.12)' }} />
            </label>
          </div>
          <p className="pp-team-battle-submit-note" id={feedbackId + '-requirements'}>{isLoading ? progress || '処理しています…' : success ? '申し込み済みの対戦は下の一覧から確認できます。' : invitationIssue() || '申し込みできます。送信後は相手チームの承認をお待ちください。'}</p>
          <button type="submit" disabled={isLoading} aria-describedby={feedbackId + '-requirements ' + feedbackId} style={{
            padding: '0.75rem', border: 0, borderRadius: '10px', color: '#001015', fontWeight: 800,
            background: 'linear-gradient(135deg, #00d4ff, #00ff88)', cursor: isLoading ? 'wait' : 'pointer'
          }}>
            {isLoading ? progress || '処理中…' : opponentTeamIds.length ? `${opponentTeamIds.length}チームへ対戦を申し込む` : '対戦を申し込む'}
          </button>
        </form>
      )}

      <div id={feedbackId} className="pp-team-battle-feedback" hidden={!progress && !error && !success}>
        {progress && <p role="status">{progress}</p>}
        {error && <p role="alert">{error}</p>}
        {success && <p role="status" className="pp-team-battle-success">{success}</p>}
      </div>

      {currentTeam && isLeader && !searching && !searchError && !search && !friendsOnly && opponents.length === 0 && (
        <div style={{ color: '#8e8e98', fontSize: '0.78rem' }}>対戦相手に選べる他のチームがありません。</div>
      )}

      {currentTeam && !isLeader && (
        <div style={{ color: '#8e8e98', fontSize: '0.78rem' }}>対戦の申し込み・承認はチームリーダーが行えます。</div>
      )}
      {!currentTeam && (
        <div style={{ color: '#8e8e98', fontSize: '0.78rem' }}>チームに参加すると、チーム対戦を利用できます。</div>
      )}

      {battles.length === 0 ? (
        <div style={{ padding: '0.8rem', color: '#85858f', textAlign: 'center', fontSize: '0.8rem' }}>対戦履歴はありません。</div>
      ) : (
        <div style={{ display: 'grid', gap: '0.7rem' }}>
          {battles.map((battle) => {
            const currentInvitation = battle.participants.find((participant) => participant.team_id === currentTeam?.id);
            const canRespond = battle.display_status === 'pending'
              && currentInvitation?.role === 'opponent'
              && currentInvitation.invitation_status === 'pending'
              && isLeader;
            const status = battle.ended_early_at ? '途中終了' : statusLabels[battle.display_status] || battle.display_status;
            const canFinish = isLeader && currentInvitation?.role === 'host' && battle.display_status === 'active' && battle.can_finish === true;
            const canManageMembers = isLeader && currentInvitation?.invitation_status === 'accepted'
              && (battle.display_status === 'scheduled' || battle.display_status === 'active') && battle.can_manage_late_members === true;
            const invitedTeams = battle.participants.filter((participant) => participant.role === 'opponent');
            const acceptedCount = invitedTeams.filter((participant) => participant.invitation_status === 'accepted').length;
            const topScore = Math.max(...battle.participants.map((participant) => participant.score));
            const leaders = battle.participants.filter((participant) => participant.score === topScore);
            const hasHolding = battle.scoring_version === 2;
            const areaLabel = battle.display_status === 'completed'
              ? '領域純増減（確定）'
              : battle.display_status === 'active' ? '領域純増減（暫定）' : '領域純増減';
            return (
              <article key={battle.id} id={`team-battle-${battle.id}`} tabIndex={-1} className={`pp-team-battle-card${requestedBattleId === battle.id ? ' pp-battle-from-notification' : ''}`} style={{ minWidth: 0, overflowWrap: 'anywhere', padding: '0.85rem', borderRadius: '12px', background: 'rgba(0,0,0,0.24)', border: '1px solid rgba(255,255,255,0.07)', scrollMarginTop: '6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                  <strong style={{ minWidth: 0, overflowWrap: 'anywhere', color: '#fff', fontSize: '0.88rem' }}>
                    {battle.participants.find((participant) => participant.role === 'host')?.team_name}
                    <span style={{ color: '#00d4ff' }}> 対 </span>
                    {invitedTeams.map((participant) => participant.team_name).join('・')}
                  </strong>
                  <span style={{ flexShrink: 0, color: battle.display_status === 'active' ? '#00ff88' : '#b8b8c2', fontSize: '0.72rem', fontWeight: 700 }}>{status}</span>
                </div>
                {battle.ended_early_at && <p className="pp-battle-ended-note">
                  途中終了：{formatDateTime(battle.ended_early_at)}
                  {battle.planned_ends_at && <span>当初の終了予定：{formatDateTime(battle.planned_ends_at)}</span>}
                  <span>終了時刻までの距離・領域・保持などの得点は確定済みです。</span>
                </p>}
                <div style={{ marginTop: '0.45rem', color: '#aaaab4', fontSize: '0.75rem' }}>
                  {formatDateTime(battle.starts_at)} ～ {formatDateTime(battle.ends_at)}
                </div>
                {battle.map_rules_version === 1 && <div style={{ display: 'grid', gap: '.5rem', marginTop: '.6rem' }}>
                  <div style={{color:'#c8d5df',fontSize:13}}>領域の消滅：{battle.territory_lifetime_hours==null?'期限なし':`取得から${battle.territory_lifetime_hours}時間（再取得した部分だけ更新）`}</div>
                  <div style={{ color: battle.map_mode === 'shared' ? '#ffd58a' : '#42dfe5', fontSize: '.75rem', overflowWrap: 'anywhere' }}>{battle.map_mode === 'shared' ? '共有型 · 対戦外チームの干渉あり' : '専用型 · 参加チームのみ'} · {battle.spots_enabled ? `${battle.prefecture_name ? `${battle.prefecture_name} · ` : ''}スポット${battle.spot_count}個` : 'スポットなし'} · 宝箱{battle.chest_rules?.count??0}箱・バフ{battle.chest_rules?.buffs.length??0}種</div>
                  <BattleRulesHelp battle={battle} />
                  <a href={`/dashboard?tab=map&battle=${encodeURIComponent(battle.id)}`} style={{ color: '#42dfe5', padding: '.55rem', border: '1px solid #345', borderRadius: 8, textAlign: 'center', fontSize: '.8rem' }}>対戦マップ・配置を確認</a>
                </div>}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem', marginTop: '0.45rem', fontSize: '0.67rem' }}>
                  <span style={{ padding: '0.2rem 0.45rem', borderRadius: '5px', color: hasHolding ? '#42dfe5' : '#b8b8c2', background: hasHolding ? 'rgba(66,223,229,0.08)' : 'rgba(255,255,255,0.06)' }}>
                    {battle.map_rules_version === 1 ? '対戦マップルール · 保持あり' : hasHolding ? '旧マップルール v2 · 保持あり' : '旧ルール v1 · 保持なし'}
                  </span>
                  {battle.display_status === 'active' && <span style={{ color: '#8994a2' }}><AppIcon name="refresh" /> 30秒ごとに更新</span>}
                  {battle.display_status === 'completed' && <span style={{ color: '#8994a2' }}><AppIcon name="lock" /> 終了時点で確定</span>}
                </div>
                <div style={{ marginTop: '0.35rem', color: '#8994a2', fontSize: '0.66rem', lineHeight: 1.6 }}>
                  申請時の換算: 1km = {battle.distance_points_per_km}pt · 領域純増減1,000m² = {battle.territory_points_per_1000_sqm}pt
                  {hasHolding && <div>保持: 1,000m²を全期間 = {battle.holding_points_per_1000_sqm_full_period}pt</div>}
                </div>
                {battle.display_status === 'pending' && (
                  <div style={{ marginTop: '0.45rem', color: '#aaaab4', fontSize: '0.73rem' }}>
                    相手チームの承認: {acceptedCount}/{invitedTeams.length}
                  </div>
                )}
                <div style={{ display: 'grid', gap: '0.3rem', marginTop: '0.6rem' }}>
                  {battle.participants.map((participant) => (
                    <div key={participant.team_id} style={{ padding: '0.6rem', borderRadius: '8px', background: 'rgba(255,255,255,0.035)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem', alignItems: 'center' }}>
                        <span style={{ minWidth: 0, overflowWrap: 'anywhere', color: '#d8d8df', fontSize: '0.78rem' }}>
                          {participant.team_name}{participant.role === 'host' ? '（主催）' : ''}
                          {battle.display_status !== 'cancelled' && participant.invitation_status !== 'accepted' && ` · ${participant.invitation_status === 'pending' ? '承認待ち' : '辞退'}`}
                        </span>
                        <strong style={{ minWidth: 0, maxWidth: '45%', overflowWrap: 'anywhere', color: '#fff', fontSize: '0.82rem', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                          <span style={{ display: 'block', color: '#8994a2', fontSize: '0.6rem', fontWeight: 400 }}>
                            {battle.display_status === 'active' ? '暫定合計' : battle.display_status === 'completed' ? '確定合計' : '合計'}
                          </span>
                          {Number(participant.score).toLocaleString('ja-JP', { maximumFractionDigits: 2 })} pt
                        </strong>
                      </div>
                      <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) fit-content(45%)', overflowWrap: 'anywhere', gap: '0.35rem 0.5rem', margin: '0.5rem 0 0', color: '#aeb6c2', fontSize: '0.67rem', lineHeight: 1.5, fontVariantNumeric: 'tabular-nums' }}>
                        <dt><AppIcon name="run" /> 距離 · {((participant.distance_m || 0) / 1000).toFixed(2)}km</dt>
                        <dd style={{ margin: 0, textAlign: 'right' }}>{Number(participant.distance_points || 0).toFixed(2)}pt</dd>
                        <dt><AppIcon name="layers" /> {areaLabel} · {formatSigned(participant.territory_delta_sqm || 0, 1)}m²</dt>
                        <dd style={{ margin: 0, textAlign: 'right', color: participant.territory_points < 0 ? '#ff8888' : undefined }}>{formatSigned(participant.territory_points || 0, 2)}pt</dd>
                        <dt>
                          <AppIcon name="timer" /> {hasHolding ? '保持（獲得済み）' : '保持'}
                          {hasHolding && <span style={{ display: 'block', paddingLeft: '1.1rem', color: '#8994a2', fontSize: '0.63rem' }}>
                            {((participant.holding_area_sqm_seconds || 0) / 3600).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}m²·時間
                          </span>}
                        </dt>
                        <dd style={{ margin: 0, textAlign: 'right', color: hasHolding ? '#42dfe5' : '#8994a2' }}>
                          {hasHolding ? `${Number(participant.holding_points || 0).toFixed(2)}pt` : '対象外（旧ルール）'}
                        </dd>
                      </dl>
                      {(battle.spots_enabled || !!battle.chest_rules?.count) && <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: '.35rem', color: '#ffd58a', fontSize: '.7rem', margin: '.5rem 0 0' }}>
                        <dt>保持バフ（追加分）</dt><dd style={{ margin: 0 }}>{participant.holding_bonus_points.toFixed(2)}pt</dd>
                        <dt>宝箱バフ（追加分）</dt><dd style={{ margin: 0 }}>{(participant.chest_bonus_points??0).toFixed(2)}pt</dd>
                        <dt>スポット初回 · {participant.captured_spots}個</dt><dd style={{ margin: 0 }}>{participant.spot_capture_points.toFixed(2)}pt</dd>
                      </dl>}
                    </div>
                  ))}
                </div>
                {battle.display_status === 'completed' && (
                  <div style={{ marginTop: '0.3rem', color: '#00d4ff', fontSize: '0.75rem', fontWeight: 700 }}>
                    {leaders.length > 1 ? `同率1位: ${leaders.map((participant) => participant.team_name).join('・')}` : `1位: ${leaders[0]?.team_name}`}
                  </div>
                )}
                {canRespond && (
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.7rem' }}>
                    <button type="button" onClick={() => void handleDecision(battle.id, 'accept')} disabled={isLoading}
                      style={{ flex: 1, padding: '0.55rem', border: 0, borderRadius: '8px', color: '#00120a', background: '#00ff88', fontWeight: 800, cursor: 'pointer' }}>
                      承認
                    </button>
                    <button type="button" onClick={() => void handleDecision(battle.id, 'reject')} disabled={isLoading}
                      style={{ flex: 1, padding: '0.55rem', border: '1px solid rgba(255,100,100,0.35)', borderRadius: '8px', color: '#ff8888', background: 'rgba(255,68,68,0.08)', fontWeight: 700, cursor: 'pointer' }}>
                      辞退
                    </button>
                  </div>
                )}
                {canManageMembers && <BattleMemberManagement key={`${battle.id}:${currentTeam?.id}:${currentUserId}`}
                  battleId={battle.id} disabled={controlsBusy} onBusyChange={setManagingMembers} />}
                {canFinish && <section className="pp-battle-management" aria-label="対戦の途中終了">
                  {finishConfirmation !== battle.id ? <button type="button" className="pp-battle-control pp-battle-control-danger"
                    disabled={controlsBusy} onClick={() => { setFinishConfirmation(battle.id); setFinishFeedback(null); }}>対戦を途中終了する</button>
                    : <div className="pp-battle-management-body" role="group" aria-label="対戦の途中終了を確認" aria-busy={finishingBattle === battle.id}>
                      <strong>この対戦を今すぐ終了し、得点を確定しますか？</strong>
                      <p>主催チームの現リーダーが、参加する全チームの対戦を終了します。この操作は取り消せません。</p>
                      <p>締め切りはサーバーが確定した終了時刻です。終了時点で確定済みの走行・領域・保持得点を集計。計測中の未確定走行は後から加算しないため、走行を完了・保存してから終了してください。スポット得点も最終精算し、保持得点の換算率は当初の予定期間のままです。</p>
                      <p>終了時に未完了の走行やオフライン記録の後送は、あとから対戦得点に追加できません。領域も終了時刻前にサーバーへの保存完了が必要です。</p>
                      <p>通常の個人・チーム活動には影響しません。</p>
                      <div className="pp-battle-control-row">
                        <button type="button" className="pp-battle-control" autoFocus disabled={controlsBusy} onClick={() => setFinishConfirmation(null)}>終了せず戻る</button>
                        <button type="button" className="pp-battle-control pp-battle-control-danger" disabled={controlsBusy}
                          onClick={() => void handleFinishBattle(battle.id)}>{finishingBattle === battle.id ? '得点を確定しています…' : '終了して得点を確定'}</button>
                      </div>
                    </div>}
                </section>}
                {finishFeedback?.battleId === battle.id && <div className="pp-battle-management-body">
                  <p role={finishFeedback.error ? 'alert' : 'status'} className={finishFeedback.error ? 'pp-battle-action-error' : 'pp-battle-action-success'}>{finishFeedback.message}</p>
                  <button type="button" className="pp-battle-control" disabled={controlsBusy} onClick={() => void refreshBattles()}>対戦情報を再読み込み</button>
                </div>}
                {battle.can_cancel && (
                  <button type="button" onClick={() => void handleCancelBattle(battle.id)} disabled={isLoading}
                    style={{ width: '100%', marginTop: '0.7rem', padding: '0.55rem', border: '1px solid rgba(255,100,100,0.4)', borderRadius: '8px', color: '#ff8888', background: 'rgba(255,68,68,0.08)', fontWeight: 700, cursor: isLoading ? 'wait' : 'pointer' }}>
                    {isLoading ? '処理中…' : '対戦の申し込みを取り消す'}
                  </button>
                )}
                {battle.can_delete_history && (
                  <button type="button" onClick={() => void handleDeleteHistory(battle.id)} disabled={isLoading}
                    style={{ width: '100%', marginTop: '0.5rem', padding: '0.55rem', border: '1px solid rgba(255,255,255,0.14)', borderRadius: '8px', color: '#c8c8d0', background: 'rgba(255,255,255,0.035)', fontWeight: 700, cursor: isLoading ? 'wait' : 'pointer' }}>
                    {isLoading ? '処理中…' : '自分の履歴から削除'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
