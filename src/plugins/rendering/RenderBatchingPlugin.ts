import {
    Box3,
    BufferGeometry,
    Camera,
    DynamicDrawUsage,
    Frustum,
    InstancedBufferAttribute,
    InstancedInterleavedBuffer,
    InstancedMesh,
    InterleavedBufferAttribute,
    Light,
    LOD,
    Matrix4,
    Object3D,
    ShadowMapType,
    Sphere,
    Vector3,
    VSMShadowMap,
} from 'three'
import {onChange, serialize} from 'ts-browser-helpers'
import {uiButton, uiDropdown, uiFolderContainer, uiNumber, uiToggle} from 'uiconfig.js'
import {AViewerPluginEventMap, AViewerPluginSync, ThreeViewer} from '../../viewer'
import {IMaterial, IObject3D} from '../../core'

/**
 * How {@link RenderBatchingPlugin} splits the scene into chunks, so that a batch can still be culled by the camera:
 * - `auto`: a grid of {@link RenderBatchingPlugin.chunksPerAxis} cells along the longest side of the scene bounds
 * - `fixed`: cells of {@link RenderBatchingPlugin.chunkSize} world units
 * - `none`: one batch for all the objects of a key, wherever they are
 */
export type RenderBatchingChunkMode = 'auto' | 'fixed' | 'none'

export interface RenderBatchingPluginEventMap extends AViewerPluginEventMap {
    /** The batches were built again (a change in the scene, the selection or the settings) */
    rebuild: {batches: number, objects: number, lods: number}
}

interface ChunkGrid {
    /** Cell size, world units */
    size: number
    origin: Vector3
    /** Cells per axis, the index is clamped to it; 0: no limit */
    cells: number
}

interface Batch {
    key: string
    mesh: InstancedMesh
    members: IObject3D[]
    mirrored: boolean
    /** The world matrices the instances were set from, 16 numbers per member (float64, as Matrix4.elements) */
    last: Float64Array
    /** 1 for a member checked for moves every frame, 0 for one in a static subtree (`matrixWorldStatic`) */
    dynamic: Uint8Array
}

/** A level of a {@link LodBatch}: one `InstancedMesh` per mesh (part) of the level, and the copies shown at it */
interface LodLevel {
    /** One per mesh of the level; none for a level left to three.js ({@link own}) */
    parts: InstancedMesh[]
    /** The level is not batched: three.js draws its meshes (and culls each copy) when the LOD shows it */
    own: boolean
    mirrored: boolean[]
    /** The copies (indices in {@link LodBatch.lods}) at this level, in instance order */
    slots: number[]
    /** The instances written since the last upload; dirtyMax < dirtyMin: none */
    dirtyMin: number
    dirtyMax: number
}

/**
 * Copies of a `LOD` with the same levels (the same meshes, by geometry, material and flags): each copy picks its level
 * as `LOD.update` does, and the instances of a level are the copies at that level.
 */
interface LodBatch {
    key: string
    lods: LOD[]
    /** The meshes of each copy: [copy][level][part]; null for a level left to three.js */
    parts: (IObject3D[] | null)[][]
    levels: LodLevel[]
    /** The level of each copy; -1: not picked yet */
    level: Int32Array
    /** The instance of each copy in its level */
    slot: Int32Array
    /**
     * The world matrices of each copy when its instances were written: the LOD's (a copy at an empty level moves too),
     * then the parts at its level; ({@link maxParts} + 1) × 16 numbers per copy
     */
    last: Float64Array
    maxParts: number
    /** The bounds of the levels need to be computed again (a copy moved) */
    boundsDirty: boolean
    /** The distances and hysteresis of the levels (the same in all the copies: in the key) */
    distances: number[]
    hysteresis: number[]
    /** The bounds of the positions of the copies */
    positions: Box3
    /** 1 for a copy checked for moves every frame, 0 for one in a static subtree (`matrixWorldStatic`) */
    dynamic: Uint8Array
}

export interface RenderBatchingGroups {
    /** Meshes by key */
    meshes: Map<string, IObject3D[]>
    /** LOD copies by key, and the meshes of each level of each copy */
    lods: Map<string, {lods: LOD[], parts: (IObject3D[] | null)[][]}>
}

/**
 * A proxy whose instances are culled one by one for each camera: all its instances are kept here, and before each
 * render the ones each camera sees are written to that camera's list in the instance buffer
 * ({@link RenderBatchingPlugin.cullTriangles})
 */
interface CulledProxy {
    /** The matrices of all the instances, 16 per instance */
    full: Float32Array
    fullCount: number
    /** {@link full} changed since the last cull */
    dirty: boolean
    /** The instances a list can hold: the proxy's count */
    capacity: number
    /**
     * The instance buffer: one list for each camera, list `j` from instance `j * capacity` on. List 0 is the view's,
     * the others the shadow cameras' ({@link shadowLists}). A list keeps its place, so each view below is bound with
     * the same offset every time.
     */
    buffer: InstancedInterleavedBuffer
    /** The view of {@link buffer} for each list: the proxy's `instanceMatrix` while that list is drawn */
    views: InterleavedBufferAttribute[]
    /** The instances in each list (indices in {@link full}) */
    lists: Int32Array[]
    /** How many instances each list has */
    counts: number[]
    /** A list whose part of the buffer is out of date (the instances moved since it was written) */
    stale: boolean[]
    /** The lists the last cull wrote: the view's, and the shadow cameras' if a shadow map is drawn in that render */
    kept: number
    /** The list of each shadow camera, for this render (shared by the proxies of a plugin) */
    shadowLists: Map<Camera, number>
}

const mirror = new Matrix4().makeScale(-1, 1, 1)
const cullFrustum = new Frustum()
const cullMatrix = new Matrix4()

/**
 * Draws one list of a culled proxy: its view of the instance buffer as the instance matrices (three.js binds them again
 * when the attribute changes), and its count. The buffer is uploaded once per render, before the shadow maps.
 */
function drawList(mesh: InstancedMesh, c: CulledProxy, list: number) {
    (mesh as {instanceMatrix: InstancedBufferAttribute | InterleavedBufferAttribute}).instanceMatrix = c.views[list]
    mesh.count = c.counts[list]
}
/**
 * One render of three.js draws the shadow maps and then the scene from the same instance buffer: these hooks, called
 * right before each draw, pick the list of the camera that draws: the view's for the scene, a shadow camera's for its
 * shadow map. A shadow camera with no list (a light added since the last render) draws the view's.
 */
