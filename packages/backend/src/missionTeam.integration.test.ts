import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { SQLInputValue, SQLOutputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import app from './index';
import { issueSession } from './services/authSession';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const migrations = new URL('../migrations/', import.meta.url);
const users = ['owner', 'member', 'other'] as const;
type User = typeof users[number];
type SQLiteResult = { success: boolean; results: Record<string, SQLOutputValue>[]; meta: { changes: number } };
interface SQLiteStatement {
  bind(...values: SQLInputValue[]): SQLiteStatement;
  first(): Promise<Record<string, SQLOutputValue> | null>;
  all(): Promise<SQLiteResult>;
  run(): Promise<SQLiteResult>;
  execute(): SQLiteResult;
}
let sqlite: InstanceType<typeof DatabaseSync>;
let tokens: Record<User, string>;

function prepare(query: string, args: SQLInputValue[] = []): SQLiteStatement {
  const execute = () => {
    const stmt = sqlite.prepare(query);
    // RETURNING and SELECT produce rows in a D1 batch.
    if (stmt.columns().length) {
      const results = stmt.all(...args);
      return { success: true, results, meta: { changes: /^\s*SELECT\b/i.test(query) ? 0 : results.length } };
    }
    return { success: true, results: [], meta: { changes: Number(stmt.run(...args).changes) } };
  };
  return {
    bind: (...values) => prepare(query, values),
    first: async () => sqlite.prepare(query).get(...args) ?? null,
    all: async () => execute(),
    run: async () => execute(),
    execute,
  };
}

const db = {
  prepare,
  async batch(statements: SQLiteStatement[]) {
    // Submit each transaction as a unit, even with concurrent Hono requests.
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map(statement => statement.execute());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  },
} as unknown as D1Database;

const post = (path: string, user: User, json?: object) => app.request('/api' + path, {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + tokens[user], 'Content-Type': 'application/json' },
  body: json && JSON.stringify(json),
}, { DB: db });
const row = (sql: string, ...args: SQLInputValue[]) => sqlite.prepare(sql).get(...args);
const membership = (user: User) => row('SELECT team_id FROM users WHERE id = ?', user)?.team_id;

beforeEach(async () => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const file of readdirSync(migrations).filter(name => /^\d{4}.*\.sql$/.test(name)).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  tokens = {} as Record<User, string>;
  for (const user of users) {
    sqlite.prepare('INSERT INTO users (id, login_id, password_hash, name) VALUES (?, ?, ?, ?)').run(user, user, 'fixture', user);
    tokens[user] = await issueSession(db, user);
  }
});
afterEach(() => sqlite.close());

const mission = '00000000-0000-4000-8000-000000000001';
const secondMission = '00000000-0000-4000-8000-000000000002';
const claim = (id = mission) => post('/missions/claim', 'owner', { missionId: id });
const progress = () => row("SELECT level, xp, status_points FROM users WHERE id = 'owner'");
const claimed = (id = mission) => row('SELECT claimed FROM user_missions WHERE id = ?', id)?.claimed;

function addMission(id: string, day: string) {
  sqlite.prepare(`INSERT INTO user_missions
    (id, user_id, mission_date, title, description, target_type, target_count, current_count, is_completed)
    VALUES (?, 'owner', ?, 'Run', 'Run', 'running', 1, 1, 1)`).run(id, day);
}

describe('running mission claims with SQLite', () => {
  beforeEach(() => {
    addMission(mission, '2026-11-26');
    sqlite.exec("UPDATE users SET level = 2, xp = 150, status_points = 7 WHERE id = 'owner'");
  });

  it('awards a simultaneous duplicate claim exactly once', async () => {
    const results = await Promise.all([claim(), claim()]);
    expect(results.map(response => response.status).sort()).toEqual([200, 400]);
    expect(await results.find(response => response.ok)?.json()).toMatchObject({
      xpInfo: { levelUp: true, newLevel: 3, newXp: 50, newStatusPoints: 10 },
    });
    expect(progress()).toEqual({ level: 3, xp: 50, status_points: 10 });
    expect(claimed()).toBe(1);
    expect(row("SELECT COUNT(*) AS count FROM notifications WHERE type = 'level_up'")?.count).toBe(1);
    expect((await claim()).status).toBe(400);
  });

  it('keeps both awards when different eligible missions are claimed concurrently', async () => {
    addMission(secondMission, '2026-11-27');
    const results = await Promise.all([claim(), claim(secondMission)]);
    expect(results.map(response => response.status)).toEqual([200, 200]);
    expect([claimed(), claimed(secondMission)]).toEqual([1, 1]);
    expect(progress()).toEqual({ level: 3, xp: 150, status_points: 10 });
  });

  it('preserves level thresholds and status points when carried XP crosses multiple levels', async () => {
    sqlite.exec("UPDATE users SET level = 1, xp = 250, status_points = 7 WHERE id = 'owner'");
    expect((await claim()).status).toBe(200);
    expect(progress()).toEqual({ level: 3, xp: 50, status_points: 13 });
  });

  it('rolls back the claim when XP storage fails and permits a retry', async () => {
    sqlite.exec(`CREATE TRIGGER fail_xp BEFORE UPDATE OF xp ON users
      BEGIN SELECT RAISE(ABORT, 'injected XP failure'); END`);
    expect((await claim()).status).toBe(500);
    expect(claimed()).toBe(0);
    expect(progress()).toEqual({ level: 2, xp: 150, status_points: 7 });
    sqlite.exec('DROP TRIGGER fail_xp');
    expect((await claim()).status).toBe(200);
    expect(claimed()).toBe(1);
    expect(progress()).toEqual({ level: 3, xp: 50, status_points: 10 });
  });

  it('does not award XP when saving the claim fails', async () => {
    sqlite.exec(`CREATE TRIGGER fail_claim BEFORE UPDATE OF claimed ON user_missions
      BEGIN SELECT RAISE(ABORT, 'injected claim failure'); END`);
    expect((await claim()).status).toBe(500);
    expect(claimed()).toBe(0);
    expect(progress()).toEqual({ level: 2, xp: 150, status_points: 7 });
  });

  it('returns durable success even if the level-up notification insert fails', async () => {
    sqlite.exec(`CREATE TRIGGER fail_notice BEFORE INSERT ON notifications
      BEGIN SELECT RAISE(ABORT, 'injected notification failure'); END`);
    const result = await claim();
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ success: true, xpInfo: { newLevel: 3, newXp: 50 } });
    expect(claimed()).toBe(1);
    expect(progress()).toEqual({ level: 3, xp: 50, status_points: 10 });
    expect((await claim()).status).toBe(400);
  });
});

