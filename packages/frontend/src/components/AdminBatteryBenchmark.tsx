import {useEffect,useState} from 'react';
import type {BatteryExperiment,BatteryReading} from '@my-app/shared';
import {batteryResult,readBatteryExperiments} from '../lib/batteryBenchmark';
import './AdminBatteryBenchmark.css';

type Battery=EventTarget&{level:number;charging:boolean};
type BatteryNavigator=Navigator&{getBattery?:()=>Promise<Battery>};
export default function AdminBatteryBenchmark({storageKey}:{storageKey?:string}={}){
  const owner=localStorage.getItem('physiproof_test_uid')??'admin';
  const key=storageKey??`foope_battery_tests_v1_${owner}`;
  const [tests,setTests]=useState<BatteryExperiment[]>(()=>{try{return readBatteryExperiments(localStorage.getItem(key));}catch{return[];}});
  const [battery,setBattery]=useState<Battery|null>(null),[batteryStatus,setBatteryStatus]=useState('確認中');
  const savedActive=tests.find(test=>!test.end);
  const [app,setApp]=useState(savedActive?.app??'foope'),[device,setDevice]=useState(savedActive?.device??''),[conditions,setConditions]=useState(savedActive?.conditions??'画面OFF・モバイル通信・ランニング30分');
  const [percent,setPercent]=useState(''),[charging,setCharging]=useState(savedActive?.chargingObserved??false),[error,setError]=useState(''),[now,setNow]=useState(Date.now());
  const active=tests.find(test=>!test.end);
  const save=(next:BatteryExperiment[])=>{try{localStorage.setItem(key,JSON.stringify(next));setTests(next);setError('');return true;}catch{setError('端末への保存に失敗しました。空き容量とブラウザーの保存設定を確認してください。');return false;}};
  useEffect(()=>{
    let disposed=false,current:Battery|null=null;
    const update=()=>{if(disposed||!current)return;setBatteryStatus(`自動取得：${Math.round(current.level*100)}%${current.charging?'（充電中）':''}`);if(current.charging){setTests(previous=>{const next=previous.map(test=>test.end?test:{...test,chargingObserved:true});try{localStorage.setItem(key,JSON.stringify(next));}catch{setError('充電状態を保存できませんでした。このテストは比較に使わないでください。');}return next;});}};
    const timer=window.setTimeout(()=>{if(!disposed)setBatteryStatus('自動取得に応答がありません。手入力を使えます。');},3000);
    const getter=(navigator as BatteryNavigator).getBattery;
    if(getter)getter.call(navigator).then(value=>{if(disposed)return;clearTimeout(timer);current=value;setBattery(value);update();value.addEventListener('levelchange',update);value.addEventListener('chargingchange',update);}).catch(()=>{if(!disposed)setBatteryStatus('自動取得できません。手入力を使ってください。');});
    else{clearTimeout(timer);setBatteryStatus('この環境は自動取得に未対応です。手入力を使ってください。');}
    return()=>{disposed=true;clearTimeout(timer);current?.removeEventListener('levelchange',update);current?.removeEventListener('chargingchange',update);};
  },[key]);
  useEffect(()=>{if(!active)return;const tick=()=>{if(document.visibilityState!=='hidden')setNow(Date.now());};const timer=setInterval(tick,10000);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};},[active?.id]);
  const reading=():BatteryReading|null=>{
    if(percent.trim()!==''){const value=Number(percent);if(!Number.isFinite(value)||value<0||value>100){setError('残量は0〜100%で入力してください。');return null;}return{at:Date.now(),percent:value,charging:charging||battery?.charging===true,source:'manual'};}
    if(battery)return{at:Date.now(),percent:Math.round(battery.level*100),charging:battery.charging||charging,source:'battery_api'};
    setError('端末の設定に表示された電池残量を入力してください。');return null;
  };
  const start=()=>{if(active)return;const sample=reading();if(!sample)return;if(!app.trim()){setError('対象アプリ名を入力してください。');return;}if(sample.charging){setError('充電を外してから開始してください。');return;}if(save([{id:crypto.randomUUID(),app:app.trim(),device,conditions,start:sample,end:null,chargingObserved:false},...tests].slice(0,20))){setPercent('');setNow(Date.now());}};
  const finish=()=>{if(!active)return;const sample=reading();if(!sample)return;if(save(tests.map(test=>test.id===active.id?{...test,end:sample,chargingObserved:test.chargingObserved||sample.charging}:test)))setPercent('');};
  const download=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({format:'foope-battery-test-v1',scope:'Whole device battery change; not app-attributed power',tests},null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='foope-battery-tests.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  return <section className="pp-battery-test" aria-label="電池消費テスト">
    <p>端末全体の残量変化を比較します。アプリ単体の消費電力・CPU・メモリを測るものではありません。結果はこの端末だけに保存します（最大20件）。</p>
    <details><summary>比較の手順と注意点</summary><ol><li>同じ端末・同じコース・同じ通信・同じ画面設定で、各アプリを1つずつ30〜60分使います。ほかの計測アプリは停止します。</li><li>充電ケーブルを外して開始します。テスト開始後はホームやマップへ移動して通常どおり走行できます。</li><li>計測を終了してこの画面に戻り「終了して記録」を押します。画面OFF中の連続サンプリングは行いません。開始と終了の差を使います。</li><li>Stravaなどの比較時はfoopeの走行を停止します。foope自体も完全に停止して比較したい場合は、前後の残量を端末設定で控え、手入力してください。</li><li>1%単位の残量は粗い測定です。短時間や0%消費から省電力だと断定せず、各条件を3回ほど繰り返します。途中で充電した場合はチェックを入れます。</li></ol></details>
    <p role="status">{batteryStatus}</p>
    <div className="pp-battery-fields"><label>対象アプリ<input value={app} disabled={!!active} maxLength={80} onChange={e=>setApp(e.target.value)}/></label><label>端末・OS<input value={device} disabled={!!active} maxLength={120} placeholder="例：Pixel 8 / Android 15" onChange={e=>setDevice(e.target.value)}/></label><label className="pp-battery-wide">テスト条件<textarea value={conditions} disabled={!!active} maxLength={500} onChange={e=>setConditions(e.target.value)}/></label><label>現在の残量（手入力優先・%）<input inputMode="decimal" type="number" min="0" max="100" value={percent} placeholder="空欄なら自動取得" onChange={e=>setPercent(e.target.value)}/></label><label className="pp-battery-check"><input type="checkbox" checked={charging} onChange={e=>setCharging(e.target.checked)}/>現在または途中で充電した</label></div>
    {error&&<p role="alert">{error}</p>}
    {active?<><p>記録中：{active.app} / {Math.max(0,Math.floor((now-active.start.at)/60000))}分（開始 {active.start.percent}%）</p><button type="button" onClick={finish}>終了して記録</button><button type="button" onClick={()=>save(tests.filter(test=>test.id!==active.id))}>今回のテストを破棄</button></>:<button type="button" onClick={start}>テストを開始</button>}
    <button type="button" disabled={!tests.length} onClick={download}>JSONで書き出す</button>
    <div className="pp-battery-results">{tests.filter(test=>test.end).map(test=>{const result=batteryResult(test);return <article key={test.id}><strong>{test.app} / {test.device||'端末未入力'}</strong><p>{new Date(test.start.at).toLocaleString()} / {test.conditions}</p><p>{test.start.percent}% → {test.end!.percent}%（{test.start.source==='manual'?'手入力':'自動'} / {test.end!.source==='manual'?'手入力':'自動'}）</p><p>{result?.valid?`${Math.max(1,Math.round(result.hours*60))}分で${result.used}ポイント減少 / ${result.hours<1/12?'5分未満のため消費率の表示を省略':`${result.perHour.toFixed(1)}ポイント/時`}${result.short?'（30分未満・参考値）':''}`:result?.reason}</p><button type="button" onClick={()=>save(tests.filter(item=>item.id!==test.id))}>この記録を削除</button></article>;})}</div>
  </section>;
}
