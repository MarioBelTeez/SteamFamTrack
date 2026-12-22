-- SteamFamTrack: live synced spin sessions for Discord Activity VC watch-together.
-- One row per family holding the latest live spin (assignments, members, started_at, status).
-- Service-role only, like family_cart_items and family_cart_budgets.

CREATE TABLE IF NOT EXISTS steamfam.family_cart_spins (
  family_id UUID PRIMARY KEY REFERENCES steamfam.families(id) ON DELETE CASCADE,
  spin_id UUID NOT NULL DEFAULT gen_random_uuid(),
  started_by_steam_id64 TEXT NOT NULL,
  started_by_name TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  mode_label TEXT NOT NULL,
  members JSONB NOT NULL,
  assignments JSONB NOT NULL,
  header_images JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'claimed', 'closed'))
);

ALTER TABLE steamfam.family_cart_spins ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.family_cart_spins FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.family_cart_spins TO service_role;
