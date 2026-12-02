import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose';
import { notificationDeviceRoutes } from './routes/notificationDevices';
import api from './index';
import { issueSession, tokenHash } from './services/authSession';
import {
  drainPushNotifications, enqueueBattleNotificationPush, enqueueNotificationPush,
  type PushNotificationEnv,
} from './services/pushNotifications';

let DatabaseSync: typeof import('node:sqlite').DatabaseSync | undefined;
try { DatabaseSync = createRequire(import.meta.url)('node:sqlite').DatabaseSync; } catch { /* Requires Node 22+. */ }
const sqlSuite = DatabaseSync ? describe : describe.skip;
const endpoint = '/api/notifications/devices';
const oauthEndpoint = 'https://oauth2.googleapis.com/token';
const pushEndpoint = 'https://fcm.googleapis.com/v1/projects/fixture-project/messages:send';
const fcmToken = 'fake-fcm-registration-token';

sqlSuite('session-bound Android push with real SQLite transactions and fake HTTP only', () => {
  let sqlite: import('node:sqlite').DatabaseSync;
  let db: D1Database;
  let env: PushNotificationEnv;
  let tokens: string[];
  let publicKey: CryptoKey;
  let privatePem: string;
  let beforeBatch: (() => void) | undefined;
  let blockedNetwork: ReturnType<typeof vi.fn<[], never>>;
  const users = ['push-host', 'push-recipient', 'push-outsider'];
  const teams = ['push-host-team', 'push-recipient-team'];
  const battleId = 'push-battle';
  const app = new Hono().route(endpoint, notificationDeviceRoutes);

  function prepare(query: string, values: SQLInputValue[] = []) {
    const execute = () => {
      const results = sqlite.prepare(query).all(...values);
      const changes = Number(sqlite.prepare('SELECT changes() AS count').get()?.count);
      return { results, success: true, meta: { changes } };
    };
    return {
      bind: (...args: SQLInputValue[]) => prepare(query, args),
      first: async () => sqlite.prepare(query).get(...values) ?? null,
      all: async () => execute(),
      run: async () => execute(),
      execute,
    };
  }
  function rows(query: string, ...values: SQLInputValue[]) { return sqlite.prepare(query).all(...values); }
  function row(query: string, ...values: SQLInputValue[]) { return sqlite.prepare(query).get(...values); }
  function sql(query: string, ...values: SQLInputValue[]) { return sqlite.prepare(query).run(...values); }

  beforeAll(async () => {
    // Ephemeral test key exists only in memory; no Firebase config/credentials files.
    const keys = await generateKeyPair('RS256', { extractable: true });
    publicKey = keys.publicKey;
    privatePem = await exportPKCS8(keys.privateKey);
  });

  beforeEach(async () => {
    blockedNetwork = vi.fn(() => { throw new Error('External network forbidden in push tests.'); });
    vi.stubGlobal('fetch', blockedNetwork);
    for (const method of ['log', 'warn', 'error', 'info', 'debug'] as const) vi.spyOn(console, method).mockImplementation(() => {});
    sqlite = new DatabaseSync!(':memory:');
    sqlite.exec('PRAGMA foreign_keys=ON');
    const directory = new URL('../migrations/', import.meta.url);
    for (const file of readdirSync(directory).filter(file => file.endsWith('.sql')).sort()) {
      sqlite.exec(readFileSync(new URL(file, directory), 'utf8'));
    }
    beforeBatch = undefined;
    db = {
      prepare,
      batch: async (statements: ReturnType<typeof prepare>[]) => {
        beforeBatch?.();
        beforeBatch = undefined;
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const results = statements.map(statement => statement.execute());
          sqlite.exec('COMMIT');
          return results;
        } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
      },
    } as unknown as D1Database;
    users.forEach((id, index) => sql('INSERT INTO users(id,login_id,password_hash,name,age) VALUES(?,?,?,?,?)',
      id, 'push-login-' + index, 'external:fixture', 'PRIVATE RUNNER NAME ' + index, 20));
    teams.forEach((id, index) => {
      sql('INSERT INTO teams(id,name,owner_id) VALUES(?,?,?)', id, 'PRIVATE TEAM ' + index, users[index]);
      sql('UPDATE users SET team_id=? WHERE id=?', id, users[index]);
    });
    sql(`INSERT INTO team_battles(id,team_a_id,team_b_id,created_by,starts_at,ends_at)
      VALUES(?,?,?,?,datetime('now','+1 hour'),datetime('now','+2 hours'))`, battleId, teams[0], teams[1], users[0]);
    teams.forEach((team, index) => sql(`INSERT INTO team_battle_participants(battle_id,team_id,role,invitation_status)
      VALUES(?,?,?,?)`, battleId, team, index ? 'opponent' : 'host', index ? 'pending' : 'accepted'));
    tokens = await Promise.all(users.map(id => issueSession(db, id)));
    env = { DB: db, FCM_PROJECT_ID: 'fixture-project', FCM_CLIENT_EMAIL: 'fixture@fixture-project.iam.gserviceaccount.com', FCM_PRIVATE_KEY: privatePem };
  });

  afterEach(() => {
    // Check all code paths, including caught SQL/fetch/signing errors, for logging.
    for (const method of ['log', 'warn', 'error', 'info', 'debug'] as const) expect(console[method]).not.toHaveBeenCalled();
    expect(blockedNetwork).not.toHaveBeenCalled();
    sqlite.close();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function request(method: string, path = '', body?: unknown, bearer = tokens[1]) {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (bearer) headers.set('Authorization', 'Bearer ' + bearer);
    return app.request(endpoint + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, { DB: db });
  }
  async function register(token = fcmToken, bearer = tokens[1]) {
    const response = await request('POST', '', { token }, bearer);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const body = await response.json() as { success: true; binding_id: string };
    expect(body).toEqual({ success: true, binding_id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    return body.binding_id;
  }
  function notification(id = 'push-notice', user = users[1], type = 'battle_invitation', battle: string | null = battleId) {
    sql('INSERT INTO notifications(id,user_id,title,message,type,battle_id) VALUES(?,?,?,?,?,?)',
      id, user, 'PRIVATE TITLE', 'PRIVATE MESSAGE GPS 35.0,139.0', type, battle);
    return id;
  }
  async function queued() {
    const binding = await register();
    const notice = notification();
    expect(await enqueueNotificationPush(db, notice)).toEqual({ enqueued: 1, failed: false });
    return { binding, notice };
  }
  function fakeHttp(onPush?: (init: RequestInit) => Response | Promise<Response>, onOAuth?: (init: RequestInit) => void | Promise<void>) {
    return vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe('POST');
      expect(init?.redirect).toBe('error');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      if (String(url) === oauthEndpoint) {
        await onOAuth?.(init!);
        return Response.json({ access_token: 'fake-oauth-access-token', token_type: 'Bearer', expires_in: 3600 });
      }
      expect(String(url)).toBe(pushEndpoint);
      expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer fake-oauth-access-token');
      return onPush ? onPush(init!) : Response.json({ name: 'projects/fixture-project/messages/fake' });
    }) as typeof fetch & ReturnType<typeof vi.fn>;
  }
  function outbox() { return row('SELECT * FROM notification_push_outbox ORDER BY id LIMIT 1'); }
  function dueAgain() { sql("UPDATE notification_push_outbox SET next_attempt_at=datetime('now','-1 second'),lease_until=NULL"); }

  function activeRpcBattle() {
    const id = crypto.randomUUID();
    sql(`INSERT INTO team_battles(id,team_a_id,team_b_id,created_by,starts_at,ends_at,status)
      VALUES(?,?,?,?,datetime('now','-1 hour'),datetime('now','+1 hour'),'accepted')`, id, teams[0], teams[1], users[0]);
    teams.forEach((team, index) => sql(`INSERT INTO team_battle_participants(battle_id,team_id,role,invitation_status)
      VALUES(?,?,?,'accepted')`, id, team, index ? 'opponent' : 'host'));
    return id;
  }

  async function registerRpc(bearer = tokens[2]) {
    const response = await api.request(endpoint, {
      method: 'POST', headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: fcmToken }),
    }, env);
    expect(response.status).toBe(200);
    return (await response.json() as { binding_id: string }).binding_id;
  }

  async function finishRpc(id: string, actor = 0) {
    const pending: Promise<unknown>[] = [];
    const response = await api.request('/api/teams/battles/' + id + '/finish', {
      method: 'POST', headers: { Authorization: 'Bearer ' + tokens[actor] },
    }, env, { waitUntil: promise => { pending.push(promise); }, passThroughOnException() {}, props: {} });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
  }

  it('is idempotent in the same session and stores only the auth hash, never raw bearer credentials', async () => {
    const binding = await register();
    expect(await register()).toBe(binding);
    expect(rows('SELECT * FROM notification_device_bindings')).toHaveLength(1);
    expect(row('SELECT * FROM notification_device_bindings')).toMatchObject({
      id: binding, user_id: users[1], session_hash: await tokenHash(tokens[1]), token_hash: await tokenHash(fcmToken), token: fcmToken,
    });
    expect(JSON.stringify(rows('SELECT * FROM notification_device_bindings'))).not.toContain(tokens[1]);
  });

  it.each(['account', 'session'])('replaces token ownership and deletes the old generation/outbox on %s switch', async change => {
    const { binding } = await queued();
    const nextToken = change === 'account' ? tokens[2] : await issueSession(db, users[1]);
    const replacement = await register(fcmToken, nextToken);
    expect(replacement).not.toBe(binding);
    expect(rows('SELECT id FROM notification_device_bindings')).toEqual([{ id: replacement }]);
    expect(rows('SELECT * FROM notification_push_outbox')).toHaveLength(0);
    expect(row('SELECT user_id,session_hash FROM notification_device_bindings')).toEqual({
      user_id: change === 'account' ? users[2] : users[1], session_hash: await tokenHash(nextToken),
    });
  });

  it('enforces the user/session cap atomically under concurrent registration and permits idempotency at the cap', async () => {
    const responses = await Promise.all(Array.from({ length: 11 }, (_, i) => request('POST', '', { token: 'cap-token-' + i })));
    expect(responses.filter(response => response.status === 200)).toHaveLength(10);
    expect(responses.filter(response => response.status === 429)).toHaveLength(1);
    expect(rows('SELECT * FROM notification_device_bindings')).toHaveLength(10);
    const first = row('SELECT * FROM notification_device_bindings LIMIT 1')!;
    expect(await register(String(first.token))).toBe(first.id);
    const otherSession = await issueSession(db, users[1]);
    expect((await request('POST', '', { token: 'eleventh-other-session' }, otherSession)).status).toBe(429);
  });

  it('rolls token reassignment back if the new owner is at quota', async () => {
    const binding = await register();
    await Promise.all(Array.from({ length: 10 }, (_, i) => register('outsider-token-' + i, tokens[2])));
    expect((await request('POST', '', { token: fcmToken }, tokens[2])).status).toBe(429);
    expect(row('SELECT id,user_id FROM notification_device_bindings WHERE token=?', fcmToken)).toEqual({ id: binding, user_id: users[1] });
  });

  it('does not count expired-session bindings against an active user', async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => register('expired-token-' + i)));
    sql("UPDATE auth_sessions SET expires_at=datetime('now','-1 second') WHERE user_id=?", users[1]);
    tokens[1] = await issueSession(db, users[1]);
    await register('fresh-token');
    expect(rows('SELECT * FROM notification_device_bindings')).toHaveLength(1);
  });

  it('rechecks the session in the registration transaction and cannot steal a token after revocation', async () => {
    const binding = await register(fcmToken, tokens[2]);
    beforeBatch = () => { sql('DELETE FROM auth_sessions WHERE user_id=?', users[1]); };
    expect((await request('POST', '', { token: fcmToken })).status).toBe(401);
    expect(row('SELECT id,user_id FROM notification_device_bindings WHERE token=?', fcmToken)).toEqual({ id: binding, user_id: users[2] });
  });

  it('requires an active real opaque session, strict bounded input, and rejects client identity overrides', async () => {
    for (const bearer of ['', 'firebase-id-token', 'test-token:push-recipient', 'a'.repeat(64), tokens[1] + ' trailing']) {
      expect((await request('POST', '', { token: fcmToken }, bearer)).status).toBe(401);
    }
    for (const input of [{ token: '' }, { token: ' ' }, { token: '\n' }, { token: 'x'.repeat(4097) }, { token: 12 },
      { token: fcmToken, user_id: users[2] }, { token: fcmToken, session_hash: 'injected' }, [], null]) {
      expect((await request('POST', '', input)).status).toBe(400);
    }
    expect((await request('POST', '', { token: 'x'.repeat(40_000) })).status).toBe(413);
    expect((await app.request(endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + tokens[1] }, body: '{broken' }, { DB: db })).status).toBe(400);
    await register('x'.repeat(4096));
  });

  it('unregisters only for an active authenticated owner, including another session of that owner', async () => {
    const { binding } = await queued();
    expect((await request('DELETE', '/' + binding, undefined, '')).status).toBe(401);
    expect((await request('DELETE', '/' + binding, undefined, tokens[2])).status).toBe(404);
    expect((await request('DELETE', '/not-a-uuid')).status).toBe(400);
    const other = await issueSession(db, users[1]);
    expect(await (await request('DELETE', '/' + binding, undefined, other)).json()).toEqual({ success: true });
    expect(rows('SELECT * FROM notification_device_bindings')).toHaveLength(0);
    expect(rows('SELECT * FROM notification_push_outbox')).toHaveLength(0);
    expect((await request('DELETE', '/' + binding)).status).toBe(404);
  });

  it('sanitizes route storage failures instead of forwarding token-bearing errors to parent logging', async () => {
    beforeBatch = () => { throw new Error('database detail ' + fcmToken + tokens[1]); };
    const response = await request('POST', '', { token: fcmToken });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Device registration unavailable.' });
  });

  it('enqueues only the saved eligible recipient and deduplicates all helper calls', async () => {
    await register();
    await register('outsider-device', tokens[2]);
    const id = notification();
    notification('for-outsider', users[2]);
    notification('generic', users[1], 'admin');
    notification('unlinked', users[1], 'battle_invitation', null);
    expect(await enqueueBattleNotificationPush(db, battleId)).toEqual({ enqueued: 1, failed: false });
    expect(await enqueueNotificationPush(db, id)).toEqual({ enqueued: 0, failed: false });
    expect(await enqueueNotificationPush(db, 'not-saved')).toEqual({ enqueued: 0, failed: false });
    expect(rows('SELECT notification_id FROM notification_push_outbox')).toEqual([{ notification_id: id }]);
  });

  it('recovers a failed post-commit enqueue from saved events during drain without replaying delivery', async () => {
    await register();
    notification();
    const broken = { prepare: () => { throw new Error('temporary enqueue outage'); } } as unknown as D1Database;
    expect((await enqueueNotificationPush(broken, 'push-notice')).failed).toBe(true);
    expect(rows('SELECT * FROM notification_push_outbox')).toHaveLength(0);
    const http = fakeHttp();
    expect((await drainPushNotifications(env, { fetch: http })).delivered).toBe(1);
    expect((await drainPushNotifications(env, { fetch: http })).claimed).toBe(0);
    expect(http).toHaveBeenCalledTimes(2);
  });

  it.each(['revoked', 'expired'])('does not enqueue or discover a notification for a %s binding session', async change => {
    await register();
    notification();
    if (change === 'revoked') sql('DELETE FROM auth_sessions WHERE user_id=?', users[1]);
    else sql("UPDATE auth_sessions SET expires_at=datetime('now','-1 second') WHERE user_id=?", users[1]);
    expect((await enqueueBattleNotificationPush(db, battleId)).enqueued).toBe(0);
    const http = fakeHttp();
    expect((await drainPushNotifications(env, { fetch: http })).claimed).toBe(0);
    expect(http).not.toHaveBeenCalled();
  });

  it('rechecks the active session for each delivery even with a cached OAuth token', async () => {
    await queued();
    await register('second-device');
    await enqueueBattleNotificationPush(db, battleId);
    const http = fakeHttp(() => {
      sql("UPDATE auth_sessions SET expires_at=datetime('now','-1 second') WHERE user_id=?", users[1]);
      return Response.json({ name: 'fake' });
    });
    expect(await drainPushNotifications(env, { fetch: http })).toMatchObject({ claimed: 2, delivered: 1, discarded: 1 });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('signs the exact OAuth JWT and sends only high-priority Android data with deadline-bounded TTL', async () => {
    const { binding, notice } = await queued();
    const http = fakeHttp(init => {
      const body = JSON.parse(String(init.body));
      expect(body).toEqual({ message: {
        token: fcmToken,
        data: { notification_id: notice, battle_id: battleId, binding_id: binding, type: 'battle_invitation' },
        android: { priority: 'HIGH', ttl: expect.stringMatching(/^\d+s$/) },
      } });
      expect(Number(body.message.android.ttl.slice(0, -1))).toBeGreaterThan(3500);
      expect(Number(body.message.android.ttl.slice(0, -1))).toBeLessThanOrEqual(3600);
      for (const forbidden of ['PRIVATE', 'GPS', 'push-recipient', tokens[1], 'notification"']) expect(String(init.body)).not.toContain(forbidden);
      return Response.json({ name: 'projects/fixture-project/messages/fake' });
    }, async init => {
      expect(new Headers(init.headers).get('Content-Type')).toBe('application/x-www-form-urlencoded');
      const form = new URLSearchParams(String(init.body));
      expect([...form.keys()].sort()).toEqual(['assertion', 'grant_type']);
      expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
      const { payload, protectedHeader } = await jwtVerify(form.get('assertion')!, publicKey, {
        audience: oauthEndpoint, issuer: env.FCM_CLIENT_EMAIL, algorithms: ['RS256'],
      });
      expect(protectedHeader).toEqual({ alg: 'RS256', typ: 'JWT' });
      expect(payload.scope).toBe('https://www.googleapis.com/auth/firebase.messaging');
      expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'scope']);
      expect(payload.exp! - payload.iat!).toBe(3600);
    });
    expect(await drainPushNotifications(env, { fetch: http })).toMatchObject({ claimed: 1, delivered: 1, failed: false });
    expect(outbox()).toMatchObject({ status: 'delivered', attempts: 1, lease_id: null, last_error: null });
    expect(await enqueueBattleNotificationPush(db, battleId)).toEqual({ enqueued: 0, failed: false });
    expect((await drainPushNotifications(env, { fetch: http })).claimed).toBe(0);
    expect(http).toHaveBeenCalledTimes(2);
  });

  it.each(['revoked', 'expired', 'switched', 'changed owner', 'accepted', 'cancelled'])('rechecks %s authorization after OAuth immediately before delivery', async change => {
    await queued();
    const http = fakeHttp(() => { throw new Error('Must not send FCM after authorization changed.'); }, async () => {
      if (change === 'revoked') sql('DELETE FROM auth_sessions WHERE user_id=?', users[1]);
      if (change === 'expired') sql("UPDATE auth_sessions SET expires_at=datetime('now','-1 second') WHERE user_id=?", users[1]);
      if (change === 'switched') await register(fcmToken, tokens[2]);
      if (change === 'changed owner') sql('UPDATE teams SET owner_id=? WHERE id=?', users[2], teams[1]);
      if (change === 'accepted') sql("UPDATE team_battle_participants SET invitation_status='accepted' WHERE team_id=?", teams[1]);
      if (change === 'cancelled') sql('UPDATE team_battles SET cancelled_at=CURRENT_TIMESTAMP');
    });
    expect((await drainPushNotifications(env, { fetch: http })).delivered).toBe(0);
    expect(http).toHaveBeenCalledTimes(1);
  });

  it('caps the FCM TTL at session expiry as well as the invitation deadline', async () => {
    await queued();
    sql("UPDATE auth_sessions SET expires_at=datetime('now','+2 minutes') WHERE user_id=?", users[1]);
    const http = fakeHttp(init => {
      const ttl = Number(JSON.parse(String(init.body)).message.android.ttl.slice(0, -1));
      expect(ttl).toBeGreaterThan(100);
      expect(ttl).toBeLessThanOrEqual(120);
      return Response.json({ name: 'fake' });
    });
    expect((await drainPushNotifications(env, { fetch: http })).delivered).toBe(1);
  });

  it('expires invitations at battle start, including a deadline shortened after enqueue', async () => {
    await queued();
    sql("UPDATE team_battles SET starts_at=datetime('now','-1 second')");
    const http = fakeHttp(() => { throw new Error('Expired invitation must not send.'); });
    expect((await drainPushNotifications(env, { fetch: http })).delivered).toBe(0);
    expect(outbox()?.status).toBe('discarded');
    expect(await enqueueBattleNotificationPush(db, battleId)).toEqual({ enqueued: 0, failed: false });
  });

  it('expires the durable row without HTTP when its original deadline has passed', async () => {
    await queued();
    sql("UPDATE notification_push_outbox SET expires_at=datetime('now','-1 second')");
    const http = fakeHttp();
    expect((await drainPushNotifications(env, { fetch: http })).claimed).toBe(0);
    expect(http).not.toHaveBeenCalled();
    expect(outbox()?.status).toBe('expired');
  });

  it('queues and delivers battle-ended events only for a completed battle roster member', async () => {
    await register();
    await register('outsider-device', tokens[2]);
    notification('ended', users[1], 'battle_ended');
    notification('outsider-ended', users[2], 'battle_ended');
    expect((await enqueueBattleNotificationPush(db, battleId)).enqueued).toBe(0);
    sql("UPDATE team_battles SET starts_at=datetime('now','-2 hours'),ends_at=datetime('now','-1 hour'),status='accepted'");
    sql('INSERT INTO team_battle_members(battle_id,user_id,team_id) VALUES(?,?,?)', battleId, users[1], teams[1]);
    expect((await enqueueBattleNotificationPush(db, battleId)).enqueued).toBe(1);
    const http = fakeHttp(init => {
      expect(JSON.parse(String(init.body)).message.data.type).toBe('battle_ended');
      return Response.json({ name: 'fake' });
    });
    expect((await drainPushNotifications(env, { fetch: http })).delivered).toBe(1);
  });

  it.each(['host', 'opponent'])('delivers an ended push to a replacement %s leader outside the roster through the actual RPC', async role => {
    const id = activeRpcBattle();
    const team = teams[role === 'host' ? 0 : 1];
    sql('UPDATE teams SET owner_id=? WHERE id=?', users[2], team);
    sql('UPDATE users SET team_id=? WHERE id=?', team, users[2]);
    expect(row('SELECT user_id FROM team_battle_members WHERE battle_id=? AND user_id=?', id, users[2])).toBeUndefined();
    const binding = await registerRpc();
    const deliveries: unknown[] = [];
    const http = fakeHttp(init => {
      const notice = row("SELECT id FROM notifications WHERE battle_id=? AND user_id=? AND type='battle_ended'", id, users[2]);
      const message = JSON.parse(String(init.body)).message;
      expect(message).toEqual({
        token: fcmToken,
        data: { notification_id: notice?.id, battle_id: id, binding_id: binding, type: 'battle_ended' },
        android: { priority: 'HIGH', ttl: expect.stringMatching(/^\d+s$/) },
      });
      expect(notice?.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(row('SELECT ended_early_at FROM team_battles WHERE id=?', id)?.ended_early_at).toBeTruthy();
      deliveries.push(message.data);
      return Response.json({ name: 'projects/fixture-project/messages/fake' });
    });
    vi.stubGlobal('fetch', http);
    await finishRpc(id, role === 'host' ? 2 : 0);
    expect(deliveries).toHaveLength(1);
    expect(row(`SELECT o.status,o.attempts FROM notification_push_outbox o JOIN notifications n ON n.id=o.notification_id
      WHERE n.battle_id=? AND n.user_id=?`, id, users[2])).toEqual({ status: 'delivered', attempts: 1 });
    const notices = await api.request('/api/notifications', { headers: { Authorization: 'Bearer ' + tokens[2] } }, env);
    expect((await notices.json() as { notifications: { battle_id: string; type: string }[] }).notifications)
      .toEqual([expect.objectContaining({ battle_id: id, type: 'battle_ended' })]);
    expect((await api.request('/api/teams/battles/' + id + '/finish', {
      method: 'POST', headers: { Authorization: 'Bearer ' + tokens[role === 'host' ? 2 : 0] },
    }, env)).status).toBe(409);
    expect((await drainPushNotifications(env, { fetch: http })).claimed).toBe(0);
    expect(http).toHaveBeenCalledTimes(2); // OAuth plus exactly one FCM request.
  });

  it.each(['pending', 'rejected', 'unrelated', 'left team'])('denies ended pushes to a %s leader through the actual RPC', async state => {
    const id = activeRpcBattle();
    if (state === 'unrelated') {
      const unrelated = crypto.randomUUID();
      sql('INSERT INTO teams(id,name,owner_id) VALUES(?,?,?)', unrelated, 'PRIVATE UNRELATED TEAM', users[2]);
      sql('UPDATE users SET team_id=? WHERE id=?', unrelated, users[2]);
    } else {
      sql('UPDATE teams SET owner_id=? WHERE id=?', users[2], teams[1]);
      if (state !== 'left team') sql('UPDATE users SET team_id=? WHERE id=?', teams[1], users[2]);
      if (state === 'pending' || state === 'rejected') {
        sql('UPDATE team_battle_participants SET invitation_status=? WHERE battle_id=? AND team_id=?', state, id, teams[1]);
      }
    }
    await registerRpc();
    // Even an already saved row cannot bypass the event's recipient checks.
    notification(crypto.randomUUID(), users[2], 'battle_ended', id);
    const http = fakeHttp();
    vi.stubGlobal('fetch', http);
    await finishRpc(id);
    expect(http).not.toHaveBeenCalled();
    expect(rows('SELECT * FROM notification_push_outbox')).toHaveLength(0);
    expect(row('SELECT ended_early_at FROM team_battles WHERE id=?', id)?.ended_early_at).toBeTruthy();
  });

  it('rechecks replacement leader ownership after OAuth in the actual finish RPC', async () => {
    const id = activeRpcBattle();
    sql('UPDATE teams SET owner_id=? WHERE id=?', users[2], teams[1]);
    sql('UPDATE users SET team_id=? WHERE id=?', teams[1], users[2]);
    await registerRpc();
    const http = fakeHttp(() => { throw new Error('Former replacement leader must not receive FCM.'); }, () => {
      sql('UPDATE teams SET owner_id=? WHERE id=?', users[1], teams[1]);
    });
    vi.stubGlobal('fetch', http);
    await finishRpc(id);
    expect(http).toHaveBeenCalledTimes(1); // OAuth only, ownership was lost before send.
    expect(outbox()).toMatchObject({ status: 'discarded', last_error: 'inactive' });
    expect(row('SELECT ended_early_at FROM team_battles WHERE id=?', id)?.ended_early_at).toBeTruthy();
  });

  it.each([404, 410])('unregisters only the old binding on typed UNREGISTERED HTTP %i', async status => {
    await queued();
    const http = fakeHttp(() => Response.json({ error: { message: 'upstream private text', details: [
      { '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: 'UNREGISTERED' },
    ] } }, { status }));
    expect((await drainPushNotifications(env, { fetch: http })).discarded).toBe(1);
    expect(rows('SELECT * FROM notification_device_bindings')).toHaveLength(0);
    expect(rows('SELECT * FROM notification_push_outbox')).toHaveLength(0);
    expect(rows('SELECT * FROM notifications')).toHaveLength(1);
  });

  it('never unregisters a replacement binding if UNREGISTERED returns after a concurrent account switch', async () => {
    const { binding } = await queued();
    let replacement: string | undefined;
    const http = fakeHttp(async () => {
      replacement = await register(fcmToken, tokens[2]);
      return Response.json({ error: { details: [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: 'UNREGISTERED' }] } }, { status: 404 });
    });
    await drainPushNotifications(env, { fetch: http });
    expect(replacement).not.toBe(binding);
    expect(row('SELECT id FROM notification_device_bindings')).toEqual({ id: replacement });
  });

  it.each([404, 410, 429, 503])('retries HTTP %i without typed token unregistration and retains the binding', async status => {
    await queued();
    const http = fakeHttp(() => Response.json({ error: { status: 'NOT_FOUND', message: 'private ' + fcmToken } }, { status, headers: { 'Retry-After': '120' } }));
    expect((await drainPushNotifications(env, { fetch: http })).retried).toBe(1);
    expect(outbox()).toMatchObject({ status: 'pending', attempts: 1, last_error: 'transient', lease_id: null });
    expect(String(outbox()?.next_attempt_at)).toBe(row("SELECT datetime('now','+120 seconds') AS next")?.next);
    expect(JSON.stringify(outbox())).not.toContain(fcmToken);
    expect(rows('SELECT * FROM notification_device_bindings')).toHaveLength(1);
    expect((await drainPushNotifications(env, { fetch: http })).claimed).toBe(0);
    dueAgain();
    expect((await drainPushNotifications(env, { fetch: fakeHttp() })).delivered).toBe(1);
  });

  it.each([400, 403])('discards permanent HTTP %i without deleting a potentially valid token', async status => {
    await queued();
    expect((await drainPushNotifications(env, { fetch: fakeHttp(() => Response.json({ error: { message: fcmToken } }, { status })) })).discarded).toBe(1);
    expect(outbox()).toMatchObject({ status: 'discarded', last_error: 'rejected' });
    expect(rows('SELECT * FROM notification_device_bindings')).toHaveLength(1);
  });

  it('stops after five transient attempts and recovers an abandoned final lease', async () => {
    await queued();
    const http = fakeHttp(() => { throw new Error('private fetch error ' + fcmToken + privatePem); });
    for (let i = 0; i < 5; i++) { dueAgain(); await drainPushNotifications(env, { fetch: http }); }
    expect(outbox()).toMatchObject({ status: 'discarded', attempts: 5, last_error: 'exhausted' });
    sql("UPDATE notification_push_outbox SET status='pending',lease_id='crashed',lease_until=datetime('now','-1 second')");
    expect((await drainPushNotifications(env, { fetch: http })).claimed).toBe(0);
    expect(outbox()).toMatchObject({ status: 'discarded', last_error: 'exhausted' });
  });

  it('bounds a fetch ignoring AbortSignal, retries an ambiguous send, and preserves native dedupe IDs', async () => {
    const { binding, notice } = await queued();
    const bodies: unknown[] = [];
    const hanging = fakeHttp(init => { bodies.push(JSON.parse(String(init.body)).message.data); return new Promise<Response>(() => {}); });
    expect((await drainPushNotifications(env, { fetch: hanging, timeoutMs: 20 })).retried).toBe(1);
    expect(outbox()).toMatchObject({ status: 'pending', last_error: 'timeout', attempts: 1 });
    dueAgain();
    const succeeds = fakeHttp(init => { bodies.push(JSON.parse(String(init.body)).message.data); return Response.json({ name: 'fake' }); });
    expect((await drainPushNotifications(env, { fetch: succeeds })).delivered).toBe(1);
    expect(bodies).toEqual([0, 1].map(() => ({ notification_id: notice, battle_id: battleId, binding_id: binding, type: 'battle_invitation' })));
  });

  it('bounds OAuth response body reads, not only response headers', async () => {
    await queued();
    const http = vi.fn(async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{')); } }))) as typeof fetch;
    expect((await drainPushNotifications(env, { fetch: http, timeoutMs: 20 })).retried).toBe(1);
    expect(outbox()?.last_error).toBe('timeout');
  });

  it.each(['oversized', 'malformed'])('bounds and sanitizes %s upstream response bodies', async kind => {
    await queued();
    const body = kind === 'oversized' ? 'x'.repeat(17_000) : '{invalid json';
    const http = fakeHttp(() => new Response(body));
    expect((await drainPushNotifications(env, { fetch: http })).retried).toBe(1);
    expect(outbox()).toMatchObject({ status: 'pending', last_error: 'network' });
  });

  it('bounds total drain time and leaves later recipients queued', async () => {
    await queued();
    await register('second-device');
    await enqueueBattleNotificationPush(db, battleId);
    // Real timers can fire just before the wall-clock deadline on CI. Advance
    // the observed clock explicitly once the first request stalls, so this
    // tests the batch cutoff rather than scheduler rounding at a 30ms boundary.
    const started = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(started);
    const http = fakeHttp(() => {
      clock.mockReturnValue(started + 31);
      return new Promise<Response>(() => {});
    });
    const result = await drainPushNotifications(env, { fetch: http, budgetMs: 30, timeoutMs: 1000 });
    expect(result).toMatchObject({ claimed: 1, delivered: 0, retried: 1 });
    expect(rows('SELECT attempts FROM notification_push_outbox ORDER BY id')).toEqual([{ attempts: 1 }, { attempts: 0 }]);
  });

  it('shares OAuth within a bounded batch and prevents duplicate sends across concurrent drainers', async () => {
    await queued();
    await register('second-device');
    await enqueueBattleNotificationPush(db, battleId);
    const http = fakeHttp();
    const results = await Promise.all([drainPushNotifications(env, { fetch: http }), drainPushNotifications(env, { fetch: http })]);
    expect(results.reduce((sum, result) => sum + result.delivered, 0)).toBe(2);
    const pushes = http.mock.calls.filter(call => String(call[0]) === pushEndpoint);
    expect(pushes).toHaveLength(2);
    expect(new Set(pushes.map(call => JSON.parse(String(call[1]?.body)).message.data.binding_id)).size).toBe(2);
  });

  it('honors batch size and reclaims abandoned non-final leases', async () => {
    await queued();
    await register('second-device');
    await enqueueBattleNotificationPush(db, battleId);
    sql("UPDATE notification_push_outbox SET lease_id='crashed',lease_until=datetime('now','-1 second'),attempts=1");
    const http = fakeHttp();
    expect((await drainPushNotifications(env, { fetch: http, limit: 1 })).delivered).toBe(1);
    expect(rows("SELECT * FROM notification_push_outbox WHERE status='pending'")).toHaveLength(1);
    expect((await drainPushNotifications(env, { fetch: http, limit: 1 })).delivered).toBe(1);
  });

  it('keeps notifications committed when enqueue, signing, OAuth or storage delivery fails', async () => {
    const { notice } = await queued();
    const broken = { prepare: () => { throw new Error('private DB detail ' + fcmToken); } } as unknown as D1Database;
    expect(await enqueueNotificationPush(broken, notice)).toEqual({ enqueued: 0, failed: true });
    expect((await drainPushNotifications({ ...env, DB: broken }, { fetch: fakeHttp() })).failed).toBe(true);
    const http = fakeHttp();
    expect((await drainPushNotifications({ ...env, FCM_PRIVATE_KEY: 'invalid private key' }, { fetch: http })).retried).toBe(1);
    expect(http).not.toHaveBeenCalled();
    expect(outbox()?.last_error).toBe('oauth');
    dueAgain();
    const denied = vi.fn(async () => Response.json({ error: 'private ' + fcmToken }, { status: 401 })) as typeof fetch;
    expect((await drainPushNotifications(env, { fetch: denied })).retried).toBe(1);
    expect(row('SELECT id FROM notifications WHERE id=?', notice)?.id).toBe(notice);
    expect(outbox()?.last_error).toBe('oauth');
  });

  it('is disabled without service account configuration and never consumes pending retries', async () => {
    await queued();
    const http = fakeHttp();
    expect((await drainPushNotifications({ DB: db }, { fetch: http })).disabled).toBe(true);
    expect((await drainPushNotifications({ ...env, FCM_PROJECT_ID: 'fixture/redirect' }, { fetch: http })).disabled).toBe(true);
    expect(http).not.toHaveBeenCalled();
    expect(outbox()?.attempts).toBe(0);
  });
});
