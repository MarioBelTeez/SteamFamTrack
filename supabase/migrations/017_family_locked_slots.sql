-- SteamFamTrack: locked seats left behind when a member is kicked before their
-- 1-year Steam Family cooldown expires. Counted as taken for seat math and LFG
-- open seats, excluded from contributions/libraries, and automatically expired
-- once unlocks_at passes.

CREATE TABLE IF NOT EXISTS steamfam.family_locked_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES steamfam.families(id) ON DELETE CASCADE,
  former_name TEXT NOT NULL,
  former_steam_id64 TEXT,
  joined_at DATE NOT NULL,
  unlocks_at DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_locked_slots_family
  ON steamfam.family_locked_slots(family_id, unlocks_at);

ALTER TABLE steamfam.family_locked_slots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.family_locked_slots FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.family_locked_slots TO service_role;
