import {
    Box3,
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    GLSL3,
    LinearFilter,
    LinearMipmapLinearFilter,
    Material,
    Matrix4,
    Mesh,
    NearestFilter,
    NoBlending,
    Object3D,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    Sphere,
    SRGBColorSpace,
    Texture,
    UnsignedByteType,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {octFrameBasis, octGridToDir} from './octahedral'
import bakeVert from './shaders/impostorBake.vert.glsl'
import bakeFrag from './shaders/impostorBake.frag.glsl'
import dilateFrag from './shaders/impostorDilate.glsl'
import maskFrag from './shaders/impostorMask.glsl'

/** How an impostor is baked, see {@link bakeImpostor} */
export interface ImpostorBakeOptions {
    /** Frames per side of the octahedral grid (frames² views). Default 12, as Fortnite's pines (Brucks 2018) */
    frames?: number
    /** Width and height of the atlases in pixels (rounded down to a whole number of pixels per frame). Default 1024 */
    atlasSize?: number
    /** Only the upper half of the sphere of views (y up): twice the views from above the horizon. Default true */
    hemi?: boolean
    /**
     * Empty pixels around each frame's view, so filtering and mip maps stay in the frame (the impostor's shader samples
     * mip levels up to the one of blocks of this size). Default 4
     */
    padding?: number
    /** Horizontal bands of the cutout mesh, sized to the shape of all the frames. 0: one quad. Default 8 */
    bands?: number
    /**
     * The size of the normal and depth atlas against the albedo's: 1, 1/2 or 1/4. Default 1/2, as Fortnite's impostors
     * (2048 colour, 1024 normal and depth, Brucks 2018): lighting and parallax vary less than colour
     */
    normalScale?: number
    /** The alpha above which a pixel of a frame is the object. Default 0.5 */
    alphaCut?: number
}

/** An impostor baked by {@link bakeImpostor}: its atlases, their layout and its cutout mesh */
export interface ImpostorBake {
    /** The colour (sRGB, sampled as linear) and alpha of each frame */
    albedo: Texture
    /** The normal in the object's space (xyz, 0..1) and the height above the frame's plane (a, 0..1 over -radius..radius) */
    normalDepth: Texture
    /** The size of {@link normalDepth} against {@link albedo}'s */
    normalScale: number
    frames: number
    hemi: boolean
    alphaCut: number
    /** The bounding sphere of the object in its own space, which the frames are views of */
    sphere: Sphere
    /** Pixels per frame in the atlases (with its padding) */
    cell: number
    padding: number
    /** The size of the atlases in pixels */
    size: number
    /** The cutout mesh: its xy in the sprite's plane, -0.5..0.5 over the sphere's diameter (one quad, or the bands) */
    geometry: BufferGeometry
    /** The share of the sprite's area that the cutout mesh covers (1 for a quad) */
    coverage: number
    /** Frees the atlases and the cutout mesh */
    dispose(): void
}

/**
 * Bakes an octahedral impostor of an object (Brucks 2018): views of it from the directions of the vertices of an
 * octahedral grid ({@link octGridToDir}), each through an orthographic camera fitted to its bounding sphere, into two
 * atlases with the same layout: albedo and alpha, normal (in the object's space) and depth. Unlit, so the impostor is
 * lit as the scene is. The empty pixels of each frame are filled with the colours of their neighbours (dilation), so
 * filtering and mip maps do not darken the edges. Then the shape of all the frames together gives the cutout mesh:
 * horizontal bands as wide as the object is at that height, as GTA VI's impostors are drawn, which leaves out most of
 * the empty corners of a quad.
 *
 * The object is drawn in its own space (its world matrix is taken out), with each mesh's material: colour, map, vertex
 * colours, alpha map, alpha test, normal map (tangent frame from derivatives, as three.js without tangents), side.
 * The renderer's target, viewport and clear colour are put back after.
 */
export function bakeImpostor(renderer: WebGLRenderer, object: Object3D, options: ImpostorBakeOptions = {}): ImpostorBake {
    const frames = Math.max(2, Math.round(options.frames ?? 12))
    const hemi = options.hemi ?? true
    const alphaCut = options.alphaCut ?? 0.5
    const cell = Math.floor((options.atlasSize ?? 1024) / frames)
    const padding = Math.min(options.padding ?? 4, Math.floor(cell / 4))
    const size = cell * frames
    const content = cell - 2 * padding
    if (content < 4) throw new Error('bakeImpostor: the atlas is too small for ' + frames + '×' + frames + ' frames')

    object.updateWorldMatrix(true, true)
    const toObject = new Matrix4().copy(object.matrixWorld).invert()
    const sphere = objectSphere(object, toObject)
    if (sphere.radius <= 0) sphere.radius = 1e-3

    // the meshes in the object's space, each with a bake material made from its own
    const scene = new Scene()
    scene.matrixWorldAutoUpdate = false
    const made = new Map<Material, ShaderMaterial>()
    const dir = new Vector3()
    const sphereUniform = new Vector4(sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius)
    object.traverseVisible(o => {
        const m = o as Mesh
        if (!m.isMesh || !m.geometry?.attributes.position) return
        const source = Array.isArray(m.material) ? m.material[0] : m.material
        if (!source || !source.visible) return
        let bake = made.get(source)
        if (!bake) made.set(source, bake = bakeMaterial(source, m.geometry, dir, sphereUniform))
        const copy = new Mesh(m.geometry, bake)
        copy.matrixAutoUpdate = false
        copy.matrixWorldAutoUpdate = false
        copy.matrix.multiplyMatrices(toObject, m.matrixWorld)
        copy.matrixWorld.copy(copy.matrix)
        copy.frustumCulled = false
        scene.add(copy)
    })

    const target = new WebGLRenderTarget(size, size, {count: 2, type: UnsignedByteType, depthBuffer: true, generateMipmaps: false, minFilter: NearestFilter, magFilter: NearestFilter})
    target.textures[0].colorSpace = SRGBColorSpace

    const saved = saveRenderer(renderer)
    try {
        renderer.setClearColor(0x000000, 0)
        renderer.autoClear = false
        target.scissorTest = false
        target.viewport.set(0, 0, size, size)
        renderer.setRenderTarget(target)
        renderer.clear(true, true, true)

        const camera = new OrthographicCamera(-sphere.radius, sphere.radius, sphere.radius, -sphere.radius, 0, sphere.radius * 2)
        const right = new Vector3(), up = new Vector3(), grid = new Vector2()
        const basis = new Matrix4()
        for (let j = 0; j < frames; j++) for (let i = 0; i < frames; i++) {
            octGridToDir(grid.set(i / (frames - 1), j / (frames - 1)), hemi, dir)
            octFrameBasis(dir, right, up)
            camera.position.copy(sphere.center).addScaledVector(dir, sphere.radius)
            camera.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, dir))
            camera.updateMatrixWorld(true)
            target.viewport.set(i * cell + padding, j * cell + padding, content, content)
            target.scissor.copy(target.viewport)
            target.scissorTest = true
            renderer.setRenderTarget(target)
            renderer.render(scene, camera)
        }
        target.scissorTest = false
        target.viewport.set(0, 0, size, size)

        // the atlases, made here (never in the render manager): the albedo at full size, the normal and depth scaled
        // down by normalScale (a power of two: 1, 1/2, 1/4)
        const factor = Math.max(1, Math.round(1 / (options.normalScale ?? 0.5)))
        const atlas = {type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter} as const
        const albedoTarget = new WebGLRenderTarget(size, size, atlas)
        albedoTarget.texture.colorSpace = SRGBColorSpace
        const normalTarget = new WebGLRenderTarget(Math.max(1, Math.floor(size / factor)), Math.max(1, Math.floor(size / factor)), atlas)
        dilate(renderer, target, cell, Math.max(padding * 2, 8), albedoTarget, normalTarget, factor)
        const geometry = cutout(renderer, albedoTarget.texture, frames, cell, padding, alphaCut, options.bands ?? 8)
        geometry.boundingSphere = sphere.clone()
        geometry.boundingBox = sphere.getBoundingBox(new Box3())
        const coverage = (geometry.userData.coverage as number) ?? 1
        return {
            albedo: albedoTarget.texture, normalDepth: normalTarget.texture, normalScale: normalTarget.width / size,
            frames, hemi, alphaCut, sphere, cell, padding, size, geometry, coverage,
            dispose() {
                albedoTarget.dispose()
                normalTarget.dispose()
                geometry.dispose()
            },
        }
    } finally {
        target.dispose()
        for (const m of made.values()) m.dispose()
        restoreRenderer(renderer, saved)
    }
}

