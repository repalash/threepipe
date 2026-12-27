// A plot: a piece of land and what stands on it, laid out by a grammar, as the lot of the first cottage grammar is
// (generators/grammars/cottage.cga): a rectangle is split into strips and yards until each is one thing. The engine is that of
// all our grammars (generators/src/lib/grammar). What each last piece becomes is another item: general.ts puts it there.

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
Inside     --> Split(Z) { ~Front: FrontYard | HouseD: Middle | ~1: BackYard }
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

/** one last piece of the plot: which, its middle, how wide (x) and deep (z) */
export interface Piece {name: string, x: number, z: number, wide: number, deep: number}
interface Engine {
    parseGrammarText(text: string): unknown
    grammarInterpreter(g: unknown): {setAttr(name: string, value: number): void, seed: number | bigint, derive(scope: unknown, rule: string): {terminals: {mesh_id: string, scope: {position: number[], size: number[]}}[]}}
    scopeNew(position: number[], rotation: number[], size: number[]): unknown
}
/** The plot laid out by its rules */
export function layout(engine: Engine, wide: number, deep: number, seed: number, attrs: Record<string, number>): Piece[] {
    const it = engine.grammarInterpreter(engine.parseGrammarText(PLOT_GRAMMAR))
    it.seed = seed
    for (const [k, v] of Object.entries(attrs)) it.setAttr(k, v)
    return it.derive(engine.scopeNew([-wide / 2, 0, -deep / 2], [0, 0, 0, 1], [wide, 0.01, deep]), 'Plot').terminals.map(({mesh_id: name, scope: {position: [x, , z], size: [w, , d]}}) => ({name, x: x + w / 2, z: z + d / 2, wide: w, deep: d}))
}
let engine: Promise<Engine> | undefined
let ready: Engine | undefined
export const grammarEngine = () => engine ??= (import(/* @vite-ignore */ new URL('../../../generators/dist/lib/grammar/index.js', import.meta.url).href) as Promise<Engine>).then(e => ready = e)
/** laid out at once, if the engine is loaded (while a plot is pulled) */
export const layoutNow = (l: PlotLike) => ready ? layout(ready, l.wide, l.deep, l.seed, l.attrs) : []

/** what a plot is planned with, from the table */
export interface PlotLike {wide: number, deep: number, seed: number, attrs: Record<string, number>}
