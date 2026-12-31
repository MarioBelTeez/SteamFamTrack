-- SteamFamTrack: the emblem a family's owner puts together (shape, colours, a game's picture, tag).
-- The site checks every value before saving, see src/lib/emblem.ts. NULL means no emblem.
-- Nothing existing is changed.
-- Rollback: ALTER TABLE steamfam.families DROP COLUMN emblem;

ALTER TABLE steamfam.families
  ADD COLUMN IF NOT EXISTS emblem JSONB
  CHECK (emblem IS NULL OR (jsonb_typeof(emblem) = 'object' AND pg_column_size(emblem) < 2000));

NOTIFY pgrst, 'reload schema';
