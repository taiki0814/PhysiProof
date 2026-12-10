CREATE TABLE chest_placement_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  personal_count INTEGER NOT NULL CHECK(personal_count BETWEEN 1 AND 128),
  battle_count INTEGER NOT NULL CHECK(battle_count BETWEEN 1 AND 128),
  revision INTEGER NOT NULL CHECK(revision>0)
);
INSERT INTO chest_placement_settings VALUES(1,64,48,1);
INSERT INTO chest_reward_catalog(id,name,kind,tier,boost_percent,duration_minutes) VALUES
  ('bd310001-0000-4000-8000-000000000001','そよ風','buff','small',8,10),
  ('bd310001-0000-4000-8000-000000000002','追い風','buff','medium',12,15),
  ('bd310001-0000-4000-8000-000000000003','疾風','buff','large',20,20);
ALTER TABLE map_chest_weeks ADD COLUMN placement_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE map_chest_weeks ADD COLUMN placement_generation INTEGER NOT NULL DEFAULT 0;
ALTER TABLE map_chests ADD COLUMN battle_id TEXT REFERENCES team_battles(id);
CREATE INDEX idx_battle_chests ON map_chests(battle_id);
ALTER TABLE team_battles ADD COLUMN chest_rules_json TEXT NOT NULL DEFAULT '{"count":0,"buffs":[]}';
CREATE TRIGGER battle_chest_host_guard BEFORE INSERT ON team_battles
WHEN json_extract(NEW.chest_rules_json,'$.count')>0 AND NOT EXISTS(
  SELECT 1 FROM teams t JOIN users u ON u.team_id=t.id WHERE t.id=NEW.team_a_id AND t.owner_id=NEW.created_by AND u.id=NEW.created_by
)
BEGIN SELECT RAISE(ABORT,'Battle host changed'); END;
CREATE TABLE battle_chest_buffs (
  battle_id TEXT NOT NULL REFERENCES team_battles(id),
  team_id TEXT NOT NULL REFERENCES teams(id),
  chest_id TEXT NOT NULL REFERENCES map_chests(id),
  session_id TEXT NOT NULL UNIQUE REFERENCES running_sessions(id),
  reward_json TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  PRIMARY KEY(battle_id,team_id,chest_id)
);
