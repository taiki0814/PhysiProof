import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { notificationDeviceRegistrationSchema } from '@my-app/shared';
import { tokenHash } from '../services/authSession';

type Env = {
  Bindings: { DB: D1Database };
  Variables: { pushUserId: string; pushSessionHash: string };
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const activeCaller = `EXISTS (SELECT 1 FROM auth_sessions s JOIN users u ON u.id=s.user_id
  WHERE s.token_hash=? AND s.user_id=? AND s.expires_at>CURRENT_TIMESTAMP)`;

/** Mount at /notifications/devices. No Firebase identity or client user ID is accepted. */
export const notificationDeviceRoutes = new Hono<Env>()
  .onError((error, c) => {
    // Never pass database exceptions (which may contain bound tokens) to the
    // parent's logger/error handler or expose their messages to a client.
    if (error instanceof Error && error.message.includes('android_push_binding_limit')) {
      return c.json({ error: 'Device binding limit reached.' }, 429);
    }
    return c.json({ error: 'Device registration unavailable.' }, 503);
  })
  .use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    const match = /^Bearer ([a-f0-9]{64})$/.exec(c.req.header('Authorization') ?? '');
    if (!match) return c.json({ error: 'Authentication required.' }, 401);
    const sessionHash = await tokenHash(match[1]);
    const owner = await c.env.DB.prepare(`SELECT s.user_id FROM auth_sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=? AND s.expires_at>CURRENT_TIMESTAMP`).bind(sessionHash).first<{ user_id: string }>();
    if (!owner) return c.json({ error: 'Authentication required.' }, 401);
    c.set('pushUserId', owner.user_id);
    c.set('pushSessionHash', sessionHash);
    await next();
  })
  .post('/', async c => {
    // Bound the stream as well as the decoded token; escaped JSON can be larger
    // than its token. No request body is ever included in an error.
    const reader = c.req.raw.body?.getReader();
    if (!reader) return c.json({ error: 'Invalid device token.' }, 400);
    const buffer = new Uint8Array(32_768);
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (length + value.byteLength > buffer.byteLength) {
          void reader.cancel().catch(() => {});
          return c.json({ error: 'Request too large.' }, 413);
        }
        buffer.set(value, length);
        length += value.byteLength;
      }
    } finally { reader.releaseLock(); }
    let input: unknown;
    try { input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length))); }
    catch { return c.json({ error: 'Invalid device token.' }, 400); }
    const registration = notificationDeviceRegistrationSchema.safeParse(input);
    if (!registration.success) {
      return c.json({ error: 'Invalid device token.' }, 400);
    }
    const { token } = registration.data;
    const db = c.env.DB;
    const userId = c.get('pushUserId');
    const sessionHash = c.get('pushSessionHash');
    const fcmHash = await tokenHash(token);
    const results = await db.batch<{ id: string }>([
      // Expired sessions do not consume a user's active quota.
      db.prepare(`DELETE FROM notification_device_bindings
        WHERE (user_id=? OR token_hash=?) AND NOT EXISTS (
          SELECT 1 FROM auth_sessions s JOIN users u ON u.id=s.user_id
          WHERE s.token_hash=notification_device_bindings.session_hash
            AND s.user_id=notification_device_bindings.user_id AND s.expires_at>CURRENT_TIMESTAMP)
          AND ${activeCaller}`).bind(userId, fcmHash, sessionHash, userId),
      // Account/session switches get a new UUID and cascade-delete old outbox
      // entries. A later constraint failure rolls this deletion back atomically.
      db.prepare(`DELETE FROM notification_device_bindings WHERE token_hash=?
        AND (user_id<>? OR session_hash<>?) AND ${activeCaller}`)
        .bind(fcmHash, userId, sessionHash, sessionHash, userId),
      db.prepare(`INSERT INTO notification_device_bindings(id,user_id,session_hash,token_hash,token)
        SELECT ?,s.user_id,s.token_hash,?,? FROM auth_sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.user_id=? AND s.expires_at>CURRENT_TIMESTAMP
        ON CONFLICT(token_hash) DO UPDATE SET token=excluded.token, updated_at=CURRENT_TIMESTAMP
          WHERE notification_device_bindings.user_id=excluded.user_id
            AND notification_device_bindings.session_hash=excluded.session_hash
        RETURNING id`).bind(crypto.randomUUID(), fcmHash, token, sessionHash, userId),
    ]);
    const binding = results[2].results[0];
    if (!binding) return c.json({ error: 'Authentication required.' }, 401);
    return c.json({ success: true as const, binding_id: binding.id });
  })
  .delete('/:id', async c => {
    const id = c.req.param('id');
    if (!uuid.test(id)) return c.json({ error: 'Invalid binding ID.' }, 400);
    // Any active session of the owner may unregister; other owners learn nothing.
    const removed = await c.env.DB.prepare(`DELETE FROM notification_device_bindings
      WHERE id=? AND user_id=? AND ${activeCaller} RETURNING id`)
      .bind(id, c.get('pushUserId'), c.get('pushSessionHash'), c.get('pushUserId')).first();
    if (!removed) return c.json({ error: 'Device binding not found.' }, 404);
    return c.json({ success: true as const });
  });
