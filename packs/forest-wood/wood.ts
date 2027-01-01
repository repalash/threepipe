/**
 * Limbs of wood for the generators of this pack: a tube along a line with bark, sawn ends, moss that grows where the
 * sun falls, and the three materials with their roles. All sizes are metres, all of it comes from the seed.
 */
import type {BufferGeometry, Mesh, Object3D, PhysicalMaterial, Texture, ThreeViewer, Vector3} from 'threepipe'
import {clamp, noise, random, smoothstep} from './noise.js'

export type Threepipe = typeof import('threepipe')
type Vec = [number, number, number]

/** Bark Brown 02 (Poly Haven) and Moss 002 (ambientCG), both CC0: a sealed folder of threepipe cloud */
const TEXTURES = 'https://files.threepipe.org/a/88d8f1fb430178e9/'

const add = (a: Vec, b: Vec, s = 1): Vec => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** The triangles of one material */
class Surface {
    position: number[] = []
    normal: number[] = []
    uv: number[] = []
    color: number[] = []
    index: number[] = []

    vertex(p: Vec, n: Vec, u: number, v: number, c: Vec) {
        this.position.push(...p)
        this.normal.push(...n)
        this.uv.push(u, v)
        this.color.push(...c)
        return this.position.length / 3 - 1
    }

    /** A grid of points, rows by columns (the last column is the first again when it is `round`), with smooth normals */
    grid(rows: number, cols: number, point: (i: number, j: number) => Vec, round: boolean, uv: (i: number, j: number) => [number, number], color: (i: number, j: number) => Vec, keep?: (i: number, j: number) => boolean) {
        const p: Vec[][] = Array.from({length: rows + 1}, (_r, i) => Array.from({length: cols + 1}, (_c, j) => point(i, round ? j % cols : j)))
        const used = new Map<number, number>()
        const at = (i: number, j: number) => {
            const key = i * (cols + 1) + j
            let k = used.get(key)
            if (k === undefined) {
                const before = round ? (j % cols + cols - 1) % cols : Math.max(0, j - 1), after = round ? (j % cols + 1) % cols : Math.min(cols, j + 1)
                const along = add(p[Math.min(rows, i + 1)][j], p[Math.max(0, i - 1)][j], -1), around = add(p[i][after], p[i][before], -1)
                used.set(key, k = this.vertex(p[i][j], unit(cross(around, along)), ...uv(i, j), color(i, j)))
            }
            return k
        }
        for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
            if (keep && !keep(i, j)) continue
            const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1)
            this.index.push(a, b, c, b, d, c)
        }
    }

    geometry(tp: Threepipe): BufferGeometry {
        const g = new tp.BufferGeometry()
        g.setAttribute('position', new tp.BufferAttribute(new Float32Array(this.position), 3))
        g.setAttribute('normal', new tp.BufferAttribute(new Float32Array(this.normal), 3))
        g.setAttribute('uv', new tp.BufferAttribute(new Float32Array(this.uv), 2))
        g.setAttribute('color', new tp.BufferAttribute(new Float32Array(this.color), 3))
        g.setIndex(this.index)
        return g
    }
}

export interface Limb {
    /** the line it grows along */
    points: Vec[]
    /** its radius at t, 0 to 1 along the line */
    radius: (t: number) => number
    /** how it ends at the start and at the end: sawn off, round, or open (inside of something, or under the ground) */
    ends?: ['sawn' | 'round' | 'open', 'sawn' | 'round' | 'open']
    /** how uneven its surface is, as a part of the radius */
    lump?: number
    /** moves a point of its surface (a worn top); `up` is how far the point looks up, -1 to 1 */
    shape?: (p: Vec, centre: Vec, radius: number, up: number) => Vec
    /** how much moss may grow at t where the surface looks `up`, `side` from the middle line (-1 to 1): 0 none, 1 all */
    moss?: (t: number, up: number, side: number) => number
}

export class Wood {
    readonly bark = new Surface()
    readonly cut = new Surface()
    readonly moss = new Surface()
    private _noise: ReturnType<typeof noise>
    private _random: () => number
    private _limbs = 0

