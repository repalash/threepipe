import {
    AViewerPluginSync,
    BufferAttribute,
    type BufferGeometry,
    Color,
    DataTexture,
    DoubleSide,
    FloatType,
    type IMaterial,
    type IObject3D,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    type IWebGLRenderer,
    type MaterialExtension,
    type Mesh,
    MathUtils,
    Mesh2,
    NearestFilter,
    type PerspectiveCamera,
    PhysicalMaterial,
    RenderManager,
    RGBAFormat,
    serialize,
    ShaderMaterial,
    shaderReplaceString,
    Sphere,
    ThreeViewer,
    uiFolderContainer,
    type UiObjectConfig,
    uiToggle,
    Vector2,
    Vector3,
    Vector4,
    type WebGLRenderer,
} from 'threepipe'
import {HairFollow} from './HairFollow'
import {finish, type Steps} from '../utils/steps'
import {hairMaterialGLTFExtension, hairStrandsGLTFExtension, restoreHair} from './hairGLTFExtension'
import {strandsOf} from './strandsOf'
import {hairTufts} from './hairTufts'
import {createHairGBufferMaterial, createHairShadowMaterial, type HairUniforms} from './hairDepth'
import vertPars from './shaders/hair.vert.pars.glsl'
import vertMain from './shaders/hair.vert.glsl'
import fragPars from './shaders/hair.frag.pars.glsl'
import hash from './shaders/hairHash.glsl'
import brdf from './shaders/hair.brdf.glsl'

/** Strands of hair: every strand is a line of points, one after the other in {@link points}. */
export interface HairStrands {
    /** x, y, z of each point */
    points: Float32Array
    /** Number of points of each strand, 2 or more */
    counts: ArrayLike<number>
    /** Radius of each strand, in the unit of the points */
    radius: ArrayLike<number>
    /** Width along the strand for each point, 0 to 1. Default: a thin tip */
    taper?: ArrayLike<number>
    /**
     * Two numbers for each strand: eumelanin (0.3 blond, 1.3 brown, 8 black) and pheomelanin (red). Negative pheomelanin
     * is a pigment without colour, for hair that turns grey.
     */
    pigment?: ArrayLike<number>
    /** The triangle of the mesh that each strand grows on, for {@link HairPlugin.Follow}. `growHair()` sets it */
    triangles?: ArrayLike<number>
}

export interface HairSettings {
    /** Roughness along the strand: how long the highlight is */
    roughness?: number
    /** Light that goes from strand to strand: blond and white hair needs more */
    scatter?: number
    /** Strength of the highlights */
    specular?: number
    /** Strands thinner than this many pixels are drawn fewer and wider */
    minWidth?: number
    /** The same while something moves, for speed: a still image goes back to {@link minWidth} */
    movingMinWidth?: number
    /** Fine hair of the face: strands thinner than this many pixels fade out, and cost nothing from further away. 0: they never do */
    fade?: number
    /** Multiplies the radius */
    width?: number
    /** How much of the light the coat of hair keeps from the roots: 0 for single hairs, 1 for short hair, 3 for thick hair */
    depth?: number
    /** How much strands that grow together shine as one, with dark gaps to the next ones: 0 for hair that is washed and combed, 1 for thick short hair */
    tufts?: number
    /** Colour of what the hair grows on. Light from there warms the hair, most of all grey hair. Black for hair on nothing */
    underColor?: string | number
}

export const HAIR_DEFAULTS: Required<HairSettings> = {roughness: 0.35, scatter: 0.6, specular: 1, minWidth: 0.3, movingMinWidth: 0.6, fade: 0, width: 1, depth: 1, tufts: 0.7, underColor: '#c98f78'}

const HAIR_WIDTH = 2048
/** Smallest share of the strands that is drawn, as in hair.vert.glsl */
const MIN_SHARE = 0.12
const LOD_STEPS = 64
/** Share of the strands that cast shadows, each as much wider */
const SHADOW_SHARE = 1 / 6
/** The part of those that shadows of area lights draw while something moves, as much wider: the frames after it average */
const MOVING_SHADOW_SHARE = 1 / 4

