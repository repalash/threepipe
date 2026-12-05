import {
    BufferGeometry,
    Camera,
    Group,
    Material,
    MeshDepthMaterial,
    MeshDistanceMaterial,
    NoBlending,
    Object3D,
    Points,
    Raycaster,
    RGBADepthPacking,
    Scene,
    Vector3,
    Vector4,
    WebGLRenderer,
} from 'three'
import type {IObject3D} from '../core'
import {
    PointsMaterial2,
    pointsShapeFragmentGLSL,
    PointsSizeUniforms,
    pointsSizeVertexGLSL,
    pointsSizeVertexParsGLSL,
} from '../core/material/PointsMaterial2'
import {GBufferMaterial} from '../plugins/pipeline/GBufferMaterial'
import {shaderReplaceString} from './shader-helpers'

/**
 * The size and shape defines of the material of a Points object: a {@link PointsMaterial2}'s own, or for a plain
 * three.js `PointsMaterial` the ones of three.js' points shader (attenuated or pixels, square, and no object scale).
 */
export function pointsDefinesOf(material: Material | undefined): Record<string, number> {
    const m = material as any
    if (m?.isPointsMaterial2) return {POINTS_SIZE_MODE: m.defines.POINTS_SIZE_MODE, POINTS_SHAPE: m.defines.POINTS_SHAPE}
    return {POINTS_SIZE_MODE: m?.sizeAttenuation === false ? 0 : 2, POINTS_SHAPE: 0, POINTS_NO_OBJECT_SCALE: 1}
}

const tempViewport = new Vector4()

/** For {@link pointsSpriteUvGLSL}: the texture transforms, which three.js declares only in the vertex shader */
const pointsSpriteUvParsGLSL = /* glsl */`
#if POINTS_SPRITE_UV == 1
    #ifdef USE_MAP
        uniform mat3 mapTransform;
    #endif
    #ifdef USE_ALPHAMAP
        uniform mat3 alphaMapTransform;
    #endif
#endif
`
/**
 * The texture coordinates of map and alphaMap across each point, as three.js' points shader has them
 * (map_particle_fragment), in place of the mesh UVs of the GBuffer shader, so a sprite's alpha cuts the same pixels
 */
const pointsSpriteUvGLSL = /* glsl */`
#if POINTS_SPRITE_UV == 1
    #ifdef USE_MAP
        vec2 pointsSpriteMapUv = ( mapTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1.0 ) ).xy;
        #define vMapUv pointsSpriteMapUv
    #endif
    #ifdef USE_ALPHAMAP
        vec2 pointsSpriteAlphaMapUv = ( alphaMapTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1.0 ) ).xy;
        #define vAlphaMapUv pointsSpriteAlphaMapUv
    #endif
#endif
`

/**
 * A GBuffer material that draws a Points object as its material does: the same point size (mode, object scale, pixel
 * limits) and shape, so the depth, normal and flags have the points as they are drawn. Like the GBuffer material of fat
 * lines, one for each object, as the size mode and shape are defines. A point without a `normal` attribute faces the
 * camera. Set as the object's `customGBufferMaterial` (iObjectCommons does it for Points).
 */
