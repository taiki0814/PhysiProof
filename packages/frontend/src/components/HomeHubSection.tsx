import React from 'react';
import type { ActivityMode, UniformDesign, RunStepSummary } from '@my-app/shared';
import MeasuredStepsCard from './MeasuredStepsCard';
import ExternalRunningPanel from './ExternalRunningPanel';
import { getUserAvatarSrc } from '../pages/Dashboard';
import InfoHint from './InfoHint';
import RunningTitleCard from './RunningTitleCard';
import UniformPreview from './UniformPreview';
import AppIcon from './AppIcon';

interface HomeHubSectionProps {
  currentUser: {
    uid: string;
    name: string;
    avatar_id: string;
    avatar_image?: string | null;
    level?: number;
    xp?: number;
    current_weight?: number | null;
    target_weight?: number | null;
    target_calories_burned?: number | null;
    target_calories_consumed?: number | null;
    stat_str?: number;
    stat_agi?: number;
    stat_def?: number;
    stat_vit?: number;
    team_id?: string | null;
    team_name?: string | null;
    personal_total_distance_m?: number;
    team_contribution_distance_m?: number;
    legacy_distance_is_estimated?: number;
  };
  todayMission: any | null;
  onNavigateTab: (tab: import('../lib/dashboardMenus').DashboardTab) => void;
  onStartQuickRun: () => void;
  caloriesBurnedToday: number;
  caloriesConsumedToday: number;
  onClaimMission: () => void;
  isMissionClaiming: boolean;
  onManageTeam: () => void;
  activityMode: ActivityMode;
  onActivityModeChange: (mode: ActivityMode) => void;
  isTracking: boolean;
  stepSummary?: RunStepSummary | null;
  nativeStepsAvailable?: boolean;
  showMealMenu?: boolean;
  activeUniform?: UniformDesign | null;
  courseFrame?:boolean;courseTitle?:string|null;
  chestTitle?: string | null;
  onOpenTerritoryProfile?:()=>void;
}