/** One instance for each piece between two points; the points and the strands are in textures. */
export function createHairGeometry(strands: HairStrands): InstancedBufferGeometry { return finish(createHairGeometrySteps(strands)) }

/** {@link createHairGeometry} in small pieces */
export function *createHairGeometrySteps(strands: HairStrands): Steps<InstancedBufferGeometry> {
    const {points, radius, taper, pigment} = strands
    const n = strands.counts.length, total = points.length / 3
    const tex = (count: number) => {
        const height = Math.max(1, Math.ceil(count / HAIR_WIDTH))
        const t = new DataTexture(new Float32Array(HAIR_WIDTH * height * 4), HAIR_WIDTH, height, RGBAFormat, FloatType)
        t.minFilter = t.magFilter = NearestFilter
        t.needsUpdate = true
        return t
    }
    const P = tex(total), S = tex(n), p = P.image.data as unknown as Float32Array, s = S.image.data as unknown as Float32Array
    // in a random order, so the first strands can stand for all of them (the shadows draw only those)
    const share = new Float32Array(n), key = new Float64Array(n), order = new Uint32Array(n), start = new Uint32Array(n)
    let seed = 1, segments = 0, row = n ? strands.counts[0] : 0
    for (let i = 0, first = 0; i < n; i++) {
        seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6d2b79f5 | 0
        share[i] = ((seed ^ seed >>> 14) >>> 0) / 4294967296
        key[i] = Math.floor(share[i] * 2 ** 24) * 2 ** 28 + i
        start[i] = first
        first += strands.counts[i]
        segments += strands.counts[i] - 1
        if (strands.counts[i] !== row) row = 0
    }
    if (row < 2) row = 0
    const tufts = yield* hairTufts(strands)
    yield
    key.sort()
    yield
    for (let at = 0; at < n; at++) order[at] = key[at] % 2 ** 28
    const counts = new Uint16Array(n), triangles = strands.triangles ? new Uint32Array(n) : undefined
    // when all strands have as many points, the shader finds those of a piece itself
    const segment = new Float32Array(row ? 0 : 2 * segments), along = new Float32Array(row ? 0 : 2 * segments)
    // pieces of the strands with a random number up to 0/64, 1/64, … 64/64
    const upTo = new Uint32Array(LOD_STEPS + 1), shadowStrands = Math.ceil(n * SHADOW_SHARE)
    let k = 0, first = 0, shadowSegments = segments, maxRadius = 0
    let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity
    for (let at = 0; at < n; at++) {
        if (at % 4096 === 4095) yield
        const i = order[at], c = strands.counts[i]
        for (let j = 0; j < c; j++) {
            const from = start[i] + j, o = 4 * (first + j), t = c > 1 ? j / (c - 1) : 0
            // the first and the last point of a strand have their width with a minus: no neighbour there
            const w = Math.max(1e-3, taper ? taper[from] : 1 - 0.8 * t * t), x = points[3 * from], y = points[3 * from + 1], z = points[3 * from + 2]
            p[o] = x
            p[o + 1] = y
            p[o + 2] = z
            p[o + 3] = j === 0 || j === c - 1 ? -w : w
            if (x < ax) ax = x
            if (y < ay) ay = y
            if (z < az) az = z
            if (x > bx) bx = x
            if (y > by) by = y
            if (z > bz) bz = z
        }
        s[4 * at] = radius[i]
        s[4 * at + 1] = pigment ? pigment[2 * i] : 1.3
        s[4 * at + 2] = pigment ? pigment[2 * i + 1] : 0
        s[4 * at + 3] = tufts[i] + Math.min(share[i], 0.9999)
        counts[at] = c
        if (triangles) triangles[at] = strands.triangles![i]
        maxRadius = Math.max(maxRadius, radius[i])
        if (!row) {
            for (let j = 0; j < c - 1; j++) {
                segment[2 * (k + j)] = first + j
                segment[2 * (k + j) + 1] = at
                along[2 * (k + j)] = j / (c - 1)
                along[2 * (k + j) + 1] = (j + 1) / (c - 1)
            }
        }
        k += c - 1
        first += c
        if (at + 1 === shadowStrands) shadowSegments = k
        upTo[Math.min(LOD_STEPS, Math.ceil(share[i] * LOD_STEPS))] = k
    }
    for (let i = 1; i <= LOD_STEPS; i++) upTo[i] = Math.max(upTo[i], upTo[i - 1])
    const g = new InstancedBufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0]), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(12).fill(0).map((_, i) => i % 3 === 2 ? 1 : 0), 3))
    g.setIndex([0, 1, 2, 1, 3, 2])
    // one value for all instances says that they follow from their number
    if (row) g.setAttribute('hairSegment', new InstancedBufferAttribute(new Float32Array([-row, 0]), 2, false, Math.max(1, segments)))
    else {
        g.setAttribute('hairSegment', new InstancedBufferAttribute(segment, 2))
        g.setAttribute('uv', new InstancedBufferAttribute(along, 2))
    }
    g.instanceCount = segments
    const max = new Vector3(bx, by, bz), center = new Vector3(ax, ay, az).add(max).multiplyScalar(0.5)
    g.boundingSphere = n ? new Sphere(center, center.distanceTo(max)) : new Sphere()
    g.userData.__areaShadowPoints = P
    g.userData.__hair = {points: P, strands: S, count: n, counts, triangles, order, row, upTo, maxRadius, shadowSegments, shadowWidth: segments / Math.max(1, shadowSegments)}
    g.addEventListener('dispose', () => {
        P.dispose()
        S.dispose()
    })
    return g
}

