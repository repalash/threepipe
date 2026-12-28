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

## Painted from the ground, not placed (in the sandbox since 0.3.54)
Painted from the base, different parts combined with numbers, not single things put at places. `items/painted.ts` (the rock),
`items/rocks.ts` (all that is painted). The ways in the tables above are settings of one brush. (The single pieces of 0.3.53,
`items/formations.ts`, are no longer offered; games kept with them still open.)

- **The brush says where and how much, the kind of rock says the rest:** height, layers, block size, lean, rough, broken, worn, moss.
- **One body:** high and large inside, broken at its edge, loose stones beyond. Strokes of one kind that touch grow together.
- **Joints, layers and veins run one way through all of it.** How much ore is in it is a slider.
- **Each block belongs to its place:** painting more changes nothing that stands. Made in squares of 12 m, only where something changed.
- **Thickets:** elder in the middle, bramble round it, strawberries at the edge; many small plants, drawn with the woods.
- **It is dug:** every 3 m in it is a place that gives stone, ore or berries. One used up is a hole in the rock, with earth for a floor.
  A large rock (43 places) was dug from outside in to the last few without anybody getting stuck.
- It is kept as strokes, as sand is: undo and saved games come with that.
- Open: how much is in a place should follow from its blocks (now each gives what a pile gave); a simpler version for far off;
  the maps paint their own (still piles, lumps and round bushes there); a thicket's berries that go and come again.

## Next, in this order
1. **The map paints them where they belong**, by slope, height, water and wood (the tables above).
2. **Used up in sight:** rock is (above); berries go and come again.
3. **Size is how much is in it:** a great crag feeds a town for long, fieldstones are a day's work.
4. Animals. The catalog has sheep, cow, pig, goat, ducks and a roe deer (MIT); to be seen in our look, and walking, first.

## Water things
The game has none. In the catalog: our own rowing boat and caique (MIT), a small sailing boat and a longship (CC0). No dock that fits our
look: one made by rule from planks and posts, as long as one draws it, out from any shore (`VARIETY.md`: docks). To place in the
sandbox they need a new sort of thing: one that stands there and gives nothing.
