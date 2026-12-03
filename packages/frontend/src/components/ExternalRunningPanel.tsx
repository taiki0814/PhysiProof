import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {externalRunningConsentSchema,externalRunningViewSchema,externalRunningSnapshotSchema,externalRunningFileImportSchema,externalRunningDisplay,externalRunningSource,type ExternalRunningView,type ExternalRunningRecord} from '@my-app/shared';
import type {z} from 'zod';
import client from '../lib/hc';
import {hasNativeHealthBridge,nativeHealthStatus,authorizeNativeHealth,readNativeHealth,openNativeHealthSettings} from '../lib/nativeHealth';
import InfoHint from './InfoHint';
import RunkeeperCsvImport from './RunkeeperCsvImport';
const ExternalRoutesPanel=React.lazy(()=>import('./ExternalRoutesPanel'));
import './ExternalRunningPanel.css';
const date=(ms:number)=>new Date(ms).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
type Owner={epoch:number;token:string|null};
const appKey=(id:string)=>{const source=externalRunningSource(id);return source.name==='その他のアプリ'?id:source.name;};
export function ExternalSourceCards({records,onSelect,selected='all'}:{records:ExternalRunningRecord[];onSelect?:(key:string)=>void;selected?:string}){
  const display=externalRunningDisplay(records);
  const groups=new Map<string,{name:string;color:string;meters:number;count:number;methods:Set<string>}>();
  for(const r of records){const source=externalRunningSource(r.source_id),key=appKey(r.source_id);if(!groups.has(key))groups.set(key,{name:source.name==='その他のアプリ'?`${source.name} · ${r.source_id}`:source.name,color:source.color,meters:0,count:0,methods:new Set()});groups.get(key)!.methods.add(source.method);}
  for(const r of display.records){const group=groups.get(appKey(r.source_id))!;group.meters+=r.distance_m;group.count++;}
  return <div className="pp-external-app-cards">{[...groups].map(([key,g])=><button type="button" key={key} style={{'--source-color':g.color} as React.CSSProperties} aria-pressed={selected===key} onClick={()=>onSelect?.(selected===key?'all':key)}><span className="pp-external-source-dot" aria-hidden="true"/><strong>{g.name}</strong><span>{(g.meters/1000).toFixed(2)} km · {g.count}件</span><small>{[...g.methods].join(' / ')}</small></button>)}</div>;
}
export default function ExternalRunningPanel({userId,appDistanceM}:{userId:string;appDistanceM:number}){
  const [data,setData]=useState<ExternalRunningView|null>(null),[capability,setCapability]=useState({supported:false,authorized:false});
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[filter,setFilter]=useState('all');
  const [confirming,setConfirming]=useState(false);
  const mounted=useRef(false),token=useRef<string|null>(null),epoch=useRef(0),working=useRef(false);
  const form=useForm<z.infer<typeof externalRunningConsentSchema>>({resolver:zodResolver(externalRunningConsentSchema),defaultValues:{enabled:false,revision:0}});
  const owner=():Owner=>({epoch:epoch.current,token:token.current});
  function assertAccount(expected:Owner){if(!mounted.current||expected.epoch!==epoch.current||expected.token!==token.current||token.current!==localStorage.getItem('physiproof_access_token'))throw new Error('ログインが変更されました。画面を開き直してください。');}
  const pinned=(expected:Owner)=>({headers:{Authorization:`Bearer ${expected.token??''}`}});
  async function reload(expected=owner()){
    assertAccount(expected);const res=await client.api.running.external.$get({},pinned(expected));
    if(!res.ok)throw new Error('外部連携の記録を読み込めませんでした。');
    const value=externalRunningViewSchema.parse(await res.json());assertAccount(expected);setData(value);form.setValue('revision',value.revision);
  }
  useEffect(()=>{
    mounted.current=true;token.current=localStorage.getItem('physiproof_access_token');epoch.current++;working.current=false;setBusy(false);setData(null);setError('');setNotice('');setFilter('all');setConfirming(false);setCapability({supported:false,authorized:false});form.reset({enabled:false,revision:0});
    const expected=owner();void reload(expected).catch(e=>{if(mounted.current&&expected.epoch===epoch.current)setError(e.message);});
    if(hasNativeHealthBridge())void nativeHealthStatus().then(v=>{assertAccount(expected);setCapability(v);}).catch(()=>{});
    return()=>{mounted.current=false;epoch.current++;};
  },[userId]);
  async function action(work:(expected:Owner)=>Promise<void>):Promise<boolean>{
    if(working.current)return false;const expected=owner();working.current=true;setBusy(true);setError('');setNotice('');
    try{assertAccount(expected);await work(expected);return true;}
    catch(e){if(mounted.current&&expected.epoch===epoch.current)setError(e instanceof Error?e.message:'外部連携に失敗しました。');return false;}
    finally{if(mounted.current&&expected.epoch===epoch.current){working.current=false;setBusy(false);}}
  }
  const connect=form.handleSubmit(async values=>{
    if(!values.enabled){form.setError('enabled',{message:'保存・表示への同意が必要です。'});return;}
    await action(async expected=>{
      const res=await client.api.running.external.consent.$put({json:values},pinned(expected));assertAccount(expected);
      if(!res.ok)throw new Error('連携設定を保存できませんでした。再読み込みしてください。');
      await reload(expected);setNotice('外部連携を有効にしました。Health Connectの同期、CSV・GPX取り込みを選んでください。');form.setValue('enabled',false);
    });
  });
  function sync(){void action(async expected=>{
    if(!data?.enabled)return;
    let permission=await nativeHealthStatus();assertAccount(expected);
    if(!permission.authorized){permission=await authorizeNativeHealth();assertAccount(expected);}setCapability(permission);
    if(!permission.authorized)throw new Error('読み取りが許可されていません。「端末の権限設定」で確認してください。');
    const snapshot=await readNativeHealth();assertAccount(expected);
    const payload=externalRunningSnapshotSchema.parse({...snapshot,provider:'health_connect',revision:data.revision});
    const res=await client.api.running.external.sync.$put({json:payload},pinned(expected));assertAccount(expected);
    if(!res.ok)throw new Error('外部記録を保存できませんでした。連携状態と合計500件の上限を確認し、再読み込みしてください。');
    await reload(expected);setNotice('Health Connectを同期しました。CSV取込分は残しています。ゲーム成績には加算していません。');
  });}
  const importFile=(records:ExternalRunningRecord[])=>action(async expected=>{
    if(!data?.enabled)throw new Error('保存への同意を確認してください。');
    const json=externalRunningFileImportSchema.parse({provider:'runkeeper_csv',revision:data.revision,records});
    const res=await client.api.running.external.import.$put({json},pinned(expected));assertAccount(expected);
    if(!res.ok)throw new Error('CSVを保存できませんでした。連携状態・直近30日・合計500件の上限を確認し、内容を再確認してください。');
    await reload(expected);setNotice('RunkeeperのCSVを保存しました。Health Connectの記録は残しています。');
  });
  function disconnect(){if(!data)return;void action(async expected=>{
    const res=await client.api.running.external.consent.$put({json:{enabled:false,revision:data.revision}},pinned(expected));assertAccount(expected);
    if(!res.ok)throw new Error('解除できませんでした。再読み込みしてお試しください。');
    await reload(expected);form.reset({enabled:false,revision:data.revision+1});setConfirming(false);setNotice('外部記録を削除しました。端末の読み取り権限はHealth Connect設定から撤回できます。');
  });}
  const display=useMemo(()=>externalRunningDisplay(data?.records??[]),[data?.records]);
  const filtered=filter==='all'?display.records:display.records.filter(r=>appKey(r.source_id)===filter);
  return <section className="pp-external-running" aria-label="走行距離・外部連携">
    <header><div><small>MY RUNNING / 記録の出どころ</small><h3>走行距離・外部連携</h3></div><InfoHint label="外部連携とゲーム成績" text="距離連携は本人だけの参考記録です。GPX経路は別途共有設定を選べます。対戦得点・チーム貢献・領域・周回・ミッション・ランキング・距離称号には反映しません。アプリ計測との合算はせず、両方で測った同じ運動も二重加算しません。外部記録内で時刻が重なる運動は距離が長い方を代表として表示します。提供元による計測誤差や同期遅れがあります。"/></header>
    <div className="pp-distance-sources"><article className="pp-distance-app"><span>foope · アプリ計測</span><strong>{(Math.max(0,appDistanceM)/1000).toFixed(2)} <small>km</small></strong><p>これまでの個人走行距離<br/>距離称号の対象</p></article><article className="pp-distance-external"><span>外部連携 · 参考記録</span><strong>{data?.enabled&&data.synced_at_ms!==null?(display.distance_m/1000).toFixed(2):'—'} <small>km</small></strong><p>直近30日の取り込み分<br/>ゲーム成績への加算なし</p></article></div>
    <p className="pp-external-note">距離記録は本人だけに表示。外部とアプリの距離は合算しません。GPX経路の共有は、別途ルートごとに選べます。</p>
    {error&&<div role="alert">{error}<button type="button" disabled={busy} onClick={()=>void action(reload)}>再読み込み</button></div>}
    {!data&&!error&&<p role="status">連携状態を確認しています…</p>}
    {data?.enabled?<>
      <ExternalSourceCards records={data.records} selected={filter} onSelect={setFilter}/>
      {filter!=='all'&&<button type="button" onClick={()=>setFilter('all')}>すべてのアプリを表示</button>}
      <div className="pp-external-actions"><button type="button" disabled={busy||confirming||!capability.supported} onClick={sync}>{busy?'処理中…':'Health Connectを同期'}</button><button type="button" disabled={busy||confirming} onClick={()=>setConfirming(true)}>外部連携を解除・記録を削除</button></div>
      {confirming&&<div role="group" aria-label="外部記録の削除確認" className="pp-external-delete-confirm"><p>このアカウントに保存した外部記録をすべて削除し、連携を解除します。foope計測・提供元の記録は消えません。</p><div className="pp-external-actions"><button type="button" disabled={busy} onClick={disconnect}>削除して解除する</button><button type="button" disabled={busy} onClick={()=>setConfirming(false)}>やめる</button></div></div>}
      {!confirming&&<RunkeeperCsvImport key={userId} disabled={busy} onImport={importFile}/>}
      {!confirming&&<React.Suspense fallback={<p>GPX機能を読み込み中…</p>}><ExternalRoutesPanel key={userId} userId={userId} enabled={data.enabled} onChanged={()=>reload()}/></React.Suspense>}
      {data.synced_at_ms!==null&&<p className="pp-external-note">最終更新：{date(data.synced_at_ms)}<br/>Health ConnectとCSVはそれぞれの取込分を置換します。合計500件まで保存できます。</p>}
      <details><summary>外部のランニング履歴（{filtered.length}件）</summary><div className="pp-external-history">{filtered.length?filtered.map(r=>{const source=externalRunningSource(r.source_id);return <article key={r.source_id+':'+r.record_id} style={{'--source-color':source.color} as React.CSSProperties}><span className="pp-external-badge">{source.name} · {source.method}</span><time dateTime={new Date(r.started_at_ms).toISOString()}>{date(r.started_at_ms)}</time><strong>{(r.distance_m/1000).toFixed(2)} km</strong><small>{Math.round((r.ended_at_ms-r.started_at_ms)/60000)}分 · 提供元：{r.source_id}</small></article>;}):<p>表示するランニングはありません。Health Connectでは提供元アプリの運動と距離の共有を確認してください。歩数からの推定はしません。</p>}</div></details>
      {display.omitted>0&&<p className="pp-external-note">時間が重なる外部記録{display.omitted}件を二重計上から除外しました。アプリ別の距離・件数も除外後の値です。</p>}
    </>:data?<form onSubmit={connect}>
      <label className="pp-external-consent"><input type="checkbox" {...form.register('enabled')} disabled={busy}/><span>外部ランニングの日時・距離・提供元・記録IDを自分のアカウントに保存し、本人向けに表示することに同意します。</span></label>
      <p className="pp-external-note">位置情報の統計利用とは別の同意です。Health Connect・CSVではGPS経路・心拍・睡眠は読み取りません。GPXは別途、位置情報保存への同意が必要です。解除するとGPXと共有設定を含む外部記録を削除します。</p>
      {form.formState.errors.enabled&&<p role="alert">{form.formState.errors.enabled.message}</p>}<button type="submit" disabled={busy}>同意して外部連携を有効にする</button>
    </form>:null}
    {!capability.supported&&<p className="pp-external-note">Health Connectの取り込みはAndroid 14以降の対応foopeアプリで利用できます。WebでもRunkeeper CSVの取り込みと保存済み記録の表示ができます。</p>}
    {capability.supported&&<button type="button" className="pp-external-settings" disabled={busy} onClick={()=>void action(async expected=>{await openNativeHealthSettings();assertAccount(expected);})}>端末の権限設定</button>}
    <details><summary>対応アプリと取り込める記録</summary><p className="pp-external-note">Nike Run Clubなどの記録は、そのアプリがHealth Connectへランニングと距離を書き出している場合に取得できます。foopeから各社アカウントへ直接ログインする機能ではありません。未共有の場合は取得できません。RunkeeperはCSVから取り込めます。直近30日の完了した走行だけを表示し、保存期限を過ぎた記録は削除します。</p></details>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
