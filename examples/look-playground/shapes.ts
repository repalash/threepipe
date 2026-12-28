import {BoxGeometry, BufferAttribute, BufferGeometry, Euler, LatheGeometry, Matrix4, Quaternion, SphereGeometry, Vector2, Vector3} from 'threepipe'
import {type Model, type Part, type Role, ROLES} from './models.js'
import {crown, type GrassStyle, isLeafy} from './plants.js'
import {skin} from './soft.js'

// The shape layer: the same parts cut in different ways. A model comes out as one geometry a joint. Besides its place and
// normal each point says what shade.ts needs: the part's role (its colour), a number of its own, and where it is within
// the part (−1..1 on each axis) with the part's half size, from which the shader knows how far off the part's edges are.

export interface ShapeStyle {
    /** sides of round parts */
    round: number
    /** rounded edges (tiles) and in how many steps */
    bevel: number, steps: number
    /** each face its own flat shade */
    facet?: boolean
    /** points moved off their place (tiles): cut by hand */
    jitter?: number
    /** thicker, softer parts: 0.1 is a tenth more */
    puff?: number
    /** balls and tubes become boxes */
    blocky?: boolean
    /** parts become cubes of this size (tiles) */
    voxel?: number
    /** how finely soft models are laid: cells along the longest side (0: their parts apart, as they are) */
    fine: number
    /** crowns in leaves of this size (tiles), and the land in blades */
    leaves?: number
    grass?: GrassStyle
}
/** What a build gives beside its joints: the leaves, which another material draws */
export const LEAVES = '#leaves'

const cache = new Map<string, Map<string, BufferGeometry>>()
export function buildModel(name: string, model: Model, id: string, style: ShapeStyle) {
    const key = id + '/' + name
    let made = cache.get(key)
    if (!made) cache.set(key, made = build(name, model, style))
    return made
}

function build(name: string, model: Model, style: ShapeStyle) {
    const joints = new Map<string, Points>()
    const at = (j = '') => { let p = joints.get(j); if (!p) joints.set(j, p = new Points()); return p }
    if (style.voxel && !model.tile) for (const j of new Set(model.parts.map(p => p.j ?? ''))) voxels(model.parts, j, style.voxel, at(j))
    else {
        const inLeaves = !!style.leaves && isLeafy(model), parts = inLeaves ? model.parts.filter(p => p.c === 'trunk') : model.parts
        if (model.soft && style.fine) {
            // one skin for each colour of each joint
            const skins = new Map<string, Part[]>()
            for (const p of parts) { const k = (p.j ?? '') + '/' + p.c; skins.set(k, [...skins.get(k) ?? [], p]) }
            let n = 0
            for (const list of skins.values()) one(list, n++, model, style, at(list[0].j))
        } else parts.forEach((p, i) => cut(p, i, style, !!model.tile, at(p.j), !model.joints && !model.tile ? 1 + (style.puff ?? 0) : 1))
        if (inLeaves) {
            if (!parts.length) return new Map([[LEAVES, crown(model.parts, name.length * 7, style.leaves!)]])
            const made = new Map([...joints].map(([j, p]) => [j, p.geometry(!!style.facet)]))
            return made.set(LEAVES, crown(model.parts, name.length * 7 + model.parts.length, style.leaves!))
        }
    }
    const flat = !!style.facet || !!style.voxel && !model.tile || !!model.chipped && !style.puff
    return new Map([...joints].map(([j, p]) => [j, p.geometry(flat)]))
}

/** Points of triangles, three by three */
class Points {
    private _place: number[] = []
    private _normal: number[] = []
    private _role: number[] = []
    private _in: number[] = []
    private _half: number[] = []
    add(p: Vector3, n: Vector3, role: Role, part: number, inside: Vector3, half: Vector3) {
        this._place.push(p.x, p.y, p.z)
        this._normal.push(n.x, n.y, n.z)
        this._role.push(ROLES.indexOf(role), part)
        this._in.push(inside.x, inside.y, inside.z)
        this._half.push(half.x, half.y, half.z)
    }
    geometry(flat: boolean) {
        const g = new BufferGeometry(), set = (name: string, a: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(a), n))
        set('position', this._place, 3)
        set('normal', this._normal, 3)
        set('aRole', this._role, 2)
        set('aIn', this._in, 3)
        set('aHalf', this._half, 3)
        if (flat) g.computeVertexNormals()
        return g
    }
}

const matrixOf = (p: Part) => new Matrix4().compose(new Vector3(...p.p), new Quaternion().setFromEuler(new Euler(...p.r ?? [0, 0, 0])), new Vector3(1, 1, 1))
const wobble = (v: Vector3, k: number) => {
    const h = (a: number, b: number, c: number) => { const s = Math.sin(v.x * a + v.y * b + v.z * c) * 43758.5453; return (s - Math.floor(s) - 0.5) * 2 }
    // (by the point's place, so points that meet stay together)
    const r = (n: number) => Math.round(n * 500) / 500
    v.set(r(v.x), r(v.y), r(v.z))
    v.set(v.x + h(127.1, 311.7, 74.7) * k, v.y + h(269.5, 183.3, 246.1) * k, v.z + h(113.5, 271.9, 124.6) * k)
}

