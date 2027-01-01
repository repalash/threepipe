import {stepRecess} from '../forest/fit.js'
import {Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, CircleGeometry, Euler, mergeGeometries, SRGBColorSpace, IObject3D, InstancedMesh, Matrix4, Mesh, Object3D, PhysicalMaterial, Quaternion, ThreeViewer, Vector3} from 'threepipe'
import {pickTier} from './quality.js'
import {loadTerrainLayers, terrainMaterial} from '../kit/terrain.js'
import {Noise2, smoothstep} from '../kit/noise.js'
import {loadTemplate, variants} from '../kit/models.js'
import {RingMesh} from './ring.js'
import {nextTask} from './tasks.js'
import {worldAsset} from '../kit/assets.js'
import {groundXs, CHUNK} from '../physics/sim.js'
import {rng} from '../track/procedural.js'
import type {TrackProfile} from '../track/profile.js'
import {Waters} from './water.js'
import {logPoint} from './logs.js'
import type {Biome, GroundSample} from '../biomes/types.js'
import type {Surface} from '../track/surface.js'

/** One row of the band's cross-section at an x: its z, its height offset from the profile, its zone. */
interface Row {
    z: number
    dy: number
    zone: GroundSample['zone']
}

/** Rows of the cross-section, back to front then down the face (the order the triangles are wound in). */
function rowParams(detail = 1) {
    const rows: {zone: Row['zone'], t: number}[] = []
    const push = (zone: Row['zone'], n: number, pow = 1) => {
        for (let i = 0; i < n; i++) rows.push({zone, t: Math.pow(i / n, pow)})
    }
    rows.push({zone: 'back', t: -1}) // skirt: hides the gap under the back edge
    push('back', Math.round(18 * detail), 0.8)
    push('road', 10)
    push('verge', 3)
    push('lip', 6)
    push('face', Math.round(26 * detail), 1.5)
    rows.push({zone: 'face', t: 1})
    return rows
}

/**
 * The track as a 3D band of ground, after Prime Peaks: the drivable profile extruded across the view, a dirt road
 * on it (the physics line is its centre, z = 0), grass behind and in front, a rounded turf lip at the front edge and a
 * cut face of soil and rock below it, so the profile reads as a silhouette. Streamed in chunks that match the
 * physics chunks; each chunk also carries its scatter (trees, grass, rocks) and props.
 */
export class GroundBand {
    /** The terrain material (the backdrop terrain shares it: same layers, one program). */
    material!: PhysicalMaterial
    private _chunks = new Map<number, {ground: number, props: number, placements: Map<string, Matrix4[]>, puddles: Matrix4[], oil: Matrix4[]}>()
    private _puddles?: InstancedMesh
    /** All ground chunks in one mesh, and all their props in another (render/ring.ts). */
    private _groundRing!: RingMesh
    private _propsRing?: RingMesh
    private readonly _rows: ReturnType<typeof rowParams>
    private readonly _n: Noise2
    private _templates = new Map<string, IObject3D[]>()
    building = false
    stepCentres: number[] = []
    readonly waters: Waters

    constructor(readonly viewer: ThreeViewer, readonly profile: TrackProfile, readonly biome: Biome, readonly density = 1, readonly moss = 1,
        /** The stage's surface patches (ice, oil, mud): the road is tinted where one lies. */
        readonly surface?: Surface) {
        this._rows = rowParams(biome.ground.detail)
        this._n = new Noise2(17)
        this.waters = new Waters(viewer, profile)
    }

    async init() {
        const g = this.biome.ground, low = pickTier(this.viewer) === 'low'
        const textures = await loadTerrainLayers(g.layers, low ? '1k' : g.textureRes ?? '1k', low ? 512 : undefined, g.textures)
        this.material = terrainMaterial(g.layers, textures)
        this.material.fog = !!(this.viewer.scene as any).fog
        // preload scatter models
        await Promise.all(this.biome.scatter.map(async s => {
            let t = s.make ? await s.make(this.viewer) : await loadTemplate(this.viewer, s.url ?? worldAsset(s.asset))
            if (!t) return
            if (s.material) {
                t = t.clone(true)
                const done = new Map<any, any>()
                t.traverse((o: any) => {
                    if (!o.isMesh) return
                    if (!done.has(o.material)) { const c = o.material.clone(); s.material!(c); done.set(o.material, c) }
                    o.material = done.get(o.material)
                })
            }
            if (s.tint) {
                // tinted copies of the materials (the loaded template is shared)
                t = t.clone(true)
                const tint = new Color(...s.tint), done = new Map<any, any>()
                t.traverse((o: any) => {
                    if (!o.isMesh) return
                    const m = o.material
                    if (!done.has(m)) {
                        const c = m.clone()
                        c.color?.multiply(tint)
                        done.set(m, c)
                    }
                    o.material = done.get(m)
                })
            }
            t.updateMatrixWorld(true)
            this._templates.set(s.asset + (s.material || s.tint ? ':' + s.seed : ''), s.patch ? patches((s.variants ? variants(t as any).slice(0, s.maxVariants ?? 2) : [t as any]).map(v => s.unit ? unitSize(v, s.unit) : v), {...s.patch, count: Math.ceil(s.patch.count * this.moss)}, s.seed)
                : (s.variants ? variants(t as any).slice(0, s.maxVariants ?? 2) : [t as any]).map(v => s.unit ? unitSize(v, s.unit) : v))
        }))
        this._makePools()
        const R = this._rows.length, CMAX = 230, slots = 10
        this._groundRing = new RingMesh(this.viewer, slots, R * CMAX, (R - 1) * (CMAX - 1) * 6, {position: 3, normal: 3, splat: 4, color: 3, faceD: 1}, this.material, 'Ground')
        if (this.biome.props) {
            this._propsRing = new RingMesh(this.viewer, slots, 110000, 110000, {position: 3, normal: 3, color: 3}, propsMaterial(), 'Props')
            fogify(this.viewer, this._propsRing.mesh)
        }
        const pd = this.biome.ground.puddles
        if (pd) {
            // water: dark, smooth, reflective (SSR on the high tier) in a rim of wet mud; one disc with a colour and a
            // roughness texture, so a puddle is one draw per pass
            const {map, rough} = puddleTextures(pd.water, pd.mud)
            const mat = new PhysicalMaterial({color: '#ffffff', roughness: 1, metalness: 0})
            mat.map = map
            mat.roughnessMap = rough
            mat.name = 'Puddle'
            const im = new InstancedMesh(new CircleGeometry(PUDDLE_R, 40).rotateX(-Math.PI / 2), mat, PUDDLE_CAP)
            im.count = 0
            im.name = 'Puddles'
            im.castShadow = false
            im.userData.__keepShadowDef = true // threepipe sets castShadow on add otherwise
            im.receiveShadow = true
            im.frustumCulled = false
            this.viewer.scene.addObject(im as any)
            this._puddles = im
            fogify(this.viewer, im)
        }
    }

