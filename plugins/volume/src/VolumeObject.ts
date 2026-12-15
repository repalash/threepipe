import {Box3, BoxGeometry, IGeometry, IObject3D, Intersection, Material, Matrix3, Matrix4, Mesh2, Ray, Raycaster, Vector3} from 'threepipe'
import {unitInMetres, VolumeData} from './VolumeData'
import {VolumeMaterial, VolumeRenderMode} from './VolumeMaterial'

/**
 * How a volume is turned in the scene: `anatomical` stands a scan up from its patient space
 * ({@link VolumeData.direction}): the head up (+y), the face toward +z and the patient's left toward +x, as seen facing
 * the patient. `data`: the voxel axes i, j, k along the object's x, y, z. Data with no patient space (made in code) is
 * the same in both.
 */
export type VolumeOrientation = 'anatomical' | 'data'

export interface VolumeObjectOptions {
    /**
     * Default `anatomical`.
     */
    orientation?: VolumeOrientation
    /**
     * Size of one {@link VolumeData.units} in object units. Default: 0.001 for millimetres (glTF and threepipe scenes
     * are in metres), 0.01 for centimetres, 1 for metres and for anything else.
     */
    unitScale?: number
    mode?: VolumeRenderMode
    preset?: string
    material?: VolumeMaterial
}

/**
 * A volume in the scene: a box (three.js `BoxGeometry`, the pattern of the three.js volume examples) whose material
 * ray marches through its fields.
 *
 * Following the USD volume schema (`UsdVolVolume`), a volume has named fields ({@link fields}, like
 * `field:density`, `field:temperature`) and one material. The volume owns its fields; the material only says which one
 * to show ({@link VolumeMaterial.sourceField}, else {@link activeField}), so one material can be shared. The box is sized from the voxel count and spacing of the
 * field it shows, so it has its real size; the object's own position, rotation and scale stay free.
 *
 * Use it like any mesh: add it to the scene, move it, select it, dispose it.
 *
 * @category Objects
 */
export class VolumeObject extends Mesh2<IGeometry, VolumeMaterial> {
    readonly isVolumeObject = true

    /**
     * The fields of the volume by name, as the `field:<name>` relationships of a USD volume.
     */
    readonly fields: Record<string, VolumeData> = {}

    /**
     * Size of one data unit in object units, see {@link VolumeObjectOptions.unitScale}.
     */
    unitScale: number

    private _activeField = ''

    /**
     * How the volume is turned in the scene, see {@link VolumeOrientation}. Set it with {@link setOrientation} (or the
     * Orientation menu of the object's UI); assigning it only names it (as when a saved file is loaded with its own
     * rotation).
     */
    orientation: VolumeOrientation = 'anatomical'

    constructor(data?: VolumeData | VolumeData[], options: VolumeObjectOptions = {}) {
        const material = options.material ?? new VolumeMaterial({mode: options.mode, preset: options.preset})
        super(new BoxGeometry(1, 1, 1) as unknown as IGeometry, material)
        this.name = 'Volume'
        this.castShadow = false
        this.receiveShadow = false
        this.unitScale = options.unitScale ?? 0
        const list = data ? Array.isArray(data) ? data : [data] : []
        for (const d of list) this.addField(d)
        this.orientation = options.orientation ?? 'anatomical'
        if (this.shownField?.direction) this.applyOrientation(false)
        // the object's own panel (made by Mesh2): the scan's turn can be switched there
        ;(this as unknown as IObject3D).uiConfig?.children?.push({
            type: 'dropdown',
            label: 'Orientation',
            property: [this, 'orientation'],
            children: [['anatomical', 'Anatomical'], ['data', 'Voxel axes']].map(([value, label]) => ({label, value})),
            onChange: () => this.applyOrientation(),
        })
        // threepipe sets dispose() on the instance, so listen to its event instead of overriding it
        this.addEventListener('dispose', this._onDispose)
        // another material can show another field: size the box for it
        this.addEventListener('materialChanged' as any, this._materialChanged)
        // in iso mode, the surface instead of the box in depth passes like that of DepthBufferPlugin
        // (VolumeMaterial.depthMaterial); three.js declares it as a property, so it is defined here, as threepipe does
        // for fat lines
        Object.defineProperty(this, 'customDepthMaterial', {
            configurable: true,
            enumerable: true,
            get: (): Material | undefined => {
                const m = this.material
                return m?.isVolumeMaterial && m.mode === 'iso' ? m.depthMaterial : undefined
            },
            set: () => {
                // follows the mode of the material
            },
        })
    }

