import {
    Color, CylinderGeometry, type InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, PhysicalMaterial, Quaternion, RingGeometry, type ThreeViewer, Vector3,
} from 'threepipe'
import {TILE} from '../sim/defs.js'
import {heightAt} from '../sim/map.js'
import {hash3} from '../sim/rng.js'
import type {ResourceNode, World} from '../sim/world.js'
import type {WarFog} from './fog.js'
import {ChunkedInstances, modelParts, type Part} from './instances.js'
import {TREE_WIND} from './meadow.js'

// The map's resources drawn: forests of treegen trees (four species by the lie of the land), stone and ore outcrops of
// treegen rocks that shrink as they are quarried, berry thickets, fish shoals (ripples), all instanced per map chunk.
// A tree falls when it is first cut (a quick topple), lies while it is sawn up, and leaves a stump. treegen: MIT,
// SamG-Coder. Deer are drawn with the units (they walk).

export const NATURE_ASSETS = {
    trees: [
        // European species (the land of a northern medieval valley; the American oaks and spruce before): oak and beech
        // in the lowland, birch at the edges, pine on the heights
        {key: 'treegen/english-oak-young', url: 'https://files.threepipe.org/a/84152352f6437d33/english-oak-young-lod2.glb', height: 8},
        {key: 'treegen/european-beech-young', url: 'https://files.threepipe.org/a/89fdac3443ecbea9/european-beech-young-lod2.glb', height: 9},
        {key: 'treegen/silver-birch-young', url: 'https://files.threepipe.org/a/acdc16f611649d6e/silver-birch-young-lod2.glb', height: 8.5},
        {key: 'treegen/scots-pine-young', url: 'https://files.threepipe.org/a/6087efa2db4c1722/scots-pine-young-lod2.glb', height: 10},
    ],
    /** the lighter trees (2-3 thousand triangles each, against 4-6 thousand): low quality (a phone, a slow machine) */
    lightTrees: [
        {key: 'treegen/post-oak-young', url: 'https://files.threepipe.org/a/87d38fe402339fb9/post-oak-young-lod2.glb', height: 7.5},
        {key: 'treegen/black-oak-young', url: 'https://files.threepipe.org/a/15fb8385333a2508/black-oak-young-lod2.glb', height: 8.5},
        {key: 'treegen/downy-birch-young', url: 'https://files.threepipe.org/a/ccd3e9a601f89110/downy-birch-young-lod2.glb', height: 8},
        {key: 'treegen/black-spruce-young', url: 'https://files.threepipe.org/a/dfaed24ae2ed9301/black-spruce-young-lod2.glb', height: 9},
    ],
    stone: [
        {key: 'treegen/granite-boulder', url: 'https://files.threepipe.org/a/952df95bc60e6a53/granite-boulder-lod2.glb', height: 2.2},
        {key: 'treegen/limestone-outcrop', url: 'https://files.threepipe.org/a/bd478a121d02d159/limestone-outcrop-lod2.glb', height: 2.0},
    ],
    ore: [
        {key: 'treegen/desert-ironstone', url: 'https://files.threepipe.org/a/694d1cc6f674ff86/desert-ironstone-lod2.glb', height: 2.0},
        {key: 'treegen/banded-gneiss', url: 'https://files.threepipe.org/a/f844dfa875fbace0/banded-gneiss-lod2.glb', height: 2.1},
    ],
    berry: [
        {key: 'treegen/american-elderberry', url: 'https://files.threepipe.org/a/70ee005c8a1fec2d/american-elderberry-lod2.glb', height: 2.0},
    ],
}

interface Falling {id: number, t: number, angle: number, axis: Vector3}

export class NatureView {
    readonly root = new Object3D()
    private _trees: ChunkedInstances[] = []
    private _stones: ChunkedInstances[] = []
    private _ores: ChunkedInstances[] = []
    private _berries: ChunkedInstances[] = []
    private _stumps!: ChunkedInstances
    private _fish!: ChunkedInstances
    /** which set draws each node */
    private _drawnBy = new Map<number, ChunkedInstances>()
    private _falling = new Map<number, Falling>()
    private _fallen = new Set<number>()
    private _ready = false

    /** The instanced meshes drawing a kind of node (the key art puts its own shrubs where the berry thickets are) */
    meshesOf(type: 'tree' | 'stone' | 'ore' | 'berry'): InstancedMesh[] {
        const sets = {tree: this._trees, stone: this._stones, ore: this._ores, berry: this._berries}[type]
        return sets.flatMap(s => s.meshes)
    }
    private _oreTint = new Color('#c49a7a')

