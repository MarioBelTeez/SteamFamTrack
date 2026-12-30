-- SteamFamTrack: family pages anyone can open from the leaderboards.
-- `page` is the owner's choice: 'open' (before the general opening date too), 'private', or
-- NULL for no choice yet, which means open from the date in src/lib/family-page.ts.
-- Also lets the inbox carry the notice about it. Nothing existing is changed.
-- Rollback: drop the column, and put the inbox check back as in 012 once no such items are left.

ALTER TABLE steamfam.families
  ADD COLUMN IF NOT EXISTS page TEXT CHECK (page IN ('open', 'private'));

ALTER TABLE steamfam.inbox_items DROP CONSTRAINT IF EXISTS inbox_items_type_check;
ALTER TABLE steamfam.inbox_items
  ADD CONSTRAINT inbox_items_type_check
  CHECK (type IN ('waitlist_added', 'replacement_notice', 'match_offer', 'match_revealed', 'family_public'));

NOTIFY pgrst, 'reload schema';