    /**
     * Turn the volume as {@link VolumeOrientation} says. This sets the object's rotation (and the sign of its x scale,
     * for a mirrored grid), replacing a rotation set before.
     */
    setOrientation(orientation: VolumeOrientation) {
        this.orientation = orientation
        this.applyOrientation()
    }

    /**
     * Set the rotation from {@link orientation} and the {@link VolumeData.direction} of the field the material shows
     * ({@link shownField}, the one the box is sized from).
     */
    applyOrientation(setDirty = true) {
        const d = this.shownField?.direction
        // the frame the object is turned by: the box of a field shown later is slanted in it (boxShear)
        this._frameDirection = d?.clone()
        const sx = Math.abs(this.scale.x)
        if (this.orientation !== 'anatomical' || !d) {
            this.quaternion.identity()
            this.scale.x = sx
        } else {
            const {basis, mirror} = gridFrame(rasToScene(d))
            this.quaternion.setFromRotationMatrix(new Matrix4().setFromMatrix3(basis))
            this.scale.x = mirror ? -sx : sx
        }
        this.refreshBox()
        if (setDirty) (this as unknown as IObject3D).setDirty?.({change: 'orientation'})
    }

    /**
     * Add (or replace) a field under `name`, by default its {@link VolumeData.name}. The first field becomes the
     * {@link activeField}. The name is the volume's own: a field shared with another volume (a clone, two saved nodes
     * of the same file) can have another name there, and its data is not renamed.
     * A replaced field is not disposed (it may be used elsewhere): call its `dispose()` when nothing else uses it, which
     * also frees what the materials built for it.
     */
    addField(data: VolumeData, name = data.name) {
        const old = this.fields[name]
        if (old && old !== data) old.events.removeEventListener('update', this._onFieldUpdate)
        this.fields[name] = data
        data.events.addEventListener('update', this._onFieldUpdate)
        if (!this._activeField || this._activeField === name) this.activeField = name
        else if (this.shownField === data) {
            // the field the material shows (sourceField), added after the active one: size the box for it
            this.refreshBox()
            ;(this as unknown as IObject3D).setDirty?.({change: 'field'})
        }
    }

    /**
     * In iso mode, the material that draws the surface into the G-buffer ({@link VolumeMaterial.gbufferMaterial});
     * else none (the volume is not in the G-buffer).
     */
    get customGBufferMaterial(): Material | undefined {
        const m = this.material
        return m?.isVolumeMaterial && m.mode === 'iso' ? m.gbufferMaterial : undefined
    }
    set customGBufferMaterial(_v: Material | undefined) {
        // follows the mode of the material
    }


    /**
     * Name of the field the material shows.
     */
    get activeField() {
        return this._activeField
    }
    set activeField(name: string) {
        this._activeField = name
        this.refreshBox()
        ;(this as unknown as IObject3D).setDirty?.({change: 'activeField'})
    }

    /**
     * The field the material shows.
     */
    get data(): VolumeData | undefined {
        return this.fields[this._activeField]
    }

    private _materialChanged = () => this.refreshBox()

    private _onFieldUpdate = () => {
        this.refreshBox()
        ;(this as unknown as IObject3D).setDirty?.({change: 'volumeData'})
    }

    /**
     * The field the material shows on this volume ({@link VolumeMaterial.sourceField}, else the active field): the box
     * is sized from it.
     */
    get shownField(): VolumeData | undefined {
        const m = this.material as unknown as VolumeMaterial
        return m?.isVolumeMaterial ? m.resolveField(this) : this.data
    }

