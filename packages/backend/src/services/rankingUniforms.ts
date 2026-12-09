import type {D1Database} from '@cloudflare/workers-types';
import {builtinUniformAsset,createDefaultUniform,uniformAssetReferences,uniformDesignSchema} from '@my-app/shared';
import type {UniformDesign} from '@my-app/shared';

// Enrich only the already-ranked page. No N+1 queries or changes to score/order.
export async function attachRankingUniforms<T extends {uniform_id:string;name:string}>(db:D1Database,rows:T[],team=false) {
  if(!rows.length)return [];
  const ids=[...new Set(rows.map(r=>r.uniform_id))];
  const records=await db.prepare(`SELECT ${team?'team_id':'user_id'} AS id,design_json FROM ${team?'team_uniforms':'user_uniforms'} WHERE ${team?'team_id':'user_id'} IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all<{id:string;design_json:string}>();
  const saved=new Map(records.results.map(r=>[r.id,r.design_json]));
  const designs=rows.map(row=>{
    let design:UniformDesign=team?createDefaultUniform(true):{...createDefaultUniform(),jersey_name:row.name.slice(0,12)};
    try {const parsed=uniformDesignSchema.safeParse(JSON.parse(saved.get(row.uniform_id)??'null'));if(parsed.success)design=parsed.data;}catch{/* corrupt old records use the standard outfit */}
    return design;
  });
  const refs=new Map(designs.flatMap(d=>d.version===2?uniformAssetReferences(d).map(x=>x.ref):[]).filter(r=>!builtinUniformAsset(r)).map(r=>[r.id+':'+r.revision,r]));
  const published=new Set<string>();
  if(refs.size){
    const values=[...refs.values()];
    const found=await db.prepare(`SELECT a.id,v.revision FROM uniform_assets a JOIN uniform_asset_versions v ON v.asset_id=a.id WHERE a.status='published' AND (${values.map(()=>'(a.id=? AND v.revision=?)').join(' OR ')})`).bind(...values.flatMap(r=>[r.id,r.revision])).all<{id:string;revision:number}>();
    for(const r of found.results)published.add(r.id+':'+r.revision);
  }
  return rows.map((row,i)=>{
    const {uniform_id,...publicRow}=row;
    const design=designs[i];
    const safe=design.version===1||uniformAssetReferences(design).every(({ref})=>builtinUniformAsset(ref)||published.has(ref.id+':'+ref.revision));
    return {...publicRow,uniform:safe?design:createDefaultUniform(team)};
  });
}
