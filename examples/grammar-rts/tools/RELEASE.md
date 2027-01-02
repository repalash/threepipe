Gablecrown is examples/grammar-rts in the threepipe repo, branch feat/grammar-rts.

A version:
1. Commit. `npm run build:generators`, `npm run build-examples`, `npm run lint`.
2. Test: `npm run test:unit -- tests/unit/grammar/ tests/unit/grammar-rts/`, and alone (software rendering is slow)
   `npm run test:e2e -- --grep "grammar-rts" --workers 2`.
3. `node examples/grammar-rts/tools/release.mjs <x.y.z>` (first with `--dry`) copies the game and all it imports to
   https://files.threepipe.org/p/gablecrown/v/<x.y.z>/ and checks it for keys.
4. `node examples/grammar-rts/tools/live.mjs <x.y.z>` opens that copy on the GPU browser: the game starts, the asset
   browser and a part's page load, nothing is missing. (0.1.0 lacked two files and did not start: only this finds that.)
5. `node examples/grammar-rts/tools/release.mjs <x.y.z> --submit "What changed"` gives it to the store (experiment) and
   points the asset browser link at it.

An address is never changed or deleted: old versions stay playable. A fix is a new version.

Public: only when Palash says so. Then `store.mjs move <app> --to public --platform web --url <its address>`.
Two games come with each version: *Gablecrown*, the original (`index.html`; https://gablecrown.app.teenyapp.com), and *Everytown*
(`items/`; https://everytown.app.teenyapp.com). Those are the addresses to send to people: they always show the newest version.
In the store each is an app of its own, with the version it was last submitted with.

Server: saves are kept by gablecrown.app.teenyapp.com for every stage and version. A change there must keep the versions
that are out working (the save format has a number: SAVE_VERSION in sim/save.ts).

Before a release that changes how things are drawn: `node examples/grammar-rts/tools/sweep.mjs <name> <address>/ laptop`, and `phone`: 0 wrong. It looks from ten distances and changes the sharpness and the window at each.