    /**
     * The shape of the box, beyond its size: object position = `boxShear * ((uvw - 0.5) * size)` for a texture
     * coordinate `uvw`. The identity for a square grid. A grid whose slices are not square to its rows and columns (a CT
     * scan with a tilted gantry, a NIfTI or NRRD with a sheared affine) is a slanted box: its columns are the grid axes
     * of the field shown ({@link shownField}) in the frame {@link applyOrientation} turned the object by (the field
     * shown then; another field shown later is drawn in that frame), so every voxel is where its file says. Set by
     * {@link refreshBox}; read by the material.
     */
    readonly boxShear = new Matrix3()
    // the direction of the field applyOrientation turned the object by
    private _frameDirection?: Matrix3

    /**
     * The direction ({@link VolumeData.direction}) of the field {@link applyOrientation} turned the object by: the
     * frame a field shown later is slanted in ({@link boxShear}). Saved with the volume, with its rotation.
     */
    get frameDirection(): Matrix3 | undefined {
        return this._frameDirection
    }

    /**
     * Resize the box to the physical size of the field the material shows ({@link shownField}), slanted by
     * {@link boxShear}.
     */
    refreshBox() {
        const d = this.shownField
        if (!d) return
        const scale = this.unitScale || defaultUnitScale(d.units)
        const [sx, sy, sz] = d.physicalSize.map(s => s * scale)
        const shear = gridShear(this._frameDirection ?? d.direction, d.direction, _shear)
        const p = (this.geometry as unknown as BoxGeometry).parameters
        if (p && p.width === sx && p.height === sy && p.depth === sz && shear.equals(this.boxShear)) return
        this.boxShear.copy(shear)
        const geom = new BoxGeometry(sx, sy, sz) as unknown as IGeometry
        if (!isIdentity(shear)) {
            geom.applyMatrix4(new Matrix4().setFromMatrix3(shear))
            // a mirrored shown grid (the other handedness than the active one): the reflection turns the triangles
            // inside out, so their order is reversed to keep the faces outward (the material draws the back faces)
            if (shear.determinant() < 0) {
                const index = geom.index!
                for (let i = 0; i < index.count; i += 3) {
                    const b = index.getX(i + 1)
                    index.setX(i + 1, index.getX(i + 2))
                    index.setX(i + 2, b)
                }
                index.needsUpdate = true
            }
        }
        const old = this.geometry
        this.geometry = geom
        old.dispose()
        this.geometry.computeBoundingBox()
        this.geometry.computeBoundingSphere()
    }

    /**
     * Ray test against the box, so picking selects the volume. Phase 1 picks the box, not the first visible sample.
     */
    raycast(raycaster: Raycaster, intersects: Intersection[]) {
        if (!this.visible) return
        const p = (this.geometry as unknown as BoxGeometry).parameters
        if (!p || p.width === undefined) return
        // in the box before its shear: an axis aligned box
        _box.min.set(-p.width / 2, -p.height / 2, -p.depth / 2)
        _box.max.set(p.width / 2, p.height / 2, p.depth / 2)
        _toBox.setFromMatrix3(this.boxShear)
        _inv.copy(this.matrixWorld).multiply(_toBox).invert()
        _ray.copy(raycaster.ray).applyMatrix4(_inv)
        const local = _ray.intersectBox(_box, _point)
        if (!local) return
        const world = local.clone().applyMatrix4(this.matrixWorld.clone().multiply(_toBox))
        const distance = raycaster.ray.origin.distanceTo(world)
        if (distance < raycaster.near || distance > raycaster.far) return
        intersects.push({distance, point: world, object: this} as Intersection)
    }

    /**
     * Copies the fields (shared, not duplicated: the data stays in memory once), the active field and the unit scale
     * of another volume, with the mesh properties.
     */
    copy(source: this, recursive?: boolean): this {
        super.copy(source, recursive)
        if ((source as any)?.isVolumeObject && source !== this) {
            for (const d of Object.values(this.fields)) d.events.removeEventListener('update', this._onFieldUpdate)
            for (const k of Object.keys(this.fields)) delete this.fields[k]
            this._activeField = ''
            this.unitScale = source.unitScale
            this.orientation = source.orientation
            // the frame the source was turned by (its rotation is copied above), and the slant of the geometry it
            // shares, so the fields added below keep the box of the source
            this._frameDirection = source._frameDirection?.clone()
            this.boxShear.copy(source.boxShear)
            for (const [name, d] of Object.entries(source.fields)) this.addField(d, name)
            if (source.activeField) this.activeField = source.activeField
            this.pendingFieldLinks = source.pendingFieldLinks.map(l => ({...l}))
        }
        return this
    }

