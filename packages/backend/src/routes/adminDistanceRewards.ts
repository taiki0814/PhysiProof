import {Hono} from 'hono';
import {zValidator} from '@hono/zod-validator';
import type {D1Database} from '@cloudflare/workers-types';
import {DISTANCE_REWARD_LIMIT,distanceRewardIdSchema,distanceRewardRevisionSchema,distanceRewardListSchema,saveDistanceRewardSchema,uniformAssetQuerySchema,uniformAssetListSchema} from '@my-app/shared';
import type {SaveDistanceReward} from '@my-app/shared';
import {firebaseAuth} from '../middleware/auth';
import {distanceRewardSnapshot} from '../services/distanceEmblems';
type Env={Bindings:{DB:D1Database};Variables:{firebaseUser:{sub:string}}};
const admin=`EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin')`;
const assetCheck=`(? IS NULL OR EXISTS(SELECT 1 FROM uniform_assets a JOIN uniform_asset_versions v ON v.asset_id=a.id
 WHERE a.id=? AND v.revision=? AND a.kind=? AND a.status='published' AND a.reward_only=1
 AND json_extract(v.metadata_json,'$.status')='published'))`;
const values=(r:SaveDistanceReward)=>[r.name,r.kind,r.required_distance_m,r.asset?.id??null,r.asset?.revision??null];
const assetValues=(r:SaveDistanceReward)=>[r.asset?.id??null,r.asset?.id??null,r.asset?.revision??null,r.kind];
const conflict='別の画面で変更されたか、素材が非公開です。最新の一覧を読み込んでください。';
export const adminDistanceRewardRoutes=new Hono<Env>().use('*',firebaseAuth)
 .use('*',async(c,next)=>{
   c.header('Cache-Control','private, no-store');
   const role=await c.env.DB.prepare('SELECT role FROM users WHERE id=?').bind(c.get('firebaseUser').sub).first<{role:string}>();
   if(role?.role!=='admin')return c.json({error:'管理者権限が必要です。'},403);await next();
 })
 .get('/assets',zValidator('query',uniformAssetQuerySchema),async c=>{
   // Only public version metadata is selectable here. Uploads, draft images and
   // drawing originals keep the separate recent-auth guard in uniformAssets.
   const q=c.req.valid('query'),db=c.env.DB,args:(string|number)[]=[q.kind];
   const conditions=["a.kind=?","a.reward_only=1","a.status='published'","json_extract(v.metadata_json,'$.status')='published'"];
   if(q.search){conditions.push('(instr(lower(a.name),lower(?))>0 OR instr(lower(a.description),lower(?))>0)');args.push(q.search,q.search);}
   if(q.category){conditions.push('a.category=?');args.push(q.category);}
   const from=`FROM uniform_assets a JOIN uniform_asset_versions v ON v.asset_id=a.id AND v.revision=a.revision WHERE ${conditions.join(' AND ')}`;
   const [rows,count,categories]=await Promise.all([
     db.prepare(`SELECT v.metadata_json ${from} ORDER BY a.sort_order,a.name,a.id LIMIT ? OFFSET ?`).bind(...args,Number(q.limit),(Number(q.page)-1)*Number(q.limit)).all<{metadata_json:string}>(),
     db.prepare(`SELECT COUNT(*) n ${from}`).bind(...args).first<{n:number}>(),
     db.prepare("SELECT DISTINCT category FROM uniform_assets WHERE kind=? AND reward_only=1 AND status='published' ORDER BY category").bind(q.kind).all<{category:string}>(),
   ]);
   return c.json(uniformAssetListSchema.parse({items:rows.results.map(r=>JSON.parse(r.metadata_json)),total:count?.n??0,categories:categories.results.map(r=>r.category),storage_ready:false}));
 })
 .get('/',async c=>{
   const rows=await c.env.DB.prepare(`SELECT ${distanceRewardSnapshot} reward_json FROM distance_reward_catalog r
     WHERE r.archived=0 ORDER BY r.required_distance_m,r.name,r.id`).all<{reward_json:string}>();
   return c.json(distanceRewardListSchema.parse({items:rows.results.map(r=>JSON.parse(r.reward_json))}));
 })
 .post('/',zValidator('json',saveDistanceRewardSchema),async c=>{
   const r=c.req.valid('json');if(r.revision!==0)return c.json({error:'新規報酬のバージョンが不正です。'},400);
   const id=crypto.randomUUID();
   const result=await c.env.DB.prepare(`INSERT INTO distance_reward_catalog(id,name,kind,required_distance_m,asset_id,asset_revision)
     SELECT ?,?,?,?,?,? WHERE ${admin} AND ${assetCheck}
       AND (SELECT COUNT(*) FROM distance_reward_catalog WHERE archived=0)<?`)
     .bind(id,...values(r),c.get('firebaseUser').sub,...assetValues(r),DISTANCE_REWARD_LIMIT).run();
   return result.meta.changes?c.json({id},201):c.json({error:'公開中の報酬専用素材を選んでください。有効な報酬は200件まで登録できます。'},409);
 })
 .put('/:id',zValidator('json',saveDistanceRewardSchema),async c=>{
   const id=distanceRewardIdSchema.safeParse(c.req.param('id'));if(!id.success)return c.json({error:'報酬IDが不正です。'},400);
   const r=c.req.valid('json');
   const result=await c.env.DB.prepare(`UPDATE distance_reward_catalog SET name=?,kind=?,required_distance_m=?,asset_id=?,asset_revision=?,revision=revision+1
     WHERE id=? AND revision=? AND archived=0 AND ${admin} AND ${assetCheck}`)
     .bind(...values(r),id.data,r.revision,c.get('firebaseUser').sub,...assetValues(r)).run();
   return result.meta.changes?c.json({success:true}):c.json({error:conflict},409);
 })
 .delete('/:id',zValidator('json',distanceRewardRevisionSchema),async c=>{
   const id=distanceRewardIdSchema.safeParse(c.req.param('id'));if(!id.success)return c.json({error:'報酬IDが不正です。'},400);
   const result=await c.env.DB.prepare(`UPDATE distance_reward_catalog SET archived=1,revision=revision+1
     WHERE id=? AND revision=? AND archived=0 AND ${admin}`)
     .bind(id.data,c.req.valid('json').revision,c.get('firebaseUser').sub).run();
   return result.meta.changes?c.json({success:true}):c.json({error:conflict},409);
 });