    /** How far along the track the profile under (x, z) is read: hills and streams bend away from the road, they are not extruded. */
    private _warp(x: number, z: number) {
        const t = smoothstep(2.4, 13, Math.abs(z))
        return t ? (z < 0 ? 8 : 3.2) * t * this._n.fbm(z * 0.055 + 3, x * 0.008, 2) : 0
    }
    private _toWorld = (px: number, z: number) => { const x = px - this._warp(px, z); return px - this._warp(x, z) }
    private _dryAt = (x: number, z: number) => this._dry(x, z)

    /** Height of the profile under (x, z), with the steps of a stream's valley. */
    baseY(x: number, z: number) {
        const px = x + this._warp(x, z), y = this.profile.height(px)
        if (!this.waters.any) return y
        const v = this.waters.valley(px, 12)
        // the valley climbs behind the track, in the steps of its falls; in front it stays higher than the land around it
        return v ? y + v * (z < 0 ? 0.35 * smoothstep(-2.5, -4, z) + 1.5 * smoothstep(-7.5, -9, z) + 0.9 * smoothstep(-14, -16, z) + 1.6 * smoothstep(-22, -25, z) : 0) : y
    }

    /** How much (x, z) is on the cleared ground of a placed model, 0..1. */
    padAt(x: number, z: number) {
        let k = 0
        for (const p of this.profile.places ?? []) if (p.pad) k = Math.max(k, 1 - smoothstep(p.pad, p.pad * 1.5, Math.hypot((x - p.x) * 0.8, z - p.z * 0.8)))
        return k
    }

    private _padded(x: number, z: number, y: number) {
        if (!this.profile.places?.length || z > 0) return y
        const k = this.padAt(x, z)
        return k ? y + (this.profile.height(x) - 0.08 - y) * k : y
    }

    private _dry(x: number, z: number) {
        const f = this.biome.ground.front
        return this.baseY(x, z) + (f && z > this.lipZ(x) ? this.frontDy(x, z) : this.topDy(x, z))
    }

    /** Depth of water over the ground at (x, z); negative beside it, -99 far from any. */
    wetAt(x: number, z: number, y = this.groundAt(x, z)) {
        return this.waters.any ? this.waters.depth(x, x + this._warp(x, z), z, y, this._dryAt, this._toWorld) : -99
    }

    /** z of the lip at x (it wanders a little). */
    lipZ(x: number) {
        const g = this.biome.ground
        return g.lip + g.lipWobble * this._n.fbm(x * 0.045, 3.1, 3)
    }

    /** Height offset of the top surface (back, road, verge) at (x, z) from the profile height. */
    topDy(x: number, z: number) {
        const g = this.biome.ground
        const az = Math.abs(z)
        if (z < -g.road - 0.4) {
            const d = -z - g.road - 0.4
            const mounds = (1 - this.waters.valley(x + this._warp(x, z), 2.5)) * g.backMounds * (0.5 + 0.5 * this._n.fbm(x * 0.035, z * 0.06 + 7, 3)) * smoothstep(2, 9, d)
            // a flat shoulder behind the road, then the ground falls away to the valley (the track runs on a ridge)
            const shoulder = g.shoulder + 1.5 * this._n.fbm(x * 0.02, 13, 2)
            const t = Math.max(0, Math.min(1, (d - shoulder) / (g.back - g.road - shoulder)))
            const fall = g.backFall * (0.75 + 0.25 * this._n.fbm(x * 0.01, 21, 2)) * t * t * (3 - 2 * t)
            return -0.03 * d + mounds - fall + 0.08 * this._n.fbm(x * 0.4, z * 0.4, 2) + this._relief(x, z)
        }
        if (z <= g.road + 0.4) {
            // two ruts where the wheels run (the car's track is +-0.78 m)
            const rut = -0.05 * Math.exp(-(((az - 0.78) / 0.22) ** 2))
            const crown = -0.05 * smoothstep(g.road - 0.3, g.road + 0.4, az)
            return rut + crown - (this.stepCentres.length ? stepRecess(this.stepCentres, x, z) : 0)
        }
        const d = z - g.road - 0.4
        return -0.05 - 0.07 * d + 0.05 * this._n.fbm(x * 0.5, z * 0.5 + 3, 2) + this._relief(x, z)
    }