    /**
     * A copy with the same fields, active field and unit scale, and the same material (as three.js `Mesh.clone`).
     */
    clone(recursive?: boolean): this {
        return new (this.constructor as typeof VolumeObject)(undefined, {material: this.material, unitScale: this.unitScale}).copy(this, recursive) as this
    }

    /**
     * Fields of a saved volume that are still to be loaded from their files (all but the active one, which the asset
     * manager loads). {@link VolumePlugin} loads them and adds them with their saved names.
     */
    pendingFieldLinks: VolumeFieldLink[] = []

    /**
     * Copies settings from an object that was saved as a link to this volume's file. Called by the asset manager
     * when a saved scene loads the volume again from its `rootPath`.
     * @internal
     */
    _copyFromEmbedded(obj: IObject3D) {
        obj.matrix.decompose(this.position, this.quaternion, this.scale)
        this.name = obj.name
        this.visible = obj.visible
        this.userData = {...obj.userData, ...this.userData}
        const saved = obj.userData.__volumeSettings
        if (saved) {
            // the automatic scale when the node saved none (a clone of a volume loaded before keeps that one's)
            this.unitScale = saved.unitScale || 0
            // the saved rotation is restored above; only name the orientation (the default when none was saved)
            this.orientation = saved.orientation || 'anatomical'
            // the frame the saved rotation turned it by: the box of a field other than that one is slanted in it (an
            // old save has none: the loaded field's)
            const frame = saved.frameDirection
            if (Array.isArray(frame) && frame.length === 9) this._frameDirection = new Matrix3().fromArray(frame)
            const links = (saved.fields ?? {}) as Record<string, any>
            const link = links[saved.activeField]
            const sameLink = (d: VolumeData, l: any) => d.filePath === l.filePath &&
                (d.fieldName || '') === (l.fieldName || '') && (d.fieldIndex || 0) === (l.fieldIndex || 0)
            const before = new Set(Object.values(this.fields))
            // the file loaded again is the saved active field. A clone of a volume loaded before (the asset manager
            // caches the file) has that volume's fields and can show another one: the field of the saved link is taken
            // wherever it is, else it is loaded with the other fields. A field with no file (an old save) or the only
            // field of a fresh load is the one loaded
            let loaded = this.data
            if (link?.filePath) {
                const fromLink = Object.values(this.fields).find(d => sameLink(d, link))
                loaded = fromLink ?? (loaded && (!loaded.filePath || loaded.filePath === link.filePath && before.size === 1) ? loaded : undefined)
            }
            if (saved.activeField) {
                // under the saved name in this volume (the data can be shared with another node of the same file)
                for (const [name, d] of Object.entries(this.fields)) if (d === loaded || name === saved.activeField) delete this.fields[name]
                if (loaded) this.fields[saved.activeField] = loaded
                this._activeField = saved.activeField
            }
            if (loaded && link) {
                loaded.fieldName = link.fieldName ?? ''
                loaded.fieldIndex = link.fieldIndex ?? 0
            }
            // the other fields are loaded by VolumePlugin. One of the clone that this node did not save, or saved from
            // another file, is dropped
            for (const [name, d] of Object.entries(this.fields)) {
                if (d === loaded) continue
                const l = links[name]
                if (l?.filePath && sameLink(d, l)) continue
                delete this.fields[name]
            }
            const kept = new Set(Object.values(this.fields))
            for (const d of before) if (!kept.has(d)) d.events.removeEventListener('update', this._onFieldUpdate)
            this.pendingFieldLinks = Object.entries(links)
                .filter(([name, l]) => !this.fields[name] && l?.filePath)
                .map(([name, l]) => ({name, filePath: l.filePath, fieldName: l.fieldName, fieldIndex: l.fieldIndex}))
            if (saved.activeField && this.fields[saved.activeField]) this.activeField = saved.activeField
            if (saved.material) {
                // a clone restored for another node of the same file shares the first one's material: its own settings
                // need its own material
                const others = [...(this.material.appliedMeshes ?? [])].some(o => o !== (this as unknown as IObject3D))
                if (others) this.material = this.material.clone()
                this.material.fromJSON(saved.material, undefined, true)
            }
            this.refreshBox()
        }
        delete this.userData.__volumeSettings
        this._rootPathRefreshed = true
        // @ts-expect-error keep the saved uuid
        this.uuid = obj.uuid
    }

