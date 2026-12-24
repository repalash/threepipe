// Writes ../fixtures/derive-cases.json: the grammars the golden `derive` mode runs. They are the grammars of
// symbios-shape's README, example, bench and text-based tests, of bevy_symbios_shape's three examples (read from a
// checkout, not a dependency), and hand-written ones for every op, all 15 roof types with their parameters, the
// occlusion tests, the limits and the errors. Each runs on its scopes and seeds.
// Usage: node make-derive-cases.mjs <bevy_symbios_shape checkout>
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {literalAt, literals} from './rust-literals.mjs'

const here = import.meta.dirname
const bevy = process.argv[2]
if (!bevy) throw new Error('usage: node make-derive-cases.mjs <bevy_symbios_shape checkout>')

const I = [0, 0, 0, 1]
const scope = (size, position = [0, 0, 0], rotation = I) => ({position, rotation, size})
const fp = (x, z) => scope([x, 0, z])
const ROT_Y30 = [0, Math.sin(Math.PI / 12), 0, Math.cos(Math.PI / 12)]
const ROT_ODD = [0.1825741858350554, 0.3651483716701107, 0.5477225575051661, 0.7302967433402214]
const cases = []
/** A case of `parse_rule` lines (upstream's `interp_from`) */
const rules = (name, lines, scopes, seeds = [0], extra = {}) => cases.push({name, setup: lines.map(l => ({rule: l})), root: extra.root ?? 'Lot', scopes, seeds, ...extra})
/** A case of `parse_statement` lines */
const stmts = (name, lines, scopes, seeds = [0], extra = {}) => cases.push({name, setup: lines.map(l => ({stmt: l})), root: extra.root ?? 'Lot', scopes, seeds, ...extra})

// ── README ───────────────────────────────────────────────────────────────────
stmts('readme intro', [
    'attr Floors = 4',
    'Lot    --> Extrude(Floors * 3.2) Split(Y) { 3: Ground | ~1: Body | 2: Roof }',
    'Body   --> Comp(Faces) { Side: Facade }',
    'Facade --> Split(X) { 1: Corner | { 0.6: Pier | ~1: Bay }* | 1: Corner }',
    'Bay    --> when(scope.x < 1.1): Wall | else: Pick("win") { 70% WinA | 30% WinB }',
    'Roof   --> Roof(Gable, height=2.5, ridge=X) { Slope: Tiles | GableEnd: Wall }',
], [fp(10, 10), fp(14, 8), fp(6, 12)], [0, 1, 42])
stmts('readme quick start', [
    'attr Floors = 3',
    'Lot    --> Extrude(Floors * 3.2) Split(Y) { 3: Ground | ~1: Floor | 2: Roof }',
    'Ground --> I("GroundFloor")', 'Floor  --> I("UpperFloor")', 'Roof   --> Taper(0.8) I("Roof")',
], [fp(10, 10)], [42], {attrs: [['Floors', 5]]})
stmts('readme lib example', [
    'Lot --> Extrude(12) Split(Y) { 3: Ground | ~1: Upper | 2: Roof }',
    'Ground --> I("GroundFloor")', 'Upper --> I("Floor")', 'Roof --> Taper(0.8) I("Roof")',
], [fp(10, 10)])
stmts('readme rules', [
    'Lot --> Extrude(10) Split(Y) { ~1: Floor | 2: Roof }',
    'Floor --> Split(X) { ~1: Facade | ~1: Bay | ~1: Spire(3) }',
    'Facade --> 70% BrickWall | else: GlassCurtain',
    'Bay --> when(scope.x < 1.2): Wall | when(split.i == 0): CornerBay | else: WindowBay',
    'Spire(n) --> when(n == 0): I("finial") | else: Extrude(scope.y * 0.7) Next(n)',
    'Next(n)  --> Spire(n - 1)',
], [fp(10, 10), fp(3, 3)], [0, 1, 2, 3])
stmts('readme statements', [
    'attr Floors = 4', 'const FloorH = 3.2', 'style Poor { Floors = 2 }', 'style Rich extends Poor { Floors = 6 }',
    'Lot --> Extrude(Floors * FloorH) I("Mass")',
], [fp(8, 8)], [0], {style: 'Rich'})
for (const r of [
    'Roof(Gable, 30) { Slope: Tiles | GableEnd: Bricks }', 'Roof(Hip, 30, 0.5) { Slope: Tiles }',
    'Roof(Gambrel, 45, 20) { LowerSlope: Shingles | UpperSlope: Tiles }', 'Roof(Gable, height=2.5) { Slope: Tiles | GableEnd: Wall }',
    'Roof(Gable, 35, ridge=Z) { Slope: Tiles | GableEnd: Wall }', 'Roof(Shed, 40) { Slope: Metal | Back: NorthLight }',
    'Roof(Mansard, 60, secondary=20, tier=0.4) { LowerSlope: P | UpperSlope: T }', 'Roof(Hip, 30, fascia=0.3) { Slope: Tiles | Fascia: Board }',
]) rules(`readme roof ${r}`, [`Lot --> Extrude(4) ${r}`], [fp(10, 6), fp(6, 10)])
for (const [i, ops] of [
    'Extrude(rand(8, 14)) I("M")', 'Extrude(3) Split(Y) { scope.y / 4: Base | ~1: Rest }', 'Extrude(3) Scale(scope.x * 0.05, 1, 1) I("M")',
    'Extrude(3) Split(X) { ~1: Bay(split.i) | ~1: Bay(split.i) }',
].entries()) rules(`readme expressions ${i}`, [`Lot --> ${ops}`, 'Bay(i) --> Extrude(i + 1) I("B")'], [fp(10, 10)], [0, 5])

// ── symbios-shape's example and bench ────────────────────────────────────────
rules('example simple_building', [
    'Lot --> Extrude(12) Split(Y) { 3: Ground | ~1: Floor | ~1: Floor | 2: Roof }',
    'Ground --> Split(X) { 1.5: Column | ~1: ShopFront | 1.5: Column }', 'Floor --> Repeat(X, 2.5) { Window }',
    'Roof --> Taper(0.75) I("RoofMesh")',
], [fp(15, 15)])
rules('bench tower', [
    'Lot --> Split(Y) { 3: Ground | ~1: Upper | 2: Roof }', 'Upper --> Repeat(Y, 3) { Floor }',
    'Floor --> Comp(Faces) { Side: Facade | Top: Slab }', 'Facade --> Repeat(X, 2) { Window }', 'Ground --> Comp(Faces) { Side: Shop }',
], [scope([20, 30, 15])])

// ── symbios-shape's text-based tests (tests/expr_grammar_tests.rs, rng_stream_tests.rs) ──
rules('expr rand extrude', ['Lot --> Extrude(rand(8, 14)) I("Mass")'], [fp(10, 10)], [7, 8])
rules('expr scope split', ['Lot --> Extrude(12) Body', 'Body --> Split(Y) { scope.y / 4: Base | ~1: Rest }'], [fp(10, 10)])
rules('expr host attrs', ['Lot --> Extrude(Floors * FloorH) I("Mass")'], [fp(8, 8)], [0], {attrs: [['Floors', 5], ['FloorH', 3.2]]})
rules('expr unknown identifier', ['Lot --> Extrude(MissingKnob) I("Mass")'], [fp(8, 8)])
rules('expr scale reads scope', ['Lot --> Extrude(4) Scale(0.5, 1, 1) Scale(scope.x / 10, 1, 1) I("Mass")'], [fp(10, 10)])
rules('expr division by zero', ['Lot --> Extrude(4 / (scope.y)) I("Mass")'], [fp(8, 8)])
cases.push({name: 'expr rule call args', setup: [{def: ['Box', ['h'], [[1, 'Extrude(h) I("Mass")']]]}, {ops: ['Lot', 'Box(scope.x / 2)']}], root: 'Lot', scopes: [fp(9, 5)], seeds: [0]})
cases.push({name: 'expr arity mismatch', setup: [{def: ['Box', ['h'], [[1, 'Extrude(h) I("Mass")']]]}, {ops: ['Lot', 'Box(1, 2)']}], root: 'Lot', scopes: [fp(9, 5)], seeds: [0]})
rules('expr split index', ['Lot --> Extrude(2) Row', 'Row --> Repeat(X, 5) { Bay }', 'Bay --> Scale(1, 1 + split.i, 1) I("Bay")'], [fp(10, 4)])
rules('expr spire', ['Lot --> Extrude(8) Spire(3)', 'Spire(n) --> when(n == 0): I("Finial") | else: Split(Y) { \'0.6: Body | ~1: Next(n) }',
    'Body --> I("Tier")', 'Next(n) --> Spire(n - 1)'], [fp(6, 6)])
rules('expr guards scope', ['Lot --> Extrude(3) Face', 'Face --> when(scope.x < 4): I("Wall") | else: I("Window")'], [fp(3, 3), fp(9, 3)])
rules('expr nil slot', ['Lot --> Extrude(2) Split(X) { ~1: Solid | ~1: NIL | ~1: Solid }', 'Solid --> I("Wall")'], [fp(9, 3)])
rules('expr nil variant', ['Lot --> Extrude(2) Maybe', 'Maybe --> 50% I("Thing") | 50% NIL'], [fp(4, 4)], Array.from({length: 40}, (_, i) => i))
rules('expr rhythm bookends', ['Lot --> Extrude(3) Face', 'Face --> Split(X) { 1.2: Corner | { 0.5: Pier | 1.5: Win }* | 1.2: Corner }'], [fp(12, 3), fp(5, 3), fp(2.4, 3)])
rules('expr rhythm floats', ['Lot --> Extrude(3) Face', 'Face --> Split(X) { { 3: Bay }* | ~1: End }'], [fp(10, 3)])
rules('expr fit', ['Lot --> Extrude(3) Face', 'Face --> Fit(X) { 5: Wide | 2: Medium | 0: Narrow }'], [fp(6, 3), fp(3, 3), fp(1, 3)])
rules('expr split area', ['Lot --> SplitArea(X) { 20: Parcel | ~1: Rest }'], [fp(12, 5)])
rules('expr shape l', ['Lot --> ShapeL(4, 3) { Shape: Wing | Remainder: Court }', 'Wing --> Extrude(6) I("Wing")', 'Court --> I("Court")'], [fp(10, 12)])
rules('expr shape u', ['Lot --> ShapeU(3, 2, 2) { Shape: Range | Remainder: Court }'], [fp(10, 9)])
rules('expr size center', ['Lot --> Size(2, 1, 2) Center(XZ) Extrude(1) I("Pad")'], [fp(10, 6)])
rules('expr mirror polygon', ['Lot --> Extrude(4) Polygon((0, 0), (1, 0), (1, 0.25)) Mirror(X) I("Ramp")'], [fp(8, 8)])
rules('expr comp edges', ['Lot --> Extrude(6) Frame', 'Frame --> Comp(Edges) { Vertical: Post | Top: Coping }',
    'Post --> Size(scope.x, 0.3, 0.3) I("Post")', 'Coping --> Size(scope.x, 0.2, 0.2) I("Coping")'], [fp(8, 5)])
