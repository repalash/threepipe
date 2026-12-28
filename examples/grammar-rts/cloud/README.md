# Gablecrown's cloud saves: the backend's source

A copy of the teenyapp.com project "gablecrown" (a teenybase app on Cloudflare: https://gablecrown.app.teenyapp.com),
as published on 2026-12-28.

- `teenybase.ts.txt` is the config. The `saves` table: owner (the SHA-256 of the player's key), slot, name, data (the
  game's save code), version and size. One row per owner and slot, at most 1.5 MB. It has no rules, so the CRUD API
  refuses everyone but admins.
- `play.ts.txt` is the page at `/`: the game, for anybody. The newest version in a frame; the player's key to their saved
  games is kept in the browser, never in the address.
- `worker.ts.txt` is the template's worker plus that page and the `/saves/list|get|put|delete` routes: POST JSON with the key,
  CORS for any origin, 12 slots per key.

(Kept as .txt: they import the teenybase runtime, which this repo neither builds nor lints.)

Editing goes through the project's agent API (its agents.md, which holds a token). Save a file, then commit, which
applies the migration. Keep these copies in step with what is published.

The game's side is `ui/cloud.ts` and the Save/Load menus in `ui/menus.ts`. `tools/cloud-saves.mjs` checks it end to
end against the live service.
