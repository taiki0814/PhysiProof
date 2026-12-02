import type { D1Database } from '@cloudflare/workers-types';
import { importPKCS8, SignJWT } from 'jose';

export type PushNotificationEnv = {
  DB: D1Database;
  FCM_PROJECT_ID?: string;
  FCM_CLIENT_EMAIL?: string;
  FCM_PRIVATE_KEY?: string;
};
export type PushEnqueueResult = { enqueued: number; failed: boolean };
export type PushDrainResult = {
  claimed: number; delivered: number; retried: number; discarded: number;
  disabled: boolean; failed: boolean;
};
export type PushDrainOptions = {
  fetch?: typeof fetch;
  /** Default 10, maximum 20. Concurrent drains use SQL leases. */
  limit?: number;
  /** Per HTTP request, including body consumption. Default 5000, maximum 10000. */
  timeoutMs?: number;
  /** Total drain budget, default 25000, maximum 30000 milliseconds. */
  budgetMs?: number;
};

const oauthEndpoint = 'https://oauth2.googleapis.com/token';
const messagingScope = 'https://www.googleapis.com/auth/firebase.messaging';
const maxAttempts = 5;

// Both enqueue and every send derive authorization from saved application events.
// No title, message, user/team metadata, location, or client-supplied payload is sent.
const eligibleEvent = `b.cancelled_at IS NULL AND (
  (n.type='battle_invitation' AND b.status='pending' AND julianday(b.starts_at)>julianday('now')
    AND EXISTS (SELECT 1 FROM team_battle_participants p
      JOIN teams t ON t.id=p.team_id JOIN users leader ON leader.id=t.owner_id AND leader.team_id=t.id
      WHERE p.battle_id=b.id AND p.role='opponent' AND p.invitation_status='pending'
        AND leader.id=n.user_id AND t.id<>b.team_a_id AND leader.id<>b.created_by))
  OR (n.type='battle_ended' AND b.status='accepted' AND julianday(b.ends_at)<=julianday('now')
    AND (EXISTS (SELECT 1 FROM team_battle_members m WHERE m.battle_id=b.id AND m.user_id=n.user_id)
      OR EXISTS (SELECT 1 FROM team_battle_participants p
        JOIN teams t ON t.id=p.team_id
        JOIN users leader ON leader.id=t.owner_id AND leader.team_id=t.id
        WHERE p.battle_id=b.id AND p.invitation_status='accepted' AND leader.id=n.user_id)))
)`;
const eventExpiry = `datetime(MIN(julianday(n.created_at)+1,
  CASE WHEN n.type='battle_invitation' THEN julianday(b.starts_at) ELSE julianday(b.ends_at)+1 END))`;

async function enqueue(db: D1Database, column: 'n.id' | 'n.battle_id' | null, id?: string): Promise<PushEnqueueResult> {
  try {
    const statement = db.prepare(`INSERT INTO notification_push_outbox(notification_id,binding_id,expires_at)
      SELECT n.id,d.id,MIN(${eventExpiry},datetime(s.expires_at)) FROM notifications n
      JOIN team_battles b ON b.id=n.battle_id
      JOIN notification_device_bindings d ON d.user_id=n.user_id
      JOIN auth_sessions s ON s.token_hash=d.session_hash AND s.user_id=d.user_id
      JOIN users u ON u.id=s.user_id
      WHERE ${column ? `${column}=?` : '1=1'} AND s.expires_at>CURRENT_TIMESTAMP
        AND n.type IN ('battle_invitation','battle_ended') AND n.battle_id IS NOT NULL
        AND n.created_at>=date('now','-1 day') AND ${eligibleEvent}
        AND julianday(${eventExpiry})>julianday('now')
        AND NOT EXISTS (SELECT 1 FROM notification_push_outbox o WHERE o.notification_id=n.id AND o.binding_id=d.id)
      ${column ? '' : 'ORDER BY n.created_at,n.id,d.id LIMIT 100'}
      ON CONFLICT(notification_id,binding_id) DO NOTHING`);
    const inserted = await (column ? statement.bind(id!) : statement).run();
    return { enqueued: inserted.meta.changes, failed: false };
  } catch {
    // Enqueue is deliberately outside the invitation transaction and never throws.
    return { enqueued: 0, failed: true };
  }
}

