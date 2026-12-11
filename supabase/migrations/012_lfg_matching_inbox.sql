-- SteamFamTrack: LFG Phase 2 matching inbox items + match status/created index.
-- Keeps 'replacement_notice' from 011_lfg_replacement.sql and adds match_offer / match_revealed.

ALTER TABLE steamfam.inbox_items DROP CONSTRAINT IF EXISTS inbox_items_type_check;
ALTER TABLE steamfam.inbox_items
  ADD CONSTRAINT inbox_items_type_check
  CHECK (type IN ('waitlist_added', 'replacement_notice', 'match_offer', 'match_revealed'));

ALTER TABLE steamfam.inbox_items DROP CONSTRAINT IF EXISTS inbox_items_ref_type_check;
ALTER TABLE steamfam.inbox_items
  ADD CONSTRAINT inbox_items_ref_type_check
  CHECK (ref_type IN ('family', 'match'));

CREATE INDEX IF NOT EXISTS idx_lfg_matches_status_created
  ON steamfam.lfg_matches(status, created_at);
