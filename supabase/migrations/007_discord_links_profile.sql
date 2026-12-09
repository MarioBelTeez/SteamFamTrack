-- SteamFamTrack: Store Discord username on discord_links and enforce 1:1 Steam <-> Discord pairing
ALTER TABLE steamfam.discord_links
  ADD COLUMN IF NOT EXISTS discord_username TEXT;

-- If multiple Discord accounts previously linked the same steam_id64, keep the most recently updated link
DELETE FROM steamfam.discord_links a
USING steamfam.discord_links b
WHERE a.steam_id64 IS NOT NULL
  AND a.steam_id64 = b.steam_id64
  AND a.discord_user_id <> b.discord_user_id
  AND (
    a.updated_at < b.updated_at
    OR (a.updated_at = b.updated_at AND a.discord_user_id < b.discord_user_id)
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_discord_links_steam_id64
  ON steamfam.discord_links(steam_id64)
  WHERE steam_id64 IS NOT NULL;
