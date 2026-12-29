-- SteamFamTrack: who still has to buy what after a spin. One row per game someone got.
-- A row goes from 'owed' to 'bought' when the game shows up in the buyer's Steam library,
-- or when the family owner says so. Once the owner has set the status, only they change it.
-- Service-role only, like the other cart tables. Nothing existing is changed.

CREATE TABLE IF NOT EXISTS steamfam.family_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES steamfam.families(id) ON DELETE CASCADE,
  spin_id UUID NOT NULL,
  -- Place in the spin, so saving the same spin twice adds nothing.
  slot INTEGER NOT NULL,
  appid INTEGER NOT NULL,
  name TEXT NOT NULL,
  header_image TEXT NOT NULL DEFAULT '',
  buyer_steam_id64 TEXT,
  buyer_name TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'owed' CHECK (status IN ('owed', 'bought')),
  status_locked BOOLEAN NOT NULL DEFAULT false,
  edited_by_owner BOOLEAN NOT NULL DEFAULT false,
  -- Who already had the game when the receipt was saved. NULL when Steam didn't answer.
  owned_before TEXT[],
  check_state TEXT NOT NULL DEFAULT 'pending' CHECK (check_state IN ('pending', 'ok', 'private')),
  checked_at TIMESTAMPTZ,
  bought_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (family_id, spin_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_family_purchases_family
  ON steamfam.family_purchases(family_id, created_at DESC);

ALTER TABLE steamfam.family_purchases ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.family_purchases FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.family_purchases TO service_role;

NOTIFY pgrst, 'reload schema';
