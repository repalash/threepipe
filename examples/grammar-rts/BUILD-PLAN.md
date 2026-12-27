# Gablecrown: the plan for the full game

What is decided, what has to be in place first, then the steps to the whole game. Whoever builds it follows this file. The
look is in `LOOK.md`, the page's handles in `items/HOUSE-EDITOR.md`, the older game's design (its numbers, units, technologies)
in `DESIGN.md` from "The game in one paragraph" on. Where they differ: LOOK.md for the look, this file for all else.

## Where it stands (2026-12-27, version 0.3.29)
- **There:** the look; the item table (232 items); the item page with its handles; the field; the plot grammar; the town hall
  in full detail, with its building stages and its wear; villagers and a scout who walk, gather, deliver and are trained.
- **In the older game only** (`sim/`, tested): building, housing, farms, ore, four ages, 22 technologies, a market, walls,
  eight kinds of units, combat, a computer opponent, raiders, made maps, fog, saves, sound, menus, a tutorial.
- **Nowhere yet:** the 15 other buildings in the new quality; a simpler far version of a building; ages in the new look.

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

## Decided for the build (technical)
1. **One set of rules: the older simulation** (`sim/world.ts`), not the small `play/play.ts`. It has everything and its tests.
   It gets its numbers from the table, and a rule in scratch does nothing, as now. `play/play.ts` goes when all it does
   (strolling, the scout's round, `why`: the step of the rule a person follows) is in there.
   The older page keeps its own numbers: `defs.ts` stays the default, the table's are handed in.
2. **One way to make a building:** its house (*Timber building* with a plan, `items/hall.ts`'s carpenter) on its plot (`items/plot.ts`).
   The older `rts-*` grammars are not used: another look. They are read for what belongs in each yard.
3. **Every building has** four building stages, four conditions, its look for each people in each age, the player's colour, a far
   version, and what the rules ask: where the door is, where one works, what one walks round.
4. **The map** is made by the older generator (`sim/map.ts`: forests, stone, berries, fair starts), written into the new
   land's cells (both are 2 m), without its water.
5. **Plain names** for all: *Villager*, *Town centre*, *Cottage*, *Farm field*, *Watchtower*; not Folk, Hearthhall, Homestead.
6. **The cottage is a *Timber building***, rebuilt with the town hall's carpenter. The sixteen homes of the library stay in it.

7. **A people and an age are items** (kind *style*): walls, frame, roof cover, pitch, openings, ornament. A building is planned
   once and dressed by the two, so the twelve looks are made once for all buildings, not once for each.

## First: what the rest stands on
Made and checked before the full game is handed over, in this order. Each is proved on what is already there.

| | What | Done when |
|---|---|---|
| F1 | **One set of rules**: `sim/world.ts` behind the item page, numbers from the table, stages switch rules | all of today's rule tests pass on it, the older game's tests too; the page plays as before |
| F2 | **The cottage, as the model of every building**: rebuilt piece by piece; stages, conditions, far version, plot. The lowland people, first age | it stands beside the town hall and is as good, near and far |
| F3 | **Far versions and shared drawing**: a building of few triangles from far, everything alike drawn together | the budget below holds with 60 different buildings |
| F4 | **Building it**: choose, see where it may go, place, villagers raise it stage by stage, it makes room for people | a cottage is built in the game from the first tap to the smoke |
| F5 | **A made map** on the new land, with forests that are drawn cheaply | three seeds look right and play fair |
| F6 | **Peoples and ages**: the three peoples and four ages as items, shown on the cottage and the town hall | all twelve looks of both hold up beside the approved scene; in the game a town changes age outwards from its centre |
| F7 | **The recipe**, written down from F2: how to make a building, a unit, a rule and a panel as items, with checks a script runs | a second building (the granary) made by the recipe alone needs no new system |

### The budget (at Palash's screen: 3840 × 1752, an M4 Pro)
60 frames a second with 60 buildings and 100 people in view, at a sharpness of 1.2 or more. Measured in turns with the live version.

Measured on 0.3.29, with copies of today's cottage plot:

| | A frame | Sharpness | Triangles | Draw calls |
|---|---|---|---|---|
| near, 30 cottage plots, 100 people | 16.7 ms | 1.22 | 6.6 M | 1059 |
| far, no cottage plots, 100 people | 16.7 ms | 1.42 | 5.6 M | 650 |
| far, 60 cottage plots, 100 people | 23.7 ms | 1.00 | 11.9 M | 2608 |

So near is fine and far is not: 42 a second at the lowest sharpness, with only one kind of building. That is what F3 is for.

## Then: the full game, step by step
Each step can be played by itself and is published before the next begins. Everything named is an item, or becomes one.

1. **Food and work.** *Farm field* (it grows, ripens, is cut), *Granary*, *Sawmill*, *Quarry*, *Ore outcrop*, deer. Rules: farming,
   the nearest drop-off, reseeding. Panels: all four stores, idle villagers.
2. **Growing up.** The four ages, *Market*, *Forge*, the technologies; the panel for them.
3. **Defence.** *Wall* (drawn by hand), *Gate*, *Watchtower*, *Training yard*; the first two soldiers. Rules: fighting, health, repair,
   shelter in the hall.
4. **An opponent.** The computer player, fog, winning and losing, raiders. A match from start to end.
5. **All arms.** *Archery range*, *Stable*, *Siege workshop* and their units; the counters balanced by the older game's match tests.
6. **The last age.** The *Lantern spire* and its victory.
7. **The whole around it.** Start menu, saves (here and on the server), sound, the guide, touch, settings, the choice of people and of battles or peace.

## When a thing is done
- It is in the table, with its parts, its settings and what one sees; the table's tests pass.
- Looked at on a real graphics card, near, far and from the game's camera, beside the town hall. It must hold up there.
- Its stages, conditions and ages are looked at, each. Every slider changes something one sees.
- The rule has a test. A whole match runs in the tests without an error.
- The budget holds.
- Lint, unit tests and the browser tests pass; published; all pages open live, the older game's too.

## Who builds it
One builder agent takes one step at a time, with this file, LOOK.md and the recipe. After each step the main session looks at
everything itself, on the graphics card, before it is published. The builder never sets *final*, never submits to the store,
never merges, never touches the older game's rules for its own page. What it cannot do well it says; it does not leave a
lesser version in its place.

## Asked and answered (Palash, 2026-12-27)
Battles or peace, chosen at the start · the four old-world ages now, history later · all three peoples · the main session moves
new items out of scratch after checking them.
