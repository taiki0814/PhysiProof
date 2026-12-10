import type { D1Database,D1PreparedStatement } from '@cloudflare/workers-types';
import { CHEST_MAX_TRACE_POINTS, CHEST_REWARDS, chestResultSchema, managedChestRewardSchema, runFixSchema } from '@my-app/shared';
import type { ChestResult, ChestTier } from '@my-app/shared';
import { type SpotPosition } from './battleSpots';
import { chestPlacementSettings, chooseChestPositions } from './chestPlacement';
import { chestTierForTrace, type ChestPoint } from './mapChestGeometry';
import type { Prefecture } from './prefectureSpots';

const DAY = 86400000;
export function chestWeekEnd(now: number) {
  // Monday 00:00 JST, including at the exact turnover instant.
  const monday = 4 * DAY - 9 * 3600000;
  return monday + (Math.floor((now - monday) / (7 * DAY)) + 1) * 7 * DAY;
}

type ChestRow = SpotPosition & { id: string; expires_at: number };

export async function populateChestWeek(db: D1Database, region: Prefecture, expiresAt: number) {
  const settings = await chestPlacementSettings(db);
  const week = await db.prepare('SELECT placement_revision,placement_generation FROM map_chest_weeks WHERE prefecture_code=? AND expires_at=?').bind(region.code, expiresAt).first<{placement_revision:number;placement_generation:number}>();
  const existing = await db.prepare('SELECT latitude,longitude FROM map_chests WHERE prefecture_code=? AND expires_at=? AND battle_id IS NULL').bind(region.code, expiresAt).all<SpotPosition>();
  if (week?.placement_revision === settings.revision && existing.results.length) return;
  const selected = chooseChestPositions(region.code, settings.personal_count, existing.results);
  if (!existing.results.length && !selected.length) throw new Error('No bundled walking loops');
  const additions:D1PreparedStatement[]=[];
  for(let offset=0;offset<selected.length;offset+=24){
    const chunk=selected.slice(offset,offset+24);
    additions.push(db.prepare(`WITH candidates(id,latitude,longitude) AS (VALUES ${chunk.map(()=>'(?,?,?)').join(',')})
      INSERT INTO map_chests(id,prefecture_code,expires_at,latitude,longitude)
      SELECT id,?,?,latitude,longitude FROM candidates WHERE EXISTS(
        SELECT 1 FROM map_chest_weeks WHERE prefecture_code=? AND expires_at=? AND placement_generation=?)`)
      .bind(...chunk.flatMap(p=>[crypto.randomUUID(),p.latitude,p.longitude]),region.code,expiresAt,region.code,expiresAt,week?.placement_generation??0));
  }

  // A revision guard serializes the saved draw. Existing IDs/claims survive
  // supplementary placement, and reductions wait until the following week.
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO map_chest_weeks(prefecture_code, expires_at) VALUES (?, ?)').bind(region.code, expiresAt),
    ...additions,
    db.prepare(`UPDATE map_chest_weeks SET ready=1,retry_at=0,placement_revision=?,placement_generation=placement_generation+1 WHERE prefecture_code=? AND expires_at=? AND placement_generation=?`)
      .bind(settings.revision,region.code, expiresAt,week?.placement_generation??0),
  ]);
}

function readChestTrace(db: D1Database, sessionId: string, throughSequence = CHEST_MAX_TRACE_POINTS) {
  return db.prepare(`SELECT latitude, longitude, captured_at FROM running_chest_points
    WHERE session_id=? AND sequence<=? ORDER BY sequence LIMIT ?`)
    .bind(sessionId, throughSequence, CHEST_MAX_TRACE_POINTS + 1).all<ChestPoint>();
}

export async function readChestTier(db: D1Database, sessionId: string, chestId: string) {
  const [chest, trace] = await Promise.all([
    db.prepare('SELECT * FROM map_chests WHERE id=?').bind(chestId).first<ChestRow>(),
    readChestTrace(db, sessionId),
  ]);
  return chest ? chestTierForTrace(trace.results, chest) : null;
}

export async function readChestPreview(db: D1Database, sessionId: string, userId: string) {
  const active = await db.prepare(`SELECT c.latitude,c.longitude,c.expires_at,m.sequence,m.received_at_ms,m.last_fix_json
    FROM running_sessions s JOIN map_chests c ON c.id=s.chest_id
    JOIN running_motion m ON m.session_id=s.id
    WHERE s.id=? AND s.user_id=? AND s.status='active' AND c.battle_id IS s.battle_id
      AND c.expires_at>? AND m.sequence BETWEEN 0 AND ?
      AND (s.battle_id IS NULL OR EXISTS(SELECT 1 FROM team_battles b WHERE b.id=s.battle_id AND b.status='accepted'
        AND b.cancelled_at IS NULL AND julianday('now')<julianday(b.ends_at)))
      AND julianday(s.last_heartbeat_at)>=julianday('now','-90 seconds')`)
    .bind(sessionId, userId, Date.now(), CHEST_MAX_TRACE_POINTS)
    .first<SpotPosition & { expires_at: number; sequence: number; received_at_ms: number; last_fix_json: string | null }>();
  if (!active?.last_fix_json) return null;

  const parsed = runFixSchema.safeParse(JSON.parse(active.last_fix_json));
  if (!parsed.success) return null;
  const fix = parsed.data;
  const now = Date.now();
  const validUntil = Math.min(active.expires_at, active.received_at_ms + 15000, fix.captured_at_ms + 15000);
  if (validUntil <= now || fix.captured_at_ms > now + 5000 || fix.mocked || fix.accuracy_m <= 0 || fix.accuracy_m > 30) return null;

  const trace = await readChestTrace(db, sessionId, active.sequence);
  const tier = chestTierForTrace(trace.results, active, fix);
  const validForMs = validUntil - Date.now();
  return tier && validForMs > 0 ? { tier, valid_for_ms: validForMs } : null;
}

