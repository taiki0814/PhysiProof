type Point=[number,number];
export type StreetWay={type:string;id:number;nodes:number[];geometry:{lat:number;lon:number}[];tags:Record<string,string>};
const forbidden=new Set(['private','no','customers','permit','destination','delivery','military','residents','agricultural','forestry']);
export function publicStreet(t:Record<string,string>){
  if(forbidden.has(t.access)||forbidden.has(t.foot)||'access:conditional' in t||'foot:conditional' in t)return false;
  if(['fee','indoor','area'].some(k=>t[k]==='yes')||['construction','bridge','tunnel'].some(k=>t[k]&&t[k]!=='no')||(t.layer&&t.layer!=='0'))return false;
  if(t.highway==='path')return ['yes','designated','permissive'].includes(t.foot);
  return ['residential','living_street','unclassified','pedestrian','footway'].includes(t.highway);
}
/** Face traversal uses shared OSM node IDs, not proximity. Disconnected roads
 * and grade-separated crossings are never joined by invented edges. */
export function streetBlocks(ways:StreetWay[]){
  const points=new Map<number,Point>(),neighbors=new Map<number,Set<number>>(),sources=new Map<string,number>();
  const edge=(a:number,b:number)=>a<b?a+':'+b:b+':'+a;
  for(const w of ways){
    if(w.type!=='way'||!Number.isSafeInteger(w.id)||!w.tags||!publicStreet(w.tags)||!Array.isArray(w.nodes)||w.nodes.length!==w.geometry?.length)continue;
    for(let i=0;i<w.nodes.length;i++){
      const n=w.nodes[i],p=w.geometry[i];if(!Number.isSafeInteger(n)||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))continue;
      points.set(n,[p.lat,p.lon]);if(!neighbors.has(n))neighbors.set(n,new Set());
      if(!i||n===w.nodes[i-1])continue;
      const prev=w.nodes[i-1];if(!points.has(prev))continue;
      neighbors.get(n)!.add(prev);neighbors.get(prev)!.add(n);sources.set(edge(n,prev),w.id);
    }
  }
  const order=new Map([...neighbors].map(([n,ns])=>[n,[...ns].sort((a,b)=>{
    const p=points.get(n)!,u=points.get(a)!,v=points.get(b)!;
    return Math.atan2(u[0]-p[0],u[1]-p[1])-Math.atan2(v[0]-p[0],v[1]-p[1]);
  })]));
  const seen=new Set<string>(),result:{points:Point[];wayIds:number[]}[]=[];
  for(const [start,ns]of order)for(const next of ns){
    let a=start,b=next;const ring:number[]=[],ids=new Set<number>();
    for(let k=0;k<3000;k++){
      const key=a+'>'+b;if(seen.has(key))break;seen.add(key);ring.push(a);ids.add(sources.get(edge(a,b))!);
      const around=order.get(b)!;const c=around[(around.indexOf(a)+around.length-1)%around.length];a=b;b=c;
      if(a===start&&b===next){
        if(ring.length<3||new Set(ring).size!==ring.length)break;
        const p=ring.map(n=>points.get(n)!),origin=p[0];
        const signed=p.reduce((s,v,i)=>{const u=p[(i+1)%p.length];return s+(v[1]-origin[1])*(u[0]-origin[0])-(u[1]-origin[1])*(v[0]-origin[0]);},0);
        if(signed>0)result.push({points:p,wayIds:[...ids].sort((a,b)=>a-b)});break;
      }
    }
  }
  return result;
}
