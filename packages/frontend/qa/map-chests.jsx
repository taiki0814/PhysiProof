// Vite-only fixture: synthetic coordinates, no actual geolocation or API calls.
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../src/index.css';
import MapTreasureChests from '../src/components/MapTreasureChests';

const chests = Array.from({length:3}, (_, index) => ({
  id: `00000000-0000-4000-8000-00000000000${index+1}`,
  latitude: 35.68 + index * .002, longitude: 139.76 + (index % 2) * .002, claimed:false,
}));
const claimedIds = [];
const stats = {location:0, api:0, hold:false, pending:null};
const update = () => window.dispatchEvent(new Event('chest-fixture-update'));
Object.defineProperty(navigator, 'geolocation', {configurable:true, value:{
  getCurrentPosition(success) {stats.location++; update(); success({coords:{latitude:35.68, longitude:139.76}});},
}});
window.fetch = async (input) => {
  const url = new URL(String(input), location.origin);
  if(url.pathname !== '/api/map-chests/nearby') return new Response('{}', {status:503});
  stats.api++; update();
  const response = () => new Response(JSON.stringify({prefecture:'テスト県（架空）', expires_at:Date.now()+3600000, chests}),
    {headers:{'Content-Type':'application/json'}});
  if(!stats.hold) return response();
  stats.hold=false;
  return new Promise(resolve => {stats.pending=()=>{stats.pending=null;resolve(response());update();};update();});
};

function Fixture() {
  const canvas=useRef(null);
  const [map,setMap]=useState(null), [selected,setSelected]=useState(null), [tracking,setTracking]=useState(false);
  const [version,setVersion]=useState(0);
  const [counts,setCounts]=useState({pins:0,circles:0,moves:0}), [selections,setSelections]=useState(0), [,refresh]=useState(0);
  const select=useCallback(chest=>{setSelected(chest);setSelections(value=>value+1);},[]);
  useEffect(()=>{
    const current=L.map(canvas.current).setView([35.682,139.761],15);
    let moves=0;
    const sync=()=>{
      let pins=0,circles=0;
      current.eachLayer(layer=>{if(layer instanceof L.Marker)pins++;if(layer instanceof L.Circle)circles++;});
      setCounts({pins,circles,moves});
    };
    const moved=()=>{moves++;sync();};
    current.on('layeradd layerremove',sync);current.on('moveend',moved);
    setMap(current);
    return()=>{current.off('layeradd layerremove',sync);current.off('moveend',moved);current.remove();};
  },[]);
  useEffect(()=>{const sync=()=>refresh(value=>value+1);window.addEventListener('chest-fixture-update',sync);return()=>window.removeEventListener('chest-fixture-update',sync);},[]);
  return <main style={{boxSizing:'border-box',maxWidth:900,padding:16,margin:'auto',color:'#fff'}}>
    <aside style={{border:'2px solid #e9b341',borderRadius:12,padding:12,marginBottom:16,background:'#30240d'}}>テスト専用・架空データです。地図は図形のみで、現在地・実API・本番DBへ接続しません。計測中の表示例も実際の走行ではありません。</aside>
    <h1 style={{fontSize:20}}>宝箱の表示切り替え</h1>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}>
      <button style={{minHeight:44}} disabled={!selected} onClick={()=>setTracking(value=>!value)}>{tracking?'計測前の表示例へ':'計測中の表示例へ'}</button>
      <button style={{minHeight:44}} onClick={()=>{setSelected(chests[0]);setTracking(true);setVersion(value=>value+1);}}>候補なしで走行を復元する表示例</button>
      <button style={{minHeight:44}} onClick={()=>{stats.hold=true;update();}}>次の検索の応答を保留</button>
      {stats.pending&&<button style={{minHeight:44}} onClick={()=>stats.pending?.()}>保留した応答を返す</button>}
    </div>
    <p>状態：<output aria-label="計測状態">{tracking?'計測中の表示例':'計測前'}</output> ／ 選択：<output aria-label="選択した宝箱">{selected?`宝箱${chests.findIndex(chest=>chest.id===selected.id)+1}`:'なし'}</output></p>
    <MapTreasureChests key={version} map={map} selected={selected} onSelect={select} disabled={tracking} claimedIds={claimedIds} previewTier={tracking?'medium':null}/>
    <div ref={canvas} aria-label="宝箱表示確認用の地図" style={{height:360,background:'repeating-linear-gradient(0deg,#26382d 0 49px,#3b5143 49px 50px)',border:'1px solid #56705f',borderRadius:12}}/>
    <p>ピン <output aria-label="宝箱ピン数">{counts.pins}</output> ／ 黄色い円 <output aria-label="黄色い円の数">{counts.circles}</output> ／ 地図移動 <output aria-label="地図移動回数">{counts.moves}</output></p>
    <p>位置取得 <output aria-label="位置取得回数">{stats.location}</output> ／ API <output aria-label="API呼出回数">{stats.api}</output> ／ 選択変更 <output aria-label="選択変更回数">{selections}</output></p>
  </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
