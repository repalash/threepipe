# Packs

Kits, things and looks for any threepipe game. Each folder is one pack; what it may say is in
[plugin-packs](../website/package/plugin-packs.md), what makes an asset fit every game in
[Assets for Any Game](../website/guide/asset-rules.md).

| Pack | |
|---|---|
| `forest-wood` | a kit: a fallen log, a tree root, a log bridge |
| `painted` | a look: clean, bright colours without photographs |

- `npm run build:packs` builds them into `packs/dist/<name>/`, folders that can be uploaded as they are
- `npm run check-pack -- packs/dist/<name>` checks one and takes its pictures (`tmp/check-pack/`). It needs the built core and
  plugin: `npm run build`, then `npm run build --prefix plugins/packs`
- `npm run cloud:upload -- packs/dist/<name> a/ --folder` gives it an address that never changes

## Making a kit with your own agent

You know how the thing should be; the agent writes the code. Say this to it, in a clone of threepipe:

> Make a pack in `packs/<name>` as `packs/README.md` says: a kit of <what, for example: market stalls of an old town>. Read
> the guide Assets for Any Game and `packs/forest-wood` first. Show me pictures from `check-pack` after every step.

Then talk about the thing, not about the code:

1. **Two or three things, not twenty.** One that is seen often, one that is special.
2. **What changes from one to the next.** These are the settings: how long, how many, how worn. Say the smallest and the
   largest that still look right.
3. **Proportions first, in plain shapes.** Then the joints and edges, then the materials.
4. **Look at both ends of every setting**, and at three seeds. That is where a kit breaks.
5. **Hand it over** when `check-pack` has no ✗, and the pictures look right in both looks.

For the agent:

- A generator is one module, `generator` and `generate`, as in `packs/forest-wood/fallen-log.ts`. All sizes are metres, all
  chance comes from the seed, and threepipe is `provided.threepipe`.
- Without a viewer, or offline, it still builds, with plain materials. The tests run it that way.
- Every material has a role. What a game should be able to colour apart is a material of its own.
- Textures go to threepipe cloud, with their licence beside them, never into the repository.
- A finding of `check-pack` is fixed in the generator. Raise a limit in `pack.json` only when the thing is worth it.
