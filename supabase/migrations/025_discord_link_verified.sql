-- When a Discord link was confirmed through a real Steam sign-in. Links from before this can't be
-- told apart from ones anybody typed in, so they stay empty and stop counting until /link is run again.
ALTER TABLE steamfam.discord_links
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

-- Whoever points a link at another Steam account without confirming it loses the confirmation. The
-- site and the bot always write both; this covers older versions of them that are still running.
CREATE OR REPLACE FUNCTION steamfam.unconfirm_changed_discord_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.steam_id64 IS DISTINCT FROM OLD.steam_id64
     AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN
    NEW.verified_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS discord_links_unconfirm_changed ON steamfam.discord_links;
CREATE TRIGGER discord_links_unconfirm_changed
  BEFORE UPDATE ON steamfam.discord_links
  FOR EACH ROW EXECUTE FUNCTION steamfam.unconfirm_changed_discord_link();

NOTIFY pgrst, 'reload schema';
