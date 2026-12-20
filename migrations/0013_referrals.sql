-- Refer-a-Friend: user referral_code + referrals tracking table
ALTER TABLE users ADD COLUMN referral_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code
  ON users(referral_code);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY NOT NULL,
  referrer_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'signed_up'
    CHECK (status IN ('signed_up', 'pending_manual', 'credited', 'voided')),
  credit_amount_cents INTEGER,
  stripe_invoice_id TEXT UNIQUE,
  stripe_balance_txn_id TEXT,
  created_at TEXT NOT NULL,
  qualified_at TEXT,
  credited_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer_user_id
  ON referrals(referrer_user_id);