/** Invoke after committing a saved notification, never inside its transaction. */
export function enqueueNotificationPush(db: D1Database, notificationId: string): Promise<PushEnqueueResult> {
  return enqueue(db, 'n.id', notificationId);
}

/** Invoke after create/end; only eligible, already saved notification rows enqueue. */
export function enqueueBattleNotificationPush(db: D1Database, battleId: string): Promise<PushEnqueueResult> {
  return enqueue(db, 'n.battle_id', battleId);
}

type FailureCode = 'network' | 'timeout' | 'oauth' | 'transient' | 'rejected';
class PushFailure extends Error {
  constructor(readonly code: FailureCode) { super('Push delivery unavailable.'); }
}
type HttpResult = { status: number; ok: boolean; headers: Headers; body: any };

async function requestJson(fetcher: typeof fetch, url: string, init: RequestInit, timeoutMs: number): Promise<HttpResult> {
  const controller = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetcher(url, { ...init, redirect: 'error', signal: controller.signal });
        reader = response.body?.getReader();
        if (controller.signal.aborted) throw new PushFailure('timeout');
        const bytes = new Uint8Array(16_384);
        let length = 0;
        if (reader) while (true) {
          const chunk = await reader.read();
          if (controller.signal.aborted) throw new PushFailure('timeout');
          if (chunk.done) break;
          if (length + chunk.value.byteLength > bytes.byteLength) throw new PushFailure('network');
          bytes.set(chunk.value, length);
          length += chunk.value.byteLength;
        }
        // Treat malformed upstream responses as retryable, without retaining them.
        const body: unknown = length ? JSON.parse(new TextDecoder().decode(bytes.subarray(0, length))) : null;
        return { status: response.status, ok: response.ok, headers: response.headers, body };
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new PushFailure('timeout')); }, timeoutMs);
      }),
    ]);
  } catch (error) {
    throw error instanceof PushFailure ? error : new PushFailure('network');
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    // Cancellation also bounds streams/fakes which fail to honor AbortSignal.
    controller.abort();
    if (reader) void reader.cancel().catch(() => {});
  }
}

async function accessToken(env: PushNotificationEnv, fetcher: typeof fetch, timeoutMs: number) {
  try {
    const key = await importPKCS8(env.FCM_PRIVATE_KEY!.replace(/\\n/g, '\n'), 'RS256');
    const now = Math.floor(Date.now() / 1000);
    const assertion = await new SignJWT({ scope: messagingScope })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(env.FCM_CLIENT_EMAIL!).setAudience(oauthEndpoint)
      .setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
    const response = await requestJson(fetcher, oauthEndpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    }, timeoutMs);
    if (!response.ok || typeof response.body?.access_token !== 'string'
      || !/^[\x21-\x7e]{1,4096}$/.test(response.body.access_token)
      || response.body.token_type !== 'Bearer' || !Number.isFinite(response.body.expires_in)
      || response.body.expires_in < 60) throw new PushFailure('oauth');
    return response.body.access_token as string;
  } catch (error) {
    throw error instanceof PushFailure ? error : new PushFailure('oauth');
  }
}

type Delivery = {
  id: number; notification_id: string; binding_id: string; attempts: number;
  token: string; battle_id: string; type: 'battle_invitation' | 'battle_ended'; expires_at: string;
};

function bounded(value: number | undefined, fallback: number, maximum: number) {
  return value !== undefined && Number.isFinite(value) ? Math.max(1, Math.min(maximum, Math.floor(value))) : fallback;
}

