-- SteamFamTrack: LFG replacement listings. A full (6/6) family can list to replace
-- one member. Which member is private to the family owner (and, if the owner opts in,
-- that member through an inbox notice); it is never part of any match view.

ALTER TABLE steamfam.lfg_profiles
  ADD COLUMN IF NOT EXISTS replace_member_steam_id64 TEXT;

-- The inbox gains an informational notice for the member being replaced.
ALTER TABLE steamfam.inbox_items DROP CONSTRAINT IF EXISTS inbox_items_type_check;
ALTER TABLE steamfam.inbox_items
  ADD CONSTRAINT inbox_items_type_check
  CHECK (type IN ('waitlist_added', 'replacement_notice'));