rules('expr ridge auto', ['Lot --> Extrude(3) Cap', 'Cap --> Roof(Gable, 35) { Slope: S | GableEnd: G }'], [fp(10, 4)])
rules('expr ridge z', ['Lot --> Extrude(3) Cap', 'Cap --> Roof(Gable, 35, ridge=Z) { Slope: S | GableEnd: G }'], [fp(10, 4)])
rules('expr shed northlight', ['Lot --> Extrude(4) Saw', 'Saw --> Repeat(X, 3) { Tooth }', 'Tooth --> Roof(Shed, 40) { Slope: Metal | Back: NorthLight }'], [fp(9, 6)])
rules('expr roof by height', ['Lot --> Split(X) { 8: WideWing | 4: NarrowWing }',
    'WideWing --> Extrude(3) Roof(Gable, height=2.5) { Slope: S | GableEnd: G }',
    'NarrowWing --> Extrude(3) Roof(Gable, height=2.5) { Slope: S | GableEnd: G }'], [fp(12, 6)])
rules('expr labelled occlusion', ['Lot --> Extrude(4) Split(X) { 4: BlockerZone | 4: FreeZone }', 'BlockerZone --> Blocker',
    'Blocker --> Label("chimneys") I("Chimney")', 'FreeZone --> Split(Y) { 2: Filler | ~1: Probe }', 'Filler --> I("Filler")',
    'Probe --> Size(2, 1, 2) Center(XZ) Probe2', 'Probe2 --> IfClear("chimneys") { Win }', 'Win --> I("Win")'], [fp(8, 4)])
rules('expr inside touches', ['Lot --> Split(X) { 6: MassZone | 2: SideProbe }', 'MassZone --> Extrude(6) Mass',
    'Mass --> Label("mass") Split(Y) { ~1: MassBody | 2: InnerProbe }', 'MassBody --> I("Mass")',
    'InnerProbe --> Size(2, 1, 2) Translate(1, -3, 1) Inner', 'Inner --> IfInside("mass") { Core }', 'Core --> I("Core")',
    'SideProbe --> Extrude(6) Side', 'Side --> SideWait', 'SideWait --> SideWait2', 'SideWait2 --> IfTouches("mass") { Skin }',
    'Skin --> I("Skin")'], [fp(8, 4)])
rules('expr scatter', ['Lot --> Scatter(Top, 8) { Bush }', 'Bush --> Size(0.4, 0.6, 0.4) I("Bush")'], [fp(10, 10)], [5, 6])
rules('expr pick', ['Lot --> Extrude(3) Row', 'Row --> Repeat(X, 2) { Bay }', 'Bay --> Pick("win") { 50% WinA | 50% WinB }',
    'WinA --> I("A")', 'WinB --> I("B")'], [fp(20, 3)], Array.from({length: 12}, (_, i) => i))
stmts('expr statements', ['const FloorH = 3.2', 'attr Floors = 4', 'style Poor { Floors = 2 }', 'style Rich extends Poor { Floors = 6 }',
    'Lot --> Extrude(Floors * FloorH) I("Mass")'], [fp(8, 8)])
stmts('expr statements poor', ['const FloorH = 3.2', 'attr Floors = 4', 'style Poor { Floors = 2 }', 'Lot --> Extrude(Floors * FloorH) I("Mass")'], [fp(8, 8)], [0], {style: 'Poor'})
stmts('expr statements host beats style', ['const FloorH = 3.2', 'attr Floors = 4', 'style Poor { Floors = 2 }', 'style Rich extends Poor { Floors = 6 }',
    'Lot --> Extrude(Floors * FloorH) I("Mass")'], [fp(8, 8)], [0], {style: 'Rich', attrs: [['Floors', 1]]})
stmts('expr unknown style', ['Lot --> I("M")'], [fp(8, 8)], [0], {style: 'NoSuch'})
rules('expr feature soup', [
    'Lot --> ShapeL(4, 3) { Shape: Wing | Remainder: Court }', 'Wing --> Extrude(rand(6, 9)) Body', 'Court --> Scatter(Top, 5) { Bush }',
    'Bush --> Size(0.5, 0.8, 0.5) I("Bush")', 'Body --> Split(Y) { 3: Ground | { 2.8: Floor }* | ~1: Attic }',
    'Ground --> Comp(Faces) { Side: Facade | Top: NIL }', 'Floor --> Comp(Faces) { Side: Facade }',
    'Facade --> when(scope.x < 4.5): Pier | else: FacadeR', 'FacadeR --> Split(X) { 0.8: Pier | { 0.5: Pier | ~1: Bay }* | 0.8: Pier }',
    'Pier --> Extrude(0.3) I("Pier")', 'Bay --> when(scope.x < 0.9): Pier | else: Pick("win") { 60% WinA | 40% WinB }',
    'WinA --> Extrude(0.1) I("WinA")', 'WinB --> Extrude(0.1) I("WinB")',
    'Attic --> Roof(Gable, height=2, ridge=X) { Slope: Tile | GableEnd: Pier | _: NIL }', 'Tile --> Label("roof") I("Tile")',
], [fp(12, 10)], [0, 1, 2, 99])
rules('expr label serde', ['Lot --> Extrude(2) Label("cls") I("M")'], [fp(4, 4)])
for (const [name, lines, x, z, seeds] of [
    ['rng sibling base', ['Lot --> Split(X) { ~1: AWing | ~1: BWing }', 'AWing --> Extrude(rand(5, 9)) I("A")', 'BWing --> Extrude(rand(20, 30)) I("B")'], 10, 6, [42]],
    ['rng sibling edited', ['Lot --> Split(X) { ~1: AWing | ~1: BWing }', 'AWing --> Extrude(rand(5, 9)) I("A")', 'BWing --> 50% Extrude(1) I("B") | 50% Extrude(2) I("B")'], 10, 6, [42]],
    ['rng repeat tiles', ['Lot --> Extrude(2) Row', 'Row --> Repeat(X, 2) { Bay }', 'Bay --> Scale(1, rand(1, 3), 1) I("Bay")'], 10, 4, [7, 8]],
    ['rng chain', ['Lot --> Split(X) { ~1: C | ~1: D }', 'C --> Chain1', 'Chain1 --> Chain2', 'Chain2 --> 50% Extrude(3) I("C") | 50% Extrude(7) I("C")',
        'D --> 50% Extrude(11) I("D") | 50% Extrude(19) I("D")'], 8, 8, [1, 2, 3, 4, 5, 6, 7, 8]],
    ['rng flat', ['Lot --> Split(X) { ~1: C | ~1: D }', 'C --> 50% Extrude(3) I("C") | 50% Extrude(7) I("C")', 'D --> 50% Extrude(11) I("D") | 50% Extrude(19) I("D")'], 8, 8, [1, 2, 3, 4, 5, 6, 7, 8]],
]) rules(name, lines, [fp(x, z)], seeds)

