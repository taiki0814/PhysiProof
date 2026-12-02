import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import type { D1Database } from '@cloudflare/workers-types';
import { battleMemberDecisionSchema } from '@my-app/shared';
import { firebaseAuth } from '../middleware/auth';
import { saveBattleEndedNotifications } from '../services/battleNotifications';
import { enqueueBattleNotificationPush, drainPushNotifications, type PushNotificationEnv } from '../services/pushNotifications';

type Env = { Bindings: PushNotificationEnv; Variables: { firebaseUser: { sub: string } } };

/** Read-only eligibility. Mutation SQL repeats these checks inside its transaction. */
async function manageableTeam(db: D1Database, battleId: string, userId: string) {
  return db.prepare(`SELECT t.id FROM teams t JOIN users leader ON leader.id=t.owner_id AND leader.team_id=t.id
    JOIN team_battle_participants p ON p.team_id=t.id JOIN team_battles b ON b.id=p.battle_id
    WHERE b.id=? AND leader.id=? AND b.status='accepted' AND b.cancelled_at IS NULL
      AND p.invitation_status='accepted' AND julianday('now')<julianday(b.ends_at)`)
    .bind(battleId,userId).first<{id:string}>();
}

export const battleOperationRoutes = new Hono<Env>()
  .use('*', firebaseAuth)
  .use('*', async (c,next) => { c.header('Cache-Control','private, no-store'); await next(); })
  .post('/:id/finish', async c => {
    const userId=c.get('firebaseUser').sub, battleId=c.req.param('id'), db=c.env.DB;
    // One statement makes the server timestamp and cut-off permission check atomic.
    const result=await db.prepare(`UPDATE team_battles
      SET planned_ends_at=COALESCE(planned_ends_at,ends_at),
        ends_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        ended_early_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),ended_early_by=?
      WHERE id=? AND status='accepted' AND cancelled_at IS NULL AND ended_early_at IS NULL
        AND julianday('now')>=julianday(starts_at) AND julianday('now')<julianday(ends_at)
        AND EXISTS(SELECT 1 FROM team_battle_participants p JOIN teams t ON t.id=p.team_id
          JOIN users leader ON leader.id=t.owner_id AND leader.team_id=t.id
          WHERE p.battle_id=team_battles.id AND p.role='host' AND p.invitation_status='accepted' AND leader.id=?)`)
      .bind(userId,battleId,userId).run();
    if (!result.meta.changes) return c.json({error:'主催チームの現在のリーダーだけが、対戦中に一度だけ終了できます。'},409);
    // A notification failure must never turn a committed finish into a reported
    // failure. Cron recovers from saved battle state if this delivery is lost.
    const notify = saveBattleEndedNotifications(db, battleId)
      .then(() => enqueueBattleNotificationPush(db, battleId))
      .then(() => drainPushNotifications(c.env)).catch(() => {});
    try { c.executionCtx.waitUntil(notify); } catch { await notify; }
    return c.json({success:true as const});
  })
  .get('/:id/members', async c => {
    const db=c.env.DB, team=await manageableTeam(db,c.req.param('id'),c.get('firebaseUser').sub);
    if (!team) return c.json({error:'参加中の自チームのリーダーだけが、終了前の参加メンバーを確認できます。'},403);
    const result=await db.prepare(`SELECT u.id AS user_id,u.name,
        CASE WHEN m.user_id IS NOT NULL THEN 'active' WHEN d.decision='reject' THEN 'rejected' ELSE 'pending' END AS participation_status,
        m.admitted_at
      FROM users u LEFT JOIN team_battle_members m ON m.battle_id=? AND m.user_id=u.id AND m.team_id=u.team_id
      LEFT JOIN team_battle_member_decisions d ON d.battle_id=? AND d.user_id=u.id AND d.team_id=u.team_id
      WHERE u.team_id=? ORDER BY CASE WHEN m.user_id IS NULL THEN 0 ELSE 1 END,u.name,u.id`)
      .bind(c.req.param('id'),c.req.param('id'),team.id).all<{
        user_id:string;name:string;participation_status:'active'|'pending'|'rejected';admitted_at:string|null;
      }>();
    return c.json({success:true as const,can_manage:true,members:result.results});
  })
  .post('/:id/members', zValidator('json',battleMemberDecisionSchema), async c => {
    const db=c.env.DB, battleId=c.req.param('id'),leaderId=c.get('firebaseUser').sub;
    const team=await manageableTeam(db,battleId,leaderId);
    if (!team) return c.json({error:'参加中の自チームのリーダーだけが、終了前に途中参加を承認できます。'},403);
    const {user_id,decision}=c.req.valid('json');
    const stamp=crypto.randomUUID();
    // A temporary operation ID in the decision row binds the conditional admission
    // to exactly this decision, even when two leaders' actions race.
    const result=await db.batch([
      db.prepare(`INSERT INTO team_battle_member_decisions(battle_id,user_id,team_id,decision,decided_by,decided_at,operation_id)
        SELECT b.id,u.id,t.id,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),?
        FROM users u JOIN teams t ON t.id=u.team_id JOIN users leader ON leader.id=t.owner_id AND leader.team_id=t.id
        JOIN team_battle_participants p ON p.team_id=t.id JOIN team_battles b ON b.id=p.battle_id
        WHERE b.id=? AND u.id=? AND t.id=? AND leader.id=? AND b.status='accepted' AND b.cancelled_at IS NULL
          AND p.invitation_status='accepted' AND julianday('now')<julianday(b.ends_at)
          AND NOT EXISTS(SELECT 1 FROM team_battle_members m WHERE m.battle_id=b.id AND m.user_id=u.id)
        ON CONFLICT(battle_id,user_id) DO UPDATE SET decision=excluded.decision,team_id=excluded.team_id,
          decided_by=excluded.decided_by,decided_at=excluded.decided_at,operation_id=excluded.operation_id`)
        .bind(decision,leaderId,stamp,battleId,user_id,team.id,leaderId),
      db.prepare(`INSERT OR IGNORE INTO team_battle_members(battle_id,user_id,team_id,admitted_at)
        SELECT battle_id,user_id,team_id,decided_at FROM team_battle_member_decisions
        WHERE battle_id=? AND user_id=? AND team_id=? AND decision='accept' AND operation_id=?`)
        .bind(battleId,user_id,team.id,stamp),
    ]);
    if (!result[0].meta.changes) return c.json({error:'参加先や対戦の状態が変わったか、このメンバーはすでに参加済みです。再読み込みしてください。'},409);
    return c.json({success:true as const});
  });
