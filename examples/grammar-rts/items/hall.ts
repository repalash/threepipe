import {BufferGeometry, Float32BufferAttribute, type Material, Matrix4, Mesh, Object3D, Quaternion, Vector3} from 'threepipe'
import {type HallPart, house, type HouseLike} from '../looklab/hall.js'
import {bush, leafyOf, lighter, random, Tris} from '../looklab/plants.js'
import {KIND} from '../looklab/style.js'
import {resting} from './breath.js'
import {blooms, leaves, paint} from './general.js'
import {grammarEngine} from './plot.js'

// A great timber hall, piece by piece: a long range with a gabled wing before it and a clock tower beside that. The ground floor
// is stone, the floors over it are framed in oak and stand out on carved brackets; every slate, stone of an arch and lead of a
// window is a piece of its own, each with its own shade (looklab/style.ts keeps it). Which bay gets what is told by its rules.

/** The rules of a wall, seen from outside. `Repeat(X, 2.3)`: as many bays as fit, about so wide; `~1`: what is left */
export const HALL_GRAMMAR = `
// how well off it is: more windows, finer work (0 to 1)
attr Wealth = 0.6
attr Storey = 3.6
attr Stone = 1

// a wall: stone below, framed floors above
Wall    --> when(Stone > 0.5): Split(Y) { Storey: Ground | ~1: Floors }
          | else: Floors
Floors  --> when(scope.y < 1): NIL
          | else: Repeat(Y, Storey) { Floor }

// the stone floor: arched windows with a stretch of wall between
Ground  --> when(scope.x < 1.8): I("Plain")
          | else: Repeat(X, 2.5) { Arch }
Arch    --> when(rand(0, 1) < 0.86): I("Arched window")
          | else: I("Plain")

// a framed floor: a brace at each end, panels between
Floor   --> when(scope.x < 2): I("Studs")
          | else: Split(X) { 1.05: Left | ~1: Panels | 1.05: Right }
Left    --> I("Brace left")
Right   --> I("Brace right")
Panels  --> Repeat(X, 1.75) { Panel }
Panel   --> when(rand(0, 1) < 0.5 + 0.35 * Wealth): I("Window")
          | when(rand(0, 1) < Wealth): I("Cross")
          | else: I("Studs")
`

type P3 = [number, number, number]
const {PI, sin, cos, abs, max, min, ceil, round, hypot, atan2} = Math
/** what a piece belongs to when it is taken apart (items: building-…) */
type Part = HallPart
/** how far it must be built for a piece to be there: its foot, its frame, its walls, its roof, all */
const STAGES = {base: 0, frame: 0.16, wall: 0.4, roof: 0.7, done: 1} as const

class Carpenter {
    private _of = new Map<string, {p: number[], n: number[], c: number[], uv: number[], /** where each piece begins, what it is of (motion/pieces.ts) */ pieces: {at: number, stage: keyof typeof STAGES, group: number}[]}>()
    private _stage: keyof typeof STAGES = 'done'
    private _group = 0
    private _next = 0
    private _m = new Matrix4()
    private _part: Part = 'wall'
    private _there = true
    rand: () => number
    constructor(private _progress: number, readonly dull: number, seed: number) { this.rand = random(seed * 97 + 11) }
    /** what follows is of this part, there from this stage on */
    of(part: Part, stage: keyof typeof STAGES = 'done') {
        this._part = part
        this._stage = stage
        this._there = this._progress >= STAGES[stage]
        // (a window or a door comes as one: all that is laid until the next is spoken of)
        this._group = (part === 'window' || part === 'door') && stage === 'done' ? ++this._next : 0
    }
    /** in a frame of its own: moved, then turned */
    at(x: number, y: number, z: number, f: () => void, ry = 0, rx = 0, rz = 0) {
        const was = this._m
        this._m = was.clone().multiply(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, ry).multiply(new Quaternion().setFromAxisAngle(ACROSS, rx)).multiply(new Quaternion().setFromAxisAngle(ALONG, rz)), ONE))
        f()
        this._m = was
    }
    tone(wide = 0.3) { return (1 - wide / 2 + this.rand() * wide) * this.dull }
    /** a solid with flat faces, each a list of its corners in either order */
    solid(mat: string, corners: P3[], faces: number[][], tone = this.tone()) {
        if (!this._there) return
        const key = this._part + '|' + mat
        let d = this._of.get(key)
        if (!d) this._of.set(key, d = {p: [], n: [], c: [], uv: [], pieces: []})
        d.pieces.push({at: d.p.length / 3, stage: this._stage, group: this._group || ++this._next})
        const v = corners.map(c => new Vector3(...c).applyMatrix4(this._m)), mid = v.reduce((a, b) => a.add(b), new Vector3()).multiplyScalar(1 / v.length), e = new Vector3(), f = new Vector3(), n = new Vector3()
        for (const face of faces) {
            n.set(0, 0, 0)
            for (let k = 1; k < face.length - 1; k++) n.add(e.subVectors(v[face[k]], v[face[0]]).cross(f.subVectors(v[face[k + 1]], v[face[0]])))
            if (n.lengthSq() < 1e-14) continue
            n.normalize()
            const out = e.subVectors(v[face[0]], mid).dot(n) < 0 ? [...face].reverse() : face
            if (out !== face) n.negate()
            for (let k = 1; k < out.length - 1; k++) for (const i of [out[0], out[k], out[k + 1]]) {
                const q = v[i]
                d.p.push(q.x, q.y, q.z)
                d.n.push(n.x, n.y, n.z)
                d.c.push(tone, tone, tone)
                // (metres on the wall, as the kit lays its pictures)
                if (abs(n.y) > 0.92) d.uv.push(q.x, q.z); else d.uv.push(abs(n.x) > abs(n.z) ? q.z : q.x, q.y)
            }
        }
    }
    /** a block about its middle, its edges taken off */
    box(mat: string, x: number, y: number, z: number, w: number, h: number, d: number, {ry = 0, rx = 0, rz = 0, tone = this.tone(), edge = 0.018}: {ry?: number, rx?: number, rz?: number, tone?: number, edge?: number} = {}) {
        if (min(w, h, d) <= 0.001) return
        const e = min(edge, w * 0.3, h * 0.3, d * 0.3), H: P3 = [w / 2, h / 2, d / 2]
        this.at(x, y, z, () => {
            if (!e) { this.solid(mat, [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? H[0] : -H[0], i & 2 ? H[1] : -H[1], i & 4 ? H[2] : -H[2]] as P3), BOX, tone); return }
            // three corners where there was one: pulled in along each other axis
            const c: P3[] = []
            for (let i = 0; i < 8; i++) for (let k = 0; k < 3; k++) c.push([0, 1, 2].map(a => (i >> a & 1 ? 1 : -1) * (H[a] - (a === k ? 0 : e))) as P3)
            this.solid(mat, c, CHAMFERED, tone)
        }, ry, rx, rz)
    }
    /** a beam between two places */
    beam(mat: string, a: P3, b: P3, w: number, d = w, tone = this.tone()) {
        const v = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = v.length(), m = this._m
        this._m = m.clone().multiply(new Matrix4().compose(new Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), new Quaternion().setFromUnitVectors(UP, v.normalize()), ONE))
        this.box(mat, 0, 0, 0, w, l, d, {tone})
        this._m = m
    }
    rod(mat: string, a: P3, b: P3, r: number, r2 = r, sides = 8, tone = this.tone(0.1)) {
        const v = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = v.length(), m = this._m
        this._m = m.clone().multiply(new Matrix4().compose(new Vector3(...a), new Quaternion().setFromUnitVectors(UP, v.normalize()), ONE))
        const c: P3[] = [], up = Array.from({length: sides}, (_, k) => k)
        for (const [y, q] of [[0, r], [l, r2]]) for (const k of up) c.push([q * cos(k * 2 * PI / sides), y, q * sin(k * 2 * PI / sides)])
        this.solid(mat, c, [...up.map(k => [k, (k + 1) % sides, sides + (k + 1) % sides, sides + k]), up, up.map(k => sides + k)], tone)
        this._m = m
    }
    /** turned on a lathe: its outline from the bottom up, [radius, height] */
    turned(mat: string, x: number, y: number, z: number, line: [number, number][], sides = 12, tone = this.tone(0.1)) {
        for (let k = 1; k < line.length; k++) { const [r, h] = line[k - 1], [q, i] = line[k]; if (i > h) this.rod(mat, [x, y + h, z], [x, y + i, z], max(r, 0.002), max(q, 0.002), sides, tone) }
    }
    /** a curved timber in the wall: from a to b, bent by `bend` of its length */
    bent(mat: string, a: [number, number], b: [number, number], z: number, bend: number, w: number, d: number, tone = this.tone()) {
        const n = 6, dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy), side = (t: number, s: number): [number, number] => {
            const q = 4 * bend * l * t * (1 - t), g = atan2(4 * bend * (1 - 2 * t), 1), ux = dx / l, uy = dy / l, nx = -uy, ny = ux
            const px = a[0] + dx * t + nx * q, py = a[1] + dy * t + ny * q, mx = nx * cos(g) - ux * sin(g), my = ny * cos(g) - uy * sin(g)
            return [px + mx * s * w / 2, py + my * s * w / 2]
        }
        for (let k = 0; k < n; k++) {
            const q = [side(k / n, -1), side(k / n, 1), side((k + 1) / n, 1), side((k + 1) / n, -1)]
            this.solid(mat, [...q.map(([x, y]) => [x, y, z - d / 2] as P3), ...q.map(([x, y]) => [x, y, z + d / 2] as P3)], PRISM4, tone)
        }
    }
    /** a flat outline (convex) so thick */
    plate(mat: string, line: [number, number][], z: number, d: number, tone = this.tone()) {
        const n = line.length, i = line.map((_, k) => k)
        this.solid(mat, [...line.map(([x, y]) => [x, y, z - d / 2] as P3), ...line.map(([x, y]) => [x, y, z + d / 2] as P3)], [i, i.map(k => k + n), ...i.map(k => [k, (k + 1) % n, n + (k + 1) % n, n + k])], tone)
    }
    /** the parts, each with a mesh for each of its materials */
    async parts(of: (name: string) => Material, rest: () => Promise<void>): Promise<Partial<Record<Part, Object3D>>> {
        const out: Partial<Record<Part, Object3D>> = {}
        for (const [key, d] of this._of) {
            await rest()
            const [part, mat] = key.split('|') as [Part, string], g = new BufferGeometry()
            for (const [name, list, size] of [['position', d.p, 3], ['normal', d.n, 3], ['color', d.c, 3], ['uv', d.uv, 2], ['weather', new Array(d.uv.length).fill(0), 2]] as const) g.setAttribute(name, new Float32BufferAttribute(list, size))
            g.userData.pieces = d.pieces
            await rest()
            // (else the first picture with it works out all of them at once)
            g.computeBoundingSphere()
            g.computeBoundingBox()
            const m = new Mesh(g, of(mat))
            m.name = mat
            m.castShadow = m.receiveShadow = true
            ;(out[part] ??= new Object3D()).add(m)
        }
        return out
    }
}
const UP = new Vector3(0, 1, 0), ACROSS = new Vector3(1, 0, 0), ALONG = new Vector3(0, 0, 1), ONE = new Vector3(1, 1, 1)
const BOX = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]], PRISM4 = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
const CHAMFERED = (() => {
    const at = (i: number, k: number) => i * 3 + k, out: number[][] = []
    for (const [k, f] of [[0, [0, 2, 6, 4]], [1, [0, 1, 5, 4]], [2, [0, 1, 3, 2]]] as [number, number[]][]) for (const s of [0, 1 << k]) out.push(f.map(i => at(i | s, k)))
    for (let a = 0; a < 3; a++) { const [b, c] = [0, 1, 2].filter(k => k !== a); for (let i = 0; i < 8; i++) if (!(i >> a & 1)) out.push([at(i, b), at(i | 1 << a, b), at(i | 1 << a, c), at(i, c)]) }
    for (let i = 0; i < 8; i++) out.push([at(i, 0), at(i, 1), at(i, 2)])
    return out
})()