function culledOnBeforeRender(this: InstancedMesh & {__culled?: CulledProxy}) {
    if (this.__culled) drawList(this, this.__culled, 0)
}
function culledOnBeforeShadow(this: InstancedMesh & {__culled?: CulledProxy}, _r: unknown, _o: unknown, _c: unknown, shadowCamera: Camera) {
    const c = this.__culled
    if (!c) return
    const j = c.shadowLists.get(shadowCamera)
    // a list the cull did not write (shadows turned on for this proxy since) draws the view's
    drawList(this, c, j !== undefined && j < c.kept ? j : 0)
}
/** Back to the view's list after a shadow map: what the proxy holds between draws (raycasting reads it) */
function culledOnAfterShadow(this: InstancedMesh & {__culled?: CulledProxy}) {
    if (this.__culled) drawList(this, this.__culled, 0)
}
/** The instances of each list in a cull, and whether the list changed */
const cullCounts: number[] = []
const cullChanged: boolean[] = []
const tempMatrix = new Matrix4()
const tempSphere = new Sphere()
const tempBox = new Box3()
const tempBox2 = new Box3()
const tempVec = new Vector3()
const cameraPos = new Vector3()

/**
 * Render Batching Plugin
 *
 * Draws the meshes of the scene that share a geometry and a material as one `InstancedMesh` per chunk of the scene: one
 * draw call in every scene pass (G-buffer, main render, shadow maps, velocity) instead of one per mesh. The scene does
 * not change: the meshes stay where they are, with their geometry, material, name and data, so picking, the editor,
 * undo, saving and export work on them as before. The plugin keeps the batches (the proxies) in its own group, which is
 * not saved, and marks each batched mesh with `drawnBy`, so the renderer leaves it out (three-modded 0.168.10011 or
 * newer, see {@link RenderBatchingPlugin.supported}).
 *
 * - The batches follow the meshes: a moved mesh moves its instance before the next render. A change in the scene (an
 *   object added or removed, a material or geometry swapped, visibility) or in the selection checks the groups again
 *   and builds the batches that changed.
 * - A mesh is batched when it is visible, opaque (not transparent, no transmission), has one material and no morph
 *   targets, is not skinned, instanced or batched, has no custom depth or G-buffer material, has at most
 *   {@link maxTriangles} triangles, is not selected (`PickingPlugin`: the outline draws the selected objects), and
 *   `userData.batchDisabled` is not set. At least {@link minInstances} such meshes with the same key form a batch.
 * - The key: the material, the geometry, whether the mesh is mirrored (a negative scale), `castShadow`,
 *   `receiveShadow`, `renderOrder`, the layers, `frustumCulled` and the chunk.
 * - Copies of a three.js `LOD` (with `autoUpdate`, two levels or more) whose levels have the same meshes form an LOD
 *   batch: one `InstancedMesh` per mesh of each level, per chunk (by the position of the LOD). Each copy picks its level
 *   from its distance to the main camera as `LOD.update` does (its own distances and hysteresis), and is an instance of
 *   the meshes of that level; a copy that changes level moves to the other level's instances, and only the instances
 *   that changed are uploaded. A level may be empty (an `Object3D` with no meshes: the copy is not drawn there). The
 *   copies keep `getCurrentLevel()` and the visibility of their levels as `LOD.update` sets them. A level with a mesh
 *   that is not batchable (more than {@link maxTriangles}: the near levels of a dense scan, transparent, ...) is left to
 *   three.js, which culls and draws each copy at that level; the other levels are batched. The meshes of a LOD that
 *   cannot be batched (a light, a hidden or selected part, no batchable level) are left alone: the LOD shows and hides
 *   them every frame.
 * - GPU picking draws the meshes themselves (`renderer.userData.drawProxiedObjects`).
 * - A subtree that the batches draw whole (a placed copy of a model) is marked `proxiedSubtree`: the renderer, the shadow
 *   maps and the G-buffer pass skip it instead of walking each of its objects.
 *
 * @category Plugins
 */
@uiFolderContainer('Render Batching')
export class RenderBatchingPlugin extends AViewerPluginSync<RenderBatchingPluginEventMap> {
    public static readonly PluginType = 'RenderBatchingPlugin'

    /** Whether three.js here can leave out the batched objects (three-modded with `Object3D.drawnBy`) */
    static get supported(): boolean {
        return 'drawnBy' in new Object3D()
    }

    @uiToggle('Enabled')
    @serialize()
    @onChange(RenderBatchingPlugin.prototype.refresh)
        enabled = true

    /** The fewest meshes with the same key that are drawn as one batch */
    @uiNumber('Min meshes per batch', {stepSize: 1})
    @serialize()
    @onChange(RenderBatchingPlugin.prototype.refresh)
        minInstances = 2

    /** A mesh with more triangles is drawn alone: its cost is in its triangles, not in its draw call */
    @uiNumber('Max triangles per mesh', {stepSize: 1})
    @serialize()
    @onChange(RenderBatchingPlugin.prototype.refresh)
        maxTriangles = 65536

    @uiDropdown('Chunks', (['auto', 'fixed', 'none'] as RenderBatchingChunkMode[]).map(label => ({label})))
    @serialize()
    @onChange(RenderBatchingPlugin.prototype.refresh)
        chunkMode: RenderBatchingChunkMode = 'auto'

    /** Cell size of the `fixed` chunk mode, in world units */
    @uiNumber('Chunk size (fixed)')
    @serialize()
    @onChange(RenderBatchingPlugin.prototype.refresh)
        chunkSize = 10

    /** Cells along the longest side of the scene bounds in the `auto` chunk mode */
    @uiNumber('Chunks per axis (auto)', {stepSize: 1})
    @serialize()
    @onChange(RenderBatchingPlugin.prototype.refresh)
        chunksPerAxis = 4

    /**
     * A batch whose instances have at least this many triangles (the near levels of a dense scan) is culled instance by
     * instance for each render (the camera, and the shadow cameras for a shadow caster) instead of by chunk: a few
     * heavy copies, each worth the test. 0: chunks only.
     */
    @uiNumber('Cull instances from (triangles)', {stepSize: 1})
    @serialize()
    @onChange(RenderBatchingPlugin.prototype.refresh)
        cullTriangles = 4000

    /** The number of batches (an LOD batch counts once) */
    @uiNumber('Batches', {readOnly: true, stepSize: 1})
    get batchCount() {
        return this._batches.length + this._lodBatches.length
    }

    /** The number of `LOD` copies drawn by the LOD batches */
    @uiNumber('Batched LODs', {readOnly: true, stepSize: 1})
    get batchedLodCount() {
        let n = 0
        for (const b of this._lodBatches) n += b.lods.length
        return n
    }

    /** The number of meshes drawn by the batches */
    @uiNumber('Batched meshes', {readOnly: true, stepSize: 1})
    get batchedCount() {
        let n = 0
        for (const b of this._batches) n += b.members.length
        return n
    }

