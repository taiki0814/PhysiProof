import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import type { D1Database } from '@cloudflare/workers-types';
import { territoryPrivacyUpdateSchema } from '@my-app/shared';
import { firebaseAuth } from '../middleware/auth';

type Env = { Bindings: { DB: D1Database }; Variables: { firebaseUser: { sub: string } } };

// Callers supply only static SQL expressions. Both directions of a block take
// priority over mutual public consent and an explicit grant.
export function canViewTerritory(owner: string, viewer: string) {
  return `(${owner}=${viewer} OR EXISTS (
    SELECT 1 FROM territory_privacy p
    LEFT JOIN territory_privacy v ON v.user_id=${viewer}
    WHERE p.user_id=${owner}
      AND NOT EXISTS (SELECT 1 FROM json_each(p.blocked) WHERE value=${viewer})
      AND NOT EXISTS (SELECT 1 FROM json_each(v.blocked) WHERE value=${owner})
      AND ((p.worldwide=1 AND v.worldwide=1)
        OR (p.worldwide=0 AND EXISTS (SELECT 1 FROM json_each(p.shared_with) WHERE value=${viewer})))
  ))`;
}

type PrivacyRow = { worldwide: number; shared_with: string; blocked: string; revision: number };
async function readSettings(db: D1Database, user: string) {
  const row = await db.prepare('SELECT worldwide,shared_with,blocked,revision FROM territory_privacy WHERE user_id=?')
    .bind(user).first<PrivacyRow>();
  const shared_with=JSON.parse(row?.shared_with ?? '[]') as string[];
  const blocked=JSON.parse(row?.blocked ?? '[]') as string[];
  const people = shared_with.length || blocked.length
    ? (await db.prepare('SELECT id,name,login_id FROM users WHERE id IN (SELECT value FROM json_each(?))')
        .bind(JSON.stringify([...shared_with,...blocked])).all<{id:string;name:string;login_id:string}>()).results
    : [];
  return {worldwide:row?.worldwide === 1,shared_with,blocked,revision:row?.revision ?? 0,people};

}

export const territoryPrivacyRoutes = new Hono<Env>()
  .use('*', async (c,next) => { c.header('Cache-Control','private, no-store'); await next(); })
  .use('*', firebaseAuth)
  .get('/', async c => c.json(await readSettings(c.env.DB,c.get('firebaseUser').sub)))
  .put('/', zValidator('json',territoryPrivacyUpdateSchema), async c => {
    const user = c.get('firebaseUser').sub;
    const { worldwide, shared_with, blocked, revision } = c.req.valid('json');
    if (shared_with.includes(user) || blocked.includes(user)) return c.json({error:'自分自身は選択できません。'},400);
    const conflicts = new Set(blocked);
    const selected = shared_with.filter(id => !conflicts.has(id));
    const db = c.env.DB;
    const result = await db.prepare(`
      INSERT INTO territory_privacy(user_id,worldwide,shared_with,blocked,revision)
      SELECT ?,?,
        (SELECT json_group_array(u.id) FROM json_each(?) e JOIN users u ON u.id=e.value),
        (SELECT json_group_array(u.id) FROM json_each(?) e JOIN users u ON u.id=e.value),1
      WHERE ?=0 OR EXISTS(SELECT 1 FROM territory_privacy WHERE user_id=?)
      ON CONFLICT(user_id) DO UPDATE SET
        worldwide=excluded.worldwide, shared_with=excluded.shared_with, blocked=excluded.blocked,
        revision=territory_privacy.revision+1, decided_at=CURRENT_TIMESTAMP
      WHERE territory_privacy.revision=?
    `).bind(user,Number(worldwide),JSON.stringify(selected),JSON.stringify(blocked),revision,user,revision).run();
    if (!result.meta.changes) return c.json({error:'別の画面で設定が変わりました。設定を開き直してください。'},409);
    return c.json(await readSettings(db,user));
  });
