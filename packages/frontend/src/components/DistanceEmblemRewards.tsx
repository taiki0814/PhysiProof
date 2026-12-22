import {useEffect,useState} from 'react';
import {distanceRewardInventorySchema,type UniformAssetRef} from '@my-app/shared';
import client from '../lib/hc';
import {getUniformAsset,uniformAccountKey} from '../lib/uniformStudio/client';
import {useUniformResource} from '../lib/uniformStudio/useUniformResource';
import './DistanceEmblemRewards.css';

export function RewardEmblemImage({assetRef}:{assetRef:UniformAssetRef}){
  const {value,error}=useUniformResource(()=>getUniformAsset(assetRef,true),[assetRef.id,assetRef.revision,uniformAccountKey()]);
  return value?.dataUrl?<img className="pp-reward-emblem-image" src={value.dataUrl} alt="" loading="lazy"/>:<small role="status">{error?'画像を読み込めません':'読み込み中…'}</small>;
}
export default function DistanceEmblemRewards({selected,onSelect,kind='emblem'}:{selected?:UniformAssetRef;onSelect:(ref:UniformAssetRef)=>void;kind?:'emblem'|'pattern'}){
  const [inventory,setInventory]=useState<ReturnType<typeof distanceRewardInventorySchema.parse>>(),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const [visible,setVisible]=useState(12);
  useEffect(()=>{
    let active=true;setError('');
    void client.api['map-chests']['distance-rewards'].$get().then(async res=>{
      if(!res.ok)throw new Error('距離の勲章を読み込めませんでした。');
      const parsed=distanceRewardInventorySchema.parse(await res.json());if(active)setInventory(parsed);
    }).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};
  },[attempt]);
  const items=inventory?.items.filter(r=>r.kind===kind)??[],label=kind==='emblem'?'走行距離の勲章':'走行距離の柄';
  return <section className="pp-distance-emblems" aria-label={label}>
    <h4>{label}</h4>
    <p>foopeで走った累計距離で獲得。獲得後は選択して部位の色を変えられます。外部アプリの記録は対象外です。</p>
    {error?<p role="alert">{error}<button type="button" onClick={()=>setAttempt(n=>n+1)}>再読み込み</button></p>:!inventory?<p role="status">獲得状況を確認中…</p>:<>
      <p className="pp-distance-emblems-total">累計 {(inventory.total_distance_m/1000).toLocaleString('ja-JP',{maximumFractionDigits:2})} km</p>
      {!items.length&&<p>現在、この種類の距離報酬はありません。</p>}
      <div className="pp-distance-emblems-grid">{items.slice(0,visible).map(reward=>{
        const asset=reward.asset!,owned=!!reward.unlocked_at,chosen=selected?.id===asset.id&&selected.revision===asset.revision;
        return <button key={reward.id} type="button" disabled={!owned} aria-pressed={chosen} onClick={()=>onSelect(asset)}>
          <RewardEmblemImage assetRef={asset}/><strong>{reward.name}</strong>
          <span>{(reward.required_distance_m/1000).toLocaleString('ja-JP')} km · {owned?'獲得済み':'未獲得'}</span>
          {!owned&&<><progress aria-label={reward.name+'の達成度'} max={reward.required_distance_m} value={Math.min(inventory.total_distance_m,reward.required_distance_m)}/>
            <small>あと {((reward.required_distance_m-inventory.total_distance_m)/1000).toLocaleString('ja-JP',{maximumFractionDigits:2})} km</small></>}
          {owned&&(reward.retired||reward.changed)&&<small>獲得時の内容を保持</small>}
        </button>;
      })}</div>
      {items.length>visible&&<button type="button" onClick={()=>setVisible(n=>n+12)}>さらに表示（残り{items.length-visible}点）</button>}
    </>}
  </section>;
}