function cut(part: Part, index: number, style: ShapeStyle, tile: boolean, out: Points, spread = 1) {
    let [w, h, d] = part.s
    if (style.puff && !tile) {
        // thin parts gain the most: a stalk becomes a stick
        const more = (n: number) => n * (1 + style.puff!) + Math.min(0.09, style.puff! * 0.35)
        w = more(w); h = more(h); d = more(d)
    }
    const flush = part.flush && !!style.grass
    const kind = style.blocky && part.k !== 'cone' ? 'box' : part.k, half = new Vector3(w / 2, h / 2, d / 2), small = Math.min(w, h, d) / 2
    const round = Math.max(style.round, 4)
    let g: BufferGeometry
    if (kind === 'ball') g = new SphereGeometry(1, round, Math.max(3, Math.round(round * 0.6))).scale(half.x, half.y, half.z)
    else if (kind === 'box') g = style.bevel && !flush && small > 0.036 && !(tile && w > 9) ? rounded(w, h, d, Math.min(small * 0.98, tile ? Math.min(style.bevel, 0.09) : style.bevel), style.steps) : new BoxGeometry(w, h, d)
    else {
        const b = Math.min(small * 0.6, style.bevel) / Math.max(half.x, 0.001), v = Math.min(small * 0.6, style.bevel) / half.y, line: Vector2[] = [new Vector2(0, -1)]
        if (kind === 'tube') {
            for (let i = 0; i <= style.steps && b; i++) { const a = i / Math.max(1, style.steps) * Math.PI / 2; line.push(new Vector2(1 - b + Math.sin(a) * b, -1 + v - Math.cos(a) * v)) }
            if (!b) line.push(new Vector2(1, -1), new Vector2(1, -1))
            for (let i = 0; i <= style.steps && b; i++) { const a = i / Math.max(1, style.steps) * Math.PI / 2; line.push(new Vector2(1 - b + Math.cos(a) * b, 1 - v + Math.sin(a) * v)) }
            if (!b) line.push(new Vector2(1, 1), new Vector2(1, 1))
            line.push(new Vector2(0, 1))
        } else line.push(new Vector2(1 - b, -1), new Vector2(1, -1 + v), new Vector2(b * 0.8 + 0.001, 1 - v * 0.6), new Vector2(0, 1))
        g = new LatheGeometry(line, round).scale(half.x, half.y, half.z)
    }
    if (g.index) g = g.toNonIndexed()
    // (what grew thicker moves apart as much, or doors and windows drown in their walls)
    const m = matrixOf(spread === 1 ? part : {...part, p: part.p.map(n => n * spread) as [number, number, number]}), pos = g.getAttribute('position'), nor = g.getAttribute('normal'), p = new Vector3(), n = new Vector3(), inside = new Vector3()
    // a ball has no edges
    const edges = kind === 'ball' || flush ? new Vector3() : half
    // a lathe with a sharp rim has its normals halfway round it: a flat end gets its own
    const sharp = kind === 'tube' || kind === 'cone'
    const tri = [new Vector3(), new Vector3(), new Vector3()], face = new Vector3(), e = new Vector3()
    for (let i = 0; i < pos.count; i += 3) {
        tri.forEach((t, k) => t.fromBufferAttribute(pos, i + k))
        face.subVectors(tri[1], tri[0]).cross(e.subVectors(tri[2], tri[0]))
        if (face.lengthSq() < 1e-14) continue
        face.normalize()
        for (let k = 0; k < 3; k++) {
            p.copy(tri[k])
            n.fromBufferAttribute(nor, i + k)
            if (sharp && (Math.abs(face.y) > 0.97 || n.lengthSq() < 0.1)) n.copy(face)
            inside.set(p.x / half.x, p.y / half.y, p.z / half.z)
            p.applyMatrix4(m)
            n.transformDirection(m)
            if (style.jitter && !tile) wobble(p, style.jitter * Math.min(1, small * 3.2))
            out.add(p, n, part.c, index, inside, edges)
        }
    }
    g.dispose()
}

