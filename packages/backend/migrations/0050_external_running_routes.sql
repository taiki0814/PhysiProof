-- Explicit GPX location storage, separate from distance imports and all game tables.
CREATE TABLE external_running_routes (
  user_id TEXT NOT NULL REFERENCES external_running_links(user_id) ON DELETE CASCADE,
  route_id TEXT NOT NULL,
  source_id TEXT NOT NULL CHECK(source_id IN ('file.runkeeper','file.gpx')),
  started_at_ms INTEGER NOT NULL,
  ended_at_ms INTEGER NOT NULL,
  distance_m REAL NOT NULL,
  geometry_json TEXT NOT NULL,
  public_geometry_json TEXT NOT NULL,
  shared INTEGER NOT NULL DEFAULT 0 CHECK(shared IN (0,1)),
  south REAL, north REAL, west REAL, east REAL,
  PRIMARY KEY(user_id,route_id)
);
CREATE INDEX external_running_routes_retention ON external_running_routes(started_at_ms);
CREATE INDEX external_running_routes_public ON external_running_routes(south,started_at_ms) WHERE shared=1;
