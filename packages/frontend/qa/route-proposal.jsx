// Disposable memory-only UI fixture: no real GPS/API/account writes.
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {useRouteProposal} from '../src/lib/useRouteProposal';
import RouteProposalPanel from '../src/components/RouteProposalPanel';
import {externalRouteDistance} from '@my-app/shared';
let delayed=false,pending=null,failure=false,count=0,gps=0;
const originalFetch=window.fetch.bind(window),originalTimeout=window.setTimeout.bind(window);
window.setTimeout=(callback,delay,...args)=>originalTimeout(callback,delay===1000?20:delay,...args);
Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok){gps++;queueMicrotask(()=>ok({timestamp:Date.now(),coords:{latitude:35,longitude:139,accuracy:5}}));}}});
window.fetch=async(input,options={})=>{
 const url=new URL(typeof input==='string'?input:input.url||String(input),location.origin);
 if(!url.pathname.startsWith('/api/'))return originalFetch(input,options);
 if(url.pathname!=='/api/running/route-proposal')return new Response('{}',{status:503});
 count++;const p=JSON.parse(options.body),dy=p.target_m/4/111195,dx=dy/Math.cos(35*Math.PI/180);
 const coords=[[35,139],[35+dy,139],[35+dy,139+dx],[35,139+dx],[35,139]];
 const value={method:'pedestrian_distance_search',provider:'fossgis',target_m:p.target_m,distance_m:externalRouteDistance([coords]),coordinates:coords,start_offset_m:0,within_target:true};
 const result=()=>failure?(failure=false,new Response(JSON.stringify({error:'架空の経路サービス停止'}),{status:503})):Response.json(value);
 // Deliberately ignores abort to verify the UI cannot resurrect a stale result.
 if(delayed)return new Promise(resolve=>{pending=()=>{pending=null;resolve(result());};});return result();
};
function MapPane({model,tracking}){const element=useRef(null),[map,setMap]=useState(null);useEffect(()=>{const m=L.map(element.current).setView([35,139],13);setMap(m);return()=>m.remove();},[]);return <><RouteProposalPanel map={map} model={model} tracking={tracking}/><div ref={element} style={{height:320,background:'#142131',zIndex:0,position:'relative'}}/></>;}
function Fixture(){const [tab,setTab]=useState('map'),[session,setSession]=useState(null),[tracking,setTracking]=useState(false),[user,setUser]=useState('qa-user-a'),[tick,setTick]=useState(0);const model=useRouteProposal(user,session,tracking);return <main style={{boxSizing:'border-box',maxWidth:850,margin:'auto',padding:16,fontFamily:'sans-serif',color:'#e9edf5',background:'#0b1420',lineHeight:1.6}}><aside style={{border:'2px solid #edbe62',padding:12}}>架空の現在地・経路だけの検証です。実GPS・本番APIは使いません。待ち時間のみ30秒を0.6秒に短縮。</aside><div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}><button onClick={()=>setTab(tab==='map'?'home':'map')}>タブ切替</button><button onClick={()=>{setSession('qa-'+Date.now());setTracking(true);}}>架空の走行開始</button><button onClick={()=>{setSession(null);setTracking(false);}}>架空の走行終了</button><button onClick={()=>{delayed=!delayed;setTick(n=>n+1);}}>応答を遅延：{delayed?'ON':'OFF'}</button><button onClick={()=>{pending?.();setTick(n=>n+1);}}>遅い結果を返す</button><button onClick={()=>{failure=true;}}>次の生成を失敗</button><button onClick={()=>setUser(user==='qa-user-a'?'qa-user-b':'qa-user-a')}>架空のユーザー切替</button></div><p>タブ：{tab} / 計測：{tracking?'ON':'OFF'} / ユーザー：{user} / 一時ルート：{model.proposal?'あり':'なし'} / リクエスト：{count} / GPS：{gps}</p>{tab==='map'?<MapPane key={user} model={model} tracking={tracking}/>:<p>架空ホーム。生成ルートは親画面のメモリーに保持しています。</p>}</main>;}
const root=createRoot(document.getElementById('root'));root.render(<Fixture/>);if(import.meta.hot)import.meta.hot.dispose(()=>root.unmount());
