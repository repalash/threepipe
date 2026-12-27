import {
    BatchedMesh, BoxGeometry, type BufferGeometry, Color, type IObject3D, InstancedBufferAttribute, type ITexture, InstancedMesh, type Material, Matrix4, type Mesh, Object3D,
    PhysicalMaterial, type RuntimeGeneratorPlugin, SRGBColorSpace, type Texture, type ThreeViewer, Vector3,
} from 'threepipe'
import {BUILDINGS, TEAM_COLOURS, TILE} from '../sim/defs.js'
import type {Building, World} from '../sim/world.js'
import {WarFog} from './fog.js'
import {lookColour} from '../board/dress.js'
import {bushGeometry, MEADOW_EXTENSION, WILD} from './meadow.js'

// The buildings: each is its grammar module (generators/grammars/rts-*.cga) built by RuntimeGeneratorPlugin with the
// parameters the game drives (World.grammarParams: Age, Level, Wear, Wealth, Culture, Stone, Growth, the wall's links)
// and built again when one changes. The built object is not drawn itself: its InstancedMeshes are taken apart and
// their instances put into shared pools, one InstancedMesh per piece mesh, material and map chunk for all buildings,
// so the many houses of a town (which share most of their piece meshes: equal lots, pieces cached by size) are drawn
// once per chunk. A foundation shows its pieces from the ground up as it is built; a rebuild (a new age, an upgrade,
// damage) raises the new building quickly in the same way, with dust. Builds are queued, nearest the camera first,
// one at a time with a pause between, so an age-up rolls over the town as a wave instead of freezing the game.
// Far from the camera a chunk shows its buildings coarse: each piece of a building as a box of its own bounds and its
// material's colour (the texture's average), all far buildings of a chunk one InstancedMesh of boxes.
// With `batching` (Settings, `?batch=1`) the pools of a chunk that share a material (and a vertex layout) are drawn as
// one BatchedMesh instead (one multi-draw for all its piece meshes): ~1/6 of the draw calls. It needs every material
// extension that reads the instance's matrix to read `batchingMatrix` too (the fog here; the grammar's weathering:
// DESIGN.md, Engine issues).

const here = import.meta.url
export const GENERATORS = new URL('../../../generators/dist/', here).href
const CHUNK = 48

interface Inst {pool: string, matrices: Float32Array, ys: Float32Array, geometry: BufferGeometry, material: Material, chunk: number, shadows: boolean}
interface View {
    b: Building
    source?: IObject3D
    key: string
    /** the params of the build being drawn */
    built: string
    insts: Inst[]
    /** pieces shown up to this height above the base (Infinity: all) */
    reveal: number
    /** the reveal animating up to the full height (a rebuild into a new age or level) */
    rising: number
    /** the age and level it was last built in: a rebuild rises again only when they change */
    look?: string
    height: number
    smoke: Vector3[]
    lastShown: number
    /** the parameters it was last built with as seen (an enemy's building out of sight keeps how it looked) */
    params?: Record<string, number | string>
    /** destroyed out of sight: it stands in the player's memory until they see the place again */
    ghost?: boolean
    /** the far version: a box per piece (matrices), its colour, its height */
    far?: {matrices: Float32Array, colours: Float32Array, ys: Float32Array, chunk: number}
}
interface FarPool {mesh?: InstancedMesh, parts: Map<number, [Float32Array, Float32Array]>, dirty: boolean}

interface Pool {mesh?: InstancedMesh, geometry: BufferGeometry, material: Material, parts: Map<number, Float32Array>, dirty: boolean, chunk: number, shadows: boolean}
/** The pools of a chunk with one material, shadow casting and vertex layout, as one BatchedMesh */
interface Batch {
    mesh?: BatchedMesh, material: Material, chunk: number, shadows: boolean, pools: Set<string>, dirty: Set<string>,
    /** per pool: its geometry's id in the mesh and its instance slots (a slot keeps its geometry: unused ones hidden) */
    geometry: Map<string, number>, slots: Map<string, number[]>,
    /** what the mesh was made for, and what is used of it */
    max: {instances: number, vertices: number, indices: number}, used: {instances: number, vertices: number, indices: number}
}

/** What a BatchedMesh needs the same in all its geometries: an index or none, the attributes' names, sizes and types */
function layoutOf(g: BufferGeometry): string {
    return (g.index ? 'i' : 'n') + Object.keys(g.attributes).sort().map(k => {
        const a = g.attributes[k] as any
        return `${k}:${a.itemSize}${a.normalized ? 'n' : ''}${a.array?.constructor?.name ?? ''}`
    }).join(',')
}