// ── the materials: the cottage's own (the kit's, painted over by the look), and a few more
let kit: Promise<Map<string, Material>> | undefined
const kitMaterials = () => kit ??= house({family: 'hall', width: 9, depth: 6, floors: 1, height: 2.8, rise: 3, wealth: 1, age: 0, condition: 'new', progress: 1, seed: 1}).then(o => { const m = new Map<string, Material>(); o.traverse(c => { const u = (c as Mesh).material as Material | undefined; if (u?.name) m.set(u.name, u) }); return m })
export const gold = () => paint('gold', {kind: KIND.painted, accent: '#ffbe45'}, true)
export const glow = () => { const m = paint('glow', {kind: KIND.plain}, true); m.color.set('#ffe2a0'); m.emissive.set('#ffb648'); m.emissiveIntensity = 0.9; return m }
const moss = () => paint('slate moss', {kind: KIND.painted, clean: '#8c86a8'}, true)

/** what of its plot the hall stands on: its range, its wing with the steps, its tower; each its middle, how wide and deep */
export function hallFloor(W: number, D: number): [x: number, z: number, wide: number, deep: number][] {
    const {back, zf, Ww, wx, front, T, tx, tz} = hallPlan(W, D)
    return [[0, D / 2 - back / 2, W + 0.5, back + 0.5], [wx, (front - 0.9 + zf) / 2, Ww + 0.5, zf - front + 0.9], [tx, tz, T + 0.5, T + 0.5]]
}
/** where its range, its wing and its tower are */
function hallPlan(W: number, D: number) {
    const T = min(3.7, W * 0.25), back = D * 0.62, zf = D / 2 - back, Ww = min(W - T - 2.6, max(4.6, W * 0.4)), wx = 0.02 * W, front = -D / 2 + 1.25
    return {T, back, zf, zb: D / 2, Ww, wx, front, Lw: zf - front, tx: wx - Ww / 2 - T / 2 + 0.12, tz: zf - T * 0.2}
}

