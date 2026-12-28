import {BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Mesh, Object3D, OctahedronGeometry, Quaternion, Vector3} from 'threepipe'
import {block} from '../field/block.js'
import {bush, leafy, random, Tris} from '../looklab/plants.js'
import {KIND} from '../looklab/style.js'
import {berry, group, joined, leaves, paint} from './general.js'

// How stone, ore and berries lie in nature (NATURE.md). There are few pieces: a broken block, a round stone, a column, a crystal, a
// tuft. What differs is the rule by which they lie: that is a formation. Its shape says how it came about, its colour what it gives:
// grey is stone, a warm vein in it is ore. Each reaches no farther than a pile did, so all else of the game stays as it was.

export type Form = keyof typeof STONE | keyof typeof ORE | keyof typeof BERRY
type R = () => number
const HOST = '#aaa3a8', DARK = '#6d6a78', PALE = '#cbbfae', VEIN = '#d2a05a', RUST = '#b57a52', SHINE = '#ffd055', MOSS = new Color('#6f9a3a')

/** pieces put together: all of one material, each with a colour of its own */
export class Rocks {
    private _all: Mesh[] = []
    /** the next piece is always this one, whatever else is there (painted.ts) */
    next: number | null = null
    constructor(readonly r: R, private _seed: number) {}
    private _put(g: BufferGeometry, colour: string, at: number[], size: number[], turn: number[], moss = 0) {
        const c = new Color(colour), p = g.attributes.position.count, was = g.attributes.color, m = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(turn[0] ?? 0, turn[1] ?? 0, turn[2] ?? 0, 'YXZ')), new Vector3(...size)), out = new Float32Array(p * 3)
        g.applyMatrix4(m)
        for (let k = 0; k < p; k++) {
            const tone = was ? was.getX(k) : 1, up = moss * Math.max(0, Math.min(1, (g.attributes.normal.getY(k) - 0.55) / 0.3)), one = c.clone().multiplyScalar(tone).lerp(MOSS, up)
            out.set([one.r, one.g, one.b], k * 3)
        }
        g.setAttribute('color', new Float32BufferAttribute(out, 3))
        this._all.push(new Mesh(g, stuff()))
    }
    /** a broken block: its middle, its width, height and depth, turned */
    block(at: number[], size: number[], turn: number[] = [], colour = HOST, moss = 0) { this._put(block(this.next ?? 701 + this._seed * 31 + this._all.length * 13), colour, at, size, turn, moss) }
    /** a slab of a bed: flat above, its sides broken off straight, its upper edge worn */
    slab(at: number[], size: number[], turn: number[] = [], colour = HOST, moss = 0) {
        const r = random((this.next ?? this._all.length) * 7 + 5), n = 9, p: number[] = [], nn: number[] = [], c: number[] = [], V = (x: number, y: number, z: number) => new Vector3(x, y, z), out = Array.from({length: n}, (_, k) => { const a = (k + 0.25 + r() * 0.5) / n * TAU, x = Math.cos(a), z = Math.sin(a), m = Math.max(Math.abs(x), Math.abs(z)) ** 0.8, q = 0.5 * (0.9 + r() * 0.14); return [x / m * q, z / m * q] })
        const face = (tone: number, ...v: Vector3[]) => { const f = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(); for (let k = 1; k + 1 < v.length; k++) for (const w of [v[0], v[k], v[k + 1]]) { p.push(w.x, w.y, w.z); nn.push(f.x, f.y, f.z); c.push(tone, tone, tone) } }
        const inner = out.map(([x, z]) => { const q = 1 - 0.07 - r() * 0.06; return V(x * q, 0.5 - r() * 0.05, z * q) })
        face(1.04, ...[...inner].reverse())
        out.forEach(([x, z], k) => { const [x2, z2] = out[(k + 1) % n], e = 0.3 + 0.06 * Math.sin(k * 2.1), e2 = 0.3 + 0.06 * Math.sin((k + 1) % n * 2.1), t = 0.86 + r() * 0.2; face(1.2, V(x, e, z), inner[k], inner[(k + 1) % n], V(x2, e2, z2)); face(t, V(x * 1.02, -0.5, z * 1.02), V(x, e, z), V(x2, e2, z2), V(x2 * 1.02, -0.5, z2 * 1.02)) })
        const g = new BufferGeometry()
        for (const [k, a] of [['position', p], ['normal', nn], ['color', c]] as const) g.setAttribute(k, new Float32BufferAttribute(a, 3))
        this._put(g, colour, at, size, turn, moss)
    }
    /** a stone that water or ice has rounded; `square`: a block whose corners the weather took (1: a ball) */
    round(at: number[], size: number[], turn: number[] = [], colour = HOST, moss = 0, square = 1) {
        const g = new IcosahedronGeometry(0.5, 3), p = g.attributes.position, a = this.r() * 6, b = this.r() * 6
        for (let k = 0; k < p.count; k++) { const v = new Vector3().fromBufferAttribute(p, k), q = 1 + 0.09 * Math.sin(v.x * 5 + a) + 0.08 * Math.sin(v.z * 6 + b) + 0.05 * Math.sin(v.y * 9 + a + b); p.setXYZ(k, v.x * q, v.y * q, v.z * q) }
        // (its normals are those of the ball: soft, as a round stone's are)
        if (square < 1) {
            const e = (v: number) => Math.sign(v) * Math.abs(v * 2) ** square / 2, n = g.attributes.normal, w = 2 / square - 1
            for (let k = 0; k < p.count; k++) {
                const x = p.getX(k), y = p.getY(k), z = p.getZ(k), v = new Vector3(Math.sign(x) * Math.abs(x * 2) ** (square * w), Math.sign(y) * Math.abs(y * 2) ** (square * w), Math.sign(z) * Math.abs(z * 2) ** (square * w)).normalize()
                p.setXYZ(k, e(x), e(y), e(z))
                n.setXYZ(k, v.x, v.y, v.z)
            }
        }
        g.deleteAttribute('uv')
        this._put(g, colour, at, size, turn, moss)
    }
    /** a column with six sides: its foot, how thick, how high */
    column(at: number[], thick: number, high: number, turn: number[] = [], colour = DARK) {
        const g = new CylinderGeometry(thick * 0.48, thick * 0.5, high, 6).toNonIndexed().translate(0, high / 2, 0)
        g.computeVertexNormals()
        g.deleteAttribute('uv')
        const n = g.attributes.normal, tones = Array.from({length: 6}, () => 0.86 + this.r() * 0.26)
        g.setAttribute('color', new Float32BufferAttribute(Array.from({length: n.count}, (_, k) => { const t = n.getY(k) > 0.8 ? 1.45 : tones[(Math.round(Math.atan2(n.getZ(k), n.getX(k)) / 1.0472) + 6) % 6]; return [t, t, t] }).flat(), 3))
        this._put(g, colour, at, [1, 1, 1], turn)
    }
    crystal(at: number[], size: number, turn: number[] = [], colour = SHINE) { const g = new OctahedronGeometry(0.5, 0); g.deleteAttribute('uv'); this._put(g, colour, at, [size * 0.62, size * 1.25, size * 0.62], turn) }
    get any() { return this._all.length > 0 }
    done(): Object3D { return group(joined(this._all)) }
}
const stuff = () => { const m = paint('Formation', {kind: KIND.rock}, true); m.color.set('#ffffff'); return m }
const TAU = Math.PI * 2

