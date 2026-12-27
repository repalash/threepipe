import {
    BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, Object3D, PhysicalMaterial, Quaternion, Vector3,
} from 'threepipe'
import {TILE} from '../sim/defs.js'
import {Ground, heightAt} from '../sim/map.js'
import type {Building, World} from '../sim/world.js'

// The key art's meadow: the cottage editor's garden stage (Palash's Meadow cottage, work/garden.js and editor.js; MIT)
// ported from one lot to the whole valley. Clumps of ten grass blades, each a triangle leaning out from the clump's
// centre with its own colour; wildflowers as five-petal fans on stems in a sixth of the clumps; shrubs and small trees
// of leaf triangles round branch cylinders. As in the editor, the clumps gather at the seams (a building's walls, a
// lot's fence, a field's edge, a lane, the water's bank) and thin out over the open lawn, so the ground reads as grass
// grown against things, not a carpet. The blades are geometry (no cards), one mesh per 24 m chunk and kind.
//
// What a point of ground is: the map's tile (grass or meadow only), the buildings' footprints (none under them), the
// terrain's trodden lanes (none on the worn soil, its edge a seam), the fields (crops, not grass).

const {min, max, abs, sin, cos, hypot, PI} = Math
const tau = 2 * PI
const CHUNK = 24

/** The editor's pieceRandom: a small seeded generator (mulberry32) */
function random(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** A growing float buffer (typed, so a million blades don't cost a million boxed numbers) */
class Floats {
    a = new Float32Array(3 * 1024)
    n = 0
    push3(x: number, y: number, z: number) {
        if (this.n + 3 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b }
        this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z
    }
    get array() { return this.a.subarray(0, this.n) }
}

/** The editor's foliage: triangles with a colour each (shaded .62, 1, .87 at the three corners) and one normal */
class Foliage {
    p = new Floats()
    c = new Floats()
    n = new Floats()
    tri(a: number[], b: number[], c: number[], r: number, g: number, bl: number, nx = 0, ny = 1, nz = 0) {
        this.p.push3(a[0], a[1], a[2]); this.p.push3(b[0], b[1], b[2]); this.p.push3(c[0], c[1], c[2])
        for (const k of [0.62, 1, 0.87]) { this.c.push3(r * k, g * k, bl * k); this.n.push3(nx, ny, nz) }
    }
    mesh(name: string, material: PhysicalMaterial): Mesh | null {
        if (!this.p.n) return null
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(this.p.array, 3))
        g.setAttribute('normal', new Float32BufferAttribute(this.n.array, 3))
        g.setAttribute('color', new Float32BufferAttribute(this.c.array, 3))
        g.computeBoundingSphere()
        const m = new Mesh(g, material)
        m.name = name
        m.castShadow = false
        m.receiveShadow = true
        m.userData.userSelectable = false
        return m
    }
}

/** A rectangle the grass keeps off and gathers at (x0, z0)-(x1, z1); `edge` a fence or wall to grow against */
export interface Obstacle {x0: number, z0: number, x1: number, z1: number, kind: 'wall' | 'lot' | 'field'}

export interface MeadowOptions {
    /** where the grass grows: discs (x, z, radius) round what the shots look at */
    areas: [number, number, number][]
    /** clump tries per square metre (the editor's Grass × 7: 1.5 × 7) */
    tries?: number
    /** the obstacles beyond the buildings (the key art's own lots, fences, paths) */
    obstacles?: Obstacle[]
    /** the trodden weight per tile corner (TerrainView.troddenData) */
    trodden?: Float32Array
    /** buildings drawn by the key art itself (their own obstacles given) */
    skip?: Set<number>
    seed?: number
}

export interface MeadowMaterials {Blades: PhysicalMaterial, Bloom: PhysicalMaterial, Leaves: PhysicalMaterial, Oak: PhysicalMaterial}

/** The editor's materials for the scatter (materials.js `palette`: Blades, Bloom, Leaves, Oak) */
export function meadowMaterials(): MeadowMaterials {
    const color = (hex: string) => new Color().setStyle(hex, 'srgb')
    const mat = (name: string, o: any) => {
        const m = new PhysicalMaterial({roughness: 0.89, ...o})
        m.name = name
        m.userData.disposeOnIdle = false
        return m
    }
    return {
        Blades: mat('Meadow blades', {color: '#ffffff', side: DoubleSide, vertexColors: true, emissive: color('#2a2c10')}),
        Bloom: mat('Meadow bloom', {color: '#ffffff', side: DoubleSide, vertexColors: true}),
        Leaves: mat('Garden leaves', {color: '#ffffff', side: DoubleSide, vertexColors: true, emissive: color('#41411a')}),
        Oak: mat('Garden oak', {color: color('#876245')}),
    }
}

export class KeyartMeadow {
    readonly root = new Object3D()
    blades = 0
    flowers = 0
    private _obstacles: Obstacle[] = []
    /** per tile: the obstacles within 2 tiles (indices) */
    private _near = new Map<number, number[]>()

    constructor(private _world: World, readonly materials: MeadowMaterials, private _opts: MeadowOptions) {
        this.root.name = 'Key-art meadow'
    }

    private _index() {
        const m = this._world.map
        const obs: Obstacle[] = []
        for (const b of this._world.buildings.values()) if (b.type === 'farm' || !this._opts.skip?.has(b.id)) obs.push(...this._ofBuilding(b))
        obs.push(...this._opts.obstacles ?? [])
        this._obstacles = obs
        obs.forEach((o, i) => {
            for (let tz = Math.floor(o.z0 / TILE) - 2; tz <= Math.floor(o.z1 / TILE) + 2; tz++) for (let tx = Math.floor(o.x0 / TILE) - 2; tx <= Math.floor(o.x1 / TILE) + 2; tx++) {
                if (tx < 0 || tz < 0 || tx >= m.w || tz >= m.h) continue
                const k = tz * m.w + tx
                let l = this._near.get(k)
                if (!l) this._near.set(k, l = [])
                l.push(i)
            }
        })
    }

    /** A building's footprint (walls and fields keep the grass off; a lot's edge is a seam) */
    private _ofBuilding(b: Building): Obstacle[] {
        const x0 = b.tx * TILE, z0 = b.tz * TILE, x1 = x0 + b.w * TILE, z1 = z0 + b.h * TILE
        if (b.type === 'farm') return [{x0, z0, x1, z1, kind: 'field'}]
        return [{x0, z0, x1, z1, kind: 'wall'}]
    }

    /** distance to the nearest wall (inside: negative), to the nearest lot edge or field edge (seams) */
    private _dist(x: number, z: number): [number, number] {
        const m = this._world.map
        const l = this._near.get(Math.floor(z / TILE) * m.w + Math.floor(x / TILE))
        let wall = 100, edge = 100
        if (l) for (const i of l) {
            const o = this._obstacles[i]
            const dx = max(o.x0 - x, x - o.x1), dz = max(o.z0 - z, z - o.z1)
            const out = hypot(max(0, dx), max(0, dz)), inside = min(0, max(dx, dz))
            const d = out + inside
            if (o.kind === 'wall') {
                wall = min(wall, d)
            } else if (o.kind === 'field') {
                wall = min(wall, d + 0.15)
                edge = min(edge, abs(d))
            } else {
                edge = min(edge, abs(d))
            }
        }
        return [wall, edge]
    }

    /** the trodden weight at a point (bilinear over the tile corners) */
    private _trodden(x: number, z: number): number {
        const t = this._opts.trodden
        if (!t) return 0
        const m = this._world.map, W = m.w + 1
        const fx = min(m.w - 1e-3, max(0, x / TILE)), fz = min(m.h - 1e-3, max(0, z / TILE))
        const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz
        return (t[iz * W + ix] * (1 - u) + t[iz * W + ix + 1] * u) * (1 - v) + (t[(iz + 1) * W + ix] * (1 - u) + t[(iz + 1) * W + ix + 1] * u) * v
    }

    private _grassy(x: number, z: number): boolean {
        const m = this._world.map
        const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE)
        if (tx < 0 || tz < 0 || tx >= m.w || tz >= m.h) return false
        const g = m.ground[tz * m.w + tx]
        return g === Ground.Grass || g === Ground.Meadow
    }

    /** Grows the meadow over the areas (a few seconds for the town) */
    build() {
        this._index()
        const m = this._world.map
        const rand = random((this._opts.seed ?? 7) + 248)
        const tries = this._opts.tries ?? 10.5
        const chunks = new Map<number, {blades: Foliage, flowers: Foliage}>()
        const chunkOf = (x: number, z: number) => {
            const k = Math.floor(z / CHUNK) * 4096 + Math.floor(x / CHUNK)
            let c = chunks.get(k)
            if (!c) chunks.set(k, c = {blades: new Foliage(), flowers: new Foliage()})
            return c
        }
        const covered = (x: number, z: number) => this._opts.areas.some(([ax, az, r]) => (x - ax) ** 2 + (z - az) ** 2 < r * r)
        // the areas' bounds, walked in 1 m cells (each cell its share of tries)
        let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity
        for (const [ax, az, r] of this._opts.areas) { bx0 = min(bx0, ax - r); bz0 = min(bz0, az - r); bx1 = max(bx1, ax + r); bz1 = max(bz1, az + r) }
        bx0 = max(0, Math.floor(bx0)); bz0 = max(0, Math.floor(bz0)); bx1 = min(m.w * TILE, Math.ceil(bx1)); bz1 = min(m.h * TILE, Math.ceil(bz1))
        for (let cz = bz0; cz < bz1; cz++) for (let cx = bx0; cx < bx1; cx++) {
            if (!covered(cx + 0.5, cz + 0.5) || !this._grassy(cx + 0.5, cz + 0.5)) continue
            let n = Math.floor(tries) + (rand() < tries % 1 ? 1 : 0)
            while (n-- > 0) {
                const x = cx + rand(), z = cz + rand()
                const [wd, e0] = this._dist(x, z)
                // a lane: none on its worn middle, its edge a seam (the editor's path: clear within .79 m)
                const tr = this._trodden(x, z)
                if (wd < 0.27 || tr > 0.42 + rand() * 0.12) continue
                const laneEdge = tr > 0.12 ? (0.42 - tr) * 3 : 100
                // the water's bank a seam too
                const y = heightAt(m, x, z)
                const bankW = (y - m.waterLevel) * 1.2
                const e = min(e0, laneEdge, bankW)
                if (!this._grassy(x, z) || bankW < 0.2) continue
                const bank = min(wd - 0.26, e)
                if (bank > 0.47 && rand() > 0.14 + 0.067 * sin(x * 4 + sin(z * 2))) continue
                const height = (0.12 + rand() * 0.34) * (bank < 0.5 ? 1 : 0.7)
                const hue = rand(), l = 0.68 + rand() * 0.6
                const {blades, flowers} = chunkOf(x, z)
                for (let j = 0; j < 10; j++) {
                    const a = rand() * tau, bx = x + 0.085 * cos(a), bz = z + 0.085 * sin(a), len = height * (0.38 + rand() * 0.75)
                    const r = 0.009 + rand() * 0.015, dx = sin(a) * r, dz = -cos(a) * r
                    const y0 = heightAt(m, bx, bz)
                    blades.tri([bx - dx, y0 + 0.012, bz - dz], [bx + cos(a) * len * 0.56, y0 + len, bz + sin(a) * len * 0.56], [bx + dx, y0 + 0.012, bz + dz],
                        (0.135 + 0.18 * hue) * l, (0.245 + 0.12 * hue) * l, 0.039 * l, 0.34 * cos(a), 0.88, 0.34 * sin(a))
                    this.blades++
                }
                if (rand() < 0.175) {
                    const k = 2 + Math.floor(rand() * 5)
                    for (let j = 0; j < k; j++) {
                        const fx = x + rand() * 0.22 - 0.11, fz = z + rand() * 0.22 - 0.11, top = height * (0.7 + rand() * 0.6), r = 0.017 + rand() * 0.023
                        const y0 = heightAt(m, fx, fz)
                        blades.tri([fx - 0.005, y0 + 0.02, fz], [fx, y0 + top, fz], [fx + 0.005, y0 + 0.02, fz], 0.19, 0.28, 0.04)
                        for (let q = 0; q < 5; q++) {
                            const a = q * tau / 5
                            flowers.tri([fx, y0 + top, fz], [fx + r * cos(a), y0 + top + 0.01, fz + r * sin(a)], [fx + r * cos(a + 1), y0 + top + 0.01, fz + r * sin(a + 1)], 1, 0.87, j % 3 ? 0.63 : 0.075)
                        }
                        this.flowers++
                    }
                }
            }
        }
        for (const c of chunks.values()) {
            const b = c.blades.mesh('Meadow', this.materials.Blades)
            if (b) this.root.add(b)
            const f = c.flowers.mesh('Wildflowers', this.materials.Bloom)
            if (f) this.root.add(f)
        }
    }
}

