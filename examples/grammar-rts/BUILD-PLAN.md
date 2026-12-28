# Gablecrown: the plan for the full game

**First the whole game, working, with the assets there are; then the assets, made anew one by one** (Palash, 2026-12-27).
What is decided, what has to be in place first, then the steps. Whoever builds it follows this file. The
look is in `LOOK.md`, the page's handles in `items/HOUSE-EDITOR.md`, the older game's design (its numbers, units, technologies)
in `DESIGN.md` from "The game in one paragraph" on. Where they differ: LOOK.md for the look, this file for all else.

## Where it stands (2026-12-27, version 0.3.29)
- **There:** the look; the item table (232 items); the item page with its handles; the field; the plot grammar; the town hall
  in full detail, with its building stages and its wear; villagers and a scout who walk, gather, deliver and are trained.
- **In the older game only** (`sim/`, tested): building, housing, farms, ore, four ages, 22 technologies, a market, walls,
  eight kinds of units, combat, a computer opponent, raiders, made maps, fog, saves, sound, menus, a tutorial.
- **There, but of the older quality:** sixteen buildings (`generators/grammars/rts-*`, each for three peoples and four ages), eight
  kinds of units, deer, ore, sounds, icons; and the sketch style, paper and ink (`generators/src/lib/grammar/sketch.ts`).
- **Nowhere yet:** those buildings in the new quality; a simpler far version of a building.

## Decided
1. The new game is built on the item table. The older one stays as it is.
2. A thing is an item, made of items; a kind of thing is a variant of a general one. Names say what a thing is.
3. Every item starts in scratch. "In the game" shows what is out of scratch. While the full game is built, the main session moves
   a new item to *not ready* once it has checked it; Palash sends back what he does not like. *Final* is set by Palash only.
4. A picture shows the item's own parts only. Every slider visibly does something, or is off and says why.
5. The look is LOOK.md: bright, painted daylight, the detail in the shapes. All of it our own work.
6. One fixed link; Palash refreshes it.
7. Water comes later: no rivers, fords or fish before he asks.
8. **Two kinds of game, chosen at the start:** battles against an opponent, or a peaceful town without one. The peaceful one is
   played first, before there are soldiers.
