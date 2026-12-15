import {Box3, BufferGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, Object3D, Sphere, Vector3} from 'three'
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
    rebuild: {batches: number, objects: number}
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
}

const mirror = new Matrix4().makeScale(-1, 1, 1)
const tempMatrix = new Matrix4()
const tempSphere = new Sphere()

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

    /** The number of batches */
    @uiNumber('Batches', {readOnly: true, stepSize: 1})
    get batchCount() {
        return this._batches.length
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
    /** A change was seen: compare the groups with the batches before the next render */
    private _needsCheck = true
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
        this._viewer?.setDirty()
    }

    /** The batch that draws an object, if any */
    getBatch(object: IObject3D): InstancedMesh | undefined {
        const b = object.drawnBy as InstancedMesh | null | undefined
        return b && this._batches.some(x => x.mesh === b) ? b : undefined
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
            if (this._batches.length) this._clear()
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

    /** The meshes to batch, by key, in scene order. A key with too few meshes is left out. */
    protected _groups(): Map<string, IObject3D[]> {
        const viewer = this._viewer!
        const excluded = new Set<Object3D>()
        const picking = viewer.getPlugin<AViewerPluginSync & {getSelectedObjects?: () => any[]}>('Picking')
        for (const s of picking?.getSelectedObjects?.() ?? []) if (s?.isObject3D) (s as Object3D).traverse(o => excluded.add(o))
        const grid = this._grid()
        const groups = new Map<string, IObject3D[]>()
        const visit = (o: IObject3D) => {
            if (!o.visible) return
            if (!excluded.has(o) && this._isBatchable(o)) {
                const key = this._key(o, grid)
                let g = groups.get(key)
                if (!g) groups.set(key, g = [])
                g.push(o)
            }
            for (const c of o.children) visit(c as IObject3D)
        }
        visit(viewer.scene.modelRoot)
        for (const [key, g] of groups) if (g.length < Math.max(2, this.minInstances)) groups.delete(key)
        return groups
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
        if (o.customDepthMaterial || o.customDistanceMaterial || o.customGBufferMaterial || o.forcedOverrideMaterial) return false
        const triangles = (g.index ? g.index.count : g.attributes.position.count) / 3
        return triangles <= this.maxTriangles
    }

    protected _key(o: IObject3D, grid?: ChunkGrid): string {
        let chunk = ''
        if (grid) {
            const g = o.geometry as BufferGeometry
            if (!g.boundingSphere) g.computeBoundingSphere()
            const c = tempSphere.copy(g.boundingSphere!).applyMatrix4(o.matrixWorld).center
            const cell = (v: number, min: number) => {
                const i = Math.floor((v - min) / grid.size)
                return grid.cells > 0 ? Math.min(Math.max(i, 0), grid.cells - 1) : i
            }
            chunk = cell(c.x, grid.origin.x) + ',' + cell(c.y, grid.origin.y) + ',' + cell(c.z, grid.origin.z)
        }
        const m = o.material as IMaterial
        return [m.uuid, o.geometry!.uuid, o.matrixWorld.determinant() < 0 ? 'm' : '', o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0,
            o.renderOrder, o.layers.mask, o.frustumCulled ? 1 : 0, chunk].join('|')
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
    protected _build(groups: Map<string, IObject3D[]>) {
        const keep: Batch[] = []
        for (const b of this._batches) {
            const g = groups.get(b.key)
            if (g && g.length === b.members.length && g.every((o, i) => o === b.members[i]) && g.every(o => o.drawnBy === b.mesh)) {
                keep.push(b)
                groups.delete(b.key)
            } else this._removeBatch(b)
        }
        this._batches = keep
        for (const [key, members] of groups) this._batches.push(this._makeBatch(key, members))
        this._markSubtrees()
        this.dispatchEvent({type: 'rebuild', batches: this._batches.length, objects: this.batchedCount})
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
    }

    protected _makeBatch(key: string, members: IObject3D[]): Batch {
        const first = members[0]
        const mesh = new InstancedMesh(first.geometry as BufferGeometry, first.material as IMaterial, members.length)
        mesh.name = `${first.name || 'Mesh'} ×${members.length}`
        ;(mesh as InstancedMesh & Pick<IObject3D, 'isDrawProxy'>).isDrawProxy = true
        mesh.castShadow = first.castShadow
        mesh.receiveShadow = first.receiveShadow
        mesh.renderOrder = first.renderOrder
        mesh.layers.mask = first.layers.mask
        mesh.frustumCulled = first.frustumCulled
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        // a mirrored group: the batch carries the mirror, so three.js flips the winding for it (from its matrixWorld),
        // and each instance is the mirror (its own inverse) times the mesh's world matrix
        const mirrored = first.matrixWorld.determinant() < 0
        mesh.matrixAutoUpdate = false
        if (mirrored) mesh.matrix.copy(mirror)
        const batch: Batch = {key, mesh, members, mirrored, last: new Float64Array(members.length * 16)}
        for (let i = 0; i < members.length; i++) {
            this._setInstance(batch, i)
            members[i].drawnBy = mesh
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
        batch.mesh.setMatrixAt(i, tempMatrix)
    }

    /** The instances follow their meshes; a mesh that is mirrored now, or no longer, makes its group change */
    protected _sync() {
        for (const b of this._batches) {
            let moved = false
            for (let i = 0; i < b.members.length; i++) {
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
                b.mesh.instanceMatrix.needsUpdate = true
                b.mesh.boundingSphere = null
                b.mesh.boundingBox = null
            }
        }
    }

    /** The objects marked with `proxiedSubtree` */
    private _proxiedRoots: IObject3D[] = []

    /**
     * Marks the largest subtrees that the batches draw whole with `proxiedSubtree` (three-modded), so the renderer and
     * the G-buffer pass skip them instead of walking every object in them: a placed copy of a model, a group of copies.
     * Such a subtree is visible, and every object in it is a mesh drawn by a batch of this plugin or a plain object
     * (no light, camera, LOD, sprite, line or points, and nothing hidden, which could be shown without an event).
     */
    protected _markSubtrees() {
        for (const o of this._proxiedRoots) o.proxiedSubtree = false
        this._proxiedRoots = []
        const viewer = this._viewer
        if (!viewer || !this._batches.length) return
        const ours = new Set<Object3D>(this._batches.map(b => b.mesh))
        // whether o's whole subtree is drawn by the batches; marks the children that are, when o is not
        const whole = (o: Object3D): boolean => {
            const m = o as IObject3D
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
        // the geometry and the material belong to the meshes: dispose only the instance buffers
        b.mesh.dispose()
    }

    private _clear() {
        for (const b of this._batches) this._removeBatch(b)
        this._batches = []
        for (const o of this._proxiedRoots) o.proxiedSubtree = false
        this._proxiedRoots = []
        this._needsCheck = true
    }

}
