import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { area } from '@turf/area';
import { polygon } from '@turf/helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { battleMemberListSchema, teamBattleSummarySchema } from '@my-app/shared';
import app from './index';
import { sharedCaptureStatement } from './services/battleMaps';

let DatabaseSync: typeof import('node:sqlite').DatabaseSync | undefined;
try { DatabaseSync = createRequire(import.meta.url)('node:sqlite').DatabaseSync; }
catch (error) {
  if (!['ERR_UNKNOWN_BUILTIN_MODULE', 'MODULE_NOT_FOUND'].includes((error as { code: string }).code)) throw error;
}
const sqliteSuite = DatabaseSync ? describe : describe.skip;
const ids = {
  host: randomUUID(), opponent: randomUUID(), outside: randomUUID(), member: randomUUID(),
  lateA: randomUUID(), lateB: randomUUID(), replacement: randomUUID(), admin: randomUUID(),
  teamA: randomUUID(), teamB: randomUUID(), teamC: randomUUID(),
};
const footprint = polygon([[[139, 35], [139.001, 35], [139.001, 35.001], [139, 35.001], [139, 35]]]);
const geometry = JSON.stringify(footprint.geometry);
const iso = (ms: number) => new Date(ms).toISOString();

class Fixture {
  readonly sqlite = new DatabaseSync!(':memory:');
  readonly db: D1Database;
  beforeBatch: (() => void) | undefined;

