import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import {externalRoutePublicViewSchema,externalRouteOwnerViewSchema,externalRunningSource,type ExternalRouteGeometry} from '@my-app/shared';
import client from '../lib/hc';
import InfoHint from './InfoHint';
import './ExternalRunningPanel.css';
export default function ExternalRouteLayer({map,userId,tracking=false}:{map:L.Map|null;userId:string;tracking?:boolean}){
  const [mode,setMode]=useState<'off'|'mine'|'community'>('off'),[refresh,setRefresh]=useState(0),[message,setMessage]=useState('');
  const [ownBounds,setOwnBounds]=useState<L.LatLngBounds|null>(null);
  const layer=useRef<L.LayerGroup|null>(null);
  const session=useRef({userId,token:localStorage.getItem('physiproof_access_token')});
  if(session.current.userId!==userId)session.current={userId,token:localStorage.getItem('physiproof_access_token')};
  useEffect(()=>{setMode('off');setMessage('');},[userId]);
  useEffect(()=>{
    if(!map)return;
    setOwnBounds(null);
    let active=true,sequence=0,timer:ReturnType<typeof setTimeout>|undefined,expiry:ReturnType<typeof setTimeout>|undefined;
    const token=session.current.token,options={headers:{Authorization:`Bearer ${token??''}`}};
    const group=L.layerGroup().addTo(map);layer.current=group;
    const current=(ticket:number)=>active&&ticket===sequence&&token===localStorage.getItem('physiproof_access_token');
    const draw=(routes:{segments:ExternalRouteGeometry;source_id:string}[])=>{group.clearLayers();for(const r of routes){const source=externalRunningSource(r.source_id);for(const s of r.segments)L.polyline(s,{color:source.color,weight:4,opacity:.8,dashArray:'8 6',interactive:false}).addTo(group);}clearTimeout(expiry);expiry=setTimeout(()=>{clear();setMessage('表示の有効期限が切れました。再読み込みしてください。');},60000);};
    const load=async()=>{
      const ticket=++sequence;group.clearLayers();clearTimeout(expiry);setOwnBounds(null);
      if(token!==localStorage.getItem('physiproof_access_token')){setMessage('ログインが変更されました。画面を開き直してください。');return;}
      if(mode==='off'){setMessage('');return;}
      if(!navigator.onLine||document.visibilityState==='hidden'){setMessage('オンラインで再読み込みしてください。');return;}
      try{
        if(mode==='mine'){
          const r=await client.api.running.external.routes.$get({},options);if(!r.ok)throw new Error('自分のルートを読み込めません。');const data=externalRouteOwnerViewSchema.parse(await r.json());if(!current(ticket))return;draw(data.routes);if(data.routes.length)setOwnBounds(L.latLngBounds(data.routes.flatMap(r=>r.segments.flat())));setMessage(`自分のルート ${data.routes.length}件（本人用の全経路）`);
        }else{
          const b=map.getBounds(),south=Math.max(-85,b.getSouth()),north=Math.min(85,b.getNorth()),west=b.getWest(),east=b.getEast();
          if(north<=south||east<=west||north-south>2||east-west>2||west< -180||east>180){setMessage('地図を拡大してから再読み込みしてください。');return;}
          const r=await client.api.running.external.routes.community.$get({query:{south:String(south),north:String(north),west:String(west),east:String(east)}},options);if(!r.ok)throw new Error('共有ルートを読み込めません。');const data=externalRoutePublicViewSchema.parse(await r.json());if(!current(ticket))return;draw(data.routes);setMessage(`共有ルート ${data.routes.length}件${data.truncated?'（最大50件。拡大して絞り込めます）':''} · 過去の経路です`);
        }
      }catch(e){if(current(ticket)){group.clearLayers();setMessage(e instanceof Error?e.message:'読み込めませんでした。');}}
    };
    const clear=()=>{sequence++;clearTimeout(expiry);group.clearLayers();setOwnBounds(null);};
    const changed=()=>{clear();setMessage('共有設定が変更されました。再読み込みしてください。');};
    const moved=()=>{if(mode==='off')return;clear();clearTimeout(timer);if(!tracking){setMessage('表示範囲のルートを確認しています…');timer=setTimeout(()=>void load(),700);}else setMessage('計測中の自動再取得は停止中です。必要なときに再読み込みできます。');};
    const hidden=()=>{clear();if(document.visibilityState==='visible')setMessage('表示に戻りました。最新の共有設定で再読み込みしてください。');};
    if(mode!=='off')void load();else setMessage('');
    map.on('moveend',moved);window.addEventListener('foope-external-routes-changed',changed);document.addEventListener('visibilitychange',hidden);
    // Every successful display expires; no network polling while running.
    return()=>{active=false;sequence++;clearTimeout(timer);clearTimeout(expiry);map.off('moveend',moved);window.removeEventListener('foope-external-routes-changed',changed);document.removeEventListener('visibilitychange',hidden);group.clearLayers();map.removeLayer(group);layer.current=null;};
  },[map,mode,refresh,userId,tracking]);
  return <section className="pp-external-running pp-external-map-controls" aria-label="外部GPXルート表示"><header><h3>外部ルート</h3><InfoHint label="外部ルートの表示" text="共有を許可した走行ルートファイル（GPX）を破線で表示します。未登録の方の提供分は管理者が確認・承認したものだけです。Runkeeperは水色、その他のGPXは紫。提供元は本人申告です。過去30日の経路であり、現在走っている人や混雑度ではありません。共有ルートには名前・日時を出さず、各区間の始点・終点から500mを保護します。領域・対戦・走行距離合計への加算はありません。計測中は自動取得を停止します。地図移動や共有変更時に表示を消す場合があります。"/></header><div className="pp-external-actions">{([['off','非表示'],['mine','自分のルート'],['community','共有ルート']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={mode===value} onClick={()=>setMode(value)}>{label}</button>)}{mode!=='off'&&<button type="button" onClick={()=>setRefresh(n=>n+1)}>再読み込み</button>}{mode==='mine'&&<button type="button" disabled={tracking||!ownBounds} onClick={()=>{if(ownBounds&&!tracking)map?.fitBounds(ownBounds,{padding:[24,24],maxZoom:16});}}>GPX全体へ移動</button>}</div>{mode!=='off'&&<><p role="status">{message}</p><p className="pp-external-note"><span style={{color:'#63d8ec'}}>━ Runkeeper</span> / <span style={{color:'#d7b4ff'}}>━ その他のGPX</span> · 走行ルートファイル（GPX）の追加・共有設定はホームの「走行距離・外部連携」</p></>}</section>;
}
