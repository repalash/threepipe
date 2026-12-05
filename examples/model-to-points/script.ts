import {
    _testFinish,
    _testStart,
    Box3,
    BufferAttribute,
    BufferGeometry,
    BufferGeometry2,
    ClampToEdgeWrapping,
    Color,
    DropzonePlugin,
    estimatePointSize,
    Float32BufferAttribute,
    InstancedMesh,
    InterleavedBufferAttribute,
    IObject3D,
    ITexture,
    LoadingScreenPlugin,
    MaterialExtension,
    MirroredRepeatWrapping,
    Matrix3,
    Matrix4,
    Mesh,
    Object3D,
    Points,
    PointsMaterial2,
    Raycaster,
    shaderReplaceString,
    Sphere,
    SRGBColorSpace,
    ThreeViewer,
    Vector2,
    Vector3,
} from 'threepipe'
import {MeshSurfaceSampler} from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

const models = [
    {name: 'Damaged Helmet', url: 'https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf'},
    {name: 'Littlest Tokyo', url: 'https://threejs.org/examples/models/gltf/LittlestTokyo.glb'},
    {name: 'Ferrari', url: 'https://threejs.org/examples/models/gltf/ferrari.glb'},
]
const counts = [100_000, 300_000, 1_000_000, 2_000_000, 3_000_000]

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin],
    })
    viewer.scene.setBackgroundColor('#0b0c10')
    const camera = viewer.scene.mainCamera
    camera.position.set(0.5, 0.25, 2.7)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    const effects = createEffectsExtension()
    const material = new PointsMaterial2({vertexColors: true, sizeMode: 'world', minPixelSize: 1, maxPixelSize: 12})
    material.registerMaterialExtensions([effects.extension])
    const points = viewer.scene.addObject(new Points(new BufferGeometry(), material))
    points.frustumCulled = false // the effects move points outside the bounds of the geometry

    const state = {
        model: 0,
        count: window.TESTING ? 0 : 2, // index in counts: a million
        sizeScale: 1,
        explosion: window.TESTING ? 0 : 1, // how far exploded, 0 to 1 (the slider sets it, the button animates it)
        spread: 0.6, // how far the points fly
        wave: 0.3,
        push: 0.35, // radius of the pointer's push, in model units (the model has a radius of 1)
        animate: !window.TESTING, // still in the tests, for their screenshots
    }
    let source: Object3D | undefined
    let baseSize = 0.01
    // the explosion animation: a queue of moves of state.explosion, each to a value over some seconds with an easing
    let moves: {to: number, seconds: number, ease: (t: number) => number, from?: number, t?: number}[] = []
    const animateExplosion = (...m: typeof moves) => {moves = m}
    const explodeAndAssemble = () => animateExplosion(
        {to: 1, seconds: 1.8, ease: easeInOutCubic},
        {to: 1, seconds: 0.5, ease: t => t},
        {to: 0, seconds: 2.4, ease: easeInOutCubic},
    )
    const assemble = () => animateExplosion({to: 0, seconds: 2.4, ease: easeInOutCubic})

    // turn the meshes of `root` into points: positions, normals and colours sampled on their surfaces
    function sample() {
        if (!source) return
        const count = counts[state.count] ?? counts[0]
        const geometry = sampleSurfaces(source, window.TESTING ? 50_000 : count)
        points.geometry.dispose()
        points.geometry = geometry
        baseSize = estimatePointSize(geometry) * 1.6
        material.size = baseSize * state.sizeScale
        material.setDirty()
        updateBounds()
        if (!window.TESTING) {
            state.explosion = 1 // each model starts exploded and comes together
            assemble()
        }
        viewer.setDirty()
    }

    // the scene's bounds set the camera's near and far planes: they must hold the points wherever the shader moves them
    function updateBounds() {
        const geometry = points.geometry
        if (!geometry.getAttribute('position')) return
        const r = 1 + state.spread * 1.6 * 2 + state.push * 1.2
        geometry.boundingBox = new Box3(new Vector3(-r, -r, -r), new Vector3(r, r, r))
        geometry.boundingSphere = new Sphere(new Vector3(), r * Math.sqrt(3))
        points.setDirty?.({refreshScene: true})
    }

    // the latest model asked for (picked or dropped): an earlier import that finishes later is dropped
    let request = 0
    async function loadModel(index: number) {
        state.model = index
        const token = ++request
        // imported only: the model isn't added to the scene, its surfaces are sampled into the points
        const imported = await viewer.assetManager.importer.import<IObject3D>(models[index].url)
        const root = imported?.find(o => (o as any)?.isObject3D) as Object3D | undefined
        if (token !== request) {
            root?.traverse((o: any) => {o.geometry?.dispose?.()})
            return
        }
        setSource(root)
    }
    function setSource(root?: Object3D) {
        if (!root) return
        source?.traverse((o: any) => {o.geometry?.dispose?.()})
        source = root
        sample()
    }

    // drop a model (glb, gltf, obj, fbx...) on the page to turn it into points
    const dropzone = viewer.addPluginSync(new DropzonePlugin({autoAdd: false}))
    dropzone.addEventListener('drop', ({imported}) => {
        request++ // newer than a model still loading
        const objects = [...imported?.values() ?? []].flat(2)
        setSource(objects.find(o => (o as any)?.isObject3D) as Object3D | undefined)
    })

    // the pointer pushes points away from its ray, with a short ease in and out
    const raycaster = new Raycaster()
    const inverse = new Matrix4()
    const pointer = new Vector2()
    let pointerTarget = 0, pointerStrength = 0
    let lastMove = 0
    const canvas = viewer.canvas
    canvas.addEventListener('pointermove', (e) => {
        const rect = canvas.getBoundingClientRect()
        pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
        pointerTarget = 1
        lastMove = performance.now()
    })
    canvas.addEventListener('pointerleave', () => pointerTarget = 0)

    let time = 0
    viewer.addEventListener('preFrame', (ev) => {
        const dt = Math.min(0.05, (ev.deltaTime ?? 16) / 1000)
        if (performance.now() - lastMove > 1500) pointerTarget = 0 // fades when the pointer rests
        pointerStrength += (pointerTarget - pointerStrength) * Math.min(1, dt * 6)
        const move = moves[0]
        if (move) {
            move.from ??= state.explosion
            move.t = Math.min(1, (move.t ?? 0) + dt / move.seconds)
            state.explosion = move.from + (move.to - move.from) * move.ease(move.t)
            if (move.t >= 1) moves.shift()
        }
        const explode = state.explosion * state.spread
        if (state.animate) time += dt
        // the uniforms are cheap to set every frame; the points are drawn again only when something moves
        const moving = state.animate || pointerStrength > 0.001 || explode !== effects.uniforms.effectsExplode.value ||
            state.push !== effects.uniforms.effectsPushRadius.value || state.wave !== effects.uniforms.effectsWave.value

        // the pointer's ray in the points' own space, as the shader moves the points there
        raycaster.setFromCamera(pointer, camera)
        inverse.copy(points.matrixWorld).invert()
        const ray = raycaster.ray.clone().applyMatrix4(inverse)
        effects.uniforms.effectsPointerOrigin.value.copy(ray.origin)
        effects.uniforms.effectsPointerDir.value.copy(ray.direction).normalize()
        effects.uniforms.effectsPointerStrength.value = pointerStrength
        effects.uniforms.effectsPushRadius.value = state.push
        effects.uniforms.effectsExplode.value = explode
        effects.uniforms.effectsWave.value = state.wave
        effects.uniforms.effectsTime.value = time
        if (moving) viewer.setDirty()
    })

    const settings = {
        get model() {return state.model},
        set model(v: number) {loadModel(v)},
        get count() {return state.count},
        set count(v: number) {state.count = v; sample()},
        get size() {return state.sizeScale},
        set size(v: number) {state.sizeScale = v; material.size = baseSize * v; material.setDirty()},
        get explosion() {return state.explosion},
        set explosion(v: number) {moves = []; state.explosion = v},
        get spread() {return state.spread},
        set spread(v: number) {state.spread = v; updateBounds()},
        get wave() {return state.wave},
        set wave(v: number) {state.wave = v},
        get push() {return state.push},
        set push(v: number) {state.push = v; updateBounds()},
        get animate() {return state.animate},
        set animate(v: boolean) {state.animate = v},
        points: () => (points.geometry.getAttribute('position')?.count ?? 0).toLocaleString(),
    }
    createExampleCard(viewer, {
        description: [
            'Any model as millions of points: they are sampled on its surfaces with the colours of its textures. Move the pointer over it to push the points away, and watch them come back together.',
            'The push, the explosion and the wave are one material extension on PointsMaterial2, so nothing moves on the CPU. Drop your own model on the page.',
        ],
        actions: [
            {type: 'dropdown', label: 'Model', icon: 'box', property: [settings, 'model'], children: models.map((m, i) => ({label: m.name, value: i}))},
            {type: 'dropdown', label: 'Points', icon: 'sparkles', property: [settings, 'count'], children: counts.map((c, i) => ({label: c.toLocaleString(), value: i}))},
            {type: 'button', label: 'Explode and assemble', icon: 'wand-sparkles', value: explodeAndAssemble},
            {type: 'slider', label: 'Pointer push', property: [settings, 'push'], bounds: [0, 1], stepSize: 0.01},
            {type: 'slider', label: 'Explosion', property: [settings, 'explosion'], bounds: [0, 1], stepSize: 0.01},
            {type: 'slider', label: 'Spread', property: [settings, 'spread'], bounds: [0.1, 3], stepSize: 0.05},
            {type: 'slider', label: 'Wave', property: [settings, 'wave'], bounds: [0, 2], stepSize: 0.05},
            {type: 'slider', label: 'Point size ×', property: [settings, 'size'], bounds: [0.25, 4], stepSize: 0.05},
            {type: 'checkbox', label: 'Animate', icon: 'play', property: [settings, 'animate']},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.appendChild(material.uiConfig)

    await loadModel(0)

}

const easeInOutCubic = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

/**
 * Samples `count` points on the surfaces of the meshes under `root`, spread by area, with their normals and colours
 * (the material's colour, times its base colour texture at the point, or the vertex colours, and the instance colour).
 * Each mesh (each geometry group of a multi-material mesh, each instance of an InstancedMesh) is sampled in its own
 * space, then moved to world space; the result is centred and scaled to a radius of 1.
 */
function sampleSurfaces(root: Object3D, count: number): BufferGeometry2 {
    root.updateMatrixWorld(true)
    const tempMatrix = new Matrix4()
    // the surfaces to sample: a mesh, or each geometry group of a mesh with an array of materials, with its material;
    // each instance of an InstancedMesh, with its matrix (and colour)
    const surfaces: {part: BufferGeometry, material: any, matrix: Matrix4, instanceColor?: Color, area: number}[] = []
    const a = new Vector3(), b = new Vector3(), c = new Vector3()
    root.traverse((o) => {
        const mesh = o as Mesh
        const geometry = mesh.geometry
        if (!mesh.isMesh || !geometry?.getAttribute('position') || !mesh.visible) return
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        const index = geometry.getIndex()
        const vertices = index ? index.count : geometry.getAttribute('position').count
        const groups = Array.isArray(mesh.material) && geometry.groups.length ? geometry.groups : [{start: 0, count: vertices, materialIndex: 0}]
        for (const group of groups) {
            const material = materials[group.materialIndex ?? 0]
            if (!material) continue
            // a geometry for the group: the same attributes, the group's triangles as its index
            let part = geometry
            if (groups.length > 1 || group.start !== 0 || group.count < vertices) {
                part = new BufferGeometry()
                for (const name of Object.keys(geometry.attributes)) part.setAttribute(name, geometry.getAttribute(name))
                const end = Math.min(vertices, group.start + group.count)
                const ids = new Uint32Array(Math.max(0, end - group.start))
                for (let i = group.start; i < end; i++) ids[i - group.start] = index ? index.getX(i) : i
                part.setIndex(new BufferAttribute(ids, 1))
            }
            const instanced = mesh as unknown as InstancedMesh
            const instances = instanced.isInstancedMesh ? instanced.count : 1
            for (let i = 0; i < instances; i++) {
                const matrix = mesh.matrixWorld.clone()
                let instanceColor: Color | undefined
                if (instanced.isInstancedMesh) {
                    instanced.getMatrixAt(i, tempMatrix)
                    matrix.multiply(tempMatrix)
                    if (instanced.instanceColor) instanced.getColorAt(i, instanceColor = new Color())
                }
                const area = surfaceArea(part, matrix, a, b, c)
                if (area <= 0) continue
                // the sampler weights the faces by their area in the geometry's own space, which keeps their ratios
                // under a uniform scale only: a non-uniformly scaled part is sampled in world space (a transformed copy)
                if (isNonUniform(matrix)) surfaces.push({part: transformed(part, matrix), material, matrix: new Matrix4(), instanceColor, area})
                else surfaces.push({part, material, matrix, instanceColor, area})
            }
        }
    })
    const meshes = surfaces
    const total = meshes.reduce((s, m) => s + m.area, 0)
    const positions = new Float32Array(count * 3)
    const normals = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const random = new Float32Array(count)
    const p = new Vector3(), n = new Vector3(), vc = new Color(), uv = new Vector2(), color = new Color(), texel = new Color()
    const normalMatrix = new Matrix3()
    let written = 0
    // one sampler for each part and UV set, and one texture reader for each texture (shared by the instances)
    type Sampler = MeshSurfaceSampler & {uvAttribute?: BufferAttribute | InterleavedBufferAttribute}
    const samplers = new Map<BufferGeometry, Map<number, Sampler>>()
    const readers = new Map<ITexture, ReturnType<typeof textureReader>>()
    let cumulative = 0
    meshes.forEach(({part, material, matrix, instanceColor, area}) => {
        // up to its share of the area so far: the rounding doesn't add up over many small surfaces (instances)
        cumulative += area
        const n0 = Math.round(count * cumulative / total) - written
        if (n0 <= 0) return
        // the UV set of the base colour texture (texture.channel: uv, uv1, uv2, uv3)
        const channel = material?.map?.channel || 0
        let byChannel = samplers.get(part)
        if (!byChannel) samplers.set(part, byChannel = new Map())
        let sampler = byChannel.get(channel)
        if (!sampler) {
            // uvAttribute is in three.js' MeshSurfaceSampler (it samples the 'uv' attribute by default), not in its types
            sampler = new MeshSurfaceSampler(new Mesh(part)) as Sampler
            sampler.uvAttribute = part.getAttribute(channel ? 'uv' + channel : 'uv')
            sampler.build()
            byChannel.set(channel, sampler)
        }
        const base = material?.color as Color | undefined
        const map = material?.map as ITexture | undefined
        if (map && !readers.has(map)) readers.set(map, textureReader(map))
        const texture = map ? readers.get(map) : undefined
        const hasColors = !!part.getAttribute('color')
        const hasUv = !!sampler.uvAttribute
        normalMatrix.getNormalMatrix(matrix)
        for (let i = 0; i < n0 && written < count; i++, written++) {
            sampler.sample(p, n, vc, uv)
            p.applyMatrix4(matrix)
            n.applyMatrix3(normalMatrix).normalize()
            color.setRGB(1, 1, 1)
            if (base) color.copy(base)
            if (instanceColor) color.multiply(instanceColor)
            if (hasColors) color.multiply(vc)
            if (texture && hasUv && texture.read(uv, texel)) color.multiply(texel)
            p.toArray(positions, written * 3)
            n.toArray(normals, written * 3)
            color.toArray(colors, written * 3)
            random[written] = Math.random()
        }
    })
    const geometry = new BufferGeometry2()
    geometry.setAttribute('position', new Float32BufferAttribute(positions.subarray(0, written * 3), 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(normals.subarray(0, written * 3), 3))
    geometry.setAttribute('color', new Float32BufferAttribute(colors.subarray(0, written * 3), 3))
    geometry.setAttribute('effectsRandom', new Float32BufferAttribute(random.subarray(0, written), 1))
    geometry.center()
    geometry.computeBoundingSphere()
    const scale = 1 / Math.max(geometry.boundingSphere!.radius, 1e-6)
    geometry.scale(scale, scale, scale)
    geometry.computeBoundingSphere()
    return geometry
}

/** The area of the triangles of a geometry in world space (a sample of up to about 5000 of them) */
function surfaceArea(geometry: BufferGeometry, matrixWorld: Matrix4, a: Vector3, b: Vector3, c: Vector3) {
    const position = geometry.getAttribute('position')
    const index = geometry.getIndex()
    const triangles = Math.floor((index ? index.count : position.count) / 3)
    let area = 0
    const step = Math.max(1, Math.floor(triangles / 5000))
    for (let t = 0; t < triangles; t += step) {
        const i0 = index ? index.getX(t * 3) : t * 3, i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1, i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
        a.fromBufferAttribute(position, i0).applyMatrix4(matrixWorld)
        b.fromBufferAttribute(position, i1).applyMatrix4(matrixWorld)
        c.fromBufferAttribute(position, i2).applyMatrix4(matrixWorld)
        area += b.sub(a).cross(c.sub(a)).length() / 2 * step
    }
    return area
}

/** Whether a matrix scales its axes by different amounts (by more than 0.1%) */
function isNonUniform(matrix: Matrix4) {
    const e = matrix.elements
    const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10])
    return Math.max(sx, sy, sz) > Math.min(sx, sy, sz) * 1.001
}

/** A copy of a geometry with its positions and normals in world space; the other attributes and the index are shared */
function transformed(geometry: BufferGeometry, matrix: Matrix4) {
    const result = new BufferGeometry()
    for (const name of Object.keys(geometry.attributes)) result.setAttribute(name, geometry.getAttribute(name))
    result.setIndex(geometry.getIndex())
    const position = geometry.getAttribute('position')
    const v = new Vector3()
    const positions = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(positions, i * 3)
    result.setAttribute('position', new Float32BufferAttribute(positions, 3))
    const normal = geometry.getAttribute('normal')
    if (normal) {
        const normalMatrix = new Matrix3().getNormalMatrix(matrix)
        const normals = new Float32Array(normal.count * 3)
        for (let i = 0; i < normal.count; i++) v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize().toArray(normals, i * 3)
        result.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    }
    return result
}

/** A texture coordinate wrapped as the texture wraps it (RepeatWrapping, ClampToEdgeWrapping, MirroredRepeatWrapping) */
function wrap(t: number, mode: number) {
    if (mode === ClampToEdgeWrapping) return Math.min(Math.max(t, 0), 1)
    if (mode === MirroredRepeatWrapping) {
        const m = t - Math.floor(t / 2) * 2 // 0 to 2
        return m > 1 ? 2 - m : m
    }
    return t - Math.floor(t)
}

/** Reads a texture's pixels at a uv (with its offset, repeat, rotation and wrapping, and flipY), as linear colours */
function textureReader(texture?: ITexture | null) {
    const image = texture?.image as CanvasImageSource & {width: number, height: number} | undefined
    if (!texture || !image?.width) return undefined
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height))
    const w = Math.max(1, Math.round(image.width * scale)), h = Math.max(1, Math.round(image.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', {willReadFrequently: true})
    if (!ctx) return undefined
    try {
        ctx.drawImage(image, 0, 0, w, h)
    } catch {
        return undefined // an image type a canvas can't draw (compressed textures)
    }
    const data = ctx.getImageData(0, 0, w, h).data
    texture.updateMatrix()
    const t = new Vector2()
    const srgb = texture.colorSpace === SRGBColorSpace
    return {
        read(uv: Vector2, target: Color) {
            t.copy(uv).applyMatrix3(texture.matrix)
            const u = wrap(t.x, texture.wrapS), v = wrap(t.y, texture.wrapT)
            const x = Math.min(w - 1, Math.floor(u * w)), y = Math.min(h - 1, Math.floor((texture.flipY ? 1 - v : v) * h))
            const i = (y * w + x) * 4
            if (srgb) target.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, SRGBColorSpace)
            else target.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255)
            return true
        },
    }
}

