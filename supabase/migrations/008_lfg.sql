-- SteamFamTrack: LFG ("Looking for a Family") pool, matches, and BelTeez Studio membership cache
-- Phase 1 uses lfg_profiles + discord_links columns; lfg_matches is created now so phase 2 needs no schema change.

CREATE TABLE IF NOT EXISTS steamfam.lfg_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('solo', 'family')),
  steam_id64 TEXT,
  family_id UUID REFERENCES steamfam.families(id) ON DELETE CASCADE,
  discord_user_id TEXT NOT NULL,
  country TEXT NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  seeking TEXT CHECK (seeking IN ('join_family', 'start_family', 'either')),
  open_seats JSONB,
  owned_appids INT[] NOT NULL DEFAULT '{}',
  wishlist_appids INT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'dm_blocked')),
  paused_reason TEXT CHECK (paused_reason IN ('user', 'matched', 'private')),
  welcome_dm_at TIMESTAMPTZ,
  welcome_dm_attempts INT NOT NULL DEFAULT 0,
  data_refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT lfg_profiles_kind_shape CHECK (
    (kind = 'solo' AND steam_id64 IS NOT NULL AND family_id IS NULL AND seeking IS NOT NULL)
    OR (kind = 'family' AND family_id IS NOT NULL AND open_seats IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lfg_profiles_solo_steam_id64
  ON steamfam.lfg_profiles(steam_id64)
  WHERE kind = 'solo';

CREATE UNIQUE INDEX IF NOT EXISTS uq_lfg_profiles_family_id
  ON steamfam.lfg_profiles(family_id)
  WHERE kind = 'family';

CREATE INDEX IF NOT EXISTS idx_lfg_profiles_country_status
  ON steamfam.lfg_profiles(country, status);

CREATE INDEX IF NOT EXISTS idx_lfg_profiles_welcome_pending
  ON steamfam.lfg_profiles(created_at)
  WHERE welcome_dm_at IS NULL;

CREATE TABLE IF NOT EXISTS steamfam.lfg_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  a_profile_id UUID NOT NULL REFERENCES steamfam.lfg_profiles(id) ON DELETE CASCADE,
  b_profile_id UUID NOT NULL REFERENCES steamfam.lfg_profiles(id) ON DELETE CASCADE,
  score NUMERIC(10, 4) NOT NULL DEFAULT 0,
  a_gains JSONB NOT NULL DEFAULT '{}'::jsonb,
  b_gains JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'notified', 'matched', 'passed', 'expired')),
  a_response TEXT CHECK (a_response IN ('accept', 'pass')),
  b_response TEXT CHECK (b_response IN ('accept', 'pass')),
  a_notified_at TIMESTAMPTZ,
  b_notified_at TIMESTAMPTZ,
  a_dm_message_id TEXT,
  b_dm_message_id TEXT,
  dm_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT lfg_matches_pair_order CHECK (a_profile_id < b_profile_id),
  CONSTRAINT lfg_matches_pair_unique UNIQUE (a_profile_id, b_profile_id)
);

CREATE INDEX IF NOT EXISTS idx_lfg_matches_status
  ON steamfam.lfg_matches(status);

CREATE INDEX IF NOT EXISTS idx_lfg_matches_b_profile_id
  ON steamfam.lfg_matches(b_profile_id);

ALTER TABLE steamfam.discord_links
  ADD COLUMN IF NOT EXISTS belteez_member BOOLEAN;

ALTER TABLE steamfam.discord_links
  ADD COLUMN IF NOT EXISTS belteez_checked_at TIMESTAMPTZ;

ALTER TABLE steamfam.lfg_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE steamfam.lfg_matches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.lfg_profiles FROM anon, authenticated;
REVOKE ALL ON TABLE steamfam.lfg_matches FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.lfg_profiles TO service_role;
GRANT ALL ON TABLE steamfam.lfg_matches TO service_role;
