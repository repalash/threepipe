import * as T from 'threepipe'
import {BoxGeometry, Color, InstancedMesh, Matrix4, Object3D, PhysicalMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3} from 'threepipe'
import {TEAM_COLOURS, TILE} from '../sim/defs.js'
import type {Building, World} from '../sim/world.js'
import {dyedCloth} from '../view/buildings.js'
import type {Obstacle} from './meadow.js'

// The key art's buildings from the architecture kit (files.threepipe.org/a/896b6bee2af4e5e1/, tmp/kit-review/VERDICT.md):
// its timber cottage at LOD 3 for the homes (a reed thatch with a rolled ridge, plastered panels in a sound frame, a
// stone plinth, brick chimneys), its hall and its market. Not its mill (sails through a cottage gable) or its tower
// (timber over stone). One generateBatch for all of them (shared geometry, ~8 draws). The kit builds architecture
// only, so each home's lot gets the cottage editor's yard round it here: a split-rail fence with a gate, a paved path
// from the door. Front faces -Z in the kit as in the game's grammars; the building's matrix is the game's
// (buildings.ts: its place, then its quarter turns).

export const KIT = 'https://files.threepipe.org/a/896b6bee2af4e5e1/'

const jit = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }

export interface KitPlacement {b: Building, params: Record<string, number | string>, seed: number, /** the house's offset in its lot (local z, m) */ back: number, w: number, d: number}

/** What the kit builds for a building of the game (null: the game's own grammar stays) */
export function kitParams(world: World, b: Building, i: number): KitPlacement | null {
    const owner = '#' + dyedCloth(TEAM_COLOURS[world.players[b.owner]?.colour ?? 0] ?? '#ffffff').getHexString()
    const seed = 7 + b.id
    if (b.type === 'house') {
        // a shell smaller than the lot (10 × 10 m), set back, so the yard has room for the path and the fence
        const w = 6.3 + jit(i, 1) * 1.1, d = 4.8 + jit(i, 2) * 0.7
        return {b, seed, back: 0.9, w, d, params: {family: 'house', lod: 3, era: 1500, owner, width: +w.toFixed(1), depth: +d.toFixed(1),
            rise: +(3.2 + jit(i, 3) * 0.7).toFixed(2), wealth: +(0.35 + jit(i, 4) * 0.5).toFixed(2), level: jit(i, 5) > 0.7 ? 1 : 0, age: Math.round(jit(i, 6) * 120)}}
    }
    if (b.type === 'hall') return {b, seed, back: 0, w: 13, d: 8, params: {family: 'hall', lod: 3, era: 1500, owner, footprintTiles: `[${b.w},${b.h}]`}}
    if (b.type === 'market') return {b, seed, back: 0, w: 12, d: 7, params: {family: 'market', lod: 3, era: 1500, owner, footprintTiles: `[${b.w},${b.h}]`}}
    return null
}

/** The building's matrix in the world (the game's: its place, then its quarter turns), and a local offset */
export function placeMatrix(b: Building, lx = 0, lz = 0): Matrix4 {
    return new Matrix4().makeTranslation(lx, 0, lz).premultiply(new Matrix4().makeRotationY(-b.rot * Math.PI / 2)).premultiply(new Matrix4().makeTranslation(b.x, b.y, b.z))
}

export interface KitResult {object: Object3D, yards: Object3D, obstacles: Obstacle[], replaced: Set<number>, extras: any}

/** `bare`: only its yards and what is in the way, no house (nothing of the kit is loaded) */
export async function buildKit(world: World, buildings: Building[], farms: Building[] = [], bare = false): Promise<KitResult> {
    const placements = buildings.map((b, i) => kitParams(world, b, i)).filter((p): p is KitPlacement => !!p)
    const {object, extras} = bare ? {object: new Object3D(), extras: null} : await (await import(/* @vite-ignore */ KIT + 'building.js')).generateBatch({
        provided: {threepipe: T}, mobile: false,
        buildings: placements.map(p => ({params: p.params, seed: p.seed, matrix: placeMatrix(p.b, 0, p.back)})),
    })
    object.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
    const obstacles: Obstacle[] = []
    const yards = new Yards()
    for (const p of placements) {
        const b = p.b
        // the walls (with the eaves' drip line) keep the grass off; the lot's edge is a seam (the fence)
        const turned = b.rot % 2 === 1
        const [hw, hd] = turned ? [p.d / 2 + 0.3, p.w / 2 + 0.3] : [p.w / 2 + 0.3, p.d / 2 + 0.3]
        const off = new Vector3(0, 0, p.back).applyMatrix4(new Matrix4().makeRotationY(-b.rot * Math.PI / 2))
        obstacles.push({x0: b.x + off.x - hw, x1: b.x + off.x + hw, z0: b.z + off.z - hd, z1: b.z + off.z + hd, kind: 'wall'})
        if (b.type === 'house') {
            const lw = b.w * TILE, ld = b.h * TILE
            obstacles.push({x0: b.x - lw / 2 + 0.25, x1: b.x + lw / 2 - 0.25, z0: b.z - ld / 2 + 0.25, z1: b.z + ld / 2 - 0.25, kind: 'lot'})
            yards.lot(b, p)
        }
    }
    // the fields' fences (a drawn field's outline is its own: no fence)
    for (const b of farms) if (!b.outline) yards.fence(b, 0.2)
    await yards.finish()
    return {object, yards: yards.root, obstacles, replaced: new Set([...placements.map(p => p.b.id), ...farms.map(b => b.id)]), extras}
}