/**
 * A material extension for PointsMaterial2 that moves the points in the vertex shader (they need a `normal` and an
 * `effectsRandom` attribute): away from the pointer's ray
 * (a tunnel through the model where the pointer is), out along their normals and a random direction (explode), and up
 * and down in a wave. Points near the pointer glow.
 */
function createEffectsExtension() {
    const uniforms = {
        effectsPointerOrigin: {value: new Vector3()},
        effectsPointerDir: {value: new Vector3(0, 0, -1)},
        effectsPointerStrength: {value: 0},
        effectsPushRadius: {value: 0.35},
        effectsExplode: {value: 1},
        effectsWave: {value: 0.3},
        effectsTime: {value: 0},
    }
    const extension: MaterialExtension = {
        isCompatible: (material) => !!(material as any).isPointsMaterial2,
        extraUniforms: uniforms,
        computeCacheKey: () => 'pointEffects',
        parsVertexSnippet: `
            uniform vec3 effectsPointerOrigin;
            uniform vec3 effectsPointerDir;
            uniform float effectsPointerStrength;
            uniform float effectsPushRadius;
            uniform float effectsExplode;
            uniform float effectsWave;
            uniform float effectsTime;
            attribute float effectsRandom;
            varying float vEffectsGlow;
        `,
        parsFragmentSnippet: `
            varying float vEffectsGlow;
        `,
        shaderExtender: (shader) => {
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', `
                {
                    float r = effectsRandom;
                    vec3 n = normalize( normal );
                    // explode: out along the normal and a random direction, each point at its own speed
                    vec3 randomDir = normalize( vec3( sin( r * 91.7 ), cos( r * 47.3 ), sin( r * 13.1 + 1.7 ) ) );
                    transformed += ( n * 0.6 + randomDir ) * effectsExplode * ( 0.4 + 1.6 * r * r );
                    // wave: up and down along the normal, travelling across the model
                    transformed += n * sin( effectsTime * 2.0 + transformed.y * 6.0 + r * 6.2831 ) * effectsWave * 0.015;
                    // pointer: away from its ray (given in the object's space), with a smooth falloff
                    vec3 toPoint = transformed - effectsPointerOrigin;
                    vec3 away = toPoint - effectsPointerDir * dot( toPoint, effectsPointerDir );
                    float d = length( away );
                    float push = effectsPointerStrength * ( 1.0 - smoothstep( 0.0, effectsPushRadius, d ) );
                    vec3 pushDir = d > 1e-5 ? away / d : n;
                    transformed += pushDir * push * effectsPushRadius * ( 0.8 + 0.4 * r );
                    vEffectsGlow = push;
                }
            `, {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'outgoingLight = diffuseColor.rgb;', `
                diffuseColor.rgb += vec3( 0.25, 0.6, 1.0 ) * vEffectsGlow * 0.8;
            `, {prepend: true})
        },
    }
    return {extension, uniforms}
}

_testStart()
init().finally(_testFinish)