export function createPointsGBufferMaterial(object: Points & IObject3D, material: GBufferMaterial = new GBufferMaterial(true, {
    blending: NoBlending, transparent: false,
})) {
    const uniforms: PointsSizeUniforms & {size: {value: number}} = {
        size: {value: 1},
        pointsMinPixelSize: {value: 2},
        pointsMaxPixelSize: {value: 50},
        pointsPixelRatio: {value: 1},
        pointsHalfHeight: {value: 1},
    }
    // the own material of the points, also when another one is set as forcedOverrideMaterial (ViewOverridesPlugin)
    const pointsMaterial = () => {
        const m = (Array.isArray(object.material) ? object.material[0] : object.material) as Material & {isPointsMaterial?: boolean}
        if (m?.isPointsMaterial) return m as PointsMaterial2
        const c = object.currentMaterial as any
        return (Array.isArray(c) ? c[0] : c)?.isPointsMaterial ? (Array.isArray(c) ? c[0] : c) as PointsMaterial2 : undefined
    }
    const defines = () => ({
        ...pointsDefinesOf(pointsMaterial()),
        POINTS_FACING_NORMAL: object.geometry?.hasAttribute('normal') ? 0 : 1,
        // without a uv attribute, three.js samples map and alphaMap across each point (map_particle_fragment)
        POINTS_SPRITE_UV: object.geometry?.hasAttribute('uv') ? 0 : 1,
    })

    // the material's own onBeforeCompile runs after (it processes the #glMarker lines this code is placed by)
    const onBeforeCompile = material.onBeforeCompile.bind(material)
    material.onBeforeCompile = (shader, renderer) => {
        if ((shader as any).__modified) return onBeforeCompile(shader, renderer)
        ;(shader as any).__modified = true
        Object.assign(shader.defines ??= {}, defines())
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', 'uniform float size;\n' + pointsSizeVertexParsGLSL, {prepend: true})
        shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', pointsSizeVertexGLSL, {append: true})
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'void main()', pointsSpriteUvParsGLSL, {prepend: true})
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker mainStart', pointsShapeFragmentGLSL + pointsSpriteUvGLSL, {append: true})
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker beforeOutput',
            '\n#if POINTS_FACING_NORMAL == 1\n    normal = vec3( 0.0, 0.0, 1.0 );\n#endif\n', {prepend: true})
        onBeforeCompile(shader, renderer)
    }
    // a new program when the size mode, the shape or the normal of the points change
    const cacheKey = material.customProgramCacheKey.bind(material)
    material.customProgramCacheKey = () => cacheKey() + JSON.stringify(defines())

    const onBeforeRender = material.onBeforeRender.bind(material)
    material.onBeforeRender = (renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, obj: Object3D, group: Group) => {
        onBeforeRender(renderer, scene, camera, geometry, obj, group)
        const m = pointsMaterial()
        if (!m) return
        // as three.js sets them for its points shader (refreshUniformsPoints)
        const pixelRatio = renderer.getPixelRatio()
        uniforms.size.value = m.size * pixelRatio
        uniforms.pointsPixelRatio.value = pixelRatio
        uniforms.pointsHalfHeight.value = renderer.getCurrentViewport(tempViewport).w / 2
        uniforms.pointsMinPixelSize.value = m.pointsUniforms?.pointsMinPixelSize.value ?? 0
        uniforms.pointsMaxPixelSize.value = m.pointsUniforms?.pointsMaxPixelSize.value ?? 1e6
    }
    return material
}

const _center = new Vector3()
const _scale = new Vector3()
const _camera = new Vector3()

/**
 * The picking radius of a Points object with a {@link PointsMaterial2}, in world units, for
 * `raycaster.params.Points.threshold`: half the size of its points as they are drawn. In the `'world'` mode it's half
 * the size (with the object's scale); in the `'pixels'` and `'attenuated'` modes the size on screen is turned into world
 * units at the depth of the cloud in front of the camera (its bounding sphere's centre); all modes keep the material's pixel limits. Needs
 * the raycaster's camera (`setFromCamera`) and a render of the material (its `lastViewHeight`) for the pixel sizes;
 * returns `undefined` for other materials (three.js' threshold stays).
 */