    constructor(private _viewer: ThreeViewer, private _world: World, private _fog: WarFog) {
        this.root.name = 'Nature'
    }

    /** the lighter trees (low quality) */
    light = false
    private _treeParts: Part[][] = []

    async load() {
        const load = async(list: {url: string, height: number}[]) => Promise.all(list.map(async a => {
            try {
                const o = await this._viewer.import(a.url) as Object3D
                const parts = modelParts(o, a.height)
                for (const p of parts) this._prepare(p)
                return parts
            } catch (e) {
                console.warn('nature: could not load', a.url, e)
                return [] as Part[]
            }
        }))
        const [trees, stones, ores, berries] = await Promise.all([load(this.light ? NATURE_ASSETS.lightTrees : NATURE_ASSETS.trees), load(NATURE_ASSETS.stone), load(NATURE_ASSETS.ore), load(NATURE_ASSETS.berry)])
        // wind in the trees (meadow.ts TREE_WIND; the berry bushes too): every material of a tree once
        for (const p of [...trees.flat(), ...berries.flat()]) {
            const m = p.material as any
            if (!m.userData.rtsWind) { m.registerMaterialExtensions?.([TREE_WIND]); m.userData.rtsWind = true }
        }
        this._treeParts = trees
        this._trees = trees.map(p => new ChunkedInstances(this.root, p))
        this._stones = stones.map(p => new ChunkedInstances(this.root, p))
        this._ores = ores.map(p => new ChunkedInstances(this.root, p, {colours: true}))
        this._berries = berries.map(p => new ChunkedInstances(this.root, p))
        const bark = new PhysicalMaterial({color: '#6b5440', roughness: 0.9})
        bark.name = 'Stump'
        this._prepare({material: bark} as unknown as Part)
        const stump = new CylinderGeometry(0.22, 0.3, 0.45, 9).translate(0, 0.22, 0)
        this._stumps = new ChunkedInstances(this.root, [{geometry: stump, material: bark, matrix: new Matrix4()}])
        const ripple = new MeshBasicMaterial({color: '#cfe6ea', transparent: true, opacity: 0.22, depthWrite: false})
        ripple.name = 'Ripples'
        this._prepare({material: ripple} as unknown as Part)
        // (rings, not discs: a filled disc read as a marker of the interface, not a ripple)
        const ring = new RingGeometry(0.82, 1, 24).rotateX(-Math.PI / 2)
        this._fish = new ChunkedInstances(this.root, [{geometry: ring, material: ripple, matrix: new Matrix4()}], {shadows: false, receive: false})
        this._ready = true
        for (const n of this._world.nodes.values()) this._addNode(n)
        this._refresh()
    }

    private _prepare(p: Part) {
        const m = p.material as any
        m.userData.disposeOnIdle = false
        this._fog.apply(m)
        if (p.geometry) p.geometry.userData.disposeOnIdle = false
    }

    private _setFor(n: ResourceNode): ChunkedInstances | undefined {
        const v = n.variant
        switch (n.type) {
        case 'tree': {
            if (!this._trees.length) return undefined
            // spruce up high, birch by the water, oaks between
            const h = heightAt(this._world.map, n.x, n.z)
            const k = h > 6 ? 3 : h < 1.4 ? 2 : (v % 5 === 0 ? 3 : v % 2)
            return this._trees[Math.min(k, this._trees.length - 1)]
        }
        case 'stone': return this._stones[v % Math.max(1, this._stones.length)]
        case 'ore': return this._ores[v % Math.max(1, this._ores.length)]
        case 'berry': return this._berries[0]
        case 'fish': return this._fish
        default: return undefined
        }
    }

