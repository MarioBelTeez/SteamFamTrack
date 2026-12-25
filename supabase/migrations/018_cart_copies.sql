-- SteamFamTrack: several members can each have a copy of the same game in the shared cart
-- (co-op games need one copy per player). A cart row is now a game plus who added it.
-- Every existing row stays valid: the old key was a subset of the new one.
-- Deploy the matching app version first: the previous one upserts on the old key.

BEGIN;

ALTER TABLE steamfam.family_cart_items
  DROP CONSTRAINT IF EXISTS family_cart_items_pkey;

ALTER TABLE steamfam.family_cart_items
  ADD CONSTRAINT family_cart_items_pkey
  PRIMARY KEY (family_id, appid, added_by_steam_id64);

COMMIT;

NOTIFY pgrst, 'reload schema';
