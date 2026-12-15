-- Preserve existing territory geometry. Make room for47x20 additional areas.
DROP TRIGGER starter_territory_limit;
CREATE TRIGGER starter_territory_limit BEFORE INSERT ON starter_territories
WHEN (SELECT COUNT(*) FROM starter_territories) >= 2048
BEGIN SELECT RAISE(ABORT,'starter territory limit'); END;

CREATE TABLE starter_road_supplements (
  source_key TEXT PRIMARY KEY,
  prefecture_code TEXT NOT NULL,
  source_way_ids_json TEXT NOT NULL,
  area_sqm REAL NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  outline_json TEXT NOT NULL
);
CREATE INDEX starter_roads_prefecture ON starter_road_supplements(prefecture_code);

-- Delivery receipts survive captures/deletion: retrying a completed prefecture
-- must not spawn its areas again or add another20 after a lost response.
CREATE TABLE starter_population_batches (
  operation_id TEXT NOT NULL,
  prefecture_code TEXT NOT NULL,
  added_count INTEGER NOT NULL CHECK(added_count=20),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(operation_id,prefecture_code)
);
