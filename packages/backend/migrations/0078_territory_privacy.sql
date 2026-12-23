CREATE TABLE territory_privacy (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  worldwide INTEGER NOT NULL CHECK (worldwide IN (0,1)),
  shared_with TEXT NOT NULL DEFAULT '[]',
  blocked TEXT NOT NULL DEFAULT '[]',
  revision INTEGER NOT NULL CHECK (revision > 0),
  decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
