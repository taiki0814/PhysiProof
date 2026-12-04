import {useEffect,useRef,useState} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {routeContributionConsentSchema,routeContributionSubmitSchema,routeContributionViewSchema,maskExternalRoute,ROUTE_CONTRIBUTION_CONSENT_VERSION,type RouteContributionView,type ExternalRouteImport} from '@my-app/shared';
import client from '../lib/hc';
import {importGpx,GPX_MAX_BYTES,type GpxPreview} from '../lib/gpxImport';
import ExternalRoutePreview from '../components/ExternalRoutePreview';
import GpxGuide from '../components/GpxGuide';
import '../components/ExternalRunningPanel.css';
import './RouteContributionPage.css';

export const contributionLabels={pending:'確認待ち',published:'公開中',hidden:'非公開'} as const;
type Key={id:string;deletion_key:string};
function fromFragment():Key|null{
  const m=/^#([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(window.location.hash);
  return m&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(m[1])?{id:m[1],deletion_key:m[2]}:null;
}
async function hash(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
async function failure(r:Response){const b=await r.json().catch(()=>null) as {error?:unknown}|null;return new Error(typeof b?.error==='string'?b.error:'処理できませんでした。入力と通信状態を確認してください。');}

export default function RouteContributionPage(){
  const [key,setKey]=useState<Key|null>(fromFragment),[record,setRecord]=useState<RouteContributionView|null>(null),[file,setFile]=useState<File|null>(null),[source,setSource]=useState<ExternalRouteImport['source_id']>('file.runkeeper'),[preview,setPreview]=useState<GpxPreview|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[sent,setSent]=useState(!!key),[confirm,setConfirm]=useState(false),[deleted,setDeleted]=useState(false);
  const working=useRef(false),epoch=useRef(0),pending=useRef<Key|null>(null);
  const form=useForm<{ownership_confirm:boolean;public_consent:boolean}>({resolver:zodResolver(routeContributionConsentSchema),defaultValues:{ownership_confirm:false,public_consent:false}});
  const link=key?`${window.location.origin}/contribute-route#${key.id}.${key.deletion_key}`:'';
  async function load(k:Key){const r=await client.api['route-contributions'].status.$post({json:k});if(!r.ok)throw await failure(r);return routeContributionViewSchema.parse(await r.json());}
  useEffect(()=>{const original=document.title;document.title='走行ルートを提供 | foope';return()=>{document.title=original;epoch.current++;};},[]);
  useEffect(()=>{const k=fromFragment(),v=++epoch.current;setKey(k);setRecord(null);setError('');setNotice('');setSent(!!k);setDeleted(false);setConfirm(false);if(k)void load(k).then(r=>{if(v===epoch.current)setRecord(r);}).catch(e=>{if(v===epoch.current)setError(e.message);});},[]);
  async function action(work:()=>Promise<void>){if(working.current)return;const v=epoch.current;working.current=true;setBusy(true);setError('');setNotice('');try{await work();}catch(e){if(v===epoch.current)setError(e instanceof Error?e.message:'処理できませんでした。');}finally{working.current=false;if(v===epoch.current)setBusy(false);}}
  function reset(){setPreview(null);pending.current=null;form.reset();setError('');}
  const inspect=()=>void action(async()=>{if(!file)return;if(file.size>GPX_MAX_BYTES)throw new Error('走行ルートファイルは2MB以下を選んでください。');const p=await importGpx(await file.text(),source);if(!maskExternalRoute(p.segments).length)throw new Error('始点・終点から500mを隠すと経路が残りません。公開用に提供できる別の走行を選んでください。');setPreview(p);pending.current=null;form.reset();});
  const submit=form.handleSubmit(()=>action(async()=>{
    if(!preview)return;
    const k=pending.current??{id:crypto.randomUUID(),deletion_key:Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')};pending.current=k;
    // Keep the capability out of URLs sent to the server, persistent storage and logs.
    setKey(k);history.replaceState(null,'',`#${k.id}.${k.deletion_key}`);
    const json=routeContributionSubmitSchema.parse({id:k.id,deletion_hash:await hash(k.deletion_key),source_id:preview.source_id,started_at_ms:preview.started_at_ms,ended_at_ms:preview.ended_at_ms,segments:preview.segments,ownership_confirm:true,storage_consent:true,public_consent:true,consent_version:ROUTE_CONTRIBUTION_CONSENT_VERSION});
    const r=await client.api['route-contributions'].$post({json});if(!r.ok)throw await failure(r);
    setSent(true);setPreview(null);setFile(null);setRecord(await load(k));setNotice('提供を受け付けました。管理者の確認後に公開します。削除用リンクを保存してください。');
  }));
  const withdraw=()=>void action(async()=>{if(!key)return;const r=await client.api['route-contributions'].withdraw.$post({json:key});if(!r.ok)throw await failure(r);setDeleted(true);setConfirm(false);setRecord(null);setNotice('経路を削除しました。共有マップにも表示されなくなります。');window.dispatchEvent(new Event('foope-external-routes-changed'));});
  const download=()=>{const url=URL.createObjectURL(new Blob(['foope 走行ルートの削除用リンク\n他の人には渡さず保管してください。\n'+link],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='foope-route-delete-link.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  return <main className="pp-contribution-page"><section className="pp-external-running pp-contribution-card">
    <a href="/login">foope · ログイン画面へ</a><h1>走行ルートを提供</h1><p>foopeのアカウントがなくても、自分のランニング記録を提供できます。共有ルートマップを、一緒ににぎやかにしませんか。</p>
    <GpxGuide/>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {!sent&&!deleted&&<><h2>1. ファイルを選ぶ</h2><div className="pp-external-import-fields"><label>記録したアプリ（本人申告）<select disabled={busy} value={source} onChange={e=>{reset();setSource(e.target.value as ExternalRouteImport['source_id']);}}><option value="file.runkeeper">Runkeeper</option><option value="file.gpx">その他のアプリ</option></select></label><label>走行ルートファイル（GPX）<input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" disabled={busy} onChange={e=>{reset();setFile(e.target.files?.[0]??null);}}/></label></div><button disabled={busy||!file} onClick={inspect}>公開する範囲を確認</button>
    {preview&&<form onSubmit={submit}><h2>2. 公開する範囲を確認</h2><p>約{(preview.distance_m/1000).toFixed(2)}kmの走行から、始点・終点の周囲500mを隠した経路です。背景地図へ位置情報を送信せずに表示しています。</p><ExternalRoutePreview segments={maskExternalRoute(preview.segments)} source={source}/><p>元のファイルは送信しません。間引いた位置・走行日時を送信し、サーバーで保護処理した経路のみ保存します。名前・メールアドレスは収集しません。</p><h2>3. 保存・公開への同意</h2><p>管理者の確認後、foopeにログインした利用者全員が、この範囲を地図で見られます。住所や行動の推測を完全には防げません。他人の記録や、公開したくない道筋は送信しないでください。</p>
      <label className="pp-external-consent"><input type="checkbox" disabled={busy} {...form.register('ownership_confirm')}/><span>自分が走った記録であり、提供する権利があることを確認しました。</span></label>
      <label className="pp-external-consent"><input type="checkbox" disabled={busy} {...form.register('public_consent')}/><span>保護後の経路の保存、管理者の確認、上記の範囲への公開に同意します。</span></label>
      {Object.keys(form.formState.errors).length>0&&<p role="alert">2つの確認にチェックしてください。</p>}
      <button type="submit" disabled={busy}>{busy?'送信中…':'確認して提供する'}</button>
    </form>}</>}
    {key&&!deleted&&<section className="pp-external-import-preview" aria-label="提供の管理"><h2>削除用リンクを保存してください</h2><p>このリンクを持つ人は経路を削除できます。他の人には渡さないでください。ログイン不要のため、紛失すると再発行できません。</p><label className="pp-contribution-link">自分専用の削除用リンク<input readOnly value={link} onFocus={e=>e.target.select()}/></label><div className="pp-external-actions"><button type="button" onClick={()=>void action(async()=>{await navigator.clipboard.writeText(link);setNotice('削除用リンクをコピーしました。');})}>リンクをコピー</button><button type="button" onClick={download}>テキストで保存</button><button type="button" disabled={busy} onClick={()=>void action(async()=>{setRecord(await load(key));setSent(true);})}>状態を確認</button></div>
      {record&&<><p>状態：<strong>{contributionLabels[record.status]}</strong> · 有効期限：{new Date(record.expires_at_ms).toLocaleDateString()}</p><ExternalRoutePreview segments={record.segments} source={record.source_id}/></>}
      {sent&&!confirm&&<button type="button" disabled={busy} onClick={()=>setConfirm(true)}>提供した経路を削除</button>}{confirm&&<div role="group" aria-label="削除の確認"><p>経路を削除します。公開中の場合も表示を停止します。元アプリの記録は消えません。</p><div className="pp-external-actions"><button type="button" disabled={busy} onClick={withdraw}>経路を削除する</button><button type="button" disabled={busy} onClick={()=>setConfirm(false)}>やめる</button></div></div>}
    </section>}
    {(deleted||sent)&&<a href="/contribute-route">別のルートを提供する</a>}
    <details><summary>保存期間・削除・利用目的</summary><p>確認待ちは最長7日、公開・非公開の経路は走行から最長30日です。期限後は削除します。削除用リンクからいつでも経路を削除できますが、閲覧者が保存した情報は回収できません。再送信防止の識別番号は削除後30日で消去します。</p><p>不正な大量送信を抑えるため、通信元を時間ごとにハッシュ化して回数を管理し、短期間で削除します。元のIPアドレスはこの機能のDBへ保存しません。本人確認の機能ではないため、管理者が経路を確認してから公開します。</p><p>外部ルートは参考表示専用です。対戦得点・チーム貢献・領域獲得・距離合計・周回数・称号には加算しません。距離の自動同期も行いません。</p></details>
  </section></main>;
}
