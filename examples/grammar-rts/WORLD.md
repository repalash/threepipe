# Later: one world, the whole Earth, that goes on by itself

Talked through with Palash on 2026-12-28. **For later: nothing here is begun.** His ideas: a very large world, kept and run on a
server, streamed, fully playable from near to far; it runs at the speed its resources allow, goes on while one is away, and several
people share it; the whole Earth, where one keeps going and finds other landscapes.

## The shape of it
- **Land in tiles at about 12 levels of detail.** A device holds only what is on its screen, so a frame costs about the same however large the world is.
- **Kept: a seed or the Earth's data, and every change** (digging, roads, buildings, plants). We keep strokes already.
- **The real Earth, about 1:50** (my advice, not decided): 800 km round, the 30 m height data becomes a point every 60 cm. Data gives the shape, our rules the detail, so the look stays ours.
- **A place wakes when someone settles there.** The cost follows the places lived in, not the planet.
- **The rules on a server, with a dial for speed.** Real speed while somebody is there, fast when nobody is. One region runs on one core: more cores are more regions, not a faster one.
- **While one is away:** standing orders, and a report on return, best as a time-lapse. My advice: a town that lives and is steered, not a game where one falls behind.
- **Transport becomes needed, not decoration** ([AGES.md](AGES.md)); goods that exist only in some places are the reason to travel.

## Measured (0.3.48, the Mac's GPU, 1920 × 876, once each)
| | 600 m (now) | 900 m | 1200 m |
|---|---|---|---|
| A frame at the town | 30 ms | 32 | 35 |
| All of the land in view | 41 ms | 77 | 120 |
| The same without trees | 31 ms | 67 | 100 |
| Frozen at the start | 3 s | 7 | 12 |
| Page memory | 1.3 GB | 1.7 | 2.5 |

**Since then (0.3.49):** ground coarser with distance, far trees in large groups, positions reckoned once a frame. All of the land in view: 37 ms at 900 m, 59 at
1200 (the Mac was less busy too: the town read 20 and 23). Against 0.3.48 in turns, at Palash's size and the same sharpness, 600 m: all of it 39 to 30 ms, half way out 39 to
37, the town 28 as before. **What limits the size now is the start (6 s frozen at 900 m, 12 at 1200) and memory**, not the view.

**Since then (2027-01-01):** all that stands is drawn in a few draws, however much there is: [SCALE.md](SCALE.md) has the numbers that count now.

The rules took about 0.1 ms for a tenth of a second in a town just begun (600 m). Not measured: a big town, an iPad.

**Positions of things that stand still** (three.js-modded #43, `matrixWorldStatic`, tried 2026-12-28 in a copy of the game: ground, grass, woods and the first
things marked; taking turns; processor time of a render; nothing ended up in a wrong place):

| | as three.js does it | once a frame (what we do) | marked static |
|---|---|---|---|
| the game at the town, 600 m, 1,800 objects | 8.3 ms | 8.0 | 8.1 |
| the game at the town, 1200 m, 4,300 objects | 12.8 ms | 11.0 | 10.3 |
| a plain scene, 20,000 objects, most out of view | 70 ms | 54 | 49 |

Worth it from the larger lands on. It needs a call (`invalidateMatrixWorld`) wherever a marked thing is moved: trees that fall, bushes that draw in, things moved in the sandbox.

**Our own groups of trees against threepipe's RenderBatchingPlugin** (#462, tried 2026-12-28 in a copy: each tree an object of its own with the same four levels, 244 batches;
taking turns, the pictures the same). A frame, and in brackets the processor's part:

| | ours | the plugin |
|---|---|---|
| 600 m, 3,400 trees: town, half way out, all of it | 15 (4), 21 (6), 17 (5) ms | 20 (7), 24 (8), 18 (7) ms |
| 1200 m, 9,900 trees | 18 (8), 23 (9), 22 (8) ms | 26 (12), 28 (13), 24 (11) ms |
| memory for them | | 140 MB more, 270 at 1200 m |
| the slowest frame after one tree more | 25 ms, 64 at 1200 m | 81 ms, 195 at 1200 m |

So the trees stayed ours. Both ways of grouping are history since 2027-01-01: trees, homes and things share one store ([SCALE.md](SCALE.md)).

## In what order
1. ~~What the view of the whole land costs without trees~~: it was the ground in full detail, and trees drawn in 554 small groups (done, 0.3.49).
2. Fine ground only near the camera and where something was changed; the land made in pieces, no freeze at the start.
3. Impostors for far forests and towns (#461 is merged, #462 and #463 are open). Draws are no reason for them any more, triangles are.
4. One town on a server: speed dial, report, time-lapse. Then a second person, first to watch, then to play. The sandbox's changes have to become orders for that.
5. Regions side by side; then the Earth's data; landscape kits (10 to 15) and building styles by region.

## Data (licences to be read in full before anything is public)
Heights: [Copernicus DEM](https://registry.opendata.aws/copernicus-dem/), 30 m, some countries missing. Cover: [ESA WorldCover](https://registry.opendata.aws/esa-worldcover-vito/index.html), 10 m, CC BY 4.0,
ESA's approval asked for advertising. Rivers: [HydroRIVERS](https://hydrosheds.org/page/hydrorivers), sources differ on commercial use.

## Open, for Palash
One shared world, or one for each player? A living town, or a game one can fall behind in? The real Earth, or an invented one?
