# Gablecrown: how things move

What Palash asked for (2026-12-27): the interactivity, motion and animations of this trailer:
https://x.com/BUGBananai/status/2137199397708722218 (Afterbloom). To learn from; its look and its designs are not taken.

## What it does, seen frame by frame
| | What one sees |
|---|---|
| **Holding a house** | it hangs over the ground and follows the hand, swinging a little; squares show only near it; bushes and a tree in its way draw in, and come out again when it has passed; the picture's edge goes darker |
| **Setting it down** | in under a second: base, stones, walls with their windows, bare roof, then tiles in a sweep, chimney, smoke |
| **Road** | the way is shown in pale yellow; its stones turn up out of the grass one by one, just behind the hand |
| **Terrace** | drawn as a box with posts; the earth rises, bare at its sides; the wall is laid stone by stone, row on row; small things pop out along it |
| **Channel** | a drop goes with the hand; earth opens behind it; then water runs in, and falls over the edge |
| **The year, the day** | one season passes into the next tree by tree, snow comes in patches, evening turns to night, windows and lamps light up |
| **Always** | wind in the grass, falling water, smoke, petals, a slow camera |

## The one idea behind it
**Nothing appears, and nothing disappears: it comes, piece by piece, each piece a little after its neighbour.** Three numbers for a piece are
enough: when it comes, from where, and how it settles. They lie in the mesh; the graphics card moves the pieces by one clock. So a thousand
roof tiles cost as much as none, and nothing in the rules has to wait for a picture. We do it already for reeds on a bank (`born`), a stream's
water and wheat.

## How ours goes further
Villagers build. So a house does not pop up by itself: every blow of the hammer brings the next pieces, more hands bring them quicker, and one
that is left half built stands half built. Taken down or on fire it goes the same way back.

## In this order
| | What | Good when |
|---|---|---|
| 1 | **Pieces that come**: one system for all; first the town hall: stones, frame, walls, tiles, chimney | any building of ours can be put up, stopped, and taken down by one slider, at full speed |
| 2 | **Holding and setting down**: it follows the hand with weight; what is in the way ducks; squares only near it; dust and a small settle as it lands | it feels good with nothing else on the screen |
| 3 | **The ground answers**: a road laid stone by stone behind the hand, a terrace with its wall; the stream has it already | each is drawn in one stroke |
| 4 | **The day and the year**: light through the day, windows lit; leaves turning tree by tree, snow in patches | a year passes without one jump |
| 5 | **Small life and sound**: wind through all plants, smoke, petals, cloud shadows; every one of the above heard | one likes to just look at it |

Each movement is an item (kind *movement*) with sliders: how quick, how far apart, from how high, how much it swings. Who wants less movement
(a setting of the system) gets the same without swinging and dropping.

## Where it stands (2026-12-28)
All five are in, on the ground page (`?page=ground`) and in the game. In the game each comes in as its item leaves scratch: *Piece*,
*Holding*, *Day*, *Year* and *Wind movement*.

| | Code | Still to do |
|---|---|---|
| Trees | `items/woods.ts` (`_fall`): felled, they fall and are carried off | a stump |
| Pieces | `motion/pieces.ts` (`Coming`), `items/buildings.ts` (`step`, `_sites`) | taken down or on fire: the same way back |
| Holding | `motion/hand.ts` (`Held`, `Ducks`), `motion/puffs.ts` (dust, smoke), `motion/marks.ts` | trees do not draw in (they block a building) |
| Ground | `field/roads.ts`, `motion/laid.ts` | roads and terraces in the rules of the game (they are only on the ground page) |
| Day, year | `motion/year.ts`, `looklab/style.ts` (the year), `items/weather.ts` | bare trees in winter, ice |
| Small life, sound | `motion/falling.ts`, `audio.ts`, `items/sounds.ts` (what is heard when) | |

What it costs: the noise of the seasons is looked up in one small picture, and each material is compiled for its own kind of surface only.
So the whole of it draws as quickly as the game did before.
