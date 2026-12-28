# How stone, ore, berries and animals occur (2026-12-28)

Trees come in 15 kinds and four ages. Stone was one pile, ore one lump, berries one bush, animals one deer. This is how they get as
varied without an asset for each.

**The rule: few pieces, many ways to lie.** A broken block, a round stone, a column, a crystal, a tuft. A *formation* is a rule for
how they lie, and the rule is what nature did there. `items/formations.ts`; each has endless shapes by a number.
**The shape says how it came about, the colour says what it gives.** Grey is stone, a warm vein in it is ore: known at a glance in any shape.

| Stone | What did it | Where it belongs |
|---|---|---|
| Fieldstones | ice left them, frost lifts them | meadow, field edges |
| Erratic | a glacier carried one, alone | open grass, seen from far |
| Ledge | layers of the hill come out aslant | on a slope, along it |
| Crag | hard rock left standing | hilltops, steep ground |
| Tor | granite weathered along its joints | high moor |
| Scree | frost breaks a slope | at the foot of steep ground, fan downhill |
| Columns | lava that cooled slowly | coast, volcano land |
| Pavement | bare limestone, level with the turf | dry plateaus, by the sea |

| Ore | What did it | Where |
|---|---|---|
| Vein | hot water filled a crack | in crags, hills |
| Banded | laid down in a sea, layer on layer | slopes, valley sides |
| Lumps | the rock about it wore away | flat ground, near water |
| Stained | it runs out of the rock | cliffs |

| Berries | Where |
|---|---|
| Bramble: a long mound | a wood's edge, along fences |
| Bilberry: a carpet | under pines, on heath |
| Elder: higher than a person | by water, old walls |
| Strawberry: low patches | clearings |

| Animals (to do; they need models that walk) | How they live |
|---|---|
| Deer: stag, hinds, fawns | a herd at the wood's edge, flees |
| Boar | alone or with young, in the wood; fights back |
| Sheep, goats | loose flocks, on hills; can be led home |
| Hares | singly in the meadow, quick, little food |
| Ducks, fish | on ponds, in shoals; need water and a boat or a net |

## Painted from the ground, not placed (trial, 2026-12-28)
Palash: painted from the base, different parts combined with parameters, not single elements put at places. `items/painted.ts`; seen in
pictures only, not in the game. The ways in the tables above become settings of one brush.

- **The brush says where and how much, the kind of rock says the rest:** height, layers, block size, lean, rough, broken, worn, moss.
- **One body:** high and large blocks inside, broken at its edge, loose stones beyond. Two strokes that touch grow together.
- **Joints, layers and veins run one way through all of it.** Ore is a share of a rock, not a thing of its own.
- **Each block belongs to its place:** painting more never changes what stands; digging takes blocks away and shows what is inside.
- **Thickets the same way:** elder in the middle, bramble round it, strawberries at the edge.
- Costs: 5,000 to 20,000 triangles a body. A thicket takes about half a second to make: too slow to paint with, to be made in parts.
- Open: how villagers walk round it and how much is in it (count of blocks), its simple far version, grass and earth in its cracks,
  the ore's orange is too loud, saving (the strokes only).

## Next, in this order
1. **The map puts them where they belong**, by slope, height, water and wood (the tables above). So far they are in the sandbox only.
2. **They are used up in sight:** a crag becomes a quarry face with cut blocks, a vein an open cut, a bush loses its berries and gets them again.
3. **Size is how much is in it:** a great crag feeds a town for long, fieldstones are a day's work.
4. Animals. The catalog has sheep, cow, pig, goat, ducks and a roe deer (MIT); to be seen in our look, and walking, first.

## Water things
The game has none. In the catalog: our own rowing boat and caique (MIT), a small sailing boat and a longship (CC0). No dock that fits our
look: one made by rule from planks and posts, as long as one draws it, out from any shore (`VARIETY.md`: docks). To place in the
sandbox they need a new sort of thing: one that stands there and gives nothing.
