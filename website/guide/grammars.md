---
prev:
    text: 'Sample Asset Catalog'
    link: './asset-catalog'

next:
    text: 'Materials Guide'
    link: './materials'

---

# Shape Grammars

A shape grammar is a thing written as rules. A rule takes a box and cuts it into smaller boxes with names; each name is
another rule, and a name without a rule is a piece. Change a number and the whole thing follows: a chair becomes a bench,
a temple gets more columns, a rocket more boosters.

See it work: [Shape Grammar](https://threepipe.org/examples/#shape-grammar/) builds a ruin, a cottage and a rocket step by
step. Click any piece there to see the rules it came from.

## The first five lines

A stool is a seat on legs. Say that:

```cga
Start --> Extrude(0.45) Split(Y) { ~1: Legs | 0.03: Seat }
Legs  --> Split(X) { 0.04: Row | ~1: NIL | 0.04: Row }
Row   --> Split(Z) { 0.04: Leg | ~1: NIL | 0.04: Leg }
```

- `Start` is where it starts: flat ground, as wide and deep as you ask for. `Extrude(0.45)` makes it a box 45 cm high.
- `Split(Y)` cuts the box from bottom to top. `0.03: Seat` is a part of 3 cm; `~1: Legs` gets the rest. Two parts with
  `~1` share the rest equally, `~2` gets twice as much as `~1`.
- `X` goes from side to side, `Z` from back to front.
- `NIL` is a gap.
- `Seat` and `Leg` have no rule, so each is a piece. There are five.

All sizes are metres.

## Several parts from one box

Not everything is a box cut up. The legs, the seat and the back of a chair are each put somewhere, and each needs the whole
plot to know where. Square brackets give a part the box and take it back, so the next one gets it too:

```cga
// @size 0.4 x 0.4
Start --> [ Size(scope.x, 0.42, scope.z) Legs ]
          [ Translate(0, 0.42, 0) Size(scope.x, 0.03, scope.z) Seat ]
          [ Translate(0, 0.45, 0) Size(scope.x, 0.4, 0.03) Back ]
Legs  --> Split(X) { 0.04: Row | ~1: NIL | 0.04: Row }
Row   --> Split(Z) { 0.04: Leg | ~1: NIL | 0.04: Leg }
```

- `Translate` moves the box (to the right, up, to the front), `Size` says how large it is.
- What happens in the brackets stays there. A group ends with what it makes: the name of a rule, or `I("…")`.
- `Center(X)` in a group puts the box in the middle of the one the group got.

## As many as fit

`Repeat` cuts a box into parts of about one size, as many as fit. This is a back with slats:

```cga
Start --> Extrude(0.4) Size(scope.x, scope.y, 0.03) Split(Y) { ~1: Slats | 0.07: Rail }
Slats --> Repeat(X, 0.08) { Cell }
Cell  --> Split(X) { ~1: NIL | 0.03: Slat | ~1: NIL }
```

Make the plot wider and there are more slats. `scope.x`, `scope.y` and `scope.z` are the sizes of the box a rule got.

## Numbers with sliders

An `attr` is a number one can change from outside. A `// @param` line gives it a range, and the app a slider:

```cga
// @size 0.4 x 0.4
// @param Seat 0.3..0.8 step 0.01 "Seat height"
attr Seat = 0.45

Start --> Extrude(Seat) Split(Y) { ~1: Legs | 0.03: SeatBoard }
Legs  --> Split(X) { 0.04: Row | ~1: NIL | 0.04: Row }
Row   --> Split(Z) { 0.04: Leg | ~1: NIL | 0.04: Leg }

style BarStool { Seat = 0.75 }
```

A `style` is a set of numbers with a name; it shows up as a preset. Other lines about the grammar itself: `// @label`,
`// @doc`, `// @tags`, `// @credit`, `// @seed` and `// @root` (the rule to start from, if it is not `Start`).

`@size` is what it starts from, its width and its depth. With a height too it starts from a box, which needs no `Extrude`:

```cga
// @size 4.4 x 1.8 x 1.4
Start --> Split(Y) { ~1: Body | ~1: Cabin }
```

In the grammars of buildings the first rule is often called `Lot`, and the size `@lot`. Both mean the same.

## Conditions and chance

A rule can have several variants. With conditions, the first one that is true is taken:

```cga
attr Back = 0.4

Start --> when(Back < 0.05): NIL
        | else: Extrude(Back) Posts
Posts --> Repeat(X, 0.1) { Post }
Post  --> 70% I("Straight") | 30% I("Curved")
```

With percentages, dice decide, anew for every box. The dice are not random from one time to the next: the same `seed`
always gives the same thing. `rand(0.2, 0.4)` is a number from the same dice.

A part knows its own place in its row: `split.i` counts from 0, and `split.n` is how many there are.

```cga
attr Decay = 0.5

Start  --> Extrude(3) Repeat(X, 1) { Column }
Column --> when(split.i < split.n * Decay): Split(Y) { 1: Stone | ~1: NIL }
         | else: Stone
```

## Round things

A rule may call itself, with a number that gets smaller. So one part is laid, the rest is turned a little, and the same
rule goes on. This is a ring of twelve stones:

```cga
Start    --> Translate(scope.x / 2, 0, scope.z / 2 - 2) Size(20, 0.5, 0.5) Ring(12)
Ring(k)  --> when(k < 0.5): NIL
           | else: Split(X) { 1.07: Stone | ~1: Turn(k - 1) }
Turn(k)  --> Rotate(1, 0, -0.268, 0) Ring(k)
```

`Rotate(w, x, y, z)` is a quaternion, and need not be of length one: `Rotate(1, 0, t, 0)` turns about the upright axis,
with `t` the tangent of half the angle.

## How the pieces look

The rules say where each piece is and how large. What a piece looks like is said beside them, in the **registry**, a JSON
object: materials for `Mat("…")`, and pieces by their names.

```json
{
    "materials": {
        "Wood": {"color": "#b98a58", "roughness": 0.6}
    },
    "pieces": {
        "Leg": {"gen": "bevel", "radius": 0.005},
        "Seat": {"gen": "bevel", "radius": 0.01, "segments": 3}
    }
}
```

Without an entry a piece is a plain box. The generators for pieces: `bevel` (a block with worn edges), `post` (round, with
or without flutes), `turned` (a jar, a bowl, a nozzle, a nose, a wheel), `hewn` (a stone cut by hand), `stones`, `planks`,
`tiles`, `thatch`, `frame` (posts, beams and braces), `logs` and `tuft`. A piece can also be a model: `{"url": "….glb"}`. A
material can come from the [asset catalog](./asset-catalog): `{"catalog": "poly-haven/rough_wood", "url": "….pmat"}`.

Each kind and size of piece is made once and drawn many times.

## Use it in an app

A grammar with its registry becomes a module, which loads like a model. `RuntimeGeneratorPlugin` builds it, and builds it
again when a number changes:

```typescript
import {IObject3D, RuntimeGeneratorPlugin, ThreeViewer} from 'threepipe'

const viewer = new ThreeViewer({canvas})
const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)

// the grammars of threepipe, built. A module is code: it runs only from a folder you trust
const GENERATORS = 'https://files.threepipe.org/a/13118468d08daa3a/'
generators.trustedUrls.push(GENERATORS)

const rocket = await viewer.load<IObject3D>(GENERATORS + 'model-grammar-rocket.js', {
    fileExtension: 'tpgen', seed: 2, params: {Boosters: 4, Height: 18},
})
await generators.regenerate(rocket, {params: {Boosters: 6}})
```

For a grammar of your own, use the module `model-grammar.js`: the text and the registry are its parameters.

```typescript
const stool = await viewer.load<IObject3D>(GENERATORS + 'model-grammar.js', {
    fileExtension: 'tpgen', params: {grammar: text, registry: JSON.stringify(registry), width: 0.4, depth: 0.4},
})
```

`GENERATORS` is the folder of one build and never changes, so what you make with it stays as it is. To host it yourself, take
`generators/dist/` after `npm run build:generators` in the threepipe repository. At first the plugin trusts only the address of
your own page.

## When it does not do what you mean

- **Between `{` and `}` only names can stand.** `Split(Y) { 1: Mat("Steel") I("Box") }` does not work: give those steps a
  rule of their own, and put its name there.
- **A rule's arguments are worked out before it gets its box.** In `Repeat(Y, 1) { Row(split.i) }` every row gets the number
  of the rule that repeats, not its own. Read `split.i` inside `Row`.
- **A rule ends with the step that makes boxes.** After `Split`, `Repeat`, `I("…")` or the name of a rule nothing can follow.
  For two parts from the same box, put each in square brackets: `[ Leg ] [ Seat ]`.
- **Parts that must fit have to fit.** Fixed sizes that add up to more than the box are an error; leave one part `~1`.
- An error names its line, or the rule and the size of the box it was given.

## For agents

Write the thing in words first: its parts, from the largest to the smallest, and which numbers someone would want to change.
Each part becomes a rule. Try the least and the most of every slider before you call it done: most mistakes only show there.
The grammars in
[`generators/grammars`](https://github.com/repalash/threepipe/tree/master/generators/grammars) are good to start from:
`chair` is the shortest, `rocket` shows things that go round an axis, `ruins` conditions and dice, `cottage` a whole house.

The language is the CGA dialect of [symbios-shape](https://github.com/TheJanusStream/symbios-shape) (MIT, TheJanusStream),
ported to TypeScript.
