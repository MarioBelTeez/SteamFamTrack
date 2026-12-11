-- SteamFamTrack: inbox. One row per "someone needs to answer this" prompt.
-- The inbox is the record; Discord only DMs a generic pointer (dm_* columns).
-- ref_type/ref_id point at the real record (a family for now) so later phases
-- (seat offers, ownership offers) can reuse the table. State never lives on
-- family_members because the family PUT route deletes and re-inserts every row.
-- Phase 1 allows only type 'waitlist_added'; later migrations widen the CHECKs.

CREATE TABLE IF NOT EXISTS steamfam.inbox_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_steam_id64 TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('waitlist_added')),
  ref_type TEXT NOT NULL CHECK (ref_type IN ('family')),
  ref_id UUID NOT NULL,
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'seen', 'done')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  seen_at TIMESTAMPTZ,
  done_at TIMESTAMPTZ,
  dm_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (dm_status IN ('pending', 'claimed', 'sent', 'skipped', 'blocked')),
  dm_attempts INT NOT NULL DEFAULT 0,
  dm_sent_at TIMESTAMPTZ
);

-- At most one open item per person, type and record, so re-saving a roster
-- cannot pile up duplicates. A finished item may be recreated later.
CREATE UNIQUE INDEX IF NOT EXISTS uq_inbox_items_open
  ON steamfam.inbox_items(recipient_steam_id64, type, ref_id)
  WHERE state <> 'done';

CREATE INDEX IF NOT EXISTS idx_inbox_items_recipient
  ON steamfam.inbox_items(recipient_steam_id64, state);

CREATE INDEX IF NOT EXISTS idx_inbox_items_dm_pending
  ON steamfam.inbox_items(created_at)
  WHERE dm_status = 'pending';

ALTER TABLE steamfam.inbox_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.inbox_items FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.inbox_items TO service_role;
