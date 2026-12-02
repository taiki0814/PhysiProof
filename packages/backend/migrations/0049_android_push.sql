-- Only hashes of opaque application sessions are retained here. FCM registration
-- tokens are private D1 data; they must never appear in responses or logs.
CREATE UNIQUE INDEX idx_auth_sessions_push_owner ON auth_sessions(token_hash, user_id);

CREATE TABLE notification_device_bindings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64),
  token TEXT NOT NULL CHECK(length(token) BETWEEN 1 AND 4096),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(session_hash, user_id) REFERENCES auth_sessions(token_hash, user_id) ON DELETE CASCADE
);
CREATE INDEX idx_notification_devices_owner ON notification_device_bindings(user_id, session_hash);
CREATE INDEX idx_notifications_push_source ON notifications(type, created_at) WHERE battle_id IS NOT NULL;

-- Runs inside the registration batch, including concurrent registrations. Exclude
-- the same token so an idempotent UPSERT still succeeds at the limit.
CREATE TRIGGER notification_devices_insert_limit BEFORE INSERT ON notification_device_bindings
WHEN (SELECT count(*) FROM notification_device_bindings d
      JOIN auth_sessions s ON s.token_hash=d.session_hash AND s.user_id=d.user_id
      WHERE d.user_id=NEW.user_id AND d.token_hash<>NEW.token_hash
        AND s.expires_at>CURRENT_TIMESTAMP) >= 10
  OR (SELECT count(*) FROM notification_device_bindings d
      JOIN auth_sessions s ON s.token_hash=d.session_hash AND s.user_id=d.user_id
      WHERE d.session_hash=NEW.session_hash AND d.token_hash<>NEW.token_hash
        AND s.expires_at>CURRENT_TIMESTAMP) >= 10
BEGIN
  SELECT RAISE(ABORT, 'android_push_binding_limit');
END;

CREATE TABLE notification_push_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  binding_id TEXT NOT NULL REFERENCES notification_device_bindings(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','delivered','discarded','expired')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  next_attempt_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  lease_id TEXT,
  lease_until TEXT,
  delivered_at TEXT,
  last_error TEXT CHECK(last_error IN ('network','timeout','oauth','transient','rejected','inactive','exhausted')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(notification_id, binding_id)
);
CREATE INDEX idx_notification_push_due ON notification_push_outbox(status, next_attempt_at, lease_until);
