import {uiButton, uiDropdown, uiFolderContainer, uiNumber, uiSlider, uiToggle} from 'uiconfig.js'
import {BufferGeometry, Matrix3, Matrix4, Mesh, Raycaster, Texture, Vector2, Vector3} from 'three'
import {JSUndoManager} from 'ts-browser-helpers'
import {AViewerPluginSync, ThreeViewer} from '../../viewer'
import {IGeometry, IMaterial, IObject3D, Mesh2, PhysicalMaterial} from '../../core'
import {PickingPlugin, PickingPluginEventMap} from '../interaction/PickingPlugin'
import type {UndoManagerPlugin} from '../interaction/UndoManagerPlugin'
import {HotspotLayout, HotspotRect, hotspotUV, isTilingRow} from './helpers/HotspotUV'
import {edgeBandGeometry, frontSurfaceHit, projectDecalGeometry, surfaceMatrix} from './helpers/Decals'
import {HotspotUVPlugin} from './HotspotUVPlugin'

export interface EdgeDecalOptions {
    /** Under the top edge of the walls, or above their bottom edge. Default the plugin's `edge`. */
    edge?: 'top' | 'bottom'
    /** Height of the band, world units. Default the plugin's `bandHeight`. */
    height?: number
    /** Index in the layout of the row to use (a row as wide as the texture). Default: the row closest to the band's height. */
    row?: number
    /** The decal material. Default the plugin's `material`. */
    material?: IMaterial
    /** Seed of the random start along the row. Default 1. */
    seed?: number
    /** Record the change in the undo history. Default true. */
    trackUndo?: boolean
}

export interface PlaceDecalOptions {
    /** Width of the decal, world units (its height follows the rectangle's aspect). Default the plugin's `decalSize`. */
    size?: number
    /** Turn around the surface normal, radians. Default the plugin's `decalRotation` (degrees there). */
    rotation?: number
    /** Index in the layout of the rectangle to use. Default the plugin's `decalRect`. */
    rect?: number
    /** The instance of an InstancedMesh the decal is on (the decal is a child of the InstancedMesh, in its space). */
    instanceId?: number
    /** The decal material. Default the plugin's `material`. */
    material?: IMaterial
    /** Record the change in the undo history. Default true. */
    trackUndo?: boolean
}

/**
 * Decals Plugin
 *
 * Mesh decals: extra geometry over a surface with a transparent decal material, saved with the scene like any mesh.
 * - **Edge decals** ({@link addEdgeDecals}): the band of the walls under their top edge (leaks, drips) or above their
 *   bottom edge (dirt), laid along a tiling row of the decal atlas without a break around the object (with
 *   {@link hotspotUV}'s trims and chains).
 * - **Placed decals** ({@link placeDecal}, or Place decals and a click on a surface): a rectangle of the decal atlas
 *   projected on the faces under it (a port of three.js' DecalGeometry that leaves out the faces turned away).
 *
 * The decal material has the atlas as its `map` (with alpha) and the layout of the atlas in
 * `material.userData.hotspotLayout` (as {@link HotspotUVPlugin}): rows as wide as the texture are for edge decals, the
 * other rectangles for placed decals. {@link createMaterial} makes one. Decals are children of the mesh they are on,
 * so they move with it, marked with `userData.decal`.
 *
 * @category Plugins
 */
