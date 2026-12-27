import {DoubleSide, LOD, Matrix4, Mesh, Object3D, PerspectiveCamera, Vector2} from 'three'
import {onChange, serialize} from 'ts-browser-helpers'
import {uiFolderContainer, uiNumber, uiSlider, uiToggle} from 'uiconfig.js'
import {AViewerPluginEventMap, AViewerPluginSync, ThreeViewer} from '../../viewer'
import {IMaterial, PhysicalMaterial} from '../../core'
import {bakeImpostor, ImpostorBake, ImpostorBakeOptions} from './impostors/ImpostorBaker'
import {impostorUniforms, ImpostorUniforms, makeImpostorExtension, makeImpostorShadowMaterials} from './impostors/ImpostorMaterial'

/** An impostor made by {@link ImpostorPlugin.createImpostor}: its bake and the materials that draw it */
export interface Impostor {
    bake: ImpostorBake
    uniforms: ImpostorUniforms
    /** Lit as the scene: a PhysicalMaterial with the impostor's material extension */
    material: PhysicalMaterial
    /** For the shadow maps (`customDepthMaterial` and `customDistanceMaterial` of its meshes) */
    depthMaterial: Object3D['customDepthMaterial'] & object
    distanceMaterial: Object3D['customDistanceMaterial'] & object
    /** Frees the atlases, the cutout mesh and the materials */
    dispose(): void
}

/** Options of {@link ImpostorPlugin.addImpostorLevel} */
export interface ImpostorLevelOptions extends ImpostorBakeOptions {
    /** The level of the LOD to bake. Default 0, the finest */
    source?: number
    /**
     * The distance of the impostor level. Default: where the object (its bounding sphere's diameter) covers no more
     * pixels on the screen than a frame of the atlas ({@link ImpostorPlugin.switchDistance}). Not before the level after
     * the source; the levels at or past it are replaced by the impostor (removed from the LOD).
     */
    distance?: number
    /** The hysteresis of the level (as `LOD.addLevel`). Default 0.1 */
    hysteresis?: number
    /** The share of the baked depth used to shift the frames into each other (0 to 1). Default the plugin's {@link ImpostorPlugin.parallax} */
    parallax?: number
    /**
     * The scale the LOD's copies are drawn at, when its level distances are made for it (three.js measures the
     * distances in the world): the object's radius is this many times its own for the switch distance. Default 1
     */
    scale?: number
}

/**
 * The mesh of an impostor ({@link ImpostorPlugin.createImpostorMesh}). Its copies (`clone()`, also as a level of a
 * cloned LOD) keep its shadow materials, which `Object3D.copy` of three.js leaves out.
 */
export class ImpostorMesh extends Mesh {
    readonly isImpostorMesh = true
    impostor?: Impostor

    copy(source: this, recursive?: boolean): this {
        super.copy(source, recursive)
        this.impostor = source.impostor
        this.customDepthMaterial = source.customDepthMaterial
        this.customDistanceMaterial = source.customDistanceMaterial
        return this
    }
}

export interface ImpostorPluginEventMap extends AViewerPluginEventMap {
    impostorCreated: {impostor: Impostor, object: Object3D}
}

/**
 * Octahedral impostors (Brucks 2018, as in Fortnite and, by fan analysis of its trailers, GTA VI): an object is baked
 * on the GPU into views from the vertices of an octahedral grid (albedo, normal and depth atlases, see
 * {@link bakeImpostor}), and drawn far away as one small camera facing mesh that shows the three views nearest to the
 * camera's direction, blended, each projected to the camera ray (virtual frame projection) and shifted by its depth
 * (one parallax step). It is lit as the scene (a `PhysicalMaterial` with the baked normals), casts its shadow from the
 * light's view, and is in the G-buffer (SSAO, SSR) through its material extension. The mesh is a few horizontal bands
 * fitted to the shape of all the views, which cuts most of the empty pixels of a quad.
 *
 * {@link addImpostorLevel} adds an impostor as the last level of a three.js `LOD`; RenderBatchingPlugin batches its
 * copies as any LOD level. The bake runs at once, on the GPU of the viewer's renderer.
 *
 * @example
 * ```ts
 * const impostors = viewer.addPluginSync(ImpostorPlugin)
 * const tree = new LOD()
 * tree.addLevel(treeHigh, 0)
 * tree.addLevel(treeLow, 40)
 * impostors.addImpostorLevel(tree) // past where the tree is smaller than a frame on the screen
 * ```
 */
