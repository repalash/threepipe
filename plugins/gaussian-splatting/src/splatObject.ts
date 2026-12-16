import {Box3B, IObject3D, iObjectCommons, Sphere, Vector3} from 'threepipe'
import {SplatMesh} from '@sparkjsdev/spark'

/**
 * A Spark {@link SplatMesh} upgraded to a threepipe object ({@link setupSplatObject}).
 */
export type ISplatObject = SplatMesh & IObject3D & {
    /**
     * Set by {@link setupSplatObject}.
     */
    isGaussianSplatObject: true
}

/**
 * Whether the object is a Spark {@link SplatMesh} (loaded by the plugin, or made in code with the `spark` export).
 */
export function isSplatMesh(object: any): object is SplatMesh {
    return object instanceof SplatMesh
}

/**
 * Upgrade a Spark {@link SplatMesh} to a threepipe object (an {@link IObject3D}), so that picking, bounds, auto center,
 * auto scale, fit to view and saving work with it. The loader of {@link GaussianSplattingPlugin} calls it; call it for a
 * `SplatMesh` made in code before it is added to the scene (adding it upgrades it too, but without the rest of this).
 *
 * - `userData.userSelectable = true`: a `SplatMesh` has no material, which `PickingPlugin` needs otherwise. Spark's
 *   `raycast` hits splats with an opacity of at least `minRaycastOpacity` (0.2).
 * - `boundingBox` and `computeBoundingBox()`: the box of the splat centers from `SplatMesh.getBoundingBox()`, used by
 *   `Box3B` for objects without a geometry. It is cached and computed again only when the splats change (a different
 *   splats object or count), since `Box3B` calls it on every precise bounds query.
 *   Paged splats (a `.rad` file, `SplatMesh.paged`): the drawn splats change with the view and the level of detail,
 *   so the box of the first splats drawn is kept (the top levels of Spark's level of detail tree: the whole scene).
 *   Splats loaded with level of detail (the `lod` import option): Spark keeps only the level of detail tree
 *   (`lodSplats` of the `PackedSplats` or `ExtSplats`), the box is that of the tree.
 * - `clone()` (duplicate, copy and paste in the editor): the clone is a `SplatMesh` with the same splats, shared, not
 *   copied (the splat stores are disposed when the last `SplatMesh` that uses them is), set up the same way, with the
 *   colour, opacity, modifiers and level of detail settings of the source.
 * - `_loadingPromise` = `splat.initialized`, so that `autoCenter` and `autoScale` wait for the splats (the loader of
 *   a `.rad` file sets it to wait for the first splats drawn).
 * - Saving: in a glTF file, an object with `userData.rootPath` (the URL it was loaded from) is saved by default as a
 *   node with that URL and `rootPathRefresh`, and loading the file loads the URL again (like the 3D tiles). The other
 *   objects are saved with their splats, as a `KHR_gaussian_splatting` primitive. See
 *   `GaussianSplattingPlugin.gltfExport`.
 */
