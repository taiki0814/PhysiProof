import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import HomeHubSection from '../src/components/HomeHubSection';
import DashboardNavigation from '../src/components/DashboardNavigation';
import {dashboardMenuVisibility} from '../src/lib/dashboardMenus';
import '../src/index.css';
import '../src/ui.css';
import '../src/game-theme.css';
// In-memory appearance QA: no account, GPS, health or game writes.
const original = window.fetch.bind(window);
window.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
  if (url.pathname.startsWith('/api/')) return new Response(JSON.stringify({success:true, records:[], error:'架空表示・APIに接続しません'}), {headers:{'Content-Type':'application/json'}});
  return original(input, options);
};
function Fixture() {
  const [active, setActive] = useState('home');
  const [mode, setMode] = useState('personal');
  return <div className="pp-app-shell pp-tab-home" style={{minHeight:'100dvh', paddingBottom:96}}>
    <main className="pp-main" style={{padding:20}}>
      <p style={{color:'#b3c1d2'}}>架空データでの見た目確認 · 選択：{active}</p>
      <HomeHubSection currentUser={{uid:'qa-theme',name:'架空のランナー',avatar_id:'default',level:12,xp:12680,team_id:'qa-team',team_name:'FOOPE CREW',personal_total_distance_m:242650,team_contribution_distance_m:135200}}
        todayMission={{title:'今日のランニング',description:'オンラインでランニングを1回完了しよう。',current_count:0,target_count:1,is_completed:0,claimed:0}}
        onNavigateTab={setActive} onStartQuickRun={()=>setActive('map')} caloriesBurnedToday={0} caloriesConsumedToday={0}
        onClaimMission={()=>{}} isMissionClaiming={false} onManageTeam={()=>setActive('team')}
        activityMode={mode} onActivityModeChange={setMode} isTracking={false} showMealMenu={false}/>
    </main>
    <DashboardNavigation active={active} onChange={setActive} visibility={dashboardMenuVisibility()}/>
  </div>;
}
const root=createRoot(document.getElementById('root'));root.render(<Fixture/>);
if(import.meta.hot)import.meta.hot.dispose(()=>root.unmount());