/** layers that come out of the turf aslant, as if the hill went on below: `band`, the colour of each */
function layers(o: Rocks, band: (k: number) => string, high = 1) {
    const {r} = o, lean = 0.2 + r() * 0.14
    for (let k = 0; k < 5; k++) {
        const long = 4.4 - k * 0.55 + r() * 0.4, up = (0.16 + k * 0.4) * high
        // (each layer is broken across once or twice)
        const parts = k < 3 ? 3 : 2
        for (let i = 0; i < parts; i++) o.block([(i - (parts - 1) / 2) * long / parts + (r() - 0.5) * 0.2, up, -k * 0.36 + (r() - 0.5) * 0.24], [long / parts * 1.13, 0.6 * high, 2.2 - k * 0.2], [lean, (r() - 0.5) * 0.14, 0], band(k), k === 4 ? 0.7 : 0.25)
    }
    for (let k = 0; k < 5; k++) { const s = 0.3 + r() * 0.4; o.block([(r() - 0.5) * 4.6, s * 0.2, 1.4 + r() * 0.7], [s, s * 0.7, s], [0, r() * TAU, 0], band(k)) }
}
/** broken rock that stands: a few high ones that lean together, what came down at their feet */
function crag(o: Rocks, colour: (k: number) => string) {
    const {r} = o
    for (const [k, [x, z, w, h]] of [[0, 0, 1.9, 4.3], [1.05, 0.35, 1.5, 3], [-1.1, 0.15, 1.6, 3.4], [0.3, 1.05, 1.5, 1.9], [-0.7, -0.9, 1.5, 2.5], [1.5, -0.6, 1.1, 1.7]].entries()) o.block([x, h * 0.34, z], [w * (1 + r() * 0.2), h, w], [(r() - 0.5) * 0.2, r() * TAU, -x * 0.09], colour(k), 0.35)
    for (let k = 0; k < 8; k++) { const a = r() * TAU, s = 0.25 + r() * 0.5, d = 1.8 + r() * 0.7; o.block([Math.cos(a) * d, s * 0.2, Math.sin(a) * d], [s * 1.2, s * 0.8, s], [0, r() * TAU, 0], colour(k)) }
}

