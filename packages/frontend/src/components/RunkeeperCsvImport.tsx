import {useEffect,useRef,useState} from 'react';
import type {ExternalRunningRecord} from '@my-app/shared';
import {importRunkeeperCsv,RUNKEEPER_CSV_MAX_BYTES,type RunkeeperPreview} from '../lib/runkeeperCsv';
export default function RunkeeperCsvImport({disabled,onImport}:{disabled:boolean;onImport:(records:ExternalRunningRecord[])=>Promise<boolean>}){
  const [file,setFile]=useState<File|null>(null),[unit,setUnit]=useState<'km'|'mi'>('km');
  const [offset,setOffset]=useState(-new Date().getTimezoneOffset()),[preview,setPreview]=useState<RunkeeperPreview|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const generation=useRef(0),working=useRef(false);
  useEffect(()=>()=>{generation.current++;},[]);
  const reset=()=>{generation.current++;working.current=false;setBusy(false);setPreview(null);setError('');};
  async function inspect(){
    if(!file||disabled||working.current)return;
    const ticket=++generation.current;working.current=true;setBusy(true);setError('');setPreview(null);
    try{
      if(file.size>RUNKEEPER_CSV_MAX_BYTES)throw new Error('CSVは2MB以下で選んでください。');
      const text=await file.text();if(ticket!==generation.current)return;
      const value=await importRunkeeperCsv(text,{now:Date.now(),offsetMinutes:offset,distanceUnit:unit});
      if(ticket===generation.current)setPreview(value);
    }catch(e){if(ticket===generation.current)setError(e instanceof Error?e.message:'CSVを読み取れませんでした。');}
    finally{if(ticket===generation.current){working.current=false;setBusy(false);}}
  }
  return <details className="pp-runkeeper-import"><summary>RunkeeperのCSVを取り込む</summary>
    <p className="pp-external-note">Runkeeperの「Export Data」で出力したCSVを選びます。ファイル全体やGPS経路は送信せず、完了したランニングの日時・距離だけを保存します。自動同期ではありません。</p>
    <a href="https://help.runkeeper.com/en/hc/how-to-export-your-runkeeper-data" target="_blank" rel="noopener noreferrer">Runkeeper公式の出力手順</a>
    <div className="pp-external-import-fields">
      <label>Runkeeper CSV（2MB以下）<input type="file" accept=".csv,text/csv" disabled={disabled||busy} onChange={e=>{reset();setFile(e.target.files?.[0]??null);}}/></label>
      <label>距離の単位<select value={unit} disabled={disabled||busy} onChange={e=>{reset();setUnit(e.target.value as 'km'|'mi');}}><option value="km">km</option><option value="mi">マイル</option></select></label>
      <label>CSVの日時の時差<select value={offset} disabled={disabled||busy} onChange={e=>{reset();setOffset(Number(e.target.value));}}>{Array.from({length:105},(_,i)=>i*15-720).map(minutes=><option key={minutes} value={minutes}>UTC{minutes<0?'-':'+'}{String(Math.floor(Math.abs(minutes)/60)).padStart(2,'0')}:{String(Math.abs(minutes)%60).padStart(2,'0')}{minutes===540?'（日本）':''}</option>)}</select></label>
    </div>
    <p className="pp-external-note">見出しにkm・mi、日時に時差がある場合はその指定を優先します。日時は「2026-12-01 08:00:00」の形式に対応しています。記録した場所の時差を選んでください。</p>
    <button type="button" disabled={disabled||busy||!file} onClick={()=>void inspect()}>{busy?'内容を確認中…':'内容を確認'}</button>
    {error&&<p role="alert">{error}</p>}
    {preview&&<div className="pp-external-import-preview" role="group" aria-label="CSVの保存前確認"><strong>直近30日：{preview.records.length}件 / {(preview.records.reduce((n,r)=>n+r.distance_m,0)/1000).toFixed(2)} km</strong>
      <p className="pp-external-note">期間外・ランニング以外・未完了：{preview.skipped}件 / ファイル内の重複：{preview.duplicates}件を除外。読取単位：{preview.unit}</p>
      {preview.records.slice(0,5).map(r=><p key={r.record_id}>{new Date(r.started_at_ms).toLocaleString()} · {(r.distance_m/1000).toFixed(2)} km</p>)}
      <p className="pp-external-note">保存するとRunkeeperのCSV取込分だけを今回の内容に置き換えます。Health Connectの記録は残ります。内容を確認してから保存してください。</p>
      <button type="button" disabled={disabled||busy||preview.records.length===0} onClick={()=>{const ticket=generation.current;void onImport(preview.records).then(ok=>{if(ok&&ticket===generation.current)setPreview(null);});}}>{preview.records.length}件を保存</button>
    </div>}
  </details>;
}
