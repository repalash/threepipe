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
    iObjectCommons.upgradeObject3D.call(obj)
    obj.isGaussianSplatObject = true
    obj.userData.userSelectable = true

    let boxKey: [unknown, number] | undefined
    obj.boundingBox = null
    obj.boundingSphere = null
    obj.computeBoundingBox = () => {
        const splats = obj.splats ?? obj.packedSplats ?? obj.extSplats
        const paged = obj.paged
        // the count of the splat source: `numSplats` of the SplatMesh is set by Spark only when it renders (a SplatMesh
        // made in code, like textSplats, has 0 until then). Paged splats (a .rad file): the splats drawn change with the
        // view, a box of the first ones drawn is kept
        const count = paged ? -1 : splats ? splats.getNumSplats() : obj.numSplats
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
            if (obj.splats) box.copy(obj.getBoundingBox(true))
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
