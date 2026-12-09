import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createDefaultUniform,createStudioUniform} from '@my-app/shared';
import {RankingView} from '../src/components/RankingViewSection';
import {MapView} from '../src/components/MapViewSection';
import '../src/index.css';import '../src/ui.css';import '../src/game-theme.css';
const original=window.fetch.bind(window);
window.fetch=async(input,options)=>{
  const url=new URL(input instanceof Request?input.url:String(input),location.origin);
  if(url.pathname.startsWith('/api/'))return new Response(JSON.stringify({success:true,territories:[],battles:[],error:'架空表示：本番APIには接続しません'}),{headers:{'Content-Type':'application/json'}});
  return original(input,options);
};
const personal={...createDefaultUniform(),number:'17',jersey_name:'ALPHA'};
const team={...createStudioUniform(),jersey_name:'CREW',colors:{body:'#d62582',accent:'#72ecdf',detail:'#ffffff',text:'#ffffff'},front_pattern:'velocity',emblem:'comet'};
function MapFixture(){
 const [mode,setMode]=useState('personal'),[tracking,setTracking]=useState(false),[route,setRoute]=useState([]),[distance,setDistance]=useState(2500),[start,setStart]=useState(null),[elapsed,setElapsed]=useState(900),[pos,setPos]=useState([35.6812,139.7671]),[speed,setSpeed]=useState(10),[heading,setHeading]=useState(45);
 return <><button onClick={()=>{setPos(p=>[p[0]+.0001,p[1]+.0001]);setHeading(h=>h+45)}}>架空の位置を更新</button><button onClick={()=>setTracking(t=>!t)}>計測表示を切り替える</button>
 <MapView currentUser={{uid:'qa-uniform',name:'架空ランナー',avatar_id:'default',team_id:'qa-team',level:12,xp:12680}} activeUniform={mode==='team'?team:personal}
 activityMode={mode} setActivityMode={setMode} runningSessionId={null} runningBattleId={null} startOnlineRun={async()=>null} onClearRunningSession={()=>setTracking(false)} onRunSaved={()=>{}}
 isTracking={tracking} setIsTracking={setTracking} route={route} setRoute={setRoute} currentDistance={distance} setCurrentDistance={setDistance} trackingStartTime={start} setTrackingStartTime={setStart}
 elapsedTime={elapsed} setElapsedTime={setElapsed} currentPos={pos} setCurrentPos={setPos} currentSpeed={speed} setCurrentSpeed={setSpeed} heading={heading} setHeading={setHeading} triggerAchievementUnlock={()=>{}}/></>;
}
function Fixture(){
 const [screen,setScreen]=useState('ranking'),[type,setType]=useState('individual'),[period,setPeriod]=useState('all'),[duration,setDuration]=useState('all'),[teamSearch,setTeamSearch]=useState(''),[playerSearch,setPlayerSearch]=useState('');
 const rows=[{rank:1,name:type==='team'?'架空のチーム名・長い名前ABCDEFGHIJK':'架空のランナー・長い名前ABCDEFGHIJK',avatar_id:type==='team'?'team_shield':'default',points:123456789,territories:1234,uniform:type==='team'?team:personal},
 {rank:2,name:'架空のStudioユニフォーム',avatar_id:type==='team'?'team_shield':'default',points:654321,territories:12,uniform:team},
 {rank:3,name:'未設定の標準ユニフォーム',avatar_id:'default',points:0,territories:0}];
 return <main className={`pp-app-shell pp-tab-${screen==='map'?'map':'ranking'}`} style={{padding:14,maxWidth:1000,margin:'auto',minHeight:'100vh',boxSizing:'border-box'}}>
 <h1 style={{fontSize:18}}>架空のユニフォーム表示</h1><p>実際のGPS・記録・保存は使用しません。</p><button onClick={()=>setScreen('ranking')}>ランキングを確認</button><button onClick={()=>setScreen('map')}>現在地ピンを確認</button>
 {screen==='map'?<MapFixture/>:<RankingView ranking={rows} type={type} setType={setType} period={period} setPeriod={setPeriod} duration={duration} setDuration={setDuration} teamSearch={teamSearch} setTeamSearch={setTeamSearch} playerSearch={playerSearch} setPlayerSearch={setPlayerSearch}/>}</main>;
}
const root=createRoot(document.getElementById('root'));root.render(<Fixture/>);if(import.meta.hot)import.meta.hot.dispose(()=>root.unmount());