/**
 * Hair Plugin
 *
 * Draws hair strand by strand: ribbons that face the camera, with the exact share of each pixel that a strand covers. Lit by
 * the lights, shadows and environment of the scene with a model of light in a hair (reflection, light through the strand,
 * and light reflected inside it), coloured by pigment.
 *
 * Make a hair object with {@link createHair}. Thin strands are drawn with a random test for each pixel, which a still image
 * (ProgressivePlugin) or TemporalAAPlugin averages.
 * @category Plugins
 */
@uiFolderContainer('Hair')
export class HairPlugin extends AViewerPluginSync {
    static readonly PluginType = 'HairPlugin'

    @uiToggle('Enabled', (that: HairPlugin) => ({onChange: that.setDirty}))
    @serialize() enabled = true

    private _uniforms = {
        hairPoints: {value: null as any},
        hairStrands: {value: null as any},
        hairView: {value: new Vector4(1080, 0.5, 1, 0)},
        hairLook: {value: new Vector3()},
        hairFrame: {value: 0},
        hairDepth: {value: 1},
        hairTufts: {value: 0},
        hairUnder: {value: new Color()},
        hairMean: {value: new Vector3()},
    }

    /** A mesh of hair strands, or of a geometry from {@link createHairGeometry}. Add it to the head that it grows on, with the points in the space of the head. */
    static CreateHair(strands: HairStrands | InstancedBufferGeometry, settings: HairSettings = {}, material = new PhysicalMaterial({name: 'hair', roughness: 0.5})): Mesh2 {
        material.userData._hair = {...HAIR_DEFAULTS, ...settings}
        // where a vertex of the strands reads its shadow of area lights
        material.userData.__areaShadowPoint = 'ivec2( ( hairP + hairEnd ) % textureSize( hairPoints, 0 ).x, ( hairP + hairEnd ) / textureSize( hairPoints, 0 ).x )'
        material.userData.__areaShadowPointNeeds = 'vec4 hairPoint('
        const mesh = new Mesh2(((strands as InstancedBufferGeometry).isBufferGeometry ? strands : createHairGeometry(strands as HairStrands)) as any, material as any) as any as Mesh2
        mesh.name = 'hair'
        mesh.receiveShadow = true
        // hair without a strand has no place either
        mesh.castShadow = (mesh.geometry.userData.__hair?.count ?? 1) > 0
        mesh.frustumCulled = false
        mesh.userData.__areaShadowMaterial = createHairDepthMaterial(mesh.geometry as any, material)
        const shadow = new InstancedBufferGeometry(), all = mesh.geometry as any as InstancedBufferGeometry
        for (const name in all.attributes) shadow.setAttribute(name, all.attributes[name])
        shadow.setIndex(all.index)
        shadow.boundingSphere = all.boundingSphere
        shadow.instanceCount = all.userData.__hair.shadowSegments
        mesh.userData.__areaShadowGeometry = shadow
        all.addEventListener('dispose', () => shadow.dispose())
        material.addEventListener('dispose', () => mesh.userData.__areaShadowMaterial.dispose())
        material.shadowSide = DoubleSide // three.js draws the back sides for shadows, a ribbon has none
        addDepthMaterials(mesh, material)
        return mesh
    }