export function claimChest(db: D1Database, sessionId: string, userId: string, tier: ChestTier) {
  return db.prepare(`WITH prize AS MATERIALIZED (
    SELECT r.id, json_object('id', r.id, 'name', r.name, 'kind', r.kind, 'tier', r.tier,
      'builtin_code', r.builtin_code, 'revision', r.revision,
      'asset', json(CASE WHEN r.asset_id IS NOT NULL THEN json_object('id', r.asset_id, 'revision', r.asset_revision) END),
      'buff', NULL) AS reward_json
    FROM chest_reward_catalog r LEFT JOIN uniform_assets a ON a.id=r.asset_id
    WHERE r.archived=0 AND r.tier=? AND r.kind<>'buff'
      AND (r.asset_id IS NULL OR (a.status='published' AND a.reward_only=1))
      AND NOT EXISTS (
        SELECT 1 FROM map_chest_claims owned WHERE owned.user_id=? AND owned.reward_id=r.id
      )
    ORDER BY random() LIMIT 1
  )
    INSERT OR IGNORE INTO map_chest_claims (user_id, chest_id, session_id, tier, reward_id, reward_json)
    SELECT s.user_id, c.id, s.id, ?, prize.id, prize.reward_json
    FROM running_sessions s JOIN map_chests c ON c.id=s.chest_id
    LEFT JOIN prize ON 1=1
    WHERE s.id=? AND s.user_id=? AND s.status='completed' AND s.distance_m>0 AND c.battle_id IS s.battle_id
      AND (s.activity_mode='personal' OR EXISTS(SELECT 1 FROM team_battles b
        JOIN team_battle_participants p ON p.battle_id=b.id AND p.team_id=s.team_id AND p.invitation_status='accepted'
        JOIN team_battle_members m ON m.battle_id=b.id AND m.user_id=s.user_id AND m.team_id=s.team_id
        WHERE b.id=s.battle_id AND b.status='accepted' AND b.cancelled_at IS NULL
          AND julianday(s.started_at)>=julianday(b.starts_at) AND julianday(s.started_at)>=julianday(m.admitted_at)
          AND julianday(s.completed_at)<julianday(b.ends_at)))
      AND (julianday(s.completed_at)-2440587.5)*86400000<c.expires_at`).bind(tier, userId, tier, sessionId, userId);
}

export function claimBattleChestBuff(db:D1Database,sessionId:string,userId:string,tier:ChestTier){
  return db.prepare(`WITH prize AS MATERIALIZED (
      SELECT j.value AS reward FROM running_sessions s JOIN team_battles b ON b.id=s.battle_id,
        json_each(b.chest_rules_json,'$.buffs') j
      WHERE s.id=? AND json_extract(j.value,'$.tier')=? ORDER BY random() LIMIT 1
    ) INSERT OR IGNORE INTO battle_chest_buffs(battle_id,team_id,chest_id,session_id,reward_json,starts_at,ends_at)
    SELECT s.battle_id,s.team_id,s.chest_id,s.id,
      prize.reward,
      s.completed_at,
      strftime('%Y-%m-%dT%H:%M:%fZ',s.completed_at,'+'||json_extract(prize.reward,'$.buff.duration_minutes')||' minutes')
    FROM running_sessions s JOIN team_battles b ON b.id=s.battle_id
    JOIN map_chest_claims c ON c.session_id=s.id AND c.user_id=s.user_id JOIN prize ON 1=1
    WHERE s.id=? AND s.user_id=? AND s.status='completed' AND s.activity_mode='team'
      AND b.status='accepted' AND b.cancelled_at IS NULL AND julianday(s.completed_at)<julianday(b.ends_at)
      AND julianday('now')<julianday(b.ends_at)`).bind(sessionId,tier,sessionId,userId);
}

export function acquiredChestReward(row: { reward_id: string | null; reward_json: string | null }) {
  if (row.reward_json) return managedChestRewardSchema.parse(JSON.parse(row.reward_json));
  // Requests served by the older Worker during migration can still award a built-in.
  const builtin = CHEST_REWARDS.find(item => item.id === row.reward_id);
  return builtin ? managedChestRewardSchema.parse({ ...builtin, revision: 1,
    asset: null, buff: null, builtin_code: builtin.id }) : null;
}

export async function chestResult(db: D1Database, userId: string, sessionId: string): Promise<ChestResult | null> {
  const row = await db.prepare('SELECT tier, reward_id, reward_json FROM map_chest_claims WHERE user_id=? AND session_id=?')
    .bind(userId, sessionId).first<{ tier: string; reward_id: string | null; reward_json: string | null }>();
  if (!row) return null;
  const reward = acquiredChestReward(row);
  const buff=await db.prepare('SELECT reward_json FROM battle_chest_buffs WHERE session_id=?').bind(sessionId).first<{reward_json:string}>();
  return chestResultSchema.parse({ tier: row.tier, reward_id: row.reward_id, ...(reward ? { reward } : {}),...(buff?{battle_buff:JSON.parse(buff.reward_json)}:{}) });
}