    /** `moss` 0 to 1; `detail` 0 to 1: how fine the mesh is */
    constructor(private _tp: Threepipe, seed: number, private _moss: number, private _detail: number) {
        this._noise = noise(seed * 7 + 91)
        this._random = random(seed * 97 + 3)
    }

    random(lo = 0, hi = 1) { return lo + (hi - lo) * this._random() }

    /** Adds a limb; gives the line along its top, and its frame at any t (to grow another from) */
    limb(limb: Limb) {
        const tp = this._tp, n = this._noise, id = ++this._limbs * 7.7
        const curve = new tp.CatmullRomCurve3(limb.points.map(p => new tp.Vector3(...p))), length = curve.getLength()
        const widest = Math.max(...[0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map(limb.radius)), lump = limb.lump ?? 0.16
        const sides = Math.round(clamp(Math.sqrt(widest / 0.2) * 28, 9, 32) * (0.3 + 0.7 * this._detail))
        const rows = Math.round(clamp(length / (widest * 2 * Math.PI / sides) * 0.8, 6, 150))

        const grid = (along: number, around: number) => {
            const frames = curve.computeFrenetFrames(along, false), arr = (v: Vector3): Vec => [v.x, v.y, v.z]
            const centre = Array.from({length: along + 1}, (_, i) => arr(curve.getPointAt(i / along)))
            const out = (i: number, j: number) => {
                const a = j / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), N = frames.normals[i], B = frames.binormals[i]
                return [c * N.x + s * B.x, c * N.y + s * B.y, c * N.z + s * B.z] as Vec
            }
            const point = (i: number, j: number, lift = 0): Vec => {
                const t = i / along, a = j / around * Math.PI * 2, d = out(i, j), c = Math.cos(a), s = Math.sin(a)
                const base = limb.radius(t), ridges = 1 - Math.abs(n(c * 2.4 + id, s * 2.4 + t * length * 0.5, 2))
                const r = base * (1 + lump * n(c * 1.2 + id, s * 1.2 + t * length / widest * 0.12, 3) + lump * 0.35 * (ridges * ridges - 0.5))
                const p = add(centre[i], d, r)
                return add(limb.shape ? limb.shape(p, centre[i], r, d[1]) : p, d, lift)
            }
            return {centre, out, point}
        }

        const {centre, out, point} = grid(rows, sides)
        // the bark's scan shows about a metre: on a thin limb a part of it, so its furrows stay furrows
        const around = clamp(Math.round(widest * 2 * Math.PI / 0.9), 1, 6), tile = clamp(widest * 2 * Math.PI, 0.35, 1)
        const growth = (t: number, up: number, side: number, x: number, z: number) => {
            if (this._moss <= 0) return 0
            const want = up * 0.75 + 0.75 * n(x / (widest * 3) + id, z / (widest * 3) + side * 0.6, 4) + 0.3 * n(x / (widest * 0.7), z / (widest * 0.7) + id, 2) - (1.25 - 1.5 * this._moss)
            return smoothstep(0, 0.3, want) * smoothstep(0, 0.06, t) * smoothstep(0, 0.06, 1 - t) * (limb.moss ? limb.moss(t, up, side) : 1)
        }
        this.bark.grid(rows, sides, point, true, (i, j) => [j / sides * around, i / rows * length / tile], (i, j) => {
            const t = i / rows, up = out(i, j)[1], p = point(i, j), damp = smoothstep(0.1, -0.9, up), green = growth(t, up, 0, p[0], p[2])
            const light = (1 - 0.5 * damp) * (0.88 + 0.2 * n(t * length * 2 + id, j / sides * 6, 2))
            return [light * (1 - 0.35 * green), light * (1 - 0.1 * green), light * (1 - 0.45 * green)]
        })

        for (const end of [0, 1] as const) {
            const how = limb.ends?.[end] ?? 'open'
            if (how === 'open') continue
            const i = end * rows, c = centre[i], sign = end ? 1 : -1, T = curve.getTangentAt(end), t: Vec = [T.x * sign, T.y * sign, T.z * sign]
            const rim = Array.from({length: sides}, (_, j) => point(i, j)), R = limb.radius(end)
            if (how === 'round') {
                const dome = (k: number, j: number) => { const a = k / 4 * Math.PI / 2; return add(add(c, add(rim[j], c, -1), Math.cos(a)), t, R * 0.6 * Math.sin(a)) }
                this.bark.grid(4, sides, (k, j) => dome(end ? k : 4 - k, j), true, (k, j) => [j / sides * around, (end ? length : 0) / tile + k * R * 0.3 / tile], () => [0.7, 0.68, 0.62])
                continue
            }
            // the bark turns in to the wood, and the wood stands back a little, uneven as a saw leaves it
            const inner = (j: number, k: number) => add(add(c, add(rim[j], c, -1), k), t, -R * 0.03 * (1 + n(j * 0.9 + id, k * 3 + end * 9, 2)))
            this.bark.grid(1, sides, (k, j) => k === (end ? 1 : 0) ? inner(j, 0.9) : rim[j], true, (k, j) => [j / sides * around, k * 0.05], () => [0.55, 0.5, 0.45])
            const middle = this.cut.vertex(add(c, t, -R * 0.02), t, 0.5, 0.5, [1, 1, 1]), rings = this._detail > 0.5 ? 3 : 1
            let last: number[] = []
            for (let k = 1; k <= rings; k++) {
                const ring = Array.from({length: sides}, (_, j) => {
                    const a = j / sides * Math.PI * 2, f = 0.9 * k / rings
                    return this.cut.vertex(inner(j, f), t, 0.5 + 0.5 * f * Math.cos(a), 0.5 + 0.5 * f * Math.sin(a), k === rings ? [0.72, 0.68, 0.62] : [1, 1, 1])
                })
                for (let j = 0; j < sides; j++) {
                    const a = ring[j], b = ring[(j + 1) % sides]
                    const tri = (x: number, y: number, z: number) => end ? this.cut.index.push(x, y, z) : this.cut.index.push(x, z, y)
                    if (k === 1) tri(middle, a, b)
                    else {
                        tri(last[j], a, b)
                        tri(last[j], b, last[(j + 1) % sides])
                    }
                }
                last = ring
            }
        }

        if (this._moss > 0) this._grow(length, grid, growth, rows, sides, widest)

        /** the point, the way along and a way out of the limb at t, and its radius there */
        const at = (t: number, angle: number) => {
            const p = curve.getPointAt(t), T = curve.getTangentAt(t), side = unit(cross([T.x, T.y, T.z], [0, 1, 0])), up = cross(side, [T.x, T.y, T.z])
            return {point: [p.x, p.y, p.z] as Vec, along: [T.x, T.y, T.z] as Vec, out: add([side[0] * Math.cos(angle), side[1] * Math.cos(angle), side[2] * Math.cos(angle)], up, Math.sin(angle)), radius: limb.radius(t)}
        }
        const top = Array.from({length: 17}, (_, k) => {
            const i = Math.round(k / 16 * rows)
            let best = point(i, 0)
            for (let j = 1; j < sides; j++) { const p = point(i, j); if (p[1] > best[1]) best = p }
            return best
        })
        return {at, top, length}
    }