const HomeHubSection: React.FC<HomeHubSectionProps> = (props) => {
  const {currentUser,todayMission,onNavigateTab,onStartQuickRun,onClaimMission,isMissionClaiming,onManageTeam,activityMode,onActivityModeChange,isTracking,stepSummary,nativeStepsAvailable,showMealMenu=true,activeUniform,courseFrame=false,courseTitle,chestTitle,onOpenTerritoryProfile}=props;
  const [starting,setStarting]=React.useState(false),[startError,setStartError]=React.useState('');
  const level=currentUser.level||1,xp=currentUser.xp||0;
  const start=async()=>{if(isTracking){onNavigateTab('map');return;}if(starting)return;setStartError('');setStarting(true);try{await onStartQuickRun();}catch{setStartError('計測を開始できませんでした。通信と位置情報の許可を確認して、もう一度お試しください。');}finally{setStarting(false);}};
  return <div className="pp-home-overview">
    <section className="pp-run-hero" aria-labelledby="pp-home-title">
      <svg className="pp-hero-territory" viewBox="0 0 500 320" aria-hidden="true" focusable="false"><path d="M320 14 465 64 430 192 282 164 250 70Z"/><path d="M180 128 282 164 304 282 136 306 104 205Z"/><path d="M430 192 486 260 424 318 304 282 282 164Z"/><path className="pp-hero-route" d="M180 245 142 205 205 150 285 168 340 76 414 100"/><circle cx="414" cy="100" r="8"/></svg>
      <div className="pp-run-hero__intro"><span className="pp-eyebrow">{isTracking?'ランニング計測中':'今日も、自分のペースで。'}</span><h2 id="pp-home-title">{isTracking?'走っている街を見よう':'走るほど、街が自分の色に。'}</h2><p>{isTracking?'計測は続いています。マップに戻って経路を確認できます。':'いつもの道も、領域を広げる冒険に。'}</p></div>
      <div className="pp-activity-choice"><div><strong>今回の活動</strong><InfoHint label="活動モード" text="個人活動は個人の距離・領域に加算します。チーム活動は個人の距離とチーム貢献の両方に加算します。開始後のモード変更はできません。"/></div><div className="pp-segmented" role="group" aria-label="今回の活動モード">{(['personal','team'] as ActivityMode[]).map(mode=><button key={mode} type="button" aria-pressed={activityMode===mode} disabled={isTracking||starting||(mode==='team'&&!currentUser.team_id)} onClick={()=>onActivityModeChange(mode)}><AppIcon name={mode==='team'?'team':'run'}/>{mode==='team'?'チームで走る':'個人で走る'}</button>)}</div>{!currentUser.team_id&&<small>チームに加入すると、チーム活動を選べます。</small>}</div>
      <button type="button" className="pp-primary-action" disabled={starting} onClick={()=>void start()}><AppIcon name={isTracking?'map':starting?'loading':'play'}/>{isTracking?'計測中のマップへ戻る':starting?'計測を準備しています…':'ランニングをはじめる'}<AppIcon name="arrow"/></button>
      {startError&&<p role="alert">{startError}</p>}
      <div className="pp-hero-secondary"><button type="button" onClick={()=>onNavigateTab('map')}><AppIcon name="map"/>マップを見る</button>{onOpenTerritoryProfile&&<button type="button" onClick={onOpenTerritoryProfile}><AppIcon name="user"/>自分の領域・履歴</button>}</div>
    </section>
    <section className="pp-overview-distances" aria-label="これまでの走行実績"><article><span><AppIcon name="run"/>個人の総走行距離</span><strong>{((currentUser.personal_total_distance_m??0)/1000).toFixed(2)}<small>km</small></strong><small>foopeで計測した累計</small></article><article><span><AppIcon name="team"/>チームへの貢献距離</span><strong>{currentUser.team_id?((currentUser.team_contribution_distance_m??0)/1000).toFixed(2):'—'}<small>km</small></strong><small>{currentUser.team_name||'チーム未所属'}</small></article></section>
    <RunningTitleCard totalDistanceM={currentUser.personal_total_distance_m??0}/>
    <section className="pp-overview-mission" aria-labelledby="pp-mission-title"><header><h3 id="pp-mission-title"><AppIcon name="goal"/>今日のミッション</h3><span>{todayMission?.is_completed?'達成':'挑戦中'}</span></header>{todayMission?<><strong>{todayMission.title}</strong><p>{todayMission.description}</p><div className="pp-mission-progress"><progress aria-label="今日のミッションの進捗" value={todayMission.current_count} max={Math.max(1,todayMission.target_count)}/><span>{todayMission.current_count} / {todayMission.target_count}</span></div>{todayMission.is_completed===1&&todayMission.claimed===0?<button type="button" className="pp-secondary-action" disabled={isMissionClaiming} onClick={onClaimMission}>{isMissionClaiming?'受け取り中…':'達成報酬を受け取る'}</button>:todayMission.claimed===1?<small>報酬を受け取りました</small>:null}</>:<p>ミッションは準備中です。ランニングはいつでも始められます。</p>}</section>
    <details className="pp-disclosure"><summary><AppIcon name="footprints"/>実測歩数・外部アプリの記録</summary><MeasuredStepsCard userId={currentUser.uid} tracking={isTracking} live={isTracking?stepSummary:null} nativeAvailable={nativeStepsAvailable}/><ExternalRunningPanel key={currentUser.uid} userId={currentUser.uid} appDistanceM={currentUser.personal_total_distance_m??0}/></details>
    <details className="pp-disclosure"><summary><AppIcon name="user"/>プロフィール・着用ユニフォーム</summary><section className="pp-profile-overview"><img src={getUserAvatarSrc(currentUser.avatar_id,currentUser.avatar_image)} alt="" className={courseFrame?'pp-course-frame':undefined} width={56} height={56}/><div><strong>{currentUser.name}</strong><p>Lv.{level} · {xp} / {level*100} XP</p>{(courseTitle||chestTitle)&&<small>{chestTitle||courseTitle}</small>}</div></section><div className="pp-overview-stats">{[['筋力',currentUser.stat_str],['敏捷',currentUser.stat_agi],['持久',currentUser.stat_def],['体力',currentUser.stat_vit]].map(([label,value])=><span key={label}>{label}<strong>{value??10}</strong></span>)}</div><button type="button" className="pp-secondary-action" onClick={onManageTeam}><AppIcon name="team"/>{currentUser.team_name||'チームに参加する'}</button>{activeUniform&&<div className="pp-uniform-display"><UniformPreview design={activeUniform} compact label="着用中のユニフォーム"/><button type="button" className="pp-secondary-action" onClick={()=>onNavigateTab('uniform')}>ユニフォームを編集</button></div>}</details>
    {showMealMenu&&<details className="pp-disclosure"><summary><AppIcon name="heart"/>からだ・食事の記録</summary><div className="pp-overview-stats"><span>現在の体重<strong>{currentUser.current_weight??'—'}<small>kg</small></strong></span><span>目標体重<strong>{currentUser.target_weight??'—'}<small>kg</small></strong></span><span>今日の消費<strong>{Math.round(props.caloriesBurnedToday)}<small>kcal</small></strong></span><span>今日の摂取<strong>{Math.round(props.caloriesConsumedToday)}<small>kcal</small></strong></span></div><button type="button" className="pp-secondary-action" onClick={()=>onNavigateTab('meal')}>食事の記録を開く</button></details>}
  </div>;
};
export default HomeHubSection;