async function finish(db: D1Database, id: number, lease: string, status: 'delivered' | 'discarded' | 'expired', error: string | null = null) {
  await db.prepare(`UPDATE notification_push_outbox SET status=?,last_error=?,lease_id=NULL,lease_until=NULL,
    delivered_at=CASE WHEN ?='delivered' THEN CURRENT_TIMESTAMP ELSE NULL END
    WHERE id=? AND lease_id=? AND status='pending'`).bind(status, error, status, id, lease).run();
}

async function retry(db: D1Database, row: { id: number; attempts: number }, lease: string, code: FailureCode, retryAfter?: string | null) {
  if (row.attempts >= maxAttempts) {
    await finish(db, row.id, lease, 'discarded', 'exhausted');
    return false;
  }
  const base = 60 * 2 ** (row.attempts - 1);
  const requested = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter)
    : retryAfter ? (Date.parse(retryAfter) - Date.now()) / 1000 : 0;
  const delay = Math.ceil(Math.min(3600, Math.max(base, Number.isFinite(requested) ? requested : 0)));
  await db.prepare(`UPDATE notification_push_outbox SET last_error=?,next_attempt_at=datetime('now',?),
    lease_id=NULL,lease_until=NULL WHERE id=? AND lease_id=? AND status='pending'`)
    .bind(code, `+${delay} seconds`, row.id, lease).run();
  return true;
}

/** Safe to call via waitUntil after enqueue, and from the parent's scheduled worker.
 * Delivery is at least once: Android must dedupe (binding_id, notification_id) and
 * reject messages for a binding other than its current signed-in binding. An
 * already in-flight FCM request cannot be recalled on logout/account switch.
 */
