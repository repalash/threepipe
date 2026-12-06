import {
    BackSide,
    BufferGeometry,
    Camera,
    Color,
    FloatType,
    Frustum,
    Group,
    HalfFloatType,
    Material,
    Matrix3,
    Matrix4,
    NearestFilter,
    NoBlending,
    NoColorSpace,
    Object3D,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Texture,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {glsl} from 'ts-browser-helpers'
import {RenderTargetManager} from '../../../rendering'
import {IWebGLRenderer} from '../../../core'

/**
 * The layer TransmissionBackfacePass renders on. It is enabled on the objects it renders only for that render, and
 * those objects already pass the camera's layers, so the camera's layers are respected.
 */
export const TRANSMISSION_BACKFACE_LAYER = 30

/**
 * Renders only `objects` (transmissive meshes of `scene`, already culled) into `target`: with `overrideMaterial`, or
 * with their own materials when it is null. The target is cleared to (`clearColor`, `clearAlpha`) with its depth
 * (unless `clear` is false: drawn over what is there); the
 * objects are rendered on {@link TRANSMISSION_BACKFACE_LAYER}, enabled on them only for this render, so the camera's
 * layers are respected; the other visible meshes of `scene` already on that layer leave it for this render, so only
 * `objects` are drawn. The renderer's render target, mip level, cube face, clear colour and alpha, autoClear, the
 * scene's override material, `blurTransmissionTarget`, the objects' and the camera's layers are restored.
 * Used by TransmissionBackfacePass (back faces) and TransmissionDenoisePass (glass surfaces and the raw transmission).
 */
export function renderTransmissiveObjects(renderer: WebGLRenderer, scene: Scene, camera: Camera, objects: Object3D[],
    target: WebGLRenderTarget, overrideMaterial: Material | null, clearAlpha: number, clearColor = 0x000000, clear = true): void {
    // their own masks, restored after: an object can be on this layer already
    const objectMasks = objects.map(o => o.layers.mask)
    // the drawables of the scene on this layer that are not in the list (an object the camera's layers exclude): off it
    const listed = new Set(objects)
    const others: Object3D[] = []
    scene.traverseVisible(o => {
        const d = o as Object3D & {isMesh?: boolean, isLine?: boolean, isPoints?: boolean, isSprite?: boolean}
        if ((d.isMesh || d.isLine || d.isPoints || d.isSprite) && !listed.has(o) && o.layers.isEnabled(TRANSMISSION_BACKFACE_LAYER)) others.push(o)
    })
    others.forEach(o => o.layers.disable(TRANSMISSION_BACKFACE_LAYER))
    objects.forEach(o => o.layers.enable(TRANSMISSION_BACKFACE_LAYER))
    const cameraMask = camera.layers.mask
    camera.layers.set(TRANSMISSION_BACKFACE_LAYER)

    const lastTarget = renderer.getRenderTarget()
    const lastCubeFace = renderer.getActiveCubeFace()
    const lastMipLevel = renderer.getActiveMipmapLevel()
    const lastAutoClear = renderer.autoClear
    renderer.getClearColor(tempClearColor)
    const lastClearAlpha = renderer.getClearAlpha()
    const lastOverride = scene.overrideMaterial
    const ud = (renderer as any).userData
    const lastBlur = ud.blurTransmissionTarget

    renderer.setRenderTarget(target)
    renderer.setClearColor(clearColor, clearAlpha)
    if (clear) renderer.clear(true, true, false)
    renderer.autoClear = false
    scene.overrideMaterial = overrideMaterial
    ud.blurTransmissionTarget = false // no mipmaps of the transmission target for this render
    ;(renderer as IWebGLRenderer).renderWithModes({
        shadowMapRender: false,
        backgroundRender: false,
        sceneRender: true,
        opaqueRender: true,
        transparentRender: true,
        transmissionRender: true, // the objects are in three's transmissive list (it sorts by their own material)
        mainRenderPass: false,
    }, () => renderer.render(scene, camera))

    ud.blurTransmissionTarget = lastBlur
    scene.overrideMaterial = lastOverride
    renderer.autoClear = lastAutoClear
    renderer.setClearColor(tempClearColor, lastClearAlpha)
    renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
    camera.layers.mask = cameraMask
    objects.forEach((o, i) => o.layers.mask = objectMasks[i])
    others.forEach(o => o.layers.enable(TRANSMISSION_BACKFACE_LAYER))
}
const tempClearColor = new Color()

/**
 * The back faces of the transmissive objects with the 'backface' refraction model (TransmissionPlugin), for the
 * two-surface refraction of Chris Wyman 2005, "An Approximate Image-Space Approach for Interactive Refraction"
 * (SIGGRAPH): "The first pass renders the distance to back facing polygons and stores their normals".
 *
 * Renders, before the transmissive objects (ExtendedRenderPass, {@link render}), only those objects, with their back faces
 * (side BackSide, also for DoubleSide materials) and the nearest back face kept (depth test LESS on a depth buffer of
 * its own, not the scene's): Wyman's "second surface" for concave objects (3.2), which also is the right one for hollow
 * glass (the inner wall of a vase). Per pixel, in an RGBA float target (FloatType, HalfFloat without
 * EXT_color_buffer_float) of the render size, not multisampled, nearest filtered:
 * - rg: the outward normal of the back face, in view space, octahedral (Cigolle et al. 2014, JCGT 3(2), listing 1);
 * - b: its view z (negative), the depth Wyman's dV is computed from;
 * - a: the id of its object ({@link idOf}, 1, 2, ... per render; 0: no back face). The transmission shader of an
 *   object uses only its own back faces, so a nearer back face of another object (glass in glass) does not move its
 *   exit (it falls back to the sphere proxy there). Glass behind glass: the layers of the sorted glass ({@link render}).
 * Skipped (target not rendered, no ids) when no such object is in the view.
 */
export class TransmissionBackfacePass {
    /**
     * Set by TransmissionPlugin, which calls {@link render} when true and a transmissive object is visible (before the transmission render of ExtendedRenderPass).
     */
    enabled = false

    /**
     * Whether a material is drawn in this pass: set by TransmissionPlugin (transmissive, 'backface' model).
     */
    isBackfaceMaterial: (material: Material) => boolean = () => false

    readonly material: TransmissionBackfaceMaterial

    /**
     * The target (of layer 0 with layers), after the first {@link render}.
     */
    get target(): WebGLRenderTarget | undefined {
        return this._targets[0]
    }

    /**
     * The target that holds the back faces of `object` (one per layer, {@link render} with `layerOf`).
     */
    targetOf(object: Object3D): WebGLRenderTarget | undefined {
        return this._targets[this._targetIndex.get(object) ?? 0]
    }

    /**
     * The most targets of {@link render} with layers: the objects of the higher layers share the last one, which
     * holds one layer at a time ({@link renderLayerOf}).
     */
    static readonly MaxLayers = 4

    /**
     * Number of objects drawn in the last {@link render} (0 when it was skipped).
     */
    get objectCount(): number {
        return this._ids.size
    }

    private _targets: WebGLRenderTarget[] = []
    private readonly _targetIndex = new Map<Object3D, number>()
    private readonly _layers = new Map<Object3D, number>() // with layers: the layer of each object
    private _sharedLayer = -1 // the layer in the last target (shared by the layers >= MaxLayers - 1)
    private readonly _ids = new Map<Object3D, number>()
    private readonly _frustum = new Frustum()
    private readonly _projScreen = new Matrix4()

    constructor(private readonly _targetManager: RenderTargetManager) {
        this.material = new TransmissionBackfaceMaterial(this)
    }

    /**
     * The id of `object` in the target of the last {@link render}, 0 when it was not drawn.
     */
    idOf(object: Object3D): number {
        return this._ids.get(object) ?? 0
    }

    /**
     * Renders the back faces of the objects of `scene` whose material {@link isBackfaceMaterial}, visible to `camera`,
     * into the target, at `width` x `height`. Returns false when there is none (the target is not rendered).
     * With `layerOf` (the sorted transmission render of ExtendedRenderPass, TransmissionSorter.layerOf), the objects of each
     * layer go into a target of their own (up to {@link MaxLayers}): the objects of a layer do not overlap on the
     * screen, so a nearer back face of another object (the glass around a liquid) does not hide an object's own.
     * The renderer's render target, mip level, cube face, clear colour and alpha, autoClear, the scene's override
     * material, the objects' and the camera's layers are restored.
     */
    render(renderer: WebGLRenderer, scene: Scene, camera: Camera, width: number, height: number, layerOf?: (object: Object3D) => number): boolean {
        this._ids.clear()
        this._targetIndex.clear()
        this._layers.clear()
        this._sharedLayer = -1
        if (!width || !height || !this._isSupported(renderer)) return false
        camera.updateMatrixWorld()
        this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        this._frustum.setFromProjectionMatrix(this._projScreen)
        this._collect(scene, camera)
        if (!this._ids.size) return false
        this.material.updateDisplacement(this._ids.keys())

        const shared = TransmissionBackfacePass.MaxLayers - 1
        const groups: Object3D[][] = []
        for (const object of this._ids.keys()) {
            const layer = layerOf ? layerOf(object) : 0
            const index = Math.min(layer, shared)
            this._targetIndex.set(object, index)
            if (layerOf) this._layers.set(object, layer)
            // the shared target gets the layer MaxLayers - 1 now, the higher ones when they are drawn (renderLayer)
            if (layer <= shared) (groups[index] ??= []).push(object)
        }
        for (let i = 0; i < groups.length; i++) {
            if (groups[i]) renderTransmissiveObjects(renderer, scene, camera, groups[i], this._getTarget(renderer, i, width, height), this.material, 0)
        }
        if (groups[shared]) this._sharedLayer = shared
        // (layer MaxLayers - 1 can have no 'backface' object while a higher layer has one)
        else if ([...this._layers.values()].some(l => l > shared)) this._getTarget(renderer, shared, width, height)
        return true
    }

    /**
     * Makes the shared target (of the layers >= {@link MaxLayers} - 1, {@link render} with layers) hold the back faces
     * of the layer of `object`: when another layer is in it, renders the objects of that layer into it (they do not
     * overlap on the screen). For the sorted transmission render of ExtendedRenderPass, before each object is drawn: once
     * per layer above MaxLayers - 1 (again when the order of three, by renderOrder first, goes back to a layer).
     * Nothing to do for the other layers, which have a target of their own.
     */
    renderLayerOf(renderer: WebGLRenderer, scene: Scene, camera: Camera, object: Object3D): void {
        const layer = this._layers.get(object)
        const shared = TransmissionBackfacePass.MaxLayers - 1
        if (layer === undefined || layer < shared || layer === this._sharedLayer) return
        const target = this._targets[shared]
        if (!target) return
        const objects = [...this._layers.keys()].filter(o => this._layers.get(o) === layer)
        renderTransmissiveObjects(renderer, scene, camera, objects, target, this.material, 0)
        this._sharedLayer = layer
    }

    // The visible meshes with a 'backface' material, as three would render them (visibility, layers, frustum).
    private _collect(object: Object3D, camera: Camera) {
        if (!object.visible) return
        const o = object as any
        if ((o.isMesh || o.isSkinnedMesh) && object.layers.test(camera.layers) &&
            (!object.frustumCulled || this._frustum.intersectsObject(object))) {
            const material = o.material as Material | Material[] | undefined
            if (material && (Array.isArray(material) ? material.some(m => this.drawsMaterial(m)) : this.drawsMaterial(material)))
                this._ids.set(object, this._ids.size + 1)
        }
        for (const child of object.children) this._collect(child, camera)
    }

    /**
     * @internal for the override material: whether `material` (one of an object's) is drawn here.
     */
    drawsMaterial(material: Material | undefined): boolean {
        return !!material && material.visible && (material as any).transmission > 0 && this.isBackfaceMaterial(material)
    }

    private _isSupported(renderer: WebGLRenderer) {
        return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
    }

    private _getTarget(renderer: WebGLRenderer, index: number, width: number, height: number): WebGLRenderTarget {
        let target = this._targets[index]
        if (target && target.width === width && target.height === height) return target
        if (!target) {
            target = this._targetManager.createTarget<WebGLRenderTarget>({
                size: {width, height},
                // the view z needs float precision; HalfFloat (11 bits) only where float targets cannot be rendered
                type: renderer.extensions.has('EXT_color_buffer_float') ? FloatType : HalfFloatType,
                format: RGBAFormat,
                colorSpace: NoColorSpace,
                depthBuffer: true,
                samples: 0,
                generateMipmaps: false,
                minFilter: NearestFilter,
                magFilter: NearestFilter,
            })
            target.texture.name = 'TransmissionBackfacePass.target' + (index || '')
            this._targets[index] = target
        } else {
            target.setSize(width, height)
        }
        return target
    }

    dispose(): void {
        this._targets.forEach(t => this._targetManager.disposeTarget(t as any))
        this._targets = []
        this._ids.clear()
        this._targetIndex.clear()
        this._layers.clear()
        this.material.dispose()
    }
}

/**
 * Gives a shared override `material` the local clipping planes of `source` (the material of the object for this draw),
 * as the per-mesh override materials do (ViewOverrideMaterials): call it in the override's onBeforeRender. three
 * projects the planes of a material only when the material of the draw changed (WebGLRenderer.setProgram), so the
 * renderer's current material is reset; a change of the number of planes changes the program there.
 */
export function copyLocalClipping(material: Material, source: Material | undefined, renderer: WebGLRenderer): void {
    material.clippingPlanes = source?.clippingPlanes ?? null
    material.clipIntersection = source?.clipIntersection ?? false
    ;(renderer as WebGLRenderer & {resetCurrentMaterial?: () => void}).resetCurrentMaterial?.()
}

/**
 * The uniforms of the alpha cut of a shared override material ({@link copyAlphaCut}).
 */
export function alphaCutUniforms() {
    return {
        map: {value: null as Texture | null},
        mapTransform: {value: new Matrix3()},
        alphaMap: {value: null as Texture | null},
        alphaMapTransform: {value: new Matrix3()},
        alphaTest: {value: 0},
        opacity: {value: 1},
    }
}

/**
 * The declarations of the alpha cut ({@link copyAlphaCut}) in the fragment shader (with `common`).
 */
export const alphaCutParsFragment = glsl`
    #include <uv_pars_fragment>
    #include <map_pars_fragment>
    #include <alphamap_pars_fragment>
    #include <alphatest_pars_fragment>
    #include <alphahash_pars_fragment>
    uniform float opacity;
`

/**
 * The alpha cut ({@link copyAlphaCut}) in the main of the fragment shader: discards the pixels the render cuts away.
 */
export const alphaCutFragment = glsl`
    vec4 diffuseColor = vec4(1., 1., 1., opacity);
    #include <map_fragment>
    #include <alphamap_fragment>
    #include <alphatest_fragment>
    #include <alphahash_fragment>
`

/**
 * Gives a shared override `material` the alpha cut of `source` (the material of the object for this draw), so it
 * leaves out the pixels that the render cuts away: the alpha of the `map` and `alphaMap` of `source` and its `opacity`,
 * under its `alphaTest`, or its `alphaHash`, as GBufferMaterial. The textures are compiled in only while `source` has a
 * cut, so the program of a glass without one stays. `material` needs {@link alphaCutUniforms},
 * {@link alphaCutParsFragment} and {@link alphaCutFragment} in its fragment shader, and uv_pars_vertex and uv_vertex in
 * its vertex shader. Call it in the override's onBeforeRender.
 */
export function copyAlphaCut(material: ShaderMaterial, source: Material | undefined): void {
    const s = source as (Material & {map?: Texture | null, alphaMap?: Texture | null}) | undefined
    const alphaTest = s?.alphaTest ?? 0
    const alphaHash = !!s?.alphaHash
    const cut = alphaTest > 0 || alphaHash
    const map = cut && s?.map || null
    const alphaMap = cut && s?.alphaMap || null
    material.alphaTest = alphaTest // a change of alphaTest > 0 changes the program (Material.alphaTest)
    if (material.alphaHash !== alphaHash) {
        material.alphaHash = alphaHash
        material.needsUpdate = true
    }
    const u = material.uniforms
    u.alphaTest.value = alphaTest // three sets it only for its own materials
    u.opacity.value = s?.opacity ?? 1
    u.map.value = map
    u.alphaMap.value = alphaMap
    // as three's refreshTransformUniform (WebGLMaterials)
    for (const [texture, transform] of [[map, u.mapTransform], [alphaMap, u.alphaMapTransform]] as const) {
        if (!texture) continue
        if (texture.matrixAutoUpdate) texture.updateMatrix()
        ;(transform.value as Matrix3).copy(texture.matrix)
    }
    // three compiles the map chunks only for a material with its own map and alphaMap, so they are defined here, with
    // the uv set of each texture (Texture.channel, as getChannel in WebGLPrograms)
    const channel = (t: Texture | null) => t ? t.channel || 0 : -1
    const uv = (t: Texture | null) => t ? channel(t) > 0 ? 'uv' + channel(t) : 'uv' : undefined
    const uses = (c: number) => channel(map) === c || channel(alphaMap) === c ? '' : undefined
    setDefines(material, {
        ['USE_MAP']: map ? '' : undefined,
        ['MAP_UV']: uv(map),
        ['USE_ALPHAMAP']: alphaMap ? '' : undefined,
        ['ALPHAMAP_UV']: uv(alphaMap),
        // an inverted alpha map (userData.inverseAlphaMap, as PhysicalMaterial) cuts the same pixels
        ['INVERSE_ALPHAMAP']: alphaMap && s?.userData.inverseAlphaMap ? '1' : undefined,
        ['USE_UV1']: uses(1),
        ['USE_UV2']: uses(2),
        ['USE_UV3']: uses(3),
    })
}

/**
 * The uniforms of the displacement of a shared override material ({@link compileDisplacement}, {@link copyDisplacement}).
 */
export function displacementUniforms() {
    return {
        displacementMap: {value: null as Texture | null},
        displacementScale: {value: 1},
        displacementBias: {value: 0},
        displacementMapTransform: {value: new Matrix3()},
    }
}

/**
 * Compiles the displacement map into a shared override `material` when a material drawn (`draws`) in the render of
 * `objects` has one (the objects without one are drawn with a scale of 0, {@link copyDisplacement}), so the program is
 * not switched per object. Its uv is `uv` (texture channel 0), as in the G-buffer's material. `material` needs
 * {@link displacementUniforms}, and displacementmap_pars_vertex, uv_pars_vertex, uv_vertex and displacementmap_vertex
 * (after skinning_vertex) in its vertex shader. Call it before the render.
 */
export function compileDisplacement(material: ShaderMaterial, objects: Iterable<Object3D>, draws: (material: Material | undefined) => boolean): void {
    let displaced = false
    for (const object of objects) {
        const m = (object as any).material as Material | Material[] | undefined
        if ((Array.isArray(m) ? m : [m]).some(mat => draws(mat) && (mat as any).displacementMap)) {
            displaced = true
            break
        }
    }
    if (displaced === (material.defines.USE_DISPLACEMENTMAP !== undefined)) return
    if (displaced) {
        material.defines.USE_DISPLACEMENTMAP = ''
        material.defines.DISPLACEMENTMAP_UV = 'uv'
    } else {
        delete material.defines.USE_DISPLACEMENTMAP
        delete material.defines.DISPLACEMENTMAP_UV
    }
    material.needsUpdate = true
}

/**
 * Gives a shared override `material` the displacement map of `source` (the material of the object for this draw), or
 * a scale of 0 without one ({@link compileDisplacement}). Call it in the override's onBeforeRender.
 */
export function copyDisplacement(material: ShaderMaterial, source: Material | undefined): void {
    const s = source as (Material & {displacementMap?: Texture | null, displacementScale?: number, displacementBias?: number}) | undefined
    const map = s?.displacementMap ?? null
    const u = material.uniforms
    u.displacementMap.value = map
    u.displacementScale.value = map ? s!.displacementScale ?? 1 : 0
    u.displacementBias.value = map ? s!.displacementBias ?? 0 : 0
    if (map) {
        // as three's refreshTransformUniform (WebGLMaterials)
        if (map.matrixAutoUpdate) map.updateMatrix()
        ;(u.displacementMapTransform.value as Matrix3).copy(map.matrix)
    }
}

/**
 * Gives a shared override `material` the `flatShading` of `source` (the material of the object for this draw): three
 * compiles FLAT_SHADED for it, and the override's fragment shader takes the face normal then, as three's
 * normal_fragment_begin ({@link flatFaceNormal}). Call it in the override's onBeforeRender.
 */
export function copyFlatShading(material: Material, source: Material | undefined): void {
    const flat = (source as Material & {flatShading?: boolean} | undefined)?.flatShading === true
    if ((material as Material & {flatShading?: boolean}).flatShading === flat) return
    ;(material as Material & {flatShading?: boolean}).flatShading = flat
    material.needsUpdate = true
}

/**
 * GLSL: the outward face normal (view space) of the fragment from its view position, with FLAT_SHADED
 * ({@link copyFlatShading}). As three's normal_fragment_begin, the cross product of the derivatives faces the camera:
 * a back face faces away from it outward. three draws a BackSide material with the front face flipped (FLIP_SIDED), so
 * gl_FrontFacing is true on the back faces there.
 */
export const flatFaceNormal = glsl`
    vec3 transmissionFlatNormal(const in vec3 viewPosition) {
        vec3 n = normalize(cross(dFdx(viewPosition), dFdy(viewPosition)));
        #ifdef FLIP_SIDED
        return gl_FrontFacing ? -n : n;
        #else
        return gl_FrontFacing ? n : -n;
        #endif
    }
`

// Sets the defines of `material` (undefined removes one) and recompiles it when one changed.
function setDefines(material: ShaderMaterial, defines: Record<string, string | undefined>): void {
    let changed = false
    for (const [key, value] of Object.entries(defines)) {
        if (material.defines[key] === value) continue
        if (value === undefined) delete material.defines[key]
        else material.defines[key] = value
        changed = true
    }
    if (changed) material.needsUpdate = true
}

/**
 * The override material of {@link TransmissionBackfacePass}: back faces only, the outward view normal (octahedral),
 * the view z and the object's id. Skinning, morph targets, batching, clipping planes and the displacement map of the
 * object's material as three's MeshNormalMaterial (meshnormal.glsl.js), and the local clipping planes, the alpha cut and
 * the flat shading of the object's material ({@link copyLocalClipping}, {@link copyAlphaCut}, {@link copyFlatShading}); a group of a multi-material mesh whose material
 * is not drawn in the pass is collapsed.
 */
export class TransmissionBackfaceMaterial extends ShaderMaterial {
    constructor(private readonly _pass: TransmissionBackfacePass) {
        super({
            uniforms: {
                backfaceId: {value: 0},
                backfaceEnabled: {value: 1},
                ...displacementUniforms(),
                ...alphaCutUniforms(),
            },
            vertexShader: glsl`
                #include <common>
                #include <batching_pars_vertex>
                #include <uv_pars_vertex>
                #include <displacementmap_pars_vertex>
                #include <morphtarget_pars_vertex>
                #include <skinning_pars_vertex>
                #include <logdepthbuf_pars_vertex>
                #include <clipping_planes_pars_vertex>
                uniform float backfaceEnabled;
                varying vec3 vBackfaceNormal;
                varying float vBackfaceViewZ;
                #ifdef FLAT_SHADED
                varying vec3 vBackfaceViewPosition;
                #endif
                void main() {
                    #include <uv_vertex>
                    #include <batching_vertex>
                    #include <beginnormal_vertex>
                    #include <morphinstance_vertex>
                    #include <morphnormal_vertex>
                    #include <skinbase_vertex>
                    #include <skinnormal_vertex>
                    #include <defaultnormal_vertex>
                    #include <begin_vertex>
                    #include <morphtarget_vertex>
                    #include <skinning_vertex>
                    #include <displacementmap_vertex>
                    #include <project_vertex>
                    #include <logdepthbuf_vertex>
                    #include <clipping_planes_vertex>
                    // defaultnormal_vertex flips the normal for BackSide (FLIP_SIDED): the outward one is stored
                    #ifdef FLIP_SIDED
                    vBackfaceNormal = -transformedNormal;
                    #else
                    vBackfaceNormal = transformedNormal;
                    #endif
                    vBackfaceViewZ = mvPosition.z;
                    #ifdef FLAT_SHADED
                    vBackfaceViewPosition = mvPosition.xyz;
                    #endif
                    if (backfaceEnabled < 0.5) gl_Position = vec4(0., 0., 2., 1.); // outside the clip volume
                }
            `,
            fragmentShader: glsl`
                #include <common>
                #include <logdepthbuf_pars_fragment>
                #include <clipping_planes_pars_fragment>
                ${alphaCutParsFragment}
                uniform float backfaceId;
                varying vec3 vBackfaceNormal;
                varying float vBackfaceViewZ;
                #ifdef FLAT_SHADED
                varying vec3 vBackfaceViewPosition;
                ${flatFaceNormal}
                #endif
                // Octahedral encoding (Cigolle et al. 2014, JCGT 3(2), listing 1)
                vec2 backfaceOctEncode(const in vec3 v) {
                    vec2 p = v.xy / (abs(v.x) + abs(v.y) + abs(v.z));
                    return v.z <= 0. ? (1. - abs(p.yx)) * vec2(p.x >= 0. ? 1. : -1., p.y >= 0. ? 1. : -1.) : p;
                }
                void main() {
                    #include <clipping_planes_fragment>
                    ${alphaCutFragment}
                    #include <logdepthbuf_fragment>
                    #ifdef FLAT_SHADED
                    vec3 backfaceNormal = transmissionFlatNormal(vBackfaceViewPosition); // the face, as the material shades it
                    #else
                    vec3 backfaceNormal = normalize(vBackfaceNormal);
                    #endif
                    gl_FragColor = vec4(backfaceOctEncode(backfaceNormal), vBackfaceViewZ, backfaceId);
                }
            `,
            side: BackSide,
            blending: NoBlending,
            depthTest: true,
            depthWrite: true,
            clipping: true,
        })
    }

    /**
     * @internal for the pass, before a render: compiles the displacement in when a material drawn in the render of
     * `objects` has a displacement map (the objects without one are drawn with a scale of 0), so the shared program is
     * not switched per object. Its uv is `uv` (texture channel 0), as in the G-buffer's depth-normal material.
     */
    updateDisplacement(objects: Iterable<Object3D>): void {
        compileDisplacement(this, objects, m => this._pass.drawsMaterial(m))
    }

    // Called by three for each object (and group) drawn with this override material.
    onBeforeRender(renderer: WebGLRenderer, _scene: Scene, _camera: Camera, _geometry: BufferGeometry, object: Object3D, group: Group) {
        const material = (object as any).material as Material | Material[] | undefined
        const groupMaterial = Array.isArray(material) ? material[(group as any)?.materialIndex ?? 0] : material
        copyLocalClipping(this, groupMaterial, renderer)
        copyAlphaCut(this, groupMaterial)
        copyFlatShading(this, groupMaterial)
        const id = this._pass.idOf(object)
        this.uniforms.backfaceId.value = id
        // only the objects the pass collected (id > 0): another object on its layer, which the camera's own layers
        // exclude, is drawn too, and would hide their back faces
        this.uniforms.backfaceEnabled.value = id > 0 && this._pass.drawsMaterial(groupMaterial) ? 1 : 0
        copyDisplacement(this, groupMaterial)
        this.uniformsNeedUpdate = true
    }
}
