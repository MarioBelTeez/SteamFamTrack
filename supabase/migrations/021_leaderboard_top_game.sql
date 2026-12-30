-- SteamFamTrack: the most played game of each player and family, shown behind them on the
-- public leaderboards. Empty until the next count. Nothing existing is changed.
-- Rollback: drop the four columns added here.

ALTER TABLE steamfam.leaderboard_entries
  ADD COLUMN IF NOT EXISTS top_appid INTEGER,
  ADD COLUMN IF NOT EXISTS top_name TEXT,
  ADD COLUMN IF NOT EXISTS top_image TEXT,
  ADD COLUMN IF NOT EXISTS top_hours NUMERIC(12, 1);

NOTIFY pgrst, 'reload schema';