    private _relief(x: number, z: number) {
        const g = this.biome.ground
        return g.relief ? g.relief(x, z) * smoothstep(g.road + 0.4, g.road + 2, Math.abs(z)) * (1 - 0.8 * this.waters.valley(x + this._warp(x, z), 1)) : 0
    }

    /** The cross-section row r at x. */
    private _row(x: number, r: number, out: Row): Row {
        const g = this.biome.ground
        const p = this._rows[r]
        const lip = this.lipZ(x)
        out.zone = p.zone
        switch (p.zone) {
        case 'back': {
            if (p.t < 0) {
                out.z = -g.back - 1
                out.dy = this.topDy(x, -g.back) - 40
                break
            }
            out.z = -g.back + (g.back - g.road - 0.4) * p.t
            out.dy = this.topDy(x, out.z)
            break
        }
        case 'road': {
            out.z = -g.road - 0.4 + (2 * g.road + 0.8) * p.t
            out.dy = this.topDy(x, out.z)
            break
        }
        case 'verge': {
            out.z = g.road + 0.4 + (lip - g.lipRadius - g.road - 0.4) * p.t
            out.dy = this.topDy(x, out.z)
            break
        }
        case 'lip': {
            const z0 = lip - g.lipRadius, dy0 = this.topDy(x, z0)
            // 0 to ~112 degrees: the turf rolls over and under (an open front: only a soft shoulder)
            const a = p.t * (g.front ? 0.5 : 1.95)
            out.z = z0 + g.lipRadius * Math.sin(a)
            out.dy = dy0 - g.lipRadius * (1 - Math.cos(a))
            break
        }
        case 'face': {
            if (g.front) {
                // the open land in front: down the shoulder, then rolling ground toward the camera
                out.zone = 'front'
                out.z = lip + g.front.depth * Math.pow(p.t, 1.25)
                out.dy = this.frontDy(x, out.z)
                break
            }
            const z0 = lip - g.lipRadius, dy0 = this.topDy(x, z0)
            // under the lip the soil is cut back a little (the turf overhangs it), then the face leans out
            const depth = g.lipRadius * 1.15 + (g.faceDepth - g.lipRadius * 1.15) * p.t
            const yWorld = this.profile.height(x) + dy0 - depth
            const relief = g.faceRelief * smoothstep(0.4, 2.5, depth) * (0.6 * this._n.fbm(x * 0.22, yWorld * 0.3, 4) + 0.4 * this._n.ridged(x * 0.08, yWorld * 0.12, 3))
                    + (g.faceShape ? g.faceShape(x, yWorld) * smoothstep(0.3, 1.5, depth) : 0)
            out.z = z0 + g.lipRadius * 0.82 + g.faceLean * depth + relief
            out.dy = dy0 - depth
            break
        }
        }
        return out
    }

    /** The cut face at x, `depth` metres below the lip: its point (y, z) and the turf lip's z. */
    faceAt(x: number, depth: number) {
        const g = this.biome.ground
        const lip = this.lipZ(x), z0 = lip - g.lipRadius, dy0 = this.topDy(x, z0)
        const yWorld = this.profile.height(x) + dy0 - depth
        const relief = g.faceRelief * smoothstep(0.4, 2.5, depth) * (0.6 * this._n.fbm(x * 0.22, yWorld * 0.3, 4) + 0.4 * this._n.ridged(x * 0.08, yWorld * 0.12, 3))
                    + (g.faceShape ? g.faceShape(x, yWorld) * smoothstep(0.3, 1.5, depth) : 0)
        return {y: yWorld, z: z0 + g.lipRadius * 0.82 + g.faceLean * depth + relief, lip, top: this.profile.height(x) + dy0}
    }

    /** Ground height of the top surface at (x, z) (for props; z behind the lip). */
    groundAt(x: number, z: number) {
        const y = this._padded(x, z, this._dry(x, z))
        return this.waters.any ? this.waters.bowl(x, z, y) : y
    }

    /** Height offset of the open land in front of the lip (GroundStyle.front) at (x, z). */
    frontDy(x: number, z: number) {
        const g = this.biome.ground, f = g.front!
        const lip = this.lipZ(x), z0 = lip - g.lipRadius
        const top = this.topDy(x, z0) - g.lipRadius * (1 - Math.cos(0.5))
        const t = Math.min(1, Math.max(0, (z - lip) / f.depth))
        // a shoulder that falls away, then the meadow: it follows the track's height a little less far out (a valley
        // floor), with its own gentle rolls
        const fall = f.drop * smoothstep(0, 0.45, t) * (1 - 0.5 * this.waters.valley(x + this._warp(x, z), 14))
        const roll = (f.roll ?? 1.2) * this._n.fbm(x * 0.03 + 50, z * 0.05, 3) * smoothstep(0.2, 0.6, t)
        return top - fall + roll - 0.06 * Math.max(0, z - lip) + this._relief(x, z) - this._relief(x, z0)
    }

    normalAt(x: number, z: number, out = new Vector3()) {
        const e = 0.25
        return out.set(this.groundAt(x - e, z) - this.groundAt(x + e, z), 2 * e, this.groundAt(x, z - e) - this.groundAt(x, z + e)).normalize()
    }

    /** Builds and removes chunks so [x0, x1] is covered. */
    private _job: {i: number, gen: ReturnType<GroundBand['_build']>} | null = null

