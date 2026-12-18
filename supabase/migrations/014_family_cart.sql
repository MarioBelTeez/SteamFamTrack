-- SteamFamTrack: shared family cart. One row per game in a saved family's spin cart.
-- Every owner / active member sees the same list. The game column is a snapshot of the
-- store entry (name, image, price) taken when it was added. The API enforces who may
-- read and edit; the table itself is service-role only, like the other steamfam tables.

CREATE TABLE IF NOT EXISTS steamfam.family_cart_items (
  family_id UUID NOT NULL REFERENCES steamfam.families(id) ON DELETE CASCADE,
  appid INTEGER NOT NULL,
  game JSONB NOT NULL,
  added_by_steam_id64 TEXT NOT NULL,
  added_by_name TEXT NOT NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, appid)
);

CREATE INDEX IF NOT EXISTS idx_family_cart_items_family
  ON steamfam.family_cart_items(family_id, added_at);

ALTER TABLE steamfam.family_cart_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.family_cart_items FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.family_cart_items TO service_role;
