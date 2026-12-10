import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { firebaseAuth } from '../middleware/auth';
import { canRunBattle, loadBattleMap } from '../services/battleMaps';
import type { BattleRecord } from '../services/battleMaps';
import { mapChestsSchema } from '@my-app/shared';

export const battleMapRoutes = new Hono<{ Bindings: { DB: D1Database }; Variables: { firebaseUser: { sub: string } } }>()
  .get('/:id/chests',firebaseAuth,async c=>{
    c.header('Cache-Control','private, no-store');
    const db=c.env.DB,user=c.get('firebaseUser').sub,id=c.req.param('id');
    const battle=await db.prepare(`SELECT b.ends_at,b.prefecture_name FROM team_battles b WHERE b.id=? AND b.map_rules_version=1
      AND (EXISTS(SELECT 1 FROM team_battle_participants p JOIN users u ON u.team_id=p.team_id WHERE p.battle_id=b.id AND u.id=?)
        OR EXISTS(SELECT 1 FROM team_battle_members m WHERE m.battle_id=b.id AND m.user_id=?))
      AND NOT EXISTS(SELECT 1 FROM team_battle_hidden_history h WHERE h.battle_id=b.id AND h.user_id=?)`).bind(id,user,user,user).first<{ends_at:string;prefecture_name:string|null}>();
    if(!battle)return c.json({error:'対戦マップが見つかりません。'},404);
    const rows=await db.prepare(`SELECT c.id,c.latitude,c.longitude,EXISTS(SELECT 1 FROM map_chest_claims r WHERE r.chest_id=c.id AND r.user_id=?) AS claimed
      FROM map_chests c WHERE c.battle_id=? ORDER BY c.id LIMIT 128`).bind(user,id).all<{id:string;latitude:number;longitude:number;claimed:number}>();
    return c.json(mapChestsSchema.parse({prefecture:battle.prefecture_name??'対戦マップ',expires_at:Date.parse(battle.ends_at),chests:rows.results.map(row=>({...row,claimed:!!row.claimed}))}));
  })
  .get('/:id', firebaseAuth, async c => {
    const db = c.env.DB, userId = c.get('firebaseUser').sub;
    const battle = await db.prepare(`SELECT b.* FROM team_battles b WHERE b.id = ? AND b.map_rules_version = 1
      AND (EXISTS (SELECT 1 FROM team_battle_participants p JOIN users u ON u.team_id = p.team_id WHERE p.battle_id = b.id AND u.id = ?)
        OR EXISTS (SELECT 1 FROM team_battle_members m WHERE m.battle_id = b.id AND m.user_id = ?))
      AND NOT EXISTS (SELECT 1 FROM team_battle_hidden_history h WHERE h.battle_id = b.id AND h.user_id = ?)`).bind(c.req.param('id'), userId, userId, userId).first<BattleRecord>();
    if (!battle) return c.json({ error: '対戦マップが見つかりません。' }, 404);
    try {
      const data = await loadBattleMap(db, battle);
      const user = await db.prepare(`SELECT u.team_id,t.owner_id,p.role FROM users u LEFT JOIN teams t ON t.id=u.team_id
        LEFT JOIN team_battle_participants p ON p.team_id=u.team_id AND p.battle_id=? WHERE u.id=?`)
        .bind(battle.id,userId).first<{team_id:string|null;owner_id:string|null;role:string|null}>();
      data.battle.can_cancel = battle.created_by === userId && data.battle.display_status === 'pending';
      data.battle.can_finish=user?.owner_id===userId&&user.role==='host'&&data.battle.display_status==='active';
      data.battle.can_manage_late_members=user?.owner_id===userId&&(data.battle.display_status==='active'||data.battle.display_status==='scheduled');
      return c.json({ success: true as const, ...data, can_run: !!user?.team_id && await canRunBattle(db, battle.id, userId, user.team_id) });
    } catch (error) {
      console.error('Battle map read failed', error);
      return c.json({ error: '対戦マップを読み込めませんでした。時間をおいて再試行してください。' }, 500);
    }
  });