    /**
     * Makes hair move with the mesh it grows on, when that has a skeleton or morph targets. The hair gets a child of the
     * mesh, and its strands need {@link HairStrands.triangles}. `shape`: the positions of the vertices that the strands were
     * made for, when the mesh has others now.
     */
    static Follow(hair: Mesh2, surface: Mesh, shape?: ConstructorParameters<typeof HairFollow>[3]) {
        const data = hair.geometry.userData.__hair
        if (hair.parent !== surface as any) surface.add(hair as any)
        HairPlugin.Unfollow(hair)
        const follow: HairFollow = data.follow = new HairFollow(surface, data.rest ??= data.points, data, shape)
        data.points = hair.geometry.userData.__areaShadowPoints = follow.target.texture
        data.restSphere = hair.geometry.boundingSphere?.clone()
        hair.geometry.addEventListener('dispose', data.unfollow = () => HairPlugin.Unfollow(hair))
        return follow
    }

    static Unfollow(hair: Mesh2) {
        const data = hair.geometry.userData.__hair
        if (!data.follow) return
        data.follow.dispose()
        hair.geometry.removeEventListener('dispose', data.unfollow)
        delete data.follow
        delete data.unfollow
        data.points = hair.geometry.userData.__areaShadowPoints = data.rest
        if (data.restSphere) hair.geometry.boundingSphere?.copy(data.restSphere)
    }

    /** The strands of a hair object, to save or change them. When it follows a mesh: at rest, on the shape that the mesh has now */
    static GetStrands(hair: Mesh2): HairStrands { return strandsOf(hair) }

    /** Gives strands another colour: eumelanin and pheomelanin (see {@link HairStrands.pigment}) for each strand */
    static SetPigment(hair: Mesh2, pigment: (strand: number) => [number, number]) {
        const {strands, count, order} = hair.geometry.userData.__hair, data = strands.image.data as Float32Array
        for (let i = 0; i < count; i++) data.set(pigment(order[i]), 4 * i + 1)
        strands.needsUpdate = true
        hair.geometry.userData.__hair.mean = undefined
    }

    private _isHair(material?: IMaterial | null) { return this.enabled && !!material?.userData._hair }

    /** The size of the picture in pixels; `shadow` for a depth map */
    static SetView(uniform: Vector4, height: number, settings: HairSettings, shadow = false) {
        uniform.set(height, settings.minWidth ?? HAIR_DEFAULTS.minWidth, settings.width ?? HAIR_DEFAULTS.width, shadow ? 1 : 0)
    }