export class BuildingsView {
    readonly root = new Object3D()
    private _views = new Map<number, View>()
    private _pools = new Map<string, Pool>()
    private _batches = new Map<string, Batch>()
    /** pools drawn as BatchedMeshes per material and chunk (set before the first build) */
    batching = false
    private _queue = new Set<number>()
    private _busy = false
    private _lastBuild = 0
    private _teamMaterials = new Map<string, Material>()
    readonly glass = new Set<Material>()
    /** builds made (for the stats) */
    builds = 0
    buildMs = 0
    /** a building whose build finished (the page adds dust) */
    onRebuilt: (b: Building, first: boolean) => void = () => {}
    focus = new Vector3()
    /** pause between builds (ms) */
    interval = 90
    private _m = new Matrix4()
    private _far = new Map<number, FarPool>()
    private _farMaterial: PhysicalMaterial
    private _box = new BoxGeometry(1, 1, 1)
    private _texColours = new Map<string, Color>()
    /** chunks drawn in detail (the rest far) */
    private _near = new Map<number, boolean>()
    /** metres from the camera within which a chunk is drawn in detail */
    lodDistance = 140
    camera = new Vector3()

    constructor(private _viewer: ThreeViewer, private _world: World, private _generators: RuntimeGeneratorPlugin, private _fog: WarFog) {
        this.root.name = 'Buildings'
        this._farMaterial = new PhysicalMaterial({color: '#ffffff', roughness: 0.85, metalness: 0})
        this._farMaterial.name = 'Far buildings'
        this._farMaterial.userData.disposeOnIdle = false
        _fog.apply(this._farMaterial)
    }

    /**
     * How the buildings are drawn (the grammars' `show`): `full` as made, `auto` the finished designs as made and the
     * others as sketches, `sketch` or `block` all of them (`?show=`; generators/src/lib/grammar/sketch.ts)
     */
    show: 'full' | 'auto' | 'sketch' | 'block' = 'full'

    paramsOf(b: Building): Record<string, number | string> {
        const params: Record<string, number | string> = {...this._world.grammarParams(b), ...this.show === 'full' ? {} : {show: this.show}, Grass: this._grassOf(b), width: this._lot(b)[0], depth: this._lot(b)[1]}
        // a drawn field: its outline the lot's footprint, round the building's place (the module builds where the points
        // are; the building's matrix puts that place in the world), its fence along it
        if (b.outline) {
            params.Drawn = 1
            params.footprint = JSON.stringify(b.outline.map(([x, z]) => [Math.round((x - b.x) * 1000) / 1000, Math.round((z - b.z) * 1000) / 1000]))
        }
        return params
    }

    /** Fewer grass tufts in a busy town (the houses round it) and at low quality: the yards wear with the traffic */
    grassScale = 1
    private _grassOf(b: Building): number {
        let n = 0
        for (const o of this._world.buildings.values()) if (o !== b && o.type === 'house' && Math.abs(o.x - b.x) < 22 && Math.abs(o.z - b.z) < 22) n++
        // in three steps (a new house nearby must not rebuild its neighbours each time)
        const g = n <= 2 ? 0.8 : n <= 6 ? 0.5 : 0.2
        return Math.round(g * this.grassScale * 10) / 10
    }

    /**
     * A preview of what a placement will raise: the grammar of `type` at the player's age, built once per type and
     * age, every material swapped for one translucent tint (the ghost)
     */
    private _previews = new Map<string, Promise<Object3D | null>>()
    preview(type: Building['type'], owner: number, tint: Material): Promise<Object3D | null> {
        const p = this._world.players[owner]
        const key = type + ':' + p.age + ':' + p.folk
        let pr = this._previews.get(key)
        if (!pr) {
            const fake = {...this._world.buildings.values().next().value!, type, owner, done: true, hp: 1, maxHp: 1, level: 0, stone: 0.3, links: [0, 0, 0, 0], garrison: []} as Building
            const params = this.paramsOf(fake)
            pr = this._viewer.import(GENERATORS + 'model-grammar-' + BUILDINGS[type].grammar + '.js', {fileExtension: 'tpgen', params, seed: 7} as any).then((o: any) => {
                const obj = o as Object3D
                obj.traverse(c => {
                    const m = c as Mesh
                    if (!m.isMesh) return
                    m.material = tint
                    m.castShadow = false
                    m.receiveShadow = false
                    m.renderOrder = 5
                })
                obj.userData.userSelectable = false
                return obj
            }).catch(() => null)
            this._previews.set(key, pr)
        }
        return pr
    }