@uiFolderContainer('Impostors')
export class ImpostorPlugin extends AViewerPluginSync<ImpostorPluginEventMap> {
    public static readonly PluginType = 'ImpostorPlugin'

    /** The impostors made by this plugin (first: the setters of the settings below read it) */
    readonly impostors = new Set<Impostor>()
    /** The impostors by the content of their object and their options ({@link createImpostor}) */
    private readonly _baked = new Map<string, Impostor>()

    @uiToggle()
    @serialize()
        enabled = true

    /** Frames per side of the octahedral grid of a new impostor (frames² views) */
    @uiSlider('Frames per side', [4, 32], 1)
    @serialize()
        frames = 12

    /** Size of the atlases of a new impostor, in pixels */
    @uiNumber('Atlas size', {stepSize: 256})
    @serialize()
        atlasSize = 1024

    /** Views from the upper half of the sphere only (y up), for objects not seen from below, like trees */
    @uiToggle('Upper half only')
    @serialize()
        hemisphere = true

    /** Horizontal bands of the cutout mesh (0: one quad) */
    @uiSlider('Bands', [0, 16], 1)
    @serialize()
        bands = 8

    /** The share of the baked depth used to shift the three frames into each other (0 to 1) */
    @uiSlider('Parallax', [0, 1], 0.05)
    @serialize()
    @onChange(ImpostorPlugin.prototype._parallaxChanged)
        parallax = 0.5

    /**
     * How much the spread of the baked normals under a pixel darkens the impostor (0 to 1): filtered normals lit as
     * one are brighter than the surfaces they stand for (leaves facing every way), see the length of the average normal
     * (Toksvig 2004)
     */
    @uiSlider('Normal spread shading', [0, 1], 0.05)
    @serialize()
    @onChange(ImpostorPlugin.prototype._parallaxChanged)
        varianceShading = 1

    constructor(enabled = true) {
        super()
        this.enabled = enabled
    }

    private _parallaxChanged() {
        for (const i of this.impostors) {
            i.uniforms.impShade.value.y = this.parallax
            i.uniforms.impShade.value.w = this.varianceShading
        }
        this._viewer?.setDirty()
    }