    readonly materialExtension: MaterialExtension = {
        uuid: HairPlugin.PluginType,
        priority: 20, // in front of the shadows of area lights, which work on the light loop
        extraUniforms: {...this._uniforms},
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        computeCacheKey: material => this._isHair(material) ? 'hair' + (material.userData.__hairSolid ? 'Solid' : '') : '0',
        parsVertexSnippet: (_, material) => this._isHair(material) ? vertPars : '',
        shaderExtender: (shader, material) => {
            if (!this._isHair(material)) return
            const chunk = RenderManager.ShaderChunk
            let v = shader.vertexShader
            v = shaderReplaceString(v, '#include <begin_vertex>', vertMain)
            v = shaderReplaceString(v, '#include <morphtarget_vertex>', '')
            v = shaderReplaceString(v, '#include <skinning_vertex>', '')
            v = shaderReplaceString(v, '#include <displacementmap_vertex>', '')
            v = shaderReplaceString(v, '#include <project_vertex>', '')
            shader.vertexShader = v

            let f = shader.fragmentShader
            for (const name of ['lights_physical_pars_fragment', 'lights_fragment_begin', 'normal_fragment_begin'] as const) f = f.replace(`#include <${name}>`, chunk[name])
            f = shaderReplaceString(f, 'struct PhysicalMaterial {', '#define AREA_SHADOW_ALL_SIDES\n' + (material.userData.__hairSolid ? '#define HAIR_SOLID\n' : '') + hash + fragPars + brdf + '\n', {prepend: true})
            f = shaderReplaceString(f, 'vec3 geometryClearcoatNormal = vec3( 0.0 );', '\nhairStrand( geometryViewDir );\n', {append: true})
            // hair faces the eye: the normal of the middle of the strand
            f = shaderReplaceString(f, 'vec3 normal = normalize( vNormal );', 'vec3 hairV = normalize( vViewPosition ); vec3 normal = normalize( hairV - dot( hairV, vHairTangent ) * vHairTangent );')
            // a shader that can discard makes the GPU light all strands, also those behind others: only when it is needed
            if (!material.userData.__hairSolid) f = shaderReplaceString(f, '#include <clipping_planes_fragment>', `
                if (hairCoverage() <= hairHash(vec3(gl_FragCoord.xy, hairFrame + vHair.w))) discard;
            `, {append: true})
            const direct = (s: string) => `
                {${s}}
                return;
            `
            f = shaderReplaceString(f, 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
                direct('reflectedLight.directSpecular += directLight.color * hairScatter( directLight.direction, geometryViewDir, 0.02 );') + 'float dotNL = 0.;')
            f = shaderReplaceString(f, 'vec3 normal = geometryNormal;\n\t\tvec3 viewDir = geometryViewDir;', direct(`
                // the area light as four lights, or while something moves as two, along its longer side
                vec3 lightN = cross( rectAreaLight.halfWidth, rectAreaLight.halfHeight );
                float area = 4. * length( lightN );
                lightN = normalize( lightN );
                float d0 = length( rectAreaLight.position - geometryPosition );
                float size = 0.5 * sqrt( 0.5 * area / 3.1416 ) / d0;
                #ifdef HAIR_SOLID
                #define HAIR_LIGHTS 2
                vec3 lightSide = dot( rectAreaLight.halfWidth, rectAreaLight.halfWidth ) > dot( rectAreaLight.halfHeight, rectAreaLight.halfHeight ) ? rectAreaLight.halfWidth : rectAreaLight.halfHeight;
                #else
                #define HAIR_LIGHTS 4
                #endif
                for ( int k = 0; k < HAIR_LIGHTS; k ++ ) {
                    #ifdef HAIR_SOLID
                    vec3 q = rectAreaLight.position + ( float( k ) - 0.5 ) * lightSide - geometryPosition;
                    #else
                    vec3 q = rectAreaLight.position + ( float( k & 1 ) - 0.5 ) * rectAreaLight.halfWidth + ( float( k >> 1 ) - 0.5 ) * rectAreaLight.halfHeight - geometryPosition;
                    #endif
                    float d2 = dot( q, q ); vec3 l = q / sqrt( d2 );
                    float e = area / float( HAIR_LIGHTS ) * max( dot( lightN, l ), 0. ) / d2;
                    if ( e > 0. ) reflectedLight.directSpecular += rectAreaLight.color * e * hairScatter( l, geometryViewDir, size );
                }
            `) + 'vec3 normal = geometryNormal;\n\t\tvec3 viewDir = geometryViewDir;')
            f = shaderReplaceString(f, 'reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', 'reflectedLight.indirectDiffuse += hairAmbient( irradiance );')
            f = shaderReplaceString(f, 'reflectedLight.indirectSpecular += radiance * singleScattering;', 'reflectedLight.indirectDiffuse += hairAmbient( irradiance ); return;', {prepend: true})
            shader.fragmentShader = f
        },
        onObjectRender: (object, material, renderer) => {
            if (!this._isHair(material)) return
            const hair = (object as any).geometry.userData.__hair, s = material.userData._hair as HairSettings, u = this._uniforms
            const camera = this._viewer?.scene.renderCamera
            if (hair && camera) setStrands(u, object as any, s, camera as any, renderer as any)
            if (material.userData.__hairSolid) u.hairView.value.w = 2
            u.hairLook.value.set(s.roughness ?? HAIR_DEFAULTS.roughness, s.scatter ?? HAIR_DEFAULTS.scatter, s.specular ?? HAIR_DEFAULTS.specular)
            u.hairDepth.value = s.depth ?? HAIR_DEFAULTS.depth
            u.hairTufts.value = s.tufts ?? HAIR_DEFAULTS.tufts
            u.hairUnder.value.set(s.underColor ?? HAIR_DEFAULTS.underColor)
            u.hairFrame.value = now.frame
            if (hair) u.hairMean.value.copy(meanColor(hair))
            ;(renderer as IWebGLRenderer & {resetCurrentMaterial?: () => void}).resetCurrentMaterial?.()
        },
        getUiConfig: material => this._materialUi(material),
    }

