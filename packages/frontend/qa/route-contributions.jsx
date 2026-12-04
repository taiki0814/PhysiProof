// Every application API is mocked; no real account, location or publication.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import RouteContributionPage from '../src/pages/RouteContributionPage';
import AdminRouteContributions from '../src/components/AdminRouteContributions';
import {maskExternalRoute} from '@my-app/shared';
const original=window.fetch.bind(window);let record=null,revision=0,fail=false;
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
window.fetch=async(input,options={})=>{
 const u=new URL(typeof input==='string'?input:input.url||String(input),location.origin);if(!u.pathname.startsWith('/api/'))return original(input,options);
 if(fail){fail=false;return json({error:'架空の通信失敗です。再試行できます。'},503);}
 const p=JSON.parse(options.body||'{}');
 if(u.pathname==='/api/route-contributions'&&options.method==='POST'){record={id:p.id,status:'pending',source_id:p.source_id,expires_at_ms:Date.now()+7*86400000,segments:maskExternalRoute(p.segments)};return json({id:p.id,status:'pending'},201);}
 if(u.pathname==='/api/route-contributions/status')return record?json(record):json({error:'削除済みの架空データです。'},404);
 if(u.pathname==='/api/route-contributions/withdraw'){record=null;return json({success:true});}
 if(u.pathname==='/api/admin/route-contributions'){const status=u.searchParams.get('status');return json({routes:record&&(status==='all'||status===record.status)?[{...record,revision,sequence:1,consent_version:1}]:[],next_before:null});}
 if(u.pathname.startsWith('/api/admin/route-contributions/')&&options.method==='PUT'){if(!record)return json({error:'提供者が削除済みです。'},409);if(p.decision==='delete')record=null;else record.status=p.decision==='publish'?'published':'hidden';revision++;return json({success:true});}
 return json({error:'検証対象外のAPIです。実サービスには送信しません。'},503);
};
function Fixture(){const [mode,setMode]=useState('donor');return <><aside style={{padding:16,background:'#fff1bb',color:'#231800',fontFamily:'sans-serif'}}>検証専用・架空データ。すべてのAPIはメモリ内です。実DB・公開マップへの送信はありません。<div><button onClick={()=>setMode('donor')}>提供者の画面</button><button onClick={()=>setMode('admin')}>管理者の画面</button><button onClick={()=>{fail=true;}}>次の通信を失敗させる</button></div></aside>{mode==='donor'?<RouteContributionPage/>:<AdminRouteContributions/>}</>;}
const root=createRoot(document.getElementById('root'));root.render(<Fixture/>);if(import.meta.hot)import.meta.hot.dispose(()=>root.unmount());
