import {BufferAttribute, BufferGeometry, type Material, type Matrix4, type PhysicalMaterial, Vector3} from 'threepipe'
import {lighter} from '../looklab/plants.js'
import {KIND, surfaces} from '../looklab/style.js'
import {laidBy, moves, stuffOf, wholeStuff} from '../looklab/stuff.js'
import {drain} from '../field/meadow.js'
import {heart, mesh as leavesMesh, thin} from './woods.js'

// Homes from afar. The nearer ones are drawn each by itself, in every piece. From where a board is a few dots wide it has no cut
// corners any more, and fewer, larger leaves stand before the dark of a crown, as those of the woods do (woods.ts); from farther
// still only what is as large as a door has a shape. All of it is made from the pieces of that very home: its size, its roof, its
// garden and its colours are its own at any distance. Which is drawn when, and how so many of them are: stands.ts.

/** `near`: as it is; `light`: with the leaves a garden has from there; `far`, `off`: its main shapes, simpler; `dot`: of a crown hardly more than its dark */
export type How = 'near' | 'light' | 'far' | 'off' | 'dot'
/** from so many metres on each of them is drawn */
export const FROM: Record<Exclude<How, 'near'>, number> = {light: 45, far: 105, off: 260, dot: 600}
export const howFar = (metres: number): How => metres > FROM.dot ? 'dot' : metres > FROM.off ? 'off' : metres > FROM.far ? 'far' : metres > FROM.light ? 'light' : 'near'
interface Part {geometry: BufferGeometry, material: Material}

const keep = (g: BufferGeometry) => { g.userData.disposeOnIdle = false; return g }
const made = new WeakMap<BufferGeometry, Partial<Record<How, BufferGeometry>>>()

/** a piece's shape as it is from there */
export const simpler = (g: BufferGeometry, how: How): BufferGeometry => drain(simplifying(g, how))
export function* simplifying(g: BufferGeometry, how: How): Generator<void, BufferGeometry> {
    if (how === 'near') return g
    // (what stands in gardens brings its own plain shape: things/garden.ts)
    if (g.userData.far) return how === 'light' ? g : g.userData.far as BufferGeometry
    let own = made.get(g)
    if (!own) made.set(g, own = {})
    if (g.userData.leaf) return own[how] ??= foliage(g, how)
    return how === 'light' ? g : own.far ??= yield* boarding(g)
}
/** fewer and larger leaves, before the dark of the crowns they grow on */
function foliage(g: BufferGeometry, how: How): BufferGeometry {
    const {position, normal, color} = g.attributes, crowns = g.userData.crowns as number[][] | undefined ?? []
    let base = g
    if (g.userData.leaf === 36) { const l = lighter({p: position.array, n: normal.array, c: color.array}); base = leavesMesh(l) }
    if (how === 'light') return base
    const out = how === 'far' ? crowns.length ? thin(base, 2, 1.3) : thin(base, 5, 1.9) : how === 'off' ? thin(base, 18, 2.8) : thin(base, 64, 4.6)
    for (const c of crowns) if (how === 'far') heart(out, c, 0.74, 2, 1.3); else if (how === 'off') heart(out, c, 0.95, 1, 1.35); else heart(out, c, 1, 0, 1.6)
    return leavesMesh(out)
}