    private _materialUi(material: IMaterial): UiObjectConfig {
        const state = () => material.userData._hair
        return {
            type: 'folder', label: 'Hair', hidden: () => !state(),
            onChange: (ev) => ev.config && material.setDirty?.(),
            children: ([['Roughness', 'roughness', 0.1, 1], ['Scatter', 'scatter', 0, 2], ['Highlights', 'specular', 0, 3], ['Depth', 'depth', 0, 4], ['Tufts', 'tufts', 0, 1], ['Width', 'width', 0.2, 3], ['Min width (px)', 'minWidth', 0, 2], ['Min width, moving', 'movingMinWidth', 0, 2]] as const)
                .map(([label, key, a, b]) => ({type: 'slider', label, bounds: [a, b], property: () => [state(), key]})),
        }
    }

    setDirty = (): void => {
        this.materialExtension.setDirty?.()
        this._viewer?.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
        for (const e of [hairMaterialGLTFExtension, hairStrandsGLTFExtension]) viewer.assetManager.registerGltfExtension(e)
        viewer.assetManager.exporter?.addEventListener('exportFile', this._exported)
        viewer.addEventListener('preRender', this._preRender)
    }

    private _exported = ({state}: {state: string}) => { if (state === 'error') restoreHair() }

    private _preRender = () => {
        const manager = this._viewer?.renderManager
        now.frame = (manager?.totalFrameCount ?? 0) % 1024
        now.moving = (manager?.frameCount ?? 0) < 2
        // one frame alone: strands as wide as they are, smoothed by MSAA, in place of random holes that average out
        now.solid = now.moving && !!manager?.msaa
        if (!manager || !this.enabled) return
        this._viewer!.scene.traverseVisible((o: any) => {
            // only the hair compiles again (both shaders are kept): others would tell the shadows that they changed
            if (o.isMesh && o.material?.userData?._hair && o.material.userData.__hairSolid !== now.solid) {
                o.material.userData.__hairSolid = now.solid
                o.material.needsUpdate = true
            }
            const follow = o.geometry?.userData.__hair?.follow as HairFollow | undefined
            // the shadows of area lights are drawn again when this changes
            if (follow) follow.update(manager.webglRenderer, o.geometry.boundingSphere)
            if (o.geometry?.userData.__hair) o.userData.__areaShadowVersion = `${follow?.version ?? 0} ${o.material?.userData?._hair?.width ?? HAIR_DEFAULTS.width}`
        })
    }

    onRemove(viewer: ThreeViewer) {
        viewer.removeEventListener('preRender', this._preRender)
        viewer.assetManager.exporter?.removeEventListener('exportFile', this._exported)
        for (const e of [hairMaterialGLTFExtension, hairStrandsGLTFExtension]) viewer.assetManager.unregisterGltfExtension(e.name)
        viewer.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        super.onRemove(viewer)
    }
}

