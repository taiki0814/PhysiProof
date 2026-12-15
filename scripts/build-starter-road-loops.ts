/** Build offline starter outlines from the same public OSM extracts as chests.
 * Bundle for Node with esbuild. No player coordinates or live provider calls. */
import {readFile,writeFile} from 'node:fs/promises';
import {prefectureBoundaries} from '../packages/backend/src/data/prefectureBoundaries';
import {findPrefecture} from '../packages/backend/src/services/prefectureSpots';
import {validateStarterOutline} from '../packages/backend/src/services/starterTerritories';
import {STARTER_TERRITORY_LIMITS,type StarterPoint} from '@my-app/shared';

const restricted=new Set(['private','no','customers','permit','destination','delivery','agricultural','forestry','military','residents']);
type Way={type:string;id:number;tags?:Record<string,string>;geometry?:{lat:number;lon:number}[]};
function publicWay(t:Record<string,string>){
  if(restricted.has(t.access)||restricted.has(t.foot)||'access:conditional' in t||'foot:conditional' in t)return false;
  if(['indoor','fee','area','construction'].some(k=>t[k]==='yes'))return false;
  const foot=['yes','designated','permissive'].includes(t.foot);
  return ['footway','pedestrian'].includes(t.highway)||(t.highway==='path'&&foot)
    ||(t.leisure==='track'&&t.sport==='running'&&(foot||['yes','permissive'].includes(t.access)));
}
function simplify(points:StarterPoint[],tolerance:number):StarterPoint[]{
  const origin=points[0],factor=111195*Math.cos(origin[0]*Math.PI/180);
  const xy=points.map(p=>[(p[1]-origin[1])*factor,(p[0]-origin[0])*111195]);
  const kept=new Set([0,points.length-1]),stack=[[0,points.length-1]];
  while(stack.length){
    const [a,b]=stack.pop()!,u=xy[a],v=xy[b],dx=v[0]-u[0],dy=v[1]-u[1],len=dx*dx+dy*dy;
    let far=-1,max=tolerance*tolerance;
    for(let i=a+1;i<b;i++){
      const t=len?Math.max(0,Math.min(1,((xy[i][0]-u[0])*dx+(xy[i][1]-u[1])*dy)/len)):0;
      const d=(xy[i][0]-u[0]-t*dx)**2+(xy[i][1]-u[1]-t*dy)**2;
      if(d>max){max=d;far=i;}
    }
    if(far!==-1){kept.add(far);stack.push([a,far],[far,b]);}
  }
  return [...kept].sort((a,b)=>a-b).map(i=>points[i]);
}
async function main(){
  const [output,...inputs]=process.argv.slice(2);if(!output||!inputs.length)throw Error('Expected output and Overpass extracts');
  const pools=new Map(prefectureBoundaries.map(p=>[p.code,[] as unknown[][]])),seen=new Set<number>();
  for(const input of inputs){
    const data=JSON.parse(await readFile(input,'utf8')) as {remark?:string;elements:Way[]};
    if(data.remark||!Array.isArray(data.elements))throw Error('Incomplete map extract: '+input);
    for(const w of data.elements){
      if(w.type!=='way'||seen.has(w.id)||!w.tags||!w.geometry||!publicWay(w.tags))continue;seen.add(w.id);
      const raw=w.geometry.map(p=>[p.lat,p.lon] as StarterPoint);
      if(raw.length<4||raw.length>5000||raw[0][0]!==raw.at(-1)![0]||raw[0][1]!==raw.at(-1)![1])continue;
      // Split the ring at its farthest vertex before RDP, retaining actual road corners.
      const split=raw.reduce((best,p,i)=>((p[0]-raw[0][0])**2+(p[1]-raw[0][1])**2)>
        ((raw[best][0]-raw[0][0])**2+(raw[best][1]-raw[0][1])**2)?i:best,0);
      const points=[...simplify(raw.slice(0,split+1),2).slice(0,-1),...simplify(raw.slice(split),2).slice(0,-1)]
        .map(p=>p.map(v=>Number(v.toFixed(6))) as StarterPoint);
      if(points.length<3||points.length>STARTER_TERRITORY_LIMITS.maxVertices)continue;
      try{
        const {squareMetres}=validateStarterOutline(points);if(squareMetres<3000)continue;
        const region=findPrefecture(...points[0])!;
        const latitude=points.reduce((s,p)=>s+p[0],0)/points.length,longitude=points.reduce((s,p)=>s+p[1],0)/points.length;
        pools.get(region.code)!.push([w.id,Math.round(squareMetres),Number(latitude.toFixed(6)),Number(longitude.toFixed(6)),points]);
      }catch{/* Skip invalid/restricted/coastal outlines, never invent an octagon. */}
    }
  }
  const entries=[...pools].map(([code,loops])=>[code,loops.sort((a,b)=>Number(a[0])-Number(b[0]))]);
  const missing=entries.filter(([,p])=>!(p as unknown[]).length);if(missing.length)throw Error('No eligible road loops: '+missing.map(p=>p[0]));
  await writeFile(output,'// © OpenStreetMap contributors, ODbL1.0. See STARTER_ROAD_DATA.md. Generated; do not edit.\n'
    +'export type StarterRoadLoop=readonly [wayId:number,areaSqm:number,latitude:number,longitude:number,outline:readonly (readonly [number,number])[]];\n'
    +'export const starterRoadLoops:Readonly<Record<string,readonly StarterRoadLoop[]>>='+JSON.stringify(Object.fromEntries(entries))+';\n');
  console.log(entries.map(([code,loops])=>code+'='+(loops as unknown[]).length).join(' '));
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
