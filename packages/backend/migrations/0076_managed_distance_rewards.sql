-- Editable distance rules; awards snapshot their original contents forever.
CREATE TABLE distance_reward_catalog (
 id TEXT PRIMARY KEY,name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('emblem','pattern','title')),
 required_distance_m INTEGER NOT NULL CHECK(required_distance_m BETWEEN 10 AND 100000000 AND required_distance_m%10=0),
 asset_id TEXT,asset_revision INTEGER,
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
 FOREIGN KEY(asset_id,asset_revision) REFERENCES uniform_asset_versions(asset_id,revision),
 CHECK((kind='title' AND asset_id IS NULL AND asset_revision IS NULL) OR
       (kind IN ('emblem','pattern') AND asset_id IS NOT NULL AND asset_revision>0))
);
CREATE INDEX idx_distance_reward_threshold ON distance_reward_catalog(required_distance_m,id) WHERE archived=0;
CREATE TABLE distance_reward_unlocks (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reward_id TEXT NOT NULL REFERENCES distance_reward_catalog(id),
 reward_json TEXT NOT NULL CHECK(json_valid(reward_json)),
 unlocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,reward_id)
);
CREATE INDEX idx_distance_reward_owned_asset ON distance_reward_unlocks(user_id,json_extract(reward_json,'$.asset.id'),json_extract(reward_json,'$.asset.revision'));
CREATE TABLE distance_reward_equipment (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,reward_id TEXT NOT NULL,
 FOREIGN KEY(user_id,reward_id) REFERENCES distance_reward_unlocks(user_id,reward_id)
);
INSERT INTO distance_reward_catalog(id,name,kind,required_distance_m,asset_id,asset_revision) VALUES
 ('first-step','はじまりの一歩','emblem',1000,'reward-distance-first-step',1),
 ('city-strider','街を駆ける者','emblem',10000,'reward-distance-city-strider',1),
 ('wind-chaser','風を追う者','emblem',100000,'reward-distance-wind-chaser',1),
 ('horizon-traveler','地平線の旅人','emblem',500000,'reward-distance-horizon-traveler',1),
 ('world-wings','世界を巡る翼','emblem',2000000,'reward-distance-world-wings',1),
 ('endless-footprints','果てなき足跡','emblem',10000000,'reward-distance-endless-footprints',1);
INSERT OR IGNORE INTO distance_reward_unlocks(user_id,reward_id,reward_json,unlocked_at)
 SELECT old.user_id,old.reward_id,json_object('id',r.id,'name',r.name,'kind',r.kind,'revision',r.revision,
   'required_distance_m',r.required_distance_m,'asset',json_object('id',old.asset_id,'revision',old.asset_revision)),old.unlocked_at
 FROM distance_emblem_unlocks old JOIN distance_reward_catalog r ON r.id=old.reward_id;
-- Preserve awards made by the previous Worker during deployment.
CREATE TRIGGER mirror_legacy_distance_award AFTER INSERT ON distance_emblem_unlocks BEGIN
 INSERT OR IGNORE INTO distance_reward_unlocks(user_id,reward_id,reward_json,unlocked_at)
 SELECT NEW.user_id,NEW.reward_id,json_object('id',r.id,'name',r.name,'kind','emblem','revision',r.revision,
   'required_distance_m',r.required_distance_m,'asset',json_object('id',NEW.asset_id,'revision',NEW.asset_revision)),NEW.unlocked_at
 FROM distance_reward_catalog r WHERE r.id=NEW.reward_id;
END;
-- A single collectible title is active across chest and distance rewards.
CREATE TRIGGER distance_title_selected AFTER INSERT ON distance_reward_equipment BEGIN
 DELETE FROM chest_equipped_titles WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER distance_title_changed AFTER UPDATE ON distance_reward_equipment BEGIN
 DELETE FROM chest_equipped_titles WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER chest_title_selected AFTER INSERT ON chest_equipped_titles BEGIN
 DELETE FROM distance_reward_equipment WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER chest_title_changed AFTER UPDATE ON chest_equipped_titles BEGIN
 DELETE FROM distance_reward_equipment WHERE user_id=NEW.user_id;
END;