/** Of the render that runs now: a number for the frame, whether something moves (not a still image yet), and whether strands are drawn without holes */
const now = {frame: 0, moving: true, solid: false}

/** Sets which strands are drawn, and how, for a view of a camera */
function setStrands(u: Pick<HairUniforms, 'hairPoints' | 'hairStrands' | 'hairView'>, mesh: Mesh, s: HairSettings, camera: PerspectiveCamera, renderer: WebGLRenderer) {
    const geometry = mesh.geometry as any as InstancedBufferGeometry, hair = geometry.userData.__hair
    const height = targetHeight(renderer)
    const minWidth = Math.max(s.minWidth ?? HAIR_DEFAULTS.minWidth, now.moving ? s.movingMinWidth ?? HAIR_DEFAULTS.movingMinWidth : 0)
    u.hairPoints.value = hair.points
    u.hairStrands.value = hair.strands
    let width = s.width ?? HAIR_DEFAULTS.width
    if (s.fade) width *= MathUtils.smoothstep(hairPixels(mesh, camera, height, 2 * hair.maxRadius * width), 0.35 * s.fade, s.fade)
    HairPlugin.SetView(u.hairView.value, height, {...s, width, minWidth})
    if (s.fade && width < 0.02) {
        geometry.instanceCount = 0
        return
    }
    // the strands that the vertex shader leaves out are the last ones: they need not be drawn at all
    geometry.instanceCount = hair.upTo[Math.ceil(LOD_STEPS * hairShare(mesh, camera, height, hair.maxRadius * width, minWidth))]
}

function targetHeight(renderer: WebGLRenderer) {
    const target = renderer.getRenderTarget()
    return target ? target.viewport.w || target.height : renderer.getDrawingBufferSize(SIZE).y
}

const makeUniforms = (): HairUniforms => ({hairPoints: {value: null}, hairStrands: {value: null}, hairView: {value: new Vector4()}, hairSeed: {value: 0}})

/** The shadows of directional, spot and point lights, and the G-buffer */
function addDepthMaterials(mesh: Mesh2, material: PhysicalMaterial) {
    const hair = mesh.geometry.userData.__hair, geometry = mesh.geometry as any as InstancedBufferGeometry
    const settings = () => material.userData._hair ?? HAIR_DEFAULTS
    const shadow = makeUniforms()
    mesh.customDepthMaterial = createHairShadowMaterial(shadow)
    mesh.customDistanceMaterial = createHairShadowMaterial(shadow, true)
    let count = 0
    mesh.onBeforeShadow = (renderer) => {
        shadow.hairPoints.value = hair.points
        shadow.hairStrands.value = hair.strands
        shadow.hairSeed.value = (shadow.hairSeed.value + 1) % 64
        HairPlugin.SetView(shadow.hairView.value, targetHeight(renderer), {minWidth: 0.25, width: (settings().width ?? 1) * hair.shadowWidth}, true)
        count = geometry.instanceCount
        geometry.instanceCount = hair.shadowSegments
    }
    mesh.onAfterShadow = () => {
        geometry.instanceCount = count
    }

    const view = makeUniforms(), gbuffer = createHairGBufferMaterial(view)
    const before = gbuffer.onBeforeRender
    gbuffer.onBeforeRender = (renderer, scene, camera, ...rest) => {
        setStrands(view, mesh as any, settings(), camera as any, renderer)
        view.hairSeed.value = now.frame
        gbuffer.uniformsNeedUpdate = true
        before.call(gbuffer, renderer, scene, camera, ...rest)
    }
    ;(mesh as IObject3D).customGBufferMaterial = gbuffer
    material.addEventListener('dispose', () => {
        mesh.customDepthMaterial?.dispose()
        mesh.customDistanceMaterial?.dispose()
        gbuffer.dispose()
    })
}