    private _onDispose = () => {
        // what the material built for this volume (its light and occlusion volumes)
        ;(this.material as VolumeMaterial | undefined)?._derived?.release(this as unknown as IObject3D)
        for (const d of Object.values(this.fields)) {
            d.events.removeEventListener('update', this._onFieldUpdate)
            // free the GPU memory; a field still used elsewhere builds its texture and derived maps again when drawn
            d.disposeTexture()
            d.releaseDerivedGpu()
        }
    }

    /** @internal */
    declare _rootPathRefreshed?: boolean
}

/**
 * A field of a volume saved as a link to its file (USD `VolumeFieldAsset`).
 */
export interface VolumeFieldLink {
    name: string
    filePath: string
    fieldName?: string
    fieldIndex?: number
}

/**
 * Object units per data unit: lengths ({@link unitInMetres}: mm, cm, µm, nm, in, ...) to metres, anything else (voxels,
 * `px`) as it is.
 */
export function defaultUnitScale(units: string) {
    return unitInMetres(units) ?? 1
}

const _inv = new Matrix4()
const _ray = new Ray()
const _point = new Vector3()
const _box = new Box3()
const _toBox = new Matrix4()
const _shear = new Matrix3()

// RAS (patient space) to the scene: x to the patient's left (-R), y up (S), z to the front (A)
const _rasToScene = new Matrix3().set(-1, 0, 0, 0, 0, 1, 0, 1, 0)
function rasToScene(direction: Matrix3) {
    return _rasToScene.clone().multiply(direction)
}

/**
 * The orthonormal frame a grid (its axes as the columns of `axes`) is turned by: its first axis, the second made square
 * to it (an oblique scan can be slightly off square: Gram-Schmidt), and their cross product. A left-handed grid (common
 * in NIfTI) is a mirror: the first axis is flipped, and the object gets a negative x scale.
 */
function gridFrame(axes: Matrix3) {
    const e = axes.elements
    const c0 = new Vector3(e[0], e[1], e[2]), c1 = new Vector3(e[3], e[4], e[5])
    const mirror = axes.determinant() < 0
    if (mirror) c0.negate()
    c0.normalize()
    c1.addScaledVector(c0, -c1.dot(c0)).normalize()
    const c2 = new Vector3().crossVectors(c0, c1)
    return {basis: new Matrix3().set(c0.x, c1.x, c2.x, c0.y, c1.y, c2.y, c0.z, c1.z, c2.z), mirror}
}

/**
 * {@link VolumeObject.boxShear}: the axes of the shown grid in the object frame of a grid (the one the object was turned
 * by), `diag(m, 1, 1) * frameᵀ * shown` (m = -1 for a mirrored frame). It does not depend on the orientation
 * (`anatomical` turns both grids by the same RAS to scene matrix), and it is the identity when the shown grid is that
 * one and square. Without a direction on either: the identity.
 */
export function gridShear(active: Matrix3 | undefined, shown: Matrix3 | undefined, out = new Matrix3()) {
    out.identity()
    if (!active || !shown) return out
    const {basis, mirror} = gridFrame(active)
    out.copy(basis).transpose().multiply(shown)
    if (mirror) {
        const e = out.elements // column major: the first row is elements 0, 3, 6
        e[0] = -e[0]; e[3] = -e[3]; e[6] = -e[6]
    }
    // clean round off of a square grid, so its box is an exact box
    for (let i = 0; i < 9; i++) if (Math.abs(out.elements[i] - _identity[i]) < 1e-6) out.elements[i] = _identity[i]
    return out
}
const _identity = new Matrix3().elements.slice()

function isIdentity(m: Matrix3) {
    return m.elements.every((v, i) => v === _identity[i])
}
