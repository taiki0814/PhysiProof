import {STARTER_AREA_SIZES,type StarterAreaSize,type StarterPoint} from '@my-app/shared';
import {starterRoadLoops,type StarterRoadLoop} from '../data/starterRoadLoops';
import {parseRegion,type Region} from './battleMapEngine';
import {clipStarterArea,starterRegionBounds} from './starterTerritories';

/** Actual closed walking-path geometry, distributed over occupied 8km cells.
 * No run coordinates, provider calls, invented buffers or circular fallback. */
export function selectStarterRoadOutlines(code:string,count:number,size:StarterAreaSize,occupied:Region[],random=Math.random,supplements:StarterRoadLoop[]=[]){
  const range=STARTER_AREA_SIZES.find(s=>s.value===size)!;
  const groups=new Map<string,StarterRoadLoop[]>();
  const available=[...(starterRoadLoops[code]??[]),...supplements].filter(p=>p[1]>=range.min&&p[1]<=range.max);
  for(const p of available){
    const key=Math.floor(p[2]*111195/8000)+','+Math.floor(p[3]*91000/8000);
    const pool=groups.get(key)??[];pool.push(p);groups.set(key,pool);
  }
  const indexed=occupied.map(shape=>({shape,b:starterRegionBounds(shape)}));
  const selected:StarterPoint[][]=[],use=new Map<string,number>();
  while(selected.length<count&&groups.size){
    const least=Math.min(...[...groups.keys()].map(k=>use.get(k)??0));
    const cells=[...groups.keys()].filter(k=>(use.get(k)??0)===least);
    const cell=cells[Math.floor(random()*cells.length)],pool=groups.get(cell)!;
    let chosen=false;
    while(pool.length){
      const p=pool.splice(Math.floor(random()*pool.length),1)[0];
      const outline=p[4].map(q=>[q[0],q[1]] as StarterPoint);
      const shape=parseRegion(JSON.stringify(outline)),b=starterRegionBounds(shape);
      if(indexed.some(old=>old.b.west<b.east&&old.b.east>b.west&&old.b.south<b.north&&old.b.north>b.south
        &&clipStarterArea(old.shape,shape)!==undefined))continue;
      selected.push(outline);indexed.push({shape,b});use.set(cell,least+1);chosen=true;break;
    }
    if(!pool.length||!chosen)groups.delete(cell);
  }
  return {outlines:selected,available:available.length};
}
