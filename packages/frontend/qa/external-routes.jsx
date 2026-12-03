// Isolated in-memory QA. Intercepts every /api call: no real account or DB mutation.
import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import L from 'leaflet';
import ExternalRoutesPanel from '../src/components/ExternalRoutesPanel';
import ExternalRouteLayer from '../src/components/ExternalRouteLayer';
import {maskExternalRoute,externalRouteDistance,externalRouteBounds} from '@my-app/shared';
import {importGpx} from '../src/lib/gpxImport';
import '../src/components/ExternalRunningPanel.css';
const now=Date.now();
const points=Array.from({length:41},(_,i)=>[35,139+i*.001]);
const seed={route_id:'a'.repeat(64),source_id:'file.runkeeper',started_at_ms:now-7200000,ended_at_ms:now-3600000,distance_m:externalRouteDistance([points]),shared:false,can_share:true,segments:[points]};
let revision=1,routes=[seed],fail=false;
let fastExpiry=false;
const originalTimeout=window.setTimeout.bind(window);
window.setTimeout=(handler,delay,...args)=>originalTimeout(handler,fastExpiry&&delay===60000?1000:delay,...args);
const original=window.fetch.bind(window);
window.fetch=async(input,options={})=>{
 const url=new URL(typeof input==='string'?input:input.url||String(input),location.origin);
 if(!url.pathname.startsWith('/api/'))return original(input,options);
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(fail){fail=false;return json({error:'架空の通信失敗'},503);}
 const base='/api/running/external/routes';
 if(url.pathname===base+'/community')return json({routes:routes.filter(r=>r.shared).map((r,key)=>({key,source_id:r.source_id,segments:maskExternalRoute(r.segments)})),truncated:false});
 if(url.pathname===base&&(!options.method||options.method==='GET'))return json({enabled:true,revision,routes});
 const p=JSON.parse(options.body||'{}');if(p.revision!==revision)return json({error:'架空の競合'},409);
 if(url.pathname===base&&options.method==='POST'){
   const {storage_consent,revision:rev,...value}=p;if(!storage_consent)return json({},400);
   routes=[{...value,distance_m:externalRouteDistance(p.segments),shared:false,can_share:maskExternalRoute(p.segments).length>0},...routes.filter(r=>r.route_id!==p.route_id)];revision++;return json({success:true,revision});
 }
 if(url.pathname.startsWith(base+'/')){const id=url.pathname.slice(base.length+1);if(options.method==='DELETE')routes=routes.filter(r=>r.route_id!==id);else routes=routes.map(r=>r.route_id===id?{...r,shared:p.shared}:r);revision++;return json({success:true,revision});}
 return json({error:'この検証では実行しません。'},503);
};
const time=i=>new Date(now-7200000+i*60000).toISOString();
const gpx=(body=points.map((p,i)=>`<trkpt lat="${p[0]}" lon="${p[1]}"><time>${time(i)}</time></trkpt>`).join(''),namespace=' xmlns="http://www.topografix.com/GPX/1/1"')=>`<?xml version="1.0"?><gpx version="1.1"${namespace}><trk><trkseg>${body}</trkseg></trk></gpx>`;
async function parserChecks(){
 const result=[];const test=async(name,work)=>{try{await work();result.push({name,passed:true});}catch(e){result.push({name,passed:false,error:e.message});}};
 const reject=async(text)=>{try{await importGpx(text,'file.runkeeper',now);}catch{return;}throw Error('Rejected input was accepted');};
 await test('actual GPX1.1 DOM parser',async()=>{const r=await importGpx(gpx(),'file.runkeeper',now);if(r.segments[0].length!==41)throw Error('points');});
 await test('GPX1.0 and no namespace',async()=>{await importGpx(gpx(undefined,' xmlns="http://www.topografix.com/GPX/1/0"'),'file.runkeeper',now);await importGpx(gpx(undefined,''),'file.runkeeper',now);});
 await test('route points supported',async()=>{await importGpx(gpx().replaceAll('trkseg','rte').replaceAll('trkpt','rtept').replace('<trk>','').replace('</trk>',''),'file.runkeeper',now);});
 await test('malformed XML',()=>reject(gpx().slice(0,-10)));
 await test('DTD rejected before parsing',()=>reject('<!DOCTYPE gpx [<!ENTITY secret SYSTEM "file:///test">]>'+gpx()));
 await test('missing time rejected',()=>reject(gpx('<trkpt lat="35" lon="139"/>')));
 await test('wrong namespace rejected',()=>reject(gpx(undefined,' xmlns="urn:not-gpx"')));
 await test('invalid latitude rejected',()=>reject(gpx().replace('lat="35"','lat="99"')));
 await test('invalid decimal rejected',()=>reject(gpx().replace('lat="35"','lat="0x23"')));
 await test('missing timezone rejected',()=>reject(gpx().replace(time(0),time(0).replace('Z',''))));
 await test('calendar rollover rejected',()=>reject(gpx().replace(time(0),'2026-02-31T10:00:00Z')));
 await test('reversed time rejected',()=>reject(gpx().replace(time(1),new Date(now-9000000).toISOString())));
 await test('oversized file rejected',()=>reject('x'.repeat(2*1024*1024+1)));
 return result;
}
function Fixture(){const element=useRef(null),[map,setMap]=useState(null),[checks,setChecks]=useState([]),[tracking,setTracking]=useState(false),[fast,setFast]=useState(false);
 useEffect(()=>{const m=L.map(element.current,{attributionControl:false}).setView([35,139.02],13);setMap(m);void parserChecks().then(setChecks);return()=>m.remove();},[]);
 return <main style={{maxWidth:880,margin:'auto',padding:16,color:'#e7edf7',background:'#0b1625',fontFamily:'sans-serif'}}><aside style={{border:'2px solid #f9c854',padding:12}}>検証専用・架空のGPXです。実DB・Runkeeper・実アカウントには接続しません。地図の背景取得・GPS計測も行いません。</aside><p role="status">GPX XML検証：{checks.filter(r=>r.passed).length}/{checks.length}成功</p><details><summary>XML検証結果</summary>{checks.map(r=><p key={r.name}>{r.passed?'PASS':'FAIL'} {r.name} {r.error}</p>)}</details><div className="pp-external-running"><ExternalRoutesPanel userId="qa-only" enabled={true} onChanged={async()=>{}}/></div><button onClick={()=>{fail=true;}}>次の通信を失敗</button><button onClick={()=>setTracking(v=>!v)}>計測中の表示切替：{tracking?'ON':'OFF'}</button><button onClick={()=>{fastExpiry=!fastExpiry;setFast(fastExpiry);}}>表示期限1秒で検証：{fast?'ON':'OFF'}</button><ExternalRouteLayer map={map} userId="qa-only" tracking={tracking}/><div ref={element} style={{height:320,background:'#152534',position:'relative',zIndex:0}}/></main>;
}
const root=createRoot(document.getElementById('root'));root.render(<Fixture/>);if(import.meta.hot)import.meta.hot.dispose(()=>root.unmount());