export function pointsRaycastThreshold(points: Points, raycaster: Raycaster): number | undefined {
    const m = (Array.isArray(points.material) ? points.material[0] : points.material) as PointsMaterial2 | undefined
    if (!m?.isPointsMaterial2) return undefined
    points.getWorldScale(_scale)
    const objectScale = (Math.abs(_scale.x) + Math.abs(_scale.y) + Math.abs(_scale.z)) / 3
    const camera = raycaster.camera as Camera & {isPerspectiveCamera?: boolean} | undefined
    const height = m.lastViewHeight
    if (!camera || !height) return m.sizeMode === 'world' ? m.size * objectScale / 2 : undefined
    const geometry = points.geometry
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    _center.copy(geometry.boundingSphere!.center).applyMatrix4(points.matrixWorld)
    const perspective = camera.projectionMatrix.elements[11] === -1
    // the depth in front of the camera, as the shader divides by (-mvPosition.z), not the distance: off the axis of the
    // view the distance is longer
    const distance = Math.max(1e-6, -_camera.copy(_center).applyMatrix4(camera.matrixWorldInverse).z)
    const projection = camera.projectionMatrix.elements[5] // as in pointsSizeVertexGLSL
    // world units per CSS pixel at that distance
    const worldPerPixel = perspective ? 2 * distance / (projection * height) : 2 / (projection * height)
    let pixels: number
    if (m.sizeMode === 'world') pixels = m.size * objectScale / worldPerPixel
    else if (m.sizeMode === 'attenuated') pixels = perspective ? m.size * objectScale * height / 2 / distance : m.size * objectScale
    else pixels = m.size
    if (m.sizeMode !== 'pixels') pixels = Math.min(Math.max(pixels, m.minPixelSize), m.maxPixelSize)
    return pixels / 2 * worldPerPixel
}

/**
 * The own material of a Points object: `material`, or `currentMaterial` when another one is set as its
 * `forcedOverrideMaterial` (GBufferRenderPass, ViewOverridesPlugin). `undefined` when it isn't a points material.
 */
export function ownPointsMaterial(object: Object3D): (Material & {isPointsMaterial: true}) | undefined {
    const first = (m: any) => Array.isArray(m) ? m[0] : m
    const m = first((object as IObject3D).material)
    if (m?.isPointsMaterial) return m
    const c = first((object as IObject3D).currentMaterial)
    return c?.isPointsMaterial ? c : undefined
}

const _viewport = new Vector4()

/** Puts code at the start of `main()` (three.js' shaders don't all write `void main() {` the same way) */
function afterMainStart(source: string, code: string) {
    const match = /void\s+main\s*\(\s*(void)?\s*\)\s*\{/.exec(source)
    if (!match) {
        console.warn('PointsDrawState: no main() in the shader')
        return source
    }
    const end = match.index + match[0].length
    return source.slice(0, end) + '\n' + code + '\n' + source.slice(end)
}

/**
 * The point size and shape code for a material that draws Points objects it wasn't made for: the override materials
 * that draw every object (depth and normal buffers, the views of ViewOverridesPlugin) and the shadow materials of a
 * Points object. three.js' mesh materials draw a Points object with 1 px square points: their shaders don't set
 * `gl_PointSize`. Call {@link update} for each object before it's drawn (onBeforeRender, onBeforeShadow), add {@link key}
 * to the material's `customProgramCacheKey` and set `needsUpdate` when update returns true, and call {@link patch} in its
 * `onBeforeCompile`. For an object that isn't a Points object the key is '' and the shader stays as it is.
 */
export class PointsDrawState {
    /** The defines of the points being drawn, as a string; '' for other objects */
    key = ''
    private _defines: Record<string, number> = {}
    readonly uniforms: PointsSizeUniforms & {size: {value: number}} = {
        size: {value: 1},
        pointsMinPixelSize: {value: 2},
        pointsMaxPixelSize: {value: 50},
        pointsPixelRatio: {value: 1},
        pointsHalfHeight: {value: 1},
    }

    /**
     * @param facingNormal - for a normal material: points without a `normal` attribute get a normal that faces the camera
     */
    constructor(readonly facingNormal = false) {}

    /**
     * Sets the defines and uniforms for this object. Returns true when the key (the program) changed.
     * @param viewportHeight - the height of the viewport being drawn into, in its pixels; by default
     * `renderer.getCurrentViewport()` (the shadow pass sets the faces of a point light's shadow atlas directly in the GL
     * state, see onBeforeShadow)
     * @param pixelRatio - the pixel ratio of the sizes in pixels; by default the renderer's. 1 for a shadow map, whose
     * pixels aren't the canvas'
     */
    update(object: Object3D, renderer: WebGLRenderer, viewportHeight?: number, pixelRatio?: number): boolean {
        const m = (object as Points).isPoints ? ownPointsMaterial(object) as PointsMaterial2 | undefined : undefined
        const last = this.key
        if (!m) {
            this.key = ''
            return last !== ''
        }
        this._defines = pointsDefinesOf(m)
        if (this.facingNormal) this._defines.POINTS_FACING_NORMAL = (object as Points).geometry?.hasAttribute('normal') ? 0 : 1
        this.key = 'points' + JSON.stringify(this._defines)
        // as three.js sets them for its points shader, and the viewport of the target (see PointsSizeUniforms); read only
        // for points (the override materials draw every object)
        pixelRatio ??= renderer.getPixelRatio()
        const u = this.uniforms
        u.size.value = (m as any).size * pixelRatio
        u.pointsPixelRatio.value = pixelRatio
        u.pointsHalfHeight.value = (viewportHeight ?? renderer.getCurrentViewport(_viewport).w) / 2
        u.pointsMinPixelSize.value = m.pointsUniforms?.pointsMinPixelSize.value ?? 0
        u.pointsMaxPixelSize.value = m.pointsUniforms?.pointsMaxPixelSize.value ?? 1e6
        return this.key !== last
    }

    /** Adds the size and shape code for the points of the last {@link update} to a shader (in onBeforeCompile) */
    patch(shader: {vertexShader: string, fragmentShader: string, uniforms: Record<string, any>, defines?: Record<string, any>}) {
        if (!this.key) return
        Object.assign(shader.defines ??= {}, this._defines)
        Object.assign(shader.uniforms, this.uniforms)
        shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', '\nuniform float size;\n' + pointsSizeVertexParsGLSL, {prepend: true})
        shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', pointsSizeVertexGLSL, {append: true})
        shader.fragmentShader = afterMainStart(shader.fragmentShader, pointsShapeFragmentGLSL)
        if (this.facingNormal) shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <normal_fragment_maps>',
            '\n#if POINTS_FACING_NORMAL == 1\n    normal = vec3( 0.0, 0.0, 1.0 );\n#endif\n', {append: true})
    }
}

