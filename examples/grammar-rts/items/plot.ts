// A plot: a piece of land and what stands on it, laid out by a grammar, as the lot of the first cottage grammar is
// (generators/grammars/cottage.cga): a rectangle is split into strips and yards until each is one thing. The engine is that of
// all our grammars (generators/src/lib/grammar). What each last piece becomes is another item: general.ts puts it there.

import {between, type GardenLike, hedged} from './between.js'

/** The rules. `Split(Z)`: from the front to the back; `~1`: what is left, shared; `NIL`: nothing. */
export const PLOT_GRAMMAR = `
// what the settings say (metres; shares 0 to 1)
attr HouseW = 8
attr HouseD = 6
attr PathW = 1.2
attr Front = 1
attr FenceOn = 1
attr Gates = 1
attr Beds = 0.5
attr Work = 0.5
attr Green = 0.5
attr FlagOn = 0
attr Farm = 1
const Edge = 0.3
const Gate = 1.8
const SideGate = 3

// the plot: a fence round it, open at the gate, or at one on each side; inside it the yards
Plot       --> Split(Z) { Edge: FrontEdge | ~1: Body | Edge: BackEdge }
FrontEdge  --> when(FenceOn > 0.5): Split(X) { ~1: Run | Gate: NIL | ~1: Run }
             | else: NIL
BackEdge   --> when(FenceOn < 0.5): NIL
             | when(Gates > 1.5): Split(X) { ~1: Run | SideGate: NIL | ~1: Run }
             | else: Run
Body       --> Split(X) { Edge: SideEdge | ~1: Inside | Edge: SideEdge }
SideEdge   --> when(FenceOn < 0.5): NIL
             | when(Gates > 1.5): Split(Z) { ~1: Run | SideGate: NIL | ~1: Run }
             | else: Run
Run        --> I("Fence")

// the house in the middle, a yard before, behind and on each side of it
// (a large plot is a farm: the homestead keeps its size, and what is over becomes land that is worked: corn and an orchard on
// the one side, the barn and more corn on the other, a kitchen garden, corn and hay behind)
Inside     --> when(Farm < 0.5): Homestead
             | when(scope.x > max(HouseW + 7, 14) + 9): Split(X) { ~1: West | 0.7: NIL | max(HouseW + 7, 14): Long | 0.7: NIL | ~1: East }
             | else: Long
Long       --> when(Farm < 0.5): Homestead
             | when(scope.z > max(HouseD + 9, 15) + 5): Split(Z) { max(HouseD + 9, 15): Homestead | 0.7: NIL | ~1: Behind }
             | else: Homestead
West       --> when(scope.z < 18): Corn
             | else: Split(Z) { ~1.2: Corn | 0.7: NIL | ~1: Orchard }
East       --> when(scope.z < 18): Yard2
             | else: Split(Z) { ~1: Yard2 | 0.7: NIL | ~1.2: Corn }
Behind     --> when(scope.x < 12): Kitchen
             | else: Split(X) { ~1: Kitchen | 0.7: NIL | ~1: Hay }
Corn       --> when(min(scope.x, scope.z) < 2.2): NIL
             | else: I("Corn")
Orchard    --> Repeat(X, scope.x / max(1, rint(scope.x / 4.4))) { OrchardRow }
OrchardRow --> Repeat(Z, scope.z / max(1, rint(scope.z / 4.4))) { Fruit }
Fruit      --> when(min(scope.x, scope.z) < 2.6): NIL
             | else: I("Apple tree")
Kitchen    --> Repeat(X, scope.x / max(1, rint(scope.x / 4.6))) { KitchenRow }
KitchenRow --> Repeat(Z, scope.z / max(1, rint(scope.z / 2.9))) { KitchenBed }
KitchenBed --> when(scope.x < 3.6): NIL
             | when(scope.z < 2.1): NIL
             | else: I("Kitchen bed")
Yard2      --> when(scope.x < 8.5): Hay
             | when(scope.z < 9): Hay
             | else: Split(Z) { 8: BarnSpot | ~1: Hay }
BarnSpot   --> I("Barn")
Hay        --> Repeat(X, scope.x / max(1, rint(scope.x / 3.6))) { HayRow }
HayRow     --> Repeat(Z, scope.z / max(1, rint(scope.z / 3.6))) { HaySpot }
HaySpot    --> when(min(scope.x, scope.z) < 2.4): NIL
             | else: I("Haystack")

Homestead  --> Split(Z) { ~Front: FrontYard | HouseD: Middle | ~1: BackYard }
Middle     --> Split(X) { ~1: LeftYard | HouseW: House | ~1: RightYard }
House      --> I("House")

// before the house: a path from the gate to the door, green on both sides, perhaps a flag
FrontYard  --> Split(X) { ~1: FrontGreen(0) | max(PathW, 0.1): Path | ~1: FrontGreen(1) }
Path       --> when(PathW > 0.4): I("Path")
             | else: NIL
FrontGreen(r) --> when(scope.x < 1.6): NIL
             | when(r == 0): Split(X) { ~1: Corner | 2.2: FlagSpot }
             | else: Split(X) { 1.6: NIL | ~1: Corner }
FlagSpot   --> when(FlagOn > 0.5): I("Flag")
             | else: NIL
Corner     --> when(min(scope.x, scope.z) < 1.5): NIL
             | else: Split(Z) { ~1: Shrub | ~1: Digging }
Digging    --> when(scope.x < 3.4): Shrub
             | when(scope.z < 2.2): Shrub
             | when(rand(0, 1) < Beds): I("Bed")
             | else: Shrub

// at its sides: the work on the left (wood, barrels), the garden on the right
LeftYard   --> when(scope.x < 1.7): NIL
             | else: Split(Z) { ~1: Shrub | min(2.4, scope.z * 0.4): Wood | min(2.4, scope.z * 0.4): Water }
Wood       --> when(rand(0, 1) < Work): I("Wood pile")
             | else: NIL
Water      --> when(rand(0, 1) < Work): I("Barrels")
             | else: NIL
RightYard  --> when(scope.x < 1.7): NIL
             | else: Split(Z) { ~1: Seat | ~1: Shrub }
Seat       --> when(rand(0, 1) < Work): I("Bench")
             | else: Shrub

// behind it: trees and bushes, one for every few metres
BackYard   --> when(scope.z < 1.7): NIL
             | else: Repeat(X, scope.x / max(1, rint(scope.x / 4))) { BackCell }
BackCell   --> when(rand(0, 1) > Green): NIL
             | when(min(scope.x, scope.z) < 3): Shrub
             | else: BackPick
BackPick   --> 55% I("Tree") | 45% Shrub
Shrub      --> when(min(scope.x, scope.z) < 1.4): NIL
             | when(rand(0, 1) < Green): I("Bush")
             | else: NIL
`