const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
/** no wider than this is a board or a post (metres) */
const BOARD = 0.42
/** its triangles by what hangs together by its corners */
function* apart(g: BufferGeometry): Generator<void, Map<number, number[]>> {
    const p = g.attributes.position, ix = g.index, count = ix?.count ?? p.count, at = (k: number) => ix ? ix.getX(k) : k, of = new Int32Array(count / 3).map((_, k) => k), top = (k: number) => { while (of[k] !== k) k = of[k] = of[of[k]]; return k }, seen = new Map<number, number>()
    for (let t = 0; t < of.length; t++) for (let q = 0; q < 3; q++) {
        const k = at(t * 3 + q), key = (Math.round(p.getX(k) * 500) * 40009 + Math.round(p.getY(k) * 500)) * 40009 + Math.round(p.getZ(k) * 500), was = seen.get(key)
        if (was === undefined) seen.set(key, t); else of[top(t)] = top(was)
        if (!q && t % 1200 === 1199) yield
    }
    yield
    const all = new Map<number, number[]>()
    for (let t = 0; t < of.length; t++) { const k = top(t), l = all.get(k); if (l) l.push(t); else all.set(k, [t]) }
    return all
}
/** Its boards and posts as plain boxes, everything else as it is. A board is what hangs together by its corners and is long and thin */
export const boards = (g: BufferGeometry): BufferGeometry => drain(boarding(g))
function* boarding(g: BufferGeometry): Generator<void, BufferGeometry> {
    const p = g.attributes.position, ix = g.index, at = (k: number) => ix ? ix.getX(k) : k
    if ((ix?.count ?? p.count) < 60) return g
    const all = yield* apart(g), names = Object.keys(g.attributes), out = Object.fromEntries(names.map(k => [k, [] as number[]]))
    const copy = (k: number) => { for (const w of names) { const from = g.attributes[w]; for (let d = 0; d < from.itemSize; d++) out[w].push(from.getComponent(k, d)) } }
    let less = false, done = 0
    for (const l of all.values()) {
        if ((done += l.length) > 500) { done = 0; yield }
        const box = l.length > 12 ? boxOf(p, l.flatMap(t => [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)])) : null
        if (!box) { for (const t of l) for (let q = 0; q < 3; q++) copy(at(t * 3 + q)); continue }
        less = true
        // (each colour by how much of the board has it; its place on the wood's photo from the corner that is nearest)
        const {mid, axes, half, corners} = box, tone = names.filter(w => !['position', 'normal', 'uv'].includes(w)).map(w => {
            const from = g.attributes[w], sum = new Array<number>(from.itemSize).fill(0)
            let whole = 0
            for (const t of l) {
                const [i, j, k] = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)], big = b.fromBufferAttribute(p, j).sub(a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, k).sub(a)).length()
                whole += big
                for (let d = 0; d < sum.length; d++) sum[d] += big * (from.getComponent(i, d) + from.getComponent(j, d) + from.getComponent(k, d)) / 3
            }
            return [w, sum.map(s => s / (whole || 1))] as const
        })
        for (let f = 0; f < 6; f++) {
            const u = f >> 1, s = f & 1 ? 1 : -1, v = (u + 1) % 3, w = (u + 2) % 3
            n.copy(axes[u]).multiplyScalar(s)
            for (const [x, y] of s > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) {
                a.copy(mid).addScaledVector(n, half[u]).addScaledVector(axes[v], half[v] * x).addScaledVector(axes[w], half[w] * y)
                out.position.push(a.x, a.y, a.z)
                out.normal?.push(n.x, n.y, n.z)
                for (const [name, value] of tone) out[name].push(...value)
                if (out.uv) { let near = corners[0], far = Infinity; for (const k of corners) { const d = b.fromBufferAttribute(p, k).distanceToSquared(a); if (d < far) { far = d; near = k } } out.uv.push(g.attributes.uv.getX(near), g.attributes.uv.getY(near)) }
            }
        }
    }
    if (!less) return g
    const r = new BufferGeometry()
    for (const k of names) r.setAttribute(k, new BufferAttribute(new Float32Array(out[k]), g.attributes[k].itemSize))
    return keep(r)
}
/** The box a board lies in, along itself (null: it is no board) */
function boxOf(p: BufferGeometry['attributes'][string], corners: number[]): {mid: Vector3, axes: Vector3[], half: number[], corners: number[]} | null {
    const mid = new Vector3(), m = [0, 0, 0, 0, 0, 0], q = new Vector3()
    for (const k of corners) mid.add(q.fromBufferAttribute(p, k))
    mid.divideScalar(corners.length)
    for (const k of corners) { q.fromBufferAttribute(p, k).sub(mid); m[0] += q.x * q.x; m[1] += q.x * q.y; m[2] += q.x * q.z; m[3] += q.y * q.y; m[4] += q.y * q.z; m[5] += q.z * q.z }
    // the way most of it goes, then the way most of the rest does
    const turned = (v: Vector3) => q.set(m[0] * v.x + m[1] * v.y + m[2] * v.z, m[1] * v.x + m[3] * v.y + m[4] * v.z, m[2] * v.x + m[4] * v.y + m[5] * v.z), one = new Vector3(0.61, 0.55, 0.57), two = new Vector3(-0.3, 0.8, -0.52)
    for (let k = 0; k < 24; k++) { if (turned(one).lengthSq() < 1e-16) return null; one.copy(q).normalize() }
    for (let k = 0; k < 24; k++) { turned(two).addScaledVector(one, -q.dot(one)); if (q.lengthSq() < 1e-16) { q.set(one.y, one.z, -one.x).addScaledVector(one, -(one.y * one.x + one.z * one.y - one.x * one.z)) } two.copy(q).normalize() }
    const axes = [one, two, new Vector3().crossVectors(one, two)], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    const sum = [0, 0, 0]
    for (const k of corners) { q.fromBufferAttribute(p, k).sub(mid); axes.forEach((x, i) => { const d = q.dot(x); lo[i] = Math.min(lo[i], d); hi[i] = Math.max(hi[i], d); sum[i] += d * d }) }
    // (as thick as most of it: a trunk is thinner at its top, a round post is no square one)
    const half = axes.map((_, i) => i ? Math.min((hi[i] - lo[i]) / 2, 1.2 * Math.sqrt(sum[i] / corners.length)) : (hi[i] - lo[i]) / 2), wide = Math.max(half[1], half[2])
    if (wide * 2 > BOARD || half[0] < wide * 2) return null
    axes.forEach((x, i) => mid.addScaledVector(x, (hi[i] + lo[i]) / 2))
    return {mid, axes, half, corners: [...new Set(corners)]}
}

