import {useEffect} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import type {z} from 'zod';
import L from 'leaflet';
import {routeProposalFormSchema} from '@my-app/shared';
import type {RouteProposalModel} from '../lib/useRouteProposal';
import InfoHint from './InfoHint';
import './RouteProposalPanel.css';
export default function RouteProposalPanel({map,model,tracking}:{map:L.Map|null;model:RouteProposalModel;tracking:boolean}){
  const {proposal,busy,error,cooldown}=model;
  const form=useForm<z.infer<typeof routeProposalFormSchema>>({resolver:zodResolver(routeProposalFormSchema),defaultValues:{distance_km:proposal?proposal.target_m/1000:5,location_consent:false}});
  const delta=proposal?Math.round((proposal.distance_m-proposal.target_m)/10)/100:0;
  useEffect(()=>{
    if(!map||!proposal)return;
    const group=L.layerGroup().addTo(map);
    L.polyline(proposal.coordinates,{color:'#171409',weight:8,opacity:.9,interactive:false}).addTo(group);
    L.polyline(proposal.coordinates,{color:'#ffd46b',weight:4,opacity:.95,dashArray:'12 7',interactive:false}).addTo(group);
    L.circleMarker(proposal.coordinates[0],{radius:7,color:'#171409',weight:3,fillColor:'#ffd46b',fillOpacity:1}).bindTooltip('参考ルートの出発・到着').addTo(group);
    // Reframe only for a newly displayed proposal/map, never on live GPS updates.
    if(!tracking)map.fitBounds(L.latLngBounds(proposal.coordinates),{padding:[28,28],maxZoom:16});
    return()=>{group.clearLayers();map.removeLayer(group);};
  },[map,proposal]);
  const show=()=>{if(map&&proposal&&!tracking)map.fitBounds(L.latLngBounds(proposal.coordinates),{padding:[28,28],maxZoom:16});};
  return <section className="pp-route-proposal" aria-label="目標距離の参考ルート"><header><h3>距離からルート提案</h3><InfoHint label="参考ルートの仕組み" text="現在地発着の歩行者ルートを道路データから自動探索します。生成AI APIは使いません。目標距離に近づけますが、同じ道の往復や階段を含む場合があり、通行可否・安全・距離一致は保証できません。実際の標識や道路状況を確認してください。生成時のみ現在地・経由点をFOSSGISへ送信し、先方のアクセスログに残る場合があります。foopeには経路・座標を保存しません。この画面を開いている間のメモリーだけで保持し、次の走行終了・中止、削除、ログアウト、再読み込みで消えます。生成は30秒間隔・1日20回まで。再生成に失敗した場合、前の参考ルートは残します。生成した線をゲーム成績に加算することはありません。"/></header>
    <form onSubmit={form.handleSubmit(async value=>{await model.generate(value.distance_km,value.location_consent);})}>
      <div className="pp-route-proposal-input"><label>目標距離（km）<input type="number" inputMode="decimal" min="0.5" max="20" step="any" {...form.register('distance_km')} disabled={busy||tracking}/></label><button type="submit" disabled={busy||tracking||cooldown>0}>{busy?'経路を探索中…':cooldown>60?`約${Math.ceil(cooldown/60)}分後に生成`:cooldown>0?`${cooldown}秒後に生成`:proposal?'別のルートを生成':'参考ルートを生成'}</button></div>
      {form.formState.errors.distance_km&&<p role="alert">{form.formState.errors.distance_km.message}</p>}
      <label className="pp-route-proposal-consent"><input type="checkbox" {...form.register('location_consent')} disabled={busy||tracking}/><span>生成のため、現在地と経由点を外部の歩行者経路サービス（FOSSGIS）へ送信することを確認しました。</span></label>
      {form.formState.errors.location_consent&&<p role="alert">{form.formState.errors.location_consent.message}</p>}
    </form>
    {error&&<p role="alert">{error}</p>}
    {proposal&&<div className="pp-route-proposal-result"><strong>参考：約{(proposal.distance_m/1000).toFixed(2)} km</strong><span>目標{(proposal.target_m/1000).toFixed(2)}kmとの差 {delta>0?'+':''}{delta.toFixed(2)} km{!proposal.within_target?'（距離の差が大きめです）':''}</span><p>黄色の破線 · 次の走行終了まで表示</p><div className="pp-route-proposal-actions"><button type="button" disabled={tracking||!map} onClick={show}>ルート全体を見る</button><button type="button" onClick={model.clear}>参考ルートを削除</button></div><small>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> · <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener noreferrer">FOSSGIS</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">地図を修正</a></small></div>}
    {busy&&<button type="button" onClick={model.clear}>生成を取り消す</button>}
    {proposal&&proposal.start_offset_m>=10&&<p className="pp-route-proposal-note">道路上の出発点は現在地から約{Math.round(proposal.start_offset_m)}mです。黄色の出発マーカーを確認してください。</p>}
    <p className="pp-route-proposal-note">0.5〜20km・現在地発着。計測中も参考線は残ります。再読み込みすると消えます。</p>
    {tracking&&<p className="pp-route-proposal-note">計測中は削除のみ可能です。新しい生成は走行前に行ってください。</p>}
  </section>;
}