    /** The lot in metres, in the grammar's frame (before the building's turn): its own size (a drawn lot's) */
    private _lot(b: Building): [number, number] {
        if (b.type === 'gate') return [6, 2]
        const [w, h] = b.rot % 2 ? [b.h, b.w] : [b.w, b.h]
        return [w * TILE, h * TILE]
    }

    /** Asks for a building to be (re)built when its parameters changed */
    /** the params whose change queued a rebuild, counted (the visual check reads them) */
    changed: Record<string, number> = {}

    touch(b: Building) {
        let v = this._views.get(b.id)
        const seen = this.sees(b)
        if (!v) {
            // an enemy's building stays unknown until it is seen
            if (!seen) return
            v = {b, key: '', built: '', insts: [], reveal: b.done ? Infinity : 0, rising: Infinity, height: 1, smoke: [], lastShown: 0}
            this._views.set(b.id, v)
        }
        if (!seen) {
            // out of sight: remembered as last seen (its progress, its age, its damage frozen)
            if (v.b === b) v.b = {...b}
            return
        }
        v.b = b
        v.params = this.paramsOf(b)
        const key = JSON.stringify(v.params)
        if (key !== v.key) {
            // (why it rebuilds: the params that changed, counted for the visual check)
            if (v.key) for (const [k, val] of Object.entries(v.params)) if (JSON.parse(v.key)[k] !== val) this.changed[k] = (this.changed[k] ?? 0) + 1
            v.key = key
            this._queue.add(b.id)
        }
    }

    /** The buildings as the player knows them (its own, the others as last seen, ruins remembered) */
    *known(): Generator<Building> {
        for (const v of this._views.values()) yield v.b
    }

    /** Whether the player sees a building now (the game sets it: its own, or a tile of its footprint in sight) */
    sees: (b: Building) => boolean = () => true

    /** A building destroyed: gone at once if the player sees the place, else remembered until they do */
    destroyed(id: number) {
        const v = this._views.get(id)
        if (!v) return
        if (this.sees(v.b)) this.remove(id)
        else { if (!v.ghost) v.b = {...v.b}; v.ghost = true }
    }

    /** The remembered ruins whose place is in sight again: gone */
    checkGhosts() {
        for (const [id, v] of this._views) if (v.ghost && this.sees(v.b)) this.remove(id)
    }

    remove(id: number) {
        const v = this._views.get(id)
        if (!v) return
        this._views.delete(id)
        this._queue.delete(id)
        this._setParts(v, [])
        if (v.source) {
            v.source.dispose?.()
        }
    }

    /** Each frame: start a queued build if it is time, ease the rising buildings, reveal the foundations, flush */
    update(dt: number) {
        const now = performance.now()
        if (!this._busy && this._queue.size && now - this._lastBuild > this.interval) {
            // the nearest to the camera's focus first
            let best: View | undefined, bd = Infinity
            for (const id of this._queue) {
                const v = this._views.get(id)
                if (!v || !this._world.buildings.has(id)) { this._queue.delete(id); continue }
                const d = Math.hypot(v.b.x - this.focus.x, v.b.z - this.focus.z) + (v.built ? 0 : -40)
                if (d < bd) { bd = d; best = v }
            }
            if (best) {
                this._queue.delete(best.b.id)
                this._busy = true
                // the queue goes on after a minute even if a build has not finished (a load that never ends, as a phone
                // out of memory gave: one stuck build left every later building unbuilt); the build still lands if it ends
                const built = this._build(best).catch(e => console.error('building build failed', best!.b.type, e))
                const stuck = new Promise<void>(resolve => setTimeout(() => { console.warn('building build still running after 60 s', best!.b.type); resolve() }, 60000))
                Promise.race([built, stuck]).finally(() => {
                    this._busy = false
                    this._lastBuild = performance.now()
                })
            }
        }
        for (const v of this._views.values()) {
            const b = v.b
            let reveal = v.reveal
            if (!b.done) reveal = (b.progress * 1.08) * v.height
            else if (v.rising < Infinity) {
                v.rising += dt * Math.max(4, v.height * 0.9)
                reveal = v.rising
                if (v.rising > v.height + 0.5) { v.rising = Infinity; reveal = Infinity }
            } else reveal = Infinity
            // reveal in steps (the pools are refilled when it moves on)
            const step = reveal === Infinity ? Infinity : Math.floor(reveal / 0.35) * 0.35
            if (step !== v.reveal) {
                v.reveal = step
                this._setParts(v, v.insts)
            }
        }
        this._lod()
        this._flush()
    }

