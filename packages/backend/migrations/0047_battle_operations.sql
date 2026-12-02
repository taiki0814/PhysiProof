ALTER TABLE team_battles ADD COLUMN planned_ends_at TEXT;
ALTER TABLE team_battles ADD COLUMN ended_early_at TEXT;
ALTER TABLE team_battles ADD COLUMN ended_early_by TEXT REFERENCES users(id);
ALTER TABLE team_battle_members ADD COLUMN admitted_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z';

CREATE TABLE team_battle_member_decisions (
  battle_id TEXT NOT NULL REFERENCES team_battles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team_id TEXT NOT NULL REFERENCES teams(id),
  decision TEXT NOT NULL CHECK(decision IN ('accept','reject')),
  decided_by TEXT NOT NULL REFERENCES users(id),
  decided_at TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  PRIMARY KEY (battle_id,user_id)
);
CREATE INDEX idx_battle_member_decisions_team ON team_battle_member_decisions(battle_id,team_id);

-- Legacy shared-map ledgers used second precision. An early finish has a
-- millisecond cutoff, so their triggers must use the same authoritative clock.
-- Preserve all saved events and the original ownership-delta rules.
DROP TRIGGER battle_area_insert;
DROP TRIGGER battle_area_delete;
DROP TRIGGER battle_area_update;

CREATE TRIGGER battle_area_insert AFTER INSERT ON territories
WHEN NEW.team_id IS NOT NULL AND NEW.area_sqm <> 0
BEGIN
  INSERT INTO team_battle_area_events (battle_id,team_id,territory_id,area_delta_sqm,recorded_at)
  SELECT b.id,p.team_id,NEW.id,NEW.area_sqm,strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM team_battles b JOIN team_battle_participants p ON p.battle_id=b.id
  WHERE b.scoring_version=2 AND b.status='accepted' AND b.cancelled_at IS NULL AND b.ended_early_at IS NULL
    AND p.invitation_status='accepted' AND p.team_id=NEW.team_id
    AND julianday('now')>=julianday(b.starts_at) AND julianday('now')<julianday(b.ends_at);
END;

CREATE TRIGGER battle_area_delete AFTER DELETE ON territories
WHEN OLD.team_id IS NOT NULL AND OLD.area_sqm <> 0
BEGIN
  INSERT INTO team_battle_area_events (battle_id,team_id,territory_id,area_delta_sqm,recorded_at)
  SELECT b.id,p.team_id,OLD.id,-OLD.area_sqm,strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM team_battles b JOIN team_battle_participants p ON p.battle_id=b.id
  WHERE b.scoring_version=2 AND b.status='accepted' AND b.cancelled_at IS NULL AND b.ended_early_at IS NULL
    AND p.invitation_status='accepted' AND p.team_id=OLD.team_id
    AND julianday('now')>=julianday(b.starts_at) AND julianday('now')<julianday(b.ends_at);
END;

CREATE TRIGGER battle_area_update AFTER UPDATE OF area_sqm,team_id ON territories
BEGIN
  INSERT INTO team_battle_area_events (battle_id,team_id,territory_id,area_delta_sqm,recorded_at)
  SELECT b.id,p.team_id,OLD.id,
    CASE WHEN OLD.team_id IS NEW.team_id THEN NEW.area_sqm-OLD.area_sqm ELSE -OLD.area_sqm END,
    strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM team_battles b JOIN team_battle_participants p ON p.battle_id=b.id
  WHERE b.scoring_version=2 AND b.status='accepted' AND b.cancelled_at IS NULL AND b.ended_early_at IS NULL
    AND OLD.team_id IS NOT NULL AND p.invitation_status='accepted' AND p.team_id=OLD.team_id
    AND (CASE WHEN OLD.team_id IS NEW.team_id THEN NEW.area_sqm-OLD.area_sqm ELSE -OLD.area_sqm END)<>0
    AND julianday('now')>=julianday(b.starts_at) AND julianday('now')<julianday(b.ends_at);

  INSERT INTO team_battle_area_events (battle_id,team_id,territory_id,area_delta_sqm,recorded_at)
  SELECT b.id,p.team_id,NEW.id,NEW.area_sqm,strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM team_battles b JOIN team_battle_participants p ON p.battle_id=b.id
  WHERE b.scoring_version=2 AND b.status='accepted' AND b.cancelled_at IS NULL AND b.ended_early_at IS NULL
    AND NEW.team_id IS NOT NULL AND NEW.team_id IS NOT OLD.team_id AND NEW.area_sqm<>0
    AND p.invitation_status='accepted' AND p.team_id=NEW.team_id
    AND julianday('now')>=julianday(b.starts_at) AND julianday('now')<julianday(b.ends_at);
END;