export function setupSplatObject(splat: SplatMesh): ISplatObject {
    const obj = splat as ISplatObject
    if (obj.isGaussianSplatObject) return obj
    // before upgradeObject3D, which wraps the object's clone (for its userData)
    obj.clone = cloneSplatMesh as ISplatObject['clone']
    iObjectCommons.upgradeObject3D.call(obj)
    obj.isGaussianSplatObject = true
    obj.userData.userSelectable = true

    let boxKey: [unknown, number] | undefined
    obj.boundingBox = null
    obj.boundingSphere = null
    obj.computeBoundingBox = () => {
        let splats = obj.splats ?? obj.packedSplats ?? obj.extSplats
        const paged = obj.paged
        // the count of the splat source: `numSplats` of the SplatMesh is set by Spark only when it renders (a SplatMesh
        // made in code, like textSplats, has 0 until then). Paged splats (a .rad file): the splats drawn change with the
        // view, a box of the first ones drawn is kept
        let count = paged ? -1 : splats ? splats.getNumSplats() : obj.numSplats
        // loaded with level of detail: only the tree is kept, the base splats are empty
        const lodSplats = obj.packedSplats?.lodSplats ?? obj.extSplats?.lodSplats
        const fromLod = !paged && !count && !!lodSplats && lodSplats.getNumSplats() > 0
        if (fromLod) {
            splats = lodSplats
            count = lodSplats!.getNumSplats()
        }
        const key: [unknown, number] = [splats, count]
        if (obj.boundingBox && boxKey && boxKey[0] === key[0] && boxKey[1] === key[1]) return
        const box = obj.boundingBox ?? new Box3B()
        if (paged) {
            box.makeEmpty()
            boxKey = undefined
            if (paged.numSplats > 0) {
                paged.forEachSplat((_i: number, center: Vector3) => box.expandByPoint(center))
                boxKey = key
            }
        } else if (!obj.isInitialized || !count) {
            // before the splats are loaded: an empty box, not cached
            box.makeEmpty()
            boxKey = undefined
        } else {
            if (obj.splats && !fromLod) box.copy(obj.getBoundingBox(true))
            else {
                // SplatMesh.getBoundingBox reads `splats`, which Spark sets only after loading a file: a SplatMesh
                // made in code (pushSplat) has only `packedSplats` or `extSplats`. Same box, of the splat centers.
                box.makeEmpty()
                splats?.forEachSplat((_i: number, center: Vector3) => box.expandByPoint(center))
            }
            boxKey = key
        }
        obj.boundingBox = box
    }
    obj.computeBoundingSphere = () => {
        obj.computeBoundingBox!()
        if (!obj.boundingSphere) obj.boundingSphere = new Sphere()
        obj.boundingBox!.getBoundingSphere(obj.boundingSphere)
    }

    // never rejects: a load error is reported by the loader (or by whoever awaits `initialized`)
    obj._loadingPromise = obj.initialized.then(() => {
        obj.computeBoundingBox!()
        obj.setDirty?.({change: 'splatsLoaded', frameFade: false})
    }, () => undefined)

    obj.userData.rootPathRefresh = true // loaded again from userData.rootPath when the saved file is loaded
    obj._rootPathRefreshed = true // not this time
    obj._sChildren = [] // the glTF exporter writes no children (Spark's own objects, like SplatEdit, are not saved)
    return obj
}

/** How many `SplatMesh`es use a splat store that clones share, for the stores shared by {@link cloneSplatMesh} */
const storeUsers = new WeakMap<object, number>()

/**
 * Share a splat store with one more `SplatMesh`: its `dispose` (which `SplatMesh.dispose` calls) frees it only when the
 * last `SplatMesh` that uses it is disposed.
 */
function shareStore(store?: {dispose(): void}) {
    if (!store) return
    const users = storeUsers.get(store)
    if (users !== undefined) {
        storeUsers.set(store, users + 1)
        return
    }
    const dispose = store.dispose.bind(store)
    store.dispose = () => {
        const n = (storeUsers.get(store) ?? 1) - 1
        storeUsers.set(store, n)
        if (n <= 0) dispose()
    }
    storeUsers.set(store, 2)
}

/**
 * The `clone` of a splat object ({@link setupSplatObject}): `Object3D.clone` makes an empty `SplatMesh` (`new
 * this.constructor()`), so a duplicated splat drew nothing. The clone shares the splats of the source (its
 * `PackedSplats`, `ExtSplats`, `PagedSplats` or other source), with a count of users, and gets its settings; threepipe's
 * clone wrapper (`upgradeObject3D`) then copies the userData.
 */
function cloneSplatMesh(this: SplatMesh, recursive?: boolean): SplatMesh {
    const source = this.paged ? {paged: this.paged} :
        this.extSplats ? {extSplats: this.extSplats, covSplats: this.covSplats} :
            // with its encoding: Spark's constructor sets the store's splatEncoding from the options (defaults otherwise),
            // which would change how the source decodes its splats too
            this.packedSplats ? {packedSplats: this.packedSplats, splatEncoding: {...this.packedSplats.splatEncoding}} :
                this.splats ? {splats: this.splats} : {}
    shareStore(this.packedSplats)
    shareStore(this.extSplats)
    if (this.splats && this.splats !== this.packedSplats && this.splats !== this.extSplats) shareStore(this.splats as {dispose(): void})
    const clone = new SplatMesh({
        ...source,
        editable: this.editable,
        raycastable: this.raycastable,
        minRaycastOpacity: this.minRaycastOpacity,
        enableLod: this.enableLod,
        lodScale: this.lodScale,
        objectModifiers: this.objectModifiers,
        worldModifiers: this.worldModifiers,
        covObjectModifiers: this.covObjectModifiers,
        covWorldModifiers: this.covWorldModifiers,
    } as ConstructorParameters<typeof SplatMesh>[0])
    clone.recolor.copy(this.recolor)
    clone.opacity = this.opacity
    clone.maxSh = this.maxSh
    setupSplatObject(clone)
    clone.copy(this, recursive)
    return clone
}
