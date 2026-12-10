import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';

/**
 * Append after the battle and participant inserts in the authorized creation batch.
 * Preparing these statements never delivers a notification. Recipients and pending
 * invitations are checked when the same transaction executes, not before it.
 */
export function battleInvitationNotificationStatements(
  db: D1Database,
  battleId: string,
  hostTeamName: string,
  opponentTeamIds: readonly string[],
): D1PreparedStatement[] {
  const teams=[...new Set(opponentTeamIds)],statements:D1PreparedStatement[]=[];
  for(let offset=0;offset<teams.length;offset+=30){
    const chunk=teams.slice(offset,offset+30);
    statements.push(db.prepare(`
    WITH invited(team_id,notice_id) AS (VALUES ${chunk.map(()=>'(?,?)').join(',')})
    INSERT INTO notifications (id, user_id, title, message, type, battle_id)
    SELECT invited.notice_id, leader.id, ?, ?, 'battle_invitation', battle.id
    FROM team_battle_participants participant
    JOIN team_battles battle ON battle.id = participant.battle_id
    JOIN teams team ON team.id = participant.team_id
    JOIN users leader ON leader.id = team.owner_id AND leader.team_id = team.id
    JOIN invited ON invited.team_id=participant.team_id
    WHERE battle.id = ?
      AND participant.role = 'opponent' AND participant.invitation_status = 'pending'
      AND battle.status = 'pending' AND battle.cancelled_at IS NULL
      AND julianday(battle.starts_at) > julianday(CURRENT_TIMESTAMP)
      AND team.id <> battle.team_a_id AND leader.id <> battle.created_by
    ON CONFLICT (battle_id, user_id) WHERE type = 'battle_invitation' DO NOTHING
  `).bind(
    ...chunk.flatMap(teamId=>[teamId,crypto.randomUUID()]),
    'チーム対戦の申し込み',
    `「${hostTeamName}」からチーム対戦の申し込みが届きました。対戦内容を確認して、承認または辞退してください。`,
    battleId,
  ));
  }
  return statements;
}

export type BattleEndedNotificationResult = { saved: number; failed: boolean };

/** Call only after a finish commits, or from cron. This never changes the battle
 * or throws an error back into a successful finish response. Frozen members keep
 * access after leaving a team; a current leader must still lead an accepted team.
 * Cron catches the last day's completions, at most 200 new recipients per call.
 * A supplied ID restricts the helper to that completed battle.
 */
export async function saveBattleEndedNotifications(
  db: D1Database,
  battleId?: string,
): Promise<BattleEndedNotificationResult> {
  try {
    const statement = db.prepare(`
      WITH recipients AS (
        SELECT roster.battle_id, roster.user_id
        FROM team_battle_members roster
        JOIN team_battle_participants participant
          ON participant.battle_id=roster.battle_id AND participant.team_id=roster.team_id
        JOIN users member ON member.id=roster.user_id
        WHERE participant.invitation_status='accepted'
        UNION
        SELECT participant.battle_id, leader.id
        FROM team_battle_participants participant
        JOIN teams team ON team.id=participant.team_id
        JOIN users leader ON leader.id=team.owner_id AND leader.team_id=team.id
        WHERE participant.invitation_status='accepted'
      )
      INSERT INTO notifications(id,user_id,title,message,type,battle_id)
      SELECT
        lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
        substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',(random() & 3)+1,1) ||
        substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6))),
        recipient.user_id, ?, ?, 'battle_ended', battle.id
      FROM recipients recipient JOIN team_battles battle ON battle.id=recipient.battle_id
      WHERE battle.status='accepted' AND battle.cancelled_at IS NULL
        AND julianday(battle.starts_at)<=julianday('now')
        AND julianday(battle.ends_at)<=julianday('now')
        ${battleId === undefined ? "AND julianday(battle.ends_at)>julianday('now','-1 day')" : 'AND battle.id=?'}
        AND NOT EXISTS (SELECT 1 FROM notifications notice
          WHERE notice.battle_id=battle.id AND notice.user_id=recipient.user_id AND notice.type='battle_ended')
      ORDER BY julianday(battle.ends_at),battle.id,recipient.user_id LIMIT 200
      ON CONFLICT(battle_id,user_id) WHERE type='battle_ended' DO NOTHING
    `);
    // SQLite generates a distinct v4 UUID for each selected non-secret event ID.
    const values = ['チーム対戦の終了', 'チーム対戦が終了しました。チーム画面から結果を確認してください。'];
    if (battleId !== undefined) values.push(battleId);
    const saved = await statement.bind(...values).run();
    return { saved: saved.meta.changes, failed: false };
  } catch {
    // The next cron retries from committed battle state. Never log DB exceptions.
    return { saved: 0, failed: true };
  }
}