    private _matrixOf(n: ResourceNode, out = new Matrix4()): Matrix4 {
        const y = n.type === 'fish' ? this._world.map.waterLevel - 0.1 : heightAt(this._world.map, n.x, n.z) - 0.05
        const r = hash3(n.id, 3, 7)
        let s = 0.8 + r * 0.4
        if (n.type === 'stone' || n.type === 'ore') s *= 0.5 + 0.5 * Math.sqrt(Math.max(0, n.amount / n.max))
        if (n.type === 'berry') s *= 0.65 + 0.35 * Math.max(0, n.amount / n.max)
        if (n.type === 'fish') s = 1.4
        const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), n.angle)
        return out.compose(new Vector3(n.x, y, n.z), q, new Vector3(s, s, s))
    }

    private _addNode(n: ResourceNode) {
        if (n.type === 'deer') return
        const set = this._setFor(n)
        if (!set) return
        this._drawnBy.set(n.id, set)
        set.add(n.id, n.x, n.z, this._matrixOf(n), n.type === 'ore' ? this._oreTint : undefined)
        if (n.type === 'tree' && !n.alive) this._layDown(n, 1)
    }

    /** A cut tree: toppled away from the woodcutter (t 0..1 of the fall) */
    private _layDown(n: ResourceNode, t: number) {
        const set = this._drawnBy.get(n.id)
        if (!set) return
        let f = this._falling.get(n.id)
        if (!f) {
            const a = hash3(n.id, 9, 1) * Math.PI * 2
            f = {id: n.id, t: 0, angle: a, axis: new Vector3(Math.cos(a), 0, Math.sin(a))}
            this._falling.set(n.id, f)
        }
        const e = t * t
        const base = this._matrixOf(n)
        const tilt = new Matrix4().makeRotationAxis(f.axis, e * Math.PI * 0.49)
        const p = new Vector3().setFromMatrixPosition(base)
        const m = new Matrix4().makeTranslation(p.x, p.y + e * 0.3, p.z).multiply(tilt).multiply(new Matrix4().makeTranslation(-p.x, -p.y, -p.z)).multiply(base)
        set.set(n.id, m)
        if (t >= 1 && !this._fallen.has(n.id)) {
            this._fallen.add(n.id)
            this._stumps.add(-n.id, n.x, n.z, new Matrix4().compose(new Vector3(n.x, p.y, n.z), new Quaternion(), new Vector3(1, 1, 1).multiplyScalar(0.8 + hash3(n.id, 1, 1) * 0.5)))
        }
    }

    /**
     * Woods on the land beyond the map (terrain.ts woodsBeyond): oaks and pines of the map's species, never cut, in
     * chunks of 512 m (a few draws for all of them; the frustum culls little out there anyway), no shadows cast
     */
    addBeyond(points: Vector3[]) {
        if (!this._trees.length || !this._treeParts.length) return
        const kinds = [0, Math.min(3, this._treeParts.length - 1)]
        const sets = kinds.map(k => new ChunkedInstances(this.root, this._treeParts[k], {chunk: 512, shadows: false}))
        points.forEach((pt, k) => {
            const r = hash3(k, 5, 11), s = 0.85 + hash3(k, 6, 11) * 0.6
            sets[pt.y > 5 || r < 0.3 ? 1 : 0].add(-1e7 - k, pt.x, pt.z, new Matrix4().compose(pt, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), r * 6.283), new Vector3(s, s, s)))
        })
    }

    /** The world's events since the last frame that change the resources */
    onEvent(e: {e: string, id?: number, type?: string}) {
        if (!this._ready) return
        if (e.e === 'fell') {
            const n = this._world.nodes.get(e.id!)
            if (n) this._falling.set(n.id, this._falling.get(n.id) ?? {id: n.id, t: 0, angle: 0, axis: new Vector3(Math.cos(hash3(n.id, 9, 1) * 6.28), 0, Math.sin(hash3(n.id, 9, 1) * 6.28))})
        } else if (e.e === 'depleted') {
            const set = this._drawnBy.get(e.id!)
            if (set) {
                if (e.type === 'tree' && !this._fallen.has(e.id!)) {
                    const n = {id: e.id!} as ResourceNode
                    void n
                }
                set.remove(e.id!)
                this._drawnBy.delete(e.id!)
            }
            this._falling.delete(e.id!)
        }
    }

    /** Each frame: falling trees, shrinking rocks and bushes, ripples */
    update(dt: number, time: number) {
        if (!this._ready) return
        for (const f of this._falling.values()) {
            if (this._fallen.has(f.id)) continue
            const n = this._world.nodes.get(f.id)
            if (!n) continue
            f.t = Math.min(1, f.t + dt / 1.1)
            this._layDown(n, f.t)
        }
        // every so often: the rocks and bushes being worked shrink
        if (Math.floor(time * 2) !== Math.floor((time - dt) * 2)) {
            for (const n of this._world.nodes.values()) {
                if (n.type !== 'stone' && n.type !== 'ore' && n.type !== 'berry') continue
                if (n.amount >= n.max) continue
                this._drawnBy.get(n.id)?.set(n.id, this._matrixOf(n), n.type === 'ore' ? this._oreTint : undefined)
            }
        }
        this._refresh()
    }

    private _refresh() {
        for (const s of [...this._trees, ...this._stones, ...this._ores, ...this._berries, this._stumps, this._fish]) s?.refresh()
    }

    /** The trees near a point (a tile's centre) for picking: the node on the tile */
    nodeAt(tx: number, tz: number): ResourceNode | undefined {
        const id = this._world.nodeAt[tz * this._world.map.w + tx]
        return id ? this._world.nodes.get(id) : undefined
    }
}

export const TILE_M = TILE
