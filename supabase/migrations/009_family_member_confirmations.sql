-- SteamFamTrack: member confirmation before LFG.
-- Tracking stays open (an owner can add any Steam ID), but LFG only counts
-- members who confirmed through the family's secret invite link.
-- Consent is keyed by (family_id, steam_id64) because the family PUT route
-- deletes and re-inserts every family_members row. The owner is implicitly
-- confirmed and never needs a row. No backfill: consent cannot be inferred.

ALTER TABLE steamfam.families
  ADD COLUMN IF NOT EXISTS invite_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_families_invite_token
  ON steamfam.families(invite_token)
  WHERE invite_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS steamfam.family_member_confirmations (
  family_id UUID NOT NULL REFERENCES steamfam.families(id) ON DELETE CASCADE,
  steam_id64 TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, steam_id64)
);

CREATE INDEX IF NOT EXISTS idx_family_member_confirmations_steam_id64
  ON steamfam.family_member_confirmations(steam_id64);

ALTER TABLE steamfam.family_member_confirmations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.family_member_confirmations FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.family_member_confirmations TO service_role;
