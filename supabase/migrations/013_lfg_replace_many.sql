-- SteamFamTrack: a full family can list to replace several members at once (up to five).
-- replace_member_steam_ids holds every member the listing replaces; the single column from
-- 011 keeps the first pick so older readers keep working. Owner-only, never in any match view.

ALTER TABLE steamfam.lfg_profiles
  ADD COLUMN IF NOT EXISTS replace_member_steam_ids TEXT[];

UPDATE steamfam.lfg_profiles
  SET replace_member_steam_ids = ARRAY[replace_member_steam_id64]
  WHERE replace_member_steam_id64 IS NOT NULL
    AND replace_member_steam_ids IS NULL;
