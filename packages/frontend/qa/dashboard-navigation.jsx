import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import DashboardNavigation from '../src/components/DashboardNavigation';
import {dashboardMenuVisibility} from '../src/lib/dashboardMenus';
import '../src/index.css';
import '../src/ui.css';
import '../src/game-theme.css';
function Fixture(){const [active,setActive]=useState('home'),[tracking,setTracking]=useState(false),[reduced,setReduced]=useState(false);return <div className="pp-app-shell" style={{minHeight:'100vh',padding:20,boxSizing:'border-box'}}><h1>メニューの架空検証</h1><p>実際の計測・GPS・API通信はしません。</p><button type="button" onClick={()=>setTracking(v=>!v)}>計測表示を切り替える</button><button type="button" onClick={()=>setReduced(v=>!v)}>メニュー数を切り替える</button><p role="status">表示画面：{active} / 計測表示：{tracking?'あり':'なし'} / {reduced?'ホームとマップのみ':'全メニュー'}</p><DashboardNavigation active={active} onChange={setActive} tracking={tracking} visibility={reduced?Object.fromEntries(Object.keys(dashboardMenuVisibility()).map(k=>[k,k==='home'||k==='map'])):dashboardMenuVisibility()}/></div>};
const root=createRoot(document.getElementById('root'));root.render(<Fixture/>);if(import.meta.hot)import.meta.hot.dispose(()=>root.unmount());
