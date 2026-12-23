import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { RUNNING_TRENDS_ENABLED, type RunTelemetry } from '@my-app/shared';
import app from './index';
import { issueSession } from './services/authSession';

let SQLite: any;
try { SQLite = createRequire(import.meta.url)('node:sqlite').DatabaseSync; } catch {}
const suite = SQLite ? describe : describe.skip;
const owner = randomUUID(), admin = randomUUID(), historical = randomUUID();
let native: any, tokens: Record<string, string>, clock: number, queries: string[];
const sql = (query: string, ...args: unknown[]) => native.prepare(query).run(...args);
const row = (query: string, ...args: unknown[]) => native.prepare(query).get(...args);
const statement = (query: string, args: unknown[] = []): any => ({
  bind: (...values: unknown[]) => statement(query, values),
  first: async () => row(query, ...args) ?? null,
  all: async () => ({ success: true, results: native.prepare(query).all(...args) }),
  run: async () => ({ success: true, meta: { changes: Number(sql(query, ...args).changes) } }),
});
const db = {
  prepare(query: string) { queries.push(query); return statement(query); },
  async batch(items: any[]) {
    native.exec('BEGIN');
    try {
      const results = [];
      for (const item of items) results.push(await item.run());
      native.exec('COMMIT'); return results;
    } catch (error) { native.exec('ROLLBACK'); throw error; }
  },
} as unknown as D1Database;
const request = (path: string, method = 'GET', body?: unknown, user: string | null = owner) => app.request('/api' + path, {
  method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: 'Bearer ' + tokens[user] } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
}, { DB: db } as any);
function activeSession() {
  const id = randomUUID();
  sql("INSERT INTO running_sessions(id,user_id,activity_mode) VALUES(?,?,'personal')", id, owner);
  return id;
}
function packet(sequence: number, source: RunTelemetry['source'] = 'android_step_counter'): RunTelemetry {
  return { sequence, recorded_at_ms: clock, source, steps: source === 'unavailable' ? null : sequence * 30,
    fix: { latitude: 35.68 + sequence * .0003, longitude: 139.75, accuracy_m: 5, captured_at_ms: clock, mocked: false } };
}
beforeEach(async () => {
  if (!SQLite) return;
  queries = []; native = new SQLite(':memory:'); native.exec('PRAGMA foreign_keys=ON');
  const dir = new URL('../migrations/', import.meta.url);
  const pauseMigration = '0077_pause_running_trends.sql';
  for (const file of readdirSync(dir).filter(f => /^\d{4}.*\.sql$/.test(f) && f !== pauseMigration).sort()) {
    native.exec(readFileSync(new URL(file, dir), 'utf8'));
  }
  for (const id of [owner, admin]) sql(`INSERT INTO users(id,login_id,password_hash,name,role,share_running_trends,share_place_trends,
    running_trends_consented_at,place_trends_consented_at) VALUES(?,?,?,?,?,1,1,datetime('now','-10 days'),datetime('now','-10 days'))`,
    id, id, 'fixture', 'Private fixture', id === admin ? 'admin' : 'user');
  sql(`INSERT INTO running_sessions(id,user_id,activity_mode,status,distance_m,duration_sec,completed_at)
    VALUES(?,?,'personal','completed',1000,600,CURRENT_TIMESTAMP)`, historical, owner);
  sql('INSERT INTO running_motion(session_id,measured_steps,eligible_steps) VALUES(?,1200,1000)', historical);
  sql(`INSERT INTO running_place_passages(session_id,user_id,place_id,bucket_at)
    VALUES(?,?,'imperial-palace-surroundings',CURRENT_TIMESTAMP)`, historical, owner);
  native.exec(readFileSync(new URL(pauseMigration, dir), 'utf8'));
  tokens = {};
  for (const id of [owner, admin]) tokens[id] = await issueSession(db, id);
  clock = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => clock);
  queries = [];
});
afterEach(() => { native?.close(); vi.restoreAllMocks(); });

