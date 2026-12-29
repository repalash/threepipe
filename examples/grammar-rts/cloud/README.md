# The two games' apps on teenyapp: the source of their servers

- **gablecrown** (https://gablecrown.app.teenyapp.com): the original game at `/`, and the saves of both games. `worker.ts.txt`,
  `teenybase.ts.txt`.
- **everytown** (https://everytown.app.teenyapp.com): the new game at `/`. `everytown.ts.txt`.
- `play.ts.txt` is the page of either: the newest version in a frame; it keeps the game's settings and saves in the player's browser.

`node examples/grammar-rts/tools/pages.mjs gablecrown|everytown [--publish]` puts them there. They show the newest release by themselves:
only a change of the pages needs it.

- `teenybase.ts.txt` is the config. The `saves` table: owner (the SHA-256 of the player's key), slot, name, data (the
  game's save code), version and size. One row per owner and slot, at most 1.5 MB. It has no rules, so the CRUD API
  refuses everyone but admins.
- `worker.ts.txt` is the template's worker plus that page and the `/saves/list|get|put|delete` routes: POST JSON with the key,
  CORS for any origin, 12 slots per key.

(Kept as .txt: they import the teenybase runtime, which this repo neither builds nor lints.)

Editing goes through the project's agent API (its agents.md, which holds a token). Save a file, then commit, which
applies the migration. Keep these copies in step with what is published.

The game's side is `ui/cloud.ts` and the Save/Load menus in `ui/menus.ts`. `tools/cloud-saves.mjs` checks it end to
end against the live service.
