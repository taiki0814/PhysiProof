import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { SQLInputValue } from 'node:sqlite';
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { battleInvitationNotificationStatements } from './battleNotifications';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
let sqlite: InstanceType<typeof DatabaseSync>;
type Statement = { execute(): void };
const db = {
  prepare(sql: string) {
    return { bind: (...args: SQLInputValue[]) => ({ execute: () => sqlite.prepare(sql).run(...args) }) };
  },
} as unknown as D1Database;

function batch(statements: D1PreparedStatement[]) {
  sqlite.exec('BEGIN');
  try {
    for (const statement of statements) (statement as unknown as Statement).execute();
    sqlite.exec('COMMIT');
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}
const notify = (teams = ['away', 'third'], battle = 'battle', host = 'ホーム') =>
  battleInvitationNotificationStatements(db, battle, host, teams);
const notices = () => sqlite.prepare('SELECT * FROM notifications ORDER BY user_id').all();
const exec = (sql: string) => sqlite.exec(sql);

beforeEach(() => {
  // Only an isolated, disposable DB is used; no application route or remote DB.
  sqlite = new DatabaseSync(':memory:');
  exec('PRAGMA foreign_keys = ON');
  for (const migration of [
    '0001_initial_schema.sql', '0021_add_rpg_stats_and_notifications.sql',
    '0022_add_team_support.sql', '0024_add_team_battles.sql',
    '0025_add_multi_team_battle_participants.sql', '0026_add_team_battle_cancellation.sql',
    '0027_add_team_battle_hidden_history.sql',
  ]) exec(readFileSync(new URL(`../../migrations/${migration}`, import.meta.url), 'utf8'));
  for (const user of ['sender', 'leader', 'third-leader', 'member', 'outsider', 'successor']) {
    sqlite.prepare('INSERT INTO users (id, login_id, password_hash, name) VALUES (?, ?, ?, ?)')
      .run(user, user, 'fixture', user);
  }
  exec(`
    INSERT INTO teams (id, name, owner_id) VALUES
      ('home', 'ホーム', 'sender'), ('away', '相手', 'leader'),
      ('third', '第三', 'third-leader'), ('outside', '部外', 'outsider');
    UPDATE users SET team_id = 'home' WHERE id = 'sender';
    UPDATE users SET team_id = 'away' WHERE id IN ('leader', 'member', 'successor');
    UPDATE users SET team_id = 'third' WHERE id = 'third-leader';
    UPDATE users SET team_id = 'outside' WHERE id = 'outsider';
    INSERT INTO team_battles (id, team_a_id, team_b_id, created_by, starts_at, ends_at)
      VALUES ('battle', 'home', 'away', 'sender', datetime('now', '+1 day'), datetime('now', '+2 days'));
    INSERT INTO team_battle_participants (battle_id, team_id, role, invitation_status) VALUES
      ('battle', 'home', 'host', 'accepted'), ('battle', 'away', 'opponent', 'pending'),
      ('battle', 'third', 'opponent', 'pending');
    INSERT INTO notifications (id, user_id, title, message, type) VALUES ('old', 'member', '以前の通知', '履歴', 'level_up');
  `);
  exec(readFileSync(new URL('../../migrations/0048_battle_notifications.sql', import.meta.url), 'utf8'));
});
afterEach(() => sqlite.close());

describe('transactional battle invitation notifications', () => {
  it('prepares without delivery and notifies only participating current opponent leaders', () => {
    const statements = notify(['home', 'away', 'third', 'outside', 'missing', 'away']);
    expect(notices()).toHaveLength(1);
    batch(statements);
    const invitations = notices().filter(n => n.type === 'battle_invitation');
    expect(invitations.map(n => n.user_id)).toEqual(['leader', 'third-leader']);
    for (const notice of invitations) {
      expect(notice).toMatchObject({ battle_id: 'battle', is_read: 0, title: 'チーム対戦の申し込み' });
      expect(notice.message).toContain('「ホーム」から');
      expect(notice.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(invitations[0].id).not.toBe(invitations[1].id);
    expect(notify([])).toEqual([]);
  });

  it('is idempotent per battle/leader without replacing IDs, timestamps or read status', () => {
    batch(notify());
    exec("UPDATE notifications SET is_read = 1 WHERE user_id = 'leader'");
    const before = notices();
    batch(notify());
    expect(notices()).toEqual(before);
    exec("INSERT INTO notifications (id,user_id,title,message,type,battle_id) VALUES ('other','leader','Other','Other','level_up','battle')");
    expect(notices()).toHaveLength(before.length + 1);
  });

  it('resolves leadership and membership at execution time, including transfers', () => {
    const statements = notify();
    exec("UPDATE teams SET owner_id = 'successor' WHERE id = 'away'; UPDATE users SET team_id = 'outside' WHERE id = 'third-leader'");
    batch(statements);
    expect(notices().filter(n => n.type === 'battle_invitation').map(n => n.user_id)).toEqual(['successor']);
  });

  it('does not notify the sender even if a malformed opponent team names them owner', () => {
    exec("UPDATE teams SET owner_id = 'sender' WHERE id = 'away'; UPDATE users SET team_id = 'away' WHERE id = 'sender'");
    batch(notify(['away']));
    expect(notices()).toHaveLength(1);
  });

  it.each([
    "UPDATE team_battle_participants SET invitation_status = 'accepted' WHERE team_id = 'away'",
    "UPDATE team_battle_participants SET invitation_status = 'rejected' WHERE team_id = 'away'",
    "UPDATE team_battles SET status = 'accepted'",
    "UPDATE team_battles SET status = 'rejected'",
    "UPDATE team_battles SET cancelled_at = CURRENT_TIMESTAMP",
    "UPDATE team_battles SET starts_at = datetime('now', '-1 hour')",
    "DELETE FROM team_battle_participants WHERE team_id = 'away'",
  ])('skips an invitation no longer actionable: %s', sql => {
    const statements = notify(['away']);
    exec(sql);
    batch(statements);
    expect(notices()).toHaveLength(1);
  });

  it('inserts in the same creation transaction and rolls back with it on failure', () => {
    exec("DELETE FROM team_battle_participants; DELETE FROM team_battles");
    batch([
      db.prepare(`INSERT INTO team_battles (id,team_a_id,team_b_id,created_by,starts_at,ends_at)
        VALUES ('battle','home','away','sender',datetime('now','+1 day'),datetime('now','+2 days'))`).bind(),
      db.prepare("INSERT INTO team_battle_participants (battle_id,team_id,role) VALUES ('battle','away','opponent')").bind(),
      ...notify(['away']),
    ]);
    expect(notices().filter(n => n.type === 'battle_invitation')).toHaveLength(1);
    exec("DELETE FROM notifications WHERE type = 'battle_invitation'");
    exec(`CREATE TRIGGER fail_notice BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'fixture failure'); END`);
    expect(() => batch([
      db.prepare("UPDATE teams SET name = 'must rollback' WHERE id = 'away'").bind(), ...notify(['away']),
    ])).toThrow('fixture failure');
    expect(sqlite.prepare("SELECT name FROM teams WHERE id = 'away'").get()?.name).toBe('相手');
  });

  it('binds arbitrary display names as data, without exposing IDs in human text', () => {
    const name = "Team '); DELETE FROM notifications; --";
    batch(notify(['away'], 'battle', name));
    expect(notices()).toHaveLength(2);
    expect(notices().find(n => n.type === 'battle_invitation')?.message).toBe(
      `「${name}」からチーム対戦の申し込みが届きました。対戦内容を確認して、承認または辞退してください。`,
    );
  });

  it('keeps legacy and invitation history on battle hiding/deletion and enforces the FK', () => {
    batch(notify(['away']));
    exec("INSERT INTO team_battle_hidden_history (battle_id,user_id) VALUES ('battle','leader')");
    expect(notices()).toHaveLength(2);
    exec("DELETE FROM team_battles WHERE id = 'battle'");
    expect(notices()).toHaveLength(2);
    expect(notices().every(n => n.battle_id === null)).toBe(true);
    expect(() => exec("UPDATE notifications SET battle_id = 'missing'")).toThrow(/FOREIGN KEY/);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