/** The bounding sphere of the visible meshes of an object, in its own space: the center of their box, and the farthest vertex */
function objectSphere(object: Object3D, toObject: Matrix4) {
    const box = new Box3(), v = new Vector3(), m = new Matrix4()
    const each = (f: (p: Vector3) => void) => object.traverseVisible(o => {
        const mesh = o as Mesh
        const pos = mesh.isMesh ? mesh.geometry?.attributes.position : undefined
        if (!pos) return
        m.multiplyMatrices(toObject, mesh.matrixWorld)
        for (let i = 0; i < pos.count; i++) f(v.fromBufferAttribute(pos, i).applyMatrix4(m))
    })
    each(p => box.expandByPoint(p))
    const sphere = new Sphere(box.getCenter(new Vector3()), 0)
    if (box.isEmpty()) return sphere
    let r2 = 0
    each(p => { r2 = Math.max(r2, p.distanceToSquared(sphere.center)) })
    sphere.radius = Math.sqrt(r2)
    return sphere
}

function bakeMaterial(source: Material, geometry: BufferGeometry, dir: Vector3, sphere: Vector4) {
    const s = source as Material & {color?: Color, map?: Texture | null, alphaMap?: Texture | null, normalMap?: Texture | null, normalScale?: Vector2, vertexColors?: boolean}
    const hasUv = !!geometry.attributes.uv
    const defines: Record<string, string> = {}
    const uniforms: Record<string, {value: any}> = {
        diffuse: {value: s.color ? s.color.clone() : new Color(1, 1, 1)},
        opacity: {value: s.opacity ?? 1},
        alphaTest: {value: s.alphaTest ?? 0},
        bakeDir: {value: dir},
        bakeSphere: {value: sphere},
    }
    if (hasUv) defines.USE_UV = ''
    const map = (key: 'map' | 'alphaMap' | 'normalMap', define: string) => {
        // without a uv attribute too: three.js then reads uv (0, 0) for the whole mesh (a WebGL attribute's default), so
        // the bake does the same (vUv is 0)
        const t = s[key]
        if (!t) return
        t.updateMatrix()
        defines[define] = ''
        uniforms[key] = {value: t}
        uniforms[key + 'Transform'] = {value: t.matrix}
    }
    map('map', 'USE_MAP')
    map('alphaMap', 'USE_ALPHAMAP')
    map('normalMap', 'USE_NORMALMAP')
    if (defines.USE_NORMALMAP !== undefined) uniforms.normalScale = {value: s.normalScale ? s.normalScale.clone() : new Vector2(1, 1)}
    if (s.vertexColors && geometry.attributes.color) defines.USE_VERTEX_COLOR = ''
    if (source.side === DoubleSide) defines.DOUBLE_SIDED = ''
    return new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: bakeVert, fragmentShader: bakeFrag, uniforms, defines,
        side: source.side, blending: NoBlending, transparent: false, toneMapped: false,
    })
}