/**
 * A home's yard (the cottage editor's lot): a split-rail fence a quarter metre inside the lot with a gap for the gate
 * on the front, posts every ~2 m, two rails; a path of pavers from the door to the gate
 */
export class Yards {
    readonly root = new Object3D()
    private _posts: Matrix4[] = []
    private _rails: Matrix4[] = []
    private _pavers: Matrix4[] = []

    /** a split-rail fence round a building's lot, `inset` inside its edge, the gate's gap in the front's middle */
    fence(b: Building, inset = 0.25) {
        const lw = (b.rot % 2 ? b.h : b.w) * TILE, ld = (b.rot % 2 ? b.w : b.h) * TILE
        const x0 = -lw / 2 + inset, x1 = lw / 2 - inset, z0 = -ld / 2 + inset, z1 = ld / 2 - inset
        const M = placeMatrix(b)
        const q = new Quaternion(), s = new Vector3(), pos = new Vector3()
        const post = (x: number, z: number, k: number) => {
            const h = 1.02 + jit(k, 8) * 0.12
            q.setFromAxisAngle(new Vector3(0, 1, 0), jit(k, 9) * 0.3)
            this._posts.push(new Matrix4().compose(pos.set(x, h / 2 - 0.05, z), q, s.set(0.1, h, 0.1)).premultiply(M))
        }
        const rail = (ax: number, az: number, bx: number, bz: number, k: number) => {
            const len = Math.hypot(bx - ax, bz - az)
            for (const [y, sag] of [[0.42, 0.02], [0.82, 0.015]]) {
                q.setFromAxisAngle(new Vector3(0, 1, 0), -Math.atan2(bz - az, bx - ax))
                const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (jit(k, y * 10) - 0.5) * 0.03)
                this._rails.push(new Matrix4().compose(pos.set((ax + bx) / 2, y - sag * jit(k, 11), (az + bz) / 2), q.multiply(tilt), s.set(len + 0.12, 0.075, 0.055)).premultiply(M))
            }
        }
        let k = b.id * 100
        // the four sides, the front (z0, the door's side: -z) with the gate's gap in its middle
        const side = (ax: number, az: number, bx: number, bz: number, gap: boolean) => {
            const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.1))
            for (let i = 0; i < n; i++) {
                const t0 = i / n, t1 = (i + 1) / n
                const px = ax + (bx - ax) * t0, pz = az + (bz - az) * t0, qx = ax + (bx - ax) * t1, qz = az + (bz - az) * t1
                post(px, pz, k++)
                const mid = (t0 + t1) / 2
                if (gap && Math.abs(mid - 0.5) < 0.5 / n + 1e-3) continue
                rail(px, pz, qx, qz, k)
            }
        }
        side(x0, z0, x1, z0, true)
        side(x1, z0, x1, z1, false)
        side(x1, z1, x0, z1, false)
        side(x0, z1, x0, z0, false)
        return {z0, M}
    }

    lot(b: Building, p: KitPlacement) {
        const {z0, M} = this.fence(b)
        const q = new Quaternion(), s = new Vector3(), pos = new Vector3()
        let k = b.id * 100 + 50
        // the path: pavers from the door (the house's front, set back by `back`) to the gate
        const door = p.back - p.d / 2 - 0.35
        for (let z = z0 + 0.1; z < door; z += 0.42) {
            for (const x of [-0.27, 0.27]) {
                const kk = k++
                q.setFromAxisAngle(new Vector3(0, 1, 0), (jit(kk, 12) - 0.5) * 0.25)
                this._pavers.push(new Matrix4().compose(pos.set(x + (jit(kk, 13) - 0.5) * 0.06, 0.02, z + (jit(kk, 14) - 0.5) * 0.06), q, s.set(0.46 + jit(kk, 15) * 0.08, 0.06, 0.36 + jit(kk, 16) * 0.06)).premultiply(M))
            }
        }
    }

    async finish() {
        const load = async(url: string, repeat: number) => {
            const t = await new TextureLoader().loadAsync(url)
            t.colorSpace = SRGBColorSpace
            t.wrapS = t.wrapT = RepeatWrapping
            t.anisotropy = 8
            t.repeat.setScalar(repeat)
            return t
        }
        const [wood, rock] = await Promise.all([
            load('https://files.threepipe.org/a/9e545d3dff81db6b/rough_wood_diff_2k.jpg', 1),
            load('https://files.threepipe.org/a/97e6f932f45220c1/rock_boulder_dry_diff_2k.jpg', 0.5),
        ])
        wood.rotation = Math.PI / 2
        // the editor's Fence and Paver (materials.js)
        const fence = new PhysicalMaterial({color: new Color().setStyle('#d9c0a0', 'srgb'), map: wood, roughness: 0.89})
        fence.name = 'Yard fence'
        const paver = new PhysicalMaterial({color: new Color().setStyle('#ead9be', 'srgb'), map: rock, roughness: 0.89})
        paver.name = 'Yard pavers'
        const box = new BoxGeometry(1, 1, 1)
        for (const [name, list, mat] of [['Fence posts', this._posts, fence], ['Fence rails', this._rails, fence], ['Path pavers', this._pavers, paver]] as const) {
            if (!list.length) continue
            const m = new InstancedMesh(box, mat, list.length)
            list.forEach((x, i) => m.setMatrixAt(i, x))
            m.name = name
            m.castShadow = true
            m.receiveShadow = true
            m.computeBoundingSphere()
            this.root.add(m)
        }
    }
}