    update(x0: number, x1: number, now = false, budgetMs = 1.5) {
        const i0 = Math.floor(x0 / CHUNK), i1 = Math.floor(x1 / CHUNK)
        let changed = false
        for (const [i, c] of this._chunks) if (i < i0 - 1 || i > i1 + 1) {
            this._drop(c)
            this._chunks.delete(i)
            changed = true
        }
        // chunks build a few columns at a time within a time budget per frame (no hitch every 40 m); `now`
        // finishes everything (the start of a run)
        const t0 = performance.now()
        for (;;) {
            if (!this._job) {
                let next = NaN
                for (let i = i0; i <= i1; i++) if (!this._chunks.has(i)) { next = i; break }
                if (isNaN(next)) break
                this._job = {i: next, gen: this._build(next)}
            }
            const r = this._job.gen.next()
            if (r.done) {
                this._chunks.set(this._job.i, this._store(r.value))
                this._job = null
                changed = true
            }
            if (!now && performance.now() - t0 > budgetMs) break
        }
        if (changed) this._refill()
        this._groundRing.commit()
        this._propsRing?.commit()
    }

    /** Whether a puddle's water covers the road at x (for the splash). */
    puddleAt(x: number) {
        const c = this._chunks.get(Math.floor(x / CHUNK))
        if (!c) return false
        for (const M of c.puddles) {
            const e = M.elements, len = Math.hypot(e[0], e[1], e[2])
            if (Math.abs(x - e[12]) < 0.45 * len) return true
        }
        return false
    }

    /** True while chunks of [x0, x1] are missing or one is being built. */
    pending(x0: number, x1: number) {
        if (this._job) return true
        const i0 = Math.floor(x0 / CHUNK), i1 = Math.floor(x1 / CHUNK)
        for (let i = i0; i <= i1; i++) if (!this._chunks.has(i)) return true
        return false
    }

    /**
     * Builds the chunks of [x0, x1] in slices of `sliceMs`, yielding to the event loop between slices (no long
     * main-thread task: a page driven over a socket, such as a frame capture, keeps answering).
     */
    async ensure(x0: number, x1: number, sliceMs = 12) {
        while (this.pending(x0, x1)) {
            this.update(x0, x1, false, sliceMs)
            await nextTask()
        }
    }

