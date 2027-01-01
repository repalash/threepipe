# Between the houses

Gardens, yards and verges made by rules: no empty lawn round a home, no two alike, and a calm place or two left in each. Point 4 of
[REFERENCES.md](REFERENCES.md). Made 2027-01-01. All of it is *not ready*.

## Where what is
| File | |
|---|---|
| `items/between.ts` | **the rules**: what stands where on a plot. No three.js in it, it runs in tests |
| `things/garden.ts` | what each thing is made of: 26 things and a bed, four looks each, near and plain |
| `things/life.ts` | the one material of all that lives: it grows, flowers, bears fruit, hangs in the wind |
| `items/gardens.ts` | of a running game: what steps aside, where the hens' yards are, what somebody does by a bed |
| `items/hens.ts` | the hens |
| `items/bunch.ts` | the garden of a home while it is pulled, in two drawings |
| `tests/unit/grammar-rts/between.test.ts` | what has to stay so |

## How a plot gets its things
The plot's grammar (`items/plot.ts`) lays out the house, the path, the beds, the bushes and the farm. It is **not changed**: its random numbers go by the way
through its rules, so one rule more and every old plot is another one. `between()` comes after it and goes over what is free.

1. What the grammar laid is taken, and the door, the gate and the way between them, with room about each.
2. Each thing knows its places, the best first: pots by the door, a butt under the eaves, logs at the chimney's wall, a line where the wind comes, hives with their
   backs to the far fence. It stands at the first that has room, else it is not there.
3. Whether it is there at all: how full the garden is (`full`), against how late this one comes. Its kind (`garden`: kitchen, flowers, orchard, work; or as it comes),
   how rich the house is and the plot's seed say how much it is wanted. Rich: flowers, an arch, a table. Poor: wood, hens, a cart.
4. Along each side of the fence one sort of thing, for a part of its length, or nothing. Before the front fence wild flowers, churns, a trough.

Each thing draws its numbers from its own name and the seed: one more of this changes nothing about that. Its name (`id`) stays when the plot is pulled, so what is
there goes along. One that has to go to another of its places gets another name: it draws in here and comes up there, and does not fly over the house.

A hedge (`fence: hedge`) stands bush by bush where the fence was. One new home in five has one.

## What makes room
- **Something put into a garden** (a well, a bench): what is in its way steps aside, and is back when the other is gone. Nothing of it is kept in the game.
- **Before the fence**: nothing on a road, in water, on a slope, on another's lot.
- **Taken away by hand**: kept with the home as `not.<name>`. Its place stays free. Another kind of garden begins anew.

## The year
One material for all that lives; nothing is made anew as the year goes. Where others have a place on a texture, a corner has two numbers that say what it does:
so high over its foot (it sinks into the earth in winter), a ball of this radius (a flower, a fruit: it closes), so far under its line (washing: taken in from rain,
snow and the night). `gardenAt` in `motion/year.ts` says how far all is, in `YEAR.labGarden`. Its shadow has a material of its own that moves the same way (`shadowOf`).
Old beds of farms and old apple trees do so too.

## For the player
- The **flower grip** at the plot's corner: sideways how full, up and down what the garden is for.
- A tap on a chosen home takes one thing of its garden: the bin (or Delete) takes it away. Undo brings it back.
- Under *Things* ten of them can be put anywhere: vegetable rows, bean poles, flowers, sunflowers, an arch, pots, a table, hives, a hen house (with hens), a chopping block.
- Somebody put into a garden stays there and does what there is to do by them: hoes, picks, chops. Sent elsewhere they go (`garden-rule.6`, `sim/world.ts` `GARDENING`).
- A new home rolls more than its looks: how deep its front garden is, its beds, who lives there.

## What it costs
Two materials, so two drawings for a garden at the most, one of them shared with other things of the land. Shapes are made once for all gardens and marked `many`
(as `feat/everytown-scale` draws what there are many of); from 105 m on each has a plain one (`geometry.userData.far`).

Six homes, drawings and triangles of the homes alone, shadows and depth in it, before and after:

| from | before | after |
|---|---|---|
| 48 m | 272, 1.56 M | 259, 1.73 M |
| 110 m | 268, 1.00 M | 256, 1.30 M |
| 200 m | 109, 0.77 M | 103, 0.95 M |
| 300 m | 91, 0.43 M | 91, 0.50 M |

Laying out a plot takes 0.30 ms (0.24 before), and the last 400 are remembered. All shapes together are made in 0.2 s, each when it is first needed.

### When this meets the scale branch
`looklab/stuff.ts` there draws many materials as one. *Garden life* and the greens of the kitchen beds carry a second extension (`garden-life-1`), which it does not know:
it will draw them by themselves, rightly but each home's for itself. To take them in: a fourth and fifth number for `SWAYS`, and `gardenMoves` (`things/life.ts`) in the
corner's `place`, with the two numbers from `uv`. Their shadows need the same.

## Left
- Nobody walks between the beds: a lot is closed to those who walk, as it was.
- Trees of the garden are all of one kind, with apples.
- Hens have no shadow of their own yet: shadows are drawn only when something large moves.
