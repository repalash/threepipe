# Sandbox and placing: what Palash asked for (2026-12-28, on 0.3.47)

| | What | State |
|---|---|---|
| S1 | Trees and the like are painted, as with a brush | done: Brush width and thickness, one kind, several (Shift) or all mixed, a brush that clears; one stroke is one step back. Not on roads, in yards, in water |
| S2 | Placing one tree takes long; it is only one more of the same | done: 285 ms to none over 30. It made the whole wood, the whole meadow and all undergrowth again, and 7 shaders; now only what changed |
| S3 | People hang from the pointer, and drop when they are put down | done: they hang and kick, look red where they cannot stand, fall and land; engines and riders too, and those moved about |
| S4 | Pictures of the things and people in place of icons, with a name when the mouse is over them | done for buildings, nature and people (items/pictures); the ground's brushes keep their words |
| S5 | What is placed can be turned, in the sandbox and in the game | done: press and draw, it looks there; R or the turn button; both in the game and in the sandbox |
| S6 | Paths, paving, terraces: show what will happen before the click, and while one draws | done: a ring in the colour of what comes; a stream's way with arrows; a pond's and a terrace's shape; Raise shows the hill |
| S7 | The stream: which way does it run? A pond, a hollow that fills; zigzags over one another leave faults | done: it runs from the higher end to the lower. New: Pond (click a hollow: it fills to its rim; else it is dug as painted). A stream drawn to and fro is one pond; one that meets water ends there; people go round, nobody builds in it |
| S8 | Sliders act while they are dragged, not only when let go | done: at once, and one slide is one step back. Wealth did nothing: it does now |
| S9 | Putting a building down: right in both, as nice as holding it (now it just appears, or flashes and is an empty site) | done: the very house that hangs there falls, lands with dust and stands (sandbox), or takes itself apart down to its first stones (game). Before, the one placed was another one (age, variant) that was not made yet: that was the flash |
| S10 | A wall: only posts come, not the wall between them; how one draws it is not clear | done: in the sandbox each click set one lone piece, which was a post. Now it is drawn, as in the game, and rises piece by piece; one by itself is a short stretch; while it is built one rope runs along it |
| S11 | A frame drop whenever something new appears: where from, and can it be kept ready | done: a core fault (materials thrown away although kept, fixed by #478), all remade for one thing (S2), and shaders made at first sight: now each is drawn once ahead of time. First barracks 663 to 59 ms, a wall 370 to 36, a road 280 to 81 |
| V1 | Interactions like https://x.com/pierscowburn/status/2135685265083801912 (its water, its drawn land with houses): is it like our grammar, can we make it apart from the game, what does it need | open |
| V2 | Ruins and variety like https://x.com/neilsonks/status/2134851654788985096: note for the pass over all ages; check that our grammar system can do it, not by making every asset by hand | open |
| D1 | The plan from huts to robots and all research so far, documented, with an index | open |

## Second round (2026-12-28, on 0.3.52)

| | What | State |
|---|---|---|
| T1 | Sand cannot be painted where a building's lot is | done: a lot is the land's own ground now, its yard is painted on it |
| T2 | Painted trees flicker about a second later, all at once | done: a fallen tree stays until the wood draws it |
| T3 | What do the food, wood and stone sliders do? | done: they are what your town owns; now under *Your stores*, each with its sign |
| T4 | Icons for the ground's brushes | done: a drawing of what each does, in groups |
| T5 | Boats, a dock and the like, to place | in the catalog, not in the game: `NATURE.md`, *Water things*; next |
| T6 | The bar changes its width with every tab: a better interface | done: one size in every tab, the settings always at the right; nature in five kinds |
| T7 | Stone, ore, animals and berries as varied as trees: how do they occur in nature, and what would one see | design in `NATURE.md`; 8 ways for stone, 4 for ore, 4 for berries to try in the sandbox; the map and animals open |

## Third round (2026-12-28, on 0.3.53)

| | What | State |
|---|---|---|
| U1 | Another map without leaving the sandbox | done: Maps in the bar above; ten maps, other shapes; each is kept as one left it |
| U2 | Rock, ore and thickets painted from the ground (`NATURE.md`), in place of the single pieces | done: 6 kinds of rock, 4 thickets, *Ore in it*; Clear takes away; villagers dig it |
| U3 | Ore less loud; earth and grass at a rock's foot; layered rock as beds; thickets fast enough to paint | done: ore golden and quiet; earth and green tufts at the foot; beds of slabs; a thicket is many small plants (2 ms a step) |

## Towns (2027-01-01)

| | What | State |
|---|---|---|
| W1 | The hall of another town is pulled and edited as any home is | done: the same grips. A house always has room on its plot: made larger it pushes the fence out, pulled back it gives it back (`own-home.ts` `pulled`) |
| W2 | A town one founds has a square of its own | done: before the gate, as wide as the plot, 12 m deep or as much as the land there has room for (9, 6, none); laid from its middle outwards, with a rose in it. It belongs to the hall (`square` among its numbers): moved, turned, copied, saved and undone with it, and its front edge has a grip. People walk over it. A town founded before has none until one pulls it out |
| W3 | Zooming out fast stopped for a moment | done, by what was measured: materials were thrown away and their shaders made again each time a building changed its shape with the distance; the picture changed its size in mid-flight; shaders were made at first sight. Left: one shadow shader of the ore (70 ms, once), and sending the far shapes of homes to the graphics card (25 ms, once a square) |

## The ground remembers (2027-01-01)
Under Ground: *Tread* does as many feet do, a little each time it goes over; *Ruts* as a cart; *Wipe* takes both away, and what people wore, but no road. Under Time: *Rain*.
How it works: [GROUND.md](GROUND.md), "It remembers".

## Between the houses (2027-01-01)
A home's flower grip: how full its garden is, and what it is for. A tap on a chosen home takes one thing of its garden, to take it away. Ten garden things under Things. Somebody put into a garden works there.
How it works: [BETWEEN.md](BETWEEN.md).

## Fingers and the mouse

- **A finger** (or a pen): a drag moves the land, whatever it came down on. A tap chooses a thing; only the chosen thing goes along with a drag, its knob turns it. Two fingers always move the view, and are never a tap. Tapped twice, the view flies down to it.
- **The mouse** takes a thing and moves it in one go, as before; beside the things it moves the land.
- With something from the bar in the hand, one finger places it and two move the view.
- **What hangs from the hand is the thing itself.** The hall and the homes a map starts with are models of their own; while one is moved, that very model hangs there (`Buildings.stood`), not the usual one of its kind.