    /** Oil slicks of a chunk (track/surface.ts): a chain of glossy black pools along both ruts (drawn as puddles). */
    private _oilFor(x0: number) {
        const out: Matrix4[] = []
        if (!this.biome.ground.puddles) return out
        for (const q of this.surface?.patches(x0, x0 + CHUNK) ?? []) {
            if (q.spec.kind !== 'oil') continue
            for (let x = Math.max(x0, q.x0 + 0.6); x < Math.min(x0 + CHUNK, q.x1 - 0.6); x += 1.6) for (const z of [-0.78, 0.78]) {
                const sl = this.profile.slope(x)
                const qq = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.atan(sl))
                out.push(new Matrix4().compose(new Vector3(x, this.groundAt(x, z) + 0.03, z), qq, new Vector3(1.6, 1, 0.75)))
            }
        }
        return out
    }

    /** Puddles of a chunk: in the ruts of flat stretches of road, an ellipse each (matrices of the water discs). */
    private _puddlesFor(x0: number) {
        const pd = this.biome.ground.puddles
        const out: Matrix4[] = []
        if (!pd) return out
        const rand = rng(Math.floor(x0) * 13 + 77)
        const feats = this.profile.features(x0, x0 + CHUNK)
        for (let t = 0; t < 12 && out.length < pd.perMeter * CHUNK + (rand() < (pd.perMeter * CHUNK) % 1 ? 1 : 0); t++) {
            const x = x0 + 2 + rand() * (CHUNK - 4)
            if (feats.some(f => (f.kind === 'chasm' || f.kind === 'jump' || f.kind === 'bumps') && x >= f.x0 - 2 && x <= f.x1 + 2)) continue
            const sl = this.profile.slope(x)
            if (Math.abs(sl) > 0.07 || Math.abs(this.profile.slope(x + 1.5) - sl) > 0.04) continue
            const z = (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.5)
            const len = 1.4 + rand() * 2.2, wid = 0.6 + rand() * 0.7
            const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.atan(sl)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (rand() - 0.5) * 0.3))
            out.push(new Matrix4().compose(new Vector3(x, this.groundAt(x, z) + 0.035, z), q, new Vector3(len, 1, wid)))
        }
        return out
    }

    private _store(c: {mesh: Mesh, placements: Map<string, Matrix4[]>, props?: Object3D, x0: number}) {
        const g = c.mesh.geometry, a = g.attributes
        const ground = this._groundRing.write({position: a.position.array, normal: a.normal.array, splat: a.splat.array, color: a.color.array, faceD: a.faceD.array}, a.position.count, g.index!.array)
        g.dispose()
        let props = -1
        const pm = c.props as Mesh | undefined
        if (pm && this._propsRing) {
            const pa = pm.geometry.attributes
            props = this._propsRing.write({position: pa.position.array, normal: pa.normal.array, color: pa.color.array}, pa.position.count)
            pm.geometry.dispose()
        }
        return {ground, props, placements: c.placements, puddles: this._puddlesFor(c.x0), oil: this._oilFor(c.x0)}
    }

    private _drop(c: {ground: number, props: number}) {
        this._groundRing.release(c.ground)
        this._propsRing?.release(c.props)
    }

    dispose() {
        this._job = null
        for (const c of this._chunks.values()) this._drop(c)
        this._chunks.clear()
        for (const p of this._pools.values()) for (const {im} of p.meshes) im.removeFromParent()
        this._pools.clear()
        this._groundRing?.dispose()
        this._propsRing?.dispose()
        this._puddles?.removeFromParent()
        this.waters.dispose()
    }

    /** Shows and moves the water near x. */
    flow(x: number, time: number) {
        if (this.waters.any) this.waters.update(x, time, this._dryAt, this._toWorld)
    }

    get chunkCount() {
        return this._chunks.size
    }

    private *_build(i: number): Generator<void, {mesh: Mesh, placements: Map<string, Matrix4[]>, props?: Object3D, x0: number}> {
        const x0 = i * CHUNK, x1 = x0 + CHUNK
        const xs = groundXs(this.profile, x0, x1, 0.25)
        const R = this._rows.length, C = xs.length
        const pos = new Float32Array(R * C * 3), nor = new Float32Array(R * C * 3)
        const splat = new Float32Array(R * C * 4), col = new Float32Array(R * C * 3), faceD = new Float32Array(R * C)
        const row: Row = {z: 0, dy: 0, zone: 'back'}
        const g = this.biome.ground
        const w = [0, 0, 0, 0], tint = [1, 1, 1]
        const sample: GroundSample = {x: 0, z: 0, y: 0, dy: 0, up: 1, zone: 'back', mud: 0, wet: -99}
        const feats = this.profile.features(x0, x1)
        const spots = this.surface?.patches(x0 - 2, x1 + 2) ?? []
        // the row's point at x (its zones have their own heights; the water shapes the ground under it)
        const Y = (x: number) => {
            const y = this._padded(x, row.z, this.baseY(x, row.z) + row.dy)
            return this.waters.any && row.zone !== 'face' && row.z > -g.back ? this.waters.bowl(x, row.z, y) : y
        }
        const P = (x: number, r: number, o: Vector3) => {
            this._row(x, Math.min(R - 1, Math.max(0, r)), row)
            return o.set(x, Y(x), row.z)
        }
        const pa = new Vector3(), pb = new Vector3(), dr = new Vector3(), dx = new Vector3(), n = new Vector3()
        for (let c = 0; c < C; c++) {
            if (c % 3 === 2) yield
            const x = xs[c]
            let mud = 0
            for (const f of feats) if (f.kind === 'mud') mud = Math.max(mud, smoothstep(f.x0 - 4, f.x0 + 3, x) * (1 - smoothstep(f.x1 - 3, f.x1 + 4, x)))
            const fk = feats.find(f => x >= f.x0 && x <= f.x1)?.kind
            // the top at the lip: depth below it drives the face's bands and its gradient (render/face.ts)
            const lipTop = this.topDy(x, this.lipZ(x) - g.lipRadius)
            for (let r = 0; r < R; r++) {
                const k = r * C + c
                this._row(x, r, row)
                faceD[k] = row.zone === 'face' || row.zone === 'lip' ? Math.max(0, lipTop - row.dy) : 0
                pos[k * 3] = x
                const y = pos[k * 3 + 1] = Y(x)
                pos[k * 3 + 2] = row.z
                // normal: across the rows and along x, from the same functions (seamless between chunks)
                P(x, r + 1, pa)
                P(x, r - 1, pb)
                dr.subVectors(pa, pb)
                if (dr.lengthSq() < 1e-10) dr.set(0, 0, 1)
                P(x + 0.05, r, pa)
                P(x - 0.05, r, pb)
                dx.subVectors(pa, pb)
                n.crossVectors(dr, dx).normalize()
                nor.set([n.x, n.y, n.z], k * 3)
                Object.assign(sample, {x, z: row.z, y, dy: row.dy, up: n.y, zone: row.zone, feature: fk, mud, wet: Math.abs(row.z) < 40 ? this.wetAt(x, row.z, y) : -99})
                w.fill(0)
                w[0] = 1
                tint[0] = tint[1] = tint[2] = 1
                g.paint(sample, w, tint)
                // a surface patch on the road (ice, an oil slick, mud): its tint over the road and its edges, soft at the ends
                if (spots.length && (row.zone === 'road' || row.zone === 'verge')) for (const q of spots) {
                    const along = Math.min(x - q.x0, q.x1 - x)
                    if (along < -0.8) continue
                    const k2 = Math.min(1, (along + 0.8) / 1.6) * (1 - smoothstep(g.road + 0.2, g.road + 0.9, Math.abs(row.z)))
                    for (let j = 0; j < 3; j++) tint[j] *= 1 + (q.spec.tint[j] - 1) * k2
                }
                splat.set(w, k * 4)
                col.set(tint, k * 3)
            }
        }
        const index = new Uint32Array((R - 1) * (C - 1) * 6)
        let q = 0
        for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) {
            const a = r * C + c, b = a + 1, cc = a + C, d = cc + 1
            index.set([a, cc, b, b, cc, d], q)
            q += 6
        }
        const geo = new BufferGeometry()
        geo.setAttribute('position', new BufferAttribute(pos, 3))
        geo.setAttribute('normal', new BufferAttribute(nor, 3))
        geo.setAttribute('splat', new BufferAttribute(splat, 4))
        geo.setAttribute('color', new BufferAttribute(col, 3))
        geo.setAttribute('faceD', new BufferAttribute(faceD, 1))
        geo.setIndex(new BufferAttribute(index, 1))
        geo.computeBoundingBox()
        geo.computeBoundingSphere()
        const mesh = new Mesh(geo, this.material)
        mesh.name = 'Ground ' + i
        mesh.castShadow = true
        mesh.receiveShadow = true
        yield
        const sc = yield* this._scatter(i, x0, x1, feats)
        return {mesh, ...sc, x0}
    }

    /**
     * Placements of a chunk, per scatter pool (an asset variant). The pools are global instanced meshes, refilled
     * from the live chunks when one is added or removed: a few draw calls per model for the whole visible track,
     * and nothing to allocate or free while driving.
     */
    private *_scatter(i: number, x0: number, x1: number, feats: ReturnType<TrackProfile['features']>): Generator<void, {placements: Map<string, Matrix4[]>, props?: Object3D}> {
        const out = new Map<string, Matrix4[]>()
        const g = this.biome.ground
        let work = 0
        for (const [si, s] of this.biome.scatter.entries()) {
            const vs = this._templates.get(s.asset + (s.material || s.tint ? ':' + s.seed : ''))
            if (!vs?.length) continue
            const rand = rng(i * 7349 + s.seed * 131 + 5)
            if (s.onLogs) {
                // on the flanks of the fallen logs, standing out from the bark
                for (const log of this.profile.logs ?? []) for (let x = Math.max(x0, log.x0 + 0.5); x < Math.min(x1, log.x1 - 0.8); x += 1 / s.perMeter) {
                    const side = rand() < 0.5 ? -1 : 1, a = side * (0.72 + 0.75 * rand() ** 1.5)
                    if (s.density && rand() > s.density(x, side * 3)) continue
                    const {p, n: nn} = logPoint(log, x + rand() * 0.2, a), sc = s.scale[0] + (s.scale[1] - s.scale[0]) * rand(), k = Math.floor(rand() * vs.length)
                    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rand() * 6.28).premultiply(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), nn))
                    const key = si + ':' + k
                    if (!out.has(key)) out.set(key, [])
                    out.get(key)!.push(new Matrix4().compose(p.addScaledVector(nn, -(s.sink ?? 0) * sc), q, new Vector3(sc, sc, sc)))
                }
                continue
            }
            const count = s.perMeter * this.density * (x1 - x0)
            const tries = Math.ceil(count * 3)
            let placed = 0
            for (let t = 0; t < tries && placed < count; t++) {
                if (++work % 150 === 0) yield
                const x = x0 + rand() * (x1 - x0)
                const z = s.lip ? this.lipZ(x) - g.lipRadius * 0.4 - rand() * 0.3
                    : s.front ? this.lipZ(x) + s.z[0] + rand() * (s.z[1] - s.z[0]) : s.z[0] + rand() * (s.z[1] - s.z[0])
                if (s.offRoad && Math.abs(z) < g.road + 0.7) continue
                if (!s.lip && !s.front && z > this.lipZ(x) - 0.15) continue
                if (s.avoid && feats.some(f => s.avoid!.includes(f.kind) && x >= f.x0 - 3 && x <= f.x1 + 3)) continue
                const wet = this.waters.any ? this.wetAt(x, z) : -99
                if (s.water ? wet < s.water[0] || wet > s.water[1] || !this.waters.valley(x + this._warp(x, z), 3) : wet > -0.06) continue
                if (s.density && rand() > s.density(x, z)) continue
                if (this.padAt(x, z) > rand() * 0.9 + 0.1) continue
                const sc = s.scale[0] + (s.scale[1] - s.scale[0]) * rand()
                const nrm = this.normalAt(x, z)
                if (nrm.y < 0.55 && !s.lip) continue
                const k = Math.floor(rand() * vs.length)
                const qa = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), nrm).slerp(new Quaternion(), 1 - (s.align ?? 0))
                const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rand() * Math.PI * 2).premultiply(qa)
                const key = si + ':' + k
                let list = out.get(key)
                if (!list) out.set(key, list = [])
                list.push(new Matrix4().compose(new Vector3(x, this.groundAt(x, z) - (s.sink ?? 0) * sc, z), q, new Vector3(sc, sc, sc)))
                placed++
            }
        }
        let props: Object3D | undefined
        if (this.biome.props) {
            const holder = new Object3D()
            holder.name = 'Props ' + i
            const ctx = {
                x0, x1, features: feats, rand: rng(i * 911 + 3),
                groundAt: (x: number, z: number) => this.groundAt(x, z),
                faceAt: (x: number, d: number) => this.faceAt(x, d),
                lipZ: (x: number) => this.lipZ(x),
                road: this.biome.ground.road,
                density: this.density,
                normalAt: (x: number, z: number, o?: Vector3) => this.normalAt(x, z, o),
                add: (o: any) => holder.add(o),
            }
            // each prop builder in its own time slice (grass and detail are thousands of samples)
            for (const f of Array.isArray(this.biome.props) ? this.biome.props : [this.biome.props]) {
                yield
                f(ctx)
            }
            props = mergeProps(holder, i)
        }
        return {placements: out, props}
    }

    private _pools = new Map<string, {meshes: {im: InstancedMesh, local: Matrix4}[]}>()

    /** Creates the global instanced meshes of every scatter variant. */
    private _makePools() {
        this.biome.scatter.forEach((s, si) => {
            const vs = this._templates.get(s.asset + (s.material || s.tint ? ':' + s.seed : ''))
            if (!vs) return
            const cap = Math.ceil(s.perMeter * CHUNK * 5 / vs.length * 1.6) + 16
            vs.forEach((v, k) => {
                const rootInv = new Matrix4().copy(v.matrixWorld).invert()
                const meshes: {im: InstancedMesh, local: Matrix4}[] = []
                v.traverse((c: any) => {
                    if (!c.isMesh || !c.geometry) return
                    const im = new InstancedMesh(c.geometry, c.material, cap)
                    im.count = 0
                    im.name = `${s.asset} ${k}:${c.name}`
                    im.castShadow = s.castShadow ?? true
                    im.receiveShadow = true
                    im.frustumCulled = false
                    // the list changes with the view, the plants stay where they are (VelocityBufferPlugin)
                    im.userData.staticInstances = true
                    // alpha-tested cards draw after the opaque meshes: the G-buffer and velocity passes switch their
                    // shader variant (alpha map on/off) at each change, which costs far more than the draw itself
                    if (c.material?.alphaTest > 0) im.renderOrder = 1
                    this.viewer.scene.addObject(im as any)
                    meshes.push({im, local: new Matrix4().multiplyMatrices(rootInv, c.matrixWorld)})
                })
                this._pools.set(si + ':' + k, {meshes})
            })
        })
        fogify(this.viewer, this.viewer.scene as any)
    }

    private _refill() {
        if (this._puddles) {
            let n = 0
            for (const c of this._chunks.values()) for (const M of [...c.puddles, ...c.oil]) {
                if (n >= PUDDLE_CAP) break
                this._puddles.setMatrixAt(n++, M)
            }
            this._puddles.count = n
            this._puddles.instanceMatrix.needsUpdate = true
        }
        this._seen.x = NaN
    }

    private _seen = {x: NaN, w: 0}
    private _m = new Matrix4()

    /**
     * Draws only the scatter the camera sees: it looks along -z at x from `d` metres, with `w` metres of track across the
     * screen. What casts a shadow is kept as far as its shadow reaches into the view (ScatterSpec.reach).
     */
    cull(x: number, w: number, d: number) {
        // (a margin of 3 m each side, so that it runs every 2.5 m of track)
        if (Math.abs(x - this._seen.x) < 2.5 && Math.abs(w - this._seen.w) < 1.5) return
        this._seen.x = x
        this._seen.w = w
        for (const [key, pool] of this._pools) {
            const s = this.biome.scatter[parseInt(key)], size = s.scale[1] * (s.unit === 'width' ? 0.6 : 1) + 1.5
            const reach = s.castShadow === false ? 0 : s.reach ?? s.scale[1]
            let n = 0
            const cap = pool.meshes[0]?.im.instanceMatrix.count ?? 0
            for (const [ci, c] of this._chunks) {
                const list = c.placements.get(key)
                if (!list || (ci + 1) * CHUNK < x - 2.2 * w - size || ci * CHUNK > x + 2.2 * w + size + reach) continue
                for (const M of list) {
                    const e = M.elements, half = w / 2 * Math.max(0.15, 1 - e[14] / d) + size + 1.5
                    // the sun stands ahead (+x) and behind the track: shadows fall toward -x
                    if (e[12] < x - half || e[12] > x + half + reach || n >= cap) continue
                    for (const {im, local} of pool.meshes) im.setMatrixAt(n, this._m.multiplyMatrices(M, local))
                    n++
                }
            }
            for (const {im} of pool.meshes) {
                if (!n && !im.count) continue
                im.count = n
                im.visible = n > 0
                im.instanceMatrix.clearUpdateRanges()
                im.instanceMatrix.addUpdateRange(0, n * 16)
                im.instanceMatrix.needsUpdate = true
            }
        }
    }

    /** Triangles on screen per scattered model, the most first. */
    weights() {
        const by = new Map<string, number>()
        for (const p of this._pools.values()) for (const {im} of p.meshes) { const k = im.name.split(' ')[0] + ' ' + im.name.split(' ')[1]?.replace(/\d+:.*/, ''); by.set(k, (by.get(k) ?? 0) + (im.geometry.index?.count ?? im.geometry.attributes.position.count) / 3 * im.count) }
        return [...by].sort((a, b) => b[1] - a[1]).map(([k, v]) => k + Math.round(v / 1000) + 'k')
    }

    /** Draw calls and triangles of the ground and its scatter, for the frame budget. */
    stats() {
        let tris = 0, draws = 2
        for (const p of this._pools.values()) for (const {im} of p.meshes) if (im.count) {
            draws++
            tris += (im.geometry.index?.count ?? im.geometry.attributes.position.count) / 3 * im.count
        }
        return {chunks: this._chunks.size, draws, tris: Math.round(tris)}
    }
}

