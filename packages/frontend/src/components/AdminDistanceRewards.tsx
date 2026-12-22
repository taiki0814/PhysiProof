import {useEffect,useState} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {distanceRewardFormSchema,distanceRewardListSchema,saveDistanceRewardSchema} from '@my-app/shared';
import type {DistanceRewardForm,ManagedDistanceReward} from '@my-app/shared';
import client from '../lib/hc';
import UniformAssetPicker from './UniformAssetPicker';
import {RewardEmblemImage} from './DistanceEmblemRewards';
import './AdminChestRewards.css';
const labels={emblem:'エンブレム・ロゴ',pattern:'柄',title:'称号'};
const blank:DistanceRewardForm={name:'',kind:'emblem',required_distance_km:1,asset:null,revision:0};
const api=client.api.admin['distance-rewards'];
export default function AdminDistanceRewards(){
 const [items,setItems]=useState<ManagedDistanceReward[]>(),[editing,setEditing]=useState<ManagedDistanceReward|null>(),
   [deleting,setDeleting]=useState<string>(),[deletingBusy,setDeletingBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(''),[refresh,setRefresh]=useState(0),[search,setSearch]=useState('');
 const {register,watch,reset,setValue,handleSubmit,formState}=useForm<DistanceRewardForm>({resolver:zodResolver(distanceRewardFormSchema),defaultValues:blank});
 const kind=watch('kind'),asset=watch('asset'),busy=formState.isSubmitting||deletingBusy;
 const [visible,setVisible]=useState(24);
 const matching=items?.filter(r=>(r.name+' '+labels[r.kind]+' '+r.required_distance_m/1000).toLowerCase().includes(search.trim().toLowerCase()))??[];
 useEffect(()=>{let active=true;setError('');void api.$get().then(async res=>{
   const data=await res.json();if(!res.ok)throw new Error('error' in data&&typeof data.error==='string'?data.error:'距離報酬を読み込めません。');
   if(active)setItems(distanceRewardListSchema.parse(data).items);
 }).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[refresh]);
 function open(item:ManagedDistanceReward|null){setEditing(item);setDeleting(undefined);setError('');setStatus('');
   if(item){const {id:_id,required_distance_m,...rest}=item;reset({...rest,required_distance_km:required_distance_m/1000});}else reset(blank);
 }
 const save=handleSubmit(async values=>{
   setError('');setStatus('');try{
     const {required_distance_km,...rest}=values;
     const json=saveDistanceRewardSchema.parse({...rest,required_distance_m:Math.round(required_distance_km*1000)});
     const res=editing?await api[':id'].$put({param:{id:editing.id},json}):await api.$post({json});
     const result=await res.json();if(!res.ok)throw new Error('error' in result&&typeof result.error==='string'?result.error:'保存できませんでした。');
     setEditing(undefined);setRefresh(n=>n+1);setStatus(editing?'距離報酬を更新しました。':'距離報酬を追加しました。');
   }catch(e){setError(e instanceof Error?e.message:'保存できませんでした。');}
 });
 async function remove(item:ManagedDistanceReward){setDeletingBusy(true);setError('');setStatus('');try{
   const res=await api[':id'].$delete({param:{id:item.id},json:{revision:item.revision}}),data=await res.json();
   if(!res.ok)throw new Error('error' in data&&typeof data.error==='string'?data.error:'削除できませんでした。');
   setDeleting(undefined);if(editing?.id===item.id)setEditing(undefined);setRefresh(n=>n+1);setStatus('今後の距離報酬から削除しました。獲得済みの報酬は残ります。');
 }catch(e){setError(e instanceof Error?e.message:'削除できませんでした。');}finally{setDeletingBusy(false);}}
 return <section className="admin-card pp-chest-admin pp-distance-admin">
   <p>累計走行距離でエンブレム・柄・称号を付与します。内容や距離の変更・削除は今後の配布に反映され、獲得済みの報酬は当時の内容で残ります。必要距離を下げた場合、達成済みの人は次の報酬表示・走行完了時に獲得します。</p>
   <div className="pp-chest-admin-actions"><button type="button" className="pp-admin-primary" disabled={busy||!items} onClick={()=>open(null)}>距離報酬を追加</button>
     <button type="button" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>再読み込み</button></div>
   {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
   {editing!==undefined&&<form className="pp-chest-admin-form" onSubmit={save}><h3>{editing?'距離報酬を編集':'新しい距離報酬'}</h3><fieldset disabled={busy}>
     <label>報酬名・称号名<input {...register('name')} maxLength={40}/></label>
     <label>必要な累計距離（km）<input type="number" inputMode="decimal" min="0.01" max="100000" step="0.01" {...register('required_distance_km',{valueAsNumber:true})}/></label>
     <small>0.01〜100,000km、0.01km単位。外部アプリの距離は含みません。</small>
     <label>種類<select value={kind} onChange={e=>{setValue('kind',e.target.value as DistanceRewardForm['kind'],{shouldDirty:true});setValue('asset',null,{shouldDirty:true});}}>
       {Object.entries(labels).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
     {kind==='title'?<p>報酬名をそのまま称号として使います。獲得後、ホームの「獲得した称号・装飾」から装備できます。</p>:<div>
       <p>「ユニフォーム管理」で報酬専用素材として登録・公開した画像を選択します。選んだ素材の部位カラー設定も利用できます。</p>
       {asset&&<div className="pp-distance-admin-selection"><RewardEmblemImage assetRef={asset}/><span>選択した素材</span></div>}
       <UniformAssetPicker key={kind} kind={kind} rewardOnly rewardCatalog="distance" value={asset??undefined} onSelect={ref=>setValue('asset',ref,{shouldDirty:true,shouldValidate:true})}/>
     </div>}
     {Object.keys(formState.errors).length>0&&<p role="alert">報酬名、必要距離、種類に合う素材を確認してください。</p>}
     <div className="pp-chest-admin-actions"><button type="submit" className="pp-admin-primary">{busy?'処理中…':'保存'}</button><button type="button" onClick={()=>setEditing(undefined)}>閉じる</button></div>
   </fieldset></form>}
   <label className="pp-distance-admin-search">報酬を検索<input aria-label="距離報酬を検索" value={search} onChange={e=>{setSearch(e.target.value);setVisible(24);}} placeholder="名前・種類・必要km" maxLength={80}/></label>
   <ul className="pp-chest-admin-list">{matching.slice(0,visible).map(item=><li key={item.id}>
     <div className="pp-distance-admin-summary">{item.asset&&<RewardEmblemImage assetRef={item.asset}/>}<div><strong>{item.name}</strong><small>{(item.required_distance_m/1000).toLocaleString('ja-JP')}km · {labels[item.kind]}</small></div></div>
     <div className="pp-chest-admin-actions">{deleting===item.id?<><span>今後の配布から外しますか？</span><button type="button" disabled={busy} onClick={()=>void remove(item)}>削除する</button><button type="button" disabled={busy} onClick={()=>setDeleting(undefined)}>やめる</button></>:<>
       <button type="button" disabled={busy} onClick={()=>open(item)}>編集</button><button type="button" disabled={busy} onClick={()=>setDeleting(item.id)}>削除</button></>}</div>
   </li>)}</ul>{items&&matching.length===0&&<p>{search?'条件に合う報酬はありません。':'距離報酬は未登録です。'}</p>}
   {matching.length>visible&&<button type="button" onClick={()=>setVisible(n=>n+24)}>さらに表示（残り{matching.length-visible}件）</button>}
 </section>;
}