    /**
     * Bakes an impostor of an object (in its own space) with the plugin's settings and the given options. An object with
     * the same meshes (geometries, materials, placement in it: a copy, as the levels of a cloned LOD) and the same
     * options gets the impostor already baked.
     */
    createImpostor(object: Object3D, options: ImpostorBakeOptions & {parallax?: number} = {}): Impostor {
        const viewer = this._viewer
        if (!viewer) throw new Error('ImpostorPlugin: not added to a viewer')
        // the options given (an undefined one keeps the plugin's setting)
        const bakeKeys: (keyof ImpostorBakeOptions | 'parallax')[] = ['frames', 'atlasSize', 'hemi', 'padding', 'bands', 'alphaCut', 'normalScale', 'parallax']
        const given = Object.fromEntries(bakeKeys.filter(k => options[k] !== undefined).map(k => [k, options[k]])) as ImpostorBakeOptions & {parallax?: number}
        const settings = {frames: this.frames, atlasSize: this.atlasSize, hemi: this.hemisphere, bands: this.bands, parallax: this.parallax, ...given}
        const key = impostorKey(object) + JSON.stringify(settings)
        const cached = this._baked.get(key)
        if (cached) return cached
        const bake = bakeImpostor(viewer.renderManager.renderer, object, settings)
        const uniforms = impostorUniforms(bake, options.parallax ?? this.parallax, this.varianceShading)
        // the surface response of the material that covers most of the object (the leaves of a tree): its specular is
        // in the lighting, the colours are in the atlas
        const source = mainMaterial(object)
        const material = new PhysicalMaterial({
            name: (object.name || 'object') + ' impostor',
            color: 0xffffff,
            roughness: source?.roughness ?? 1,
            metalness: source?.metalness ?? 0,
            specularIntensity: source?.specularIntensity ?? 1,
            ior: source?.ior ?? 1.5,
        })
        if (source?.specularColor) material.specularColor.copy(source.specularColor)
        // the cutout mesh faces the camera that draws it, the light's too: three.js draws the shadow maps with the other
        // side of the material (BackSide for FrontSide), which would cull it
        material.shadowSide = DoubleSide
        material.registerMaterialExtensions([makeImpostorExtension(uniforms, bake.hemi)])
        const shadow = makeImpostorShadowMaterials(uniforms, bake.hemi)
        const impostor: Impostor = {
            bake, uniforms, material, depthMaterial: shadow.depth, distanceMaterial: shadow.distance,
            dispose: () => {
                bake.dispose()
                material.dispose()
                shadow.depth.dispose()
                shadow.distance.dispose()
                this.impostors.delete(impostor)
                this._baked.delete(key)
            },
        }
        this.impostors.add(impostor)
        this._baked.set(key, impostor)
        this.dispatchEvent({type: 'impostorCreated', impostor, object})
        return impostor
    }

    /**
     * A mesh that draws an impostor: its cutout mesh, material and shadow materials, with the shadow flags of the source.
     * Not exported with the scene (`userData.excludeFromExport`): it is made again from the source.
     */
    createImpostorMesh(impostor: Impostor, source?: Object3D): ImpostorMesh {
        const mesh = new ImpostorMesh(impostor.bake.geometry, impostor.material as IMaterial)
        mesh.impostor = impostor
        mesh.name = (source?.name || 'object') + ' impostor'
        mesh.customDepthMaterial = impostor.depthMaterial
        mesh.customDistanceMaterial = impostor.distanceMaterial
        let casts = false, receives = false
        source?.traverse(o => {
            if (!(o as Mesh).isMesh) return
            casts ||= o.castShadow
            receives ||= o.receiveShadow
        })
        mesh.castShadow = source ? casts : true
        mesh.receiveShadow = source ? receives : true
        mesh.userData.excludeFromExport = true
        mesh.userData.isImpostor = true
        if (source) {
            mesh.position.copy(source.position)
            mesh.quaternion.copy(source.quaternion)
            mesh.scale.copy(source.scale)
        }
        return mesh
    }

    /**
     * The distance from which an object of this radius covers no more pixels on the screen than a frame of an
     * impostor ({@link Impostor.bake}): its diameter over the frame's pixels, times the focal length of the main camera in
     * pixels of the canvas. Past it, the impostor shows the object at least at the detail of the mesh.
     */
    switchDistance(radius: number, framePixels: number) {
        const viewer = this._viewer
        const height = viewer ? viewer.renderManager.renderer.getDrawingBufferSize(new Vector2()).y : 1080
        const camera = viewer?.scene.mainCamera as unknown as PerspectiveCamera | undefined
        const fov = camera?.isPerspectiveCamera ? camera.fov : 45
        const focal = height / 2 / Math.tan(fov * Math.PI / 360)
        return 2 * radius * focal / Math.max(1, framePixels)
    }