9. **Four ages of one old world:** timber and thatch; stone and tile; two storeys and glass; cut stone and towers. Room is left
   for later periods of history (the library's homes): the number of ages is data, nowhere a fixed four.
10. **Three peoples in the first full game:** of the lowland (timber frame, plaster, thatch), of the north (logs, rough stone,
    turf), of the south (stone, warm plaster, tile roofs). Each building has a look for each people in each age: twelve looks.
11. **The older assets come first.** All of them go into the table as items, *not ready*, and into the game. Nothing waits for a
    better model.
12. **What is not final is drawn as a sketch in the game,** paper and ink; what is final, as made. A toggle shows all as made.
    Playing it, Palash marks things final or says what to improve.

## Decided for the build (technical)
1. **One set of rules: the older simulation** (`sim/world.ts`). `play/match.ts` runs it for the new game: it hands in the table's
   numbers, the land, what stands on it and which rules are out of scratch (`Own`, `Life`), and gives the page a plain state to read.
   The older page keeps its own numbers: `defs.ts` stays the default, the table's are handed in.
2. **Buildings:** in part one the older `rts-*` grammars, one item each, their settings (people, age, level, wear) those of the
   grammar. In part two each is replaced, under the same item, by the new way: its house (*Timber building* with a plan,
   `items/hall.ts`'s carpenter) on its plot (`items/plot.ts`). The game asks an item for a model and never knows which it got.
3. **In part two every building has** four building stages, four conditions, its look for each people in each age, the player's colour, a far
   version, and what the rules ask: where the door is, where one works, what one walks round.
4. **The map** is made by the older generator (`sim/map.ts`: forests, stone, berries, fair starts), written into the new
   land's cells (both are 2 m), without its water.
5. **Plain names** for all: *Villager*, *Town centre*, *Cottage*, *Farm field*, *Watchtower*; not Folk, Hearthhall, Homestead.
6. **The cottage is a *Timber building***, rebuilt with the town hall's carpenter. The sixteen homes of the library stay in it.

7. **A people and an age are items** (kind *style*): walls, frame, roof cover, pitch, openings, ornament. A building is planned
   once and dressed by the two, so the twelve looks are made once for all buildings, not once for each.

# Part one: the whole game, with the assets there are

Nothing is modelled here. In this order; the builder agent makes them, the main session checks each.

| | What | Done when |
|---|---|---|
| 1 | **One set of rules**: `sim/world.ts` behind the item page, numbers from the table, stages switch rules; one walks through a gate into a yard | the older game's matches come out the same to the last unit; today's rule tests pass on it |
| 2 | **The older assets in the table**: every building, unit, animal, ore, sound, technology, age and people is an item with its settings, *not ready* | each has its page and picture; the table's tests pass |
| 3 | **Sketch or as made**: the toggle in the game; not final is paper and ink | one tap changes it, the picture stays smooth |
| 4 | **A made map**: forests, stone, ore, berries, deer, fair starts, on the new land; no water | three seeds look right and are fair |
| 5 | **Building**: choose, see where it fits, place, villagers raise it, repair it; housing makes room | a town is built from the first house on |
| 6 | **Work**: fields, drop-offs, ore, the market; all four stores in the interface; idle villagers | a town feeds itself for half an hour |
| 7 | **Growing up**: ages and technologies, with their panel; buildings change with the age | all four ages reached in play |
| 8 | **Fighting**: soldiers, walls drawn by hand, gate, towers, shelter, siege | the counters come out as in the older game's tests |
| 9 | **An opponent**: the computer player, fog, raiders, winning and losing; or peace, chosen at the start | a match from start to end, won and lost |
| 10 | **Around it**: start menu, saves here and on the server, sound, the guide, touch, settings | one starts, saves, loads and ends a game on a laptop and a phone |

Made so far: 1 (`play/match.ts` on `sim/world.ts`), 2 (`items/older.ts`; what is `older` is an asset to be made anew, what is `later` is in the rules but
not yet in the new game; a setting that `waits` says for what), 3 (`items/sketch.ts`: a sketch is made from the thing itself, piece by piece),
4 (`play/made.ts`: a land from a seed, item *Made map*; `items/woods.ts` draws what stands on it), 5 (`items/buildings.ts` draws what is built, `play/match.ts` has
`fit`, `build`, `help`), 6 (fields, stores, ore, deer, the market, idle villagers; `tests/unit/grammar-rts/town.test.ts` plays half an hour),
7 (ages and technologies, `research-panel`; the buildings change from the town hall outwards), 8 (`items/fight.ts` draws engines, arrows, stones and health,
`field/people.ts` the soldiers; walls drawn by hand, gate, watchtower, the horn, outlaws who raid),
9 (`items/sheets.ts`: a new game, how it went; up to three others of `sim/ai.ts` on one land, `items/fog.ts` the mist over what nobody has seen;
won and lost in `tests/unit/grammar-rts/war.test.ts`; how the new game's opponent plays differs from the older one's by `Own.tuning`, handed in by `play/match.ts`, its first wave set in the *Opponent rule*; the game's size stays that of the *Map shape*),
10 (`items/sounds.ts`, `items/keep.ts` games kept here and on the server, `items/guide.ts` the first steps, settings and the menu in `items/sheets.ts`;
the title stays until the land stands).

The interface and the controls are the older game's (`ui/hud.ts`, `ui/menus.ts`, `input.ts`), over the new game's state: `items/interface.ts` the bar, the map,
whom one has picked and the orders, `items/sheets.ts` the title, the menu and what they open, `items/hands.ts` mouse, keys and fingers (what a click means stays
`items/pick.ts`). Pictures and numbers first: names, prices and reasons are in the tooltip, no sentences stand over the land.

Each step is published when it works, at the one link. After step 10 Palash plays it and marks.

### The budget (at Palash's screen: 3840 × 1752, an M4 Pro)
60 frames a second with 60 buildings and 100 people in view, at a sharpness of 1.2 or more. Measured in turns with the live version.

Measured on 0.3.29, with copies of today's cottage plot:

| | A frame | Sharpness | Triangles | Draw calls |
|---|---|---|---|---|
| near, 30 cottage plots, 100 people | 16.7 ms | 1.22 | 6.6 M | 1059 |
| far, no cottage plots, 100 people | 16.7 ms | 1.42 | 5.6 M | 650 |
| far, 60 cottage plots, 100 people | 23.7 ms | 1.00 | 11.9 M | 2608 |

So near is fine and far is not: 42 a second at the lowest sharpness, with only one kind of building. In part two every new building brings a far
version for that; in part one the older game's shared drawing (`view/instances.ts`) does it.

# Part two: the assets, made anew

Only when the whole game works. What Palash marked first, then by how often one sees it. Each keeps its item, its size and its
door, so no rule changes.

1. **The cottage, as the model of every building**: piece by piece as the town hall; stages, conditions, far version, plot.
2. **Peoples and ages** as items that dress any building, shown on the cottage and the town hall: all twelve looks.
3. **The recipe**, written down from these two, with checks a script runs.
4. **The other buildings** by the recipe: houses and farms first, then work, arms, walls and towers, the spire.
5. **The people**: villagers, soldiers, riders, siege engines, animals. **Nature**: trees, ore. Then icons and sounds.

## When a thing is done
- It is in the table, with its parts, its settings and what one sees; the table's tests pass.
- Looked at on a real graphics card, near, far and from the game's camera. In part two: beside the town hall, where it must hold up,
  with its stages, conditions and ages, each. Every slider changes something one sees.
- The rule has a test. A whole match runs in the tests without an error.
- The budget holds.
- Lint, unit tests and the browser tests pass; published; all pages open live, the older game's too.

## Who builds it
One builder agent takes one step at a time, with this file, LOOK.md and, in part two, the recipe. After each step the main session looks at
everything itself, on the graphics card, before it is published. The builder never sets *final*, never submits to the store,
never merges, never touches the older game's rules for its own page. What it cannot do well it says.

## Asked and answered (Palash, 2026-12-27)
Battles or peace, chosen at the start · the four old-world ages now, history later · all three peoples · the main session moves
new items out of scratch after checking them.
Later the same day: first the full game with the older assets, in the table and shown as sketches with a toggle; then the assets.
