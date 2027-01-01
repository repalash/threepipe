# Gablecrown: the ground, alive

What the land has to become: sand, snow, crops, streams, rocks, and a land one paints by hand (Palash, 2026-12-27). As good as the
reference below or better, in **our** look (`LOOK.md`), not in its brushstrokes.

## The reference
https://x.com/pradeepXkapoor/status/2137226519349281210 (four scenes and their prompt, in the first reply), and the rocks it quotes:
https://x.com/Aaron_porter/status/2135055699583578397. Small painted islands; one gesture changes each, then it goes back by itself.
To learn from; none of it is copied, and its videos stay out of the repository and of our pages.

| Scene | What one sees | What makes it good |
|---|---|---|
| Snow | a finger wipes snow off a meadow; it falls again | a **thick** layer with a broken, upright edge, blue inside; caps on the wall and the gate; tracks; what is under it comes back in stages: straw, green, flowers |
| Desert stream | a finger draws a river bed; water runs in; it dries up | the bed is dug, wet earth darkens, water follows, plants come outwards from it: moss, reeds, bushes. The sand has patches of ochre, rose and violet, long wind streaks, cracks, pebbles, dry tufts, long shadows |
| Wheat | wind goes through it, a finger parts it | every ear drawn; wind as **pale waves**; stems bend from the foot; green stems under gold ears; the field's cut side; poppies |
| Courtyard | a finger moves the sun | two families of light: warm cream, cool violet; a lattice's shadow over the steps |
| Rocks (quoted) | one lifts and sets boulders | flat faces, straight layers, deep cracks, moss on top; stones seen through green water, a thin bright line where it touches them |

## What we take
- Detail in **patches**: large quiet areas of slowly changing hue, small things gathered in a few places, never evenly.
- Every cover has a **thickness and an edge** of its own. Two covers never just fade.
- Things **answer** a touch with their own weight, in stages, and settle.
- Shapes chosen, not rolled: rock with faces and layers, plants in mixed heights and ages.
- Light and shade as two families of colour. Ours already are.

## What we do not take
The strokes, the cream paper, the ragged island, the muted colours, the fixed camera. Ours stays bright, solid and clear, seen from
every side, over a whole map, while a game runs in it.

## Where ours goes further
- **The game does it, not only a finger.** People wear paths into grass and snow; a stream waters the fields beside it; crops are
  sown, grow, ripen, and are cut row by row; building sites are cleared; the seasons change.
- It stays: a path walked often becomes a path.
- It holds on a map of 256 m, at 60 frames a second on Palash's laptop (`BUILD-PLAN.md`, the budget).

## How: one state of the ground
Each place on the land has a few numbers, kept in one map of the whole land and changed by rules, by people and by hand:

| | 0 | 1 | Who changes it |
|---|---|---|---|
| **height** | | metres | made with the map; dug, raised, a building's floor |
| **wet** | dry | under water | streams and ponds, spreading some metres; it dries |
| **snow** | none | a deep layer | winter; feet, wheels, a finger |
| **growth** | bare | full | near water faster; season; grazing, cutting, feet |
| **worn** | untouched | trodden earth | feet |
| **kind** | sand, soil, field | | made with the map; a farm field |

Everything on the ground is drawn from these numbers and nothing else: the soil's colour, how high grass stands, how thick snow lies,
which plants there are. So any new thing (rain, a flood, a fire) is a rule that changes numbers. `field/border.ts` and `field/land.ts`
have the first two already.

## Sand (made, first version, 2026-12-27)
One item, *Sandy ground* (general), says all of it in numbers: colour, how much its patches differ, wind streaks, dry crust, ripples, pebbles,
stones, grass, shells, how high its dunes are and how far apart (`field/sands.ts`). Its kinds are variants: *Dry sand*, *Dune sand*,
*Beach sand*. Dunes are the land's own height, so one climbs them: a long gentle side, a winding crest, a lee as steep as sand can lie.
A beach is a coast (`Coast`: where, how wide, how it falls, how deep) with that sand on it; the water runs up it and draws back.
Each is seen on its item page, a land of it alone, with its sliders.
Open: a frame time at the budget for a wide view of dunes; rounder, less violet stones.

## The state, the brush, the stream, wheat (made, first versions, 2026-12-27)
Try them: `ground/index.html` (live: the usual address with `?page=ground`). `field/state.ts` keeps strokes, and numbers for every quarter
of a metre. `field/stream.ts`: a line drawn is a stream: it digs its bed, never runs up, breaks at its stones, and what is sand turns green
along it. `field/crop.ts`: wheat is sown, comes up, gets ears, ripens; wind crosses it as pale fronts; it parts round whoever stands in it
(`Field.feet`); cut it is stubble. The *Farm field* of the game is to be drawn by it in part two, its growth the rules' own.
Open: a hitch of a quarter of a second when a stream is finished; feet of the people not joined yet; poppies and a field's grassy edge.