suite('production configuration: running trends are suspended', () => {
  it('preserves existing distance, steps, public area definitions and historical passages on upgrade', () => {
    expect(RUNNING_TRENDS_ENABLED).toBe(false);
    expect(row("SELECT value FROM system_settings WHERE key='show_running_trends_menu'").value).toBe('false');
    expect(row('SELECT distance_m,duration_sec,status FROM running_sessions WHERE id=?', historical))
      .toMatchObject({ distance_m: 1000, duration_sec: 600, status: 'completed' });
    expect(row('SELECT measured_steps,eligible_steps FROM running_motion WHERE session_id=?', historical))
      .toMatchObject({ measured_steps: 1200, eligible_steps: 1000 });
    expect(row('SELECT COUNT(*) n FROM running_place_passages').n).toBe(1);
    expect(row("SELECT COUNT(*) n FROM running_places WHERE id='imperial-palace-surroundings'").n).toBe(1);
  });
  it('rejects legacy statistics URLs without preparing aggregation or place queries', async () => {
    for (const path of ['/running/trends?scope=personal', '/running/trends?scope=community', '/running/places',
      '/running/places/trends?place_id=imperial-palace-surroundings']) {
      const response = await request(path);
      expect(response.status).toBe(410);
      expect(await response.json()).toMatchObject({ error: expect.stringContaining('停止中') });
      expect(response.headers.get('Cache-Control')).toContain('no-store');
    }
    expect(queries.join('\n')).not.toMatch(/GROUP BY|FROM running_sessions|FROM running_places|FROM running_place_passages/);
    expect((await request('/running/trends', 'GET', undefined, null)).status).toBe(401);
  });
  it('reports sharing off and blocks new opt-ins even when legacy consent is stored', async () => {
    expect(await (await request('/running/places/preferences')).json()).toEqual({ sharing: false });
    for (const path of ['/running/trends/preferences', '/running/places/preferences']) {
      expect((await request(path, 'PUT', { sharing: true })).status).toBe(410);
    }
    expect(queries.join('\n')).not.toMatch(/UPDATE users|DELETE FROM running_place_passages/);
  });
  it('continues to honor consent withdrawal without deleting running results', async () => {
    for (const path of ['/running/trends/preferences', '/running/places/preferences']) {
      const response = await request(path, 'PUT', { sharing: false });
      expect(response.status).toBe(200); expect(await response.json()).toEqual({ sharing: false });
    }
    expect(row('SELECT share_running_trends,share_place_trends FROM users WHERE id=?', owner))
      .toMatchObject({ share_running_trends: 0, share_place_trends: 0 });
    expect(row('SELECT COUNT(*) n FROM running_place_passages').n).toBe(0);
    expect(row('SELECT distance_m FROM running_sessions WHERE id=?', historical).distance_m).toBe(1000);
  });
  it('ignores browser packets used solely for statistics, including stale clients with consent', async () => {
    const id = activeSession();
    const response = await request('/running/sessions/' + id + '/telemetry', 'POST', packet(0, 'unavailable'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ state: 'baseline', measured_steps: 0 });
    expect(row('SELECT COUNT(*) n FROM running_motion WHERE session_id=?', id).n).toBe(0);
    expect(queries.join('\n')).not.toMatch(/FROM running_places|INSERT OR IGNORE INTO running_place_passages/);
  });
  it('retains native measured steps and anti-cheat while never creating statistics passages', async () => {
    const id = activeSession(), path = '/running/sessions/' + id + '/telemetry';
    expect((await request(path, 'POST', packet(0))).status).toBe(200);
    clock += 20000;
    const response = await request(path, 'POST', packet(1));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ state: 'moving', measured_steps: 30, eligible_steps: 30 });
    expect(row('SELECT last_fix_json FROM running_motion WHERE session_id=?', id).last_fix_json).toBeTruthy();
    expect(row('SELECT COUNT(*) n FROM running_place_passages').n).toBe(1);
    expect(queries.join('\n')).not.toMatch(/FROM running_places|INSERT OR IGNORE INTO running_place_passages/);
    clock += 20000;
    const mocked = packet(2); mocked.fix!.mocked = true;
    expect(await (await request(path, 'POST', mocked)).json()).toMatchObject({ state: 'mocked', eligible_steps: 30 });
  });
  it('blocks administrator area edits and ignores attempts to revive the old menu', async () => {
    for (const method of ['GET', 'POST', 'PUT']) {
      expect((await request('/admin/running-places' + (method === 'PUT' ? '/imperial-palace-surroundings' : ''), method,
        method === 'GET' ? undefined : {}, admin)).status).toBe(410);
    }
    expect((await request('/admin/running-places')).status).toBe(403);
    sql("UPDATE system_settings SET value='true' WHERE key='show_running_trends_menu'");
    for (const path of ['/settings', '/admin/settings']) {
      const response = await request(path, 'GET', undefined, admin);
      expect(response.status).toBe(200);
      expect((await response.json() as any).settings.show_running_trends_menu).toBe('false');
    }
    const response = await request('/admin/settings', 'POST', { max_territories: '100', battle_distance_points_per_km: '1',
      battle_territory_points_per_1000_sqm: '1', show_running_trends_menu: 'true' }, admin);
    expect(response.status).toBe(200);
    expect(row("SELECT value FROM system_settings WHERE key='show_running_trends_menu'").value).toBe('false');
  });
});
