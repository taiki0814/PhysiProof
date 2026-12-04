-- Coordinate-free request budgets only. Proposed routes are never persisted.
CREATE TABLE route_proposal_limits (
  key TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  next_at_ms INTEGER NOT NULL,
  day_key INTEGER NOT NULL,
  used INTEGER NOT NULL
);
CREATE INDEX route_proposal_limits_expiry ON route_proposal_limits(next_at_ms);
