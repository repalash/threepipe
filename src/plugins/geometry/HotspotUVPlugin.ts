import {uiButton, uiDropdown, uiFolderContainer, uiNumber, uiSlider, uiToggle} from 'uiconfig.js'
import {BufferAttribute, BufferGeometry, InterleavedBufferAttribute, RepeatWrapping, Texture, Wrapping} from 'three'
import {JSUndoManager} from 'ts-browser-helpers'
import {AViewerPluginSync, ThreeViewer} from '../../viewer'
import {IGeometry, IMaterial, IObject3D} from '../../core'
import {PickingPlugin} from '../interaction/PickingPlugin'
import type {UndoManagerPlugin} from '../interaction/UndoManagerPlugin'
import {HotspotLayout, hotspotUV, HotspotUVOptions, isTilingRow} from './helpers/HotspotUV'
import {HotspotGuideOptions, hotspotGuideSVG, hotspotLayoutPresets} from './helpers/HotspotLayouts'

export interface HotspotUVApplyOptions extends Omit<HotspotUVOptions, 'matrix' | 'materialIndices'> {
    /**
     * Map every triangle with this layout. Without it, the triangles of each material that has a layout
     * (`material.userData.hotspotLayout`) are mapped with that layout, and the others are left as they are.
     */
    layout?: HotspotLayout
    /** Record the change in the undo history of {@link UndoManagerPlugin}. Default true. */
    trackUndo?: boolean
}

/** The data of a geometry that hotspot mapping replaces, to undo it */
interface GeometryData {
    index: BufferAttribute | null
    attributes: Record<string, BufferAttribute | InterleavedBufferAttribute>
    morphAttributes: Record<string, (BufferAttribute | InterleavedBufferAttribute)[]>
    groups: {start: number, count: number, materialIndex?: number}[]
    /**
     * `type` and `parameters` of a three.js primitive (BoxGeometry...). A mapped geometry is a plain BufferGeometry:
     * `toJSON` writes the `parameters` of a primitive instead of its attributes, so it would load back unmapped.
     */
    type: string
    parameters?: Record<string, any>
}

/**
 * Hotspot UV Plugin
 *
 * Automatic UV mapping for hotspot textures (hotspot atlases): a texture split into rectangles of different sizes and
 * aspect ratios, each a whole panel with finished edges on all four sides. Every flat island of a mesh is mapped to the
 * rectangle that matches its aspect ratio and world size best, so blockout geometry gets edge detail on every face with
 * no unwrapping, baking or unique textures. See {@link hotspotUV} for the method.
 *
 * The layout of a texture (its rectangles and the world size it covers) is saved on the material, in
 * `material.userData.hotspotLayout` (see {@link setLayout}), and goes with the material when it is saved or exported.
 * The UVs are written in the geometry, in place: vertices on the border of two islands are split.
 *
 * A geometry used by several meshes is mapped once, measured with the first mesh's world transform.
 *
 * Ready made layouts are in {@link hotspotLayoutPresets} (the Layout dropdown): download one as a guide image
 * ({@link downloadGuide}) to paint over or to give to an image model, and its JSON ({@link downloadLayout}) or put it
 * on the selected object's materials ({@link usePresetSelected}).
 *
 * @category Plugins
 */
