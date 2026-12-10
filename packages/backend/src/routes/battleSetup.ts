import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import type { D1Database } from '@cloudflare/workers-types';
import { battleChestOptionsSchema, chestPlacementSettingsSchema, opponentSearchSchema, opponentSearchResultSchema } from '@my-app/shared';
import { firebaseAuth } from '../middleware/auth';
import { chestPlacementSettings } from '../services/chestPlacement';
import { prepareBattleRegionSchema } from '@my-app/shared';
import { locatePrefecture } from '../services/prefectureSpots';
import { SpotPlacementError } from '../services/battleSpots';
import { chestCandidates } from '../data/chestCandidates';

type Env = { Bindings: { DB: D1Database }; Variables: { firebaseUser: { sub: string } } };
export async function availableBattleBuffs(db: D1Database) {
  const rows = await db.prepare(`SELECT id,name,tier,revision,boost_percent,duration_minutes FROM chest_reward_catalog WHERE archived=0 AND kind='buff' ORDER BY tier,name,id LIMIT 200`).all<{id:string;name:string;tier:string;revision:number;boost_percent:number;duration_minutes:number}>();
  return rows.results.map(row => ({id:row.id,name:row.name,tier:row.tier,revision:row.revision,kind:'buff' as const,builtin_code:null,asset:null,buff:{boost_percent:row.boost_percent,duration_minutes:row.duration_minutes}}));
}
export const battleSetupRoutes = new Hono<Env>()
  .get('/battle-options',firebaseAuth,async c=>{c.header('Cache-Control','private, no-store');return c.json(battleChestOptionsSchema.parse({settings:await chestPlacementSettings(c.env.DB),buffs:await availableBattleBuffs(c.env.DB)}));})
  .post('/chest-region',firebaseAuth,zValidator('json',prepareBattleRegionSchema),async c=>{
    c.header('Cache-Control','private, no-store');
    const user=c.get('firebaseUser').sub;
    if(!await c.env.DB.prepare('SELECT t.id FROM teams t JOIN users u ON u.team_id=t.id WHERE u.id=? AND t.owner_id=?').bind(user,user).first())return c.json({error:'主催リーダーのみ確認できます。'},403);
    try{const p=c.req.valid('json'),region=locatePrefecture(p.latitude,p.longitude,p.located_at);
      return c.json({success:true as const,prefecture_code:region.code,prefecture_name:region.name,candidate_count:chestCandidates[region.code]?.length??0});
    }catch(error){return c.json({error:error instanceof SpotPlacementError?error.message:'都道府県を確認できません。'},400);}
  })
  .get('/opponents',firebaseAuth,zValidator('query',opponentSearchSchema),async c=>{
    c.header('Cache-Control','private, no-store');
    const {q,friends_only,offset}=c.req.valid('query'),user=c.get('firebaseUser').sub;
    const rows=await c.env.DB.prepare(`SELECT t.id,t.name,EXISTS(
      SELECT 1 FROM users f JOIN friends a ON a.friend_id=f.id AND a.user_id=?
      JOIN friends b ON b.user_id=f.id AND b.friend_id=? WHERE f.team_id=t.id) AS has_friend
      FROM teams t WHERE t.id IS NOT (SELECT team_id FROM users WHERE id=?)
        AND instr(lower(t.name),lower(?))>0
        AND (?=0 OR EXISTS(SELECT 1 FROM users f JOIN friends a ON a.friend_id=f.id AND a.user_id=?
          JOIN friends b ON b.user_id=f.id AND b.friend_id=? WHERE f.team_id=t.id))
      ORDER BY t.name,t.id LIMIT 31 OFFSET ?`).bind(user,user,user,q,Number(friends_only==='true'),user,user,offset).all<{id:string;name:string;has_friend:number}>();
    return c.json(opponentSearchResultSchema.parse({teams:rows.results.slice(0,30).map(r=>({...r,has_friend:!!r.has_friend})),has_more:rows.results.length>30}));
  });
export const adminChestPlacementRoutes=new Hono<Env>()
  .use('*',firebaseAuth)
  .use('*',async(c,next)=>{c.header('Cache-Control','private, no-store');if(!await c.env.DB.prepare("SELECT 1 FROM users WHERE id=? AND role='admin'").bind(c.get('firebaseUser').sub).first())return c.json({error:'管理者権限が必要です。'},403);await next();})
  .get('/',async c=>c.json(await chestPlacementSettings(c.env.DB)))
  .put('/',zValidator('json',chestPlacementSettingsSchema),async c=>{
    const data=c.req.valid('json');
    const result=await c.env.DB.prepare(`UPDATE chest_placement_settings SET personal_count=?,battle_count=?,revision=revision+1 WHERE id=1 AND revision=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin')`).bind(data.personal_count,data.battle_count,data.revision,c.get('firebaseUser').sub).run();
    return result.meta.changes?c.json(await chestPlacementSettings(c.env.DB)):c.json({error:'別画面で変更されています。再読み込みしてください。'},409);
  });