/** Parts of one colour as one soft skin */
function one(parts: Part[], index: number, model: Model, style: ShapeStyle, out: Points) {
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), inside = new Vector3(), none = new Vector3(), tris: [Vector3[], Vector3[]][] = []
    const small = Math.min(...parts.map(p => Math.min(...p.s))), cells = model.chipped ? Math.min(style.fine, 6) : style.fine
    skin(parts, matrixOf, model.soft!, Math.min(46, Math.max(cells, Math.round(cells * 0.5 * (1 + 0.35 * (parts.length - 1))))), (style.puff ?? 0) * Math.min(0.2, small * 0.4), (p, n) => {
        tris.push([p, n])
        for (const q of p) { lo.min(q); hi.max(q) }
    })
    const seen = new Set<Vector3>()
    for (const [p] of tris) for (const q of p) {
        if (seen.has(q)) continue
        seen.add(q)
        if (style.jitter || model.chipped) wobble(q, Math.max(style.jitter ?? 0, model.chipped ? 0.05 : 0) * Math.min(1, small * 1.6))
    }
    hi.sub(lo)
    for (const [p, n] of tris) for (let k = 0; k < 3; k++) out.add(p[k], n[k], parts[0].c, index, inside.copy(p[k]).sub(lo).divide(hi).multiplyScalar(2).subScalar(1), none)
}

/** A box with rounded edges, as three.js' RoundedBoxGeometry (MIT) lays it: a grid whose odd middle spans the flat faces */
function rounded(w: number, h: number, d: number, radius: number, steps: number) {
    const n = steps * 2 + 1, g = new BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), pos = g.getAttribute('position'), nor = g.getAttribute('normal')
    const at = new Vector3(), dir = new Vector3(), core = new Vector3(w, h, d).multiplyScalar(0.5).subScalar(radius), step = 0.5 / n
    for (let i = 0; i < pos.count; i++) {
        at.fromBufferAttribute(pos, i)
        dir.set(at.x - Math.sign(at.x) * step, at.y - Math.sign(at.y) * step, at.z - Math.sign(at.z) * step).normalize()
        nor.setXYZ(i, dir.x, dir.y, dir.z)
        pos.setXYZ(i, core.x * Math.sign(at.x) + dir.x * radius, core.y * Math.sign(at.y) + dir.y * radius, core.z * Math.sign(at.z) + dir.z * radius)
    }
    return g
}

/** The parts of a joint as cubes: a cube is there where its middle is in a part, and takes the last such part's colour */
function voxels(parts: Part[], joint: string, size: number, out: Points) {
    const mine = parts.map((p, i) => ({p, i})).filter(({p}) => (p.j ?? '') === joint)
    const big = Math.max(...mine.map(({p}) => Math.max(...p.s))), v = big > 12 ? size * 8 : big > 7 ? size * 6 : big > 4.5 ? size * 3.4 : big > 2.4 ? size * 1.6 : size
    const found = new Map<string, {role: Role, part: number}>(), q = new Vector3(), key = (x: number, y: number, z: number) => x + ',' + y + ',' + z
    for (const {p, i} of mine) {
        const m = matrixOf(p), back = m.clone().invert(), half = new Vector3(...p.s).multiplyScalar(0.5), r = half.length() + v, c = new Vector3(...p.p)
        // (a part thinner than a cube still shows)
        half.set(Math.max(half.x, v * 0.51), Math.max(half.y, v * 0.51), Math.max(half.z, v * 0.51))
        const before = found.size
        const lo = [c.x - r, c.y - r, c.z - r].map(n => Math.floor(n / v)), hi = [c.x + r, c.y + r, c.z + r].map(n => Math.ceil(n / v))
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = Math.max(0, lo[1]); y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
            q.set((x + 0.5) * v, (y + 0.5) * v, (z + 0.5) * v).applyMatrix4(back).divide(half)
            const flat = q.x * q.x + q.z * q.z
            const there = p.k === 'box' ? Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z)) <= 1 : p.k === 'ball' ? q.lengthSq() <= 1.05 : Math.abs(q.y) <= 1 && flat <= (p.k === 'tube' ? 1.05 : ((1 - q.y) / 2 + 0.08) ** 2)
            if (there) found.set(key(x, y, z), {role: p.c, part: i})
        }
        // (one smaller than a cube is a cube)
        if (found.size === before && !parts.some(o => o !== p && (o.j ?? '') === joint)) found.set(key(Math.floor(c.x / v), Math.floor(c.y / v), Math.floor(c.z / v)), {role: p.c, part: i})
    }
    const sides: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], n = new Vector3(), a = new Vector3(), b = new Vector3(), half = new Vector3(v / 2, v / 2, v / 2), at = new Vector3(), inside = new Vector3()
    for (const [k, {role}] of found) {
        const [x, y, z] = k.split(',').map(Number)
        for (const s of sides) {
            if (found.has(key(x + s[0], y + s[1], z + s[2]))) continue
            n.set(...s)
            a.set(Math.abs(s[1]), Math.abs(s[2]), Math.abs(s[0]))
            b.crossVectors(n, a)
            // each cube a number of its own, so its shade can differ
            const own = (x * 7 + y * 13 + z * 29 + 700) % 97
            for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
                inside.copy(n).addScaledVector(a, i).addScaledVector(b, j)
                out.add(at.set(x + 0.5, y + 0.5, z + 0.5).multiplyScalar(v).addScaledVector(inside, v / 2), n, role, own, inside, half)
            }
        }
    }
}
