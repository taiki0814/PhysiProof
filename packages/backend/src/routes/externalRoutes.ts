import {Hono} from 'hono';
import {zValidator} from '@hono/zod-validator';
import type {D1Database} from '@cloudflare/workers-types';
import {externalRouteImportSchema,externalRouteMutationSchema,externalRouteDeleteSchema,externalRouteBoundsSchema,EXTERNAL_RUNNING_WINDOW_MS,maskExternalRoute,externalRouteBounds,externalRouteDistance,validExternalRoute,type ExternalRouteGeometry} from '@my-app/shared';
type Env={Bindings:{DB:D1Database};Variables:{firebaseUser:{sub:string}}};
const conflict={error:'連携設定が更新されたか、保存上限に達しています。再読み込みしてください。'};
const routeId=/^[a-f0-9]{64}$/;
export const externalRouteRoutes=new Hono<Env>()
  .get('/',async c=>{
    const user=c.get('firebaseUser').sub,db=c.env.DB;
    const state=await db.prepare('SELECT enabled,revision FROM external_running_links WHERE user_id=?').bind(user).first<{enabled:number;revision:number}>();
    const rows=await db.prepare(`SELECT r.route_id,r.source_id,r.started_at_ms,r.ended_at_ms,r.distance_m,r.shared,r.geometry_json,r.public_geometry_json FROM external_running_routes r JOIN external_running_links l ON l.user_id=r.user_id WHERE r.user_id=? AND l.enabled=1 AND r.started_at_ms>=? ORDER BY r.started_at_ms DESC LIMIT 50`).bind(user,Date.now()-EXTERNAL_RUNNING_WINDOW_MS).all<{route_id:string;source_id:string;started_at_ms:number;ended_at_ms:number;distance_m:number;shared:number;geometry_json:string;public_geometry_json:string}>();
    return c.json({enabled:!!state?.enabled,revision:state?.revision??0,routes:rows.results.map(({geometry_json,public_geometry_json,...r})=>({...r,shared:!!r.shared,can_share:public_geometry_json!=='[]',segments:JSON.parse(geometry_json) as ExternalRouteGeometry}))});
  })
  .get('/community',zValidator('query',externalRouteBoundsSchema),async c=>{
    const b=c.req.valid('query');
    const now=Date.now();
    const rows=await c.env.DB.prepare(`SELECT r.source_id,r.public_geometry_json,'member' AS origin,r.started_at_ms AS sort_time,r.route_id AS sort_id FROM external_running_routes r JOIN external_running_links l ON l.user_id=r.user_id
      WHERE r.shared=1 AND l.enabled=1 AND r.started_at_ms>=? AND r.south<=? AND r.north>=? AND r.west<=? AND r.east>=?
      UNION ALL SELECT source_id,public_geometry_json,'contributed',consented_at_ms,id FROM route_contributions
      WHERE status='published' AND expires_at_ms>? AND south<=? AND north>=? AND west<=? AND east>=?
      ORDER BY sort_time DESC,sort_id LIMIT 51`).bind(now-EXTERNAL_RUNNING_WINDOW_MS,b.north,b.south,b.east,b.west,now,b.north,b.south,b.east,b.west).all<{source_id:string;public_geometry_json:string;origin:'member'|'contributed'}>();
    return c.json({routes:rows.results.slice(0,50).map((r,key)=>({key,source_id:r.source_id,origin:r.origin,segments:JSON.parse(r.public_geometry_json) as ExternalRouteGeometry})),truncated:rows.results.length>50});
  })
  .post('/',zValidator('json',externalRouteImportSchema),async c=>{
    const p=c.req.valid('json'),user=c.get('firebaseUser').sub,db=c.env.DB,now=Date.now(),op=crypto.randomUUID();
    const distance=externalRouteDistance(p.segments);
    if(p.started_at_ms<now-EXTERNAL_RUNNING_WINDOW_MS||p.ended_at_ms>now||!validExternalRoute(p.segments)||distance<10||distance>300000||distance/(p.ended_at_ms-p.started_at_ms)*1000>15)return c.json({error:'直近30日の完了した走行と、連続したGPS経路を確認してください。'},400);
    const masked=maskExternalRoute(p.segments),b=masked.length?externalRouteBounds(masked):null;
    const result=await db.batch([
      db.prepare(`UPDATE external_running_links SET revision=revision+1,operation_id=? WHERE user_id=? AND enabled=1 AND revision=?
        AND ((SELECT COUNT(*) FROM external_running_routes WHERE user_id=? AND started_at_ms>=?)<50 OR EXISTS(SELECT 1 FROM external_running_routes WHERE user_id=? AND route_id=?))`).bind(op,user,p.revision,user,now-EXTERNAL_RUNNING_WINDOW_MS,user,p.route_id),
      db.prepare(`INSERT INTO external_running_routes(user_id,route_id,source_id,started_at_ms,ended_at_ms,distance_m,geometry_json,public_geometry_json,shared,south,north,west,east)
        SELECT ?,?,?,?,?,?,?,?,0,?,?,?,? WHERE EXISTS(SELECT 1 FROM external_running_links WHERE user_id=? AND enabled=1 AND operation_id=?)
        ON CONFLICT(user_id,route_id) DO UPDATE SET source_id=excluded.source_id,started_at_ms=excluded.started_at_ms,ended_at_ms=excluded.ended_at_ms,distance_m=excluded.distance_m,geometry_json=excluded.geometry_json,public_geometry_json=excluded.public_geometry_json,shared=0,south=excluded.south,north=excluded.north,west=excluded.west,east=excluded.east`)
        .bind(user,p.route_id,p.source_id,p.started_at_ms,p.ended_at_ms,distance,JSON.stringify(p.segments),JSON.stringify(masked),b?.south??null,b?.north??null,b?.west??null,b?.east??null,user,op),
    ]);
    return result[0].meta.changes?c.json({success:true,revision:p.revision+1}):c.json(conflict,409);
  })
  .put('/:id',zValidator('json',externalRouteMutationSchema),async c=>{
    const user=c.get('firebaseUser').sub,id=c.req.param('id'),p=c.req.valid('json'),db=c.env.DB,op=crypto.randomUUID();
    if(!routeId.test(id))return c.json({error:'経路が見つかりません。'},404);
    const r=await db.batch([
      db.prepare(`UPDATE external_running_links SET revision=revision+1,operation_id=? WHERE user_id=? AND enabled=1 AND revision=? AND EXISTS(SELECT 1 FROM external_running_routes WHERE user_id=? AND route_id=? AND started_at_ms>=? AND (?=0 OR public_geometry_json<>'[]'))`).bind(op,user,p.revision,user,id,Date.now()-EXTERNAL_RUNNING_WINDOW_MS,p.shared?1:0),
      db.prepare(`UPDATE external_running_routes SET shared=? WHERE user_id=? AND route_id=? AND EXISTS(SELECT 1 FROM external_running_links WHERE user_id=? AND operation_id=?)`).bind(p.shared?1:0,user,id,user,op),
    ]);
    return r[0].meta.changes?c.json({success:true,revision:p.revision+1}):c.json(conflict,409);
  })
  .delete('/:id',zValidator('json',externalRouteDeleteSchema),async c=>{
    const user=c.get('firebaseUser').sub,id=c.req.param('id'),p=c.req.valid('json'),db=c.env.DB,op=crypto.randomUUID();
    if(!routeId.test(id))return c.json({error:'経路が見つかりません。'},404);
    const r=await db.batch([
      db.prepare(`UPDATE external_running_links SET revision=revision+1,operation_id=? WHERE user_id=? AND revision=? AND EXISTS(SELECT 1 FROM external_running_routes WHERE user_id=? AND route_id=?)`).bind(op,user,p.revision,user,id),
      db.prepare(`DELETE FROM external_running_routes WHERE user_id=? AND route_id=? AND EXISTS(SELECT 1 FROM external_running_links WHERE user_id=? AND operation_id=?)`).bind(user,id,user,op),
    ]);
    return r[0].meta.changes?c.json({success:true,revision:p.revision+1}):c.json(conflict,409);
  });