/** A model standing on y = 0 at the origin, scaled to 1 m high or 1 m across. */
function unitSize(v: IObject3D, by: 'height' | 'width') {
    const box = new Box3().setFromObject(v as any, true), size = box.getSize(new Vector3()), c = box.getCenter(new Vector3())
    const k = 1 / Math.max(1e-6, by === 'height' ? size.y : Math.max(size.x, size.z))
    const root = new Object3D(), at = new Object3D()
    root.name = v.name
    at.scale.setScalar(k)
    at.position.set(-c.x * k, -box.min.y * k, -c.z * k)
    const copy = v.clone(true) as any
    copy.matrixAutoUpdate = true
    v.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
    at.add(copy)
    root.add(at)
    root.updateMatrixWorld(true)
    return root as any as IObject3D
}

/** Patches of many small copies of a few models, merged: a carpet of moss from single tufts, at one instance per patch. */
function patches(vs: IObject3D[], o: {count: number, radius: number, kinds: number}, seed: number) {
    const src: {g: BufferGeometry, m: any}[] = []
    for (const v of vs) v.traverse((c: any) => {
        if (!c.isMesh) return
        const g = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()).applyMatrix4(c.matrixWorld)
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
        src.push({g, m: c.material})
    })
    const out: IObject3D[] = []
    for (let k = 0; k < o.kinds; k++) {
        const r = rng(seed * 977 + k), parts: BufferGeometry[] = [], m = new Matrix4()
        for (let i = 0; i < o.count; i++) {
            // evenly over the disc (golden angle), smaller toward its edge
            const t = (i + 0.5) / o.count, a = i * 2.39996 + k, d = o.radius * Math.sqrt(t) + 0.3 * (r() - 0.5), sc = (1.1 - 0.5 * t) * (0.7 + 0.6 * r())
            m.compose(new Vector3(Math.cos(a) * d, 0.35 * (1 - t) - 0.15, Math.sin(a) * d), new Quaternion().setFromEuler(new Euler(0.5 * (r() - 0.5), r() * 6.283, 0.5 * (r() - 0.5))), new Vector3(sc, sc, sc))
            parts.push(src[Math.floor(r() * src.length)].g.clone().applyMatrix4(m))
        }
        const root = new Object3D(), g = mergeGeometries(parts)
        if (!g) continue
        root.add(new Mesh(g, src[0].m))
        root.updateMatrixWorld(true)
        out.push(root as any)
    }
    return out
}