/**
 * The atlases with the empty pixels of each frame filled from their neighbours, in steps of 1, 1, 2, 2, 4, … pixels;
 * then each into its own target (with mip maps): the albedo at full size, the normal and depth `factor` times smaller,
 * each of its pixels the average of the ones it covers.
 */
function dilate(renderer: WebGLRenderer, source: WebGLRenderTarget, cell: number, reach: number, albedo: WebGLRenderTarget, normalDepth: WebGLRenderTarget, factor: number) {
    const size = source.width
    const steps2 = {count: 2, type: UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: NearestFilter, magFilter: NearestFilter} as const
    const pingA = new WebGLRenderTarget(size, size, steps2)
    const pingB = new WebGLRenderTarget(size, size, steps2)
    pingA.textures[0].colorSpace = SRGBColorSpace
    pingB.textures[0].colorSpace = SRGBColorSpace
    const ping = [pingA, pingB]
    const fullscreen = (fragmentShader: string, uniforms: Record<string, {value: any}>) => {
        const material = new ShaderMaterial({
            glslVersion: GLSL3, fragmentShader, uniforms,
            vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
            blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
        })
        return {material, quad: new FullScreenQuad(material)}
    }
    const d = fullscreen(dilateFrag, {tAlbedo: {value: null}, tNormalDepth: {value: null}, cell: {value: cell}, step: {value: 1}})
    const steps: number[] = []
    for (let s = 1, total = 0; total < reach; s *= 2) {
        steps.push(s, s)
        total += 2 * s
    }
    let from = source
    steps.forEach((s, k) => {
        const to = ping[k % 2]
        d.material.uniforms.tAlbedo.value = from.textures[0]
        d.material.uniforms.tNormalDepth.value = from.textures[1]
        d.material.uniforms.step.value = s
        renderer.setRenderTarget(to)
        d.quad.render(renderer)
        from = to
    })
    d.quad.dispose()
    d.material.dispose()

    // the average of the factor×factor pixels of the source under each pixel of the target
    const copy = fullscreen(/* glsl */`
        precision highp float;
        uniform sampler2D tSource;
        uniform int factor;
        layout(location = 0) out highp vec4 gOut;
        void main() {
            ivec2 p = ivec2(gl_FragCoord.xy) * factor;
            vec4 sum = vec4(0.0);
            for (int y = 0; y < factor; y++) for (int x = 0; x < factor; x++) sum += texelFetch(tSource, p + ivec2(x, y), 0);
            gOut = sum / float(factor * factor);
        }`, {tSource: {value: null}, factor: {value: 1}})
    for (const [to, tex, f] of [[albedo, from.textures[0], 1], [normalDepth, from.textures[1], factor]] as const) {
        copy.material.uniforms.tSource.value = tex
        copy.material.uniforms.factor.value = f
        renderer.setRenderTarget(to)
        copy.quad.render(renderer)
    }
    copy.quad.dispose()
    copy.material.dispose()
    pingA.dispose()
    pingB.dispose()
}

