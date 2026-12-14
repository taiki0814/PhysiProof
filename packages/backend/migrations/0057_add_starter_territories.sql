-- Starter areas are map features, with no account, run or battle points.
CREATE TABLE starter_territories (
  id TEXT PRIMARY KEY,
  geometry_json TEXT NOT NULL,
  area_sqm REAL NOT NULL CHECK(area_sqm > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE starter_territory_revision (
  id INTEGER PRIMARY KEY CHECK(id=1),
  revision INTEGER NOT NULL CHECK(revision > 0)
);
INSERT INTO starter_territory_revision VALUES(1,1);
UPDATE territory_map_revision SET revision=revision+1 WHERE id=1;

CREATE TRIGGER starter_territory_limit BEFORE INSERT ON starter_territories
WHEN (SELECT COUNT(*) FROM starter_territories) >= 64
BEGIN
  SELECT RAISE(ABORT,'starter territory limit');
END;

CREATE TRIGGER starter_territory_insert AFTER INSERT ON starter_territories BEGIN
  UPDATE starter_territory_revision SET revision=revision+1 WHERE id=1;
  UPDATE territory_map_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER starter_territory_update AFTER UPDATE ON starter_territories BEGIN
  UPDATE starter_territory_revision SET revision=revision+1 WHERE id=1;
  UPDATE territory_map_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER starter_territory_delete AFTER DELETE ON starter_territories BEGIN
  UPDATE starter_territory_revision SET revision=revision+1 WHERE id=1;
  UPDATE territory_map_revision SET revision=revision+1 WHERE id=1;
END;
