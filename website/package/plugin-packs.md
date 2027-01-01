---
prev:
  text: '@threepipe/plugin-annotations'
  link: './plugin-annotations'

next:
  text: '@threepipe/plugin-materialx'
  link: './plugin-materialx'

aside: false
---

# @threepipe/plugin-packs

Things made once and used in any game. A **pack** is a folder with a `pack.json`: a kit of pieces, a finished thing, or a look. The plugin loads it by its URL, makes its items at the size of the game's world, and dresses them in the game's look.

[Example](https://threepipe.org/examples/#pack-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/packs/src/PackPlugin.ts) &mdash;
[API Reference](https://threepipe.org/plugins/packs/docs/classes/PackPlugin.html)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-packs.svg)](https://www.npmjs.com/package/@threepipe/plugin-packs)

```bash
npm install @threepipe/plugin-packs
```

<iframe src="https://threepipe.org/examples/pack-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Pack Plugin Example"></iframe>

```typescript
import {ThreeViewer} from 'threepipe'
import {PackPlugin} from '@threepipe/plugin-packs'

const viewer = new ThreeViewer({canvas})
const packs = viewer.addPluginSync(PackPlugin)

await packs.add('https://files.threepipe.org/a/<id of the pack>/', {trust: true})
const log = await packs.make('forest-wood/fallen-log', {params: {length: 4, moss: 0.3}, seed: 2})

await packs.setLook('https://files.threepipe.org/a/<id of a look>/') // all there is, and all to come
await packs.setLook() // as the packs made it
```

- `make(name, {params, seed, far, addToScene})`: `far` makes the simple version for a distance. The settings are those of the item's [generator](../plugin/RuntimeGeneratorPlugin), and change later with `RuntimeGeneratorPlugin.regenerate(log, {params})`: it keeps its look.
- `items`: what the packs have, by name.
- `scale`: for a world that is not at real size. `25` makes 4 cm of the real world one unit. A thing has that size in itself, and its own `scale` is 1, so a game places and scales it as any model. Set it before making things.
- `dress(object)`: gives any object whose materials have roles the look, like the ground of a level.
- The event `dressMaterial` (`{material, role}`) comes for each material of a look when it is made: a game with a shading of its own adds it there, with `material.registerMaterialExtensions`.

## Trust

The generators of a pack are code, which runs in the page of whoever plays. `add` refuses a pack with code unless its folder is under `RuntimeGeneratorPlugin.trustedUrls` (the page's own files are) or you pass `{trust: true}`. Do it for a folder that can't change, like an `a/` folder of threepipe cloud, whose pack you or someone you know has looked at.

## A game's packs in one file

```json
{
    "scale": 25,
    "look": "https://files.threepipe.org/a/<id>/",
    "packs": ["https://files.threepipe.org/a/<id>/", "./packs/rocks/"]
}
```

`await packs.load('./game.json', {trust: true})`. URLs are relative to the file.

## Making a pack

A pack follows the rules of [Assets for Any Game](../guide/asset-rules): real size, the front at `+Z`, and a role on each material. Its `pack.json`:

```json
{
    "name": "forest-wood",
    "version": "1.0.0",
    "type": "kit",
    "label": "Forest wood",
    "license": "MIT",
    "authors": [{"name": "You"}],
    "looks": {"shapes": ["S1"], "surfaces": ["M6"]},
    "items": {
        "fallen-log": {
            "generator": "fallen-log.js",
            "roles": ["bark", "wood", "leaf"],
            "size": "medium",
            "triangles": 20000,
            "far": {"detail": 0.2}
        }
    }
}
```

| Of an item | |
|---|---|
| `generator` or `model` | a [generator module](../plugin/RuntimeGeneratorPlugin), or a `.glb`, in the folder |
| `roles` | the roles of its materials |
| `size` | its size class by its largest side: `tiny` (under 0.3 m), `small` (1.2 m), `medium` (4 m), `large` (20 m), `huge` |
| `triangles` | the most it has, whatever its settings |
| `sinks` | how far it goes below the ground, as a part of its largest side: roots, a bridge over a gap |
| `far` | the settings of its simple version |

`looks` are codes: shapes from `S1` (true to life) to `S6` (minimal), surfaces from `M1` (flat colour) to `M8` (line), where `M5` is clean and `M6` scanned. A game gets a warning when its look is for other surfaces.

A look has a colour for each role it knows, or keeps the material's own textures and changes them (a material cut out of its picture, like leaves on a card, always keeps it):

```json
{
    "name": "wet", "version": "1.0.0", "type": "look", "label": "After the rain", "license": "MIT", "authors": [{"name": "You"}],
    "look": {"materials": {"wall": {"color": "#f3e6cc", "roughness": 0.9}, "bark": {"keep": true, "color": "#9a9a9a", "roughness": 0.3}}}
}
```

## Checking it

In a clone of threepipe:

```bash
npm run check-pack -- path/to/the/pack
```

It builds every item at both ends of each setting, on two seeds, and says what is wrong with which setting: it does not build, is another one each time, floats, has the wrong size, a material without a role, or too many triangles. Then it takes a picture of each item in its own materials and in a painted look, for you to judge.

The same checks run from code: `checkPack(parsePack(json), {module})` gives a list of findings.

The packs of threepipe are in [packs/](https://github.com/repalash/threepipe/tree/master/packs): `npm run build:packs` builds them.