export async function drainPushNotifications(env: PushNotificationEnv, options: PushDrainOptions = {}): Promise<PushDrainResult> {
  const result: PushDrainResult = { claimed: 0, delivered: 0, retried: 0, discarded: 0, disabled: false, failed: false };
  if (!env.FCM_PROJECT_ID || !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(env.FCM_PROJECT_ID)
    || !env.FCM_CLIENT_EMAIL || !env.FCM_PRIVATE_KEY) {
    result.disabled = true;
    return result;
  }
  const db = env.DB;
  const fetcher = options.fetch ?? fetch;
  const limit = bounded(options.limit, 10, 20);
  const timeout = bounded(options.timeoutMs, 5000, 10_000);
  const deadline = Date.now() + bounded(options.budgetMs, 25_000, 30_000);
  let bearer: string | undefined;
  try {
    // Recover the commit/enqueue gap (or a failed post-commit enqueue) from saved
    // events on cron. Bound discovery and exclude all terminal/delivered rows.
    const discovered = await enqueue(db, null);
    if (discovered.failed) result.failed = true;
    await db.prepare(`UPDATE notification_push_outbox SET status='expired',lease_id=NULL,lease_until=NULL
      WHERE status='pending' AND expires_at<=CURRENT_TIMESTAMP AND (lease_until IS NULL OR lease_until<=CURRENT_TIMESTAMP)`).run();
    // A crashed final attempt cannot leave a permanently pending row.
    await db.prepare(`UPDATE notification_push_outbox SET status='discarded',last_error='exhausted',lease_id=NULL,lease_until=NULL
      WHERE status='pending' AND attempts>=? AND (lease_until IS NULL OR lease_until<=CURRENT_TIMESTAMP)`).bind(maxAttempts).run();
    for (let index = 0; index < limit && Date.now() < deadline; index++) {
      const lease = crypto.randomUUID();
      const claimed = await db.prepare(`UPDATE notification_push_outbox
        SET lease_id=?,lease_until=datetime('now','+60 seconds'),attempts=attempts+1
        WHERE id=(SELECT id FROM notification_push_outbox WHERE status='pending'
          AND attempts<? AND next_attempt_at<=CURRENT_TIMESTAMP AND expires_at>CURRENT_TIMESTAMP
          AND (lease_until IS NULL OR lease_until<=CURRENT_TIMESTAMP) ORDER BY next_attempt_at,id LIMIT 1)
        RETURNING id,attempts`).bind(lease, maxAttempts).first<{ id: number; attempts: number }>();
      if (!claimed) break;
      result.claimed++;
      try {
        // OAuth may take seconds. Check ownership again AFTER it completes and
        // immediately before fetch, rather than trusting the enqueue/claim state.
        if (!bearer) bearer = await accessToken(env, fetcher, Math.min(timeout, Math.max(1, deadline - Date.now())));
        const row = await db.prepare(`SELECT o.id,o.notification_id,o.binding_id,o.attempts,d.token,
          n.battle_id,n.type,MIN(o.expires_at,${eventExpiry},datetime(s.expires_at)) AS expires_at
          FROM notification_push_outbox o JOIN notifications n ON n.id=o.notification_id
          JOIN team_battles b ON b.id=n.battle_id
          JOIN notification_device_bindings d ON d.id=o.binding_id AND d.user_id=n.user_id
          JOIN auth_sessions s ON s.token_hash=d.session_hash AND s.user_id=d.user_id
          JOIN users u ON u.id=s.user_id
          WHERE o.id=? AND o.lease_id=? AND o.lease_until>CURRENT_TIMESTAMP AND o.status='pending'
            AND s.expires_at>CURRENT_TIMESTAMP AND o.expires_at>CURRENT_TIMESTAMP AND ${eligibleEvent}`)
          .bind(claimed.id, lease).first<Delivery>();
        if (!row) {
          await finish(db, claimed.id, lease, 'discarded', 'inactive');
          result.discarded++;
          continue;
        }
        const ttl = Math.floor((Date.parse(row.expires_at.replace(' ', 'T') + 'Z') - Date.now()) / 1000);
        if (ttl <= 0 || Date.now() >= deadline) {
          if (ttl <= 0) { await finish(db, row.id, lease, 'expired'); result.discarded++; }
          else if (await retry(db, row, lease, 'timeout')) result.retried++; else result.discarded++;
          continue;
        }
        const response = await requestJson(fetcher, `https://fcm.googleapis.com/v1/projects/${env.FCM_PROJECT_ID}/messages:send`, {
          method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: {
            token: row.token,
            data: { notification_id: row.notification_id, battle_id: row.battle_id, binding_id: row.binding_id, type: row.type },
            android: { priority: 'HIGH', ttl: `${ttl}s` },
          } }),
        }, Math.min(timeout, Math.max(1, deadline - Date.now())));
        if (response.ok) {
          await finish(db, row.id, lease, 'delivered');
          result.delivered++;
        } else if ((response.status === 404 || response.status === 410)
          && Array.isArray(response.body?.error?.details) && response.body.error.details.some((detail: any) =>
            detail?.['@type'] === 'type.googleapis.com/google.firebase.fcm.v1.FcmError' && detail.errorCode === 'UNREGISTERED')) {
          // Delete this generation only. A concurrent rebind has a different UUID.
          await db.prepare('DELETE FROM notification_device_bindings WHERE id=? AND token=?').bind(row.binding_id, row.token).run();
          result.discarded++;
        } else if ([401, 404, 408, 410, 429].includes(response.status) || response.status >= 500) {
          if (response.status === 401) bearer = undefined;
          if (await retry(db, row, lease, 'transient', response.headers.get('Retry-After'))) result.retried++;
          else result.discarded++;
        } else {
          await finish(db, row.id, lease, 'discarded', 'rejected');
          result.discarded++;
        }
      } catch (error) {
        const code = error instanceof PushFailure ? error.code : 'network';
        if (await retry(db, claimed, lease, code)) result.retried++; else result.discarded++;
        // A credential failure affects every recipient. Leave the rest queued.
        if (code === 'oauth') break;
      }
    }
  } catch {
    // SQL failures leave the lease recoverable; nothing escapes to the parent or logs.
    result.failed = true;
  }
  return result;
}
