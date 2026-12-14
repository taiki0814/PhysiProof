import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { StarterPoint, StarterTerritory } from '@my-app/shared';
import client from '../lib/hc';
import { ADMIN_MAP_ATTRIBUTION, mountAdminBasemap, type AdminBasemapStatus } from '../lib/adminBasemap';

const draftStyle = { color:'#43dafa', weight:2, dashArray:'5 5', fillOpacity:.25 };
const publishedStyle = { color:'#fbc453', weight:2, fillOpacity:.22 };

export default function AdminStarterTerritories() {
  const canvas = useRef<HTMLDivElement>(null);
  const [map,setMap] = useState<L.Map>();
  const [basemap,setBasemap] = useState<AdminBasemapStatus>('loading');
  const [draft,setDraft] = useState<StarterPoint[]>([]);
  const [suggestions,setSuggestions] = useState<StarterPoint[][]>([]);
  const [published,setPublished] = useState<StarterTerritory[]>([]);
  const [prefectures,setPrefectures] = useState<{code:string;name:string}[]>([]);
  const [prefecture,setPrefecture] = useState('');
  const [count,setCount] = useState(3);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');

  async function perform(action:()=>Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch(error){setMessage(error instanceof Error?error.message:'操作が完了しませんでした。');}
    finally{setBusy(false);}
  }

  async function load() {
    const res = await client.api.admin['starter-territories'].$get();
    if (!res.ok) throw new Error('初期領域一覧を読み込めませんでした。');
    const data = await res.json();
    setPublished(data.territories);
    setPrefectures(data.prefectures);
  }
  useEffect(()=>{void perform(load);},[]);

  useEffect(()=>{
    if(!canvas.current)return;
    const instance=L.map(canvas.current,{maxZoom:18,doubleClickZoom:false}).setView([35.6812,139.7671],15);
    L.control.scale({imperial:false}).addTo(instance);
    instance.attributionControl.addAttribution(ADMIN_MAP_ATTRIBUTION);
    setMap(instance);
    const resize=new ResizeObserver(()=>instance.invalidateSize({pan:false}));
    resize.observe(canvas.current);
    return ()=>{resize.disconnect();instance.remove();};
  },[]);

  useEffect(()=>{if(map)return mountAdminBasemap(map,setBasemap);},[map]);

  useEffect(()=>{
    if(!map||busy)return;
    const addPoint=(event:L.LeafletMouseEvent)=>{
      const point:StarterPoint=[Number(event.latlng.lat.toFixed(6)),Number(event.latlng.lng.toFixed(6))];
      setDraft(previous=>previous.length<40?[...previous,point]:previous);
    };
    map.on('click',addPoint);
    return ()=>{map.off('click',addPoint);};
  },[map,busy]);

  useEffect(()=>{
    if(!map)return;
    const layer=L.layerGroup().addTo(map);
    for(const entry of published) L.geoJSON(entry.geometry as GeoJSON.GeoJsonObject,{style:publishedStyle,interactive:false}).addTo(layer);
    for(const outline of suggestions) L.polygon(outline,{...draftStyle,interactive:false}).addTo(layer);
    if(draft.length>=3)L.polygon(draft,{...draftStyle,interactive:false}).addTo(layer);
    else if(draft.length===2)L.polyline(draft,{...draftStyle,interactive:false}).addTo(layer);
    for(const point of draft)L.circleMarker(point,{radius:4,color:draftStyle.color,interactive:false}).addTo(layer);
    return ()=>{layer.remove();};
  },[map,published,suggestions,draft]);

  async function generate() {
    const response=await client.api.admin['starter-territories'].preview.$post({json:{prefecture,count}});
    if(!response.ok)throw new Error('候補を取得できませんでした。都道府県を確認してください。');
    const {outlines}=await response.json();
    setSuggestions(outlines);
    if(outlines.length)map?.fitBounds(L.latLngBounds(outlines.flat()),{padding:[25,25],maxZoom:17});
    setMessage(outlines.length?'候補 '+outlines.length+'件を表示しました。範囲を確認して公開してください。':'重なりのない候補がありません。別の都道府県を選ぶか手動で描いてください。');
  }

  const outlines = draft.length>=3 ? [...suggestions,draft] : suggestions;
  async function publish() {
    if(!window.confirm('この'+outlines.length+'件を個人マップで公開しますか？'))return;
    await perform(async()=>{
      const res=await client.api.admin['starter-territories'].$post({json:{outlines}});
      const body=await res.json();
      if(!res.ok||!('territories' in body))throw new Error('error' in body?body.error:'公開できませんでした。');
      setPublished(body.territories);
      setSuggestions([]);
      setDraft([]);
      setMessage('初期領域を公開しました。');
    });
  }

  async function remove(id:string) {
    if(!window.confirm('この運営領域を個人マップから削除しますか？'))return;
    await perform(async()=>{
      const response=await client.api.admin['starter-territories'][':id'].$delete({param:{id}});
      if(!response.ok)throw new Error('削除できませんでした。一覧を再読み込みしてください。');
      setPublished(items=>items.filter(item=>item.id!==id));
      setMessage('運営領域を削除しました。');
    });
  }

  return <section className="admin-card" aria-labelledby="starter-area-title">
    <h2 id="starter-area-title">運営の初期領域</h2>
    <p>地図を順にタップして境界を描くか、都道府県から候補を抽選してください。水色は公開前、黄色は公開中です。</p>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'end',marginBottom:12}}>
      <label>都道府県 <select value={prefecture} onChange={e=>setPrefecture(e.target.value)} disabled={busy}>
        <option value="">選択してください</option>{prefectures.map(item=><option key={item.code} value={item.code}>{item.name}</option>)}
      </select></label>
      <label>候補件数 <input style={{width:64}} type="number" min={1} max={12} value={count}
        onChange={e=>setCount(e.target.valueAsNumber || 0)} disabled={busy}/></label>
      <button type="button" disabled={busy||!prefecture||count<1||count>12} onClick={()=>void perform(generate)}>候補を抽選</button>
    </div>
    <div ref={canvas} role="region" aria-label="初期領域を作成する地図" style={{height:'clamp(300px,50vh,550px)',width:'100%',borderRadius:8,background:'#172532'}}/>
    {basemap==='error'&&<p role="status">背景地図を読み込めませんでした。</p>}
    <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBlock:12}}>
      <button type="button" disabled={busy||!draft.length} onClick={()=>setDraft(points=>points.slice(0,-1))}>最後の頂点を戻す</button>
      <button type="button" disabled={busy||!draft.length} onClick={()=>setDraft([])}>手描きを消す</button>
      <button type="button" disabled={busy||!outlines.length||outlines.length>12||(draft.length>0&&draft.length<3)}
        onClick={()=>void publish()}>{outlines.length}件を公開</button>
      <button type="button" disabled={busy} onClick={()=>void perform(load)}>公開一覧を再読み込み</button>
    </div>
    {suggestions.length>0&&<ul aria-label="抽選候補">{suggestions.map((outline,index)=><li key={outline[0].join(',')}>
      <button type="button" onClick={()=>map?.fitBounds(L.latLngBounds(outline),{maxZoom:17})}>候補 {index+1} を地図で確認</button>{' '}
      <button type="button" disabled={busy} onClick={()=>setSuggestions(items=>items.filter(item=>item!==outline))}>候補 {index+1} を除外</button>
    </li>)}</ul>}
    {message&&<p role="status">{message}</p>}
    <h3>公開中の初期領域（{published.length}件）</h3>
    {published.length>0&&<ul>{published.map((item,index)=><li key={item.id}>
      <button type="button" onClick={()=>map?.fitBounds(L.geoJSON(item.geometry as GeoJSON.GeoJsonObject).getBounds(),{maxZoom:17})}>
        初期領域 {index+1} · {Math.round(item.area_sqm).toLocaleString()}㎡
      </button>{' '}
      <button type="button" disabled={busy} onClick={()=>void remove(item.id)}>削除</button>
    </li>)}</ul>}
  </section>;
}