/**
 * The editor's garden trees and shrubs (garden.js `crown`, `branch`): a crown is leaf pairs scattered in an ellipsoid,
 * lit from its outside; a tree a six-step trunk with three forks a step, each fork two tips and a crown on each
 */
export class GardenPlants {
    readonly root = new Object3D()
    private _leaves = new Foliage()
    private _trunks: Matrix4[] = []
    private _rand: () => number
    constructor(readonly materials: MeadowMaterials, seed = 7) {
        this.root.name = 'Garden plants'
        this._rand = random(seed + 248)
    }

    private _branch(a: Vector3, b: Vector3, r: number) {
        const v = b.clone().sub(a)
        const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v.clone().normalize())
        this._trunks.push(new Matrix4().compose(a.clone().lerp(b, 0.5), q, new Vector3(r, v.length() + r * 0.4, r)))
    }

    private _crown(center: Vector3, r: number, num: number) {
        const rand = this._rand, V = (x: number, y: number, z: number) => new Vector3(x, y, z)
        for (let i = 0; i < num; i++) {
            const y = 2 * rand() - 1, a = tau * rand(), s = Math.sqrt(1 - y * y)
            const dx = cos(a) * s, dz = sin(a) * s, rad = r * Math.cbrt(rand())
            const p = center.clone().add(V(dx * rad, y * rad * 0.76, dz * rad))
            const l = (0.71 + 0.5 * rand() + 0.31 * y), olive = rand() * 0.11
            for (let j = 0; j < 3; j++) {
                const b = a + j * 2.09, r1 = min(0.15, r * 0.35) * (0.6 + rand() * 0.65)
                const tip = p.clone().add(V(cos(b) * r1, (rand() - 0.48) * r1, sin(b) * r1))
                const mm = p.clone().lerp(tip, 0.52), across = V(-sin(b), 0.16, cos(b)).multiplyScalar(r1 * 0.31)
                const shade = [(0.129 + olive) * l, 0.285 * l, 0.032 * l, dx, 0.56 + y * 0.6, dz] as const
                this._leaves.tri(p.toArray(), tip.toArray(), mm.clone().add(across).toArray(), ...shade)
                this._leaves.tri(p.toArray(), mm.sub(across).toArray(), tip.toArray(), ...shade)
            }
        }
    }

    /** a shrub of radius r (the editor's: six crowns in a ring) standing on the ground at (x, y, z) */
    shrub(x: number, y: number, z: number, r: number) {
        r = min(r, 0.71)
        for (let j = 0; j < 6; j++) {
            const a = tau * j / 6
            this._crown(new Vector3(x + cos(a) * r * 0.42, y + 0.25 + r * this._rand() * 0.59, z + sin(a) * r * 0.42), r * 0.56, 84)
        }
    }

    /** a garden tree with room r (the editor's: up to 1.8 m reach, 5.3 m tall) */
    tree(x: number, y0: number, z: number, room: number) {
        const rand = this._rand, V = (a: number, b: number, c: number) => new Vector3(a, b, c)
        const r = min(1.8, room), height = min(5.3, 1.28 + r * 2.35)
        let p = V(x, y0, z)
        for (let j = 0; j < 6; j++) {
            const q = V(x + 0.067 * sin(j * 2), y0 + height * (0.31 + 0.11 * j), z + 0.065 * cos(j))
            this._branch(p, q, 0.117 - 0.013 * j)
            p = q
            for (let k = 0; k < 3; k++) {
                const a = j * 2.4 + k * tau / 3, reach = r * (0.47 + 0.18 * rand()) * (1 - j * 0.079)
                const fork = q.clone().add(V(cos(a) * reach * 0.6, height * 0.095, sin(a) * reach * 0.6))
                this._branch(q, fork, 0.042 - 0.003 * j)
                for (const sign of [-1, 1]) {
                    const tip = fork.clone().add(V(cos(a + sign * 0.65) * reach * 0.4, height * (0.075 + 0.07 * rand()), sin(a + sign * 0.65) * reach * 0.4))
                    this._branch(fork, tip, 0.021)
                    this._crown(tip, r * 0.39, 56)
                }
            }
        }
    }

    finish() {
        if (this._trunks.length) {
            const oak = new InstancedMesh(new CylinderGeometry(0.61, 1, 1, 7), this.materials.Oak, this._trunks.length)
            this._trunks.forEach((m, i) => oak.setMatrixAt(i, m))
            oak.name = 'Branches'
            oak.castShadow = true
            oak.receiveShadow = true
            oak.computeBoundingSphere()
            this.root.add(oak)
        }
        const l = this._leaves.mesh('Leaves', this.materials.Leaves)
        if (l) { l.castShadow = true; this.root.add(l) }
    }
}