/**
 * The town's wall and gate from the kit (its gate family over an open line: the longest segment takes the gatehouse,
 * coursed rubble with small varied stones, banners on the gate's towers), and over it what the kit leaves out: a
 * crenellated parapet on both faces of the wall walk (merlons 0.9 m with 0.6 m embrasures) and a battered plinth (the
 * foot of the wall sloping out 0.45 m over its lowest 1.2 m). `line` from the gate's centre along the wall, metres.
 */
export async function buildWall(gate: {x: number, z: number, y: number, along: [number, number]}, half: number, owner: string) {
    const mod = await import(/* @vite-ignore */ KIT + 'building.js')
    const rotY = Math.atan2(gate.along[1], gate.along[0])
    const M = new Matrix4().makeRotationY(-rotY).premultiply(new Matrix4().makeTranslation(gate.x, gate.y, gate.z))
    const {object} = await mod.generateBatch({provided: {threepipe: T}, mobile: false,
        buildings: [{params: {family: 'gate', lod: 3, era: 1300, owner, line: JSON.stringify([[-half, 0], [half, 0]])}, seed: 11, matrix: M}]})
    object.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
    let stone: any = null
    object.traverse((o: any) => { if (o.isMesh && o.name === 'stone') stone = o.material })
    const extra = new Object3D()
    extra.name = 'Wall parapet and batter'
    if (stone) {
        // the kit's materials read a vertex colour and a weather channel (x weathering, y drips, z soot): the extra
        // pieces carry both (UVs in metres, as the kit's maps repeat once per their span)
        const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], wea: number[] = [], idx: number[] = []
        const quad = (a: number[], b: number[], c: number[], d: number[], u: [number, number], v: [number, number], k: number) => {
            const base = pos.length / 3
            const e1 = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), e2 = new Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])
            const n = e1.clone().cross(e2).normalize()
            const shade = 0.86 + jit(k, 21) * 0.2
            for (const [p, uu, vv] of [[a, u[0], v[0]], [b, u[1], v[0]], [c, u[1], v[1]], [d, u[0], v[1]]] as const) {
                pos.push(p[0], p[1], p[2]); nor.push(n.x, n.y, n.z); uv.push(uu, vv); col.push(shade, shade, shade); wea.push(0.7, 0.25, 0)
            }
            idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
        }
        /** a box from (x0 y0 z0) to (x1 y1 z1), five faces (no bottom), UVs in metres */
        const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: number) => {
            quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, x1], [y0, y1], k)
            quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, x0], [y0, y1], k)
            quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [z1, z0], [y0, y1], k)
            quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [z0, z1], [y0, y1], k)
            quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0, x1], [z1, z0], k)
        }
        // the wall walk at 5.05 m, the wall 2 m thick (measured on the kit's gate family at its defaults): merlons on
        // both faces, clear of the gatehouse
        const top = 5.05, face = 1.0
        let k = 0
        for (const side of [-1, 1]) for (let x = -half + 0.5; x < half - 0.9; x += 1.5) {
            if (Math.abs(x + 0.45) < 6.4) continue
            const h = 0.85 + jit(k, 22) * 0.1
            const z0 = side > 0 ? face - 0.44 : -face, z1 = side > 0 ? face : -face + 0.44
            box(x, top - 0.02, z0, x + 0.9, top + h, z1, k++)
        }
        // the batter: a sloped wedge along each face, 1.2 m up and 0.45 m out
        for (const side of [-1, 1]) for (const [a, b] of [[-half, -6.4], [6.4, half]]) {
            const z0 = side * face, z1 = side * (face + 0.45)
            if (side > 0) quad([a, 0, z1], [b, 0, z1], [b, 1.2, z0], [a, 1.2, z0], [a, b], [0, 1.28], k++)
            else quad([b, 0, z1], [a, 0, z1], [a, 1.2, z0], [b, 1.2, z0], [b, a], [0, 1.28], k++)
        }
        const g = new T.BufferGeometry()
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
        g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
        g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
        g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
        g.setAttribute('weather', new T.Float32BufferAttribute(wea, 3))
        g.setIndex(idx)
        g.applyMatrix4(M)
        const mesh = new T.Mesh(g, stone)
        mesh.name = 'Merlons and batter'
        mesh.castShadow = mesh.receiveShadow = true
        extra.add(mesh)
    }
    return {object, extra}
}