    /** The group that holds the batches, in the scene but outside its model root: not saved, picked or exported */
    readonly root = new Object3D()

    private _batches: Batch[] = []
    private _lodBatches: LodBatch[] = []
    /** The proxies culled instance by instance ({@link cullTriangles}) */
    private _culled = new Map<InstancedMesh, CulledProxy>()
    /** The lights in the model that cast shadows, found in the last build (the others are looked up in each cull) */
    private _modelLights: Light[] = []
    /** The list of each shadow camera in the culled proxies, for the current render */
    private _shadowLists = new Map<Camera, number>()
    /** A change was seen: compare the groups with the batches before the next render */
    private _needsCheck = true
    /** Check the members in static subtrees for moves in the next sync (a change in the scene, or refresh()) */
    private _checkStatic = true
    /** Whether an object is in a static subtree, by object, for one build */
    private _staticCache = new Map<Object3D, boolean>()
    private _warned = false

    constructor(enabled = true) {
        super()
        this.enabled = enabled
        this.root.name = 'Render Batches'
        this.root.userData.isRenderBatchRoot = true
        // also when the whole scene, not its model root, is exported
        this.root.userData.excludeFromExport = true
    }

    /** Checks the groups again before the next render, and builds the batches that changed */
    @uiButton('Refresh')
    refresh() {
        this._needsCheck = true
        this._checkStatic = true
        this._viewer?.setDirty()
    }

    /** The batch that draws an object, if any */
    getBatch(object: IObject3D): InstancedMesh | undefined {
        const b = object.drawnBy as InstancedMesh | null | undefined
        if (!b) return undefined
        if (this._batches.some(x => x.mesh === b)) return b
        return this._lodBatches.some(x => x.levels.some(l => l.parts.includes(b))) ? b : undefined
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // the scene's add of Object3D: the group stays a plain three.js object (not upgraded, not in the model root)
        Object3D.prototype.add.call(viewer.scene, this.root)
        viewer.scene.addEventListener('sceneUpdate', this._onSceneChange)
        viewer.scene.addEventListener('materialChanged', this._onSceneChange)
        viewer.scene.addEventListener('geometryChanged', this._onSceneChange)
        viewer.addEventListener('preRender', this._onPreRender)
        // the instances follow their meshes in the first render of a frame, after three.js updated the world matrices
        // (scene.onBeforeRender comes right after scene.updateMatrixWorld in WebGLRenderer.render)
        const scene = viewer.scene
        const before = scene.onBeforeRender
        this._sceneBeforeRender = before
        scene.onBeforeRender = (...args) => {
            if (this._syncPending) {
                this._syncPending = false
                this._sync()
            }
            // every render: the heavy instances in view of this one's camera (before three.js uploads the buffers)
            this._cull(args[0] as any, args[2] as Camera)
            return before.apply(scene, args)
        }
        this._hookedBeforeRender = scene.onBeforeRender
        viewer.forPlugin<AViewerPluginSync>('Picking', (p) => {
            p.addEventListener('selectedObjectChanged' as any, this._onSceneChange)
        }, (p) => {
            p.removeEventListener('selectedObjectChanged' as any, this._onSceneChange)
        }, this)
        this.refresh()
    }

    onRemove(viewer: ThreeViewer) {
        viewer.scene.removeEventListener('sceneUpdate', this._onSceneChange)
        viewer.scene.removeEventListener('materialChanged', this._onSceneChange)
        viewer.scene.removeEventListener('geometryChanged', this._onSceneChange)
        viewer.removeEventListener('preRender', this._onPreRender)
        if (this._sceneBeforeRender && viewer.scene.onBeforeRender === this._hookedBeforeRender) viewer.scene.onBeforeRender = this._sceneBeforeRender
        this._sceneBeforeRender = this._hookedBeforeRender = undefined
        this._syncPending = false
        // the selection listener: forPlugin unmounts it when this plugin is removed
        this._clear()
        this.root.removeFromParent()
        super.onRemove(viewer)
    }

    dispose() {
        this._clear()
        super.dispose()
    }

    private _sceneBeforeRender?: Object3D['onBeforeRender']
    private _hookedBeforeRender?: Object3D['onBeforeRender']
    /** Sync the instances in the next scene.onBeforeRender */
    private _syncPending = false

    private _onSceneChange = () => {
        this._needsCheck = true
        this._checkStatic = true
    }

    private _onPreRender = () => {
        this.update()
    }

    /**
     * Brings the batches up to date: after a change, the groups are compared with the batches and the batches that
     * changed are built again; then, in the first render (after three.js updated the world matrices), the instances
     * follow the world matrices of their meshes. Called before each render of the viewer.
     */
    update() {
        const viewer = this._viewer
        if (!viewer) return
        if (this.isDisabled() || !RenderBatchingPlugin.supported) {
            if (this._batches.length || this._lodBatches.length) this._clear()
            if (!this.isDisabled() && !this._warned) {
                this._warned = true
                viewer.console.warn('RenderBatchingPlugin: this three.js has no Object3D.drawnBy (three-modded 0.168.10011 or newer); nothing is batched')
            }
            return
        }
        if (this._needsCheck) {
            this._needsCheck = false
            // the keys read the world matrices (chunk, mirror): up to date for the changes since the last render
            viewer.scene.updateMatrixWorld()
            this._build(this._groups())
        }
        this._syncPending = true
    }

    /** The meshes and the LOD copies to batch, by key, in scene order. A key with too few is left out. */
    protected _groups(): RenderBatchingGroups {
        const viewer = this._viewer!
        const excluded = new Set<Object3D>()
        const picking = viewer.getPlugin<AViewerPluginSync & {getSelectedObjects?: () => any[]}>('Picking')
        for (const s of picking?.getSelectedObjects?.() ?? []) if (s?.isObject3D) (s as Object3D).traverse(o => excluded.add(o))
        const grid = this._grid()
        const meshes = new Map<string, IObject3D[]>()
        const lods: RenderBatchingGroups['lods'] = new Map()
        const lights: Light[] = []
        const visit = (o: IObject3D) => {
            if ((o as any).isLight) lights.push(o as any as Light)
            if (!o.visible) return
            if (RenderBatchingPlugin._isAutoLod(o)) {
                // the LOD shows and hides its levels every frame (no event): its meshes are never batched one by one
                const lod = o as any as LOD
                const parts = excluded.has(lod) ? undefined : this._lodParts(lod, excluded)
                if (parts) {
                    const key = this._lodKey(lod, parts, grid)
                    let g = lods.get(key)
                    if (!g) lods.set(key, g = {lods: [], parts: []})
                    g.lods.push(lod)
                    g.parts.push(parts)
                }
                return
            }
            if (!excluded.has(o) && this._isBatchable(o)) {
                const key = this._key(o, grid)
                let g = meshes.get(key)
                if (!g) meshes.set(key, g = [])
                g.push(o)
            }
            for (const c of o.children) visit(c as IObject3D)
        }
        visit(viewer.scene.modelRoot)
        // the lights in the model, for the culled batches (the ones around it are looked up in each cull: _shadowFrusta)
        this._modelLights = lights
        const min = Math.max(2, this.minInstances)
        for (const [key, g] of meshes) if (g.length < min) meshes.delete(key)
        for (const [key, g] of lods) if (g.lods.length < min) lods.delete(key)
        return {meshes, lods}
    }

