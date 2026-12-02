-- Keep notification history when a battle is physically removed.
ALTER TABLE notifications ADD COLUMN battle_id TEXT REFERENCES team_battles(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX idx_notifications_battle_invitation_leader
  ON notifications(battle_id, user_id)
  WHERE type = 'battle_invitation';

CREATE UNIQUE INDEX idx_notifications_battle_ended_recipient
  ON notifications(battle_id, user_id)
  WHERE type = 'battle_ended';