let propsMat: PhysicalMaterial | undefined
function propsMaterial() {
    if (!propsMat) {
        propsMat = new PhysicalMaterial({color: '#ffffff', roughness: 0.8, metalness: 0})
        propsMat.vertexColors = true
        propsMat.side = 2
        propsMat.name = 'Props'
    }
    return propsMat
}
/**
 * All props of a chunk (grass, stones, roots, fences, bales, barns) as one mesh with one vertex-coloured, two-sided
 * material: one draw call per chunk in each pass instead of one per prop kind and material.
 */
function mergeProps(holder: Object3D, i: number) {
    let n = 0
    const meshes: Mesh[] = []
    holder.updateMatrixWorld(true)
    holder.traverse((o: any) => {
        if (o.isMesh && o.geometry?.attributes.position) {
            meshes.push(o)
            n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count)
        }
    })
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3)
    let k = 0
    const v = new Vector3()
    for (const m of meshes) {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
        const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color
        const mc = (m.material as any).color, mw = m.matrixWorld
        const identity = mw.equals(new Matrix4())
        for (let j = 0; j < P.count; j++, k++) {
            v.set(P.getX(j), P.getY(j), P.getZ(j))
            if (!identity) v.applyMatrix4(mw)
            pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z
            v.set(N ? N.getX(j) : 0, N ? N.getY(j) : 1, N ? N.getZ(j) : 0)
            if (!identity) v.transformDirection(mw)
            nor[k * 3] = v.x; nor[k * 3 + 1] = v.y; nor[k * 3 + 2] = v.z
            col[k * 3] = (C ? C.getX(j) : 1) * mc.r; col[k * 3 + 1] = (C ? C.getY(j) : 1) * mc.g; col[k * 3 + 2] = (C ? C.getZ(j) : 1) * mc.b
        }
        m.geometry.dispose()
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3))
    geo.setAttribute('normal', new BufferAttribute(nor, 3))
    geo.setAttribute('color', new BufferAttribute(col, 3))
    geo.computeBoundingSphere()
    const mesh = new Mesh(geo, propsMaterial())
    mesh.name = 'Props ' + i
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
}

