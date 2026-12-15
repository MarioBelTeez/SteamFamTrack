# Contributing to SteamFamTrack

Thanks for looking. SteamFamTrack (steamft.com) is a small project, so the process is light.

## Before you start

- **Found a bug or have an idea?** Open an issue first using one of the templates. For anything bigger than a small fix, say what you plan to change so we don't both build it.
- **Security problem?** Don't open a public issue. Contact the maintainer privately through the GitHub profile.

## Run it locally

```bash
git clone https://github.com/MarioBelTeez/SteamFamTrack.git
cd SteamFamTrack
npm install
cp .env.example .env.local   # then fill in STEAM_API_KEY and SESSION_SECRET
npm run dev
```

Supabase is optional; without it you get the stateless preview sandbox. See the README for the database setup.

## Before you open a pull request

All three must pass:

```bash
npm test
npm run lint
npx tsc --noEmit
```

- Keep a pull request to one change.
- Add or update a test when you change logic in `src/lib/`.
- Don't commit secrets, `.env` files or real Steam IDs of people who didn't agree to it.

## Licence

By contributing you agree your work is released under the project's [AGPL-3.0](./LICENSE) licence.
