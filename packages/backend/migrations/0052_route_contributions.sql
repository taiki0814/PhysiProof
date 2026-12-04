-- Donors need no user account. Only protected geometry survives submission.
CREATE TABLE route_contributions (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  deletion_hash TEXT NOT NULL,
  fingerprint TEXT NOT NULL UNIQUE,
  source_id TEXT NOT NULL CHECK(source_id IN ('file.runkeeper','file.gpx')),
  public_geometry_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','hidden')),
  revision INTEGER NOT NULL DEFAULT 0,
  consent_version INTEGER NOT NULL,
  consented_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  south REAL NOT NULL,north REAL NOT NULL,west REAL NOT NULL,east REAL NOT NULL
);
CREATE INDEX route_contributions_public ON route_contributions(south,expires_at_ms) WHERE status='published';
CREATE INDEX route_contributions_expiry ON route_contributions(expires_at_ms);
CREATE INDEX route_contributions_review ON route_contributions(status,sequence);
CREATE TABLE route_contribution_limits (
  key TEXT PRIMARY KEY,
  until_ms INTEGER NOT NULL,
  used INTEGER NOT NULL,
  operation_id TEXT NOT NULL
);
CREATE INDEX route_contribution_limits_expiry ON route_contribution_limits(until_ms);
-- Geometry-free tombstones prevent an uncertain upload retry from undoing deletion.
CREATE TABLE route_contribution_withdrawals (id TEXT PRIMARY KEY, expires_at_ms INTEGER NOT NULL);
CREATE INDEX route_contribution_withdrawals_expiry ON route_contribution_withdrawals(expires_at_ms);