/** The colour of light that went through a few strands, on average: hair.brdf.glsl has the same absorption */
export function meanColor(hair: {strands: DataTexture, count: number, mean?: Vector3}): Vector3 {
    if (hair.mean) return hair.mean
    const s = hair.strands.image.data as unknown as Float32Array, mean = hair.mean = new Vector3(), step = Math.max(1, Math.floor(hair.count / 5000))
    let n = 0
    // they are in a random order: the first ones are like all
    for (let i = 0; i < hair.count; i += step, n++) {
        const eu = s[4 * i + 1], pheo = Math.max(s[4 * i + 2], 0), grey = Math.max(-s[4 * i + 2], 0)
        mean.x += Math.exp(-3 * (0.419 * eu + 0.187 * pheo + grey))
        mean.y += Math.exp(-3 * (0.697 * eu + 0.4 * pheo + 1.04 * grey))
        mean.z += Math.exp(-3 * (1.37 * eu + 1.05 * pheo + 1.12 * grey))
    }
    return mean.multiplyScalar(1 / Math.max(1, n))
}

const SIZE = new Vector2()
const SPHERE = new Sphere()

/** The largest share of the strands that the vertex shader keeps for any of them, from the size of the nearest one in pixels */
export function hairShare(mesh: Mesh, camera: PerspectiveCamera, height: number, radius: number, minWidth: number) {
    if (!(minWidth > 0) || !mesh.geometry.boundingSphere) return 1
    return Math.min(1, Math.max(MIN_SHARE, hairPixels(mesh, camera, height, 2 * radius) / minWidth))
}
/** How many pixels a length is, at the place of the hair that is nearest to the camera */
function hairPixels(mesh: Mesh, camera: PerspectiveCamera, height: number, length: number) {
    if (!mesh.geometry.boundingSphere) return Infinity
    SPHERE.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld)
    const distance = camera.isPerspectiveCamera ? Math.max(1e-4, SPHERE.center.distanceTo(POINT.setFromMatrixPosition(camera.matrixWorld)) - SPHERE.radius) : 1
    const pixels = 0.5 * height * camera.projectionMatrix.elements[5] / distance
    return length * mesh.matrixWorld.getMaxScaleOnAxis() * pixels
}
const POINT = new Vector3()

/**
 * Draws the strands into a depth map, for shadows. A strand is thinner than a texel: it is drawn a texel wide, with holes
 * for the share that it does not cover.
 */
export function createHairDepthMaterial(geometry: BufferGeometry, material: IMaterial): ShaderMaterial {
    const hair = geometry.userData.__hair, view = new Vector4()
    const m = new ShaderMaterial({
        uniforms: {hairPoints: {value: hair.points}, hairStrands: {value: hair.strands}, hairView: {value: view}, hairSeed: {value: 0}},
        vertexShader: `${vertPars}\nvoid main() {\n${vertMain}\n}`,
        fragmentShader: `${hash}\nuniform float hairSeed; varying vec4 vHair;
void main() { if (min(abs(vHair.y) / 0.5, 1.) <= hairHash(vec3(gl_FragCoord.xy, hairSeed + vHair.w))) discard; gl_FragColor = vec4(1.); }`,
        colorWrite: false, side: DoubleSide,
    })
    m.name = 'HairDepth'
    m.onBeforeRender = (renderer, _scene, _camera, drawn) => {
        const segments = now.moving ? Math.ceil(hair.shadowSegments * MOVING_SHADOW_SHARE) : hair.shadowSegments
        ;(drawn as InstancedBufferGeometry).instanceCount = segments
        const target = renderer.getRenderTarget()
        m.uniforms.hairPoints.value = hair.points
        HairPlugin.SetView(view, target ? target.viewport.w : renderer.getDrawingBufferSize(SIZE).y, {minWidth: 0.25, width: (material.userData._hair?.width ?? 1) * hair.shadowWidth * hair.shadowSegments / Math.max(1, segments)}, true)
        m.uniforms.hairSeed.value = (m.uniforms.hairSeed.value + 1) % 64
        m.uniformsNeedUpdate = true
    }
    return m
}

declare module 'threepipe' {
    interface IMaterialUserData {
        /**
         * Settings of HairPlugin
         */
        _hair?: HairSettings
    }
}
