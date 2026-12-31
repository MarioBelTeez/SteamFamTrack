-- Who has signed in with Steam themselves, for the tick on the leaderboards.
CREATE TABLE IF NOT EXISTS steamfam.steam_sign_ins (
  steam_id64 TEXT PRIMARY KEY CHECK (steam_id64 ~ '^\d{17}$'),
  first_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE steamfam.steam_sign_ins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE steamfam.steam_sign_ins FROM anon, authenticated;
GRANT ALL ON TABLE steamfam.steam_sign_ins TO service_role;

NOTIFY pgrst, 'reload schema';