const STONE = {
    /** ice left them, frost lifts them: singly in the grass, half sunk, mossy */
    fieldstones(o: Rocks) { const {r} = o; for (let k = 0; k < 11; k++) { const a = k * 2.4 + r() * 0.5, d = 0.5 + Math.sqrt(k) * 0.72, s = k < 3 ? 1.1 + r() * 0.6 : 0.35 + r() * 0.6; o.round([Math.cos(a) * d, s * 0.12, Math.sin(a) * d], [s * 1.25, s * 0.85, s], [0, r() * TAU, (r() - 0.5) * 0.3], r() < 0.3 ? PALE : HOST, 0.75) } },
    /** one that a glacier carried, alone */
    erratic(o: Rocks) { const {r} = o; o.round([0, 0.95, 0], [3.3, 2.8, 2.7], [0.12, r() * TAU, 0.1], HOST, 0.8); for (let k = 0; k < 4; k++) { const a = r() * TAU, s = 0.3 + r() * 0.4; o.round([Math.cos(a) * 1.9, s * 0.15, Math.sin(a) * 1.8], [s * 1.2, s * 0.8, s], [0, r() * TAU, 0], HOST, 0.5) } },
    ledge(o: Rocks) { layers(o, k => k % 2 ? PALE : HOST) },
    crag(o: Rocks) { crag(o, k => k % 3 === 1 ? '#98929c' : HOST) },
    /** granite that weathered along its joints: round blocks, one on another */
    tor(o: Rocks) {
        const {r} = o
        for (const [x, z, n] of [[-0.75, 0, 4], [0.95, 0.25, 3], [0.1, -1.1, 2], [0.2, 1.25, 1]]) { let y = 0; for (let k = 0; k < n; k++) { const w = 1.75 - k * 0.2 + r() * 0.3, h = 0.8 + r() * 0.35; o.round([x + (r() - 0.5) * 0.22, y + h * 0.4, z + (r() - 0.5) * 0.22], [w, h * 1.12, w * 0.88], [(r() - 0.5) * 0.08, r() * 0.7, (r() - 0.5) * 0.08], k % 2 ? PALE : HOST, k === n - 1 ? 0.6 : 0, 0.55); y += h * 0.98 } }
    },
    /** frost breaks a slope: a fan, coarse at its foot */
    scree(o: Rocks) { const {r} = o; for (let k = 0; k < 64; k++) { const t = Math.sqrt(r()), a = (r() - 0.5) * 1.5, s = 0.18 + t * 0.55 * (0.6 + r() * 0.7); o.block([Math.sin(a) * t * 3.5, 0.75 * (1 - t) + s * 0.16, -1.7 + Math.cos(a) * t * 3.6], [s * 1.35, s * 0.6, s], [(r() - 0.5) * 0.9, r() * TAU, (r() - 0.5) * 0.7], r() < 0.3 ? DARK : HOST) } },
    /** lava that cooled slowly */
    columns(o: Rocks) { const {r} = o, w = 0.62; for (let i = -4; i <= 4; i++) for (let j = -3; j <= 3; j++) { const x = (i + (j & 1) * 0.5) * w * 0.9, z = j * w * 0.78, d = Math.hypot(x / 2.3, z / 1.8); if (d > 1.05) continue; const h = Math.max(0.2, 3.3 * (1 - d * d * 0.85) + Math.floor(r() * 4) * 0.3 - 0.5 - (z > 0 ? z * 0.7 : 0)); o.column([x, -0.1, z], w, h, [0.05, 0, 0.03]) } },
    /** bare limestone, level with the turf: grass in its cracks */
    pavement(o: Rocks) { const {r} = o; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { if (Math.hypot(i, j) > 2.5 || r() < 0.08) continue; o.block([i * 1.22 + (r() - 0.5) * 0.2, 0.06, j * 1.02 + (r() - 0.5) * 0.2], [1.3, 0.62 + r() * 0.22, 1.1], [(r() - 0.5) * 0.05, (r() - 0.5) * 0.35, 0], PALE, 0.2) } },
}
const ORE = {
    /** hot water filled a crack: a band goes up through the rock */
    vein(o: Rocks) {
        const {r} = o
        for (const x of [-1.35, 1.35]) { o.block([x, 0.95, 0], [2, 3 - Math.abs(x + 1) * 0.35, 2.3], [0, x < 0 ? 0.15 : 2.9, -x * 0.1], HOST, 0.3); o.block([x * 1.25, 0.4, 1.05], [1.3, 1.3, 1], [0, r() * TAU, 0], '#98929c') }
        for (let k = 0; k < 7; k++) o.block([(k - 3) * 0.1, 0.2 + k * 0.4, 0.1], [0.62 + r() * 0.35, 0.7, 2.5 - k * 0.2], [0, (r() - 0.5) * 0.3, -0.5], k % 3 === 1 ? RUST : VEIN)
        // (it has grown into the open where the crack gapes: in front, and along the top)
        for (let k = 0; k < 15; k++) { const y = k < 9 ? 0.25 + k * 0.29 : 2.75 + r() * 0.2; o.crystal([(y - 1.4) * 0.24 + (r() - 0.5) * 0.45, y, k < 9 ? 1.32 - y * 0.16 : 0.7 - (k - 9) * 0.28], 0.4 + r() * 0.34, k < 9 ? [1.1 + (r() - 0.5) * 0.7, (r() - 0.5) * 0.9, 0] : [(r() - 0.5) * 0.7, r() * TAU, (r() - 0.5) * 0.7]) }
    },
    /** laid down in a sea, layer on layer */
    banded(o: Rocks) { layers(o, k => k % 2 ? VEIN : k === 2 ? RUST : DARK, 1.15) },
    /** the rock about it wore away: lumps in the grass */
    lumps(o: Rocks) { const {r} = o; for (let k = 0; k < 9; k++) { const a = k * 2.4 + r() * 0.5, d = k ? 0.75 + Math.sqrt(k) * 0.6 : 0, s = k < 3 ? 1.35 + r() * 0.4 : 0.5 + r() * 0.5, x = Math.cos(a) * d, z = Math.sin(a) * d; o.block([x, s * 0.26, z], [s * 1.35, s * 1.15, s * 1.15], [(r() - 0.5) * 0.4, r() * TAU, (r() - 0.5) * 0.4], k % 3 === 1 ? VEIN : RUST); for (let i = 0; i < (k < 3 ? 6 : 2); i++) { const b = i * 2.4 + r(), u = 0.35 + r() * 0.5, q = Math.sqrt(1 - u * u) * s * 0.52; o.crystal([x + Math.cos(b) * q, s * (0.26 + u * 0.46), z + Math.sin(b) * q], s * (0.24 + r() * 0.16), [1.2 - u, Math.PI / 2 - b, 0]) } } },
    /** a crag stained by what runs out of it */
    stained(o: Rocks) { crag(o, k => [HOST, VEIN, HOST, RUST, '#98929c', VEIN][k % 6]); for (let k = 0; k < 8; k++) { const a = 0.3 + k * 0.33, d = 1.5 + o.r() * 0.25; o.crystal([Math.cos(a) * d, 0.35 + o.r() * 1.1, Math.sin(a) * d], 0.4 + o.r() * 0.2, [1, Math.PI / 2 - a, 0]) } },
}
/** a berry's colour, how large, how many to a tuft; the tufts: where, how large, whether tall */
interface Berries {colour: string, size: number, many: number, tufts(r: R): [x: number, z: number, size: number, tall?: boolean][]}
const BERRY = {
    /** at a wood's edge: a long mound nobody gets through */
    bramble: {colour: '#3a2350', size: 0.075, many: 22, tufts: r => Array.from({length: 7}, (_, k) => [(k - 3) * 0.52, Math.sin(k * 1.3) * 0.4 + (r() - 0.5) * 0.3, 0.52 + r() * 0.28])},
    /** under pines and on heath: a carpet, ankle high */
    bilberry: {colour: '#3f62c4', size: 0.055, many: 9, tufts: r => Array.from({length: 17}, (_, k) => { const a = k * 2.4, d = Math.sqrt(k) * 0.43; return [Math.cos(a) * d, Math.sin(a) * d, 0.24 + r() * 0.13] })},
    /** by water and old walls: higher than a person */
    elder: {colour: '#5b2a6e', size: 0.07, many: 44, tufts: () => [[0, 0, 0.95, true], [0.7, 0.25, 0.62, true], [-0.62, 0.3, 0.6, true]]},
    /** in clearings: low, in patches */
    strawberry: {colour: '#ef2f3c', size: 0.07, many: 6, tufts: r => Array.from({length: 13}, (_, k) => { const a = k * 2.4 + r(), d = 0.2 + Math.sqrt(k) * 0.45; return [Math.cos(a) * d, Math.sin(a) * d, 0.17 + r() * 0.08] })},
} satisfies Record<string, Berries>

