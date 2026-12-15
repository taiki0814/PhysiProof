import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {streetBlocks,type StreetWay} from './lib/street-blocks';
import {validateStarterOutline} from '../packages/backend/src/services/starterTerritories';
import {findPrefecture} from '../packages/backend/src/services/prefectureSpots';
import {starterRoadLoops} from '../packages/backend/src/data/starterRoadLoops';
import {parseRegion,mergeRegions} from '../packages/backend/src/services/battleMapEngine';
import type {StarterPoint} from '@my-app/shared';

// RDP compares every original point to its final retained segment (2m),
// avoiding cumulative error from repeatedly deleting individual corners.
function compact(points:StarterPoint[]){
  const p=points.map(v=>v.map(n=>Number(n.toFixed(6))) as StarterPoint);
  if(p.length<=64)return p;
  const simplify=(path:StarterPoint[])=>{
    const kept=new Set([0,path.length-1]),stack=[[0,path.length-1]],scale=111195*Math.cos(path[0][0]*Math.PI/180);
    while(stack.length){
      const [a,b]=stack.pop()!,u=path[a],v=path[b],dx=(v[1]-u[1])*scale,dy=(v[0]-u[0])*111195,l=dx*dx+dy*dy;
      let best=-1,distance=2;
      for(let i=a+1;i<b;i++){
        const x=(path[i][1]-u[1])*scale,y=(path[i][0]-u[0])*111195,t=l?Math.max(0,Math.min(1,(x*dx+y*dy)/l)):0,d=Math.hypot(x-t*dx,y-t*dy);
        if(d>distance){distance=d;best=i;}
      }
      if(best>=0){kept.add(best);stack.push([a,best],[best,b]);}
    }
    return [...kept].sort((a,b)=>a-b).map(i=>path[i]);
  };
  const split=p.reduce((best,v,i)=>Math.hypot(v[0]-p[0][0],v[1]-p[0][1])>Math.hypot(p[best][0]-p[0][0],p[best][1]-p[0][1])?i:best,0);
  const result=[...simplify(p.slice(0,split+1)).slice(0,-1),...simplify([...p.slice(split),p[0]]).slice(0,-1)];
  return result.length<=64?result:null;
}
const quote=(s:unknown)=>"'"+String(s).replaceAll("'","''")+"'";
async function main(){
  const names=(await readdir('tmp')).filter(n=>/^foo-chest-region-.*json$/.test(n)).map(n=>'tmp/'+n);
  const extra=(await readdir('tmp/starter-streets')).filter(n=>/^JP-\d\d.json$/.test(n)).map(n=>'tmp/starter-streets/'+n);
  const all=new Map<number,StreetWay>();
  for(const path of [...names,...extra]){const d=JSON.parse(await readFile(path,'utf8'));if(d.remark)throw Error('Incomplete '+path);for(const w of d.elements)all.set(w.id,w);}
  const faces=streetBlocks([...all.values()]);
  const pools=new Map<string,{points:StarterPoint[];wayIds:number[];shape:ReturnType<typeof parseRegion>;area:number}[]>();
  for(const f of faces){
    const p=compact(f.points);if(!p)continue;
    try{const v=validateStarterOutline(p),code=findPrefecture(...p[0])!.code;
      const pool=pools.get(code)??[];pool.push({points:p,wayIds:f.wayIds,shape:v.shape,area:v.squareMetres});pools.set(code,pool);
    }catch{}
  }
  const rows:unknown[][]=[],report:Record<string,number>={};
  for(const [code,original]of Object.entries(starterRoadLoops)){
    if(original.filter(p=>p[1]>=10000&&p[1]<=100000).length>=40)continue;
    const pool=pools.get(code)??[],edges=new Map<string,number[]>();
    const edge=(a:StarterPoint,b:StarterPoint)=>[a.join(','),b.join(',')].sort().join('|');
    pool.forEach((f,i)=>f.points.forEach((p,j)=>{const key=edge(p,f.points[(j+1)%f.points.length]),ids=edges.get(key)??[];ids.push(i);edges.set(key,ids);}));
    const adjacent=pool.map(()=>new Set<number>());for(const ids of edges.values())for(const a of ids)for(const b of ids)if(a!==b)adjacent[a].add(b);
    const used=new Set<number>(),outlines=new Set<string>();let added=0;
    for(let seed=0;seed<pool.length&&added<80;seed++){
      if(used.has(seed))continue;const group=[seed],queued=new Set(group),queue=[...adjacent[seed]];let total=pool[seed].area;
      while(total<12000&&group.length<20&&queue.length){
        const n=queue.shift()!;if(used.has(n)||queued.has(n))continue;
        queued.add(n);group.push(n);total+=pool[n].area;queue.push(...adjacent[n]);
      }
      if(total<10000||total>100000)continue;
      try{
        const shape=mergeRegions(group.map(i=>pool[i].shape));if(!shape||shape.geometry.type!=='Polygon'||shape.geometry.coordinates.length!==1)continue;
        const outline=compact(shape.geometry.coordinates[0].slice(0,-1).map(([lng,lat])=>[lat,lng]));if(!outline)continue;
        const {squareMetres}=validateStarterOutline(outline);if(squareMetres<10000||squareMetres>100000)continue;
        const key=JSON.stringify(outline);if(outlines.has(key))continue;outlines.add(key);
        const source='street-'+createHash('sha256').update(code+key).digest('hex').slice(0,24);
        const wayIds=[...new Set(group.flatMap(i=>pool[i].wayIds))].sort((a,b)=>a-b);
        const lat=outline.reduce((s,p)=>s+p[0],0)/outline.length,lon=outline.reduce((s,p)=>s+p[1],0)/outline.length;
        rows.push([source,code,JSON.stringify(wayIds),squareMetres,lat,lon,key]);group.forEach(i=>used.add(i));added++;
      }catch{}
    }
    report[code]=added;
  }
  console.log(JSON.stringify({supplements:report,total:rows.length,extracts:extra.length}));
  const header='-- Derived public-road blocks: © OpenStreetMap contributors, ODbL1.0. See STARTER_ROAD_DATA.md.\n';
  const base=Number(process.argv[2]??60);
  if(!Number.isInteger(base)||base<60||base>9999)throw Error('Expected unused starting migration number >=60');
  let sql=header;
  for(let i=0;i<rows.length;i+=25)sql+='INSERT OR IGNORE INTO starter_road_supplements(source_key,prefecture_code,source_way_ids_json,area_sqm,latitude,longitude,outline_json) VALUES\n'+rows.slice(i,i+25).map(r=>'('+r.map(quote).join(',')+')').join(',\n')+';\n';
  await writeFile(`packages/backend/migrations/${String(base).padStart(4,'0')}_starter_street_blocks.sql`,sql);
  await writeFile('.android-local/starter-supplement-report.json',JSON.stringify(report));
  const sources=[];
  for(const path of extra){
    const code=path.split('/').at(-1)!.slice(0,5),data=JSON.parse(await readFile(path,'utf8'));
    let meta;
    try{meta=JSON.parse(await readFile(path.replace('.json','.meta.json'),'utf8'));}
    catch{
      const loops=starterRoadLoops[code],centre=loops.reduce((best,p)=>{
        const count=(v:typeof p)=>loops.filter(q=>Math.abs(q[2]-v[2])<.08&&Math.abs(q[3]-v[3])<.08).length;
        return count(p)>count(best)?p:best;
      }),lat=centre[2],lon=centre[3];
      meta={prefecture:code,endpoint:'https://overpass-api.de/api/interpreter',bbox:[lat-.035,lon-.035,lat+.035,lon+.035],retrieved_date:'2026-12-15',osm_base:data.osm3s?.timestamp_osm_base};
    }
    sources.push({...meta,ways:data.elements.length});
  }
  await writeFile('packages/backend/src/data/starterStreetSources.json',JSON.stringify(sources,null,2)+'\n');
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
