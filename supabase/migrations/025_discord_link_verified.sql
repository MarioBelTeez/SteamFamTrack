-- When a Discord link was confirmed through a real Steam sign-in. Links from before this can't be
-- told apart from ones anybody typed in, so they stay empty and stop counting until /link is run again.
ALTER TABLE steamfam.discord_links
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

NOTIFY pgrst, 'reload schema';
