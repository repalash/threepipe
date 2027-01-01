# Peaks

A hill-climb racer: a toy truck on a forest floor. `npm start`, then open `/examples/peaks/`.

| Folder | What is in it |
| --- | --- |
| `physics/` | The car, the bridges and the world in the vertical plane (planck.js, 120 steps a second) |
| `track/` | Levels, and an endless track from a seed: hills, bumps, jumps, ravines, coins and fuel |
| `game/`, `ui/` | Runs, bonuses, the editor's stages, the HUD, the pedals and the menus |
| `render/` | The ground in chunks with its plants and props, the camera, particles and the quality levels |
| `vehicle/` | The cars built in code, on one skeleton |
| `forest/` | The stage: its ground, plants, light and lens, the pickup, and the models built in code |
| `kit/` | The scanned ground material, model loading, the sky's light and the colour grade |

## Adding a stage

A stage is one `Biome` (`biomes/types.ts`): four scanned ground layers and where each goes, scatter rules (a model, how
many per metre, where, how large), the light, and the camera's framing and focus. Copy `forest/stage.ts` and add it to
`biomes/index.ts`. One metre of the game is about 4 cm of the real world.

## Pieces that may become plugins

- `forest/macroLens.ts`: a sharp band at the focus and a blur without noise, for `DepthOfFieldPlugin`
- `forest/leafLight.ts`: the sun through leaves and petals
- `forest/air.ts`: light shafts as cards, until there is a volumetric pass

## Scripted runs

`window.peaks` drives the game from a script: `peaks.at(x)` puts the truck on the track, `peaks.drive(true)` holds the
gas, `peaks.film` renders frame by frame for videos and comparisons.

## Grove 07

Drive `?mode=home` for The Way Home or `?mode=endless` for a seeded stage. The 160 mm truck is scaled
by its wheelbase. Each axle follows one Planck wheel. The glass is a thin alpha-blended dielectric over
a modelled cab. The two deck meshes follow the log curves in `track/wayHome.ts`. The original builders
stay available if a GLB fails to load.

| Option | Purpose |
| --- | --- |
| `stock=1` | Use the original pickup and Trail builders |
| `groveLod=0`, `1` or `2` | Force a detail level for a camera study. Normally ultra uses 0, high and mid use 1, low uses 2 with the truck held at 1. |
| `grovePlants=0` or `1` | Place the existing or candidate fern, sorrel and bonnets beside the starting line. Omit for normal scatter. |
| `groveStudy=1` | Pause automatic rendering at load for the film API and disable TAA for independent camera cuts. Call `peaks.film.start({mode: 'home', warmup: 0})`, then `peaks.film.advance(1)`. |

Source scripts and triangle budgets are beside the models on ThreePipe Cloud.
Run the scripts in separate folders with Python 3, NumPy, SciPy and Pillow.

| Set | Generator | Budgets |
| --- | --- | --- |
| Pickup | [build.py](https://files.threepipe.org/a/a8cb50d804657225/build.py) | [stats.json](https://files.threepipe.org/a/a8cb50d804657225/stats.json) |
| Trail | [hero.py](https://files.threepipe.org/a/c3b908c6ba12e885/hero.py) | [hero.json](https://files.threepipe.org/a/c3b908c6ba12e885/hero.json) |
| Forest | [generate.py](https://files.threepipe.org/a/5f9acc9bfcf0ef0b/generate.py) | [manifest.json](https://files.threepipe.org/a/5f9acc9bfcf0ef0b/manifest.json) |

## Credits

- Fallback pickup: "1950s pickup truck" by Scenario (CC BY 4.0), made with GPT-6 Astra, from the asset catalog
- Ferns, sorrel, twigs and leaf litter: TreeGen Studio by SamG-Coder (MIT), from the asset catalog
- Ground, moss, rocks, bark and sky: Poly Haven (CC0)
- Physics: planck.js (MIT)
- Blur: written after "Bokeh depth of field in a single pass" by Dennis Gustafsson
- Everything else is built in code