  constructor() {
    this.sqlite.exec('PRAGMA foreign_keys=ON');
    const directory = new URL('../migrations/', import.meta.url);
    for (const file of readdirSync(directory).filter(file => /^\d{4}.*\.sql$/.test(file)).sort()) {
      this.sqlite.exec(readFileSync(new URL(file, directory), 'utf8'));
    }
    // Every statement executes in SQLite, including permission subqueries, real
    // migration triggers and transaction rollback. There are no SQL result mocks.
    const prepare = (query: string, values: SQLInputValue[] = []) => {
      const execute = () => {
        const result = this.sqlite.prepare(query).run(...values);
        return { success: true, results: [], meta: { changes: Number(result.changes) } };
      };
      return {
        bind: (...args: SQLInputValue[]) => prepare(query, args),
        first: async (column?: string) => {
          const row = this.sqlite.prepare(query).get(...values);
          return row ? column ? row[column] : { ...row } : null;
        },
        all: async () => ({ success: true, results: this.rows(query, ...values), meta: { changes: 0 } }),
        run: async () => execute(), execute,
      };
    };
    this.db = {
      prepare,
      batch: async (statements: ReturnType<typeof prepare>[]) => {
        const hook = this.beforeBatch; this.beforeBatch = undefined; hook?.();
        this.sqlite.exec('BEGIN IMMEDIATE');
        try {
          const result = statements.map(statement => statement.execute());
          this.sqlite.exec('COMMIT');
          return result;
        } catch (error) { this.sqlite.exec('ROLLBACK'); throw error; }
      },
    } as unknown as D1Database;
    for (const name of ['host', 'opponent', 'outside', 'member', 'lateA', 'lateB', 'replacement', 'admin'] as const) {
      this.run('INSERT INTO users(id,login_id,password_hash,name,role) VALUES(?,?,?,?,?)',
        ids[name], `fixture-${name}`, 'fixture-only', `Fixture ${name}`, name === 'admin' ? 'admin' : 'user');
    }
    for (const [team, owner] of [[ids.teamA, ids.host], [ids.teamB, ids.opponent], [ids.teamC, ids.outside]]) {
      this.run('INSERT INTO teams(id,name,owner_id) VALUES(?,?,?)', team, `Fixture ${team}`, owner);
      this.run('UPDATE users SET team_id=? WHERE id=?', team, owner);
    }
    for (const user of [ids.member, ids.lateA, ids.replacement]) this.run('UPDATE users SET team_id=? WHERE id=?', ids.teamA, user);
    this.run('UPDATE users SET team_id=? WHERE id=?', ids.teamB, ids.lateB);
  }
  run(sql: string, ...values: SQLInputValue[]) { return this.sqlite.prepare(sql).run(...values); }
  rows(sql: string, ...values: SQLInputValue[]) { return this.sqlite.prepare(sql).all(...values).map(row => ({ ...row })); }
  row(sql: string, ...values: SQLInputValue[]) { return this.rows(sql, ...values)[0]; }
  clock() { return String(this.row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now') AS now").now); }
  now() { return Date.parse(this.clock()); }
  battle({ mapRules = 1, scheduled = false, status = 'accepted' }: { mapRules?: 0 | 1; scheduled?: boolean; status?: 'accepted' | 'pending' | 'rejected' } = {}) {
    const id = randomUUID(), now = this.now();
    this.run(`INSERT INTO team_battles(id,team_a_id,team_b_id,created_by,starts_at,ends_at,status,
      scoring_version,map_rules_version,map_mode,distance_points_per_km,territory_points_per_1000_sqm,
      holding_points_per_1000_sqm_full_period,spot_capture_points,spots_enabled)
      VALUES(?,?,?,?,?,?,?,2,?,'shared',2,3,4,.2,1)`,
      id, ids.teamA, ids.teamB, ids.host, iso(now + (scheduled ? 3600_000 : -3600_000)), iso(now + 7200_000), status, mapRules);
    for (const [team, role] of [[ids.teamA, 'host'], [ids.teamB, 'opponent']]) {
      this.run("INSERT INTO team_battle_participants(battle_id,team_id,role,invitation_status) VALUES(?,?,?,'accepted')", id, team, role);
    }
    for (const [user, team] of [[ids.host, ids.teamA], [ids.member, ids.teamA], [ids.opponent, ids.teamB]]) {
      this.run('INSERT INTO team_battle_members(battle_id,user_id,team_id) VALUES(?,?,?)', id, user, team);
    }
    this.run('INSERT INTO battle_spots(id,battle_id,latitude,longitude) VALUES(?,?,35.0005,139.0005)', randomUUID(), id);
    return id;
  }
  async request(path: string, user: string | null = ids.host, method = 'GET', body?: unknown) {
    return app.request(`/api${path}`, {
      method, headers: { ...(user ? { Authorization: `Bearer test-token:${user}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, { DB: this.db, AUTH_TEST_MODE: 'isolated-fixture' } as unknown as Parameters<typeof app.request>[2]);
  }
  finish(battle: string, user: string | null = ids.host) { return this.request(`/teams/battles/${battle}/finish`, user, 'POST'); }
  decision(battle: string, user = ids.lateA, decision: 'accept' | 'reject' = 'accept', leader = ids.host) {
    return this.request(`/teams/battles/${battle}/members`, leader, 'POST', { user_id: user, decision });
  }
  async members(battle: string, user = ids.host) {
    const response = await this.request(`/teams/battles/${battle}/members`, user);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    return battleMemberListSchema.parse(await response.json());
  }
  async summary(battle: string) {
    const response = await this.request('/teams/battles');
    expect(response.status).toBe(200);
    const data = await response.json() as { battles: unknown[] };
    return data.battles.map(row => teamBattleSummarySchema.parse(row)).find(row => row.id === battle)!;
  }
  session(user: string, team: string, battle: string | null, startedAt: string) {
    const session = randomUUID();
    this.run("INSERT INTO running_sessions(id,user_id,activity_mode,team_id,battle_id,started_at) VALUES(?,?,'team',?,?,?)", session, user, team, battle, startedAt);
    return session;
  }
  complete(session: string, user = ids.host) {
    return this.request(`/running/sessions/${session}/complete`, user, 'POST', { distance_m: 400, duration_sec: 120 });
  }
  territory(user = ids.host, team = ids.teamA, sqm = area(footprint)) {
    const id = randomUUID();
    this.run(`INSERT INTO territories(id,user_id,team_id,latitude,longitude,area_polygon,geometry_json,area_sqm)
      VALUES(?,?,?,35,139,?,?,?)`, id, user, team, '[[35,139],[35,139.001],[35.001,139.001],[35.001,139]]', geometry, sqm);
    return id;
  }
}

sqliteSuite('battle operations: real SQLite migrations, permissions and scoring cutoffs', () => {
  let f: Fixture;
  beforeEach(() => {
    f = new Fixture();
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Network forbidden: synthetic SQLite fixture only'); }));
  });
  afterEach(() => {
    expect(fetch).not.toHaveBeenCalled();
    expect(f.rows('PRAGMA foreign_key_check')).toEqual([]);
    f.sqlite.close(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  });

  it('uses the authoritative UTC clock, preserves the original plan, and finishes exactly once without a JSON body', async () => {
    const battle = f.battle(), original = f.row('SELECT * FROM team_battles WHERE id=?', battle);
    const before = f.clock(), response = await f.finish(battle), after = f.clock();
    expect(response.status).toBe(200); expect(await response.json()).toEqual({ success: true });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const finished = f.row('SELECT * FROM team_battles WHERE id=?', battle);
    expect(finished).toMatchObject({ status: 'accepted', planned_ends_at: original.ends_at, ended_early_by: ids.host });
    expect(finished.ends_at).toBe(finished.ended_early_at);
    expect(String(finished.ends_at)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Date.parse(String(finished.ends_at))).toBeGreaterThanOrEqual(Date.parse(before));
    expect(Date.parse(String(finished.ends_at))).toBeLessThanOrEqual(Date.parse(after));
    expect((await f.finish(battle)).status).toBe(409);
    expect(f.row('SELECT * FROM team_battles WHERE id=?', battle)).toEqual(finished);
  });

  it.each([ids.opponent, ids.member, ids.outside, ids.admin])('denies a non-host-leader without changing the battle (%s)', async user => {
    const battle = f.battle(), before = f.row('SELECT * FROM team_battles WHERE id=?', battle);
    expect((await f.finish(battle, user)).status).toBe(409);
    expect(f.row('SELECT * FROM team_battles WHERE id=?', battle)).toEqual(before);
  });

  it('authorizes the current host leader, rather than the original creator or an owner who left the team', async () => {
    const battle = f.battle();
    f.run('UPDATE teams SET owner_id=? WHERE id=?', ids.replacement, ids.teamA);
    expect((await f.finish(battle, ids.host)).status).toBe(409);
    f.run('UPDATE users SET team_id=? WHERE id=?', ids.teamC, ids.replacement);
    expect((await f.finish(battle, ids.replacement)).status).toBe(409);
    f.run('UPDATE users SET team_id=? WHERE id=?', ids.teamA, ids.replacement);
    expect((await f.finish(battle, ids.replacement)).status).toBe(200);
    expect(f.row('SELECT ended_early_by FROM team_battles WHERE id=?', battle).ended_early_by).toBe(ids.replacement);
  });

  it.each(['scheduled', 'ended', 'pending', 'rejected', 'cancelled', 'host-not-accepted'] as const)('does not finish a %s battle', async state => {
    const battle = f.battle({ scheduled: state === 'scheduled', status: state === 'pending' || state === 'rejected' ? state : 'accepted' });
    if (state === 'ended') f.run('UPDATE team_battles SET ends_at=? WHERE id=?', iso(f.now() - 1000), battle);
    if (state === 'cancelled') f.run('UPDATE team_battles SET cancelled_at=CURRENT_TIMESTAMP WHERE id=?', battle);
    if (state === 'host-not-accepted') f.run("UPDATE team_battle_participants SET invitation_status='pending' WHERE battle_id=? AND team_id=?", battle, ids.teamA);
    const before = f.row('SELECT * FROM team_battles WHERE id=?', battle);
    expect((await f.finish(battle)).status).toBe(409);
    expect(f.row('SELECT * FROM team_battles WHERE id=?', battle)).toEqual(before);
  });

  it('retains an already recorded original end rather than replacing the holding normalization period', async () => {
    const battle = f.battle(), originalEnd = iso(f.now() + 86_400_000);
    f.run('UPDATE team_battles SET planned_ends_at=? WHERE id=?', originalEnd, battle);
    expect((await f.finish(battle)).status).toBe(200);
    expect(f.row('SELECT planned_ends_at FROM team_battles WHERE id=?', battle).planned_ends_at).toBe(originalEnd);
  });

  it('settles mapped territory and holding at the actual cutoff using the original scheduled duration', async () => {
    const battle = f.battle(), before = f.row('SELECT starts_at,ends_at FROM team_battles WHERE id=?', battle);
    f.territory();
    // Synthetic historical ownership; its production trigger first emitted the event.
    f.run('UPDATE battle_map_events SET recorded_at=? WHERE battle_id=?', before.starts_at, battle);
    expect((await f.finish(battle)).status).toBe(200);
    const finished = await f.summary(battle), score = finished.participants.find(p => p.team_id === ids.teamA)!;
    const elapsed = Date.parse(finished.ends_at) - Date.parse(finished.starts_at);
    const planned = Date.parse(String(before.ends_at)) - Date.parse(finished.starts_at);
    expect(finished).toMatchObject({ display_status: 'completed', can_finish: false, can_manage_late_members: false, planned_ends_at: before.ends_at, ended_early_at: finished.ends_at });
    expect(score.territory_delta_sqm).toBeCloseTo(area(footprint), 6);
    expect(score.holding_area_sqm_seconds).toBeCloseTo(area(footprint) * elapsed / 1000, 6);
    expect(score.holding_points).toBeCloseTo(area(footprint) / 1000 * 4 * elapsed / planned, 8);
    expect(score.holding_points).toBeLessThan(area(footprint) / 1000 * 4);
    f.territory(ids.outside, ids.teamC);
    expect((await f.summary(battle)).participants).toEqual(finished.participants);
  });

  it.each(['precise-trigger', 'historical-seconds'] as const)('freezes legacy scoring and completed status immediately inside the actual finish second (%s)', async timestampForm => {
    const battle = f.battle({ mapRules: 0 });
    const original = f.row('SELECT starts_at,ends_at FROM team_battles WHERE id=?', battle);
    if (timestampForm === 'precise-trigger') {
      f.territory(ids.host, ids.teamA, 1000);
    } else {
      // Saved pre0047 rows remain second-precision UTC. Seed that historical
      // shape explicitly; new production trigger timestamps must stay untouched.
      f.run(`INSERT INTO team_battle_area_events(battle_id,team_id,territory_id,area_delta_sqm,recorded_at)
        VALUES(?,?,?,1000,datetime('now','-1 minute'))`, battle, ids.teamA, randomUUID());
    }
    const recordedAt = String(f.row('SELECT recorded_at FROM team_battle_area_events WHERE battle_id=?', battle).recorded_at);
    expect(recordedAt).toMatch(timestampForm === 'precise-trigger' ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/ : /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    const recordedMs = Date.parse(recordedAt.includes('T') ? recordedAt : recordedAt.replace(' ', 'T') + 'Z');
    // The existing holding integrator groups deltas within each server second.
    const captureAt = Math.max(Date.parse(String(original.starts_at)), Math.floor(recordedMs / 1000) * 1000);
    expect((await f.finish(battle)).status).toBe(200);
    const cutoff = String(f.row('SELECT ends_at FROM team_battles WHERE id=?', battle).ends_at);
    // Keep only the legacy seconds clock in the finish second. strftime('now')
    // remains real and precise. This deterministically exercises the within-second
    // read race without a sleep, a query mock, or a client-chosen finish time.
    const legacySecond = cutoff.slice(0, 19).replace('T', ' ');
    f.sqlite.function('current_timestamp', () => legacySecond);
    const finished = await f.summary(battle), score = finished.participants.find(p => p.team_id === ids.teamA)!;
    const heldMs = recordedMs < Date.parse(cutoff) ? Date.parse(cutoff) - captureAt : 0;
    expect.soft(finished.display_status).toBe('completed');
    expect.soft(score.holding_area_sqm_seconds).toBeCloseTo(heldMs, 6);
    expect.soft(score.holding_points).toBeCloseTo(4 * heldMs / (Date.parse(String(original.ends_at)) - Date.parse(String(original.starts_at))), 8);
    f.sqlite.function('current_timestamp', () => iso(Date.parse(cutoff) + 60_000).slice(0, 19).replace('T', ' '));
    expect((await f.summary(battle)).participants).toEqual(finished.participants);
  });

  it('excludes post-cutoff legacy trigger writes even when their seconds timestamp sorts before the millisecond cutoff', async () => {
    const battle = f.battle({ mapRules: 0 });
    expect((await f.finish(battle)).status).toBe(200);
    const cutoff = String(f.row('SELECT ends_at FROM team_battles WHERE id=?', battle).ends_at);
    // Model a later ownership write in the same server second using SQLite's
    // actual legacy CURRENT_TIMESTAMP precision. The modern clock stays real.
    f.sqlite.function('current_timestamp', () => cutoff.slice(0, 19).replace('T', ' '));
    const territory = f.territory(ids.host, ids.teamA, 5000);
    expect(f.row('SELECT area_sqm FROM territories WHERE id=?', territory).area_sqm).toBe(5000);
    f.run('UPDATE territories SET area_sqm=7500 WHERE id=?', territory);
    expect(f.row('SELECT area_sqm FROM territories WHERE id=?', territory).area_sqm).toBe(7500);
    f.run('DELETE FROM territories WHERE id=?', territory);
    expect(f.rows('SELECT * FROM team_battle_area_events WHERE battle_id=?', battle)).toEqual([]);
    f.sqlite.function('current_timestamp', () => iso(Date.parse(cutoff) + 60_000).slice(0, 19).replace('T', ' '));
    expect((await f.summary(battle)).participants.find(p => p.team_id === ids.teamA)).toMatchObject({ territory_delta_sqm: 0, holding_points: 0, score: 0 });
  });

  it('allows both accepted teams to manage their own scheduled roster, while refusing battle runs before start', async () => {
    const battle = f.battle({ scheduled: true });
    for (const [leader, candidate, team] of [[ids.host, ids.lateA, ids.teamA], [ids.opponent, ids.lateB, ids.teamB]]) {
      const list = await f.members(battle, leader);
      expect(list.can_manage).toBe(true); expect(list.members.some(m => m.user_id === candidate && m.participation_status === 'pending')).toBe(true);
      const before = f.clock(); expect((await f.decision(battle, candidate, 'accept', leader)).status).toBe(200); const after = f.clock();
      const admission = f.row('SELECT * FROM team_battle_members WHERE battle_id=? AND user_id=?', battle, candidate);
      const decision = f.row('SELECT * FROM team_battle_member_decisions WHERE battle_id=? AND user_id=?', battle, candidate);
      expect(admission).toMatchObject({ team_id: team, admitted_at: decision.decided_at });
      expect(Date.parse(String(admission.admitted_at))).toBeGreaterThanOrEqual(Date.parse(before));
      expect(Date.parse(String(admission.admitted_at))).toBeLessThanOrEqual(Date.parse(after));
      expect((await f.request('/running/sessions', candidate, 'POST', { activity_mode: 'team', battle_id: battle })).status).toBe(409);
      expect((await f.members(battle, leader)).members.find(m => m.user_id === candidate)).toMatchObject({ participation_status: 'active', admitted_at: admission.admitted_at });
    }
  });

  it('keeps rejection out of the roster, permits a later approval, and cannot revoke or refresh an admitted member', async () => {
    const battle = f.battle();
    expect((await f.decision(battle, ids.lateA, 'reject')).status).toBe(200);
    expect(f.rows('SELECT * FROM team_battle_members WHERE battle_id=? AND user_id=?', battle, ids.lateA)).toEqual([]);
    expect((await f.members(battle)).members.find(m => m.user_id === ids.lateA)).toMatchObject({ participation_status: 'rejected', admitted_at: null });
    expect((await f.decision(battle)).status).toBe(200);
    const roster = f.row('SELECT * FROM team_battle_members WHERE battle_id=? AND user_id=?', battle, ids.lateA);
    for (const decision of ['accept', 'reject'] as const) expect((await f.decision(battle, ids.lateA, decision)).status).toBe(409);
    expect(f.row('SELECT * FROM team_battle_members WHERE battle_id=? AND user_id=?', battle, ids.lateA)).toEqual(roster);
    expect(f.row('SELECT team_id FROM users WHERE id=?', ids.lateA).team_id).toBe(ids.teamA);
  });

  it('rejects cross-team decisions and hides the other team roster even from the host', async () => {
    const battle = f.battle(), own = await f.members(battle);
    expect(own.members.some(member => member.user_id === ids.lateB)).toBe(false);
    expect((await f.decision(battle, ids.lateB)).status).toBe(409);
    expect((await f.decision(battle, ids.lateA, 'accept', ids.opponent)).status).toBe(409);
    for (const user of [ids.member, ids.outside, ids.admin]) {
      expect((await f.request(`/teams/battles/${battle}/members`, user)).status).toBe(403);
      expect((await f.decision(battle, ids.lateA, 'accept', user)).status).toBe(403);
    }
    expect(f.rows('SELECT * FROM team_battle_member_decisions WHERE battle_id=?', battle)).toEqual([]);
  });

  it.each(['ended', 'cancelled', 'pending', 'participant-pending', 'departed-leader'] as const)('blocks admission for %s state', async state => {
    const battle = f.battle({ status: state === 'pending' ? 'pending' : 'accepted' });
    if (state === 'ended') f.run('UPDATE team_battles SET ends_at=? WHERE id=?', iso(f.now() - 1000), battle);
    if (state === 'cancelled') f.run('UPDATE team_battles SET cancelled_at=CURRENT_TIMESTAMP WHERE id=?', battle);
    if (state === 'participant-pending') f.run("UPDATE team_battle_participants SET invitation_status='pending' WHERE battle_id=? AND team_id=?", battle, ids.teamA);
    if (state === 'departed-leader') f.run('UPDATE users SET team_id=? WHERE id=?', ids.teamC, ids.host);
    expect((await f.request(`/teams/battles/${battle}/members`)).status).toBe(403);
    expect((await f.decision(battle)).status).toBe(403);
    expect(f.rows('SELECT * FROM team_battle_member_decisions WHERE battle_id=?', battle)).toEqual([]);
  });

  it.each(['team-transfer', 'leader-transfer', 'battle-ended'] as const)('rechecks %s inside the admission transaction after its eligibility read', async change => {
    const battle = f.battle();
    f.beforeBatch = () => {
      if (change === 'team-transfer') f.run('UPDATE users SET team_id=? WHERE id=?', ids.teamB, ids.lateA);
      if (change === 'leader-transfer') f.run('UPDATE teams SET owner_id=? WHERE id=?', ids.replacement, ids.teamA);
      if (change === 'battle-ended') f.run('UPDATE team_battles SET ends_at=? WHERE id=?', iso(f.now() - 1000), battle);
    };
    expect((await f.decision(battle)).status).toBe(409);
    expect(f.rows('SELECT * FROM team_battle_member_decisions WHERE battle_id=?', battle)).toEqual([]);
    expect(f.rows('SELECT * FROM team_battle_members WHERE battle_id=? AND user_id=?', battle, ids.lateA)).toEqual([]);
  });

  it('rolls the decision back when SQLite rejects its roster insert', async () => {
    const battle = f.battle();
    f.sqlite.exec(`CREATE TRIGGER fail_fixture_admission BEFORE INSERT ON team_battle_members
      WHEN NEW.user_id='${ids.lateA}' BEGIN SELECT RAISE(ABORT,'synthetic admission storage failure'); END`);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await f.decision(battle)).status).toBe(500);
    expect(f.rows('SELECT * FROM team_battle_member_decisions WHERE battle_id=?', battle)).toEqual([]);
    expect(f.rows('SELECT * FROM team_battle_members WHERE battle_id=? AND user_id=?', battle, ids.lateA)).toEqual([]);
  });

  it('returns every current-team candidate without truncating late users and keeps other teams private', async () => {
    const battle = f.battle();
    for (let i = 0; i < 205; i++) {
      const user = randomUUID();
      f.run('INSERT INTO users(id,login_id,password_hash,name,team_id) VALUES(?,?,?,?,?)', user, user, 'fixture-only', `ZZ candidate ${String(i).padStart(3, '0')}`, ids.teamA);
    }
    const result = await f.members(battle);
    expect(result.members).toHaveLength(209);
    expect(new Set(result.members.map(member => member.user_id)).size).toBe(209);
    expect(result.members.map(member => member.user_id).sort()).toEqual(f.rows('SELECT id FROM users WHERE team_id=?', ids.teamA).map(row => String(row.id)).sort());
    expect(result.members.every(member => f.row('SELECT team_id FROM users WHERE id=?', member.user_id).team_id === ids.teamA)).toBe(true);
    expect(result.members[0]).toMatchObject({ user_id: ids.lateA, participation_status: 'pending' });
  });

  it.each([0, 1] as const)('does not retroactively score a pre-approval run, but includes the admission boundary (map rules %i)', async mapRules => {
    const battle = f.battle({ mapRules });
    if (mapRules === 1) expect((await f.request('/running/sessions', ids.lateA, 'POST', { activity_mode: 'team', battle_id: battle })).status).toBe(409);
    // A historical/stale selected session also has to fail the completion JOIN.
    const old = f.session(ids.lateA, ids.teamA, mapRules ? battle : null, iso(f.now() - 60_000));
    expect((await f.decision(battle)).status).toBe(200);
    expect((await f.complete(old, ids.lateA)).status).toBe(200);
    expect(f.rows('SELECT * FROM team_battle_run_scores WHERE running_session_id=?', old)).toEqual([]);
    const admission = String(f.row('SELECT admitted_at FROM team_battle_members WHERE battle_id=? AND user_id=?', battle, ids.lateA).admitted_at);
    const next = await f.request('/running/sessions', ids.lateA, 'POST', { activity_mode: 'team', ...(mapRules ? { battle_id: battle } : {}) });
    expect(next.status).toBe(201);
    const session = (await next.json() as { session_id: string }).session_id;
    // Exact equality must be inclusive; the earlier run must stay excluded.
    f.run('UPDATE running_sessions SET started_at=? WHERE id=?', admission, session);
    expect((await f.complete(session, ids.lateA)).status).toBe(200);
    expect(f.rows('SELECT battle_id,distance_m FROM team_battle_run_scores WHERE running_session_id=?', session)).toEqual([{ battle_id: battle, distance_m: 400 }]);
    expect(f.row("SELECT SUM(distance_m) AS distance FROM running_sessions WHERE user_id=? AND status='completed'", ids.lateA).distance).toBe(800);
    expect((await f.complete(session, ids.lateA)).status).toBe(409);
    expect(f.rows('SELECT * FROM team_battle_run_scores WHERE battle_id=?', battle)).toHaveLength(1);
  });

  it('does not grant a first capture or buff retroactively when a shared-world capturer is admitted later', async () => {
    const battle = f.battle();
    f.territory(ids.lateA);
    await sharedCaptureStatement(f.db, ids.teamA, ids.lateA, geometry).run();
    f.run("UPDATE battle_map_events SET recorded_at=? WHERE battle_id=? AND kind='capture'", iso(f.now() - 1000), battle);
    const before = await f.summary(battle);
    expect(before.participants.find(p => p.team_id === ids.teamA)).toMatchObject({ captured_spots: 0, spot_capture_points: 0, holding_bonus_points: 0 });
    expect((await f.decision(battle)).status).toBe(200);
    const admitted = await f.summary(battle);
    // Ordinary shared-world area is allowed to affect the battle; spot eligibility is separate.
    expect(admitted.participants.find(p => p.team_id === ids.teamA)?.territory_delta_sqm).toBeGreaterThan(0);
    expect(admitted.participants.find(p => p.team_id === ids.teamA)).toMatchObject({ captured_spots: 0, spot_capture_points: 0, holding_bonus_points: 0 });
    await sharedCaptureStatement(f.db, ids.teamA, ids.lateA, geometry).run();
    expect((await f.summary(battle)).participants.find(p => p.team_id === ids.teamA)).toMatchObject({ captured_spots: 1, spot_capture_points: .2 });
    await sharedCaptureStatement(f.db, ids.teamA, ids.lateA, geometry).run();
    expect((await f.summary(battle)).participants.find(p => p.team_id === ids.teamA)?.spot_capture_points).toBe(.2);
  });

  it('does not award a shared spot to a run started before admission even if it is enclosed after approval', async () => {
    const battle=f.battle(), old=f.session(ids.lateA,ids.teamA,null,iso(f.now()-60_000));
    expect((await f.decision(battle)).status).toBe(200);
    expect((await f.complete(old,ids.lateA)).status).toBe(200);
    f.territory(ids.lateA);
    await sharedCaptureStatement(f.db,ids.teamA,ids.lateA,geometry,old).run();
    expect((await f.summary(battle)).participants.find(p=>p.team_id===ids.teamA)).toMatchObject({captured_spots:0,spot_capture_points:0});
    const admitted=String(f.row('SELECT admitted_at FROM team_battle_members WHERE battle_id=? AND user_id=?',battle,ids.lateA).admitted_at);
    const current=f.session(ids.lateA,ids.teamA,null,admitted);
    expect((await f.complete(current,ids.lateA)).status).toBe(200);
    await sharedCaptureStatement(f.db,ids.teamA,ids.lateA,geometry,current).run();
    expect((await f.summary(battle)).participants.find(p=>p.team_id===ids.teamA)).toMatchObject({captured_spots:1,spot_capture_points:.2});
  });

  it.each(['shared','isolated'] as const)('rejects territory from a pre-admission selected %s battle run after approval', async mode=>{
    const battle=f.battle();
    f.run('UPDATE team_battles SET map_mode=? WHERE id=?',mode,battle);
    const old=f.session(ids.lateA,ids.teamA,battle,iso(f.now()-60_000));
    expect((await f.decision(battle)).status).toBe(200);
    expect((await f.complete(old,ids.lateA)).status).toBe(200);
    expect((await f.request('/territories',ids.lateA,'POST',{
      user_id:ids.lateA,latitude:35,longitude:139,area_sqm:area(footprint),time_period:'morning',
      area_polygon:'[[35,139],[35,139.001],[35.001,139.001],[35.001,139]]',activity_session_id:old,
    })).status).toBe(409);
    expect(f.rows('SELECT * FROM running_territory_claims WHERE running_session_id=?',old)).toEqual([]);
  });

  it.each([0, 1] as const)('keeps an unfinished run out of a finished battle while saving its normal activity distance (map rules %i)', async mapRules => {
    const battle = f.battle({ mapRules }), old = f.session(ids.host, ids.teamA, mapRules ? battle : null, iso(f.now() - 60_000));
    expect((await f.finish(battle)).status).toBe(200);
    // Let real SQLite's millisecond clock move strictly beyond the inclusive
    // completion boundary. This is not fake time or an offline backfill.
    await new Promise(resolve => setTimeout(resolve, 5));
    expect((await f.complete(old)).status).toBe(200);
    const saved = f.row('SELECT status,distance_m,completed_at FROM running_sessions WHERE id=?', old);
    const cutoff = String(f.row('SELECT ends_at FROM team_battles WHERE id=?', battle).ends_at);
    expect(saved).toMatchObject({ status: 'completed', distance_m: 400 });
    expect(Date.parse(String(saved.completed_at))).toBeGreaterThan(Date.parse(cutoff));
    expect(f.rows('SELECT * FROM team_battle_run_scores WHERE battle_id=?', battle)).toEqual([]);
    expect((await f.summary(battle)).participants.find(p => p.team_id === ids.teamA)?.distance_m).toBe(0);
    expect((await f.request('/running/sessions', ids.host, 'POST', { activity_mode: 'team', battle_id: battle })).status).toBe(409);
    expect((await f.decision(battle)).status).toBe(403);
  });

  it('requires authentication for both operation endpoints', async () => {
    const battle = f.battle();
    expect((await f.finish(battle, null)).status).toBe(401);
    expect((await f.request(`/teams/battles/${battle}/members`, null)).status).toBe(401);
    expect((await f.request(`/teams/battles/${battle}/members`, null, 'POST', { user_id: ids.lateA, decision: 'accept' })).status).toBe(401);
  });
});
