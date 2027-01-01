-- Titles people unlocked on SteamFT. Once unlocked a title stays theirs. At most one is worn, and
-- that one shows on the leaderboards and on their /profile card in Discord.
-- Service-role only. Nothing existing is changed.
CREATE TABLE IF NOT EXISTS steamfam.player_titles (
  steam_id64 TEXT NOT NULL CHECK (steam_id64 ~ '^\d{17}$'),
  title_id TEXT NOT NULL CHECK (title_id ~ '^[a-z-]{1,40}$'),
  worn BOOLEAN NOT NULL DEFAULT false,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (steam_id64, title_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_player_titles_one_worn
  ON steamfam.player_titles(steam_id64) WHERE worn;

-- Takes off the old title and puts on the new one in one step. NULL takes it off. Answers whether
-- they have that title.
CREATE OR REPLACE FUNCTION steamfam.wear_title(p_steam_id64 TEXT, p_title_id TEXT)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF p_title_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM steamfam.player_titles WHERE steam_id64 = p_steam_id64 AND title_id = p_title_id
  ) THEN
    RETURN false;
  END IF;
  UPDATE steamfam.player_titles SET worn = false
    WHERE steam_id64 = p_steam_id64 AND worn AND title_id IS DISTINCT FROM p_title_id;
  UPDATE steamfam.player_titles SET worn = true
    WHERE steam_id64 = p_steam_id64 AND title_id = p_title_id AND NOT worn;
  RETURN true;
END;
$$;

ALTER TABLE steamfam.player_titles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE steamfam.player_titles FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.player_titles TO service_role;
REVOKE ALL ON FUNCTION steamfam.wear_title(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION steamfam.wear_title(TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