// ── bevy_symbios_shape's examples ────────────────────────────────────────────
{
    const villa = readFileSync(join(bevy, 'examples/detailed_villa.rs'), 'utf8')
    const block = villa.slice(villa.indexOf('let rules = ['), villa.indexOf('for (name, ops_str) in rules'))
    const setup = []
    for (const m of block.matchAll(/\(\s*"(\w+)",\s*/g)) setup.push({ops: [m[1], literalAt(block, m.index + m[0].length).value]})
    cases.push({name: 'bevy detailed_villa', setup, root: 'Lot', scopes: [fp(20, 16)], seeds: [99, 0, 1]})

    const castle = readFileSync(join(bevy, 'examples/medieval_castle.rs'), 'utf8')
    const body = castle.slice(castle.indexOf('fn build_interpreter'))
    const steps = []
    for (const m of body.matchAll(/add_(rule|weighted_rules)\(\s*"(\w+)",/g)) {
        if (m[1] === 'rule') {
            const at = body.indexOf('parse_ops(', m.index)
            steps.push({at: m.index, step: {ops: [m[2], literalAt(body, at).value]}})
        } else {
            const end = body.indexOf('],', m.index)
            const variants = []
            for (const v of body.slice(m.index, end).matchAll(/\(\s*([\d.]+),\s*parse_ops\(/g)) {
                variants.push([Number(v[1]), literalAt(body, m.index + v.index + v[0].length).value])
            }
            steps.push({at: m.index, step: {weighted: [m[2], variants]}})
        }
    }
    cases.push({name: 'bevy medieval_castle', setup: steps.map(s => s.step), root: 'Lot', scopes: [fp(75, 75)], seeds: [42, 7]})

    const hall = readFileSync(join(bevy, 'examples/parametric_hall.rs'), 'utf8')
    const grammar = literals(hall.slice(hall.indexOf('const GRAMMAR'), hall.indexOf('];', hall.indexOf('const GRAMMAR'))))
    for (const style of [null, 'Modest', 'Grand']) {
        stmts(`bevy parametric_hall ${style ?? 'default'}`, grammar, [fp(18, 16)], [0, 1, 2], {style})
    }
}

// ── Hand-written: every roof type and its parameters ─────────────────────────
const ALL_FACES = '{ Slope: S | GableEnd: G | LowerSlope: L | UpperSlope: U | HipEnd: H | ValleySlope: V | OuterSlope: O | InnerSlope: N | Back: B | Fascia: F }'
const ROOF_TYPES = ['Pyramid', 'Shed', 'Gable', 'Hip', 'Flat', 'OpenGable', 'BoxGable', 'PyramidHip', 'Butterfly', 'MShaped', 'Gambrel', 'Mansard', 'Saltbox', 'Jerkinhead', 'DutchGable']
const roofScopes = [scope([10, 3, 6]), scope([6, 3, 10]), scope([8, 3, 8]), scope([7, 2, 4], [1, 2, 3], ROT_ODD), scope([12, 0, 5], [0, 0, 0], ROT_Y30)]
for (const t of ROOF_TYPES) {
    for (const args of ['30', '45, 0.5', '30, fascia=0.3', '35, ridge=X', '35, ridge=Z, overhang=0.4', 'height=2.5', '40, tier=0.3',
        '50, 15, tier=0.6', '40, offset=0.3, fascia=0.2', '60, secondary=20, overhang=0.3, fascia=0.25', '20, 1.5, tier=0.95', '85, tier=0.01']) {
        rules(`roof ${t}(${args})`, [`Lot --> Roof(${t}, ${args}) ${ALL_FACES}`], roofScopes)
    }
}
rules('roof cases with args and all', ['Lot --> Roof(Hip, 30) { Slope: P(split.i + 1) | _: Q(2) }', 'P(n) --> Extrude(n) I("P")', 'Q(n) --> I("Q")'], [scope([10, 3, 6])])
rules('roof on a split row', ['Lot --> Extrude(3) Split(X) { ~1: A | ~1: B | ~1: C }', 'A --> Roof(Gable, 30, ridge=Z) { Slope: S | GableEnd: G }',
    'B --> Roof(Saltbox, 35, offset=0.7) { Slope: S | GableEnd: G }', 'C --> Mat("Tile", 1200) Roof(Mansard, 70, 25) { All: T }'], [fp(18, 6)])
for (const bad of ['Roof(Gable, scope.x * 10) { Slope: S }', 'Roof(Hip, 30, overhang=-1 + 0) { Slope: S }', 'Roof(Gambrel, 30, 95) { Slope: S }',
    'Roof(Saltbox, 30, offset=1) { Slope: S }', 'Roof(Saltbox, 30, offset=0) { Slope: S }', 'Roof(Gable, height=0 - 1) { Slope: S }',
    'Roof(Shed, height=3) { Slope: S | Back: B }', 'Roof(Gambrel, 30, tier=0.5) { All: S }']) {
    rules(`roof edge ${bad}`, [`Lot --> ${bad}`], [scope([10, 3, 6]), scope([0.001, 3, 0.001]), scope([10, 3, 0.0015])])
}

// ── Hand-written: every other op ─────────────────────────────────────────────
const box = [scope([10, 4, 6]), scope([5, 3, 8], [2, 1, -3], ROT_ODD)]
const opCases = {
    'extrude footprint and face': ['Lot --> Extrude(3) Comp(Faces) { Side: W | Top: T }', 'W --> Extrude(0.5) I("W")', 'T --> Extrude(1) I("T")'],
    'extrude errors': ['Lot --> Extrude(scope.y - 100) I("M")'],
    'taper clamp': ['Lot --> Extrude(3) Split(X) { ~1: A | ~1: B | ~1: C }', 'A --> Taper(0.5) I("A")', 'B --> Taper(scope.x * 5) I("B")', 'C --> Taper(1) I("C")'],
    'taper then branch resets': ['Lot --> Taper(0.4) Split(Y) { ~1: A | ~1: B }', 'A --> I("A")', 'B --> Taper(0.2) Inner', 'Inner --> I("B")'],
    'rotate translate scale': ['Lot --> Rotate(0.9238795, 0, 0.3826834, 0) Translate(1, 2, 3) Scale(2, 0.5, 1.5) Rotate(1, 1, 0, 0) I("M")'],
    'rotate degenerate': ['Lot --> Rotate(scope.x * 0, 0, 0, 0) I("M")'],
    'translate overflow': ['Lot --> Translate(1e308, 0, 0) Translate(1e308, 0, 0) I("M")'],
    'scale overflow': ['Lot --> Scale(1e200, 1, 1) Scale(1e200, 1, 1) I("M")'],
    'scale errors': ['Lot --> Scale(scope.x - 100, 1, 1) I("M")'],
    'size center': ['Lot --> Size(2, 1, 3) Center(X) I("A")'],
    'size center all': ['Lot --> Translate(1, 1, 1) Size(2, 1, 3) Center(XYZ) Rotate(0.7071068, 0, 0.7071068, 0) I("A")'],
    'size errors': ['Lot --> Size(1, scope.y - 100, 1) I("M")'],
    'mat density mass': ['Lot --> Split(X) { ~1: A | ~1: B | ~1: C | ~1: D }', 'A --> Mat("Brick", 1800) I("A")', 'B --> Mat("Glass") I("B")',
        'C --> Mat("Stone", 2500) Taper(0.5) I("C")', 'D --> Mat("Wood", 600) Polygon((0,0), (1,0), (1,1), (0, 0.5)) I("D")'],
    'mat on roof panels': ['Lot --> Mat("Tile", 1500) Roof(Gable, 30) { Slope: S | GableEnd: G }'],
    'label propagates': ['Lot --> Label("a") Split(X) { ~1: A | ~1: B }', 'A --> I("A")', 'B --> Label("b") I("B")'],
    'mirror profiles': ['Lot --> Roof(Saltbox, 40, offset=0.3) { Slope: S | GableEnd: G }', 'G --> Mirror(X) I("G")', 'S --> Mirror(X) I("S")'],
    'mirror without profile': ['Lot --> Mirror(X) I("M")'],
    'polygon then rule': ['Lot --> Polygon((0,0), (2,0), (1,3)) Mirror(X) Next', 'Next --> I("P")'],
    'regsnap and snap split': ['Lot --> Split(Y) { 1.5: Ground | 1.5: Upper }', 'Ground --> Split(X) { 2.2: A | ~1: B | 3.1: A }', 'A --> RegSnap("bays") I("A")',
        'B --> I("B")', 'Upper --> W1', 'W1 --> W2', 'W2 --> Split(X, snap="bays", tol=0.5) { 2: U | ~1: U | 3: U }'],
    'snap default tolerance': ['Lot --> Split(Y) { 1.5: Ground | 1.5: Upper }', 'Ground --> Split(X) { 2.2: A | ~1: B }', 'A --> RegSnap(bays) I("A")',
        'B --> I("B")', 'Upper --> W1', 'W1 --> W2', 'W2 --> Split(X, snap="bays") { 2: U | ~1: U }'],
    'regsnap continues': ['Lot --> RegSnap("x") Extrude(2) RegSnap("y") I("M")'],
    'split modes': ['Lot --> Split(X) { 1: A | \'0.25: B | ~2: C | ~1: D(split.i, split.n) }', 'D(i, n) --> Extrude(i + n) I("D")'],
    'split errors overflow': ['Lot --> Split(X) { 6: A | 6: B }'],
    'split errors no floats': ['Lot --> Split(X) { 3: A | ~0: B }'],
    'split errors negative': ['Lot --> Split(X) { 3: A | scope.x - 100: B }'],
    'split relative zero': ['Lot --> Split(X) { \'0: A | ~1: B }'],
    'split exact fit': ['Lot --> Split(X) { 5: A | 5: B }'],
    'split under fill': ['Lot --> Split(X) { 3: A | 3: B }'],
    'rhythm group float inside': ['Lot --> Split(X) { 1: E | { 0.6: P | ~1: W }* | 1: E }'],
    'rhythm group relative': ['Lot --> Split(X) { { \'0.1: P | 1: W }* }'],
    'rhythm group too small': ['Lot --> Split(X) { 4: E | { 3: P }* | 4: E }'],
    'rhythm group exact': ['Lot --> Split(X) { { 2.5: P }* }'],
    'rhythm too many children': ['Lot --> Split(X) { { 0.001: P }* }'],
    'split area z and errors': ['Lot --> Split(X) { ~1: A | ~1: B }', 'A --> SplitArea(Z) { 10: P | \'0.3: Q | ~1: R }', 'B --> SplitArea(X) { 1000: P }'],
    'split area zero cross': ['Lot --> Size(4, 1, 0) SplitArea(X) { 1: P | ~1: Q }'],
    'fit none and profile': ['Lot --> Split(X) { ~1: A | ~1: B }', 'A --> Fit(Z) { 100: Big }', 'B --> Taper(0.3) Fit(Y) { scope.y + 1: Big | 0: Small }'],
    'repeat single list and args': ['Lot --> Split(Z) { ~1: A | ~1: B | ~1: C }', 'A --> Repeat(X, 3) { T(rand(0, 3)) }', 'B --> Repeat(X, [2, 1.5, 3]) { T(split.i) }',
        'C --> Repeat(Y, 10) { T(1) }', 'T(n) --> Extrude(n + 0.5) I("T")'],
    'repeat errors': ['Lot --> Repeat(X, scope.x - 100) { T }'],
    'repeat zero total': ['Lot --> Repeat(Y, 1) { T }'],
    'repeat capacity': ['Lot --> Repeat(X, 0.00001) { T }'],
    'comp faces all selectors': ['Lot --> Comp(Faces) { Top: T | Bottom: Bo | Front: F | Back: Ba | Left: L | Right: R }'],
    'comp faces side and all': ['Lot --> Comp(Faces) { Side: S | All: A }'],
    'comp faces nested': ['Lot --> Comp(Faces) { Side: Wall }', 'Wall --> Split(X) { ~1: Win | 1: Pier }', 'Win --> Comp(Faces) { All: X }'],
    'comp edges volume': ['Lot --> Comp(Edges) { Vertical: V | Top: T | Bottom: B }'],
    'comp edges horizontal all': ['Lot --> Comp(Edges) { Horizontal: H | All: A }'],
    'comp edges face': ['Lot --> Comp(Faces) { Front: F }', 'F --> Comp(Edges) { Vertical: V | Top: T | _: X }'],
    'comp edges footprint': ['Lot --> Size(4, 0, 3) Comp(Edges) { All: E }'],
    'offset inset': ['Lot --> Comp(Faces) { Front: F }', 'F --> Offset(-0.5) { Inside: In | Border: Bo }'],
    'offset outset': ['Lot --> Comp(Faces) { Front: F }', 'F --> Offset(0.3) { Inside: In }'],
    'offset outset border': ['Lot --> Comp(Faces) { Front: F }', 'F --> Offset(0.3) { Inside: In | Border: Bo }'],
    'offset all and too large': ['Lot --> Comp(Faces) { Front: F | Back: G }', 'F --> Offset(-0.2) { All: A }', 'G --> Offset(-100) { Inside: A }'],
    'offset zero': ['Lot --> Offset(scope.x * 0) { Inside: A }'],
    'shape l': ['Lot --> ShapeL(2, 3) { Shape: S(split.i) | Remainder: R }', 'S(i) --> Extrude(i + 1) I("S")'],
    'shape u all': ['Lot --> ShapeU(2, 2, 3) { All: A }'],
    'shape errors': ['Lot --> ShapeL(scope.z, 1) { Shape: S }'],
    'shape u errors': ['Lot --> ShapeU(1, 5, 5) { Shape: S }'],
    'attach axes': ['Lot --> Split(X) { ~1: A | ~1: B | ~1: C | ~1: D }', 'A --> Attach(Up) { Surface: S }', 'B --> Attach(Down) { Surface: S }',
        'C --> Attach(Left) { All: S }', 'D --> Attach(Forward) { Surface: S }'],
    'attach none': ['Lot --> Attach(Back) { All: NIL }'],
    'scatter top volume': ['Lot --> Split(X) { ~1: A | ~1: B }', 'A --> Scatter(Top, 5) { P(split.i) }', 'B --> Scatter(Volume, scope.x * 0.6 + 0.5) { Q }',
        'P(i) --> Size(0.1, i * 0.1 + 0.1, 0.1) I("P")'],
    'scatter capped': ['Lot --> Scatter(Volume, 5000) { P }'],
    'scatter errors': ['Lot --> Scatter(Top, scope.x - 100) { P }'],
    'pick shared key': ['Lot --> Split(X) { ~1: A | ~1: B | ~1: C }', 'A --> Pick("k") { 30% X | 30% Y | 40% Z }', 'B --> Pick("k") { 30% X | 30% Y | 40% Z }',
        'C --> Pick("other") { 0% X | 100% Y(2) }', 'Y(n) --> Extrude(n) I("Y")'],
    'pick zero weights': ['Lot --> Pick("k") { 0% X | 0% Y }'],
    'pick keeps profile': ['Lot --> Polygon((0,0),(1,0),(0,1)) Pick("k") { 50% X | 50% Y }'],
    'if clear occluded': ['Lot --> Extrude(4) Split(X) { 4: Block | 4: Free }', 'Block --> I("Block")', 'Free --> W1', 'W1 --> W2',
        'W2 --> Split(X) { ~1: P1 | ~1: P2 }', 'P1 --> IfOccluded { Hit }', 'P2 --> Translate(10, 0, 0) IfClear { Miss }'],
    'if labels': ['Lot --> Extrude(4) Split(X) { 4: Block | 4: Free }', 'Block --> Label("x") I("Block")', 'Free --> W1', 'W1 --> W2',
        'W2 --> Translate(-1, 0, 0) Split(Y) { ~1: P1 | ~1: P2 | ~1: P3 }', 'P1 --> IfOccluded("x") { Hit }', 'P2 --> IfOccluded("y") { Hit }',
        'P3 --> IfClear("y") { Hit2(1) }'],
    'if inside touches': ['Lot --> Extrude(6) Split(X) { 4: Mass | 4: Probe }', 'Mass --> I("Mass")', 'Probe --> W1', 'W1 --> W2',
        'W2 --> Split(Z) { ~1: T1 | ~1: T2 | ~1: T3 }', 'T1 --> IfTouches { Touch }', 'T2 --> Translate(-2, 1, 0) Size(1, 1, 1) IfInside { In }',
        'T3 --> Translate(-0.5, 0, 0) IfTouches { Touch2 }'],
    'nil everywhere': ['Lot --> Split(X) { ~1: NIL | ~1: A }', 'A --> Comp(Faces) { Top: NIL | All: B }', 'B --> 50% NIL | 50% I("B")'],
    'guards no match': ['Lot --> when(scope.x > 100): A'],
    'guards else and split vars': ['Lot --> Split(X) { ~1: B | ~1: B | ~1: B }', 'B --> when(split.i == 0): F | when(split.i == split.n - 1): L | else: M'],
    'stochastic three': ['Lot --> Repeat(X, 1) { B }', 'B --> 20% X | 30% Y | 50% Z'],
    'unknown rule terminal with taper': ['Lot --> Taper(0.6) Leaf'],
    'empty body vanishes': ['Lot --> Extrude(2) Empty', 'Empty --> Taper(0.1)'],
    'depth limit': ['Lot --> Lot'],
    'deep recursion params': ['Lot --> Down(30)', 'Down(n) --> when(n > 0): Split(Y) { ~1: Down(n - 1) | ~1: S } | else: I("End")'],
    'arity': ['Lot --> Box(1)', 'Box --> I("B")'],
    'eval error in args': ['Lot --> Split(X) { ~1: A(1 / 0) }'],
    'rand in args per child': ['Lot --> Comp(Faces) { All: F(rand()) }', 'F(r) --> Extrude(r + 0.1) I("F")'],
    'align targets': ['Lot --> Split(X) { ~1: A | ~1: B | ~1: C | ~1: D | ~1: E | ~1: F }', 'A --> Align(Y, Up) I("A")', 'B --> Align(Y, Down) I("B")',
        'C --> Align(Z, World.Back) I("C")', 'D --> Align(X, Left) I("D")', 'E --> Rotate(0.7071068, 0.7071068, 0, 0) Align(Z, Forward) I("E")',
        'F --> Rotate(0, 1, 0, 0) Align(Y, Up) I("F")'],
}
for (const [name, lines] of Object.entries(opCases)) rules(`op ${name}`, lines, box, [0, 3])
// ── Hand-written: more branches (snap planes, separating axes, narrow roofs, split errors) ──
for (const [i, [split, tol]] of [
    ['{ 2: U | ~1: U | 2.5: U }', ', tol=0.5'], ['{ 2: U | ~1: U }', ''], ['{ 1: U | 1: U | ~1: U }', ', tol=3'],
    ['{ ~1: U | ~1: U | ~1: U | ~1: U }', ', tol=1.2'], ['{ 4.9: U | ~1: U }', ', tol=0.2'], ['{ 2.2: U | ~1: U }', ', tol=0'],
].entries()) {
    rules(`snap ${i}`, ['Lot --> Split(Y) { 1.5: Ground | 1.5: Upper }', 'Ground --> Split(X) { 2.2: A | ~1: B | 3.1: A }', 'A --> RegSnap("bays") I("A")',
        'B --> RegSnap("other") I("B")', 'Upper --> W1', 'W1 --> W2', `W2 --> Split(X, snap="bays"${tol}) ${split}`], [scope([10, 3, 6]), scope([10, 3, 6], [1, 0, 2], ROT_Y30)])
    rules(`snap z ${i}`, ['Lot --> Split(Y) { 1.5: Ground | 1.5: Upper }', 'Ground --> Split(Z) { 2.2: A | ~1: B }', 'A --> RegSnap("bays") I("A")',
        'B --> I("B")', 'Upper --> W1', 'W1 --> W2', `W2 --> Split(Z, snap="bays"${tol}) ${split}`, 'U --> Rotate(0.9238795, 0, 0, 0.3826834) RegSnap("bays") I("U")'], [scope([4, 3, 8])])
}
rules('snap y and perpendicular planes', ['Lot --> Split(X) { 3: A | ~1: B }', 'A --> Split(Y) { 1.2: S | ~1: S }', 'S --> RegSnap("y") I("S")',
    'B --> W1', 'W1 --> W2', 'W2 --> Split(Y, snap="y", tol=0.5) { 1: U | ~1: U }'], [scope([8, 3, 4])])
rules('snap only perpendicular planes', ['Lot --> Split(X) { 3: A | ~1: B }', 'A --> Rotate(0.7071068, 0, 0.7071068, 0) RegSnap("p") I("A")', 'B --> W1', 'W1 --> W2',
    'W2 --> Split(Z, snap="p", tol=10) { 1: U | ~1: U }'], [scope([8, 3, 4])])
rules('snap zero total', ['Lot --> RegSnap("b") Split(Y, snap="b") { ~1: A | ~1: B }'], [fp(4, 4)])
rules('snap no planes of the label', ['Lot --> RegSnap("b") Split(X, snap="c") { ~1: A | ~1: B }'], [fp(4, 4)])
const QS = ['1, 0, 0, 0', '0.9238795, 0, 0.3826834, 0', '0.9238795, 0.3826834, 0, 0', '0.8535534, 0.3535534, 0.3535534, 0.1464466', '0.7071068, 0, 0, 0.7071068']
for (const [qi, q] of QS.entries()) {
    for (const [di, d] of ['0, 0, 0', '-0.6, 0, 0', '-0.3, 0.5, 2.5', '-1.2, 1.8, 0.2', '0.4, -0.5, 4.2', '-0.05, 2.1, 1'].entries()) {
        rules(`sat q${qi} d${di}`, ['Lot --> Extrude(2) Split(X) { 3: Block | ~1: Probe }', `Block --> Rotate(${QS[(qi + 2) % QS.length]}) I("B")`,
            'Probe --> W1', 'W1 --> W2', `W2 --> Split(Y) { ~1: P1 | ~1: P2 | ~1: P3 }`,
            `P1 --> Translate(${d}) Rotate(${q}) Size(1, 0.8, 1.2) IfOccluded { Hit }`,
            `P2 --> Translate(${d}) Rotate(${q}) Size(0.5, 0.5, 0.5) IfInside { In }`,
            `P3 --> Translate(${d}) Rotate(${q}) Size(1, 1, 1) IfTouches { Touch }`], [fp(6, 4)])
    }
}
const narrow = [scope([1.2, 2, 9]), scope([9, 2, 1.2]), scope([3, 2, 3]), scope([0.5, 2, 0.5])]
for (const t of ROOF_TYPES) {
    for (const args of ['30, overhang=2', '45, overhang=0.2, fascia=0.5', '70, tier=0.99, overhang=1', '15, 80, tier=0.02']) {
        rules(`roof narrow ${t}(${args})`, [`Lot --> Roof(${t}, ${args}) ${ALL_FACES}`], narrow)
    }
}
for (const [name, lines, scopes] of [
    ['carve without remainder case', ['Lot --> ShapeL(2, 3) { Shape: S }'], [fp(8, 8)]],
    ['repeat zero total', ['Lot --> Repeat(Y, 1) { T }'], [fp(4, 4)]],
    ['split non-finite sum', ['Lot --> Split(X) { 1e308: A | 1e308: B }'], [fp(4, 4)]],
    ['split empty', ['Lot --> Size(0, 1, 1) Split(X) { { 3: P }* }'], [fp(4, 4)]],
    ['split area zero float', ['Lot --> SplitArea(X) { ~0: A }'], [fp(4, 4)]],
    ['split area huge', ['Lot --> SplitArea(X) { 1e308: A | 1e308: B }'], [fp(4, 4)]],
    ['split area huge weights', ['Lot --> SplitArea(X) { ~1e308: A | ~1e308: B }'], [fp(4, 4)]],
    ['split area relative', ['Lot --> SplitArea(Z) { \'0.25: A | \'0.75: B }'], [fp(4, 4)]],
    ['split huge weights', ['Lot --> Split(X) { ~1e308: A | ~1e308: B }'], [fp(4, 4)]],
    ['edges on footprint and zero length', ['Lot --> Comp(Edges) { All: E }'], [fp(4, 4), scope([4, 3, 0]), scope([0, 3, 0])]],
    ['offset on volume', ['Lot --> Offset(-0.5) { Inside: I1 | Border: B1 }'], [scope([4, 3, 2])]],
    ['align after rotate', ['Lot --> Rotate(0.5, 0.5, 0.5, 0.5) Align(Y, Up) Align(X, Right) Align(Z, Back) I("A")'], [fp(4, 4)]],
    ['attach after rotate', ['Lot --> Rotate(0.9238795, 0.3826834, 0, 0) Attach(Up) { Surface: S }'], [scope([4, 3, 2])]],
    ['scatter zero', ['Lot --> Scatter(Top, 0.9) { P }'], [fp(4, 4)]],
    ['center keeps others', ['Lot --> Translate(1, 2, 3) Size(1, 1, 1) Center(Y) Center(z) I("A")'], [scope([4, 3, 2], [5, 5, 5], ROT_ODD)]],
    ['fit with profile on roof', ['Lot --> Roof(Hip, 30) { Slope: F }', 'F --> Fit(X) { 6: Wide | 0: Narrow }', 'Wide --> I("W")', 'Narrow --> Mirror(X) I("N")'], [scope([10, 3, 6])]],
    ['pick in roof panels', ['Lot --> Roof(Mansard, 60, 25) { All: P }', 'P --> Pick("panel") { 50% A | 50% B }'], [scope([10, 3, 6])]],
    ['if conditions keep roof profiles', ['Lot --> Roof(Gable, 30) { Slope: S | GableEnd: G }', 'S --> IfClear { T }', 'G --> IfOccluded { T }', 'T --> I("T")'], [scope([10, 3, 6])]],
]) rules(`more ${name}`, lines, scopes, [0, 1])

// ── Hand-written: the limits, exactly (from the mutation pass, mutate.mjs): each input sits on a threshold of the
// engine, or just past it, so moving the threshold or flipping < and <= changes the result ──
const E = (name, lines, scopes, seeds = [0], extra = {}) => rules(`edge ${name}`, lines, scopes, seeds, extra)
const F = [scope([10, 2, 6])]
// Rule registration: 16 parameters pass, 17 and duplicates fail; zero and tiny weights
const P16 = Array.from({length: 16}, (_, i) => `p${i}`)
cases.push({name: 'edge 16 params', setup: [{def: ['P', P16, [[1, 'Extrude(p15 + 1) I("P")']]]}, {ops: ['Lot', `P(${P16.map((_, i) => i).join(', ')})`]}], root: 'Lot', scopes: F, seeds: [0]})
cases.push({name: 'edge duplicate params', setup: [{def: ['P', ['a', 'a'], [[1, 'I("P")']]]}], root: 'Lot', scopes: F, seeds: [0]})
cases.push({name: 'edge duplicate params later', setup: [{def: ['P', ['a', 'b', 'a'], [[1, 'I("P")']]]}], root: 'Lot', scopes: F, seeds: [0]})
cases.push({name: 'edge def weights', setup: [{def: ['Lot', [], [[0, 'I("A")'], [0.0000001, 'I("B")'], [1, 'I("C")']]]}], root: 'Lot', scopes: F, seeds: [0, 1, 2, 3]})
cases.push({name: 'edge weighted empty', setup: [{weighted: ['Lot', []]}], root: 'Lot', scopes: F, seeds: [0]})
cases.push({name: 'edge default seed', setup: [{rule: 'Lot --> 50% Extrude(rand(1, 2)) I("A") | 50% I("B")'}], root: 'Lot', scopes: F, seeds: [null]})
E('zero weight variant', ['Lot --> 0% I("A") | 100% I("B")'], F, [0, 1])
E('tiny weight variant', ['Lot --> 0.00001% I("A") | 99.99999% I("B")'], F, [0, 1])
E('all zero weights', ['Lot --> 0% I("A") | 0% I("B")'], F, [0, 1])
E('tiny weights', ['Lot --> 0.0001% I("A") | 0.0001% I("B") | 0.00005% I("C")'], F, Array.from({length: 24}, (_, i) => i))
// The terminal cap: one past it
E('max terminals implicit', ['Lot --> Repeat(X, 1) { Leaf }'], [scope([4, 1, 1])], [0], {max_terminals: 3})
E('max terminals at cap', ['Lot --> Repeat(X, 1) { Leaf }'], [scope([3, 1, 1])], [0], {max_terminals: 3})
E('max terminals I', ['Lot --> Repeat(X, 1) { T }', 'T --> I("T")'], [scope([4, 1, 1])], [0], {max_terminals: 3})
E('max terminals roof', ['Lot --> Roof(Gable, 30) { All: NIL }'], F, [0], {max_terminals: 3})
// The queue cap: L NIL items wait behind the op, so the op's own children fill the queue to exactly 100 000 (or one past)
const queued = (name, L, op) => E(`queue ${name}`, [`Lot --> Split(X) { ${L}: Fill | ~1: Op }`, 'Fill --> Repeat(X, 1) { NIL }', `Op --> ${op}`], [scope([L + 10, 2, 2])])
queued('ShapeL', 99997, 'ShapeL(1, 1) { All: NIL }')
queued('ShapeL one past', 99998, 'ShapeL(1, 1) { All: NIL }')
queued('ShapeU', 99996, 'ShapeU(1, 1, 1) { All: NIL }')
queued('Scatter', 99995, 'Scatter(Top, 5) { NIL }')
queued('Offset border', 99996, 'Offset(-0.1) { Border: NIL }')
queued('SplitArea', 99998, 'SplitArea(X) { ~1: NIL | ~1: NIL }')
queued('Repeat', 99990, 'Repeat(X, 1) { NIL }')
// Repeat's 1e-12 slack packs one tile more than its check counts (3 tiles in 3 − 1e-13): the queue reaches 100 001,
// and the next pop's check (more than MAX_QUEUE) is what decides
queued('Repeat slack', 99998, 'Size(3 - 0.0000000000001, 1, 1) Repeat(X, 1) { Leaf }')
queued('Comp edges', 99988, 'Comp(Edges) { All: NIL }')
queued('Comp faces', 99994, 'Comp(Faces) { All: NIL }')
queued('Split', 99998, 'Split(X) { ~1: NIL | ~1: NIL }')
queued('Roof', 99996, 'Roof(Gable, 30) { All: NIL }')
E('queue roof with terminal', ['Lot --> Split(X) { 1: T | 99996: Fill | ~1: Op }', 'T --> I("T")', 'Fill --> Repeat(X, 1) { NIL }',
    'Op --> Roof(Gable, 30) { All: NIL }'], [scope([100007, 2, 2])])
// Transform limits
for (const op of ['Extrude(scope.x - scope.x)', 'Extrude(0.0000005)', 'Taper(0)', 'Taper(scope.x - 100)', 'Rotate(0.000001, 0, 0, 0)',
    'Rotate(0.000002, 0, 0, 0)', 'Scale(scope.x - scope.x, 1, 1)', 'Scale(1, scope.x - scope.x, 1)', 'Scale(1, 1, scope.x - scope.x)',
    'Scale(0.0000005, 1, 1)', 'Scale(1, 0.0000005, 1)', 'Scale(1, 1, 0.0000005)', 'Size(0, 1, 1)', 'Size(1, 0, 1)', 'Size(1, 1, 0)',
    'Size(0.0000005, 1, 1)', 'Size(1, 0.0000005, 1)', 'Size(1, 1, 0.0000005)']) E(`op ${op}`, [`Lot --> ${op} I("M")`], F)
E('extrude face detection', ['Lot --> Extrude(1) I("E")'], [scope([2, 2, 1e-9]), scope([2, 2, 5e-9]), scope([2, 1e-9, 0]), scope([2, 5e-9, 0])])
E('root rotation normalized', ['Lot --> I("M")'], [scope([1, 1, 1], [0, 0, 0], [0, 0, 0, Math.sqrt(1.00021)]), scope([1, 1, 1], [0, 0, 0], [0, 0, 0, Math.sqrt(0.99979)])])
// ShapeL / ShapeU bounds
for (const args of ['0, 1', '0.0000005, 1', 'scope.z - 0.000000001, 1', 'scope.z - 0.000000005, 1', '1, 0', '1, 0.0000005',
    '1, scope.x - 0.000000001', '1, scope.x - 0.000000005']) E(`ShapeL(${args})`, [`Lot --> ShapeL(${args}) { All: S }`], F)
for (const args of ['0, 1, 1', '0.0000005, 1, 1', '1, 0, 1', '1, 0.0000005, 1', '1, 1, 0', '1, 1, 0.0000005', 'scope.z - 0.000000001, 1, 1',
    'scope.z - 0.000000005, 1, 1', '1, scope.x / 2 - 0.0000000005, scope.x / 2 - 0.0000000005', '1, scope.x - 1.000000001, 1',
    '1, scope.x - 1.000000005, 1']) E(`ShapeU(${args})`, [`Lot --> ShapeU(${args}) { All: S }`], F)
// Scatter, Align, Offset, Fit, Repeat, Comp(Edges)
E('scatter zero count', ['Lot --> Scatter(Top, scope.x - scope.x) { P }'], F)
E('scatter tiny count', ['Lot --> Scatter(Top, 0.0000005) { P }'], F)
E('scatter split index', ['Lot --> Scatter(Top, 3) { Q }', 'Q --> Extrude(split.i + 1) I("Q")'], F)
const nearFlip = (Math.PI - 1e-4) / 2
E('align near antiparallel', [`Lot --> Rotate(${Math.cos(nearFlip)}, 0, 0, ${Math.sin(nearFlip)}) Align(Y, Up) I("A")`], F)
E('align z to forward', ['Lot --> Align(Z, Forward) I("A")'], F)
for (const [name, sc, d] of [['offset inside width 0', [4, 5, 0], '-2'], ['offset inside height 0', [5, 4, 0], '-2'],
    ['offset inside width tiny', [4, 5, 0], '-(scope.x - 0.0000005) / 2'], ['offset inside height tiny', [5, 4, 0], '-(scope.y - 0.0000005) / 2']]) {
    E(name, [`Lot --> Offset(${d}) { Inside: In | Border: Bo }`], [scope(sc)])
}
E('fit at the slack', ['Lot --> Fit(X) { scope.x + 0.000000001: A | 0: B }'], F)
E('fit past the slack', ['Lot --> Fit(X) { scope.x + 0.000000005: A | 0: B }'], F)
E('repeat zero tile', ['Lot --> Repeat(X, scope.x - scope.x) { T }'], F)
E('repeat tiny tile', ['Lot --> Repeat(X, 0.0000005) { T }'], F)
E('repeat tiny scope', ['Lot --> Repeat(X, 0.0000001) { T }'], [scope([5e-7, 1, 1])])
E('repeat tiny tiles', ['Lot --> Repeat(X, 0.0000005) { T }'], [scope([5e-6, 1, 1])])
E('repeat at the slack', ['Lot --> Repeat(X, (scope.x + 0.000000000001) / 2) { T }'], [scope([2, 1, 1])])
E('repeat past the slack', ['Lot --> Repeat(X, (scope.x + 0.000000000005) / 2) { T }'], [scope([2, 1, 1])])
E('comp edges tiny length', ['Lot --> Comp(Edges) { All: E }'], [scope([1e-9, 2, 2]), scope([5e-9, 2, 2]), scope([2, 2, 1e-9]), scope([2, 2, 5e-9]),
    scope([2, 1e-9, 0]), scope([2, 5e-9, 0])])
// Split limits
for (const [name, line, sc] of [
    ['split at the slack', 'Lot --> Split(X) { scope.x + 0.000000001: A }', [10, 1, 1]],
    ['split past the slack', 'Lot --> Split(X) { scope.x + 0.000000005: A }', [10, 1, 1]],
    ['split area at the slack', 'Lot --> SplitArea(X) { (scope.x + 0.000000001) * scope.z: A }', [4, 0, 1]],
    ['split area past the slack', 'Lot --> SplitArea(X) { (scope.x + 0.000000005) * scope.z: A }', [4, 0, 1]],
    ['split area exact fill', 'Lot --> SplitArea(X) { scope.x * scope.z: A | ~1: B }', [4, 0, 3]],
    ['split area tiny float', 'Lot --> SplitArea(X) { ~0.0000005: A }', [4, 0, 1]],
    ['split area tiny cross', 'Lot --> SplitArea(X) { 1: A | ~1: B }', [4, 0, 1e-12]],
    ['split area small cross', 'Lot --> SplitArea(X) { 1: A | ~1: B }', [4, 0, 5e-12]],
    ['group nominal 1e-12', 'Lot --> Split(X) { { 0.000000000001: P }* }', [10, 1, 1]],
    ['group nominal 5e-12', 'Lot --> Split(X) { { 0.000000000005: P }* }', [10, 1, 1]],
    ['group remaining slack', 'Lot --> Split(X) { { 1: P }* }', [2.999999995, 1, 1]],
    ['group in zero width', 'Lot --> Size(0, 1, 1) Split(X) { { 0.000000000001: P }* }', [10, 1, 1]],
    ['group children at cap', 'Lot --> Split(X) { { 0.001: NIL }* }', [4.096, 1, 1]],
    ['group children past cap', 'Lot --> Split(X) { { 0.001: NIL }* }', [4.097, 1, 1]],
    ['group with tiny float', 'Lot --> Split(X) { { 3: B }* | ~0.0000005: E }', [10, 1, 1]],
    ['group remainder 1e-9', 'Lot --> Split(X) { { 1: P }* }', [1e-9, 1, 1]],
    ['group remainder 5e-9', 'Lot --> Split(X) { { 1: P }* }', [5e-9, 1, 1]],
    ['tiny float slot', 'Lot --> Split(X) { 1: A | ~0.0000005: B }', [10, 1, 1]],
]) E(name, [line], [scope(sc)])
cases.push({name: 'edge split 4097 slots', setup: [{ast: ['Lot', [{Split: {axis: 'X', snap: null,
    entries: Array.from({length: 4097}, () => ({Slot: {size: {Absolute: {Lit: 0.001}}, rule: {name: 'NIL'}}}))}}]]}], root: 'Lot', scopes: [scope([4.097, 1, 1])], seeds: [0]})
// Hand-built ASTs the text grammar cannot write
for (const [name, ops] of [
    ['pick no choices', [{Pick: {key: 'k', choices: []}}]],
    ['repeat no tiles', [{Repeat: {axis: 'X', tile_sizes: [], rule: {name: 'T'}}}]],
    ['align tiny target', [{Align: {local_axis: 'Y', target: [0.000001, 0, 0]}}, {I: 'A'}]],
    ['align small target', [{Align: {local_axis: 'Y', target: [0.000002, 0, 0]}}, {I: 'A'}]],
    ['attach tiny axis', [{Attach: {world_axis: [0.000001, 0, 0], cases: [{selector: 'Surface', rule: {name: 'S'}}]}}]],
    ['attach small axis', [{Attach: {world_axis: [0.000002, 0, 0], cases: [{selector: 'Surface', rule: {name: 'S'}}]}}]],
    // 2^-25: the axis normalizes to y = 1 − 2ε and −(1 − 2ε), the from_rotation_arc thresholds
    ['attach at 1 - 2 eps', [{Attach: {world_axis: [2 ** -25, 1, 0], cases: [{selector: 'Surface', rule: {name: 'S'}}]}}]],
    ['attach at -(1 - 2 eps)', [{Attach: {world_axis: [2 ** -25, -1, 0], cases: [{selector: 'Surface', rule: {name: 'S'}}]}}]],
]) cases.push({name: `edge ast ${name}`, setup: [{ast: ['Lot', ops]}], root: 'Lot', scopes: F, seeds: [0]})
// Snap: the default tolerance, a zero and a tiny tolerance with sums that do not round-trip, planes at the tolerance's
// edge, a boundary moved past its neighbour, the last boundary
const snapCase = (name, ground, upper, sc = [10, 3, 6]) => E(`snap ${name}`, ['Lot --> Split(Y) { 1.5: Ground | 1.5: Upper }', `Ground --> ${ground}`,
    'A --> RegSnap("b") I("A")', 'B --> I("B")', 'Upper --> W1', 'W1 --> W2', `W2 --> ${upper}`], [scope(sc)])
snapCase('default tolerance edge', 'Split(X) { 5: A | ~1: B }', 'Split(X, snap="b") { 4.48: U | ~1: U }')
snapCase('zero tolerance', 'Split(X) { 0.3: A | ~1: B }', 'Split(X, snap="b", tol=0) { 0.1: U | 0.2: U | ~1: U }')
snapCase('tiny tolerance', 'Split(X) { 0.3: A | ~1: B }', 'Split(X, snap="b", tol=0.0000005) { 0.1: U | 0.2: U | ~1: U }')
snapCase('no plane in range', 'Split(X) { 9.9: A | ~1: B }', 'Split(X, snap="b", tol=0.01) { 0.1: U | 0.2: U | ~1: U }')
snapCase('plane at the tolerance', 'Split(X) { 2.5: A | ~1: B }', 'Split(X, snap="b", tol=0.5) { 2: U | ~1: U }')
snapCase('planes either side', 'Split(X) { 1.5: A | 1: B | ~1: A }', 'Split(X, snap="b", tol=0.5) { 2: U | ~1: U }')
snapCase('plane below the first', 'Split(X) { 0.2: B | ~1: A }', 'Translate(0.4, 0, 0) Size(9, 1.5, 6) Split(X, snap="b", tol=0.6) { 0.2: U | ~1: U }')
snapCase('plane near zero', 'Split(X) { 0.0000005: A | ~1: B }', 'Split(X, snap="b", tol=0.1) { 0.05: U | ~1: U }')
snapCase('plane before the previous boundary', 'Split(X) { 1: A | ~1: B }', 'Split(X, snap="b", tol=1.5) { 2: U | 0.3: U | ~1: U }')
snapCase('plane past the next boundary', 'Split(X) { 3: A | ~1: B }', 'Split(X, snap="b", tol=1.5) { 2: U | 0.3: U | ~1: U }')
snapCase('plane near the last boundary', 'Split(X) { 9.9: A | ~1: B }', 'Split(X, snap="b", tol=0.5) { 5: U | ~1: U }')
snapCase('plane 5e-9 past the lower', 'Split(X) { 2.000000005: A | ~1: B }', 'Split(X, snap="b", tol=0.5) { 2: U | 0.3: U | ~1: U }')
snapCase('plane 5e-9 before the upper', 'Split(X) { 2.299999995: A | ~1: B }', 'Split(X, snap="b", tol=0.5) { 2: U | 0.3: U | ~1: U }')
snapCase('tilted planes', 'Split(X) { 3: Tilt | ~1: B }', 'Split(X, snap="b", tol=0.5) { 3.2: U | ~1: U }')
E('snap tilted planes rule', ['Lot --> Split(Y) { 1.5: Ground | 1.5: Upper }', 'Ground --> Split(X) { 3: T | ~1: B }',
    `T --> Rotate(${Math.cos(Math.acos(0.95) / 2)}, 0, ${Math.sin(Math.acos(0.95) / 2)}, 0) RegSnap("b") I("A")`, 'B --> I("B")',
    'Upper --> W1', 'W1 --> W2', 'W2 --> Split(X, snap="b", tol=1) { 2.6: U | ~1: U }'], [scope([10, 3, 6])])
E('snap tiny total', ['Lot --> Split(X) { 1: A | ~1: B }', 'A --> Split(Y) { 0.0000001: R | ~1: Q }', 'R --> RegSnap("y") I("R")',
    'B --> W1', 'W1 --> W2', 'W2 --> Split(Y, snap="y", tol=0.0000002) { 0.0000002: U | ~1: U }'], [scope([4, 5e-7, 2])])
E('snap zero total', ['Lot --> Split(X) { 1: A | ~1: B }', 'A --> RegSnap("y") I("R")', 'B --> W1', 'W1 --> W2',
    'W2 --> Split(Y, snap="y", tol=1) { 0.0000000005: U | ~1: U }'], [fp(4, 2)])
// Occlusion: a probe flush with the mass, near a wall, 5e-9 past it, and gaps around the hair of IfTouches
const probe = (name, ops) => E(`probe ${name}`, ['Lot --> Extrude(2) Split(X) { 2: M | 2: P }', 'M --> I("M")', 'P --> W1', 'W1 --> W2',
    `W2 --> ${ops}`], [fp(4, 2)])
probe('flush inside', 'Translate(-2, 0, 0) IfInside { In }')
probe('near the wall inside', 'Translate(-1.1, 0.9, 0.9) Size(1, 1, 1) IfInside { In }')
probe('5e-9 past the wall', 'Translate(-1, 0.5, 0.5) Size(1.000000005, 0.5, 0.5) IfInside { In }')
probe('just past the epsilon x', 'Translate(-1, 0.5, 0.5) Size(1.000000001, 0.5, 0.5) IfInside { In }')
probe('just past the epsilon y', 'Translate(-1.5, 1, 0.5) Size(0.5, 1.000000001, 0.5) IfInside { In }')
probe('just past the epsilon z', 'Translate(-1.5, 0.5, 1) Size(0.5, 0.5, 1.000000001) IfInside { In }')
for (const [g, axis] of [[5e-6, 'x'], [1.05e-6, 'x'], [0.95e-6, 'x'], [5e-6, 'y'], [1.05e-6, 'y'], [0.95e-6, 'y'], [5e-6, 'z'], [1.05e-6, 'z'], [0.95e-6, 'z']]) {
    // the probe's low side faces the mass at a gap g
    // the mass is x, y, z in [0, 2]; the probe starts at 2 + g on one axis
    const t = axis === 'x' ? `${g}, 0.5, 0.5` : axis === 'y' ? `-1.5, ${2 + g}, 0.5` : `-1.5, 0.5, ${2 + g}`
    const lines = ['Lot --> Extrude(2) Split(X) { 2: M | 2: P }', 'M --> I("M")', 'P --> W1', 'W1 --> W2',
        `W2 --> Translate(${t}) Size(0.5, 0.5, 0.5) IfTouches { Touch }`]
    E(`touch gap ${g} ${axis}`, lines, [fp(4, 2)])
}
// Roof limits
for (const [name, op, sc] of [
    ['pitch 0', 'Roof(Gable, scope.x - scope.x) { All: S }', [10, 2, 6]],
    ['pitch tiny', 'Roof(Gable, 0.0000005) { All: S }', [10, 2, 6]],
    ['pitch 90', 'Roof(Gable, 45 * 2) { All: S }', [10, 2, 6]],
    ['pitch 95', 'Roof(Gable, 95 * 1) { All: S }', [10, 2, 6]],
    ['huge span', 'Roof(Gable, 70) { All: S }', [1.3e308, 1, 1]],
    ['height 0', 'Roof(Gable, height=scope.x - scope.x) { All: S }', [10, 2, 6]],
    ['height tiny', 'Roof(Gable, height=0.0000005) { All: S }', [10, 2, 6]],
    ['shed height on no depth', 'Roof(Shed, height=0.000000000001) { All: S }', [10, 3, 0]],
    ['gable height on no width', 'Roof(Gable, height=0.000000000001) { All: S }', [0, 3, 10]],
    ['hip at the square slack x', 'Roof(Hip, 30) { All: S }', [6 + 1e-5, 2, 6]],
    ['hip at the square slack z', 'Roof(Hip, 30) { All: S }', [6, 2, 6 + 1e-5]],
    ['hip past the square slack x', 'Roof(Hip, 30) { All: S }', [6 + 5e-5, 2, 6]],
    ['hip past the square slack z', 'Roof(Hip, 30) { All: S }', [6, 2, 6 + 5e-5]],
    ['flat tiny width', 'Roof(Flat, 10) { All: S }', [1e-9, 1, 2]], ['flat small width', 'Roof(Flat, 10) { All: S }', [5e-9, 1, 2]],
    ['flat tiny depth', 'Roof(Flat, 10) { All: S }', [2, 1, 1e-9]], ['flat small depth', 'Roof(Flat, 10) { All: S }', [2, 1, 5e-9]],
    ['saltbox tiny ridge', 'Roof(Saltbox, 30, offset=0.0000001) { All: S }', [10, 1, 6]],
    ['saltbox steep back', 'Roof(Saltbox, 45, offset=0.999999995) { All: S }', [10, 1, 6]],
    ['jerkinhead span slack', 'Roof(Jerkinhead, 30, ridge=X, overhang=0.01, tier=0.24999999875) { All: S }', [1, 1, 4]],
    ['jerkinhead flat pitch', 'Roof(Jerkinhead, 0.00001) { All: S }', [10, 1, 6]],
    ['jerkinhead tiny clip', 'Roof(Jerkinhead, 30) { All: S }', [10, 1, 0.00200001]],
    ['jerkinhead clip at the bound', 'Roof(Jerkinhead, 30, tier=0.99) { All: S }', [1, 1, 0.15]],
    ['jerkinhead no depth', 'Roof(Jerkinhead, 30) { All: S }', [1, 1, 0.0001]],
    ['jerkinhead forced ridge', 'Roof(Jerkinhead, 30, ridge=X, tier=0.99) { All: S }', [1, 1, 4]],
    ['gambrel bounds equal', 'Roof(Gambrel, 30) { All: S }', [1, 1, 0.002]],
    ['gable tiny fascia', 'Roof(Gable, 30, fascia=0.0000005) { All: S }', [10, 1, 6]],
    ['dutch gable fascia slack', 'Roof(DutchGable, 0.00013642, fascia=0.1) { All: S }', [10, 1, 6]],
    ['panel depth', 'Roof(Hip, 30) { Slope: D }', [10, 3, 6]],
    ['mirror trapezoid', 'Roof(Hip, 30) { Slope: M }', [10, 3, 6]],
    ['mansard nearly square', 'Roof(Mansard, 50) { All: S }', [6 + 5e-9, 2, 6]],
    ['mansard nearly square z', 'Roof(Mansard, 50) { All: S }', [6, 2, 6 + 5e-9]],
]) E(`roof ${name}`, [`Lot --> ${op}`, 'D --> Extrude(depth + 1) I("D")', 'M --> Mirror(X) I("M")'], [scope(sc)])
for (const t of ['Gambrel', 'Mansard']) {
    for (const sec of ['scope.x - scope.x', '0.00005', '45 * 2']) E(`roof ${t} secondary ${sec}`, [`Lot --> Roof(${t}, 50, secondary=${sec}) { All: S }`], F)
}
for (const t of ['Gambrel', 'Mansard', 'Jerkinhead', 'DutchGable']) {
    for (const tier of ['scope.x - scope.x', '0 - 1', '1', '5', '0.995', '0.005']) E(`roof ${t} tier ${tier}`, [`Lot --> Roof(${t}, 40, tier=${tier}) { All: S }`], F)
    for (const sc of [[0.15, 1, 0.3], [0.3, 1, 0.15], [0.15, 1, 0.2], [0.2, 1, 0.15]]) E(`roof ${t} tiny ${sc}`, [`Lot --> Roof(${t}, 40, tier=0.99) { All: S }`], [scope(sc)])
}

// Second round of the mutation pass: inputs found by search for exact thresholds (with glibc's tan where a roof
// needs one: the golden's libm mode)
for (const [name, choices] of [['zero', [0, 0]], ['tiny', [2.5e-7, 2.5e-7]], ['tiny and zero', [0, 3e-7, 3e-7]]]) {
    cases.push({name: `edge ast pick weights ${name}`, setup: [{ast: ['Lot', [{Pick: {key: 'k', choices: choices.map((w, i) => [w, {name: 'ABC'[i]}])}}]]}],
        root: 'Lot', scopes: F, seeds: Array.from({length: 16}, (_, i) => i)})
}
cases.push({name: 'edge weighted tiny weights', setup: [{weighted: ['Lot', [[2e-7, 'I("A")'], [2e-7, 'I("B")']]]}], root: 'Lot', scopes: F,
    seeds: Array.from({length: 16}, (_, i) => i)})
E('group outside slack', ['Lot --> Split(X) { scope.x + 0.000000005: A | { 1: P }* }'], [scope([10, 1, 1])])
// … and with a float outside the group, which would get 0 (an error of its own) if the slack let it through
E('group outside slack with a float', ['Lot --> Split(X) { scope.x + 0.000000005: A | ~1: F | { 1: P }* }'], [scope([10, 1, 1])])
// A zero tile before one that cannot be evaluated: the zero is the error
E('repeat zero tile first', ['Lot --> Repeat(X, [scope.x - scope.x, nope]) { T }'], F)
// Pick: the draw r equals the first partial sum exactly (seed 0, key k: r = 0.39210578454488165 · 1), so the second wins
cases.push({name: 'edge ast pick draw on a partial sum', setup: [{ast: ['Lot', [{Pick: {key: 'k', choices: [[0.39210578454488165, {name: 'A'}],
    [0.6078942154551183, {name: 'B'}]]}}]]}], root: 'Lot', scopes: F, seeds: [0]})
const snapExact = (name, ground, upper, extra = []) => E(`snap exact ${name}`, ['Lot --> Split(Y) { 1.5: Ground | 1.5: Upper }', `Ground --> ${ground}`,
    'A --> RegSnap("b") I("A")', 'B --> I("B")', 'Upper --> W1', 'W1 --> W2', `W2 --> ${upper}`, ...extra], [scope([10, 3, 6])])
// A plane at exactly −tol (after one at +tol, so it wins the tie) for a boundary at 1e-17 (0.5 + 1e-17 rounds to 0.5),
// and at total + tol for a boundary at the total (the last slot fits the 1e-9 slack)
snapExact('plane at minus tol', 'Split(X) { 0.5: B | 1: A | 1: P2 | ~1: B }', 'Split(X, snap="b", tol=0.5) { 0.00000000000000001: U | ~1: U }',
    ['P2 --> Translate(-3, 0, 0) RegSnap("b") I("A")'])
snapExact('plane at total plus tol', 'Split(X) { 8.5: B | 1: A | 0.25: Q2 | ~1: B }', 'Split(X, snap="b", tol=0.5) { 10: U | 0.0000000005: U }',
    ['Q2 --> Translate(1, 0, 0) RegSnap("b") I("A")'])
// The neighbour guards: a plane 5e-9 above the lower boundary, exactly lower + 1e-9, exactly upper − 1e-9
snapExact('plane 5e-9 above the lower', 'Split(X) { 2: A | 0.000000005: B | 1: A | ~1: B }', 'Split(X, snap="b", tol=0.5) { 2: U | 0.3: U | ~1: U }')
snapExact('plane at lower plus 1e-9', 'Split(X) { 2: A | 0.000000001: B | 1: A | ~1: B }', 'Split(X, snap="b", tol=0.5) { 2: U | 0.3: U | ~1: U }')
snapExact('plane at upper minus 1e-9', 'Split(X) { 2.3 - 0.000000001: A | ~1: B }', 'Split(X, snap="b", tol=0.5) { 2: U | 0.3: U | ~1: U }')
// Tilted planes: |normal · axis| exactly 0.9 (still a cut), and 0.95
snapExact('plane tilted to 0.9', 'Split(X) { 3: T | ~1: B }', 'Split(X, snap="b", tol=0.5) { 1.5: U | ~1: U }',
    ['T --> Rotate(0.9746794344808964, 0, 0.22360679774997896, 0) RegSnap("b") I("A")'])
snapExact('plane tilted to 0.95', 'Split(X) { 3: T | ~1: B }', 'Split(X, snap="b", tol=0.5) { 1.2: U | ~1: U }',
    ['T --> Rotate(0.9874208829065749, 0, 0.15811388300841903, 0) RegSnap("b") I("A")'])
// Jerkinhead: the clip clamped to 0, the ridge span exactly 1e-9
E('roof jerkinhead ridge span 1e-9', ['Lot --> Roof(Jerkinhead, 30, ridge=X, overhang=0.001) { All: S }'], [scope([1e-9, 1, 0.002])])
// Flat: sz/2 · tan α overflows, (sz/2)/cos α does not (glibc's tan is above 1/cos here)
E('roof flat ridge height overflow', ['Lot --> Roof(Flat, 89.99999999984368) { All: S }'], [scope([1, 1, 9.809376107215586e+296])])
// DutchGable: the upper slopes start exactly 1e-6 above the eave (breakRun · tan α == 1e-6), so they get fascia
E('roof dutch gable fascia at 1e-6', ['Lot --> Roof(DutchGable, 0.0000573, tier=0.5, fascia=0.1) { All: S }'], [scope([3.999705376130068, 1, 10])])

// Fascia walls (quatFromMat3): pitches where the front wall's y-major branch is sensitive to its scale factor, and
// where a side wall's m22 is exactly 0 (the y-major branch, not w)
for (const p of [1, 2.5, 5, 6, 8.5, 13, 16.5, 22, 27, 35, 53, 89]) E(`roof fascia pitch ${p}`, [`Lot --> Roof(Hip, ${p}, fascia=0.2) { All: S }`], F)

// A split whose snap label matches no plane (planes of another label exist): the sizes stay as given, not re-summed
snapExact('no plane with the label', 'Split(X) { 0.3: A | ~1: B }', 'Split(X, snap="other", tol=0.5) { 0.1: U | 0.2: U | ~1: U }')
// A huge overhang (2^47: its ulp is 1/32, so run − 1e-3 rounds back to run and the break run clamps to the overhang):
// Mansard's and DutchGable's mid widths are 0 (triangles); Gambrel's mid width is the whole depth (1e-9, 5e-9), but
// its wall break and upper run are 0 too, so the gable panels that read it are degenerate and left out
const O47 = 2 ** 47
for (const sc of [[10, 1, 1e-9], [10, 1, 5e-9], [1e-9, 1, 10], [5e-9, 1, 10]]) {
    E(`roof gambrel huge overhang ${sc}`, [`Lot --> Roof(Gambrel, 30, overhang=${O47}) { All: S }`], [scope(sc)])
}
for (const sc of [[0.01, 1, 6], [6, 1, 0.01]]) {
    E(`roof mansard huge overhang ${sc}`, [`Lot --> Roof(Mansard, 50, overhang=${O47}) { All: S }`], [scope(sc)])
    E(`roof dutch gable huge overhang ${sc}`, [`Lot --> Roof(DutchGable, 40, overhang=${O47}) { All: S }`,
        `Lot2 --> Roof(DutchGable, 40, ridge=X, overhang=${O47}) { All: S }`], [scope(sc)])
}
E('roof dutch gable huge overhang ridge X', [`Lot --> Roof(DutchGable, 40, ridge=X, overhang=${O47}) { All: S }`], [scope([0.01, 1, 6])])

rules('limit max terminals', ['Lot --> Repeat(X, 1) { T }'], [scope([10, 1, 1])], [0], {max_terminals: 5})
rules('limit max terminals roof', ['Lot --> Roof(Mansard, 50) { All: T }'], [scope([10, 1, 6])], [0], {max_terminals: 3})
rules('limit max depth', ['Lot --> A', 'A --> B', 'B --> C', 'C --> I("C")'], [scope([1, 1, 1])], [0], {max_depth: 2})
rules('limit max depth exact', ['Lot --> A', 'A --> B', 'B --> I("B")'], [scope([1, 1, 1])], [0], {max_depth: 2})
rules('limit queue', ['Lot --> Repeat(X, 1) { R }', 'R --> Repeat(Y, 1) { Q }', 'Q --> Repeat(Z, 1) { P }'], [scope([60, 60, 60])], [0])
rules('root scope invalid', ['Lot --> I("M")'], [scope([1, -1, 1]), scope([1, 1, 1], [0, 0, 0], [0, 0, 0, 2])])
cases.push({name: 'weighted and defs', setup: [{weighted: ['Lot', [[1, 'Extrude(1) I("A")'], [3, 'Extrude(2) I("B")'], [0, 'I("C")']]]},
    {def: ['P', ['a', 'b'], [[1, 'Extrude(a * b) I("P")']]]}, {ops: ['Q', 'P(2, 3)']}], root: 'Lot', scopes: [fp(4, 4)], seeds: [0, 1, 2, 3, 4, 5]})
cases.push({name: 'def as root with no args', setup: [{def: ['P', ['a'], [[1, 'Extrude(a) I("P")']]]}], root: 'P', scopes: [fp(4, 4)], seeds: [0]})
cases.push({name: 'setup errors', setup: [{rule: 'NIL --> I("X")'}], root: 'Lot', scopes: [fp(4, 4)], seeds: [0]})
cases.push({name: 'setup bad weight', setup: [{weighted: ['Lot', [[-1, 'I("A")']]]}], root: 'Lot', scopes: [fp(4, 4)], seeds: [0]})
cases.push({name: 'setup style unknown base', setup: [{stmt: 'style A extends B { X = 1 }'}], root: 'Lot', scopes: [fp(4, 4)], seeds: [0]})

writeFileSync(join(here, '../fixtures/derive-cases.json'), JSON.stringify(cases))
console.log(cases.length, 'cases', cases.reduce((n, c) => n + c.scopes.length * c.seeds.length, 0), 'derivations')
