import {Hono} from 'hono';
import {HTTPException} from 'hono/http-exception';
import {zValidator} from '@hono/zod-validator';
import type {D1Database} from '@cloudflare/workers-types';
import {routeContributionSubmitSchema,routeContributionKeySchema,routeContributionQuerySchema,routeContributionReviewSchema,ROUTE_CONTRIBUTION_CONSENT_VERSION,EXTERNAL_RUNNING_WINDOW_MS,externalRouteDistance,externalRouteBounds,validExternalRoute,maskExternalRoute,type ExternalRouteGeometry} from '@my-app/shared';
import {firebaseAuth} from '../middleware/auth';
type Env={Bindings:{DB:D1Database};Variables:{firebaseUser:{sub:string}}};
type Row={id:string;source_id:'file.runkeeper'|'file.gpx';status:'pending'|'published'|'hidden';expires_at_ms:number;public_geometry_json:string;consented_at_ms:number;sequence:number;revision:number;consent_version:number};
const PENDING_MS=7*86400000;
export async function contributionHash(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
const view=(r:Row)=>({id:r.id,source_id:r.source_id,status:r.status,expires_at_ms:r.status==='pending'?Math.min(r.expires_at_ms,r.consented_at_ms+PENDING_MS):r.expires_at_ms,segments:JSON.parse(r.public_geometry_json) as ExternalRouteGeometry});
const live="expires_at_ms>? AND (status<>'pending' OR consented_at_ms>?)";
export const routeContributionRoutes=new Hono<Env>()
  .onError((e,c)=>c.json({error:e instanceof HTTPException&&e.status===400?'入力を確認してください。':'走行ルートを処理できませんでした。時間を置いて再試行してください。'},e instanceof HTTPException&&e.status===400?400:503))
  .use('*',async(c,next)=>{
    c.header('Cache-Control','private, no-store');c.header('Referrer-Policy','no-referrer');
    const reader=c.req.raw.body?.getReader();if(reader){let size=0;const chunks:Uint8Array[]=[];
      try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>96*1024){void reader.cancel();return c.json({error:'一度に送信できるルートの大きさを超えています。'},413);}chunks.push(value);}}catch{return c.json({error:'入力を読み込めません。'},400);}
      const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}c.req.raw=new Request(c.req.raw,{body:bytes});
    }await next();
  })
  .post('/',zValidator('json',routeContributionSubmitSchema),async c=>{
    const p=c.req.valid('json'),db=c.env.DB,now=Date.now();
    // Retry an uncertain upload using the same secret/id; never duplicate or re-publish it.
    const old=await db.prepare(`SELECT * FROM route_contributions WHERE id=? AND deletion_hash=? AND ${live}`).bind(p.id,p.deletion_hash,now,now-PENDING_MS).first<Row>();
    if(old)return c.json({id:old.id,status:old.status});
    if(await db.prepare('SELECT 1 FROM route_contribution_withdrawals WHERE id=?').bind(p.id).first())return c.json({error:'この提供は削除済みです。再送信できません。'},410);
    const meters=externalRouteDistance(p.segments);
    if(p.started_at_ms<now-EXTERNAL_RUNNING_WINDOW_MS||p.ended_at_ms>now||!validExternalRoute(p.segments)||meters<10||meters>300000||meters/(p.ended_at_ms-p.started_at_ms)*1000>15)return c.json({error:'直近30日の完了したランニングのルートファイルを選んでください。'},400);
    const segments=maskExternalRoute(p.segments);if(!segments.length)return c.json({error:'始点・終点から500mを隠すと経路が残らないため、このファイルは公開用に提供できません。'},400);
    const b=externalRouteBounds(segments),geometry=JSON.stringify(segments),fingerprint=await contributionHash(geometry),op=crypto.randomUUID();
    const hour=Math.floor(now/3600000),network='ip:'+await contributionHash(hour+':'+(c.req.header('CF-Connecting-IP')??'unknown'));
    const limits=(key:string,until:number,max:number,guard=false)=>db.prepare(`INSERT INTO route_contribution_limits(key,until_ms,used,operation_id) SELECT ?,?,1,? ${guard?"WHERE EXISTS(SELECT 1 FROM route_contribution_limits WHERE key='global' AND operation_id=?)":''}
      ON CONFLICT(key) DO UPDATE SET until_ms=excluded.until_ms,operation_id=excluded.operation_id,used=CASE WHEN route_contribution_limits.until_ms<=? THEN 1 ELSE route_contribution_limits.used+1 END
      WHERE route_contribution_limits.until_ms<=? OR route_contribution_limits.used<?`).bind(...[key,until,op,...(guard?[op]:[]),now,now,max]);
    const r=await db.batch([
      limits('global',(Math.floor(now/86400000)+1)*86400000,100),limits(network,(hour+1)*3600000,5,true),
      db.prepare(`INSERT OR IGNORE INTO route_contributions(id,deletion_hash,fingerprint,source_id,public_geometry_json,consent_version,consented_at_ms,expires_at_ms,south,north,west,east)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM route_contributions)<500 AND NOT EXISTS(SELECT 1 FROM route_contribution_withdrawals WHERE id=?) AND EXISTS(SELECT 1 FROM route_contribution_limits WHERE key='global' AND operation_id=?) AND EXISTS(SELECT 1 FROM route_contribution_limits WHERE key=? AND operation_id=?)`)
        .bind(p.id,p.deletion_hash,fingerprint,p.source_id,geometry,p.consent_version,now,p.started_at_ms+EXTERNAL_RUNNING_WINDOW_MS,b.south,b.north,b.west,b.east,p.id,op,network,op),
    ]);
    if(!r[0].meta.changes||!r[1].meta.changes){c.header('Retry-After','3600');return c.json({error:'提供回数の上限です。時間を置いて再試行してください。'},429);}
    return r[2].meta.changes?c.json({id:p.id,status:'pending' as const},201):c.json({error:'同じ経路が提供済みか、受け付け上限に達しています。'},409);
  })
  .post('/status',zValidator('json',routeContributionKeySchema),async c=>{
    const p=c.req.valid('json'),now=Date.now(),r=await c.env.DB.prepare(`SELECT * FROM route_contributions WHERE id=? AND deletion_hash=? AND ${live}`).bind(p.id,await contributionHash(p.deletion_key),now,now-PENDING_MS).first<Row>();
    return r?c.json(view(r)):c.json({error:'削除用リンクが無効か、記録が削除・期限終了しています。'},404);
  })
  .post('/withdraw',zValidator('json',routeContributionKeySchema),async c=>{
    const p=c.req.valid('json'),db=c.env.DB,hash=await contributionHash(p.deletion_key),r=await db.batch([
      db.prepare('INSERT OR IGNORE INTO route_contribution_withdrawals SELECT id,? FROM route_contributions WHERE id=? AND deletion_hash=?').bind(Date.now()+EXTERNAL_RUNNING_WINDOW_MS,p.id,hash),
      db.prepare('DELETE FROM route_contributions WHERE id=? AND deletion_hash=?').bind(p.id,hash),
    ]);
    return r[1].meta.changes?c.json({success:true}):c.json({error:'削除用リンクが無効か、記録がすでに削除されています。'},404);
  });
