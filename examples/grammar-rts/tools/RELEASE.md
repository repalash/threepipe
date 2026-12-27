Gablecrown is examples/grammar-rts in the threepipe repo, branch feat/grammar-rts.

A version:
1. Commit. `npm run build:generators`, `npm run build-examples`, `npm run lint`.
2. Test: `npm run test:unit -- tests/unit/grammar/ tests/unit/grammar-rts/`, and alone (software rendering is slow)
   `npm run test:e2e -- --grep "grammar-rts" --workers 2`.
3. `node examples/grammar-rts/tools/release.mjs <x.y.z> --notes "What changed"` (first with `--dry`). It copies the game to
   https://files.threepipe.org/p/gablecrown/v/<x.y.z>/, checks it for keys, submits that address here (experiment) and
   points the asset browser link at it.

An address is never changed or deleted: old versions stay playable. A fix is a new version.

Public: only when Palash says so. Then `store.mjs move gablecrown --to public --platform web --url <the usual address>`.

Server: saves are kept by gablecrown.app.teenyapp.com for every stage and version. A change there must keep the versions
that are out working (the save format has a number: SAVE_VERSION in sim/save.ts).