/**
 * The cutout mesh of the impostor: the shape of all the frames together (the largest alpha of each pixel over the
 * frames, read back at the size of one frame) cut in horizontal bands, each a quad as wide as the shape in it, with a
 * margin of a few pixels for filtering and parallax. No bands (or no shape): one quad over the whole sprite.
 */
function cutout(renderer: WebGLRenderer, albedo: Texture, frames: number, cell: number, padding: number, alphaCut: number, bands: number) {
    const quad = (x0: number, x1: number, y0: number, y1: number, pos: number[], index: number[]) => {
        const k = pos.length / 3
        pos.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0)
        index.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
    const build = (rects: number[][]) => {
        const pos: number[] = [], index: number[] = []
        let area = 0
        for (const [x0, x1, y0, y1] of rects) {
            quad(x0, x1, y0, y1, pos, index)
            area += (x1 - x0) * (y1 - y0)
        }
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(pos, 3))
        g.setAttribute('normal', new Float32BufferAttribute(pos.map((_, i) => i % 3 === 2 ? 1 : 0), 3))
        g.setAttribute('uv', new Float32BufferAttribute(pos.flatMap((v, i) => i % 3 === 2 ? [] : [v + 0.5]), 2))
        g.setIndex(index)
        g.userData.coverage = area
        return g
    }
    if (bands < 1) return build([[-0.5, 0.5, -0.5, 0.5]])

    const target = new WebGLRenderTarget(cell, cell, {type: UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: NearestFilter, magFilter: NearestFilter})
    const material = new ShaderMaterial({
        glslVersion: GLSL3, fragmentShader: maskFrag,
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
        uniforms: {tAlbedo: {value: albedo}, cell: {value: cell}, frames: {value: frames}, alphaCut: {value: alphaCut}},
        blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
    })
    const fsq = new FullScreenQuad(material)
    renderer.setRenderTarget(target)
    fsq.render(renderer)
    const pixels = new Uint8Array(cell * cell * 4)
    renderer.readRenderTargetPixels(target, 0, 0, cell, cell, pixels)
    fsq.dispose()
    material.dispose()
    target.dispose()

    // pixels of the frame to the sprite's -0.5..0.5 (the frame's content is the sphere's diameter)
    const content = cell - 2 * padding
    const toSprite = (px: number) => (px - padding) / content - 0.5
    const margin = 2
    const rects: number[][] = []
    for (let b = 0; b < bands; b++) {
        const y0 = padding + Math.floor(b * content / bands), y1 = padding + Math.floor((b + 1) * content / bands)
        let x0 = Infinity, x1 = -Infinity
        // the rows of the band and a margin above and below: the shape of the band's edge rows is in it
        for (let y = Math.max(0, y0 - margin); y < Math.min(cell, y1 + margin); y++) for (let x = 0; x < cell; x++) {
            if (!pixels[(y * cell + x) * 4]) continue
            if (x < x0) x0 = x
            if (x > x1) x1 = x
        }
        if (x0 > x1) continue
        rects.push([
            Math.max(-0.5, toSprite(x0 - margin)), Math.min(0.5, toSprite(x1 + 1 + margin)),
            Math.max(-0.5, toSprite(y0 - (b === 0 ? margin : 0))), Math.min(0.5, toSprite(y1 + (b === bands - 1 ? margin : 0))),
        ])
    }
    return build(rects.length ? rects : [[-0.5, 0.5, -0.5, 0.5]])
}

interface SavedRenderer {target: WebGLRenderTarget | null, clearColor: Color, clearAlpha: number, autoClear: boolean, viewport: Vector4, scissor: Vector4, scissorTest: boolean}
function saveRenderer(renderer: WebGLRenderer): SavedRenderer {
    return {
        target: renderer.getRenderTarget(), clearColor: renderer.getClearColor(new Color()), clearAlpha: renderer.getClearAlpha(),
        autoClear: renderer.autoClear, viewport: renderer.getViewport(new Vector4()), scissor: renderer.getScissor(new Vector4()),
        scissorTest: renderer.getScissorTest(),
    }
}
function restoreRenderer(renderer: WebGLRenderer, s: SavedRenderer) {
    renderer.setRenderTarget(s.target)
    renderer.setClearColor(s.clearColor, s.clearAlpha)
    renderer.autoClear = s.autoClear
    renderer.setViewport(s.viewport)
    renderer.setScissor(s.scissor)
    renderer.setScissorTest(s.scissorTest)
}