export const adminRouteContributionRoutes=new Hono<Env>()
  .onError((_e,c)=>c.json({error:'提供ルートを更新できませんでした。'},503))
  .use('*',firebaseAuth).use('*',async(c,next)=>{const user=await c.env.DB.prepare('SELECT role FROM users WHERE id=?').bind(c.get('firebaseUser').sub).first<{role:string}>();if(user?.role!=='admin')return c.json({error:'管理者のみ操作できます。'},403);await next();})
  .get('/',zValidator('query',routeContributionQuerySchema),async c=>{
    const p=c.req.valid('query'),now=Date.now(),rows=await c.env.DB.prepare(`SELECT * FROM route_contributions WHERE ${live} AND (?='all' OR status=?) AND sequence<? ORDER BY sequence DESC LIMIT 26`).bind(now,now-PENDING_MS,p.status,p.status,p.before??Number.MAX_SAFE_INTEGER).all<Row>();
    const routes=rows.results.slice(0,25).map(r=>({...view(r),sequence:r.sequence,revision:r.revision,consent_version:r.consent_version}));return c.json({routes,next_before:rows.results.length>25?routes[24].sequence:null});
  })
  .put('/:id',zValidator('json',routeContributionReviewSchema),async c=>{
    const p=c.req.valid('json'),id=c.req.param('id'),now=Date.now(),db=c.env.DB;
    const r=p.decision==='delete'?(await db.batch([
      db.prepare('INSERT OR IGNORE INTO route_contribution_withdrawals SELECT id,? FROM route_contributions WHERE id=? AND revision=?').bind(now+EXTERNAL_RUNNING_WINDOW_MS,id,p.revision),
      db.prepare('DELETE FROM route_contributions WHERE id=? AND revision=?').bind(id,p.revision),
    ]))[1]:await db.prepare(`UPDATE route_contributions SET status=?,revision=revision+1 WHERE id=? AND revision=? AND consent_version=? AND ${live}`).bind(p.decision==='publish'?'published':'hidden',id,p.revision,ROUTE_CONTRIBUTION_CONSENT_VERSION,now,now-PENDING_MS).run();
    return r.meta.changes?c.json({success:true}):c.json({error:'提供者による削除・期限終了・別画面の更新がありました。一覧を更新してください。'},409);
  });
export async function purgeRouteContributions(db:D1Database,now=Date.now()){
  await db.batch([db.prepare("DELETE FROM route_contributions WHERE expires_at_ms<=? OR (status='pending' AND consented_at_ms<=?)").bind(now,now-PENDING_MS),db.prepare('DELETE FROM route_contribution_limits WHERE until_ms<?').bind(now-86400000),db.prepare('DELETE FROM route_contribution_withdrawals WHERE expires_at_ms<=?').bind(now)]);
}