@uiFolderContainer('Hotspot UV')
export class HotspotUVPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'HotspotUVPlugin'
    /** The key of the layout in `material.userData` */
    public static readonly LAYOUT_KEY = 'hotspotLayout'

    enabled = true
    toJSON: any = undefined

    /** A face joins an island while its normal is within this angle (degrees) of the island's first face */
    @uiSlider('Island angle', [0, 60], 1)
        angle = 10

    /** `'world'`: the texture's up is the world up on walls. `'fit'`: only the shape of the faces counts. */
    @uiDropdown('Orientation', [{label: 'world'}, {label: 'fit'}])
        orientation: 'world' | 'fit' = 'world'

    /** Turn the rectangles at random (180°, and 90° for squares), for rectangles that can rotate */
    @uiToggle('Random rotation')
        randomRotation = false

    /** Seed of the random choices: the same seed gives the same UVs */
    @uiNumber('Seed')
        seed = 1

    /** Rectangles whose aspect ratio is within this fraction of the best match are all candidates, the closest size wins */
    @uiSlider('Aspect tolerance', [0, 1], 0.01)
        aspectTolerance = 0.2

    /** Lay long thin faces along the tiling rows of the layout (rows as wide as the texture), see {@link HotspotUVOptions.trims} */
    @uiToggle('Trims')
        trims = true

    /** Lay faces of the same height that follow each other (a cylinder's band) along a row without a break, see {@link HotspotUVOptions.chains} */
    @uiToggle('Chains')
        chains = true

    /** The ready made layout (a key of {@link hotspotLayoutPresets}) of the guide and layout downloads */
    @uiDropdown('Layout', undefined, () => ({
        children: [() => Object.keys(hotspotLayoutPresets).map(label => ({label}))],
    }))
        preset = 'basic'

    undoManager?: JSUndoManager

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.forPlugin<UndoManagerPlugin>('UndoManagerPlugin', (um) => {
            this.undoManager = um.undoManager
        }, () => this.undoManager = undefined, this)
    }

    /** The hotspot layout saved on a material */
    getLayout(material?: IMaterial): HotspotLayout | undefined {
        return material?.userData?.[HotspotUVPlugin.LAYOUT_KEY]
    }

    /** Save a hotspot layout on a material (a copy), or remove it with `undefined` */
    setLayout(material: IMaterial, layout: HotspotLayout | undefined) {
        if (layout) material.userData[HotspotUVPlugin.LAYOUT_KEY] = JSON.parse(JSON.stringify(layout))
        else delete material.userData[HotspotUVPlugin.LAYOUT_KEY]
        material.setDirty?.()
    }

    /**
     * Hotspot map the meshes of an object (and of its children).
     * @returns the number of geometries that were mapped
     */
    apply(object: IObject3D, options: HotspotUVApplyOptions = {}): number {
        if (this.isDisabled()) return 0
        const changes: {geometry: IGeometry, before: GeometryData, after: GeometryData}[] = []
        const done = new Set<BufferGeometry>()
        const tiledMaterials = new Map<IMaterial, HotspotLayout>() // the materials mapped, with their layout
        object.updateWorldMatrix(true, true)
        object.traverse((o: IObject3D) => {
            const geometry = o.geometry
            // instanced geometries (like the ones of fat lines) have positions of another kind; decals have their own UVs
            if (!geometry || !(o as any).isMesh || (geometry as any).isInstancedBufferGeometry || o.userData.decal || !geometry.getAttribute('position')) return
            const materials: (IMaterial | undefined)[] = Array.isArray(o.material) ? o.material : [o.material]
            // the materials with a layout, for the wrap of their textures: of every mesh, also one whose geometry is
            // mapped already (a shared geometry, with another material)
            materials.forEach(m => {
                const layout = options.layout ?? this.getLayout(m)
                if (m && layout) tiledMaterials.set(m, layout)
            })
            if (done.has(geometry)) return

            // one run per layout, each maps the triangles of the materials that have it
            const runs: {layout: HotspotLayout, materialIndices?: number[], flipY: boolean}[] = []
            if (options.layout) {
                runs.push({layout: options.layout, flipY: textureFlipY(materials[0])})
            } else {
                materials.forEach((material, i) => {
                    const layout = this.getLayout(material)
                    if (!layout) return
                    const flipY = textureFlipY(material)
                    const run = runs.find(r => r.layout === layout && r.flipY === flipY)
                    if (run) run.materialIndices!.push(i)
                    else runs.push({layout, materialIndices: [i], flipY})
                })
                // a single (not array) material is used for all the triangles, whatever their groups say
                if (!Array.isArray(o.material) && runs.length) runs[0].materialIndices = undefined
            }
            if (!runs.length) return // a later mesh with this geometry may have a layout
            done.add(geometry)

            let result: BufferGeometry = geometry
            for (const run of runs) {
                result = hotspotUV(result, run.layout, {
                    angle: this.angle,
                    orientation: this.orientation,
                    randomRotation: this.randomRotation,
                    seed: this.seed,
                    aspectTolerance: this.aspectTolerance,
                    trims: this.trims,
                    chains: this.chains,
                    ...options,
                    matrix: o.matrixWorld,
                    materialIndices: run.materialIndices,
                    flipY: options.flipY ?? run.flipY,
                }).geometry
            }
            changes.push({geometry, before: getGeometryData(geometry), after: getGeometryData(result)})
        })
        if (!changes.length) return 0

        // rows of a trim sheet tile along u: the textures of the materials whose layout has one repeat horizontally
        const wraps = new Map<Texture, Wrapping>()
        if (options.trims ?? this.trims) {
            for (const [material, layout] of tiledMaterials) {
                if (!layout.rects.some(r => r.w > 0 && r.h > 0 && isTilingRow(r))) continue
                for (const value of Object.values(material)) {
                    const texture = value as Texture | undefined
                    if (texture?.isTexture && texture.wrapS !== RepeatWrapping && !wraps.has(texture)) wraps.set(texture, texture.wrapS)
                }
            }
        }
        const setWrap = (repeat: boolean) => wraps.forEach((old, texture) => {
            texture.wrapS = repeat ? RepeatWrapping : old
            texture.needsUpdate = true
        })

        const command = {
            redo: () => {
                changes.forEach(c => setGeometryData(c.geometry, c.after))
                setWrap(true)
            },
            undo: () => {
                changes.forEach(c => setGeometryData(c.geometry, c.before))
                setWrap(false)
            },
        }
        command.redo()
        if (options.trackUndo !== false) this.undoManager?.record(command)
        return changes.length
    }

    /** Hotspot map the selected object (of {@link PickingPlugin}) */
    @uiButton('Apply to selected', {sendArgs: false})
    async applySelected(options?: HotspotUVApplyOptions) {
        const selected = this._viewer?.getPlugin(PickingPlugin)?.getSelectedObject<IObject3D>()
        if (!selected?.isObject3D) {
            await this._viewer?.dialog.alert('Hotspot UV: no object selected')
            return 0
        }
        const count = this.apply(selected, options)
        if (!count) await this._viewer?.dialog.alert('Hotspot UV: no mesh with a hotspot layout on its material. Set one with "Set layout of selected".')
        return count
    }

    /** Hotspot map every mesh of the scene whose material has a layout */
    @uiButton('Apply to all', {sendArgs: false})
    applyAll(options?: HotspotUVApplyOptions) {
        const root = this._viewer?.scene.modelRoot
        return root ? this.apply(root, options) : 0
    }

    /** Asks for a layout (JSON) and saves it on the materials of the selected object */
    @uiButton('Set layout of selected', {sendArgs: false})
    async promptLayoutSelected() {
        const viewer = this._viewer
        if (!viewer) return
        const selected = viewer.getPlugin(PickingPlugin)?.getSelectedObject<IObject3D>()
        const materials = new Set<IMaterial>()
        selected?.traverse((o: IObject3D) => o.materials?.forEach(m => materials.add(m)))
        if (!materials.size) {
            await viewer.dialog.alert('Hotspot UV: select an object with a material')
            return
        }
        const current = this.getLayout([...materials][0])
        const text = await viewer.dialog.prompt('Hotspot UV: layout JSON ({"worldSize": 2, "rects": [{"x": 0, "y": 0, "w": 0.5, "h": 0.5}]}), empty to remove', current ? JSON.stringify(current) : '', true)
        if (text === null || text === undefined) return
        let layout: HotspotLayout | undefined
        try {
            layout = text.trim() ? JSON.parse(text) : undefined
        } catch (e) {
            await viewer.dialog.alert('Hotspot UV: not valid JSON: ' + (e as Error).message)
            return
        }
        if (layout && !Array.isArray(layout.rects)) {
            await viewer.dialog.alert('Hotspot UV: the layout needs a "rects" array')
            return
        }
        materials.forEach(m => this.setLayout(m, layout))
    }

    /** A copy of a ready made layout, by default the one picked in the Layout dropdown */
    getPreset(name = this.preset): HotspotLayout {
        const make = hotspotLayoutPresets[name]
        if (!make) throw new Error('HotspotUVPlugin: no layout preset named ' + name)
        return make()
    }

    /** Puts the layout picked in the Layout dropdown on the materials of the selected object */
    @uiButton('Use layout on selected', {sendArgs: false})
    async usePresetSelected() {
        const viewer = this._viewer
        if (!viewer) return
        const selected = viewer.getPlugin(PickingPlugin)?.getSelectedObject<IObject3D>()
        const materials = new Set<IMaterial>()
        selected?.traverse((o: IObject3D) => o.materials?.forEach(m => materials.add(m)))
        if (!materials.size) {
            await viewer.dialog.alert('Hotspot UV: select an object with a material')
            return
        }
        const layout = this.getPreset()
        materials.forEach(m => this.setLayout(m, layout))
    }

    /**
     * A guide image of a layout as a PNG (in a browser): the rectangles with black lines between them, to paint the
     * panels over or to give to an image model. See {@link hotspotGuideSVG} for the SVG (also in Node.js).
     */
    async guideImage(layout: HotspotLayout = this.getPreset(), options: HotspotGuideOptions = {}): Promise<Blob> {
        const size = options.size ?? 1024
        const image = new Image()
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(hotspotGuideSVG(layout, {...options, size}))
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = size
        canvas.getContext('2d')!.drawImage(image, 0, 0, size, size)
        return new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('HotspotUVPlugin: PNG encoding failed')), 'image/png'))
    }

    /** Downloads the guide image (PNG) of the layout picked in the Layout dropdown, or of the given one */
    @uiButton('Download guide image', {sendArgs: false})
    async downloadGuide(layout?: HotspotLayout, options?: HotspotGuideOptions) {
        const blob = await this.guideImage(layout ?? this.getPreset(), options)
        await this._viewer?.exportBlob(blob, `hotspot-guide-${layout ? 'layout' : this.preset}.png`)
    }

    /** Downloads the layout picked in the Layout dropdown (or the given one) as JSON, for `setLayout` */
    @uiButton('Download layout', {sendArgs: false})
    async downloadLayout(layout?: HotspotLayout) {
        const blob = new Blob([JSON.stringify(layout ?? this.getPreset(), null, 2)], {type: 'application/json'})
        await this._viewer?.exportBlob(blob, `hotspot-layout-${layout ? 'layout' : this.preset}.json`)
    }
}