    /** Moss: a cushion over the bark where it grows, and single shoots that break its outline */
    private _grow(length: number, grid: (rows: number, sides: number) => {out: (i: number, j: number) => Vec, point: (i: number, j: number, lift?: number) => Vec, centre: Vec[]}, growth: (t: number, up: number, side: number, x: number, z: number) => number, rows0: number, sides0: number, widest: number) {
        const n = this._noise, rows = Math.round(rows0 * 1.4), sides = Math.round(sides0 * 1.4), {out, point, centre} = grid(rows, sides)
        const high = Math.min(0.03, widest * 0.2), tile = clamp(widest * 3, 0.15, 0.5), around = Math.max(1, Math.round(widest * 2 * Math.PI / tile))
        const grown = Array.from({length: rows + 1}, (_r, i) => Array.from({length: sides}, (_s, j) => {
            const p = point(i, j), d = out(i, j)
            return growth(i / rows, d[1], (p[2] - centre[i][2]) / widest, p[0], p[2])
        }))
        const g = (i: number, j: number) => grown[i][j % sides]
        const lift = (i: number, j: number) => {
            const p = point(i, j), bumps = 0.75 + 0.5 * n(p[0] / high / 2.4, (p[2] + p[1]) / high / 2.4, 2)
            return g(i, j) * high * bumps - high * 0.25 * (1 - g(i, j))
        }
        const shade = (i: number, j: number, k = 1): Vec => {
            const p = point(i, j), v = (0.72 + 0.4 * g(i, j) + 0.25 * n(p[0] * 9, p[2] * 9, 2)) * k
            return [v * 1.05, v, v * 0.8]
        }
        this.moss.grid(rows, sides, (i, j) => point(i, j, lift(i, j)), true, (i, j) => [j / sides * around, i / rows * length / tile], (i, j) => shade(i, j),
            (i, j) => Math.max(g(i, j), g(i + 1, j), g(i, j + 1), g(i + 1, j + 1)) > 0.02)
        if (this._detail < 0.5) return
        const cells: [number, number][] = []
        for (let i = 0; i < rows; i++) for (let j = 0; j < sides; j++) if (g(i, j) > 0.35) cells.push([i, j])
        // (a thin limb beside a thick one needs fewer)
        const shoots = Math.min((this._limbs > 1 ? 500 : 1800) * this._detail, cells.length * 1.5)
        for (let k = 0; k < shoots; k++) {
            const [i, j] = cells[Math.floor(this._random() * cells.length)], a = point(i, j, lift(i, j)), b = point(i + 1, j + 1 === sides ? 0 : j + 1, lift(i + 1, j + 1)), f = this._random()
            const foot = add(add(a, add(b, a, -1), f), out(i, j), -high * 0.15), h = high * this.random(0.5, 1.15)
            const way = unit(add(out(i, j), [this.random(-0.7, 0.7), this.random(-0.1, 0.5), this.random(-0.7, 0.7)])), side = unit(cross(way, [this.random(-1, 1), this.random(-1, 1), this.random(-1, 1)])), w = h * 0.16
            const u = this._random(), v = this._random(), dark = shade(i, j, 0.75), light = shade(i, j, this.random(1.1, 1.5)), up = unit(add(out(i, j), way, 0.5))
            const a0 = this.moss.vertex(add(foot, side, -w), up, u, v, dark), a1 = this.moss.vertex(add(foot, side, w), up, u + 0.02, v, dark), a2 = this.moss.vertex(add(foot, way, h), up, u + 0.01, v + 0.05, light)
            // seen from both sides, lit as the cushion it stands on
            this.moss.index.push(a0, a1, a2, a1, a0, a2)
        }
    }

