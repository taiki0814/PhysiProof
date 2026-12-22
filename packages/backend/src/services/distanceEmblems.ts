import type {D1Database} from '@cloudflare/workers-types';
import {DISTANCE_EMBLEMS,distanceEmblemAssetId,distanceEmblemInventorySchema} from '@my-app/shared';

// Same lifetime total as profiles/titles. External records and in-progress runs
// never enter this total; preserved legacy distance follows existing title rules.
const totalSql=`MAX(0,COALESCE(u.legacy_running_distance_m,0)+COALESCE((
  SELECT SUM(s.distance_m) FROM running_sessions s WHERE s.user_id=u.id AND s.status='completed'
),0))`;
export function distanceEmblemStatements(db:D1Database,userId:string){
  return [db.prepare(`WITH lifetime AS MATERIALIZED (SELECT u.id,${totalSql} total FROM users u WHERE u.id=?)
    INSERT OR IGNORE INTO distance_emblem_unlocks(user_id,reward_id,asset_id,asset_revision)
    SELECT u.id,json_extract(r.value,'$.id'),json_extract(r.value,'$.asset_id'),1
    FROM lifetime u,json_each(?) r WHERE u.total>=json_extract(r.value,'$.required_distance_m')`)
    .bind(userId,JSON.stringify(DISTANCE_EMBLEMS.map(r=>({...r,asset_id:distanceEmblemAssetId(r.id)}))))];
}
export async function distanceEmblemInventory(db:D1Database,userId:string){
  // Also grants already-qualified existing users, and safely retries after a
  // completed run. The unique key preserves the original acquisition time.
  await db.batch(distanceEmblemStatements(db,userId));
  const [total,rows]=await Promise.all([
    db.prepare(`SELECT ${totalSql} total FROM users u WHERE u.id=?`).bind(userId).first<{total:number}>(),
    db.prepare('SELECT reward_id,asset_id,asset_revision,unlocked_at FROM distance_emblem_unlocks WHERE user_id=?')
      .bind(userId).all<{reward_id:string;asset_id:string;asset_revision:number;unlocked_at:string}>(),
  ]);
  return distanceEmblemInventorySchema.parse({total_distance_m:total?.total??0,items:DISTANCE_EMBLEMS.map(reward=>{
    const owned=rows.results.find(row=>row.reward_id===reward.id);
    return {...reward,asset:{id:owned?.asset_id??distanceEmblemAssetId(reward.id),revision:owned?.asset_revision??1},unlocked_at:owned?.unlocked_at??null};
  })});
}