/** a piece at its place */
export interface Laid extends Part {matrix: Matrix4}
/** Pieces at their places as one for each material. What some have and others lack is one (a colour) or nothing (a place on a photo). `plain`:
 * by their own materials; else all that can be are of the one for all (looklab/stuff.ts) */
export function gathered(all: Laid[], plain = false): Part[] {
    const by = new Map<Material, [Laid, number][]>(), out: Part[] = []
    // (what moves by itself stays of its own material: only the store knows how)
    for (const p of all) { const stuff = plain || moves(p.material) ? null : stuffOf(p.material), m = stuff ? wholeStuff(stuff.way) : p.material, l = by.get(m), one: [Laid, number] = [p, stuff ? stuff.row : -1]; if (l) l.push(one); else by.set(m, [one]) }
    for (const [material, l] of by) {
        const sizes = new Map<string, number>(), geometry = new BufferGeometry(), one = l[0][1] >= 0
        let corners = 0, count = 0, from = 0, k = 0
        for (const [{geometry: g}] of l) { corners += g.attributes.position.count; count += g.index?.count ?? g.attributes.position.count; for (const [name, has] of Object.entries(g.attributes)) if (!one || name === 'position' || name === 'normal') sizes.set(name, has.itemSize) }
        const index = new Uint32Array(count), to = [...sizes].map(([name, size]) => [name, size, new Float32Array(corners * size)] as const), stuff = new Float32Array(one ? corners * 4 : 0), uv = new Float32Array(one ? corners * 2 : 0)
        for (const [{geometry: g, matrix, material: own}, row] of l) {
            const many = g.attributes.position.count, x = g.index, ends = x?.count ?? many, turned = matrix.determinant() < 0
            for (const [name, size, into] of to) laid(g, name, size, into, from, matrix.elements)
            if (one) {
                const {color: shade, uv: u} = g.attributes, [a0, b0, c0, d0, e0, f0] = laidBy(own), tint = (own as PhysicalMaterial).vertexColors && shade
                for (let i = 0; i < many; i++) {
                    const o = (from + i) * 4, w = (from + i) * 2, s = u ? u.getX(i) : 0, t = u ? u.getY(i) : 0
                    stuff[o] = tint ? shade.getX(i) : 1; stuff[o + 1] = tint ? shade.getY(i) : 1; stuff[o + 2] = tint ? shade.getZ(i) : 1; stuff[o + 3] = row
                    uv[w] = a0 * s + b0 * t + c0; uv[w + 1] = d0 * s + e0 * t + f0
                }
            }
            for (let i = 0; i < ends; i++) { const q = turned ? i - i % 3 + (i % 3 ? 3 - i % 3 : 0) : i; index[k++] = from + (x ? x.getX(q) : q) }
            from += many
        }
        for (const [name, size, into] of to) geometry.setAttribute(name, new BufferAttribute(into, size))
        if (one) { geometry.setAttribute('stuff', new BufferAttribute(stuff, 4)); geometry.setAttribute('stuffUv0', new BufferAttribute(uv, 2)) }
        geometry.setIndex(new BufferAttribute(index, 1))
        geometry.computeBoundingSphere()
        out.push({geometry: keep(geometry), material})
    }
    return out
}
/** one attribute of a piece as it lies there, from corner `at` on */
function laid(g: BufferGeometry, name: string, size: number, to: Float32Array, at: number, e: ArrayLike<number>) {
    const has = g.attributes[name], from = has?.itemSize === size ? has : null, many = g.attributes.position.count
    let k = at * size
    if (!from) { if (name === 'color') to.fill(1, k, k + many * size); return }
    const own = from.array instanceof Float32Array && !(from as {isInterleavedBufferAttribute?: boolean}).isInterleavedBufferAttribute ? from.array : null
    if (name === 'position' || name === 'normal') {
        const place = name === 'position'
        for (let i = 0; i < many; i++, k += 3) {
            const x = own ? own[i * 3] : from.getX(i), y = own ? own[i * 3 + 1] : from.getY(i), z = own ? own[i * 3 + 2] : from.getZ(i)
            let p = e[0] * x + e[4] * y + e[8] * z, q = e[1] * x + e[5] * y + e[9] * z, w = e[2] * x + e[6] * y + e[10] * z
            if (place) { p += e[12]; q += e[13]; w += e[14] } else { const long = Math.sqrt(p * p + q * q + w * w) || 1; p /= long; q /= long; w /= long }
            to[k] = p
            to[k + 1] = q
            to[k + 2] = w
        }
    } else if (own) to.set(own.length === many * size ? own : own.subarray(0, many * size), k); else for (let i = 0; i < many; i++) for (let d = 0; d < size; d++) to[k++] = from.getComponent(i, d)
}