    /** Which chunks are near the camera: their detailed pools shown, their far boxes hidden */
    private _lod() {
        const near = (chunk: number) => {
            let n = this._near.get(chunk)
            if (n === undefined) {
                // the chunk's nearest point to the view's centre on the ground (the camera's target) and the camera's height
                const x0 = (chunk % 1024) * CHUNK, z0 = Math.floor(chunk / 1024) * CHUNK
                const dx = Math.max(x0 - this.focus.x, 0, this.focus.x - x0 - CHUNK), dz = Math.max(z0 - this.focus.z, 0, this.focus.z - z0 - CHUNK)
                const d = Math.hypot(dx, dz, Math.max(0, this.camera.y - 30) * 0.8)
                n = d < this.lodDistance
                this._near.set(chunk, n)
            }
            return n
        }
        this._near.clear()
        for (const p of this._pools.values()) if (p.mesh) p.mesh.visible = near(p.chunk)
        for (const b of this._batches.values()) if (b.mesh) b.mesh.visible = near(b.chunk)
        for (const [chunk, f] of this._far) if (f.mesh) f.mesh.visible = !near(chunk)
    }

    /** A material's colour for the far boxes: its colour times its texture's average */
    private _colourOf(m: Material): Color {
        const mm = m as Material & {color?: Color, map?: Texture | null}
        // (in the look, the clean colour the material simplifies to)
        const clean = WarFog.dress ? m.userData.teamColour ?? lookColour(m.name) : undefined
        if (clean) return new Color(clean)
        const c = mm.color ? mm.color.clone() : new Color(0.7, 0.7, 0.7)
        const map = mm.map
        if (map?.image) {
            let avg = this._texColours.get(map.uuid)
            if (!avg) {
                avg = new Color(0.7, 0.7, 0.7)
                try {
                    const cv = document.createElement('canvas')
                    cv.width = cv.height = 4
                    const g = cv.getContext('2d', {willReadFrequently: true})!
                    g.drawImage(map.image as CanvasImageSource, 0, 0, 4, 4)
                    const d = g.getImageData(0, 0, 4, 4).data
                    let r = 0, gg = 0, b = 0
                    for (let i = 0; i < 16; i++) { r += d[i * 4]; gg += d[i * 4 + 1]; b += d[i * 4 + 2] }
                    avg.setRGB(r / 16 / 255, gg / 16 / 255, b / 16 / 255, SRGBColorSpace)
                } catch { /* an image the canvas cannot read: grey */ }
                this._texColours.set(map.uuid, avg)
            }
            c.multiply(avg)
        }
        return c
    }