export async function hall(like: HouseLike & {player: string}): Promise<{whole: Object3D, parts: Partial<Record<Part, Object3D>>}> {
    const [mats, engine] = await Promise.all([kitMaterials(), grammarEngine()])
    const rest = resting(4), {width: W, depth: D, floors, height: H, rise, wealth, seed} = like, bad = ['new', 'worn', 'damaged', 'ruin'].indexOf(like.condition), ruin = bad === 3
    const c = new Carpenter(ruin ? 0.5 : like.progress, [1, 0.93, 0.86, 0.82][bad], seed), r = c.rand
    const foot = 0.55, top = foot + H * floors, framed = floors > 1
    // the range at the back, the wing before its middle, the tower in the corner between them
    const {T, back, zf, zb, Ww, wx, front, Lw, tx, tz} = hallPlan(W, D)
    const pitch = rise / (back / 2), wingRise = Ww / 2 * pitch, out = framed ? 0.36 : 0, over = 0.55
    // (the roof lies on the outer edge of the timbers, which stand out of the wall)
    const proud = 0.3, cap = top + proud * pitch
    const leaf = new Tris(), flowers = new Tris(), stage = like.progress >= 1 && !ruin
    const green = (kind: 'round' | 'flowering', x: number, y: number, z: number, size: number) => { if (stage) bush(leaf, flowers, r, kind, x, y, z, size) }

    // ── small things
    const DARK = 0.62
    /** a window in its wall (x along it, −z out): so wide and high about its middle, its lights and panes */
    function casement(w: number, h: number, {lights = 2, high = 2, shutters = false, flowersOn = false, hood = false}: {lights?: number, high?: number, shutters?: boolean, flowersOn?: boolean, hood?: boolean} = {}) {
        c.of('window', 'done')
        c.box('Glass', 0, 0, 0.02, w, h, 0.03, {edge: 0})
        for (const s of [-1, 1]) { c.box('oak', s * (w / 2 + 0.055), 0, -0.05, 0.13, h + 0.24, 0.2); c.box('oak', 0, s * (h / 2 + 0.055), -0.05, w + 0.24, 0.13, 0.2) }
        for (let k = 1; k < lights; k++) c.box('oak', (k / lights - 0.5) * w, 0, -0.045, 0.085, h, 0.13)
        for (let k = 1; k < high; k++) c.box('oak', 0, (k / high - 0.5) * h + (high === 2 ? h * 0.12 : 0), -0.04, w, 0.075, 0.12)
        // (the leads of the small panes)
        const nx = max(2, round(w / 0.2)), ny = max(2, round(h / 0.24))
        for (let k = 1; k < nx; k++) c.box('iron', (k / nx - 0.5) * w, 0, -0.004, 0.017, h, 0.02, {edge: 0, tone: 1})
        for (let k = 1; k < ny; k++) c.box('iron', 0, (k / ny - 0.5) * h, -0.004, w, 0.017, 0.02, {edge: 0, tone: 1})
        c.box('oak', 0, -h / 2 - 0.15, -0.13, w + 0.42, 0.1, 0.36)
        if (hood) { c.box('oak', 0, h / 2 + 0.19, -0.14, w + 0.4, 0.09, 0.34, {rx: 0.18}); for (const s of [-1, 1]) c.box('oak', s * (w / 2 + 0.06), h / 2 + 0.1, -0.13, 0.1, 0.16, 0.2) }
        if (shutters) for (const s of [-1, 1]) {
            if (bad > 1 && r() < 0.35) continue
            const sw = min(0.46, w * 0.42), sx = s * (w / 2 + 0.14 + sw / 2)
            c.at(sx, 0, -0.12, () => {
                for (let k = 0; k < 3; k++) c.box('paint', (k - 1) * sw / 3, 0, 0, sw / 3 - 0.012, h + 0.1, 0.045, {tone: c.tone(0.26)})
                for (const y of [-1, 1]) { c.box('paint', 0, y * h * 0.32, -0.035, sw - 0.03, 0.09, 0.03, {tone: 0.86}); c.box('iron', -s * sw * 0.22, y * h * 0.32, -0.056, sw * 0.5, 0.032, 0.012, {edge: 0}) }
                c.beam('paint', [-s * sw * 0.36, -h * 0.28, -0.035], [s * sw * 0.36, h * 0.28, -0.035], 0.075, 0.028, 0.86)
            }, s * (0.1 + r() * 0.12))
        }
        if (flowersOn) {
            c.box('oak', 0, -h / 2 - 0.27, -0.36, w + 0.24, 0.24, 0.27)
            for (const s of [-1, 1]) c.bent('oak', [s * w * 0.36 - 0.1, -h / 2 - 0.62], [s * w * 0.36 + 0.1, -h / 2 - 0.4], -0.26, 0.2, 0.06, 0.2)
        }
        return flowersOn
    }
    /** planting is laid in the world: where a place in the wall is */
    interface Wall {x: number, z: number, turn: number, y?: number}
    const world = (w: Wall, x: number, y: number, z: number): P3 => [w.x + cos(w.turn) * x + sin(w.turn) * z, (w.y ?? 0) + y, w.z - sin(w.turn) * x + cos(w.turn) * z]
    const boxPlants = (w: Wall, x: number, y: number, z: number, wide: number) => { const n = max(2, round(wide / 0.3)); for (let k = 0; k < n; k++) { const p = world(w, x + ((k + 0.5) / n - 0.5) * wide, y, z); green('flowering', p[0], p[1], p[2], 0.2 + r() * 0.05) } }

    /** an arch of wedge stones over an opening `w` wide, sprung at `y` */
    function arch(w: number, y: number, z: number, thick: number, deep: number, stones = 11, pointed = 0) {
        const R = w / 2
        for (let k = 0; k < stones; k++) {
            const q = [k / stones, (k + 1) / stones].map(t => t * PI), key = k === (stones - 1) / 2, up = key ? thick * 1.45 : thick * (0.92 + r() * 0.16)
            const P = (a: number, s: number): [number, number] => [-cos(a) * s, y + sin(a) * s * (1 + pointed * sin(a))]
            c.plate('stone', [P(q[0] + 0.012, R), P(q[1] - 0.012, R), P(q[1] - 0.012, R + up), P(q[0] + 0.012, R + up)], z - (key ? 0.05 : 0), deep + (key ? 0.06 : r() * 0.035), c.tone(0.34) * 1.14)
        }
    }
    /** the inside of an arch, cut in `n` strips: glass or boards */
    const lunette = (mat: string, w: number, y: number, z: number, d: number, tone = 1) => { const n = 10; for (let k = 0; k < n; k++) { const x0 = (k / n - 0.5) * w, x1 = ((k + 1) / n - 0.5) * w, h = (x: number) => max(0.005, Math.sqrt(max(0, w * w / 4 - x * x))); c.plate(mat, [[x0, y - 0.005], [x1, y - 0.005], [x1, y + h(x1)], [x0, y + h(x0)]], z, d, tone) } }

    function archedWindow(w: number, h: number) {
        // (its sill at 0)
        c.of('window', 'done')
        const spring = h - w / 2
        c.box('Glass', 0, spring / 2, -0.02, w, spring, 0.03, {edge: 0})
        lunette('Glass', w, spring, -0.02, 0.03)
        c.box('oak', 0, h / 2 - 0.02, -0.06, 0.075, h, 0.1)
        c.box('oak', 0, spring, -0.062, w, 0.07, 0.1)
        for (const s of [-1, 1]) c.box('oak', s * (w / 2 - 0.03), spring / 2, -0.06, 0.07, spring, 0.1)
        const nx = max(2, round(w / 0.2)), ny = max(2, round(spring / 0.24))
        for (let k = 1; k < nx; k++) { const x = (k / nx - 0.5) * w, y = spring + Math.sqrt(max(0, w * w / 4 - x * x)); c.box('iron', x, y / 2, -0.042, 0.016, y, 0.018, {edge: 0, tone: 1}) }
        for (let k = 1; k < ny; k++) c.box('iron', 0, k / ny * spring, -0.042, w, 0.016, 0.018, {edge: 0, tone: 1})
        c.of('window', 'frame')
        arch(w + 0.02, spring, -0.12, 0.24, 0.22, 9)
        // (long and short stones up its sides)
        for (const s of [-1, 1]) { const n = max(3, round(spring / 0.3)); for (let k = 0; k < n; k++) { const long = k % 2 ? 0.2 : 0.34; c.box('stone', s * (w / 2 + long / 2), (k + 0.5) / n * spring, -0.12, long, spring / n - 0.012, 0.2 + r() * 0.03, {tone: c.tone(0.34) * 1.14}) } }
        c.box('stone', 0, -0.08, -0.19, w + 0.62, 0.15, 0.4, {tone: 1.18})
    }

    // ── a wall by its rules, from its left end to its right as one stands before it
    function wall(w: Wall, long: number, {stone = true, from = foot, high = top - foot, jut = 0, plain = [] as [number, number][], thick = 0.34}: {stone?: boolean, from?: number, high?: number, jut?: number, plain?: [number, number][], thick?: number} = {}) {
        const it = engine.grammarInterpreter(engine.parseGrammarText(HALL_GRAMMAR))
        it.seed = seed * 7 + round(w.x * 10) + round(w.turn * 100)
        for (const [k, v] of Object.entries({Wealth: wealth, Storey: H, Stone: stone ? 1 : 0})) it.setAttr(k, v)
        const cells = it.derive(engine.scopeNew([-long / 2, 0, 0], [0, 0, 0, 1], [long, high, 0]), 'Wall').terminals.map(t => ({name: t.mesh_id, x: t.scope.position[0] + t.scope.size[0] / 2, y: t.scope.position[1], w: t.scope.size[0], h: t.scope.size[1]}))
        c.at(w.x, from, w.z, () => {
            const ground = stone ? min(H, high) : 0
            if (ground) {
                c.of('wall', 'frame')
                if (ruin) { const n = ceil(long / 0.9); for (let k = 0; k < n; k++) c.box('stone', ((k + 0.5) / n - 0.5) * long, ground * (0.12 + r() * 0.3), thick / 2, long / n, ground * (0.24 + r() * 0.55), thick) } else {
                    c.box('stone', 0, ground / 2, thick / 2, long, ground, thick, {tone: 1})
                    // (stones that stand out of it)
                    for (let k = 0; k < long * ground * 0.55; k++) c.box('stone', (r() - 0.5) * (long - 0.5), 0.2 + r() * (ground - 0.6), 0, 0.22 + r() * 0.3, 0.14 + r() * 0.12, 0.09, {tone: c.tone(0.5) * 1.1, edge: 0.03})
                }
            }
            if (high - ground > 0.5 && !ruin) {
                c.of('wall', 'wall')
                c.box('lime', 0, (ground + high) / 2, thick / 2 + 0.03 - jut, long - 0.1, high - ground, thick, {tone: 1, edge: 0})
            }
            for (const q of cells) {
                if (q.y + 0.1 < ground) {
                    // the stone floor
                    if (q.name === 'Arched window' && !ruin && !plain.some(([a, b]) => q.x > a && q.x < b)) c.at(q.x, 1.0, 0, () => archedWindow(min(1.15, q.w * 0.5), min(1.95, H - 1.5)))
                    continue
                }
                // (nothing over the only floor)
                if (ruin || q.h < 1) continue
                const L = q.x - q.w / 2, R = q.x + q.w / 2, y0 = q.y, y1 = q.y + q.h, z = -jut - 0.06
                c.of('wall', 'frame')
                const post = (x: number, wide = 0.2) => c.box('oak', x, (y0 + y1) / 2, z, wide * (0.94 + r() * 0.12), q.h, 0.24, {rz: (r() - 0.5) * 0.008})
                if (plain.some(([a, b]) => q.x > a && q.x < b)) continue
                post(R)
                if (abs(L + long / 2) < 0.02) post(L + 0.06, 0.3)
                if (q.name === 'Window') {
                    const wide = min(1.02, q.w * 0.56), tall = min(1.42, q.h * 0.42), mid = y0 + q.h * 0.55, box = wealth > 0.35 && r() < wealth * 0.85
                    c.box('oak', q.x, mid - tall / 2 - 0.27, z, q.w - 0.2, 0.14, 0.2)
                    c.box('oak', q.x, mid + tall / 2 + 0.2, z, q.w - 0.2, 0.14, 0.2)
                    for (const s of [-1, 1]) c.box('oak', q.x + s * q.w * 0.2, (y0 + mid - tall / 2 - 0.3) / 2 + 0.08, z, 0.13, mid - tall / 2 - 0.34 - y0, 0.18)
                    c.at(q.x, mid, -jut - 0.1, () => casement(wide, tall, {shutters: q.w > 1.5 && r() < 0.75, flowersOn: box, hood: false}))
                    if (box) boxPlants({...w, y: from}, q.x, mid - tall / 2 - 0.16, -jut - 0.46, wide + 0.1)
                } else if (q.name === 'Cross') {
                    c.box('oak', q.x, (y0 + y1) / 2, z, q.w - 0.2, 0.14, 0.2)
                    for (const [a, b] of [[y0 + 0.1, (y0 + y1) / 2 - 0.05], [(y0 + y1) / 2 + 0.05, y1 - 0.12]]) for (const s of [-1, 1]) c.bent('oak', [q.x - s * (q.w / 2 - 0.12), a], [q.x + s * (q.w / 2 - 0.12), b], z + 0.01 * s, 0.1 * s, 0.13, 0.17)
                } else if (q.name === 'Studs') { const n = max(2, round(q.w / 0.55)); for (let k = 1; k < n; k++) c.box('oak', L + q.w * k / n, (y0 + y1) / 2, z, 0.14, q.h, 0.19); c.box('oak', q.x, y0 + q.h * 0.52, z, q.w - 0.2, 0.13, 0.17) } else {
                    // a long curved brace, and a short one over it
                    const s = q.name === 'Brace left' ? 1 : -1, near = q.x - s * (q.w / 2 - 0.12), far = q.x + s * (q.w / 2 - 0.1)
                    c.bent('oak', [near, y0 + q.h * 0.88], [far, y0 + 0.12], z, s * 0.13, 0.19, 0.2)
                    c.bent('oak', [near, y0 + 0.75], [far, y0 + q.h * 0.94], z + 0.03, -s * 0.08, 0.13, 0.16)
                }
            }
            if (high - ground > 0.5 && !ruin) {
                c.of('wall', 'frame')
                const n = round((high - ground) / H)
                for (let k = 0; k <= n; k++) {
                    const y = ground + (high - ground) * k / n, sill = k === 0
                    c.box('oak', 0, y + (sill ? 0.12 : k === n ? -0.13 : 0), -jut - 0.09, long + 0.08, sill ? 0.27 : 0.24, 0.32, {tone: 0.94})
                }
                // the ends of the floor's joists under it, and brackets that carry it
                if (jut || stone) {
                    const m = max(3, round(long / 0.62))
                    for (let k = 0; k <= m; k++) c.box('oak', (k / m - 0.5) * (long - 0.2), ground - 0.09, -jut / 2 - 0.1, 0.15, 0.17, jut + 0.32, {tone: 0.86})
                }
                if (jut) { const m = max(2, round(long / 2.2)); for (let k = 0; k <= m; k++) c.at((k / m - 0.5) * (long - 0.3), 0, 0, () => { c.box('oak', 0, ground - 0.55, -0.07, 0.19, 0.85, 0.16); c.at(0, 0, 0, () => c.bent('oak', [0, ground - 0.92], [jut + 0.12, ground - 0.14], 0, 0.2, 0.15, 0.16), PI / 2); c.turned('oak', 0, ground - 1.12, -0.07, [[0.03, 0], [0.1, 0.09], [0.06, 0.17]], 8) }) }
            }
        }, w.turn)
    }

    /** the gable over a wall: its plaster, its timbers, the boards along its edges */
    function gable(w: Wall, wide: number, up: number, {jut = 0, small = false, window = false, y = top, part = 'wall'}: {part?: Part, jut?: number, small?: boolean, window?: boolean, y?: number} = {}) {
        if (ruin) return
        c.at(w.x, y, w.z, () => {
            const z = -jut - 0.06, k = up / (wide / 2), at = (x: number) => (wide / 2 - abs(x)) * k
            c.of(part, small ? 'roof' : 'wall')
            c.plate('lime', [[-wide / 2, 0], [wide / 2, 0], [0, up]], 0.12 - jut, 0.22, 1)
            c.of(part, small ? 'roof' : 'frame')
            const t = small ? 0.12 : 0.2
            for (const s of [-1, 1]) c.beam('oak', [s * (wide / 2 - t * 0.6), 0.02, z], [0, up - t * 0.9, z], t, 0.24)
            c.box('oak', 0, 0.03, z - 0.02, wide, t * 1.1, 0.28)
            if (!small) {
                const y1 = up * 0.36, y2 = up * 0.68, h1 = wide / 2 - y1 / k, h2 = wide / 2 - y2 / k
                c.box('oak', 0, y1, z, h1 * 2 - 0.2, 0.18, 0.22)
                c.box('oak', 0, y2, z, h2 * 2 - 0.1, 0.16, 0.22)
                c.box('oak', 0, window ? (y2 + up) / 2 - 0.1 : up / 2, z, 0.19, window ? up - y2 - 0.1 : up - 0.1, 0.22)
                const n = max(3, round(wide / 1.05))
                for (let j = 1; j < n; j++) { const x = (j / n - 0.5) * wide; if (abs(x) < 0.12) continue; c.box('oak', x, min(y1, at(x)) / 2, z, 0.14, min(y1, at(x)), 0.19) }
                for (const s of [-1, 1]) { c.bent('oak', [s * (h1 - 0.12), y1 + 0.08], [s * 0.62, y2 - 0.06], z, s * 0.16, 0.16, 0.19); c.bent('oak', [s * (h2 - 0.1), y2 + 0.08], [s * 0.08, up - 0.55], z, s * 0.14, 0.13, 0.18) }
                if (window) c.at(0, (y1 + y2) / 2 + 0.02, -jut - 0.1, () => casement(0.82, (y2 - y1) * 0.62, {lights: 2, high: 1}))
            } else if (window) c.box('oak', 0, up * 0.55, z, 0.1, up * 0.7, 0.2)
        }, w.turn)
    }
    /** the carved boards that end a roof, and what stands on its tip */
    function barge(w: Wall, wide: number, up: number, y: number, {small = false} = {}) {
        if (ruin) return
        c.of('roof', 'roof')
        c.at(w.x, y, w.z, () => {
            const t = small ? 0.17 : 0.3, k = up / (wide / 2), len = hypot(wide / 2, up)
            for (const s of [-1, 1]) {
                c.beam('oak', [s * wide / 2, -0.03, 0], [0, up - 0.02, 0], t, 0.09, 0.96)
                // (scallops along its lower edge)
                if (wealth > 0.45) { const n = round(len / (small ? 0.24 : 0.36)); for (let j = 1; j < n; j++) { const f = j / n, x = s * wide / 2 * (1 - f), q = small ? 0.075 : 0.125; c.rod('oak', [x - s * t * 0.5 * k / hypot(1, k), up * f - t * 0.5 / hypot(1, k), -0.045], [x - s * t * 0.5 * k / hypot(1, k), up * f - t * 0.5 / hypot(1, k), 0.045], q, q, 8, 0.94) } }
            }
            c.turned('oak', 0, up - (small ? 0.22 : 0.5), 0, small ? [[0.04, 0], [0.08, 0.1], [0.05, 0.2], [0.05, 0.42], [0.09, 0.48], [0.01, 0.62]] : [[0.05, 0], [0.13, 0.14], [0.08, 0.26], [0.08, 0.85], [0.16, 0.95], [0.12, 1.05], [0.01, 1.4]], 8)
        }, w.turn)
    }

    // ── slates: each its own. A slope from its eave (a, b) up to (d, e); `not` says where none is needed
    function slates(a: P3, b: P3, e: P3, d: P3, {part = 'roof' as Part, wide = 0.36, show = 0.27, not}: {part?: Part, wide?: number, show?: number, not?: (p: Vector3) => boolean} = {}) {
        if (ruin) return
        c.of(part, 'roof')
        const A = new Vector3(...a), B = new Vector3(...b), Dv = new Vector3(...d), E = new Vector3(...e), left = new Vector3().subVectors(Dv, A), right = new Vector3().subVectors(E, B), mid = new Vector3().addVectors(Dv, E).sub(A).sub(B).multiplyScalar(0.5), len = mid.length(), rows = max(1, ceil(len / show)), n = new Vector3().subVectors(B, A).cross(mid).normalize()
        if (n.y < 0) n.negate()
        // (the boards under them)
        const under = n.clone().multiplyScalar(-0.1)
        c.solid('oak', [A, B, E, Dv].flatMap(p => [p.clone().addScaledVector(n, -0.012).toArray() as P3, p.clone().add(under).toArray() as P3]), [[0, 2, 4, 6], [1, 3, 5, 7], [0, 2, 3, 1], [2, 4, 5, 3], [4, 6, 7, 5], [6, 0, 1, 7]], DARK)
        const up = mid.clone().normalize(), p = new Vector3()
        for (let j = 0; j < rows; j++) {
            const f = j / rows, l = A.clone().addScaledVector(left, f), q = B.clone().addScaledVector(right, f), row = new Vector3().subVectors(q, l), long = row.length()
            if (long < 0.08) continue
            const dir = row.clone().divideScalar(long), step = len / rows, shift = (j % 2) * 0.5 + (r() - 0.5) * 0.16, count = max(1, round(long / wide)), w = long / count
            for (let k = 0; k <= count; k++) {
                const x0 = max(0, (k - shift) * w + 0.006), x1 = min(long, (k + 1 - shift) * w - 0.006)
                if (x1 - x0 < 0.05) continue
                p.copy(l).addScaledVector(dir, (x0 + x1) / 2).addScaledVector(up, step * 0.5)
                if (not?.(p) || bad === 2 && r() < 0.13) continue
                // lifted at its foot by the one below, a little uneven
                const lift = 0.055 + r() * 0.022, thick = 0.028, tall = min(step * 1.55, len * (1 - f) + 0.02), drop = r() * 0.035, turn = (r() - 0.5) * 0.02
                const P = (x: number, y: number, h: number) => l.clone().addScaledVector(dir, x + turn * y).addScaledVector(up, y - drop).addScaledVector(n, h).toArray() as P3
                const patch = 0.5 + 0.5 * sin(p.x * 0.9 + p.y * 1.3) * cos(p.z * 0.8 - p.y * 0.7 + seed)
                c.solid(r() < 0.1 + 0.14 * patch ? 'moss' : 'slate', [P(x0, 0, lift), P(x1, 0, lift), P(x1, tall, thick * 0.4), P(x0, tall, thick * 0.4), P(x0 + 0.004, 0, lift - thick), P(x1 - 0.004, 0, lift - thick)], [[0, 1, 2, 3], [0, 1, 5, 4], [1, 2, 5], [0, 3, 4]], (0.8 + r() * 0.36 + (patch - 0.5) * 0.2) * c.dull * 1.06)
            }
        }
    }
    /** half-round tiles along a ridge */
    function ridge(a: P3, b: P3, part: Part = 'roof', size = 0.17) {
        if (ruin) return
        c.of(part, 'roof')
        const n = max(1, round(hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.42)), at = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
        for (let k = 0; k < n; k++) c.rod('slate', at(k / n), at((k + 1.12) / n), size, size * 0.9, 9, c.tone(0.3) * 0.9)
    }

    // ── the foot
    const plinth = (x: number, z: number, w: number, d: number, part: Part = 'base') => { c.of(part, 'base'); c.box('stone', x, foot / 2, z, w + 0.36, foot, d + 0.36, {tone: 0.95, edge: 0.05}); c.box('stone', x, foot - 0.05, z, w + 0.48, 0.13, d + 0.48, {tone: 1.16}) }
    plinth(0, D / 2 - back / 2, W, back)
    plinth(wx, (front + zf) / 2, Ww, Lw)

    // ── the walls
    const S = {back: {x: 0, z: zb, turn: PI}, left: {x: -W / 2, z: D / 2 - back / 2, turn: PI / 2}, right: {x: W / 2, z: D / 2 - back / 2, turn: -PI / 2}} satisfies Record<string, Wall>
    // (the wing and the tower stand before the middle of the front)
    for (const [a, b] of [[-W / 2, tx - T / 2], [wx + Ww / 2, W / 2]]) if (b - a > 0.3) wall({x: (a + b) / 2, z: zf, turn: 0}, b - a)
    await rest()
    wall(S.back, W)
    await rest()
    wall(S.left, back)
    await rest()
    wall(S.right, back)
    await rest()
    gable(S.left, back + proud * 2, rise + proud * pitch, {window: true})
    await rest()
    gable(S.right, back + proud * 2, rise + proud * pitch, {window: true})
    const wingL: Wall = {x: wx - Ww / 2, z: (front + zf) / 2, turn: PI / 2}, wingR: Wall = {x: wx + Ww / 2, z: (front + zf) / 2, turn: -PI / 2}
    await rest()
    wall(wingR, Lw)
    // (the tower hides the back of that one)
    await rest()
    wall(wingL, Lw, {plain: [[Lw / 2 - min(Lw, zf - (tz - T / 2)) - 0.3, 9]]})

    // ── the wing's front: the portal below, the great window over it
    await rest()
    const PW = min(2.5, Ww * 0.46), PH = min(3.05, H - 0.3), deep = 0.75
    c.at(wx, foot, front, () => {
        c.of('wall', 'frame')
        const side = (Ww - PW) / 2, spring = PH - PW / 2
        for (const s of [-1, 1]) if (ruin) c.box('stone', s * (PW + side) / 2, H * 0.2, 0.3, side, H * (0.4 + r() * 0.3), 0.6, {tone: 1}); else c.box('stone', s * (PW + side) / 2, H / 2, 0.3, side, H, 0.6, {tone: 1})
        if (!ruin) {
            const n = 12
            for (let k = 0; k < n; k++) { const x0 = (k / n - 0.5) * PW, x1 = ((k + 1) / n - 0.5) * PW, y = (x: number) => spring + Math.sqrt(max(0, PW * PW / 4 - x * x)); c.plate('stone', [[x0, y(x0)], [x1, y(x1)], [x1, H], [x0, H]], 0.3, 0.6, 1) }
            for (let k = 0; k < Ww * 3; k++) { const x = (r() - 0.5) * (Ww - 0.4); if (abs(x) > PW / 2 + 0.5) c.box('stone', x, 0.2 + r() * (H - 0.7), 0, 0.24 + r() * 0.3, 0.15 + r() * 0.12, 0.09, {tone: c.tone(0.5) * 1.1, edge: 0.03}) }
            // corner stones, long and short
            for (const s of [-1, 1]) for (let k = 0, m = round(H / 0.42); k < m; k++) c.box('stone', s * (Ww / 2 - (k % 2 ? 0.16 : 0.26) + 0.04), (k + 0.5) / m * H, 0.02, k % 2 ? 0.34 : 0.54, H / m - 0.014, 0.18, {tone: c.tone(0.3) * 1.16})
        }
        // the portal: two rings of stones, the way in, the doors
        c.of('door', 'frame')
        if (!ruin) { arch(PW, spring, -0.08, 0.36, 0.3, 13); arch(PW - 0.3, spring, 0.2, 0.17, 0.4, 13) }
        for (const s of [-1, 1]) {
            c.box('stone', s * (PW / 2 + 0.17), spring / 2, -0.07, 0.36, spring, 0.3, {tone: 1.12})
            c.box('stone', s * (PW / 2 + 0.17), 0.2, -0.1, 0.46, 0.4, 0.42, {tone: 1.2})
            c.box('stone', s * (PW / 2 + 0.17), spring - 0.02, -0.1, 0.48, 0.17, 0.42, {tone: 1.24})
            c.box('stone', s * (PW / 2 - 0.08), spring / 2, 0.24, 0.17, spring, 0.44, {tone: 1.02})
        }
        c.box('stone', 0, 0.02, deep / 2, PW, 0.06, deep + 0.3, {tone: 1.1})
        c.of('door', 'done')
        const dw = PW - 0.32
        c.at(0, 0.04, deep - 0.12, () => {
            const leafW = dw / 2, h = (x: number) => spring - 0.04 + Math.sqrt(max(0, dw * dw / 4 - x * x))
            for (const s of [-1, 1]) {
                for (let k = 0; k < 5; k++) { const x0 = s * leafW * k / 5, x1 = s * leafW * (k + 1) / 5; c.plate('paint', [[x0 + s * 0.008, 0], [x1 - s * 0.008, 0], [x1 - s * 0.008, h(x1 * 0.995)], [x0 + s * 0.008, h(x0)]], 0, 0.09, c.tone(0.24)) }
                for (const y of [0.32, spring * 0.52, spring * 0.98]) { c.box('iron', s * leafW * 0.52, y, -0.06, leafW * 0.86, 0.075, 0.03); c.turned('iron', s * leafW * 0.1, y - 0.06, -0.06, [[0.02, 0], [0.065, 0.06], [0.02, 0.12]], 6); for (let k = 0; k < 4; k++) c.box('gold', s * leafW * (0.25 + k * 0.19), y, -0.08, 0.04, 0.04, 0.02, {edge: 0.01}) }
                for (let k = 0; k < 10; k++) { const a = k / 10 * 2 * PI, b = (k + 1) / 10 * 2 * PI; c.beam('gold', [s * 0.16 + 0.085 * cos(a), spring * 0.42 + 0.085 * sin(a), -0.1], [s * 0.16 + 0.085 * cos(b), spring * 0.42 + 0.085 * sin(b), -0.1], 0.024) }
            }
            c.box('oak', 0, spring * 0.7, -0.055, 0.07, spring * 1.5, 0.05)
        })
    })
    /** a crown: a ring and its points */
    function crown(x: number, y: number, z: number, R: number) {
        const n = 8, P = (t: number, h: number, q = R): P3 => [x + q * cos(t), y + h, z + q * sin(t)], w = R * 0.16
        for (let k = 0; k < n; k++) {
            const a = k / n * 2 * PI, b = (k + 1) / n * 2 * PI, m = (a + b) / 2
            // its band, and a point on each side of it with a ball on top
            c.solid('gold', [P(a, 0), P(b, 0), P(b, R * 0.42), P(a, R * 0.42), P(a, 0, R - w), P(b, 0, R - w), P(b, R * 0.42, R - w), P(a, R * 0.42, R - w)], PRISM4, 1)
            c.solid('gold', [P(a, R * 0.4), P(b, R * 0.4), P(m, R * 1.15, R * 1.06), P(a, R * 0.4, R - w), P(b, R * 0.4, R - w), P(m, R * 1.15, R * 1.06 - w)], [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], 1.06)
            c.turned('gold', ...P(m, R * 1.1, R), [[0.004, 0], [R * 0.12, R * 0.11], [0.004, R * 0.22]], 6, 1.1)
        }
    }
    await rest()
    if (framed && !ruin) {
        const high = top - foot - H, z = front - out
        c.at(wx, foot + H, 0, () => {
            c.of('wall', 'wall')
            c.box('lime', 0, high / 2, front + 0.2 - out, Ww - 0.1, high, 0.34, {tone: 1, edge: 0})
            c.of('wall', 'frame')
            const n = max(1, floors - 1), Y = high / n
            for (let j = 0; j <= n; j++) c.box('oak', 0, j * Y + (j === 0 ? 0.13 : j === n ? -0.13 : 0), z - 0.1, Ww + 0.12, j ? 0.24 : 0.32, 0.36, {tone: 0.95})
            for (const s of [-1, 1]) { c.box('oak', s * (Ww / 2 - 0.08), high / 2, z - 0.07, 0.32, high, 0.32); c.bent('oak', [s * (Ww / 2 - 0.2), Y * 0.86], [s * (Ww / 2 - 1.05), 0.26], z - 0.05, -s * 0.14, 0.19, 0.2) }
            // brackets that carry it over the portal's wall
            for (const x of [-Ww / 2 + 0.2, -PW / 2 - 0.42, PW / 2 + 0.42, Ww / 2 - 0.2]) c.at(x, 0, front, () => { c.box('oak', 0, -0.52, -0.08, 0.22, 1.0, 0.18); c.at(0, 0, 0, () => c.bent('oak', [0.02, -1.0], [out + 0.14, -0.08], 0, 0.2, 0.17, 0.18), PI / 2); c.turned('oak', 0, -1.2, -0.08, [[0.03, 0], [0.12, 0.1], [0.07, 0.2]], 8) })
            for (let k = 0, m = round(Ww / 0.55); k <= m; k++) c.box('oak', (k / m - 0.5) * (Ww - 0.24), -0.09, front - out / 2 - 0.08, 0.15, 0.18, out + 0.3, {tone: 0.86})
            for (let j = 0; j < n; j++) {
                const gw = min(3.1, Ww * 0.54), gh = min(1.9, Y * 0.55)
                for (let k = 0; k < 2; k++) for (const s of [-1, 1]) c.box('oak', s * (gw / 2 + 0.3 + k * 0.42), Y * (j + 0.5), z - 0.05, 0.13, Y, 0.18)
                c.at(0, Y * (j + 0.53), z - 0.34, () => {
                    // a bay that stands out on brackets, under a small roof of its own
                    c.of('window', 'done')
                    c.box('oak', 0, -gh / 2 - 0.36, 0.12, gw + 0.34, 0.34, 0.5, {tone: 0.95})
                    for (const s of [-1, 1]) { c.box('Glass', s * (gw / 2 + 0.08), 0, 0.14, 0.03, gh, 0.34, {edge: 0}); c.box('oak', s * (gw / 2 + 0.1), 0, 0.01, 0.17, gh + 0.4, 0.17); c.at(s * gw * 0.36, 0, 0, () => c.bent('oak', [-0.2, -gh / 2 - 0.95], [0.2, -gh / 2 - 0.52], 0, 0.18, 0.13, 0.16), PI / 2) }
                    casement(gw, gh, {lights: 5, high: 2, flowersOn: wealth > 0.3})
                    c.of('window', 'done')
                    for (let k = 0; k < 4; k++) c.box('slate', 0, gh / 2 + 0.24 + k * 0.075, 0.02 + k * 0.08, gw + 0.62 - k * 0.1, 0.05, 0.34, {rx: 0.42, tone: c.tone(0.26)})
                })
                if (wealth > 0.3) boxPlants({x: wx, z: z - 0.34, turn: 0, y: foot + H + Y * (j + 0.53)}, 0, -gh / 2 - 0.15, -0.38, gw + 0.1)
            }
        })
    }
    await rest()
    if (!ruin) {
        gable({x: wx, z: front, turn: 0}, Ww + proud * 2, wingRise + proud * pitch, {jut: out, window: true})
        // the arms of the place in the gable, the crown on them
        if (wealth >= 0.3) c.at(wx, top + wingRise * 0.2, front - out - 0.24, () => {
            c.of('wall', 'done')
            const arms = (k: number): [number, number][] => [[-0.36 * k, 0.36 * k], [-0.36 * k, -0.05], [-0.2 * k, -0.36 * k], [0, -0.5 * k], [0.2 * k, -0.36 * k], [0.36 * k, -0.05], [0.36 * k, 0.36 * k]]
            c.plate('gold', arms(1.14), 0.03, 0.08, 1)
            c.plate('cloth', arms(1), -0.02, 0.08, 1)
            crown(0, -0.16, -0.02, 0.17)
        })
        // banners at both sides of the portal
        if (wealth > 0.25) for (const s of [-1, 1]) c.at(wx + s * (Ww / 2 - 0.52), foot + H - 0.42, front - out - 0.24, () => { c.of('door', 'done'); c.rod('iron', [-0.36, 0, 0], [0.36, 0, 0], 0.025); for (const q of [-1, 1]) c.turned('gold', q * 0.38, -0.05, 0, [[0.01, 0], [0.05, 0.05], [0.01, 0.1]], 6); const n = 8, L = min(2.0, H * 0.55); for (let k = 0; k < n; k++) { const x0 = (k / n - 0.5) * 0.62, x1 = ((k + 1) / n - 0.5) * 0.62, w = (x: number) => 0.035 * sin(x * 13 + s), end = (x: number) => -L + 0.3 * (1 - abs(x) / 0.31); for (const [y0, y1, m] of [[0, 1, 'cloth']] as [number, number, string][]) c.solid(m, [[x0, y0 - 0.02, w(x0)], [x1, y0 - 0.02, w(x1)], [x1, end(x1) * y1, w(x1) * 2.4 - 0.05], [x0, end(x0) * y1, w(x0) * 2.4 - 0.05], [x0, y0 - 0.02, w(x0) + 0.012], [x1, y0 - 0.02, w(x1) + 0.012], [x1, end(x1) * y1, w(x1) * 2.4 - 0.038], [x0, end(x0) * y1, w(x0) * 2.4 - 0.038]], PRISM4, 0.94 + 0.16 * (k % 2)) } c.at(0, -L * 0.4, -0.06, () => crown(0, 0, 0, 0.13)) })
    }
    await rest()
    // steps to the portal, a lantern and a tub at each side
    c.of('door', 'base')
    for (let k = 0; k < 3; k++) { const h = foot * (3 - k) / 3, n = 5; for (let j = 0; j < n; j++) c.box('stone', wx + ((j + 0.5) / n - 0.5) * (PW + 0.9 + k * 0.5), h / 2 - 0.01, front - 0.34 - k * 0.34, (PW + 0.9 + k * 0.5) / n - 0.012, h, 0.36, {tone: c.tone(0.2) * 1.12, edge: 0.03}) }
    c.of('door', 'done')
    if (!ruin) for (const s of [-1, 1]) {
        const x = wx + s * (PW / 2 + 0.78)
        c.at(x, foot + 2.05, front - 0.3, () => { c.beam('iron', [0, 0.3, 0.28], [0, 0.3, -0.06], 0.045); c.bent('iron', [-0.02, 0.0], [0.02, 0.28], 0.14, 0.4, 0.03, 0.03); c.box('glow', 0, 0.02, -0.02, 0.17, 0.27, 0.17, {edge: 0.01, tone: 1}); for (const a of [-1, 1]) for (const b of [-1, 1]) c.box('iron', a * 0.095, 0.02, -0.02 + b * 0.095, 0.025, 0.32, 0.025, {edge: 0}); c.rod('iron', [0, 0.17, -0.02], [0, 0.32, -0.02], 0.17, 0.02, 4); c.box('iron', 0, -0.14, -0.02, 0.23, 0.035, 0.23, {edge: 0}) })
        const px = wx + s * (PW / 2 + 1.12), pz = front - 0.62
        c.turned('oak', px, 0, pz, [[0.27, 0], [0.33, 0.24], [0.34, 0.5]], 12, 0.96)
        for (const y of [0.1, 0.38]) c.turned('iron', px, y, pz, [[0.335, 0], [0.35, 0.05]], 12)
        green('flowering', px, 0.42, pz, 0.36)
    }
    // the board with the news of the place
    if (!ruin && W / 2 - wx - Ww / 2 > 2) c.at(wx + Ww / 2 + 1.45, 0, zf - 1.5, () => {
        c.of('door', 'done')
        for (const s of [-1, 1]) c.box('oak', s * 0.62, 0.95, 0, 0.12, 1.9, 0.12)
        for (let k = 0; k < 4; k++) c.box('oak', 0, 0.93 + k * 0.2, 0, 1.16, 0.185, 0.05)
        for (const s of [-1, 1]) for (let k = 0; k < 3; k++) c.box('slate', 0, 2.02 - k * 0.05, s * (0.05 + k * 0.1), 1.6, 0.035, 0.16, {rx: s * 0.5, tone: c.tone(0.24)})
        for (const [x, y, w, h, t] of [[-0.34, 1.35, 0.3, 0.38, 0.06], [0.05, 1.42, 0.26, 0.24, -0.05], [0.38, 1.28, 0.28, 0.4, 0.03], [0.04, 1.08, 0.32, 0.2, 0.08]]) { c.box('lime', x, y, -0.036, w, h, 0.012, {rz: t, edge: 0, tone: 1.1}); c.box('gold', x, y + h * 0.4, -0.046, 0.03, 0.03, 0.02, {edge: 0}) }
    }, -0.16)

    // ── the roofs. The wing's runs into the range's; no slate lies inside the other, or in the tower
    const rx0 = W / 2 + 0.42, zr = D / 2 - back / 2, drop = over * pitch, sz = back / 2 + over
    const inTower = (p: Vector3) => abs(p.x - tx) < T / 2 - 0.05 && abs(p.z - tz) < T / 2 - 0.05
    const wingTop = (x: number) => cap + wingRise - abs(x - wx) * pitch, rangeTop = (z: number) => cap + rise - abs(z - zr) * pitch
    await rest()
    slates([-rx0, cap - drop, zr - sz], [rx0, cap - drop, zr - sz], [rx0, cap + rise, zr], [-rx0, cap + rise, zr], {not: p => inTower(p) || p.y < wingTop(p.x) - 0.04 && abs(p.x - wx) < Ww / 2 + over})
    await rest()
    slates([rx0, cap - drop, zr + sz], [-rx0, cap - drop, zr + sz], [-rx0, cap + rise, zr], [rx0, cap + rise, zr])
    await rest()
    ridge([-rx0, cap + rise + 0.05, zr], [rx0, cap + rise + 0.05, zr])
    const wz = front - out - 0.5, ww = Ww / 2 + over, meet = zr
    for (const s of [-1, 1]) { await rest(); slates([wx + s * ww, cap - drop, wz], [wx + s * ww, cap - drop, meet], [wx, cap + wingRise, meet], [wx, cap + wingRise, wz], {not: p => inTower(p) || p.y < rangeTop(p.z) - 0.04}) }
    await rest()
    ridge([wx, cap + wingRise + 0.05, wz], [wx, cap + wingRise + 0.05, zr - (rise - wingRise) / pitch + 0.2])
    await rest()
    for (const s of [-1, 1]) barge({x: s * (rx0 - 0.02), z: zr, turn: s * -PI / 2}, sz * 2, rise + drop, cap - drop)
    barge({x: wx, z: wz + 0.02, turn: 0}, ww * 2, wingRise + drop, cap - drop)
    await rest()
    // rafters' ends under the eaves
    if (!ruin) { c.of('roof', 'frame'); for (const s of [-1, 1]) for (let k = 0, n = round(W / 0.62); k <= n; k++) { const x = (k / n - 0.5) * W; if (s < 0 && x > tx - T / 2 && x < wx + Ww / 2 + 0.1) continue; c.box('oak', x, cap - drop * 0.42 - 0.24, zr + s * (back / 2 + over * 0.42), 0.12, 0.15, over * 1.2, {rx: s * atan2(pitch, 1), tone: 0.84}) } }

    await rest()
    // ── small windows in the roof
    const dormer = (x: number, s: number) => {
        if (ruin) return
        const dw = 1.32, y = cap + rise * 0.2, dz = zr + s * (back / 2 - rise * 0.2 / pitch), h = 1.12, up = dw / 2 * 1.15, deepD = (h + up) / pitch + 0.2, w: Wall = {x, z: dz, turn: s < 0 ? 0 : PI, y}
        c.at(x, y, dz, () => {
            c.of('roof', 'roof')
            c.box('lime', 0, h / 2, deepD / 2 + 0.06, dw - 0.08, h, deepD, {tone: 1, edge: 0})
            c.of('roof', 'roof')
            for (const q of [-1, 1]) { c.box('oak', q * (dw / 2 - 0.06), h / 2, 0, 0.15, h, 0.2); c.box('oak', q * (dw / 2 - 0.02), h - 0.05, deepD / 2, 0.12, 0.13, deepD) }
            c.box('oak', 0, 0.03, -0.03, dw + 0.12, 0.15, 0.24)
            c.box('oak', 0, h, 0, dw + 0.06, 0.13, 0.2)
            c.at(0, h * 0.54, -0.02, () => casement(dw * 0.52, h * 0.56, {lights: 2, high: 1}))
        }, w.turn)
        gable({...w, y: undefined}, dw + 0.04, up, {small: true, window: true, y: y + h, part: 'roof'})
        const e = dw / 2 + 0.2, low = up + 0.2 * 1.15, f = s < 0 ? 1 : -1
        for (const q of [-1, 1]) slates([x + q * e, y + h + up - low, dz - f * 0.28], [x + q * e, y + h + up - low, dz + f * deepD], [x, y + h + up, dz + f * deepD], [x, y + h + up, dz - f * 0.28], {wide: 0.27, show: 0.2, not: p => p.y < rangeTop(p.z) - 0.05})
        ridge([x, y + h + up + 0.03, dz - f * 0.28], [x, y + h + up + 0.03, dz + f * (up + h) / pitch], 'roof', 0.1)
        barge({x, z: dz - f * 0.27, turn: w.turn}, e * 2, low, y + h + up - low, {small: true})
    }
    const freeL = [-W / 2 + 0.9, tx - T / 2 - 0.5], freeR = [wx + Ww / 2 + over + 0.3, W / 2 - 0.9]
    for (const [a, b] of [freeL, freeR]) if (b - a > 1.3) { const n = max(1, Math.floor((b - a) / 2.2)); for (let k = 0; k < n; k++) { await rest(); dormer(a + (b - a) * (k + 0.5) / n, -1) } }
    for (let k = 0, n = max(1, round(W / 4.4)); k < n; k++) { await rest(); dormer(((k + 0.5) / n - 0.5) * (W - 1.6), 1) }

    await rest()
    // ── chimneys: one up the left gable, broad below; one through the ridge
    const stack = (x: number, z: number, from: number, to: number, w: number, d: number) => {
        if (ruin) return
        c.of('chimney', 'roof')
        c.box('brick', x, (from + to) / 2, z, w, to - from, d, {tone: 1})
        for (let y = from + 0.4; y < to - 0.5; y += 0.55 + r() * 0.5) c.box('brick', x + (r() - 0.5) * w * 0.5, y, z + (r() < 0.5 ? -1 : 1) * d / 2, 0.24, 0.09, 0.05, {tone: c.tone(0.5) * 1.1})
        for (const [y, e] of [[to - 0.42, 0.1], [to - 0.28, 0.2], [to - 0.14, 0.3]]) c.box('brick', x, y, z, w + e, 0.12, d + e, {tone: c.tone(0.2)})
        c.box('stone', x, to, z, w + 0.36, 0.12, d + 0.36, {tone: 1.15})
        for (const s of [-1, 1]) c.turned('brick', x + (w > d ? s * w * 0.24 : 0), to + 0.05, z + (w > d ? 0 : s * d * 0.24), [[0.17, 0], [0.13, 0.12], [0.12, 0.5], [0.17, 0.56], [0.16, 0.66]], 10, c.tone(0.2) * 1.05)
    }
    const cz = zr + back * 0.02
    if (!ruin) {
        c.of('chimney', 'wall')
        c.box('stone', -W / 2 - 0.42, (top * 0.62) / 2, cz, 0.9, top * 0.62, 2.1, {tone: 1, edge: 0.05})
        c.at(-W / 2 - 0.42, top * 0.62, cz, () => { const P: P3[] = []; for (const [y, k] of [[0, 1], [0.8, 0.62]]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push([a * 0.45, y, b * 1.05 * k]); c.solid('stone', P, PRISM4, 1.08); c.box('stone', 0, 0.02, 0, 1.04, 0.12, 2.24, {tone: 1.2}) })
        stack(-W / 2 - 0.42, cz, top * 0.62 + 0.78, top + rise + 1.35, 0.8, 1.26)
        stack(W * 0.34, zr + 0.35, top + rise - 1.3, top + rise + 1.25, 1.25, 0.72)
    }

    await rest()
    // ── the tower: stone up to the eaves, the clock, the bell under its arches, a high roof
    const shaft = max(top + 1.1, top + wingRise * 0.42), clock = 2.25, bell = 2.15, spire = T * 1.75
    plinth(tx, tz, T, T, 'tower')
    if (ruin) { c.of('tower', 'wall'); for (let k = 0; k < 12; k++) { const a = Math.floor(k / 3), q = (k % 3 - 1) * T / 3, h = 2.5 + r() * 3; c.box('stone', tx + (a % 2 ? (a === 1 ? 1 : -1) * (T / 2 - 0.2) : q), h / 2, tz + (a % 2 ? q : (a ? 1 : -1) * (T / 2 - 0.2)), a % 2 ? 0.4 : T / 3, h, a % 2 ? T / 3 : 0.4) } } else {
        c.of('tower', 'frame')
        c.box('stone', tx, (foot + shaft) / 2, tz, T, shaft - foot, T, {tone: 1})
        for (let y = foot + 0.23, k = 0; y < shaft - 0.2; y += 0.44, k++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const long = k % 2 === (a * b > 0 ? 0 : 1); c.box('stone', tx + a * (T / 2 - (long ? 0.27 : 0.15) + 0.05), y, tz + b * (T / 2 - (long ? 0.15 : 0.27) + 0.05), long ? 0.6 : 0.36, 0.42, long ? 0.36 : 0.6, {tone: c.tone(0.3) * 1.16}) }
        for (const y of [foot + H, shaft]) { c.box('stone', tx, y, tz, T + 0.34, 0.2, T + 0.34, {tone: 1.2, edge: 0.04}); c.box('stone', tx, y - 0.15, tz, T + 0.18, 0.14, T + 0.18, {tone: 1.05}) }
        const face = (f: (k: number) => void) => { for (let k = 0; k < 4; k++) c.at(tx, 0, tz, () => f(k), k * PI / 2) }
        face(k => c.at(0, 0, -T / 2, () => {
            c.of('tower', 'frame')
            for (let q = 0; q < T * shaft * 0.35; q++) c.box('stone', (r() - 0.5) * (T - 1.3), foot + 0.3 + r() * (shaft - foot - 0.8), 0, 0.24 + r() * 0.28, 0.15 + r() * 0.1, 0.09, {tone: c.tone(0.5) * 1.1, edge: 0.03})
            // slits on the way up
            if (k === 0) for (const y of [foot + 1.35, foot + H + 1.2, foot + H * 1.75]) if (y < shaft - 1.2) { c.of('tower', 'done'); c.box('Glass', 0, y + 0.35, -0.02, 0.26, 1.0, 0.05, {edge: 0}); c.of('tower', 'frame'); for (const s of [-1, 1]) for (let q = 0; q < 3; q++) c.box('stone', s * (0.13 + (q % 2 ? 0.1 : 0.15)), y + 0.02 + q * 0.33, -0.05, q % 2 ? 0.2 : 0.3, 0.32, 0.16, {tone: 1.18}); c.box('stone', 0, y + 0.98, -0.05, 0.62, 0.22, 0.18, {tone: 1.22}); c.box('stone', 0, y - 0.24, -0.08, 0.62, 0.13, 0.26, {tone: 1.22}) }
        }))
        // the clock's storey, framed, standing out a little
        const e = T / 2 + 0.2
        c.of('tower', 'wall')
        c.box('lime', tx, shaft + clock / 2, tz, T + 0.26, clock, T + 0.26, {tone: 1, edge: 0})
        face(() => {
            c.of('tower', 'frame')
            for (const s of [-1, 1]) { c.box('oak', s * (e - 0.09), shaft + clock / 2, -e + 0.03, 0.27, clock, 0.27); c.at(s * T * 0.3, shaft, -T / 2, () => c.bent('oak', [0.0, -0.72], [0.28, -0.06], 0, 0.2, 0.15, 0.17), PI / 2); for (const q of [-1, 1]) c.bent('oak', [s * (e - 0.24), shaft + clock / 2 + q * (clock / 2 - 0.16)], [s * 0.72, shaft + clock / 2 + q * 0.62], -e, q * s * 0.12, 0.14, 0.17) }
            for (const y of [0.12, clock - 0.12]) c.box('oak', 0, shaft + y, -e, T + 0.5, 0.25, 0.3, {tone: 0.95})
            c.of('tower', 'done')
            c.at(0, shaft + clock / 2, -e - 0.08, () => {
                const R = 0.8, n = 28
                for (let k = 0; k < n; k++) { const a = k / n * 2 * PI, b = (k + 1.04) / n * 2 * PI, P = (t: number, q: number): [number, number] => [q * cos(t), q * sin(t)]; c.plate('gold', [P(a, R), P(b, R), P(b, R + 0.12), P(a, R + 0.12)], -0.03, 0.14, 1); c.plate('lime', [[0, 0], P(a, R), P(b, R)], 0, 0.1, 1.12) }
                for (let k = 0; k < 12; k++) { const a = k / 12 * 2 * PI, q = k % 3 ? 0.1 : 0.17; c.at(0, 0, -0.06, () => c.box('iron', 0, R - 0.05 - q / 2, 0, k % 3 ? 0.035 : 0.055, q, 0.02, {edge: 0, tone: 1}), 0, 0, a) }
                for (const [a, l, w] of [[-0.95, 0.66, 0.05], [0.95 + PI / 6, 0.44, 0.07]]) c.at(0, 0, -0.08, () => { c.plate('iron', [[-w, 0], [w, 0], [w * 0.6, l * 0.8], [0, l], [-w * 0.6, l * 0.8]], 0, 0.02, 1); c.plate('iron', [[-w * 0.7, 0], [w * 0.7, 0], [w, -0.16], [-w, -0.16]], 0, 0.02, 1) }, 0, 0, a)
                c.turned('gold', 0, -0.05, -0.1, [[0.02, 0], [0.06, 0.05], [0.02, 0.1]], 8)
            })
        })
        // where the bell hangs: open arches, a rail, a floor
        const y0 = shaft + clock, b2 = T / 2 + 0.02
        c.of('tower', 'frame')
        c.box('oak', tx, y0 + 0.06, tz, T + 0.62, 0.2, T + 0.62, {tone: 0.95})
        face(() => {
            for (const s of [-1, 1]) c.box('oak', s * (b2 - 0.12), y0 + bell / 2, -b2 + 0.12, 0.28, bell, 0.28)
            c.box('oak', 0, y0 + bell / 2, -b2 + 0.12, 0.17, bell, 0.19)
            for (const s of [-1, 1]) { for (const q of [-1, 1]) c.bent('oak', [s * b2 / 2 + q * (b2 / 2 - 0.16), y0 + bell * 0.55], [s * b2 / 2, y0 + bell - 0.22], -b2 + 0.12, q * 0.2, 0.13, 0.16) }
            for (const y of [0.42, 0.86]) c.box('oak', 0, y0 + y, -b2 + 0.1, b2 * 2 - 0.3, 0.09, 0.11)
            for (let k = 1; k < 12; k++) c.turned('oak', (k / 12 - 0.5) * (b2 * 2 - 0.3), y0 + 0.46, -b2 + 0.1, [[0.02, 0], [0.045, 0.1], [0.02, 0.2], [0.045, 0.3], [0.02, 0.38]], 6)
            c.box('oak', 0, y0 + bell - 0.08, -b2 + 0.12, T + 0.2, 0.24, 0.3, {tone: 0.95})
        })
        c.of('tower', 'done')
        c.box('oak', tx, y0 + bell - 0.28, tz, T - 0.3, 0.2, 0.2)
        c.turned('gold', tx, y0 + bell - 1.42, tz, [[0.62, 0], [0.56, 0.1], [0.42, 0.34], [0.35, 0.66], [0.27, 0.86], [0.08, 0.98], [0.07, 1.08]], 16, 0.94)
        c.turned('iron', tx, y0 + bell - 1.55, tz, [[0.02, 0], [0.1, 0.1], [0.03, 0.2]], 8)
        // its roof: flared at the foot, each side a triangle of slates
        const Y = y0 + bell + 0.06, flare = T / 2 + 0.62, waist = T / 2 * 0.72, yw = Y + spire * 0.24, tip = Y + spire
        c.of('tower', 'roof')
        c.solid('oak', [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [[tx + a * (flare - 0.05), Y - 0.03, tz + b * (flare - 0.05)], [tx + a * waist * 0.96, yw - 0.06, tz + b * waist * 0.96]] as P3[]), [[0, 2, 4, 6], [1, 3, 5, 7], [0, 2, 3, 1], [2, 4, 5, 3], [4, 6, 7, 5], [6, 0, 1, 7]], DARK)
        const rot = (k: number, x: number, z: number): [number, number] => { const a = k * PI / 2; return [tx + cos(a) * x + sin(a) * z, tz - sin(a) * x + cos(a) * z] }
        for (let k = 0; k < 4; k++) {
            await rest()
            const P = (x: number, y: number, z: number): P3 => { const [a, b] = rot(k, x, z); return [a, y, b] }
            slates(P(-flare, Y, -flare), P(flare, Y, -flare), P(waist, yw, -waist), P(-waist, yw, -waist), {part: 'tower', wide: 0.29, show: 0.21})
            slates(P(-waist, yw, -waist), P(waist, yw, -waist), P(0.03, tip, -0.03), P(-0.03, tip, -0.03), {part: 'tower', wide: 0.27, show: 0.22})
            ridge(P(-flare, Y + 0.04, -flare), P(-waist, yw + 0.04, -waist), 'tower', 0.09)
            ridge(P(-waist, yw + 0.04, -waist), P(-0.02, tip, -0.02), 'tower', 0.085)
        }
        // the crown on its tip, and the cock that turns with the wind
        c.of('tower', 'done')
        c.turned('gold', tx, tip - 0.12, tz, [[0.06, 0], [0.2, 0.16], [0.2, 0.26], [0.05, 0.42], [0.035, 1.25]], 12)
        crown(tx, tip + 0.36, tz, 0.26)
        c.at(tx, tip + 1.18, tz, () => { c.beam('gold', [-0.45, 0, 0], [0.45, 0, 0], 0.035); c.plate('gold', [[0.4, 0.09], [0.62, 0], [0.4, -0.09]], 0, 0.03, 1); c.plate('gold', [[-0.3, 0.12], [0.1, 0.1], [0.26, 0.26], [0.2, 0.42], [0.08, 0.3], [-0.12, 0.26]], 0, 0.05, 1); c.plate('gold', [[-0.12, 0.2], [-0.3, 0.12], [-0.46, 0.32], [-0.4, 0.5], [-0.24, 0.42]], 0, 0.04, 1.05); c.plate('gold', [[0.24, 0.36], [0.36, 0.33], [0.25, 0.29]], 0, 0.03, 1); c.plate('paint', [[0.12, 0.4], [0.22, 0.42], [0.22, 0.52], [0.16, 0.47], [0.11, 0.5]], 0, 0.035, 1) }, 0.7)
    }

    await rest()
    // ── what grows on it: more the older it is
    const old = min(1, 0.45 + like.age / 300)
    const ivy = (x: number, z: number, nx: number, nz: number, high: number) => {
        // (a stem: up the wall by leaps of a leaf's length, straying, with gaps; now and then a branch to the side)
        let a = 0
        const leaf_ = (b: number, y: number, size: number) => green('round', x + abs(nz) * b - nx * 0.03, y, z + abs(nx) * b - nz * 0.03, size)
        for (let y = 0.12; y < high; y += 0.17 + r() * 0.1) {
            a += (r() - 0.5) * 0.3
            if (r() < 0.12 && y > 0.6) continue
            leaf_(a, y, 0.21 * (1 - 0.5 * y / high) + r() * 0.06)
            if (r() < 0.16) for (let k = 1, d = r() < 0.5 ? -1 : 1; k < 4; k++) leaf_(a + d * k * 0.2, y + k * 0.05 + r() * 0.06, 0.15 - k * 0.02)
        }
    }
    for (let k = 0, n = round(5 * old); k < n; k++) { await rest(); ivy(W / 2 - 0.2 - k * 0.42, zf - 0.08, 0, -1, top * (0.7 - k * 0.13) * (0.7 + r() * 0.5)); await rest(); if (k < n - 1) ivy(W / 2 + 0.08, zf + 0.25 + k * 0.42, 1, 0, top * (0.6 - k * 0.14) * (0.7 + r() * 0.5)) }
    await rest()
    for (const x of [-W / 2 + 0.6, W / 2 - 2.4]) green('flowering', x, 0, zf - 0.75, 0.42 + r() * 0.12)

    const cloth = paint('Hall cloth ' + like.player, {kind: KIND.painted, accent: like.player}, true)
    const extra: Record<string, () => Material> = {gold, glow, moss, cloth: () => cloth}
    await rest()
    const parts = await c.parts(name => extra[name]?.() ?? mats.get(name) ?? mats.get('oak')!, rest), whole = new Object3D()
    await rest()
    const plants = new Object3D()
    if (leaf.triangles) {
        const near = leaf.mesh('Leaves', leaves())
        await rest()
        const few = lighter(leaf.raw)
        await rest()
        plants.add(leafyOf(near, few.mesh('Leaves', leaves())))
        await rest()
    }
    if (flowers.triangles) plants.add(flowers.mesh('Blossoms', blooms(), false))
    for (const o of Object.values(parts)) whole.add(o)
    whole.add(plants)
    return {whole, parts}
}