    /** A LOD that picks its level every frame: `autoUpdate` and two levels or more */
    private static _isAutoLod(o: Object3D) {
        return !!(o as LOD).isLOD && (o as LOD).autoUpdate && (o as LOD).levels.length > 1
    }

    /**
     * The meshes of each level of a LOD, in scene order, or undefined when it cannot be batched: its children are its
     * levels, each holding meshes and plain objects, all visible (the visibility of a level itself is the LOD's), and
     * nothing selected. A level with a mesh that is not batchable (more than {@link maxTriangles}, transparent, ...)
     * is null: left to three.js, which culls and draws each copy at that level. A LOD with no level batched is not.
     */
    protected _lodParts(lod: LOD, excluded: Set<Object3D>): (IObject3D[] | null)[] | undefined {
        if (lod.children.length !== lod.levels.length) return undefined
        const levels: (IObject3D[] | null)[] = []
        for (const level of lod.levels) {
            if (level.object.parent !== lod) return undefined
            const parts: IObject3D[] = []
            let ok = true, batchable = true
            const visit = (o: IObject3D, isLevel: boolean) => {
                if (!ok) return
                const a = o as any
                if (excluded.has(o) || !isLevel && !o.visible || a.isLight || a.isCamera || a.isLOD || a.isLine || a.isPoints || a.isSprite || o.isDrawProxy) ok = false
                else if (o.isMesh) {
                    if (this._isBatchable(o)) parts.push(o)
                    else batchable = false
                }
                for (const c of o.children) visit(c as IObject3D, false)
            }
            visit(level.object as IObject3D, true)
            if (!ok) return undefined
            levels.push(batchable ? parts : null)
        }
        // something to batch: a level with meshes (an empty level alone draws nothing)
        return levels.some(l => l?.length) ? levels : undefined
    }

    /**
     * The key of a LOD copy: the distance, hysteresis and meshes of each level (as {@link _key}, without the chunk), and
     * the chunk of the LOD
     */
    protected _lodKey(lod: LOD, parts: (IObject3D[] | null)[], grid?: ChunkGrid): string {
        const levels = parts.map((level, l) => lod.levels[l].distance + ':' + lod.levels[l].hysteresis + '=' + (level ? level.map(o => this._key(o)).join(';') : 'own'))
        return ['lod', grid ? this._cell(tempVec.setFromMatrixPosition(lod.matrixWorld), grid) : '', ...levels].join('/')
    }