/** Turns the scene fog on for the materials under an object (threepipe materials have it off by default). */
export function fogify(viewer: ThreeViewer, o: Object3D) {
    if (!(viewer.scene as any).fog) return
    o.traverse((c: any) => {
        const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : []
        for (const m of ms) if (m && !m.fog) { m.fog = true; m.needsUpdate = true }
    })
}

/** Puddle discs drawn at most (water puddles and the pools of oil slicks). */
const PUDDLE_CAP = 200

/** Radius of the puddle disc (water and its wet rim) before the per-puddle scale. */
const PUDDLE_R = 0.7

/** The puddle's colour and roughness: water in the middle, a band of wet mud with a ragged edge, then dry mud. */
function puddleTextures(water: string, mud: string) {
    const N = 128
    const mk = () => {
        const c = document.createElement('canvas')
        c.width = c.height = N
        return c
    }
    const cc = mk(), rc = mk()
    const g = cc.getContext('2d')!, r = rc.getContext('2d')!
    const img = g.createImageData(N, N), rim = r.createImageData(N, N)
    const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
    const W = hex(water), M = hex(mud)
    const rand = rng(41)
    const wob = Array.from({length: 24}, () => rand())
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1
        const d = Math.hypot(dx, dy), a = Math.atan2(dy, dx)
        // a ragged shore: the water edge wobbles with the angle
        let w = 0
        for (let k = 0; k < 6; k++) w += (wob[k * 2] - 0.5) * 0.06 * Math.sin(a * (k + 2) + wob[k * 2 + 1] * 6.28)
        const shore = 0.7 + w
        const t = Math.min(1, Math.max(0, (d - shore) / 0.12)) // 0 water, 1 mud
        const wet = Math.min(1, Math.max(0, (d - shore - 0.1) / 0.2)) // wet mud near the shore, drier outward
        const o = (y * N + x) * 4
        const k = 0.78 + 0.22 * wet
        for (let i = 0; i < 3; i++) img.data[o + i] = W[i] + (M[i] * k - W[i]) * t
        img.data[o + 3] = 255
        const rough = 0.03 + (0.3 + 0.35 * wet) * t
        rim.data[o] = rim.data[o + 1] = rim.data[o + 2] = Math.round(rough * 255)
        rim.data[o + 3] = 255
    }
    g.putImageData(img, 0, 0)
    r.putImageData(rim, 0, 0)
    const map = new CanvasTexture(cc)
    map.colorSpace = SRGBColorSpace
    const rough = new CanvasTexture(rc)
    return {map, rough}
}