    private async _build(v: View) {
        const b = v.b
        const params = v.params ?? this.paramsOf(b)
        const key = JSON.stringify(params)
        const t0 = performance.now()
        const url = GENERATORS + 'model-grammar-' + BUILDINGS[b.type].grammar + '.js'
        if (!v.source) {
            try {
                v.source = await this._viewer.import(url, {fileExtension: 'tpgen', params, seed: b.seed} as any) as IObject3D
            } catch (e) {
                // a grammar this build does not have: a house stands in (and says so)
                console.warn('buildings: no grammar for', b.type, '- a house stands in', e)
                v.source = await this._viewer.import(GENERATORS + 'model-grammar-rts-house.js', {fileExtension: 'tpgen', params, seed: b.seed} as any) as IObject3D
            }
        } else {
            await this._generators.regenerate(v.source, {params})
        }
        this.builds++
        this.buildMs += performance.now() - t0
        if (!this._views.has(b.id) || !v.source) return
        const first = !v.built
        v.built = key
        // the built object's instances in the world: the building's place and turn
        const world = new Matrix4().makeRotationY(-b.rot * Math.PI / 2).premultiply(new Matrix4().makeTranslation(b.x, b.y, b.z))
        v.source.updateMatrixWorld(true)
        const rootInv = new Matrix4().copy(v.source.matrixWorld).invert()
        const insts: Inst[] = []
        const chunk = Math.floor(b.z / CHUNK) * 1024 + Math.floor(b.x / CHUNK)
        let height = 0.5
        const smoke: Vector3[] = []
        v.source.traverse(o => {
            const mesh = o as unknown as Mesh
            if (!mesh.isMesh || !mesh.geometry) return
            let material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material
            let geometry = mesh.geometry
            // the grammars' round leaf crowns (yard shrubs, garden bushes, small trees) drawn as the meadow's card
            // bushes: one shared geometry fitted into the crown's box, one swaying material a shade
            let fit: Matrix4 | null = null
            const bush = /^Leaves/.test(material.name) ? this._bush(material.name) : null
            if (bush) {
                if (!geometry.boundingBox) geometry.computeBoundingBox()
                const bb = geometry.boundingBox!, size = bb.getSize(new Vector3())
                fit = new Matrix4().makeTranslation((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2).multiply(new Matrix4().makeScale(size.x * 1.15, size.y * 1.1, size.z * 1.15))
                geometry = bush.geometry
                material = bush.material
            } else material = this._material(material, b.owner)
            const local = new Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld)
            const inst = mesh as unknown as InstancedMesh
            const n = inst.isInstancedMesh ? inst.count : 1
            const matrices = new Float32Array(n * 16), ys = new Float32Array(n)
            const ids = (mesh.userData?.meshIds ?? []) as string[]
            for (let i = 0; i < n; i++) {
                if (inst.isInstancedMesh) inst.getMatrixAt(i, this._m)
                else this._m.identity()
                if (fit) this._m.multiply(fit)
                this._m.premultiply(local).premultiply(world)
                this._m.toArray(matrices, i * 16)
                const y = this._m.elements[13] - b.y
                ys[i] = y
                height = Math.max(height, y)
                if (ids[i] === 'SmokeCap' || mesh.name === 'SmokeCap') smoke.push(new Vector3(this._m.elements[12], this._m.elements[13] + 0.3, this._m.elements[14]))
            }
            geometry.userData.disposeOnIdle = false
            const pool = geometry.uuid + '|' + material.uuid + '|' + chunk
            // small pieces cast no shadow (trims, frames, tufts: many draws in the shadow pass for shadows no one sees),
            // nor the card bushes (an alpha-cut card's shadow would be its whole rectangle)
            if (!geometry.boundingSphere) geometry.computeBoundingSphere()
            const small = (geometry.boundingSphere?.radius ?? 1) * Math.max(Math.hypot(local.elements[0], local.elements[1], local.elements[2]), 1) < 0.3
            insts.push({pool, matrices, ys, geometry, material, chunk, shadows: !small && !bush && !/Tuft|Crop|Glass/.test(material.name)})
        })
        v.height = height + 0.5
        v.smoke = smoke
        v.far = this._farOf(insts, b, chunk)
        // a new age or level rises again (the town rebuilding itself); the small changes (wear, wealth, stone, the
        // grass round it, a field's growth) are swapped in place: their rising made the whole town blink each time a
        // house rose nearby or the wealth stepped
        const look = `${params.Age}|${params.Level}|${b.type}`
        if (!first && b.done && v.look !== undefined && v.look !== look) v.rising = 0
        v.look = look
        this._setParts(v, insts)
        v.insts = insts
        this.onRebuilt(b, first)
    }

    /** The far version of a build: each piece as a box of its geometry's bounds (pieces under 30 cm left out) */
    private _farOf(insts: Inst[], b: Building, chunk: number) {
        const ms: number[] = [], cs: number[] = [], ys: number[] = []
        const box = new Matrix4(), m = new Matrix4(), size = new Vector3(), centre = new Vector3(), e = new Vector3()
        for (const i of insts) {
            if (/Tuft|Crop/.test(i.material.name)) continue
            const g = i.geometry
            if (!g.boundingBox) g.computeBoundingBox()
            const bb = g.boundingBox!
            bb.getSize(size)
            bb.getCenter(centre)
            box.makeScale(Math.max(size.x, 0.02), Math.max(size.y, 0.02), Math.max(size.z, 0.02)).setPosition(centre)
            const colour = this._colourOf(i.material)
            const n = i.matrices.length / 16
            for (let k = 0; k < n; k++) {
                m.fromArray(i.matrices, k * 16).multiply(box)
                const el = m.elements
                e.set(Math.hypot(el[0], el[1], el[2]), Math.hypot(el[4], el[5], el[6]), Math.hypot(el[8], el[9], el[10]))
                if (Math.max(e.x, e.y, e.z) < 0.3) continue
                for (let j = 0; j < 16; j++) ms.push(el[j])
                cs.push(colour.r, colour.g, colour.b)
                ys.push(i.ys[k])
            }
        }
        void b
        return {matrices: new Float32Array(ms), colours: new Float32Array(cs), ys: new Float32Array(ys), chunk}
    }