    /** The object, its lowest point at `ground` (left where it is without one) */
    async object(name: string, viewer: ThreeViewer | undefined, onGround: boolean, line: Vec[]): Promise<Object3D> {
        const tp = this._tp, materials = await woodMaterials(tp, viewer), root = new tp.Object3D()
        root.name = name
        let low = 0
        if (onGround) {
            low = Infinity
            for (const s of [this.bark, this.cut, this.moss]) for (let i = 1; i < s.position.length; i += 3) low = Math.min(low, s.position[i])
        }
        for (const key of ['bark', 'cut', 'moss'] as const) {
            const surface = this[key]
            if (!surface.index.length) continue
            if (low) for (let i = 1; i < surface.position.length; i += 3) surface.position[i] -= low
            const mesh: Mesh = new tp.Mesh(surface.geometry(tp), materials[key])
            mesh.name = materials[key].name
            mesh.castShadow = mesh.receiveShadow = true
            root.add(mesh)
        }
        // the line along its top, for what walks or drives on it
        root.userData.topLine = line.map(p => [p[0], p[1] - low, p[2]].map(v => Math.round(v * 1e4) / 1e4))
        return root
    }
}

type Materials = Record<'bark' | 'cut' | 'moss', PhysicalMaterial>
/** one set per viewer (and per threepipe, where there is no viewer): every log shares it */
const made = new WeakMap<object, Promise<Materials>>()