const createTeam = (user: User, name: string) => post('/teams', user, { name });
const join = (user: User, team: string) => post('/teams/join', user, { team_id: team });
const leave = (user: User) => post('/teams/leave', user);

async function createdTeam(user: User, name: string): Promise<string> {
  const res = await createTeam(user, name);
  expect(res.status).toBe(200);
  return (await res.json() as { teamId: string }).teamId;
}

describe('team membership transitions with SQLite', () => {
  it('rejects creation or joining while already a member without creating a spare team', async () => {
    const first = await createdTeam('owner', 'First');
    const second = await createdTeam('other', 'Second');
    expect((await join('member', first)).status).toBe(200);
    for (const user of ['owner', 'member'] as const) {
      expect((await createTeam(user, 'Spare')).ok).toBe(false);
      expect((await join(user, second)).ok).toBe(false);
      expect(membership(user)).toBe(first);
    }
    expect(row("SELECT id FROM teams WHERE name = 'Spare'")).toBeUndefined();
  });

  it('keeps the owner in a populated team but allows the member to leave and the owner to follow', async () => {
    const team = await createdTeam('owner', 'First');
    expect((await join('member', team)).status).toBe(200);
    expect((await leave('owner')).ok).toBe(false);
    expect(membership('owner')).toBe(team);
    expect((await leave('member')).status).toBe(200);
    expect((await leave('owner')).status).toBe(200);
    expect(membership('owner')).toBeNull();
  });

  it('preserves an empty team, its territory and battle history until its original owner returns', async () => {
    const team = await createdTeam('owner', 'First');
    const opponent = await createdTeam('other', 'Second');
    sqlite.prepare(`INSERT INTO territories (id, user_id, team_id, latitude, longitude, area_polygon)
      VALUES ('historic-area', 'owner', ?, 35, 139, '[]')`).run(team);
    sqlite.prepare(`INSERT INTO team_battles (id, team_a_id, team_b_id, created_by, starts_at, ends_at, status)
      VALUES ('historic-match', ?, ?, 'owner', '2020-01-01', '2020-01-02', 'accepted')`).run(team, opponent);
    sqlite.prepare("INSERT INTO team_battle_members (battle_id, user_id, team_id) VALUES ('historic-match', 'owner', ?)").run(team);
    expect((await leave('owner')).status).toBe(200);
    expect(row('SELECT owner_id FROM teams WHERE id = ?', team)?.owner_id).toBe('owner');
    expect(row("SELECT team_id FROM territories WHERE id = 'historic-area'")?.team_id).toBe(team);
    expect(row("SELECT status, team_a_id FROM team_battles WHERE id = 'historic-match'")).toEqual({ status: 'accepted', team_a_id: team });
    expect(row("SELECT team_id FROM team_battle_members WHERE battle_id = 'historic-match' AND user_id = 'owner'")?.team_id).toBe(team);
    expect((await join('member', team)).ok).toBe(false);
    expect(membership('member')).toBeNull();
    expect((await join('owner', team)).status).toBe(200);
    expect((await join('member', team)).status).toBe(200);
    expect(membership('member')).toBe(team);
  });

  it.each([true, false])('serializes a racing join and sole owner leave (join submitted first: %s)', async joinFirst => {
    const team = await createdTeam('owner', 'First');
    const results = await Promise.all(joinFirst ? [join('member', team), leave('owner')] : [leave('owner'), join('member', team)]);
    expect(results.filter(response => response.ok)).toHaveLength(1);
    expect([membership('owner'), membership('member')]).toEqual(
      results[joinFirst ? 0 : 1].ok ? [team, team] : [null, null],
    );
  });

  it('serializes creation against another create and join by the same user', async () => {
    const team = await createdTeam('owner', 'First');
    const results = await Promise.all([createTeam('member', 'Second'), join('member', team), createTeam('member', 'Third')]);
    expect(results.filter(response => response.ok)).toHaveLength(1);
    const owned = sqlite.prepare("SELECT id FROM teams WHERE owner_id = 'member'").all();
    expect(owned.map(row => row.id)).toEqual(results[1].ok ? [] : [membership('member')]);
  });

  it('rolls back team creation when assigning the owner membership fails', async () => {
    sqlite.exec(`CREATE TRIGGER fail_membership BEFORE UPDATE OF team_id ON users
      BEGIN SELECT RAISE(ABORT, 'injected membership failure'); END`);
    expect((await createTeam('owner', 'First')).status).toBe(500);
    expect(membership('owner')).toBeNull();
    expect(row("SELECT id FROM teams WHERE name = 'First'")).toBeUndefined();
    sqlite.exec('DROP TRIGGER fail_membership');
    const team = await createdTeam('owner', 'First');
    expect(membership('owner')).toBe(team);
  });
});