    /** The material a building draws a piece with: its own, the owner's for banners; fogged; glass remembered */
    /** The card bush's geometry and its materials by the crown's material (Leaves, LeavesDark…): made once */
    private _bushes = new Map<string, {geometry: BufferGeometry, material: Material}>()
    private _bushGeometry?: BufferGeometry
    private _bushMap?: Promise<ITexture | undefined>
    private _bush(name: string) {
        let b = this._bushes.get(name)
        if (b) return b
        this._bushGeometry ??= bushGeometry()
        this._bushGeometry.userData.disposeOnIdle = false
        const dark = /Dark/.test(name)
        const material = new PhysicalMaterial({color: dark ? '#b8c896' : '#dce6c0', alphaTest: 0.5, side: 0, roughness: 0.95, metalness: 0})
        material.name = 'Bush ' + name
        material.userData.disposeOnIdle = false
        ;(material as any).registerMaterialExtensions?.([MEADOW_EXTENSION])
        this._fog.apply(material)
        // the atlas loads once (the meadow's): the bushes show their cards when it is in
        this._bushMap ??= this._viewer.load<ITexture>(WILD).then(t => { if (t) { t.colorSpace = SRGBColorSpace; t.userData.disposeOnIdle = false } return t ?? undefined }).catch(() => undefined)
        this._bushMap.then(t => { if (t) { material.map = t; material.needsUpdate = true; this._viewer.setDirty() } })
        b = {geometry: this._bushGeometry, material}
        this._bushes.set(name, b)
        return b
    }

    private _material(m: Material, owner: number): Material {
        if (m.name === 'Banner') {
            const colour = this._world.players[owner]?.colour ?? owner
            const key = m.uuid + ':' + colour
            let t = this._teamMaterials.get(key)
            if (!t) {
                t = (m as any).clone() as Material
                ;(t as any).color?.copy(dyedCloth(TEAM_COLOURS[colour] ?? '#ffffff'))
                t.name = 'Banner ' + colour
                t.userData.teamColour = TEAM_COLOURS[colour] ?? '#ffffff'
                t.userData.disposeOnIdle = false
                this._teamMaterials.set(key, t)
            }
            m = t
        }
        if (/glass/i.test(m.name)) this.glass.add(m)
        m.userData.disposeOnIdle = false
        this._fog.apply(m)
        return m
    }

    /** A building's instances into the pools (those up to its reveal height), the old ones out */
    private _setParts(v: View, insts: Inst[]) {
        const id = v.b.id
        for (const i of v.insts) {
            const p = this._pools.get(i.pool)
            if (p && p.parts.delete(id)) p.dirty = true
        }
        for (const i of insts) {
            let p = this._pools.get(i.pool)
            if (!p) this._pools.set(i.pool, p = {geometry: i.geometry, material: i.material, parts: new Map(), dirty: true, chunk: i.chunk, shadows: i.shadows})
            let m = i.matrices
            if (v.reveal !== Infinity) {
                const keep: number[] = []
                for (let k = 0; k < i.ys.length; k++) if (i.ys[k] <= v.reveal) keep.push(k)
                if (!keep.length) continue
                m = new Float32Array(keep.length * 16)
                keep.forEach((k, j) => m.set(i.matrices.subarray(k * 16, k * 16 + 16), j * 16))
            }
            p.parts.set(id, m)
            p.dirty = true
        }
        v.insts = insts
        // the far boxes, revealed the same way
        if (v.far) {
            let f = this._far.get(v.far.chunk)
            if (!f) this._far.set(v.far.chunk, f = {parts: new Map(), dirty: true})
            let m = v.far.matrices, c = v.far.colours
            if (v.reveal !== Infinity) {
                const keep: number[] = []
                for (let k = 0; k < v.far.ys.length; k++) if (v.far.ys[k] <= v.reveal) keep.push(k)
                m = new Float32Array(keep.length * 16)
                c = new Float32Array(keep.length * 3)
                keep.forEach((k, j) => { m.set(v.far!.matrices.subarray(k * 16, k * 16 + 16), j * 16); c.set(v.far!.colours.subarray(k * 3, k * 3 + 3), j * 3) })
            }
            if (insts.length) f.parts.set(id, [m, c])
            else f.parts.delete(id)
            f.dirty = true
        }
    }

