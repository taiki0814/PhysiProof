import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {STARTER_AREA_SIZES,STARTER_NATIONWIDE_COUNT,STARTER_TERRITORY_LIMITS,type StarterAreaSize,type StarterPoint,type StarterTerritory} from '@my-app/shared';
import {area} from '@turf/area';
import {polygon} from '@turf/helpers';
import client from '../lib/hc';
import { ADMIN_MAP_ATTRIBUTION, mountAdminBasemap, type AdminBasemapStatus } from '../lib/adminBasemap';

const draftStyle = { color:'#43dafa', weight:2, dashArray:'5 5', fillOpacity:.25 };
const publishedStyle = { color:'#fbc453', weight:2, fillOpacity:.22 };

export default function AdminStarterTerritories() {
  const canvas = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const [map,setMap] = useState<L.Map>();
  const [basemap,setBasemap] = useState<AdminBasemapStatus>('loading');
  const [draft,setDraft] = useState<StarterPoint[]>([]);
  const [suggestions,setSuggestions] = useState<StarterPoint[][]>([]);
  const [published,setPublished] = useState<StarterTerritory[]>([]);
  const [prefectures,setPrefectures] = useState<{code:string;name:string}[]>([]);
  const [prefecture,setPrefecture] = useState('');
  const [count,setCount] = useState(20);
  const [size,setSize] = useState<StarterAreaSize>('medium');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [operation,setOperation] = useState(()=>localStorage.getItem('foope-starter-population')??'');
  const [completed,setCompleted] = useState<string[]>([]);

  async function populationStatus(id:string) {
    const res=await client.api.admin['starter-territories'].population[':id'].$get({param:{id}});
    if(!res.ok)throw new Error('全国追加の進行状況を確認できませんでした。');
    const data=await res.json();
    const done=data.completed.map(row=>row.prefecture_code);
    setCompleted(done);return done;
  }

  async function populateNationwide() {
    await perform(async()=>{
      const id=operation||crypto.randomUUID();
      localStorage.setItem('foope-starter-population',id);setOperation(id);
      const done=await populationStatus(id);
      for(const pref of prefectures){
        if(!active.current)return;
        if(done.includes(pref.code))continue;
        setMessage(`${pref.name}に追加中… ${done.length} / ${prefectures.length}県完了。画面を閉じても再開できます。`);
        for(let attempt=0;;attempt++){
          if(!active.current)return;
          const result=await client.api.admin['starter-territories'].populate.$post({json:{operation_id:id,prefecture:pref.code}})
            .then(async res=>({res,body:await res.json()})).catch(()=>null);
          if(!result){
            if(attempt<2){await new Promise(resolve=>setTimeout(resolve,1500));continue;}
            throw new Error(`${pref.name}との通信が途切れました。「全国追加を再開」で残りから続けられます。`);
          }
          const {res,body}=result;
          if(res.ok&&'added' in body)break;
          if('retryable' in body&&body.retryable&&attempt<2){await new Promise(resolve=>setTimeout(resolve,2000));continue;}
          throw new Error(`${pref.name}: ${'error' in body?body.error:'追加できませんでした。'}「全国追加を再開」で続けられます。`);
        }
        done.push(pref.code);setCompleted([...done]);
      }
      await load();
      setMessage(`全国${prefectures.length}都道府県に${STARTER_NATIONWIDE_COUNT}件ずつ、計${prefectures.length*STARTER_NATIONWIDE_COUNT}件を追加しました。`);
    });
  }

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
  useEffect(()=>{void perform(async()=>{await load();if(operation)await populationStatus(operation);});},[]);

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
      setDraft(previous=>previous.length<STARTER_TERRITORY_LIMITS.maxVertices?[...previous,point]:previous);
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
    const response=await client.api.admin['starter-territories'].preview.$post({json:{prefecture,count,size}});
    if(!response.ok)throw new Error('候補を取得できませんでした。都道府県を確認してください。');
    const {outlines}=await response.json();
    setSuggestions(outlines);
    if(outlines.length)map?.fitBounds(L.latLngBounds(outlines.flat()),{padding:[25,25],maxZoom:17});
    setMessage(outlines.length?`道路に沿う候補 ${outlines.length}件を表示しました。${outlines.length<count?'指定件数より少ないため、大きさや都道府県を変えると追加候補を探せます。':''}範囲を確認して公開してください。`
      :'条件に合う重なりのない道路の輪郭がありません。大きさや都道府県を変えるか、手動で描いてください。');
  }

  const outlines = draft.length>=3 ? [...suggestions,draft] : suggestions;
  const remaining=STARTER_TERRITORY_LIMITS.maxPublished-published.length;
  const squareMetres=(points:StarterPoint[])=>{
    const ring=points.map(([lat,lng])=>[lng,lat]);return Math.round(area(polygon([[...ring,ring[0]]]))).toLocaleString();
  };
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
    <p>公開歩行路・ランニングコースの実際の輪郭から抽選します。手描きも可能です。水色は公開前、黄色は公開中です。</p>
    <p>一度に{STARTER_TERRITORY_LIMITS.maxCandidates}件まで抽選・公開できます。全国の公開枠：{published.length} / {STARTER_TERRITORY_LIMITS.maxPublished}件（残り{remaining}件）</p>
    <div style={{padding:12,border:'1px solid #526775',borderRadius:8,marginBottom:16}}>
      <h3>全国にまとめて追加</h3>
      <p>47都道府県に標準サイズを20件ずつ、合計940件追加します。既存の領域は残します。同じ処理を再開しても二重には追加されません。</p>
      <button type="button" disabled={busy||!prefectures.length||completed.length===prefectures.length||remaining<(prefectures.length-completed.length)*STARTER_NATIONWIDE_COUNT}
        onClick={()=>void populateNationwide()}>{completed.length===prefectures.length&&prefectures.length?'全国追加は完了しています':operation?'全国追加を再開':'全国47都道府県に20件ずつ追加'}</button>
      {operation&&<p role="status">{completed.length} / 47県完了（{completed.length*STARTER_NATIONWIDE_COUNT}件）</p>}
      {operation&&<details><summary>都道府県ごとの追加状況</summary>
        <ul aria-label="全国追加の県別状況" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:8,paddingLeft:20}}>
          {prefectures.map(pref=><li key={pref.code}>{pref.name}：{completed.includes(pref.code)?`${STARTER_NATIONWIDE_COUNT}件追加済み`:'未完了'}</li>)}
        </ul>
      </details>}
    </div>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'end',marginBottom:12}}>
      <label>都道府県 <select value={prefecture} onChange={e=>{setPrefecture(e.target.value);setSuggestions([]);setMessage('');}} disabled={busy}>
        <option value="">選択してください</option>{prefectures.map(item=><option key={item.code} value={item.code}>{item.name}</option>)}
      </select></label>
      <label>大きさ <select value={size} onChange={e=>{setSize(e.target.value as StarterAreaSize);setSuggestions([]);setMessage('');}} disabled={busy}>
        {STARTER_AREA_SIZES.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}
      </select></label>
      <label>候補件数 <input style={{width:90}} type="number" min={1} max={STARTER_TERRITORY_LIMITS.maxCandidates} value={count}
        onChange={e=>setCount(e.target.valueAsNumber || 0)} disabled={busy}/></label>
      <button type="button" disabled={busy||!prefecture||!Number.isInteger(count)||count<1||count>STARTER_TERRITORY_LIMITS.maxCandidates} onClick={()=>void perform(generate)}>候補を抽選</button>
    </div>
    <div ref={canvas} role="region" aria-label="初期領域を作成する地図" style={{height:'clamp(300px,50vh,550px)',width:'100%',borderRadius:8,background:'#172532'}}/>
    {basemap==='error'&&<p role="status">背景地図を読み込めませんでした。</p>}
    <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBlock:12}}>
      <button type="button" disabled={busy||!draft.length} onClick={()=>setDraft(points=>points.slice(0,-1))}>最後の頂点を戻す</button>
      <button type="button" disabled={busy||!draft.length} onClick={()=>setDraft([])}>手描きを消す</button>
      <button type="button" disabled={busy||!outlines.length||outlines.length>STARTER_TERRITORY_LIMITS.maxCandidates||outlines.length>remaining||(draft.length>0&&draft.length<3)}
        onClick={()=>void publish()}>{outlines.length}件を公開</button>
      <button type="button" disabled={busy} onClick={()=>void perform(load)}>公開一覧を再読み込み</button>
    </div>
    {suggestions.length>0&&<ul aria-label="抽選候補" style={{maxHeight:280,overflowY:'auto',paddingLeft:22}}>{suggestions.map((outline,index)=><li key={outline[0].join(',')} style={{marginBottom:8}}>
      <button type="button" onClick={()=>map?.fitBounds(L.latLngBounds(outline),{maxZoom:17})}>候補 {index+1} · {squareMetres(outline)}㎡</button>{' '}
      <button type="button" disabled={busy} onClick={()=>setSuggestions(items=>items.filter(item=>item!==outline))}>候補 {index+1} を除外</button>
    </li>)}</ul>}
    {message&&<p role="status">{message}</p>}
    <h3>公開中の初期領域（{published.length}件）</h3>
    {published.length>0&&<ul style={{maxHeight:280,overflowY:'auto',paddingLeft:22}}>{published.map((item,index)=><li key={item.id} style={{marginBottom:8}}>
      <button type="button" onClick={()=>map?.fitBounds(L.geoJSON(item.geometry as GeoJSON.GeoJsonObject).getBounds(),{maxZoom:17})}>
        初期領域 {index+1} · {Math.round(item.area_sqm).toLocaleString()}㎡
      </button>{' '}
      <button type="button" disabled={busy} onClick={()=>void remove(item.id)}>削除</button>
    </li>)}</ul>}
  </section>;
}
