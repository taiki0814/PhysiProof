import type {D1Database} from '@cloudflare/workers-types';
import {STARTER_TERRITORY_LIMITS,type StarterPoint} from '@my-app/shared';
import {parseRegion} from './battleMapEngine';
import {clipStarterArea,starterRegionBounds,validateStarterOutline} from './starterTerritories';
export class StarterPublishError extends Error{constructor(message:string,readonly status:400|409=409){super(message);}}
export async function occupiedStarterAreas(db:D1Database){
  const {results}=await db.prepare(`SELECT COALESCE(geometry_json,area_polygon) AS geometry FROM territories WHERE team_id IS NULL
    UNION ALL SELECT geometry_json FROM starter_territories`).all<{geometry:string}>();
  return results.map(r=>parseRegion(r.geometry));
}
export async function readStarterPublicationState(db:D1Database){
  const world=await db.prepare('SELECT revision FROM territory_map_revision WHERE id=1').first<{revision:number}>();
  if(!world)throw new StarterPublishError('地図の更新状態を確認できませんでした。');
  const starter=await db.prepare('SELECT revision FROM starter_territory_revision WHERE id=1').first<{revision:number}>();
  if(!starter)throw new StarterPublishError('初期領域の更新状態を確認できませんでした。');
  const count=await db.prepare('SELECT COUNT(*) AS n FROM starter_territories').first<{n:number}>();
  return {worldRevision:world.revision,starterRevision:starter.revision,count:count?.n??0,occupied:await occupiedStarterAreas(db)};
}
export async function publishStarterAreas(db:D1Database,userId:string,outlines:StarterPoint[][],delivery?:{operation:string;prefecture:string},snapshot?:Awaited<ReturnType<typeof readStarterPublicationState>>){
  const state=snapshot??await readStarterPublicationState(db);
  if(state.count+outlines.length>STARTER_TERRITORY_LIMITS.maxPublished)throw new StarterPublishError(`全国の公開上限${STARTER_TERRITORY_LIMITS.maxPublished}件に達します。`);
  const occupied=state.occupied.map(shape=>({shape,b:starterRegionBounds(shape)})),rows:[string,string,number][]=[];
  for(const outline of outlines){
    let validated;try{validated=validateStarterOutline(outline);}catch(e){throw new StarterPublishError(e instanceof Error?e.message:'境界を確認してください。',400);}
    const {shape,squareMetres}=validated;
    const b=starterRegionBounds(shape);
    if(occupied.some(old=>old.b.west<b.east&&old.b.east>b.west&&old.b.south<b.north&&old.b.north>b.south
      &&clipStarterArea(old.shape,shape)!==undefined))throw new StarterPublishError('既存の領域に重なっています。候補を選び直してください。');
    occupied.push({shape,b});rows.push([crypto.randomUUID(),JSON.stringify(shape.geometry),squareMetres]);
  }
  try{
    await db.batch([
      db.prepare(`UPDATE starter_territory_revision SET revision=CASE WHEN
        revision=? AND (SELECT revision FROM territory_map_revision WHERE id=1)=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin')
        THEN revision ELSE 0 END WHERE id=1`).bind(state.starterRevision,state.worldRevision,userId),
      ...Array.from({length:Math.ceil(rows.length/30)},(_,i)=>{const part=rows.slice(i*30,i*30+30);
        return db.prepare(`INSERT INTO starter_territories(id,geometry_json,area_sqm) VALUES ${part.map(()=>'(?,?,?)').join(',')}`).bind(...part.flat());}),
      ...(delivery?[db.prepare('INSERT INTO starter_population_batches(operation_id,prefecture_code,added_count,created_by) VALUES(?,?,?,?)')
        .bind(delivery.operation,delivery.prefecture,rows.length,userId)]:[]),
    ]);
  }catch{throw new StarterPublishError('地図が更新されました。もう一度試してください。');}
}
