import type {D1Database} from '@cloudflare/workers-types';
import {starterOutlineSchema} from '@my-app/shared';
import type {StarterRoadLoop} from '../data/starterRoadLoops';
export async function starterSupplements(db:D1Database,code:string):Promise<StarterRoadLoop[]>{
  const {results}=await db.prepare(`SELECT source_way_ids_json,area_sqm,latitude,longitude,outline_json
    FROM starter_road_supplements WHERE prefecture_code=? ORDER BY source_key LIMIT 128`).bind(code)
    .all<{source_way_ids_json:string;area_sqm:number;latitude:number;longitude:number;outline_json:string}>();
  return results.map(r=>[JSON.parse(r.source_way_ids_json)[0],r.area_sqm,r.latitude,r.longitude,starterOutlineSchema.parse(JSON.parse(r.outline_json))]);
}