/** how large a cell is, the corners in which are one (metres): of a home that is some way off, and of one far off */
export const COARSE = {far: 0.22, off: 0.6}
const sparse = new WeakMap<BufferGeometry, BufferGeometry>()
/** what a small thing in a garden does (things/life.ts), by the numbers at its corners */
const does = (us: number[], vs: number[]) => us.some(u => u < 0) ? 'hangs' : us.some(u => u > 0) ? 'grows' : vs.some(v => v > 0) ? 'flower' : 'fruit'
/** Loose small things, blossoms on a bush, from far off: one of four, twice as large. (`living`: they move by two numbers at their corners. Then
 * it is one of four of each sort, or a bed would lose all its flowers; every cloth stays as it is; and the numbers go with the size) */
export function sparser(g: BufferGeometry, living = false): BufferGeometry {
    const was = sparse.get(g)
    if (was) return was
    const ix = g.index, {uv} = g.attributes, seen: Record<string, number> = {}, r = new BufferGeometry()
    const all = [...drain(apart(g)).values()].map(l => {
        const corners = l.flatMap(t => [0, 1, 2].map(q => ix ? ix.getX(t * 3 + q) : t * 3 + q)), sort = living ? does(corners.map(k => uv.getX(k)), corners.map(k => uv.getY(k))) : 'loose'
        return {corners, sort, by: sort === 'hangs' ? 1 : 2}
    }).filter(({sort}) => { seen[sort] = (seen[sort] ?? -1) + 1; return sort === 'hangs' || seen[sort] % 4 === 0 })
    const many = all.reduce((sum, {corners}) => sum + corners.length, 0)
    for (const [name, from] of Object.entries(g.attributes)) {
        const size = from.itemSize, to = new Float32Array(many * size), moves_ = living && name === 'uv'
        let o = 0
        for (const {corners, sort, by} of all) {
            const mid = Array.from({length: size}, (_, d) => corners.reduce((sum, k) => sum + from.getComponent(k, d), 0) / corners.length)
            for (const k of corners) for (let d = 0; d < size; d++) {
                const v = from.getComponent(k, d), wider = mid[d] + (v - mid[d]) * by
                // (a plant's corner is as much farther from its foot, so it sinks to the same depth; a ball closes from twice as far out)
                to[o++] = moves_ ? sort === 'grows' ? d ? 0 : Math.max(0.002, wider) : v * by : name === 'position' ? wider : v
            }
        }
        r.setAttribute(name, new BufferAttribute(to, size))
    }
    sparse.set(g, keep(r))
    return r
}
/** a piece that is no crown, from so far off that corners in a cell are one */
export const farther = (p: Part, cell: number): BufferGeometry => drain(farthering(p, cell))
export function* farthering(p: Part, cell: number): Generator<void, BufferGeometry> {
    if (surfaces.get(p.material)?.kind === KIND.flower) return cell === COARSE.off ? sparser(p.geometry) : p.geometry
    return yield* coarsening(yield* simplifying(p.geometry, 'far'), cell)
}
const coarse = new WeakMap<BufferGeometry, Map<number, BufferGeometry>>()
/** A shape for so far off that hardly a detail as small as `cell` (metres) is seen: corners that lie in one cell are one, the outermost of them,
 * and what falls flat is gone. A board stays, without its ends and its underside; what is much smaller than a cell goes */
