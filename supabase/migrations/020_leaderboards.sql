-- SteamFamTrack: the public leaderboards of all players and all families.
-- The weekly job writes one row per player and per family, counted in US store prices so every
-- store region is measured the same. Family rows never say who is in the family.
-- Service-role only; the site reads them through /api/leaderboards. Nothing existing is changed.

CREATE TABLE IF NOT EXISTS steamfam.leaderboard_entries (
  kind TEXT NOT NULL CHECK (kind IN ('player', 'family')),
  -- SteamID64 for a player, the family's id for a family.
  subject_id TEXT NOT NULL,
  -- Only set for families, so deleting a family deletes its rows.
  family_id UUID REFERENCES steamfam.families(id) ON DELETE CASCADE,
  week TEXT NOT NULL, -- YYYY-Www
  name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  games INTEGER NOT NULL CHECK (games >= 0),
  value NUMERIC(12, 2) NOT NULL CHECK (value >= 0),
  hours NUMERIC(12, 1) NOT NULL CHECK (hours >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, subject_id, week),
  CHECK ((kind = 'family') = (family_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_entries_updated
  ON steamfam.leaderboard_entries(updated_at DESC);

-- Players and families that chose to stay off the boards.
CREATE TABLE IF NOT EXISTS steamfam.leaderboard_hidden (
  kind TEXT NOT NULL CHECK (kind IN ('player', 'family')),
  subject_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, subject_id)
);

ALTER TABLE steamfam.leaderboard_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE steamfam.leaderboard_hidden ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.leaderboard_entries FROM anon, authenticated;
REVOKE ALL ON TABLE steamfam.leaderboard_hidden FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.leaderboard_entries TO service_role;
GRANT ALL ON TABLE steamfam.leaderboard_hidden TO service_role;

NOTIFY pgrst, 'reload schema';