    /** Whether a mesh can be drawn by a batch, see {@link RenderBatchingPlugin} */
    protected _isBatchable(o: IObject3D): boolean {
        if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh || o.isSkinnedMesh || o.isDrawProxy) return false
        if (o.userData.batchDisabled) return false
        const g = o.geometry as BufferGeometry | undefined
        const m = o.material as IMaterial | IMaterial[] | undefined
        if (!g || !g.attributes.position || !m || Array.isArray(m)) return false
        if (!m.visible || m.transparent || ((m as any).transmission ?? 0) > 0 || (m as any).isShaderMaterial) return false
        if (Object.keys(g.morphAttributes).length) return false
        // a custom depth or distance material (an impostor's shadow) goes with the batch; a G-buffer material set on the
        // object or a forced one does not (the passes read them from upgraded objects)
        if (o.customGBufferMaterial || o.forcedOverrideMaterial) return false
        const triangles = (g.index ? g.index.count : g.attributes.position.count) / 3
        return triangles <= this.maxTriangles
    }

    protected _key(o: IObject3D, grid?: ChunkGrid): string {
        let chunk = ''
        if (grid) {
            const g = o.geometry as BufferGeometry
            if (!g.boundingSphere) g.computeBoundingSphere()
            chunk = this._cell(tempSphere.copy(g.boundingSphere!).applyMatrix4(o.matrixWorld).center, grid)
        }
        const m = o.material as IMaterial
        return [m.uuid, o.geometry!.uuid, o.matrixWorld.determinant() < 0 ? 'm' : '', o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0,
            o.renderOrder, o.layers.mask, o.frustumCulled ? 1 : 0, o.customDepthMaterial?.uuid ?? '', o.customDistanceMaterial?.uuid ?? '', chunk].join('|')
    }

    /** The chunk cell of a point */
    protected _cell(c: Vector3, grid: ChunkGrid): string {
        const cell = (v: number, min: number) => {
            const i = Math.floor((v - min) / grid.size)
            return grid.cells > 0 ? Math.min(Math.max(i, 0), grid.cells - 1) : i
        }
        return cell(c.x, grid.origin.x) + ',' + cell(c.y, grid.origin.y) + ',' + cell(c.z, grid.origin.z)
    }

    /**
     * The chunk grid: `fixed`, cells of {@link chunkSize} from the world origin; `auto`, {@link chunksPerAxis} cells along
     * the longest side of the model bounds, from their corner (a mesh centre on the far side counts in the last cell).
     */
    protected _grid(): ChunkGrid | undefined {
        if (this.chunkMode === 'fixed') return this.chunkSize > 0 ? {size: this.chunkSize, origin: new Vector3(), cells: 0} : undefined
        const cells = Math.floor(this.chunksPerAxis)
        if (this.chunkMode !== 'auto' || !(cells > 1)) return undefined
        const box = this._viewer!.scene.getModelBounds(false, true, true) as Box3
        if (box.isEmpty()) return undefined
        const size = box.getSize(new Vector3())
        const longest = Math.max(size.x, size.y, size.z)
        return longest > 0 ? {size: longest / cells, origin: box.min.clone(), cells} : undefined
    }

    /** Builds the batches of the groups that are not batched as they are yet, and removes the others */
    protected _build(groups: RenderBatchingGroups) {
        this._staticCache.clear()
        const keep: Batch[] = []
        for (const b of this._batches) {
            const g = groups.meshes.get(b.key)
            if (g && g.length === b.members.length && g.every((o, i) => o === b.members[i]) && g.every(o => o.drawnBy === b.mesh)) {
                keep.push(b)
                groups.meshes.delete(b.key)
            } else this._removeBatch(b)
        }
        this._batches = keep
        for (const [key, members] of groups.meshes) this._batches.push(this._makeBatch(key, members))
        const keepLods: LodBatch[] = []
        for (const b of this._lodBatches) {
            const g = groups.lods.get(b.key)
            if (g && g.lods.length === b.lods.length && g.lods.every((o, i) => o === b.lods[i]) &&
                g.parts.every((levels, i) => levels.every((parts, l) => {
                    const had = b.parts[i][l]
                    if (!parts || !had) return parts === had
                    return parts.length === had.length && parts.every((o, k) => o === had[k] && o.drawnBy === b.levels[l].parts[k])
                }))) {
                keepLods.push(b)
                groups.lods.delete(b.key)
            } else this._removeLodBatch(b)
        }
        this._lodBatches = keepLods
        for (const [key, g] of groups.lods) this._lodBatches.push(this._makeLodBatch(key, g.lods, g.parts))
        this._staticCache.clear()
        this._markSubtrees()
        this.dispatchEvent({type: 'rebuild', batches: this.batchCount, objects: this.batchedCount, lods: this.batchedLodCount})
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
    }

    /** An `InstancedMesh` that draws copies of a mesh (with its flags); a mirrored one carries the mirror */
    protected _makeProxy(first: IObject3D, count: number, mirrored: boolean): InstancedMesh {
        const mesh = new InstancedMesh(first.geometry as BufferGeometry, first.material as IMaterial, count)
        mesh.name = `${first.name || 'Mesh'} ×${count}`
        ;(mesh as InstancedMesh & Pick<IObject3D, 'isDrawProxy'>).isDrawProxy = true
        mesh.castShadow = first.castShadow
        mesh.receiveShadow = first.receiveShadow
        mesh.renderOrder = first.renderOrder
        mesh.layers.mask = first.layers.mask
        mesh.frustumCulled = first.frustumCulled
        // the shadow maps draw the batch with the meshes' own depth materials (in the key)
        if (first.customDepthMaterial) mesh.customDepthMaterial = first.customDepthMaterial
        if (first.customDistanceMaterial) mesh.customDistanceMaterial = first.customDistanceMaterial
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        // a mirrored group: the batch carries the mirror, so three.js flips the winding for it (from its matrixWorld),
        // and each instance is the mirror (its own inverse) times the mesh's world matrix
        mesh.matrixAutoUpdate = false
        if (mirrored) mesh.matrix.copy(mirror)
        const g = first.geometry as BufferGeometry
        const triangles = (g.index ? g.index.count : g.attributes.position.count) / 3
        if (this.cullTriangles > 0 && triangles >= this.cullTriangles) {
            const c: CulledProxy = {
                full: new Float32Array(count * 16), fullCount: 0, dirty: true, capacity: count,
                buffer: undefined as any, views: [], lists: [], counts: [], stale: [], kept: 0, shadowLists: this._shadowLists,
            }
            this._culled.set(mesh, c)
            ;(mesh as any).__culled = c
            // the view's list; the shadow cameras' are added in the first cull (_cull)
            this._allocLists(mesh, c, 1)
            mesh.onBeforeRender = culledOnBeforeRender
            mesh.onBeforeShadow = culledOnBeforeShadow
            mesh.onAfterShadow = culledOnAfterShadow
        }
        return mesh
    }

    /** Writes an instance's matrix: to the instance buffer, or to the full list of a culled proxy */
    private _writeInstance(mesh: InstancedMesh, i: number, m: Matrix4) {
        const c = this._culled.get(mesh)
        if (!c) return mesh.setMatrixAt(i, m)
        m.toArray(c.full, i * 16)
        c.dirty = true
    }

    /**
     * A culled proxy's instance buffer with room for `n` lists (the instances so far are written again in the next cull).
     * The old buffer's GPU copy is freed (InstancedMesh.dispose: three.js uploads the new one in the next draw).
     */
    private _allocLists(mesh: InstancedMesh, c: CulledProxy, n: number) {
        if (c.buffer) mesh.dispose()
        c.buffer = new InstancedInterleavedBuffer(new Float32Array(n * c.capacity * 16), 16, 1).setUsage(DynamicDrawUsage)
        c.views = []
        for (let j = 0; j < n; j++) {
            c.views.push(new InterleavedBufferAttribute(c.buffer, 16, j * c.capacity * 16))
            c.lists[j] ??= new Int32Array(c.capacity)
            c.counts[j] ??= 0
            c.stale[j] = true // written in the next cull
        }
        c.kept = 0
        drawList(mesh, c, 0)
        mesh.count = 0 // until the first cull
    }

    /**
     * Before each render: for each culled proxy, the instances in the camera's frustum go to the view's list, and for a
     * shadow caster the ones in each shadow camera's frustum to that camera's list, in a render that draws the shadow
     * maps (three.js draws them only when asked: `shadowMap.autoUpdate` or `needsUpdate`). A list that did not change
     * is not uploaded again.
     */
    protected _cull(renderer: {userData?: any, shadowMap?: {enabled: boolean, autoUpdate?: boolean, needsUpdate?: boolean, type?: ShadowMapType}} | undefined, camera: Camera | undefined) {
        if (!this._culled.size || !camera || renderer?.userData?.drawProxiedObjects) return
        cullMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        cullFrustum.setFromProjectionMatrix(cullMatrix)
        // a list for each shadow camera; the lights without a frustum (point lights: all the casters) share one
        const tests: (Frustum | null)[] = [cullFrustum]
        const lists = this._shadowLists
        lists.clear()
        let all = -1
        const sm = renderer?.shadowMap
        if (sm?.enabled && (sm.autoUpdate !== false || sm.needsUpdate)) for (const [shadowCamera, frustum] of this._shadowFrusta()) {
            if (frustum) {
                lists.set(shadowCamera, tests.length)
                tests.push(frustum)
            } else {
                if (all < 0) {
                    all = tests.length
                    tests.push(null)
                }
                lists.set(shadowCamera, all)
            }
        }
        for (const [mesh, c] of this._culled) {
            if (!mesh.parent || !mesh.visible) continue
            const g = mesh.geometry
            if (!g.boundingSphere) g.computeBoundingSphere()
            // drawn in the shadow maps: a caster, and with VSM a receiver (as three.js does)
            const inShadows = mesh.castShadow || mesh.receiveShadow && sm?.type === VSMShadowMap
            const n = inShadows ? tests.length : 1
            if (c.views.length < n) this._allocLists(mesh, c, n)
            if (c.dirty) {
                c.stale.fill(true)
                c.dirty = false
            }
            for (let j = 0; j < n; j++) {
                cullCounts[j] = 0
                cullChanged[j] = c.stale[j]
            }
            for (let i = 0; i < c.fullCount; i++) {
                tempMatrix.fromArray(c.full, i * 16).premultiply(mesh.matrixWorld)
                tempSphere.copy(g.boundingSphere!).applyMatrix4(tempMatrix)
                for (let j = 0; j < n; j++) {
                    const f = tests[j]
                    if (f && !f.intersectsSphere(tempSphere)) continue
                    const l = c.lists[j], k = cullCounts[j]++
                    if (l[k] !== i) {
                        l[k] = i
                        cullChanged[j] = true
                    }
                }
            }
            const a = c.buffer.array as Float32Array
            let upload = false
            for (let j = 0; j < n; j++) {
                const k = cullCounts[j]
                // more instances: the ones past the old count are not in the buffer (the others are, if not stale)
                if (k > c.counts[j]) cullChanged[j] = true
                c.counts[j] = k
                if (!cullChanged[j]) continue
                c.stale[j] = false
                if (!k) continue
                const base = j * c.capacity * 16, l = c.lists[j]
                for (let q = 0; q < k; q++) a.set(c.full.subarray(l[q] * 16, l[q] * 16 + 16), base + q * 16)
                c.buffer.addUpdateRange(base, k * 16)
                upload = true
            }
            if (upload) {
                // ranges add up until three.js uploads them (in the next draw of the proxy): past a few, the whole buffer
                if (c.buffer.updateRanges.length > 32) {
                    c.buffer.clearUpdateRanges()
                    c.buffer.addUpdateRange(0, a.length)
                }
                c.buffer.needsUpdate = true
            }
            c.kept = n
            drawList(mesh, c, 0) // the shadow maps draw their own lists (culledOnBeforeShadow)
        }
    }

    /**
     * The shadow cameras of the lights that cast shadows, with their frustums as three.js computes them for its shadow
     * maps (null for a light without one, a point light: every caster). The lights in the model are the ones of the
     * last build; the others (CascadedShadowsPlugin's, around the model) are looked up now.
     */
    private _shadowFrusta(): [Camera, Frustum | null][] {
        const out: [Camera, Frustum | null][] = []
        const add = (l: Light) => {
            if (!l.visible || !l.castShadow || !l.shadow || !l.parent) return
            if ((l as any).isDirectionalLight || (l as any).isSpotLight) {
                l.shadow.updateMatrices(l)
                out.push([l.shadow.camera, l.shadow.getFrustum()])
            } else out.push([l.shadow.camera, null])
        }
        for (const l of this._modelLights) add(l)
        const scene = this._viewer?.scene
        if (scene) for (const c of scene.children) if (c !== scene.modelRoot && c !== this.root) c.traverse(o => {
            if ((o as any).isLight) add(o as Light)
        })
        return out
    }

    /** The bounds of a culled proxy: all its instances (three.js would compute them from the ones in view) */
    private _fullBounds(mesh: InstancedMesh, c: CulledProxy) {
        const g = mesh.geometry
        if (!g.boundingSphere) g.computeBoundingSphere()
        tempBox.makeEmpty()
        for (let i = 0; i < c.fullCount; i++) {
            tempSphere.copy(g.boundingSphere!).applyMatrix4(tempMatrix.fromArray(c.full, i * 16))
            tempBox.union(tempSphere.getBoundingBox(tempBox2))
        }
        mesh.boundingBox = (mesh.boundingBox ?? new Box3()).copy(tempBox)
        mesh.boundingSphere = tempBox.getBoundingSphere(mesh.boundingSphere ?? new Sphere())
    }

    protected _makeBatch(key: string, members: IObject3D[]): Batch {
        const first = members[0]
        const mirrored = first.matrixWorld.determinant() < 0
        const mesh = this._makeProxy(first, members.length, mirrored)
        const batch: Batch = {key, mesh, members, mirrored, last: new Float64Array(members.length * 16), dynamic: this._dynamicFlags(members)}
        for (let i = 0; i < members.length; i++) {
            this._setInstance(batch, i)
            members[i].drawnBy = mesh
        }
        const c = this._culled.get(mesh)
        if (c) {
            c.fullCount = members.length
            this._fullBounds(mesh, c)
        }
        this.root.add(mesh)
        mesh.updateMatrixWorld(true)
        return batch
    }

    private _setInstance(batch: Batch, i: number) {
        const world = batch.members[i].matrixWorld
        batch.last.set(world.elements, i * 16)
        tempMatrix.copy(world)
        if (batch.mirrored) tempMatrix.premultiply(mirror)
        this._writeInstance(batch.mesh, i, tempMatrix)
    }

    /**
     * 1 per object that is not in a static subtree (`matrixWorldStatic` on it or an ancestor): checked for moves every
     * frame. The objects in a static subtree are checked after a change in the scene, or {@link refresh}.
     */
    protected _dynamicFlags(objects: Object3D[]): Uint8Array {
        const cache = this._staticCache
        const isStatic = (o: Object3D | null): boolean => {
            if (!o) return false
            let r = cache.get(o)
            if (r === undefined) cache.set(o, r = !!(o as IObject3D).matrixWorldStatic || isStatic(o.parent))
            return r
        }
        const flags = new Uint8Array(objects.length)
        objects.forEach((o, i) => flags[i] = isStatic(o) ? 0 : 1)
        return flags
    }

    /** The instances follow their meshes; a mesh that is mirrored now, or no longer, makes its group change */
    protected _sync() {
        // the static members only after a change
        const all = this._checkStatic
        this._checkStatic = false
        for (const b of this._batches) {
            let moved = false
            for (let i = 0; i < b.members.length; i++) {
                if (!all && !b.dynamic[i]) continue
                const e = b.members[i].matrixWorld.elements
                const last = b.last
                const o = i * 16
                let same = true
                for (let k = 0; k < 16; k++) if (e[k] !== last[o + k]) {
                    same = false
                    break
                }
                if (same) continue
                if ((b.members[i].matrixWorld.determinant() < 0) !== b.mirrored) {
                    this.refresh()
                    continue
                }
                this._setInstance(b, i)
                moved = true
            }
            if (moved) {
                const c = this._culled.get(b.mesh)
                if (c) this._fullBounds(b.mesh, c)
                else {
                    b.mesh.instanceMatrix.needsUpdate = true
                    b.mesh.boundingSphere = null
                    b.mesh.boundingBox = null
                }
            }
        }
        this._syncLods(all)
    }

    protected _makeLodBatch(key: string, lods: LOD[], parts: (IObject3D[] | null)[][]): LodBatch {
        const n = lods.length
        const name = lods[0].name || 'LOD'
        let maxParts = 0
        const levels = parts[0].map((own, l): LodLevel => {
            // a level left to three.js: no instances, its copies are only counted
            const first = own ?? []
            maxParts = Math.max(maxParts, first.length)
            const mirrored = first.map(o => o.matrixWorld.determinant() < 0)
            const meshes = first.map((o, k) => {
                const mesh = this._makeProxy(o, n, mirrored[k])
                mesh.name = `${name} L${l} ${o.name || 'Mesh'} ×${n}`
                // no copy is at this level until the first sync
                mesh.count = 0
                mesh.visible = false
                this.root.add(mesh)
                mesh.updateMatrixWorld(true)
                return mesh
            })
            return {parts: meshes, own: !own, mirrored, slots: [], dirtyMin: Infinity, dirtyMax: -1}
        })
        const batch: LodBatch = {
            key, lods, parts, levels, maxParts,
            level: new Int32Array(n).fill(-1),
            slot: new Int32Array(n),
            last: new Float64Array(n * (maxParts + 1) * 16),
            boundsDirty: false,
            distances: lods[0].levels.map(l => l.distance),
            hysteresis: lods[0].levels.map(l => l.hysteresis),
            positions: new Box3(),
            dynamic: this._dynamicFlags(lods),
        }
        for (let i = 0; i < n; i++) for (let l = 0; l < levels.length; l++) {
            const p = parts[i][l] ?? []
            for (let k = 0; k < p.length; k++) p[k].drawnBy = levels[l].parts[k]
        }
        this._lodBounds(batch)
        return batch
    }

    /**
     * The level a LOD copy is at: as `LOD.update`, the last level whose distance the copy is at or past, a level's
     * distance less its hysteresis when the copy is at that level now (before the first pick: when that level is visible)
     */
    protected _pickLevel(lod: LOD, distance: number, current: number): number {
        const levels = lod.levels
        let i = 1
        for (; i < levels.length; i++) {
            let d = levels[i].distance
            if (current < 0 ? levels[i].object.visible : i === current) d -= d * levels[i].hysteresis
            if (distance < d) break
        }
        return i - 1
    }

    /** Each LOD copy picks its level from its distance to the main camera, and the instances follow the copies */
    protected _syncLods(all = true) {
        if (!this._lodBatches.length) return
        const camera = this._viewer?.scene.mainCamera as Camera | undefined
        if (!camera) return
        camera.getWorldPosition(cameraPos)
        const zoom = (camera as any).zoom || 1
        for (const b of this._lodBatches) {
            // all the copies at one level, and the chunk inside that level's distances: no copy changes level
            const n = b.lods.length
            let still = false
            for (let l = 0; l < b.levels.length; l++) if (b.levels[l].slots.length === n) {
                still = this._staysAt(b, l, zoom)
                break
            }
            for (let i = 0; i < n; i++) {
                const lod = b.lods[i]
                // levels the user shows and hides: the LOD is a plain group, its meshes are batched one by one
                if (!lod.autoUpdate || lod.levels.length !== b.levels.length) {
                    this.refresh()
                    continue
                }
                const current = b.level[i]
                const moved = current >= 0 && (all || b.dynamic[i] === 1) && this._moved(b, i)
                // a still batch: only a moved copy can change level
                if (still && !moved) continue
                const level = this._pickLevel(lod, tempVec.setFromMatrixPosition(lod.matrixWorld).distanceTo(cameraPos) / zoom, current)
                if (moved) {
                    b.boundsDirty = true
                    const lv = b.levels[level]
                    if ((b.parts[i][level] ?? []).some((o, k) => (o.matrixWorld.determinant() < 0) !== lv.mirrored[k])) {
                        this.refresh()
                        continue
                    }
                }
                if (level !== current) {
                    if (current >= 0) this._removeSlot(b, current, i)
                    this._addSlot(b, level, i)
                    // what LOD.update leaves: only the current level is visible
                    const levels = lod.levels
                    for (let j = 0; j < levels.length; j++) levels[j].object.visible = j === level
                    ;(lod as any)._currentLevel = level
                } else if (moved) this._writeSlot(b, level, b.slot[i], i)
            }
            for (const lv of b.levels) {
                if (lv.dirtyMax >= lv.dirtyMin) for (const p of lv.parts) {
                    if (this._culled.has(p)) continue // written before each render (_cull)
                    p.instanceMatrix.addUpdateRange(lv.dirtyMin * 16, (lv.dirtyMax - lv.dirtyMin + 1) * 16)
                    p.instanceMatrix.needsUpdate = true
                }
                lv.dirtyMin = Infinity
                lv.dirtyMax = -1
                const count = lv.slots.length
                for (const p of lv.parts) {
                    const c = this._culled.get(p)
                    if (c) {
                        if (c.fullCount !== count) c.dirty = true
                        c.fullCount = count
                    } else p.count = count
                    p.visible = count > 0
                }
            }
            if (b.boundsDirty) {
                b.boundsDirty = false
                this._lodBounds(b)
            }
        }
    }

    /**
     * Whether every copy of a batch, all at level l, stays at l wherever it is in the batch's bounds: the nearest and the
     * farthest point of the bounds are past the distances of the levels up to l and before the next one (with the
     * hysteresis of level l, as {@link _pickLevel})
     */
    private _staysAt(b: LodBatch, l: number, zoom: number) {
        const box = b.positions
        if (box.isEmpty()) return false
        const near = box.distanceToPoint(cameraPos) / zoom
        const dx = Math.max(Math.abs(cameraPos.x - box.min.x), Math.abs(cameraPos.x - box.max.x))
        const dy = Math.max(Math.abs(cameraPos.y - box.min.y), Math.abs(cameraPos.y - box.max.y))
        const dz = Math.max(Math.abs(cameraPos.z - box.min.z), Math.abs(cameraPos.z - box.max.z))
        const far = Math.sqrt(dx * dx + dy * dy + dz * dz) / zoom
        const at = (i: number) => b.distances[i] * (i === l ? 1 - b.hysteresis[i] : 1)
        for (let i = 1; i <= l; i++) if (near < at(i)) return false
        return l + 1 >= b.distances.length || far < at(l + 1)
    }

    /** Whether a LOD copy or its meshes at its level moved since its instances were written */
    private _moved(b: LodBatch, i: number) {
        const parts = b.parts[i][b.level[i]] ?? []
        const last = b.last
        const base = i * (b.maxParts + 1) * 16
        for (let k = -1; k < parts.length; k++) {
            const e = (k < 0 ? b.lods[i] : parts[k]).matrixWorld.elements
            const o = base + (k + 1) * 16
            for (let j = 0; j < 16; j++) if (e[j] !== last[o + j]) return true
        }
        return false
    }

    /** Writes the instances of a copy at a slot of its level */
    private _writeSlot(b: LodBatch, l: number, s: number, i: number) {
        const lv = b.levels[l]
        const parts = b.parts[i][l] ?? []
        const base = i * (b.maxParts + 1) * 16
        b.last.set(b.lods[i].matrixWorld.elements, base)
        for (let k = 0; k < parts.length; k++) {
            const world = parts[k].matrixWorld
            b.last.set(world.elements, base + (k + 1) * 16)
            tempMatrix.copy(world)
            if (lv.mirrored[k]) tempMatrix.premultiply(mirror)
            this._writeInstance(lv.parts[k], s, tempMatrix)
        }
        if (s < lv.dirtyMin) lv.dirtyMin = s
        if (s > lv.dirtyMax) lv.dirtyMax = s
    }

    private _addSlot(b: LodBatch, l: number, i: number) {
        const lv = b.levels[l]
        const s = lv.slots.length
        lv.slots.push(i)
        b.slot[i] = s
        b.level[i] = l
        this._writeSlot(b, l, s, i)
    }

    /** Takes a copy out of a level: the copy at the last slot moves to its slot */
    private _removeSlot(b: LodBatch, l: number, i: number) {
        const lv = b.levels[l]
        const s = b.slot[i]
        const end = lv.slots.length - 1
        const moved = lv.slots[end]
        lv.slots.pop()
        if (s === end) return
        lv.slots[s] = moved
        b.slot[moved] = s
        for (const p of lv.parts) {
            const a = p.instanceMatrix.array
            const c = this._culled.get(p)
            ;(c ? c.full : a).copyWithin(s * 16, end * 16, end * 16 + 16)
            if (c) c.dirty = true
        }
        if (s < lv.dirtyMin) lv.dirtyMin = s
        if (s > lv.dirtyMax) lv.dirtyMax = s
    }

    /**
     * The bounds of each mesh of each level: all the copies, at whichever level they are, so that the bounds only change
     * when a copy moves (in the space of the batch: mirrored for a mirrored mesh)
     */
    private _lodBounds(b: LodBatch) {
        b.positions.makeEmpty()
        for (const lod of b.lods) b.positions.expandByPoint(tempVec.setFromMatrixPosition(lod.matrixWorld))
        b.levels.forEach((lv, l) => lv.parts.forEach((mesh, k) => {
            const g = mesh.geometry
            if (!g.boundingSphere) g.computeBoundingSphere()
            tempBox.makeEmpty()
            for (let i = 0; i < b.lods.length; i++) {
                tempSphere.copy(g.boundingSphere!).applyMatrix4(b.parts[i][l]![k].matrixWorld)
                if (lv.mirrored[k]) tempSphere.center.x = -tempSphere.center.x
                tempBox.union(tempSphere.getBoundingBox(tempBox2))
            }
            mesh.boundingBox = (mesh.boundingBox ?? new Box3()).copy(tempBox)
            mesh.boundingSphere = tempBox.getBoundingSphere(mesh.boundingSphere ?? new Sphere())
        }))
    }

    /** The objects marked with `proxiedSubtree` */
    private _proxiedRoots: IObject3D[] = []

    /**
     * Marks the largest subtrees that the batches draw whole with `proxiedSubtree` (three-modded), so the renderer and
     * the G-buffer pass skip them instead of walking every object in them: a placed copy of a model, a group of copies.
     * Such a subtree is visible, and every object in it is a mesh drawn by a batch of this plugin, a LOD drawn by an LOD
     * batch or a plain object (no light, camera, other LOD, sprite, line or points, and nothing hidden, which could be
     * shown without an event).
     */
    protected _markSubtrees() {
        for (const o of this._proxiedRoots) o.proxiedSubtree = false
        this._proxiedRoots = []
        const viewer = this._viewer
        if (!viewer || !this._batches.length && !this._lodBatches.length) return
        const ours = new Set<Object3D>(this._batches.map(b => b.mesh))
        for (const b of this._lodBatches) for (const lv of b.levels) for (const p of lv.parts) ours.add(p)
        // a LOD with a level left to three.js is walked: the renderer updates it and draws that level's meshes
        const lods = new Set<Object3D>(this._lodBatches.filter(b => b.levels.every(l => !l.own)).flatMap(b => b.lods))
        // whether o's whole subtree is drawn by the batches; marks the children that are, when o is not
        const whole = (o: Object3D): boolean => {
            const m = o as IObject3D
            // an LOD batch draws all the levels of the LOD (the LOD shows and hides them: not walked)
            if (lods.has(o)) return o.visible
            let self: boolean
            if (!o.visible) self = false
            else if (m.isMesh) self = !!m.drawnBy && ours.has(m.drawnBy)
            else self = !(m.isLight || (o as any).isCamera || (o as any).isLOD || m.isLine || m.isPoints || (o as any).isSprite || m.isDrawProxy)
            let all = self
            const full: IObject3D[] = []
            for (const c of o.children) {
                if (whole(c)) full.push(c as IObject3D)
                else all = false
            }
            if (!all) for (const c of full) if (c.children.length) {
                c.proxiedSubtree = true
                this._proxiedRoots.push(c)
            }
            return all
        }
        const root = viewer.scene.modelRoot
        if (whole(root) && root.children.length) {
            root.proxiedSubtree = true
            this._proxiedRoots.push(root)
        }
    }

    private _removeBatch(b: Batch) {
        for (const o of b.members) if (o.drawnBy === b.mesh) o.drawnBy = null
        b.mesh.removeFromParent()
        this._culled.delete(b.mesh)
        // the geometry and the material belong to the meshes: dispose only the instance buffers
        b.mesh.dispose()
    }

    private _removeLodBatch(b: LodBatch) {
        b.levels.forEach((lv, l) => lv.parts.forEach((mesh, k) => {
            for (const parts of b.parts) {
                const o = parts[l]?.[k]
                if (o && o.drawnBy === mesh) o.drawnBy = null
            }
            mesh.removeFromParent()
            this._culled.delete(mesh)
            mesh.dispose()
        }))
    }

    private _clear() {
        for (const b of this._batches) this._removeBatch(b)
        this._batches = []
        for (const b of this._lodBatches) this._removeLodBatch(b)
        this._lodBatches = []
        for (const o of this._proxiedRoots) o.proxiedSubtree = false
        this._proxiedRoots = []
        this._needsCheck = true
    }

}
