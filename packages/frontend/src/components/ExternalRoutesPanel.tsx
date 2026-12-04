import {useEffect,useRef,useState} from 'react';
import {externalRouteOwnerViewSchema,externalRouteImportSchema,maskExternalRoute,type ExternalRouteOwnerView,type ExternalRouteImport} from '@my-app/shared';
import client from '../lib/hc';
import {importGpx,GPX_MAX_BYTES,type GpxPreview} from '../lib/gpxImport';
import ExternalRoutePreview from './ExternalRoutePreview';
import InfoHint from './InfoHint';
import GpxGuide from './GpxGuide';
export default function ExternalRoutesPanel({userId,enabled,onChanged}:{userId:string;enabled:boolean;onChanged:()=>Promise<void>}){
  const [data,setData]=useState<ExternalRouteOwnerView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [file,setFile]=useState<File|null>(null),[source,setSource]=useState<ExternalRouteImport['source_id']>('file.runkeeper');
  const [preview,setPreview]=useState<GpxPreview|null>(null),[previewRevision,setPreviewRevision]=useState(0),[consent,setConsent]=useState(false),[confirm,setConfirm]=useState<{id:string;kind:'share'|'delete'}|null>(null),[selected,setSelected]=useState('');
  const generation=useRef(0),working=useRef(false),sessionToken=useRef<string|null>(null);
  const capture=()=>({epoch:generation.current,token:sessionToken.current});
  const assert=(v:ReturnType<typeof capture>)=>{if(v.epoch!==generation.current||v.token!==localStorage.getItem('physiproof_access_token'))throw new Error('ログインが変更されました。開き直してください。');};
  const options=(v:ReturnType<typeof capture>)=>({headers:{Authorization:`Bearer ${v.token??''}`}});
  async function load(v:ReturnType<typeof capture>){assert(v);const r=await client.api.running.external.routes.$get({},options(v));if(!r.ok)throw new Error('GPX経路を取得できません。');const value=externalRouteOwnerViewSchema.parse(await r.json());assert(v);setData(value);return value;}
  useEffect(()=>{generation.current++;sessionToken.current=localStorage.getItem('physiproof_access_token');working.current=false;setBusy(false);setData(null);setPreview(null);setConsent(false);setConfirm(null);setSelected('');setError('');setNotice('');setFile(null);const v=capture();if(enabled)void load(v).catch(e=>{if(v.epoch===generation.current)setError(e.message);});return()=>{generation.current++;};},[userId,enabled]);
  async function action(work:(v:ReturnType<typeof capture>)=>Promise<void>){if(working.current)return;const v=capture();working.current=true;setBusy(true);setError('');setNotice('');try{assert(v);await work(v);}catch(e){if(v.epoch===generation.current)setError(e instanceof Error?e.message:'処理できませんでした。');}finally{if(v.epoch===generation.current){working.current=false;setBusy(false);}}}
  const reset=()=>{setPreview(null);setConsent(false);setError('');};
  const inspect=()=>void action(async v=>{if(!file||!data?.enabled)return;const revision=data.revision;if(file.size>GPX_MAX_BYTES)throw new Error('GPXは2MB以下で選んでください。');const text=await file.text();assert(v);const result=await importGpx(text,source);assert(v);setPreview(result);setPreviewRevision(revision);setConsent(false);});
  const saved=async(v:ReturnType<typeof capture>)=>{await load(v);assert(v);await onChanged();assert(v);window.dispatchEvent(new Event('foope-external-routes-changed'));};
  const save=()=>void action(async v=>{if(!preview||!consent)return;const {distance_m,original_points,...route}=preview;const json=externalRouteImportSchema.parse({...route,revision:previewRevision,storage_consent:true});const r=await client.api.running.external.routes.$post({json},options(v));assert(v);if(!r.ok)throw new Error('GPXを保存できませんでした。連携状態・期間・50件の上限を確認し、再読み込みしてください。');await saved(v);setPreview(null);setConsent(false);setNotice('GPXを非公開で保存しました。同じ経路の再取り込みも非公開に戻ります。');});
  const mutate=(id:string,kind:'share'|'private'|'delete')=>void action(async v=>{
    if(!data)return;
    const r=kind==='delete'?await client.api.running.external.routes[':id'].$delete({param:{id},json:{revision:data.revision}},options(v)):await client.api.running.external.routes[':id'].$put({param:{id},json:{revision:data.revision,shared:kind==='share'}},options(v));
    assert(v);if(!r.ok)throw new Error('変更できませんでした。再読み込みしてお試しください。');await saved(v);setConfirm(null);setNotice(kind==='delete'?'GPXを削除しました。':kind==='share'?'保護した経路を共有しました。':'経路を非公開にしました。');
  });
  const chosen=data?.routes.find(r=>r.route_id===selected);
  return <section className="pp-external-routes" aria-label="走行ルートファイル（GPX）・共有設定"><header><h3>走行ルートファイル（GPX）</h3><InfoHint label="GPXと共有ルール" text="本人が提供した経路だけを取り込みます。初期状態は非公開です。共有するとログインした利用者全員の共有ルートマップに表示されます。各区間の始点・終点から500m以内と、そこを横切る線分は除外しますが、住所や行動の推測を完全には防げません。名前・正確な走行日時は共有しません。公開済みデータの閲覧者による保存までは取り消せません。保存は直近30日・50件まで。ゲーム成績・距離合計・統計に加算しません。"/></header>
    <p className="pp-external-note">自分で書き出した走行ルートファイル（GPX）を地図に表示します。自動同期ではありません。CSV・Health Connectの距離には合算しません。</p>
    <GpxGuide/><p><a href="/contribute-route" target="_blank" rel="noopener noreferrer">アカウントを持っていない方のルート提供はこちら</a></p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <button type="button" disabled={busy} onClick={()=>void action(async v=>{await load(v);})}>GPX一覧を再読み込み</button>
    <details><summary>GPXを取り込む</summary>
      <a href="https://help.runkeeper.com/en/hc/how-to-export-your-runkeeper-data" target="_blank" rel="noopener noreferrer">Runkeeper公式のGPX出力手順</a>
      <div className="pp-external-import-fields"><label>提供元（本人申告）<select value={source} disabled={busy} onChange={e=>{reset();setSource(e.target.value as ExternalRouteImport['source_id']);}}><option value="file.runkeeper">Runkeeper</option><option value="file.gpx">その他のGPX</option></select></label><label>GPX（2MB以下・1走行）<input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" disabled={busy} onChange={e=>{reset();setFile(e.target.files?.[0]??null);}}/></label></div>
      <button type="button" disabled={busy||!file} onClick={inspect}>走行ルートファイル（GPX）の内容を確認</button>
      {preview&&<div className="pp-external-import-preview"><p>{new Date(preview.started_at_ms).toLocaleString()} · 約{(preview.distance_m/1000).toFixed(2)}km</p><p className="pp-external-note">{preview.original_points}点 → 保存{preview.segments.flat().length}点。間引いた経路の概算距離です。背景地図を取得せずに確認できます。</p><ExternalRoutePreview segments={preview.segments} source={source}/>
        <label className="pp-external-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/><span>自分の走行経路であることを確認し、このGPS経路・走行日時をアカウントに保存することに同意します。保存直後は非公開です。</span></label>
        <button type="button" disabled={busy||!consent} onClick={save}>非公開でGPXを保存</button></div>}
    </details>
    <details><summary>保存したGPX（{data?.routes.length??0}/50件）</summary><div className="pp-external-route-list">{data?.routes.map(r=><article key={r.route_id}><strong>{r.source_id==='file.runkeeper'?'Runkeeper':'その他のGPX'} · {r.shared?'共有中':'非公開'}</strong><span>{new Date(r.started_at_ms).toLocaleDateString()} · 約{(r.distance_m/1000).toFixed(2)}km</span><div className="pp-external-actions"><button type="button" disabled={busy} onClick={()=>setSelected(selected===r.route_id?'':r.route_id)}>経路を確認</button><button type="button" disabled={busy||(!r.shared&&!r.can_share)} onClick={()=>r.shared?mutate(r.route_id,'private'):setConfirm({id:r.route_id,kind:'share'})}>{r.shared?'非公開にする':'保護した経路を共有'}</button><button type="button" disabled={busy} onClick={()=>setConfirm({id:r.route_id,kind:'delete'})}>削除</button></div>{!r.can_share&&<small>500mの保護後に経路が残らないため、共有できません。</small>}</article>)}</div>{data&&!data.routes.length&&<p>保存したGPXはありません。</p>}</details>
    {chosen&&<><p>自分用の全経路</p><ExternalRoutePreview segments={chosen.segments} source={chosen.source_id}/></>}
    {confirm&&<div className="pp-external-import-preview" role="group" aria-label={confirm.kind==='share'?'経路の共有確認':'経路の削除確認'}>{confirm.kind==='share'?<><p>下の保護後の経路を、ログインした利用者全員に共有します。住所・行動の推測を完全には防げません。公開してよい経路か確認してください。</p>{(()=>{const r=data?.routes.find(r=>r.route_id===confirm.id);return r?<ExternalRoutePreview segments={maskExternalRoute(r.segments)} source={r.source_id}/>:null;})()}</>:<p>このGPXを削除します。Runkeeperの元データは消えません。</p>}<div className="pp-external-actions"><button type="button" disabled={busy} onClick={()=>mutate(confirm.id,confirm.kind)}>{confirm.kind==='share'?'確認して共有する':'GPXを削除する'}</button><button type="button" disabled={busy} onClick={()=>setConfirm(null)}>やめる</button></div></div>}
  </section>;
}