## Rock (made, first version, 2026-12-27)
The second reference: https://x.com/ineongo/status/2137183771724284228, a sea cliff out of an erosion simulation. *Rocky coast* is ours: a relief
worn by drops of water (`field/erosion.ts`, ported, MIT), and where it is steep blocks at three sizes, split along the same joints
(`field/cliffs.ts`, `field/block.ts`), loose stone in the gullies, turf on the ledges, dark wet rock at the waves. The painted part (layers,
flakes, cracks, turf) is `KIND.rock` in `looklab/style.ts`, and every lone stone has it too. Blocks are few shapes drawn many times: they cost next to nothing.
Open: trees and bushes on it; the same rock for hills inland, *Stone outcrop* and *Ore outcrop*; people walk round blocks, not through them.

## Water (made anew, 2026-12-27)
One sees through it. Whatever lies under water loses its colour by how much water is before it, red first (`labThrough` in `looklab/style.ts`,
in every dressed material): so sand, stones and people wading are each as deep as they are. The ground's state says how high the water
stands at each place (`GroundState.levels`). Light falls on the bottom in nets. The surface itself (`field/water.ts`, `stream.ts`) is a
see-through material of threepipe's (transmission: it is given the picture behind it): it bends that by its waves, has the sky in it where
one looks flat along it, glints, and foam at the shore, on breaking waves and about rocks. Its item, *Water*, has the two colours and how far
down one sees. The older scenes keep the painted water.

## It remembers (made, 2027-01-01)
Point 1 of [REFERENCES.md](REFERENCES.md). What people and carts do shows on the land; the rules are the item *Wearing rule*.

**How worn a place is** is the state's own *worn*, in the map every blade and every dot of the ground reads already. Four hands write it,
each in a layer of its own (`state.ts`), and one sees the most worn of them: what was painted; the lots, yards and squares; feet; the brushes that do as
feet do. So a lot can go and the path beside it stays, and wiping takes feet away but no road.
- `items/steps.ts`: each step that is really taken, by villagers, soldiers, riders, engines on wheels and deer, as the picture has them. Time that
  stands wears nothing; who is set down by hand did not walk there.
- `field/tread.ts`: a step takes a little from the grass: short and lying (under a third), thin, bare earth (from 160 of 255). Nobody there any more: it
  grows back. Only tiles of 8 m with something in them are looked at, one a frame.
- A home has trodden earth before its door and gate, at its bench and wood, about its beds; so have a well, a stall, a fire (`game.ts` `_trodden`): part of
  the rules of a plot, no feet needed.

**Prints and ruts** are finer than the state can hold (a quarter of a metre). `field/marks.ts`: a picture of 51 m about where one looks, 40 dots a metre, that
goes along with the view; each print is pressed into it, deep with a rim pushed up. The last 16,000 are kept as a list, so they are there
again when one comes back. The ground's material reads how deep, and lights it; grass lies down under a fresh one. **No print is a thing of its own: nothing more is drawn.**
Sand forgets in about a minute, grass in a quarter of one, mud when it has dried, snow when new snow falls.

**Rain** (the sandbox's Time, *Rain*): bare earth and sand turn dark, water stands in what is low and in ruts, prints are deep. Sun dries it in a minute or two,
a night hardly; snow that melts wets it too. It rains only if the player lets it: showers by themselves belong to *weather that arrives* (point 5).

**Near**, trodden earth is clods, grit and loose stones of two sizes, with their own light and shade, pale in the middle of a path and redder at its edge.
All of it is one piece of the ground's material (`MARKED` in `marks.ts`), put in by `grass.ts`.

**Kept**: how worn it is by feet, tile by tile (`keepTread`): 5.7 KB for a village after eleven minutes with 15 people, in a game of 202 KB. Prints are not kept. Brushes are strokes
like all others, but can be taken back without making the land anew.

Open: carts on roads do not exist yet, only engines of war have wheels; feet do not wear snow off roofs or steps; what one wears makes nobody quicker.

## In this order
| | What | Good when |
|---|---|---|
| 1 | **Sand**: patches of hue, wind streaks and ripples, a crust with cracks, pebbles and dry tufts gathered, a low bank where grass begins | beside the reference it has as much to look at, near and far |
| 2 | **The state of the ground**, and a hand that paints it: dig, wet, snow, sow, wear, take back | one brush for all of them, at full speed |
| 3 | **Stream**: a dug bed, water that runs in and flows, stones seen through it, foam where it meets them; its banks turn green in stages | drawn with a finger anywhere on the map |
| 4 | **Crops**: wheat with every ear, wind in waves, parted by people, sown to stubble | a whole field in sight at the budget |
| 5 | **Snow**: a thick layer with its broken edge, caps on roofs, walls and fences, tracks; it melts in stages | wiped off, it uncovers what is really there |
| 6 | **Rocks**: faces, layers, cracks, moss; dry, wet and under water | they replace *Stone outcrop* and *Boulder shape* |

Each is an item in the table, starts in scratch, and is looked at beside a still of the reference, near, from the game's camera, and moving.

This takes the place of "water comes later" in BUILD-PLAN.md for part two. Part one stays without water.
