-- Cross-platform Google Play Billing subscriptions (syncs with Stripe & Lifetime entitlements)
CREATE TABLE IF NOT EXISTS play_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  package_name TEXT NOT NULL DEFAULT 'ca.plantproject.app',
  product_id TEXT NOT NULL,
  purchase_token TEXT NOT NULL UNIQUE,
  order_id TEXT,
  plan_id TEXT NOT NULL DEFAULT 'pro',
  status TEXT NOT NULL DEFAULT 'incomplete',
  interval TEXT,
  current_period_start TEXT,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  last_verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_play_subscriptions_user_id
  ON play_subscriptions(user_id);

CREATE INDEX IF NOT EXISTS idx_play_subscriptions_status
  ON play_subscriptions(status);