    /**
     * Bakes a level of a LOD (default the finest) and adds the impostor as its last level, at
     * {@link ImpostorLevelOptions.distance} or where the object becomes smaller on the screen than a frame; the levels
     * at or past that distance are removed (the impostor draws those copies). Copies of the LOD made after
     * (`lod.clone()`) share the impostor. Returns the impostor's mesh, or undefined when the plugin is
     * disabled or the level has no mesh.
     */
    addImpostorLevel(lod: LOD, options: ImpostorLevelOptions = {}): ImpostorMesh | undefined {
        if (this.isDisabled()) return undefined
        const levels = lod.levels
        const source = levels[Math.min(options.source ?? 0, levels.length - 1)]?.object
        if (!source) return undefined
        let hasMesh = false
        source.traverse(o => { hasMesh ||= !!(o as Mesh).isMesh })
        if (!hasMesh) return undefined
        // in the source's own space; the impostor mesh takes its place in the LOD
        const impostor = this.createImpostor(source, options)
        if (lod.name) impostor.material.name = lod.name + ' impostor'
        const mesh = this.createImpostorMesh(impostor, source)
        if (lod.name) mesh.name = lod.name + ' impostor'
        const scale = source.scale.length() / Math.sqrt(3) * (options.scale ?? 1)
        const content = impostor.bake.cell - 2 * impostor.bake.padding
        // not before the level after the source (the source stays): the levels from the impostor's distance on are
        // replaced by it, as their copies would be drawn past it
        const sourceIndex = levels.findIndex(l => l.object === source)
        const after = levels[sourceIndex + 1]?.distance ?? levels[sourceIndex].distance + 1e-3
        const distance = Math.max(options.distance ?? this.switchDistance(impostor.bake.sphere.radius * scale, content), after)
        for (let i = levels.length - 1; i > sourceIndex; i--) {
            if (levels[i].distance < distance) break
            lod.remove(levels[i].object)
            levels.splice(i, 1)
        }
        lod.addLevel(mesh, distance, options.hysteresis ?? 0.1)
        return mesh
    }

    onRemove(viewer: ThreeViewer) {
        for (const i of [...this.impostors]) i.dispose()
        super.onRemove(viewer)
    }
}

/** What an impostor of the object shows: its visible meshes, their geometries, materials and placement in it */
function impostorKey(object: Object3D) {
    object.updateWorldMatrix(true, true)
    const inv = new Matrix4().copy(object.matrixWorld).invert()
    const m = new Matrix4()
    const parts: string[] = []
    object.traverseVisible(o => {
        const mesh = o as Mesh
        if (!mesh.isMesh) return
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        m.multiplyMatrices(inv, mesh.matrixWorld)
        parts.push(mesh.geometry.uuid + ':' + mats.map(x => x?.uuid).join(',') + ':' + m.elements.map(e => e.toFixed(5)).join(','))
    })
    return parts.join(';')
}

/** The material of the most triangles in the object's visible meshes */
function mainMaterial(object: Object3D) {
    const count = new Map<IMaterial, number>()
    object.traverseVisible(o => {
        const mesh = o as Mesh
        if (!mesh.isMesh || !mesh.geometry?.attributes.position) return
        const g = mesh.geometry
        const tris = (g.index ? g.index.count : g.attributes.position.count) / 3
        const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as IMaterial[]
        // a material array: its groups' triangles (or shared equally without groups)
        if (mats.length > 1 && g.groups.length) for (const gr of g.groups) {
            const m = mats[gr.materialIndex ?? 0]
            if (m) count.set(m, (count.get(m) ?? 0) + gr.count / 3)
        } else for (const m of mats) if (m) count.set(m, (count.get(m) ?? 0) + tris / mats.length)
    })
    let best: (IMaterial & Partial<Pick<PhysicalMaterial, 'roughness' | 'metalness' | 'specularIntensity' | 'specularColor' | 'ior'>>) | undefined, most = -1
    for (const [m, n] of count) if (n > most) {
        most = n
        best = m as any
    }
    return best
}