/**
 * The `flipY` of the atlas of a material: of its color map, else of the first other texture it has (a normal or
 * roughness atlas without a color map). True without textures (three.js loaders).
 */
function textureFlipY(material?: IMaterial): boolean {
    if (!material) return true
    const m = material as any
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap']) {
        if (m[key]?.isTexture) return m[key].flipY
    }
    for (const value of Object.values(m)) if ((value as any)?.isTexture) return (value as any).flipY
    return true
}

function getGeometryData(geometry: BufferGeometry): GeometryData {
    return {
        index: geometry.index,
        attributes: {...geometry.attributes},
        morphAttributes: {...geometry.morphAttributes},
        groups: geometry.groups.map(g => ({...g})),
        type: geometry.type,
        parameters: (geometry as any).parameters,
    }
}

/** Puts the data in the geometry, keeping the geometry object (meshes, UI and references keep working) */
function setGeometryData(geometry: IGeometry, data: GeometryData) {
    // frees the GPU buffers of the current attributes, the new ones are uploaded at the next render
    geometry.dispose()
    for (const name of Object.keys(geometry.attributes)) if (!(name in data.attributes)) geometry.deleteAttribute(name)
    for (const [name, attr] of Object.entries(data.attributes)) geometry.setAttribute(name, attr)
    geometry.morphAttributes = {...data.morphAttributes}
    geometry.setIndex(data.index)
    geometry.clearGroups()
    for (const g of data.groups) geometry.addGroup(g.start, g.count, g.materialIndex)
    ;(geometry as {type: string}).type = data.type
    if (data.parameters) (geometry as any).parameters = data.parameters
    else delete (geometry as any).parameters
    geometry.setDirty?.()
}