    private _flush() {
        for (const [key, pool] of this._pools) {
            if (!pool.dirty) continue
            pool.dirty = false
            let count = 0
            for (const m of pool.parts.values()) count += m.length / 16
            if (this.batching) {
                // into its batch (the batch is made again below)
                const bk = pool.material.uuid + '|' + pool.chunk + '|' + pool.shadows + '|' + layoutOf(pool.geometry)
                let b = this._batches.get(bk)
                if (!b) {
                    this._batches.set(bk, b = {material: pool.material, chunk: pool.chunk, shadows: pool.shadows, pools: new Set(), dirty: new Set(), geometry: new Map(), slots: new Map(),
                        max: {instances: 0, vertices: 0, indices: 0}, used: {instances: 0, vertices: 0, indices: 0}})
                }
                b.pools.add(key)
                b.dirty.add(key)
                continue
            }
            if (count === 0) {
                if (pool.mesh) { pool.mesh.removeFromParent(); pool.mesh.dispose() }
                this._pools.delete(key)
                continue
            }
            if (!pool.mesh || pool.mesh.instanceMatrix.count < count) {
                if (pool.mesh) { pool.mesh.removeFromParent(); pool.mesh.dispose() }
                pool.mesh = new InstancedMesh(pool.geometry, pool.material, Math.ceil(count * 1.5) + 4)
                pool.mesh.castShadow = pool.shadows
                pool.mesh.receiveShadow = true
                pool.mesh.userData.userSelectable = false
                this.root.add(pool.mesh)
            }
            const array = pool.mesh.instanceMatrix.array as Float32Array
            let o = 0
            for (const m of pool.parts.values()) { array.set(m, o); o += m.length }
            pool.mesh.count = count
            pool.mesh.instanceMatrix.needsUpdate = true
            pool.mesh.computeBoundingSphere()
            this._viewer.renderManager.resetShadows()
        }
        for (const [key, b] of this._batches) if (b.dirty.size) this._syncBatch(key, b)
        for (const [chunk, f] of this._far) {
            if (!f.dirty) continue
            f.dirty = false
            let count = 0
            for (const [m] of f.parts.values()) count += m.length / 16
            if (count === 0) {
                if (f.mesh) { f.mesh.removeFromParent(); f.mesh.dispose() }
                this._far.delete(chunk)
                continue
            }
            if (!f.mesh || f.mesh.instanceMatrix.count < count) {
                if (f.mesh) { f.mesh.removeFromParent(); f.mesh.dispose() }
                const cap = Math.ceil(count * 1.4) + 16
                f.mesh = new InstancedMesh(this._box, this._farMaterial, cap)
                f.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3)
                f.mesh.castShadow = true
                f.mesh.receiveShadow = true
                f.mesh.userData.userSelectable = false
                f.mesh.visible = false
                this.root.add(f.mesh)
            }
            const ma = f.mesh.instanceMatrix.array as Float32Array, ca = f.mesh.instanceColor!.array as Float32Array
            let o = 0
            for (const [m, c] of f.parts.values()) { ma.set(m, o * 16); ca.set(c, o * 3); o += m.length / 16 }
            f.mesh.count = count
            f.mesh.instanceMatrix.needsUpdate = true
            f.mesh.instanceColor!.needsUpdate = true
            f.mesh.computeBoundingSphere()
        }
    }

    /** Gives back every building's generator (a match ends) */
    /**
     * A batch brought up to date: the changed pools' instances set in their slots (more slots added, the spare hidden);
     * a pool's geometry added the first time; the mesh made again, with room to grow, when it is full
     */
    private _syncBatch(key: string, b: Batch) {
        const live = [...b.pools].map(k => [k, this._pools.get(k)] as const)
        const need = (p: Pool) => { let n = 0; for (const m of p.parts.values()) n += m.length / 16; return n }
        // what the changed pools add: new slots, new geometries
        let added = 0, vertices = 0, indices = 0
        for (const [k, p] of live) {
            if (!p || !b.dirty.has(k) || !need(p)) continue
            added += Math.max(0, need(p) - (b.slots.get(k)?.length ?? 0))
            if (!b.geometry.has(k)) { vertices += p.geometry.attributes.position.count; indices += p.geometry.index?.count ?? 0 }
        }
        const fits = b.mesh && b.used.vertices + vertices <= b.max.vertices && b.used.indices + indices <= b.max.indices && b.used.instances + added <= b.max.instances
        if (!fits) {
            // made again from all its pools
            if (b.mesh) { b.mesh.removeFromParent(); b.mesh.dispose() }
            b.geometry.clear(); b.slots.clear()
            for (const k of [...b.pools]) { const p = this._pools.get(k); if (!p || !need(p)) { b.pools.delete(k); this._pools.delete(k) } }
            let v = 0, ix = 0, n = 0
            for (const k of b.pools) { const p = this._pools.get(k)!; v += p.geometry.attributes.position.count; ix += p.geometry.index?.count ?? 0; n += need(p) }
            if (!n) { b.mesh = undefined; this._batches.delete(key); return }
            b.max = {instances: Math.ceil(n * 1.4) + 16, vertices: Math.ceil(v * 1.4) + 256, indices: Math.ceil(ix * 1.4) + 512}
            b.used = {instances: 0, vertices: 0, indices: 0}
            const mesh = new BatchedMesh(b.max.instances, b.max.vertices, b.max.indices, b.material)
            // (opaque pieces: no sorting; culled per piece)
            mesh.sortObjects = false
            mesh.castShadow = b.shadows
            mesh.receiveShadow = true
            mesh.userData.userSelectable = false
            b.mesh = mesh
            this.root.add(mesh)
            for (const k of b.pools) b.dirty.add(k)
        }
        const mesh = b.mesh!
        for (const k of b.dirty) {
            const p = this._pools.get(k)
            const slots = b.slots.get(k) ?? []
            const n = p ? need(p) : 0
            if (n && p && !b.geometry.has(k)) {
                b.geometry.set(k, mesh.addGeometry(p.geometry))
                b.used.vertices += p.geometry.attributes.position.count
                b.used.indices += p.geometry.index?.count ?? 0
            }
            const g = b.geometry.get(k)
            while (g !== undefined && slots.length < n) { slots.push(mesh.addInstance(g)); b.used.instances++ }
            b.slots.set(k, slots)
            let i = 0
            if (p) for (const m of p.parts.values()) for (let o = 0; o < m.length; o += 16) { mesh.setMatrixAt(slots[i], this._m.fromArray(m, o)); mesh.setVisibleAt(slots[i], true); i++ }
            for (; i < slots.length; i++) mesh.setVisibleAt(slots[i], false)
            if (!n) { b.pools.delete(k); this._pools.delete(k) }
        }
        b.dirty.clear()
        mesh.computeBoundingBox()
        mesh.computeBoundingSphere()
        this._viewer.renderManager.resetShadows()
    }

    dispose() {
        for (const b of this._batches.values()) if (b.mesh) { b.mesh.removeFromParent(); b.mesh.dispose() }
        this._batches.clear()
        for (const id of [...this._views.keys()]) this.remove(id)
        for (const p of this._previews.values()) p.then(o => (o as any)?.dispose?.())
        this._previews.clear()
    }

    /** The smoke vents of a building (chimney tops) */
    smokeOf(id: number): Vector3[] {
        return this._views.get(id)?.smoke ?? []
    }

    heightOf(id: number): number {
        return this._views.get(id)?.height ?? 4
    }

    /** builds waiting or under way, and what is built but not in the scene yet (that takes the next frame) */
    get pending() {
        let undrawn = false
        for (const p of this._pools.values()) if (p.dirty) { undrawn = true; break }
        if (!undrawn) for (const b of this._batches.values()) if (b.dirty.size) { undrawn = true; break }
        return this._queue.size + (this._busy ? 1 : 0) + (undrawn ? 1 : 0)
    }

    get stats() {
        let instances = 0, meshes = 0, shown = 0, far = 0
        for (const p of this._pools.values()) if (p.mesh) { meshes++; instances += p.mesh.count; if (p.mesh.visible) shown++ }
        let batches = 0
        for (const b of this._batches.values()) if (b.mesh) { batches++; meshes++; if (b.mesh.visible) shown++ }
        for (const f of this._far.values()) if (f.mesh?.visible) far++
        // the distinct piece meshes (geometry and material) over all chunks: what a pool per mesh without chunks would draw
        const distinct = new Set([...this._pools.keys()].map(k => k.slice(0, k.lastIndexOf('|')))).size
        return {meshes, shown, batches, distinct, farChunks: far, instances, builds: this.builds, avgBuildMs: this.builds ? Math.round(this.buildMs / this.builds) : 0, queued: this._queue.size}
    }

    /** Whether a building has been built at least once (drawn) */
    drawn(id: number) {
        return !!this._views.get(id)?.built
    }
}

export const BANNER_COLOURS = TEAM_COLOURS.map(c => new Color(c))

/**
 * The owner's colour as a dyed cloth (banners, shutters, doors): the bright team colour of the interface toned the way
 * a plant dye on wool reads in daylight (less saturated, a little darker, warmed): the key art's direction
 */
export function dyedCloth(team: string, out = new Color()): Color {
    const hsl = {h: 0, s: 0, l: 0}
    out.set(team).getHSL(hsl)
    return out.setHSL(hsl.h, hsl.s * 0.62, hsl.l * 0.82).lerp(new Color('#6b5a44'), 0.12)
}
