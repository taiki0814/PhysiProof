import type {D1Database} from '@cloudflare/workers-types';
import {z} from 'zod';
import {routeProposalSchema,type RouteProposalRequest,type RouteProposal,externalRouteMeters,externalRouteDistance} from '@my-app/shared';
const PROVIDER='https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
export class RouteProposalError extends Error{constructor(message:string,readonly status:400|429|503=503,readonly retrySeconds=30){super(message);}}
type Dependencies={fetcher:typeof fetch;now:()=>number;sleep:(ms:number)=>Promise<void>;random:()=>number};
const defaults:Dependencies={fetcher:(...args)=>fetch(...args),now:()=>Date.now(),sleep:ms=>new Promise(resolve=>setTimeout(resolve,ms)),random:()=>Math.random()};
export async function claimRouteBudget(db:D1Database,user:string|null,now=Date.now()){
  const key=user?'user:'+user:'provider',interval=user?30000:1100,maximum=user?20:500,day=Math.floor(now/86400000);
  const result=await db.prepare(`INSERT INTO route_proposal_limits(key,user_id,next_at_ms,day_key,used) VALUES(?,?,?,?,1)
    ON CONFLICT(key) DO UPDATE SET next_at_ms=excluded.next_at_ms,day_key=excluded.day_key,
    used=CASE WHEN route_proposal_limits.day_key=excluded.day_key THEN route_proposal_limits.used+1 ELSE 1 END
    WHERE route_proposal_limits.next_at_ms<=? AND (route_proposal_limits.day_key<>? OR route_proposal_limits.used<?)`)
    .bind(key,user,now+interval,day,now,day,maximum).run();
  if(!result.meta.changes){
    const row=await db.prepare('SELECT next_at_ms,day_key,used FROM route_proposal_limits WHERE key=?').bind(key).first<{next_at_ms:number;day_key:number;used:number}>();
    const seconds=row&&row.day_key===day&&row.used>=maximum?Math.ceil(((day+1)*86400000-now)/1000):Math.max(2,Math.ceil(((row?.next_at_ms??now+30000)-now)/1000));
    throw new RouteProposalError(user?'生成回数の上限です。時間を置いて再試行してください。':'経路サービスが混雑しています。時間を置いて再試行してください。',429,seconds);
  }
}
function destination(start:[number,number],metres:number,bearing:number):[number,number]{
  const r=Math.PI/180,d=metres/6371000,a=start[0]*r,b=start[1]*r;
  const lat=Math.asin(Math.sin(a)*Math.cos(d)+Math.cos(a)*Math.sin(d)*Math.cos(bearing));
  const lon=b+Math.atan2(Math.sin(bearing)*Math.sin(d)*Math.cos(a),Math.cos(d)-Math.sin(a)*Math.sin(lat));
  return [lat/r,((lon/r+540)%360)-180];
}
const coordinate=z.tuple([z.number().finite().min(-180).max(180),z.number().finite().min(-80).max(80)]);
const responseSchema=z.object({code:z.literal('Ok'),waypoints:z.array(z.object({distance:z.number().finite().min(0),location:coordinate})).length(4),routes:z.array(z.object({distance:z.number().finite().positive(),geometry:z.object({type:z.literal('LineString'),coordinates:z.array(coordinate).min(2).max(10000)}),legs:z.array(z.object({steps:z.array(z.object({mode:z.string()})).min(1).max(5000)})).length(3)})).min(1).max(3)});
async function boundedJson(response:Response){
  if(!response.body)throw new Error('Missing route body');const reader=response.body.getReader();let size=0;const chunks:Uint8Array[]=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024){await reader.cancel();throw new Error('Route response too large');}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}return JSON.parse(new TextDecoder().decode(bytes));
}
export async function generateRouteProposal(db:D1Database,input:RouteProposalRequest,signal?:AbortSignal,deps:Partial<Dependencies>={}):Promise<RouteProposal>{
  const d={...defaults,...deps};let radius=input.target_m/4.5,angle=d.random()*Math.PI*2,best:RouteProposal|null=null;
  const cancelled=()=>{if(signal?.aborted)throw new RouteProposalError('ルート生成を取り消しました。',400);};
  for(let attempt=0;attempt<3;attempt++){
    cancelled();if(attempt)await d.sleep(1100);cancelled();
    try{await claimRouteBudget(db,null,d.now());}catch(e){if(best)break;throw e;}
    const a=destination(input.start,radius,angle),b=destination(input.start,radius,angle+Math.PI/2),points=[input.start,a,b,input.start];
    const url=PROVIDER+points.map(p=>`${p[1].toFixed(6)},${p[0].toFixed(6)}`).join(';')+'?overview=full&geometries=geojson&steps=true&alternatives=false&radiuses=80;250;250;80&generate_hints=false';
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
    try{
      const response=await d.fetcher(url,{signal:controller.signal,redirect:'manual',headers:{'User-Agent':'foope/1.0 (+https://github.com/taiki0814/PhysiProof)','Accept':'application/json'}});
      if(response.status===429||response.status===406){
        const raw=response.headers.get('Retry-After'),seconds=raw&&/^\d+$/.test(raw)?Math.min(86400,Math.max(30,Number(raw))):60;
        await db.prepare("UPDATE route_proposal_limits SET next_at_ms=MAX(next_at_ms,?) WHERE key='provider'").bind(d.now()+seconds*1000).run();
        await response.body?.cancel();if(best)break;throw new RouteProposalError('経路サービスが混雑しています。時間を置いて再試行してください。',429,seconds);
      }
      if(!response.ok){await response.body?.cancel();if(response.status>=500||(response.status>=300&&response.status<400))break;angle+=Math.PI*.7;continue;}
      const parsed=responseSchema.safeParse(await boundedJson(response));cancelled();
      if(!parsed.success){angle+=Math.PI*.7;continue;}
      const route=parsed.data.routes[0],coords=route.geometry.coordinates.map(p=>[p[1],p[0]] as [number,number]);
      const geometryDistance=externalRouteDistance([coords]);
      if(Math.abs(geometryDistance-route.distance)>Math.max(50,route.distance*.05)){angle+=Math.PI*.7;continue;}
      // No car/train/ferry fallback or invented straight line back to GPS.
      if(route.legs.some(l=>l.steps.some(s=>s.mode!=='walking'))||parsed.data.waypoints[0].distance>80||parsed.data.waypoints[3].distance>80||externalRouteMeters(coords[0],input.start)>100||externalRouteMeters(coords[coords.length-1],input.start)>100||externalRouteMeters(coords[0],coords[coords.length-1])>30){angle+=Math.PI*.7;continue;}
      const ratio=route.distance/input.target_m;
      if(ratio>=.65&&ratio<=1.35){const candidate=routeProposalSchema.safeParse({method:'pedestrian_distance_search',provider:'fossgis',target_m:input.target_m,distance_m:route.distance,coordinates:coords,start_offset_m:externalRouteMeters(coords[0],input.start),within_target:Math.abs(1-ratio)<=.15});
        if(candidate.success&&(!best||Math.abs(route.distance-input.target_m)<Math.abs(best.distance_m-input.target_m)))best=candidate.data;
        if(best?.within_target)break;
      }
      radius=Math.max(input.target_m/12,Math.min(input.target_m/2,radius/Math.max(.25,ratio)));if(attempt===1)angle+=Math.PI*.7;
    }catch(e){cancelled();if(e instanceof RouteProposalError)throw e;break;}
    finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
  }
  cancelled();if(!best)throw new RouteProposalError('目標距離に近い歩行者ルートが見つかりませんでした。距離を変えるか、時間を置いて試してください。');return best;
}