@uiFolderContainer('Decals')
export class DecalsPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'DecalsPlugin'

    enabled = true
    toJSON: any = undefined

    /** The decal material: an atlas in its `map`, the layout in `userData.hotspotLayout`. See {@link createMaterial}. */
    material?: IMaterial

    /** Edge decals: under the top edge of the walls (leaks) or above their bottom edge (dirt) */
    @uiDropdown('Edge', [{label: 'top'}, {label: 'bottom'}])
        edge: 'top' | 'bottom' = 'top'

    /** Edge decals: height of the band, world units */
    @uiSlider('Band height', [0.05, 3], 0.05)
        bandHeight = 0.6

    /** Distance a decal is moved out from the surface, world units (with the material's polygon offset against flicker) */
    @uiNumber('Offset')
        offset = 0.002

    /** Placed decals: width in world units */
    @uiSlider('Decal size', [0.05, 5], 0.05)
        decalSize = 0.6

    /** Placed decals: turn around the surface normal, degrees */
    @uiSlider('Decal rotation', [-180, 180], 1)
        decalRotation = 0

    /** Placed decals: the rectangle of the atlas (its index in the layout) */
    @uiDropdown('Decal', undefined, (that: DecalsPlugin) => ({
        children: [() => (that.getLayout()?.rects ?? []).map((r, i) => ({label: r.name ?? String(i), value: i})).filter(o => !isTilingRow(that.getLayout()!.rects[o.value]))],
    }))
        decalRect = 0

    /** Placed decals: faces turned more than this from the decal's direction are left out, degrees */
    @uiSlider('Max angle', [10, 90], 1)
        maxAngle = 80

    /** While on, a click on a surface places a decal there (with {@link PickingPlugin}) instead of selecting */
    @uiToggle('Place decals')
        placing = false

    undoManager?: JSUndoManager

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.forPlugin<UndoManagerPlugin>('UndoManagerPlugin', (um) => {
            this.undoManager = um.undoManager
        }, () => this.undoManager = undefined, this)
        viewer.forPlugin(PickingPlugin, (picking) => {
            picking.addEventListener('hitObject', this._onHit)
        }, (picking) => {
            picking.removeEventListener('hitObject', this._onHit)
        }, this)
    }

    /**
     * A material for decals: transparent and drawn over the surface it is on (no depth write, a polygon offset against
     * flicker). `map` is the atlas (with alpha), `layout` its rectangles.
     */
    createMaterial(map?: Texture | null, layout?: HotspotLayout): PhysicalMaterial {
        const material = new PhysicalMaterial({
            name: 'Decals',
            map: map ?? null,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
            roughness: 0.9,
            metalness: 0,
        })
        if (layout) material.userData[HotspotUVPlugin.LAYOUT_KEY] = JSON.parse(JSON.stringify(layout))
        return material
    }

    /** The layout of the decal atlas (of the given material, or the plugin's) */
    getLayout(material: IMaterial | undefined = this.material): HotspotLayout | undefined {
        return material?.userData?.[HotspotUVPlugin.LAYOUT_KEY]
    }

    /**
     * Adds edge decals to the meshes of an object (and of its children): the band of their walls under the top edge
     * (or above the bottom edge), laid along a row of the decal atlas. A mesh with no walls gets none.
     * @returns the decal meshes added
     */
    addEdgeDecals(object: IObject3D, options: EdgeDecalOptions = {}): Mesh2[] {
        const material = options.material ?? this.material
        const layout = this.getLayout(material)
        if (!material || !layout) throw new Error('DecalsPlugin: no decal material with a layout (userData.hotspotLayout)')
        const rows = layout.rects.map((r, i) => ({r, i})).filter(({r, i}) => isTilingRow(r) && (options.row === undefined || options.row === i))
        if (!rows.length) throw new Error('DecalsPlugin: the decal layout has no row as wide as the texture for edge decals')
        // edge decals have an up direction (leaks hang down), their rows are never turned
        const rowLayout: HotspotLayout = {...layout, rotate: false, rects: rows.map(({r}) => ({...r, rotate: false}))}
        const edge = options.edge ?? this.edge
        const flipY = (material as PhysicalMaterial).map?.flipY ?? true

        const added: Mesh2[] = []
        object.updateWorldMatrix(true, true)
        const targets: Mesh[] = []
        object.traverse((o: IObject3D) => {
            // not an InstancedMesh: its instances can be turned differently, so one band does not fit them all
            if ((o as any).isMesh && !(o as any).isInstancedMesh && !o.userData.decal && o.geometry?.getAttribute('position') && !(o.geometry as any).isInstancedBufferGeometry) targets.push(o as any)
        })
        for (const mesh of targets) {
            const band = edgeBandGeometry(mesh.geometry as BufferGeometry, {edge, height: options.height ?? this.bandHeight, offset: this.offset, matrix: mesh.matrixWorld, material: mesh.material})
            if (!band.getAttribute('position').count) continue
            const {geometry} = hotspotUV(band, rowLayout, {matrix: mesh.matrixWorld, flipY, seed: options.seed, angle: 10})
            band.dispose()
            const decal = new Mesh2(geometry as IGeometry, material) // Mesh2 upgrades a three.js geometry to an IGeometry
            decal.name = (mesh.name || 'mesh') + ' edge decals (' + edge + ')'
            this._markDecal(decal, 'edge')
            added.push(decal)
            this._attach(decal, mesh as any)
        }
        if (added.length) this._record(added, options.trackUndo)
        return added
    }

    /**
     * Places a decal on a mesh: a rectangle of the decal atlas projected along `normal` at `point` (both in world space)
     * on the faces of `target` under it.
     * @returns the decal mesh, or undefined when no face is under it
     */
    placeDecal(target: IObject3D, point: Vector3, normal: Vector3, options: PlaceDecalOptions = {}): Mesh2 | undefined {
        const material = options.material ?? this.material
        const layout = this.getLayout(material)
        if (!material) throw new Error('DecalsPlugin: no decal material')
        const rectIndex = options.rect ?? this.decalRect
        const rect: HotspotRect = layout?.rects[rectIndex] ?? {x: 0, y: 0, w: 1, h: 1}
        const width = options.size ?? this.decalSize
        const map = (material as PhysicalMaterial).map
        const imageAspect = map?.image?.width && map.image.height ? map.image.width / map.image.height : 1
        const height = width * rect.h / (rect.w * imageAspect)

        // the projector: +z along the normal, x and y in the surface, y toward the world up where there is one
        const z = normal.clone().normalize()
        const upHint = Math.abs(z.y) > 0.99 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0)
        const x = new Vector3().crossVectors(upHint, z).normalize()
        const y = new Vector3().crossVectors(z, x)
        const angle = options.rotation ?? this.decalRotation * Math.PI / 180
        const xr = x.clone().multiplyScalar(Math.cos(angle)).addScaledVector(y, Math.sin(angle))
        const yr = new Vector3().crossVectors(z, xr)
        const projector = new Matrix4().makeBasis(xr, yr, z).setPosition(point)

        target.updateWorldMatrix(true, false)
        const geometry = projectDecalGeometry(target as IObject3D & Mesh, projector, new Vector3(width, height, Math.max(width, height)), {
            rect, flipY: map?.flipY ?? true, maxAngle: this.maxAngle, matrix: surfaceMatrix(target, options.instanceId),
        })
        if (!geometry.getAttribute('position').count) {
            geometry.dispose()
            return undefined
        }
        // moved out along the decal's direction (world units), then into the space of the target
        geometry.translate(z.x * this.offset, z.y * this.offset, z.z * this.offset)
        geometry.applyMatrix4(target.matrixWorld.clone().invert())
        const decal = new Mesh2(geometry as IGeometry, material) // Mesh2 upgrades a three.js geometry to an IGeometry
        decal.name = 'Decal ' + (rect.name ?? rectIndex)
        if (options.instanceId !== undefined) decal.userData.decalInstanceId = options.instanceId
        this._markDecal(decal, 'placed')
        this._attach(decal, target)
        this._record([decal], options.trackUndo)
        return decal
    }

    /** Removes the decals of an object and of its children */
    @uiButton('Remove decals of selected', {sendArgs: false})
    removeDecals(object?: IObject3D, trackUndo = true) {
        object = object ?? this._viewer?.getPlugin(PickingPlugin)?.getSelectedObject<IObject3D>() ?? undefined
        if (!object) return 0
        const decals: {decal: IObject3D, parent: IObject3D}[] = []
        object.traverse((o: IObject3D) => {
            if (o.userData.decal && o.parent) decals.push({decal: o, parent: o.parent as IObject3D})
        })
        const command = {
            redo: () => decals.forEach(({decal}) => decal.removeFromParent()),
            undo: () => decals.forEach(({decal, parent}) => parent.add(decal)),
        }
        command.redo()
        if (decals.length && trackUndo) this.undoManager?.record(command)
        this._viewer?.setDirty()
        return decals.length
    }

    /** Adds edge decals to the selected object */
    @uiButton('Edge decals on selected', {sendArgs: false})
    async edgeDecalsSelected() {
        const viewer = this._viewer
        const selected = viewer?.getPlugin(PickingPlugin)?.getSelectedObject<IObject3D>()
        if (!viewer || !selected) {
            await viewer?.dialog.alert('Decals: no object selected')
            return
        }
        try {
            if (!this.addEdgeDecals(selected).length) await viewer.dialog.alert('Decals: no walls in the selected object')
        } catch (e) {
            await viewer.dialog.alert((e as Error).message)
        }
    }

    private _raycaster = new Raycaster()

    /** The frontmost visible mesh under the pointer, see {@link frontSurfaceHit} */
    private _frontHit(mouse: Vector2) {
        const viewer = this._viewer
        return viewer ? frontSurfaceHit(this._raycaster, viewer.scene.mainCamera, viewer.scene.modelRoot, mouse) : undefined
    }

    private _onHit = (e: PickingPluginEventMap['hitObject']) => {
        if (!this.placing || this.isDisabled() || !this.material || e.kind !== 'select') return // clicks only, not hover
        const hit = this._frontHit(e.intersects.mouse)
        if (!hit?.face) return
        let target = hit.object as IObject3D
        let instanceId = hit.instanceId
        while (target.userData.decal && target.parent) { // over a decal: on what it is on (and its instance)
            instanceId = target.userData.decalInstanceId
            target = target.parent as IObject3D
        }
        if (!(target as any).isMesh) return
        // the face normal in world space: with the normal matrix (the inverse transpose) of the surface (the instance's for
        // an InstancedMesh), right under a scale that is not uniform
        const normal = hit.face.normal.clone().applyMatrix3(new Matrix3().getNormalMatrix(surfaceMatrix(hit.object, hit.instanceId))).normalize()
        this.placeDecal(target, hit.point, normal, {instanceId})
        e.intersects.consumed = true // a placed decal, not a selection
    }

    private _markDecal(decal: Mesh2, kind: 'edge' | 'placed') {
        decal.userData.decal = kind
        decal.userData.userSelectable = false
        decal.castShadow = false
        decal.receiveShadow = true
        decal.renderOrder = 1
    }

    private _attach(decal: Mesh2, parent: IObject3D) {
        parent.add(decal)
    }

    private _record(decals: Mesh2[], trackUndo = true) {
        const parents = decals.map(d => d.parent!)
        const command = {
            redo: () => decals.forEach((d, i) => parents[i].add(d)),
            undo: () => decals.forEach(d => d.removeFromParent()),
        }
        if (trackUndo) this.undoManager?.record(command)
        this._viewer?.setDirty()
    }
}