export const coarser = (g: BufferGeometry, cell: number): BufferGeometry => drain(coarsening(g, cell))
function* coarsening(g: BufferGeometry, cell: number): Generator<void, BufferGeometry> {
    const was = coarse.get(g)?.get(cell), least = cell * cell / 3
    if (was) return was
    const p = g.attributes.position, nn = g.attributes.normal, ix = g.index, at = (k: number) => ix ? ix.getX(k) : k, lo = new Vector3(), hi = new Vector3(), mid = new Vector3(), keep_: number[] = [], moved = new Map<number, number>()
    // what hangs together goes by itself. Slates and stones, each a small thing, are the roof and the wall they make: of each the face one sees,
    // a little larger, so that it meets its neighbours'
    const wholes: number[][] = [], whole = new Vector3(), wider = new Map<number, [number, number, number]>()
    for (let k = 0; k < p.count; k++) whole.add(a.fromBufferAttribute(p, k))
    whole.divideScalar(p.count)
    let gone = 0
    for (const l of (yield* apart(g)).values()) {
        if ((gone += l.length) > 500) { gone = 0; yield }
        lo.setScalar(Infinity)
        hi.setScalar(-Infinity)
        for (const t of l) for (let q = 0; q < 3; q++) { a.fromBufferAttribute(p, at(t * 3 + q)); lo.min(a); hi.max(a) }
        const [long, wide] = b.subVectors(hi, lo).toArray().sort((x, y) => y - x)
        if (long * wide < least * (long < 0.9 ? 0.25 : 1)) continue
        if (long < 0.9 && long < wide * 3.5) {
            mid.addVectors(lo, hi).multiplyScalar(0.5)
            const faces = l.map(t => { const [i, j, k] = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)]; n.subVectors(b.fromBufferAttribute(p, j), a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, k).sub(a)); const big = n.length(); return {t, big, to: n.clone().divideScalar(big || 1)} }), all = faces.reduce((q, f) => q + f.big, 0), out = a.subVectors(mid, whole).setY(a.y + 0.6 * a.length()).normalize().clone()
            let best = faces[0], most = -1
            for (const f of faces) { const o = f.to.dot(out), same = o < 0.05 ? 0 : o * faces.reduce((q, e) => e.to.dot(f.to) > 0.95 ? q + e.big : q, 0); if (same > most) { most = same; best = f } }
            const seen = faces.filter(f => f.to.dot(best.to) > 0.95)
            if (seen.reduce((q, f) => q + f.big, 0) > all * 0.18) {
                for (const f of seen) { keep_.push(f.t); for (let q = 0; q < 3; q++) { const k = at(f.t * 3 + q); wider.set(f.t * 3 + q, [0, 1, 2].map(d => mid.getComponent(d) + (p.getComponent(k, d) - mid.getComponent(d)) * (1.15 - 0.15 * Math.abs(best.to.getComponent(d)))) as [number, number, number]) } }
                continue
            }
        }
        if (l.length > 12) { wholes.push(l); continue }
        const faces = l.map(t => { const [i, j, k] = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)]; n.subVectors(b.fromBufferAttribute(p, j), a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, k).sub(a)); const big = n.length() / 2; return {t, big, up: n.y / (2 * big || 1)} }), most = Math.max(...faces.map(f => f.big))
        if (most * 2 > least) for (const f of faces) if (f.big > most * 0.2 && (f.up > -0.5 || l.length < 12)) keep_.push(f.t)
    }
    for (const l of wholes) {
        yield
        lo.setScalar(Infinity)
        hi.setScalar(-Infinity)
        for (const t of l) for (let q = 0; q < 3; q++) { a.fromBufferAttribute(p, at(t * 3 + q)); lo.min(a); hi.max(a) }
        mid.addVectors(lo, hi).multiplyScalar(0.5)
        const best = new Map<string, number>(), name = (k: number) => [p.getX(k), p.getY(k), p.getZ(k)].map(w => Math.floor(w / cell)).join(), far = (k: number) => a.fromBufferAttribute(p, k).distanceToSquared(mid), done = new Set<string>()
        for (const t of l) for (let q = 0; q < 3; q++) { const k = at(t * 3 + q), m = name(k), o = best.get(m); if (o === undefined || far(k) > far(o)) best.set(m, k) }
        for (const [nth, t] of l.entries()) {
            if (nth % 800 === 799) yield
            const [i, j, k] = [0, 1, 2].map(q => best.get(name(at(t * 3 + q)))!)
            if (i === j || j === k || i === k) continue
            // (one that looks the other way now is another thing's back; of two in one place the one that looks the same way is enough)
            if (nn && n.subVectors(b.fromBufferAttribute(p, j), a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, k).sub(a)).dot(b.fromBufferAttribute(nn, at(t * 3))) <= 0) continue
            const first = Math.min(i, j, k), key = (first === i ? [i, j, k] : first === j ? [j, k, i] : [k, i, j]).join()
            if (done.has(key)) continue
            done.add(key)
            for (let q = 0; q < 3; q++) moved.set(t * 3 + q, [i, j, k][q])
            keep_.push(t)
        }
    }
    const r = new BufferGeometry()
    for (const [name, from] of Object.entries(g.attributes)) {
        const to = new Float32Array(keep_.length * 3 * from.itemSize)
        let o = 0
        for (const t of keep_) for (let q = 0; q < 3; q++) { const k = name === 'position' ? moved.get(t * 3 + q) ?? at(t * 3 + q) : at(t * 3 + q); const own = name === 'position' ? wider.get(t * 3 + q) : undefined; for (let d = 0; d < from.itemSize; d++) to[o++] = own ? own[d] : from.getComponent(k, d) }
        r.setAttribute(name, new BufferAttribute(to, from.itemSize))
    }
    let all = coarse.get(g)
    if (!all) coarse.set(g, all = new Map())
    all.set(cell, keep(r))
    return r
}
