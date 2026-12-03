import {EXTERNAL_RUNNING_WINDOW_MS,RUNKEEPER_FILE_SOURCE,externalRunningRecordSchema,type ExternalRunningRecord} from '@my-app/shared';

export const RUNKEEPER_CSV_MAX_BYTES=2*1024*1024;
type Options={now:number;offsetMinutes:number;distanceUnit:'km'|'mi'};
export type RunkeeperPreview={records:ExternalRunningRecord[];skipped:number;duplicates:number;unit:'km'|'mi'};
function rows(text:string){
  if(text.length>RUNKEEPER_CSV_MAX_BYTES)throw new Error('CSVは2MB以下で選んでください。');
  const result:string[][]=[];let row:string[]=[],field='',quoted=false,closed=false;
  const cell=()=>{row.push(field);field='';closed=false;if(row.length>100)throw new Error('CSVの列数が多すぎます。');};
  const line=()=>{cell();if(row.some(v=>v.trim()))result.push(row);row=[];if(result.length>10001)throw new Error('CSVは見出しを除き1万行以下にしてください。');};
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;}
    else if(c==='"'){if(field||closed)throw new Error('CSVの引用符が不正です。');quoted=true;}
    else if(c===',')cell();
    else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;line();}
    else{if(closed&&!/\s/.test(c))throw new Error('CSVの引用符の後に不正な文字があります。');if(!closed)field+=c;}
    if(field.length>10000)throw new Error('CSVの1項目が長すぎます。');
  }
  if(quoted)throw new Error('CSVの引用符が閉じていません。');
  if(field||row.length||closed)line();
  return result;
}
function timestamp(value:string,offset:number){
  const m=/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})?$/.exec(value.trim());
  if(!m)throw new Error('日時は YYYY-MM-DD HH:mm:ss 形式のRunkeeper CSVが必要です。');
  const [y,mo,d,h,mi,s]=m.slice(1,7).map(Number),ms=Number((m[7]??'').padEnd(3,'0'));
  const raw=Date.UTC(y,mo-1,d,h,mi,s,ms),check=new Date(raw);
  if(y<2000||check.getUTCFullYear()!==y||check.getUTCMonth()!==mo-1||check.getUTCDate()!==d||h>23||mi>59||s>59)throw new Error('CSVの日時が不正です。');
  if(m[8]==='Z')offset=0;
  else if(m[8]){const zone=m[8];const hours=Number(zone.slice(1,3)),minutes=Number(zone.slice(4,6));if(hours>14||minutes>59||(hours===14&&minutes!==0))throw new Error('CSVの時差が不正です。');offset=(zone[0]==='-'?-1:1)*(hours*60+minutes);}
  return raw-offset*60000;
}
function duration(value:string){
  const bits=value.trim().split(':');if(bits.length<2||bits.length>3||bits.some(v=>!/^\d+(?:\.\d+)?$/.test(v)))throw new Error('走行時間は HH:mm:ss または mm:ss 形式が必要です。');
  const n=bits.map(Number),seconds=n.pop()!,minutes=n.pop()!,hours=n.pop()??0;
  if(seconds>=60||(bits.length===3&&minutes>=60)||!Number.isInteger(hours)||!Number.isInteger(minutes))throw new Error('CSVの走行時間が不正です。');
  const total=(hours*3600+minutes*60+seconds)*1000;if(total<=0||total>48*3600000)throw new Error('CSVの走行時間が範囲外です。');return Math.round(total);
}
export async function importRunkeeperCsv(text:string,options:Options):Promise<RunkeeperPreview>{
  if(!Number.isInteger(options.offsetMinutes)||options.offsetMinutes< -720||options.offsetMinutes>840)throw new Error('日時の時差を確認してください。');
  const table=rows(text),header=table.shift()?.map(v=>v.trim().toLowerCase())??[];
  const find=(names:string[])=>header.findIndex(h=>names.includes(h));
  const date=find(['date','start time','開始日時']),type=find(['type','activity type','種目']),time=find(['duration','時間','走行時間']);
  const km=find(['distance (km)','distance(km)','距離 (km)']),mi=find(['distance (mi)','distance(mi)','距離 (mi)']);
  const distance=km>=0?km:mi>=0?mi:find(['distance','距離']),unit=km>=0?'km':mi>=0?'mi':options.distanceUnit;
  if([date,type,time,distance].some(i=>i<0)||new Set(header).size!==header.length)throw new Error('RunkeeperのCSV見出し（Date・Type・Distance・Duration）を確認してください。');
  const records:ExternalRunningRecord[]=[],seen=new Set<string>();let skipped=0,duplicates=0;
  for(let i=0;i<table.length;i++){
    const row=table[i];
    try{
      if(row.length!==header.length)throw new Error('列数が見出しと一致しません。');
      if(!['running','run','treadmill running','ランニング','トレッドミル'].includes(row[type].trim().toLowerCase())){skipped++;continue;}
      const start=timestamp(row[date],options.offsetMinutes);
      if(start<options.now-EXTERNAL_RUNNING_WINDOW_MS||start>options.now){skipped++;continue;}
      const end=start+duration(row[time]);if(end>options.now){skipped++;continue;}
      const value=row[distance].trim();if(!/^\d+(?:\.\d+)?$/.test(value))throw new Error('距離は小数点形式の数値が必要です。');
      const meters=Math.round(Number(value)*(unit==='mi'?1609.344:1000)*1000)/1000;
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([start,end,meters])));
      const id='csv_'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      if(seen.has(id)){duplicates++;continue;}seen.add(id);
      records.push(externalRunningRecordSchema.parse({source_id:RUNKEEPER_FILE_SOURCE,record_id:id,started_at_ms:start,ended_at_ms:end,distance_m:meters}));
      if(records.length>500)throw new Error('直近30日の走行が500件を超えています。期間を絞って出力してください。');
    }catch(error){throw new Error(`CSV ${i+2}行目：${error instanceof Error&&error.name!=='ZodError'?error.message:'日時・距離・走行時間が範囲外です。'}`);}
  }
  return{records,skipped,duplicates,unit};
}