/** The materials: bark, the cut wood and moss, each with its role. Without a viewer, or offline, in plain colours. */
export function woodMaterials(tp: Threepipe, viewer: ThreeViewer | undefined): Promise<Materials> {
    const key = viewer ?? tp
    let p = made.get(key)
    if (!p) made.set(key, p = makeMaterials(tp, viewer))
    return p
}

async function makeMaterials(tp: Threepipe, viewer: ThreeViewer | undefined): Promise<Materials> {
    const texture = async(file: string, color = false) => {
        if (!viewer) return null
        const t = await Promise.resolve(viewer.import<Texture>(TEXTURES + file)).catch(() => undefined)
        if (!(t as any)?.isTexture) {
            console.warn('forest-wood: ' + file + ' did not load, a plain colour stands in')
            return null
        }
        t!.wrapS = t!.wrapT = tp.RepeatWrapping
        t!.colorSpace = color ? tp.SRGBColorSpace : tp.LinearSRGBColorSpace
        t!.anisotropy = 8
        t!.userData.disposeOnIdle = false
        t!.needsUpdate = true
        return t!
    }
    const [barkMap, barkNormal, barkRough, mossMap, mossNormal] = await Promise.all([texture('bark-color.webp', true), texture('bark-normal.webp'), texture('bark-roughness.webp'), texture('moss-color.webp', true), texture('moss-normal.webp')])
    const material = (name: string, role: string, plain: string, maps: {map?: Texture | null, normalMap?: Texture | null, roughnessMap?: Texture | null}, tint = '#ffffff') => {
        const m = new tp.PhysicalMaterial({name, color: maps.map ? tint : plain, roughness: 1, metalness: 0, vertexColors: true, ...maps})
        m.userData.role = role
        // shared by every log: kept when the last one is taken away
        m.userData.disposeOnIdle = false
        return m
    }
    const bark = material('Bark', 'bark', '#6b5541', {map: barkMap, normalMap: barkNormal, roughnessMap: barkRough}, '#e6dccf')
    bark.normalScale.set(1.5, 1.5)
    const cut = material('Cut wood', 'wood', '#b58f63', {map: ringTexture(tp)}, '#ffffff')
    const moss = material('Moss', 'leaf', '#6f8a35', {map: mossMap, normalMap: mossNormal}, '#cdc9a2')
    return {bark, cut, moss}
}

/** The rings of a sawn end: uneven, darker to the middle, with a few cracks */
function ringTexture(tp: Threepipe): Texture {
    const size = 256, data = new Uint8Array(size * size * 4), n = noise(5)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size * 2 - 1, v = (y + 0.5) / size * 2 - 1, a = Math.atan2(v, u), r = Math.hypot(u, v) * (1 + 0.05 * n(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 2))
        const f = r * 17 + 0.5 * n(u * 2, v * 2, 2), ring = smoothstep(0.55, 0.95, f - Math.floor(f)), grain = n(a * 20, r * 3, 2)
        const crack = smoothstep(0.05, 0, Math.abs(Math.sin(a * 2.5 + 0.5 * n(r * 4, 3, 2))) * r) * smoothstep(0.1, 0.3, r)
        const k = (1 - 0.3 * ring) * (0.82 + 0.18 * smoothstep(0, 0.6, r)) * (1 + 0.1 * grain) * (1 - 0.55 * crack), i = (y * size + x) * 4
        data[i] = clamp(198 * k, 0, 255)
        data[i + 1] = clamp(160 * k, 0, 255)
        data[i + 2] = clamp(116 * k, 0, 255)
        data[i + 3] = 255
    }
    const t = new tp.DataTexture(data, size, size)
    t.colorSpace = tp.SRGBColorSpace
    t.magFilter = tp.LinearFilter
    t.minFilter = tp.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.needsUpdate = true
    t.userData.disposeOnIdle = false
    return t
}