/**
 * The shadow materials of a Points object, with its point size and shape: `customDepthMaterial` and
 * `customDistanceMaterial` (point lights). DepthBufferPlugin doesn't use them: its override material sizes the points
 * in its own depth packing (MeshDepthMaterialOverride, PointsDrawState). three.js' own draw the points 1 px big. The
 * uniforms are set in the object's `onBeforeShadow` (the shadow pass doesn't call the material's onBeforeRender) and in
 * onBeforeRender (the depth pass).
 */
export function createPointsShadowMaterial<T extends MeshDepthMaterial | MeshDistanceMaterial>(material: T): T & {pointsState: PointsDrawState} {
    const state = new PointsDrawState()
    const m = material as T & {pointsState: PointsDrawState}
    m.pointsState = state
    const onBeforeCompile = m.onBeforeCompile.bind(m)
    m.onBeforeCompile = (shader, renderer) => {
        onBeforeCompile(shader, renderer)
        state.patch(shader)
    }
    const cacheKey = m.customProgramCacheKey.bind(m)
    m.customProgramCacheKey = () => cacheKey() + state.key
    const onBeforeRender = m.onBeforeRender.bind(m)
    m.onBeforeRender = (renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, obj: Object3D, group: Group) => {
        onBeforeRender(renderer, scene, camera, geometry, obj, group)
        if (state.update(obj, renderer)) m.needsUpdate = true
    }
    return m
}

/** {@link createPointsShadowMaterial} with a MeshDepthMaterial in RGBA packing, as three.js' shadow maps need */
export function createPointsDepthMaterial() {
    return createPointsShadowMaterial(new MeshDepthMaterial({depthPacking: RGBADepthPacking, blending: NoBlending, transparent: false}))
}

/** {@link createPointsShadowMaterial} with a MeshDistanceMaterial, for the shadows of point lights */
export function createPointsDistanceMaterial() {
    return createPointsShadowMaterial(new MeshDistanceMaterial())
}

