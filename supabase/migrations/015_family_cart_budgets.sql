-- SteamFamTrack: per-member wheel budget contributions for the shared family cart.
-- Each member's wheel additions are capped at 50% of their budget contribution so
-- picks stay proportional and half the pot stays protected.

CREATE TABLE IF NOT EXISTS steamfam.family_cart_budgets (
  family_id UUID NOT NULL REFERENCES steamfam.families(id) ON DELETE CASCADE,
  steam_id64 TEXT NOT NULL,
  budget_cents INTEGER NOT NULL CHECK (budget_cents >= 0 AND budget_cents <= 1000000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, steam_id64)
);

CREATE INDEX IF NOT EXISTS idx_family_cart_budgets_family
  ON steamfam.family_cart_budgets(family_id);

ALTER TABLE steamfam.family_cart_budgets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE steamfam.family_cart_budgets FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.family_cart_budgets TO service_role;
