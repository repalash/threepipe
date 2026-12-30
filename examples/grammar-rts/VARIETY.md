# Variety without making every asset: the two videos and our grammars (2026-12-28)

Two things Palash showed. Both are watched only, nothing of them is copied: names, art and code stay theirs.

## 1. Ruins from six pieces
https://x.com/neilsonks/status/2134851654788985096

**What it does.** Twelve ruins, walls, stairs, circles with water, arches, colonnades, all of the same six counted pieces: three
stones, pebbles, a jar, a tree. The variety is in the plans, not in the models. They are put up in stages, stone by stone.

**Do we have it?** Most of it. `generators/grammars/ruins.cga` makes broken rooms, colonnades, a well, an apse, rubble, from about ten
pieces, by one number for its decay. Pieces come one by one already (`motion/pieces.ts`). What is missing, in order of worth:

| | Missing | How | Then all grammars can |
|---|---|---|---|
| 1 | **What falls lies there.** Today a lost stone is just gone | a `Ruin` step after the grammar: each piece may stay, lean, or lie at the wall's foot; what misses above lies below | any building of any age has its ruin: no ruin is made by hand |
| 2 | **Round plans.** The language splits boxes; a circle is one finished model | a new operation: repeat along an arc or a line drawn (`Along`) | circles, apses, amphitheatres, curved streets, viaducts |
| 3 | **Arches of stones** | a piece of `pieces-stone.ts`: wedge stones from a span and a rise | bridges, aqueducts, gates, vaults |
| 4 | **Time grows over it.** | years as one number: moss, grass in joints, ivy, a tree in the court (we have trees, undergrowth and moss) | old quarters look old |
| 5 | **More plans.** Ruins has one | the plan picked by the seed: shrine, stair, ring, arcade, tower stump, bath, bridge pier | a hundred different ones on a map |
| 6 | **A count of pieces** | what a building is made of, as a list | costs and carrying that are true: a wall is 40 stones |

**The rule for the pass over all ages:** a new age is *a kit of 20 to 40 pieces in full detail, and rules*. Hands make pieces, joints
and one landmark. Rules make houses, streets, wear, ruins, building stages and the far version. An asset nobody can take apart into
pieces is a landmark or a mistake. The city library is to hand its buildings over that way: pieces and plans, not only finished models.

## 2. Land that is drawn, with towns that follow
https://x.com/pierscowburn/status/2135685265083801912

**What it does.** A block of sea with land in layers. A brush raises and cuts it. Towns stand on its terraces, with walls, bridges and
docks, and are built anew at once as the land or the sea's level changes.

**Is it like our grammar?** Related, but the other half. Ours says how *one* building is made on a lot. His decides *where* lots,
walls, stairs and docks are from the shape of the land, and does so again at each touch. From outside one cannot tell how he does
it. Ours would be: land → levels → streets and lots → our grammars on the lots.

**Can we make it, apart from the game?** Yes, as an example of its own on the same parts. It would be good for the game too: a town
that finds its own lots is what the later ages need.

| Part | Have | To write |
|---|---|---|
| Brush for land, live | yes (`field/state.ts`, the sandbox) | land in steps (contours), a cut block with sides |
| Water | shore, foam, depth, streams, ponds | its side seen through the cut; a level one drags; a fall over the edge |
| Houses | grammars of 16 kinds, four ages, three peoples | small quick ones for hundreds at once, as squares of instances like the woods |
| Where they stand | nothing: lots are placed by hand | the heart of it: level ground → streets along the contours → lots; only what is near a change is made again |
| Walls, stairs, bridges, docks | walls, terraces | stairs between levels, bridges over water, docks where land meets sea |
| Life | people, deer, wind, seasons, day | boats, birds, smoke, clouds |

**Assets it needs: few.** Two or three boats, a dock's pieces, a lamp. All else is made by rules from what is there.

**What we took already:** everything shows before it is done (the brush's ring, a stream's way, a pond's sheet), trees by brush, a hollow
that fills. **Next to take:** dragging the water's level, and houses that settle anew when the ground under them changes.

## 3. A whole island from a seed (2026-12-30)
https://github.com/proyecto26/procedural-island-skills (MIT; version 0.1.1 draws with WebGL as we do). Timber village, river, walk-in houses; nothing in it can be edited.
**Take, with its notice:** bridges that find their crossing and level its ends; paths that find the cheapest way from the square to each door; soft banks beside roads; rooms
planned as plain data; its checks (40 seeds of each kind, for what floats and what cannot be walked). **Leave:** its trees, water, erosion, and its look.

## 4. A real city, 11,000 houses at once (2026-12-30)
https://themini.world/city-kit/ (Lucerne from open map data; WebGPU only). Its author gives the whole code away to copy and
build with (his post and the page say so): used with a word of credit; the map data of Lucerne only with "© swisstopo" in sight. Clone: `.repos/city-kit`.
**The method:** a house is a bare shell of walls and a roof; rules lay windows, shutters, shops, dormers and tiles on it as shared pieces; far away the pieces go first (people 460 m, windows
420 m, flower boxes 230 m) and the shell stays. Light: the town as a grid seen from above, probes that gather what sunlit walls and roofs give back, worked on only while the light changes.
**For us:** the far version of a building (done: `items/afar.ts`: homes far off are drawn together, from the same pieces, simpler), and the look of dense quarters from *Sail* on. Real cities: `WORLD.md`, later.

## Where they fit in the ages
| Step in `AGES.md` | From 3 | From 4 |
|---|---|---|
| 1. the four ages, as a good game | checks for our maps, rooms (later) | far versions of houses |
| 2. carrying: roads, carts, a second town | bridges, ways that find themselves, banks | |
| 3. *Steam* as a trial | the bridge becomes a viaduct | rows of houses by rule |
| 4. the other ages, to *Space* | | thousands of houses, bounced light |

## The models in 3 and 4: all made by code, no model files (2026-12-30)
| | There | We lack |
|---|---|---|
| Island repo (`src/build/`, about 1,900 lines of three.js) | houses in five styles, stone towers, stone and timber bridges, a pier; well, market stall, bench, signpost, barrels, crates, woodpile, laundry, garden, cart, hay, campfire, rowing boat; three fences; 18 pieces of furniture, stairs; six trees; a whale | bridges, pier, boat, well, stall, signpost, crates, campfire, nearly all furniture, the whale |
| City kit (`code/engine/src/kit.blood`, 384 lines) | 21 small parts put on real house shells: windows, shutters, flower boxes, arches, chimneys, dormers, shop fronts, railings, lamps, far windows, people, a swan, trees near and far; landmarks of Lucerne only | dormers, shop fronts, arches and far windows for the later ages |

The first are detailed enough for near; the second are made to be seen from afar, thousands at once.