/** one tuft of a painted thicket (rocks.ts): how large it is drawn, of which berries */
const TUFT: Record<string, [size: number, tall: boolean, of: keyof typeof BERRY | null, many: number]> = {elder: [0.75, true, 'elder', 26], bramble: [0.6, false, 'bramble', 14], strawberry: [0.24, false, 'strawberry', 5], bilberry: [0.34, false, 'bilberry', 9], green: [0.2, false, null, 0]}

/** the ways each kind occurs, for the sandbox and the made land */
export const FORMS: Record<'stone' | 'ore' | 'berry', string[]> = {stone: Object.keys(STONE), ore: Object.keys(ORE), berry: Object.keys(BERRY)}
/** one of them: a thing to look at; a plant's crowns too (woods.ts draws those simpler from far) */
export function formation(kind: string, form: string, shape: number): {o: Object3D, crowns?: number[][]} | null {
    const seed = shape * 7 + 11, r = random(seed)
    if (kind === 'berry') {
        const t = form.startsWith('tuft-') ? TUFT[form.slice(5)] : null, b: Berries | undefined = t ? {...BERRY[t[2] ?? 'bramble'], many: t[3], tufts: () => [[0, 0, t[0], t[1]]]} : (BERRY as Record<string, Berries>)[form]
        if (!b) return null
        const leaf = new Tris(), rest = new Tris(), tufts = b.tufts(r), on: Mesh[] = []
        for (const [x, z, s, tall] of tufts) {
            bush(leaf, rest, r, tall ? 'tall' : 'round', x, 0, z, s)
            for (let k = 0; k < b.many; k++) { const a = r() * TAU, u = 0.1 + r() * 0.85, d = Math.sqrt(Math.max(0, 1 - (u - 0.25) ** 2)) * 1.05 * s * (tall ? 0.6 : 1), m = berry(b.size * (0.95 + r() * 0.5), 0); m.material = paint('Berries ' + (t ? t[2] : form), {kind: KIND.painted, accent: b.colour}); m.position.set(x + Math.cos(a) * d, (0.14 + u * 1.12) * s * (tall ? 2 : 1), z + Math.sin(a) * d); on.push(m) }
        }
        return {o: group(leafy(leaf, 'Leaves', leaves()), ...on.length ? [joined(on)] : []), crowns: tufts.map(([x, z, s, tall]) => [x, s * (tall ? 0.95 : 0.62), z, s * (tall ? 0.5 : 0.9)])}
    }
    const made = ({stone: STONE, ore: ORE} as Record<string, Record<string, (o: Rocks) => void>>)[kind]?.[form]
    if (!made) return null
    const o = new Rocks(r, seed)
    made(o)
    return {o: o.done()}
}
