import type {D1Database} from '@cloudflare/workers-types';
import {DISTANCE_EMBLEMS,distanceEmblemInventorySchema,distanceRewardInventorySchema,managedDistanceRewardSchema} from '@my-app/shared';

// Same lifetime total as profiles/titles. External records and in-progress runs
// never enter this total; preserved legacy distance follows existing title rules.
const totalSql=`MAX(0,COALESCE(u.legacy_running_distance_m,0)+COALESCE((
  SELECT SUM(s.distance_m) FROM running_sessions s WHERE s.user_id=u.id AND s.status='completed'
),0))`;
export const distanceRewardSnapshot=`json_object('id',r.id,'name',r.name,'kind',r.kind,'revision',r.revision,
 'required_distance_m',r.required_distance_m,'asset',json(CASE WHEN r.asset_id IS NOT NULL
 THEN json_object('id',r.asset_id,'revision',r.asset_revision) END))`;
export function distanceEmblemStatements(db:D1Database,userId:string){
  return [db.prepare(`WITH lifetime AS MATERIALIZED (SELECT u.id,${totalSql} total FROM users u WHERE u.id=?)
    INSERT OR IGNORE INTO distance_reward_unlocks(user_id,reward_id,reward_json)
    SELECT u.id,r.id,${distanceRewardSnapshot} FROM lifetime u CROSS JOIN distance_reward_catalog r
    LEFT JOIN uniform_assets a ON a.id=r.asset_id
    WHERE r.archived=0 AND u.total>=r.required_distance_m AND (r.kind='title' OR
      (a.kind=r.kind AND a.status='published' AND a.reward_only=1 AND EXISTS(
        SELECT 1 FROM uniform_asset_versions v WHERE v.asset_id=r.asset_id AND v.revision=r.asset_revision
          AND json_extract(v.metadata_json,'$.status')='published')))`)
    .bind(userId)];
}
export async function distanceRewardInventory(db:D1Database,userId:string){
  // Also grants already-qualified existing users, and safely retries after a
  // completed run. The unique key preserves the original acquisition time.
  await db.batch(distanceEmblemStatements(db,userId));
  const [total,rows,catalog,equipment]=await Promise.all([
    db.prepare(`SELECT ${totalSql} total FROM users u WHERE u.id=?`).bind(userId).first<{total:number}>(),
    db.prepare('SELECT reward_id,reward_json,unlocked_at FROM distance_reward_unlocks WHERE user_id=?').bind(userId)
      .all<{reward_id:string;reward_json:string;unlocked_at:string}>(),
    db.prepare(`SELECT r.id,r.revision,r.archived,${distanceRewardSnapshot} reward_json FROM distance_reward_catalog r
      WHERE r.archived=0 OR EXISTS(SELECT 1 FROM distance_reward_unlocks o WHERE o.user_id=? AND o.reward_id=r.id)`)
      .bind(userId).all<{id:string;revision:number;archived:number;reward_json:string}>(),
    db.prepare('SELECT reward_id FROM distance_reward_equipment WHERE user_id=?').bind(userId).first<{reward_id:string}>(),
  ]);
  const owned=new Map(rows.results.map(r=>[r.reward_id,r]));
  return distanceRewardInventorySchema.parse({total_distance_m:total?.total??0,equipped_title:equipment?.reward_id??null,
    items:catalog.results.map(r=>{
      const award=owned.get(r.id),snapshot=managedDistanceRewardSchema.parse(JSON.parse(award?.reward_json??r.reward_json));
      return {...snapshot,unlocked_at:award?.unlocked_at??null,retired:!!r.archived,changed:!!award&&r.revision!==snapshot.revision};
    }).sort((a,b)=>a.required_distance_m-b.required_distance_m||a.id.localeCompare(b.id)),
  });
}
// Keep already-open older tabs working until they reload.
export async function distanceEmblemInventory(db:D1Database,userId:string){
  const inventory=await distanceRewardInventory(db,userId),ids=new Set<string>(DISTANCE_EMBLEMS.map(r=>r.id));
  return distanceEmblemInventorySchema.parse({total_distance_m:inventory.total_distance_m,
    items:inventory.items.filter(r=>r.kind==='emblem'&&ids.has(r.id)).map(r=>({id:r.id,name:r.name,
      asset:r.asset,required_distance_m:r.required_distance_m,unlocked_at:r.unlocked_at}))});
}
