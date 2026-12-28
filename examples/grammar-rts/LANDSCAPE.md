# Gablecrown: the whole landscape

What Palash asked for after playing 0.3.35 (2026-12-28): the grass looks good from near and repeats itself from far; more variety in trees
and plants, built up from the library we have; and one landscape with desert in one place, forest in another, sea in another, as true to
nature as the cliffs are, which water has shaped.

**Decided by Palash (2026-12-28):** true shapes and species in our own bright, painted light, no photo surfaces; one map of about 600 m a side with
all lands on it; first the meadow, then the trees, then the land as a whole. The wind stays quiet.

## What we have
| | |
|---|---|
| **Plants** | *treegen* in our catalog (MIT): 2,037 species, most trees at four ages or specimens (4,755 files). Each has its habitat, region, height and full recipe; its generator is open source (ProcThreeTree) |
| **Water's work** | `field/erosion.ts` (drops that carry earth), so far on the rocky coast only |
| **Grounds** | meadow, three kinds of sand, rock with loose stone, snow, a sea, streams, wheat |
| **The map** | made from a number: hills, places for towns, woods, ore. All of it one climate |

Tried on 2026-12-28: 25 species on our meadow in our look. The shapes are right at once. To do: the greens of each brought to ours (some come
out pale, some nearly black), and much lighter ones for far away (now 7,000 to 33,000 triangles each).

## The idea
**The land is not painted, it comes about.** Each step uses the one before, so everything is where it would be in nature:
1. **Raise it**: a few ranges, a plain, a coast.
2. **Let water work** on all of it: valleys, ridges, fans of gravel at their feet; where water gathers, a river; where it ends, the sea.
3. **Reckon three numbers for each place**: how warm (height, north or south), how wet (near water, on the side the rain comes from), how deep the soil (steep: none).
4. **The land follows from the three**: warm and dry, desert; warm and wet by the sea, palms and mangroves; mild, meadow and leafy forest; cold, firs, then
   heather, then bare rock and snow. They run into each other; nobody draws a border.
5. **Plants follow from the land**: each species only where its habitat is. In groups, old ones in the middle, young ones about them, bushes at the
   wood's edge, ferns in its shade, dead wood, clearings.

## Grass, from near to far
What makes it look alike from far is that it is one thing everywhere. What the picture needs is something to see at every distance:
| Seen from | What is there |
|---|---|
| near | blades (there already), clover, leafy weeds, stones with moss |
| the usual height | drifts of flowers in one or two colours, long grass along fences, walls and trunks, bare earth, trodden ways |
| far | large fields of another tone: dry ridges, lush hollows, meadow by the wood. They follow the ground (wet, steep, shade), not a noise |

## Order
1. **The meadow**: the three distances above. It is what one sees most, and what looks weakest. (In: `field/meadow.ts`, `field/undergrowth.ts`; its sliders are on *Field*. It costs under 1 ms a frame.)
2. **The plants**: about 30 species for the start, their greens matched, light ones for far away; woods that grow as woods do. (In: 15 trees, items under *Wild tree*, `items/species.ts` and `items/forest.ts`. Each stands where the ground suits it; as quick as before. To do: more bushes, stumps and fallen logs, old giants, the yard's own trees.)
3. **The land comes about**: steps 1 to 4 for the whole map, still one number. The towns' starts stay fair. (In: *Big land* in New game. `play/nature.ts` is the land, `play/big.ts` makes it one to play on: four level places for towns with the same round each, rivers with fords, dunes, ledges and gullies in the mountains, what stops one. `field/field.ts` draws it with what there was: sand, sea, streams, rock (`field/crags.ts`); snow lies on the peaks. To do: a sand of its own for each land, palms and cactus, lakes, waterfalls.)
4. **Land after land**: forest and mountains, then coast and sea, then desert, each finished before the next.
5. **In the game**: what each land gives (fish, palms, stone), who lives there.

Good when: one cannot tell from any height where a pattern repeats; each land is known by its outline alone; and it runs as fast as now.

## Fuller trees (in, 2026-12-28)

Each of our 15 species has four shapes: young, two grown ones and an old one, made light once from the catalog's (treegen, MIT) by
`tools/trees.mjs`: 48 MB and up to 25,000 triangles each became 9.8 MB and at most about 10,000 (`trees/`). Thin twigs went, fewer leaves are
a little larger. The young ones load first, so that a wood stands at once; the grown ones take their place as they come. A patch of wood has one
grown shape, each tree turned its own way, an old one here and there, young ones beside them. Costs about 1.5 ms a frame at his screen's size,
the shadows over the whole picture included. To do: measure on the iPad; more species.
