import {EXTERNAL_RUNNING_WINDOW_MS,EXTERNAL_ROUTE_MAX_POINTS,externalRouteImportSchema,externalRouteDistance,validExternalRoute,type ExternalRouteGeometry,type ExternalRouteImport} from '@my-app/shared';
export const GPX_MAX_BYTES=2*1024*1024;
export type GpxPreview=Omit<ExternalRouteImport,'revision'|'storage_consent'> & {distance_m:number;original_points:number};
type TimedPoint={point:[number,number];time:number};
export async function prepareGpxSegments(input:TimedPoint[][],source_id:ExternalRouteImport['source_id'],now=Date.now()):Promise<GpxPreview>{
  const original_points=input.reduce((n,s)=>n+s.length,0),points=input.flat();
  if(!input.length||input.length>32||input.some(s=>s.length<2)||original_points>25000)throw new Error('GPS経路は各区間2点以上、32区間・25000点までです。');
  if(points.some((p,i)=>!Number.isFinite(p.time)||(i>0&&p.time<points[i-1].time)))throw new Error('GPSの日時が欠けているか、順序が不正です。');
  const started_at_ms=points[0].time,ended_at_ms=points[points.length-1].time;
  if(started_at_ms<now-EXTERNAL_RUNNING_WINDOW_MS||ended_at_ms>now)throw new Error('直近30日の完了した走行を選んでください。');
  if(!validExternalRoute(input.map(s=>s.map(p=>p.point))))throw new Error('GPSが2km以上途切れた経路は取り込めません。');
  // Bounded, deterministic sampling. Preserve every segment endpoint; never join segments.
  const available=EXTERNAL_ROUTE_MAX_POINTS-input.length*2,inner=original_points-input.length*2;
  const segments:ExternalRouteGeometry=input.map(s=>{
    const count=original_points<=EXTERNAL_ROUTE_MAX_POINTS?s.length:Math.min(s.length,2+Math.floor(available*(s.length-2)/Math.max(1,inner)));
    return Array.from({length:count},(_,i)=>s[Math.round(i*(s.length-1)/(count-1))].point);
  });
  if(!validExternalRoute(segments))throw new Error('経路が長すぎます。短い走行のGPXを選んでください。');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([started_at_ms,ended_at_ms,segments])));
  const route_id=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  const payload=externalRouteImportSchema.parse({revision:0,storage_consent:true,route_id,source_id,started_at_ms,ended_at_ms,segments});
  const distance_m=externalRouteDistance(segments);
  if(distance_m<10||distance_m>300000||distance_m/(ended_at_ms-started_at_ms)*1000>15)throw new Error('走行距離・時間を確認してください。');
  return {...payload,distance_m,original_points};
}
export async function importGpx(text:string,source:ExternalRouteImport['source_id'],now=Date.now()):Promise<GpxPreview>{
  if(new TextEncoder().encode(text).length>GPX_MAX_BYTES)throw new Error('GPXは2MB以下で選んでください。');
  if(/<!\s*(DOCTYPE|ENTITY)\b/i.test(text))throw new Error('外部定義を含むXMLは読み込めません。');
  const doc=new DOMParser().parseFromString(text,'application/xml'),root=doc.documentElement;
  if(doc.getElementsByTagName('parsererror').length||root.localName!=='gpx'||!['','http://www.topografix.com/GPX/1/0','http://www.topografix.com/GPX/1/1'].includes(root.namespaceURI??''))throw new Error('正しいGPXファイルを選んでください。');
  const children=(e:Element,name:string)=>Array.from(e.children).filter(c=>c.localName===name&&c.namespaceURI===root.namespaceURI);
  let count=0;
  const read=(e:Element):TimedPoint=>{
    if(++count>25000)throw new Error('GPS経路は25000点までです。');
    const lat=e.getAttribute('lat'),lon=e.getAttribute('lon'),times=children(e,'time');
    const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
    if(!lat||!lon||!decimal.test(lat)||!decimal.test(lon)||times.length!==1)throw new Error('緯度・経度・時差付き日時が必要です。');
    const time=times[0].textContent?.trim()??'';
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(time))throw new Error('時差付きのGPS日時が必要です。');
    const ms=Date.parse(time),year=Number(time.slice(0,4)),month=Number(time.slice(5,7)),day=Number(time.slice(8,10));
    if(!Number.isFinite(ms)||month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate()||Number(time.slice(11,13))>23||Number(time.slice(14,16))>59||Number(time.slice(17,19))>59)throw new Error('GPS日時が不正です。');
    return {point:[Number(lat),Number(lon)],time:ms};
  };
  const segments:TimedPoint[][]=[];
  for(const track of children(root,'trk'))for(const s of children(track,'trkseg'))segments.push(children(s,'trkpt').map(read));
  for(const route of children(root,'rte'))segments.push(children(route,'rtept').map(read));
  return prepareGpxSegments(segments,source,now);
}