/** one last piece of the plot: which, its middle, how wide (x) and deep (z). What stands between the grammar's pieces (between.ts) says more */
export interface Piece {
    name: string, x: number, z: number, wide: number, deep: number
    /** its own name on this plot: the same one after a pull */
    id?: string
    /** which one of the grammar's it is: its kind of bush goes by it */
    k?: number
    /** radians; which of its looks; so many times its size; so high over the ground */
    turn?: number, look?: number, size?: number, y?: number
}
interface Engine {
    parseGrammarText(text: string): unknown
    grammarInterpreter(g: unknown): {setAttr(name: string, value: number): void, seed: number | bigint, derive(scope: unknown, rule: string): {terminals: {mesh_id: string, scope: {position: number[], size: number[]}}[]}}
    scopeNew(position: number[], rotation: number[], size: number[]): unknown
}
/** the rules as each engine has read them: once, a plot is laid out anew for every step it is pulled */
const read = new WeakMap<Engine, unknown>()
/** The plot laid out by its rules. A town's has its square before the gate (`Square`: how deep): paved, as wide as the plot. The rules lay out what is
 * behind it, so that all else on a plot is the same with a square and without */
export function layout(engine: Engine, wide: number, deep: number, seed: number, attrs: Record<string, number>): Piece[] {
    let rules = read.get(engine)
    if (!rules) read.set(engine, rules = engine.parseGrammarText(PLOT_GRAMMAR))
    const it = engine.grammarInterpreter(rules)
    it.seed = seed
    const {Square = 0, ...own} = attrs, paved = Square > 1 ? Square : 0
    for (const [k, v] of Object.entries(own)) it.setAttr(k, v)
    return [...paved ? [{name: 'Square', x: 0, z: (paved - deep) / 2, wide, deep: paved}] : [], ...it.derive(engine.scopeNew([-wide / 2, 0, paved - deep / 2], [0, 0, 0, 1], [wide, 0.01, deep - paved]), 'Plot').terminals.map(({mesh_id: name, scope: {position: [x, , z], size: [w, , d]}}) => ({name, x: x + w / 2, z: z + d / 2, wide: w, deep: d}))]
}
let engine: Promise<Engine> | undefined
let ready: Engine | undefined
export const grammarEngine = () => engine ??= (import(/* @vite-ignore */ new URL('../../../generators/dist/lib/grammar/index.js', import.meta.url).href) as Promise<Engine>).then(e => ready = e)
/** laid out at once, if the engine is loaded (while a plot is pulled) */
export const layoutNow = (l: PlotLike) => ready ? planned(ready, l) : []
const plans = new Map<string, Piece[]>()
/** The whole plot: what the grammar lays out, and what stands between that (between.ts). The last few hundred are remembered: the land asks for each
 * home's several times whenever something changes. Nobody changes what is in them */
export function planned(by: Engine, l: PlotLike): Piece[] {
    const key = JSON.stringify(l), was = plans.get(key)
    if (was) return was
    const count = new Map<string, number>(), g = l.garden, all = layout(by, l.wide, l.deep, l.seed, l.attrs).map((p, k): Piece => {
        const n = count.get(p.name) ?? 0
        count.set(p.name, n + 1)
        // (each bed has something else in it)
        return {...p, id: p.name + ' ' + n, k: k + 1, ...g && p.name === 'Bed' ? {look: (l.seed * 5 + n * 3) % 4} : {}}
    })
    let out = all
    if (g) { out = (g.hedge ? hedged(all) : all).filter(p => p.name === 'House' || !g.not?.includes(p.id!)); out.push(...between(all, l.wide, l.deep, l.seed, g)) }
    if (plans.size > 400) plans.delete(plans.keys().next().value!)
    plans.set(key, out)
    return out
}

/** what a plot is planned with, from the table */
export interface PlotLike {wide: number, deep: number, seed: number, attrs: Record<string, number>, /** none: the grammar's pieces alone */ garden?: GardenLike}
