import {
    _testFinish, _testStart,
    AmbientLight2,
    BufferGeometry2,
    DataTexture,
    DirectionalLight2,
    Float32BufferAttribute,
    LinearFilter,
    LightProbe,
    LinearMipmapLinearFilter,
    LoadingScreenPlugin,
    Mesh2,
    NoColorSpace,
    ObjectSpaceNormalMap,
    OrbitControls3,
    PCFSoftShadowMap,
    PhysicalMaterial,
    PointLight2,
    Raycaster,
    RGBAFormat,
    shaderReplaceString,
    SRGBColorSpace,
    ThreeViewer,
    UnlitMaterial,
    Vector2,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'
import {
    fitLighting,
    LightingEstimate,
    linearToSrgb,
    MarigoldResult,
    MarigoldTask,
    MarigoldWeb,
    shadingScale,
    srgbToLinear,
} from 'webgpu-marigold'

// A photo and its Marigold v1.1 maps (normals, depth, albedo, roughness, metallic, and from the lighting model linear
// albedo and shading), precomputed in fp32 at 768 px.
// Photo: "Gray Fabric Sofa Placed Indoor" by Viaceslav Kat, Pexels License (https://www.pexels.com/photo/1571468/)
const SAMPLE = {
    photo: 'https://files.threepipe.org/a/c5873f52/marigold-relight-sample-photo.jpg',
    albedo: 'https://files.threepipe.org/a/54d3f110/marigold-relight-sample-albedo.png',
    normals: 'https://files.threepipe.org/a/7e8b050e/marigold-relight-sample-normals.png',
    material: 'https://files.threepipe.org/a/0c09a8f7/marigold-relight-sample-material.png', // G roughness, B metallic (linear)
    depth: 'https://files.threepipe.org/a/a43d6a59/marigold-relight-sample-depth-rg16.png', // 16-bit depth in R (high) and G (low), 0 near
    albedoLin: 'https://files.threepipe.org/a/360e2001/marigold-relight-sample-albedo-lin.png', // linear albedo, stored sRGB-encoded
    shading: 'https://files.threepipe.org/a/aa08485f/marigold-relight-sample-shading.png', // linear shading / its max, stored sRGB-encoded
}
const ORT_DIST = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/' // the wasm files of the onnxruntime-web build in the import map
const MAX_SIZE = 1600 // long edge of the photo and the maps

/** The photo and its maps, all W x H, rows top to bottom. */
interface Maps {
    width: number, height: number
    photo: Uint8ClampedArray // RGBA, sRGB
    albedo: Uint8ClampedArray // RGBA, sRGB
    normals: Uint8ClampedArray // RGBA, camera space x/y/z * 0.5 + 0.5 (x right, y up, z towards the camera)
    material: Uint8ClampedArray // RGBA, G roughness, B metallic
    depth: Float32Array // 0 near .. 1 far, affine-invariant
    albedoLin: Uint8ClampedArray // RGBA, linear albedo of the lighting model, stored sRGB-encoded
    shading: Uint8ClampedArray // RGBA, linear shading / shadingMax, stored sRGB-encoded (photo ≈ albedoLin * k * shading + residual)
    shadingMax: number
}

async function readImage(src: string | Blob, maxSize = MAX_SIZE) {
    const blob = typeof src === 'string' ? await fetch(src).then(async r => {
        if (!r.ok) throw new Error(`${r.status} ${src}`)
        return r.blob()
    }) : src
    // raw values: the maps are data, not colours
    const bmp = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'})
    const s = Math.min(1, maxSize / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s)
    const ctx = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true})!
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    return ctx.getImageData(0, 0, w, h)
}

async function loadSample(): Promise<Maps> {
    const [photo, albedo, normals, material, depth, albedoLin, shading] = await Promise.all(
        [SAMPLE.photo, SAMPLE.albedo, SAMPLE.normals, SAMPLE.material, SAMPLE.depth, SAMPLE.albedoLin, SAMPLE.shading].map(async u => readImage(u)))
    const d = new Float32Array(depth.width * depth.height)
    for (let i = 0; i < d.length; i++) d[i] = (depth.data[4 * i] << 8 | depth.data[4 * i + 1]) / 65535
    return {width: photo.width, height: photo.height, photo: photo.data, albedo: albedo.data, normals: normals.data, material: material.data, depth: d,
        albedoLin: albedoLin.data, shading: shading.data, shadingMax: 1}
}

/** A photo with no maps yet: flat, facing the camera, the photo as albedo. */
function flatMaps(photo: ImageData): Maps {
    const n = photo.width * photo.height
    const normals = new Uint8ClampedArray(4 * n), material = new Uint8ClampedArray(4 * n)
    for (let i = 0; i < n; i++) {
        normals.set([128, 128, 255, 255], 4 * i)
        material.set([255, 200, 0, 255], 4 * i)
    }
    return {width: photo.width, height: photo.height, photo: photo.data, albedo: photo.data, normals, material, depth: new Float32Array(n).fill(0.5),
        albedoLin: photo.data, shading: new Uint8ClampedArray(4 * n).fill(255), shadingMax: 1}
}

/** The 99.9th percentile of a few samples of arr, for normalising shading into 8 bits. */
function highValue(arr: Float32Array) {
    const s: number[] = []
    for (let i = 0; i < arr.length; i += 17) s.push(arr[i])
    s.sort((a, b) => a - b)
    return Math.max(s[Math.floor(0.999 * (s.length - 1))] || 1, 1e-4)
}

const SRGB_TO_LINEAR = Float32Array.from({length: 256}, (_, i) => srgbToLinear(i / 255))

/**
 * The light in the photo, from the lighting model's albedo and shading and the normals: the scale k for which
 * photo ≈ albedo * k * shading, and a fit of the irradiance π * k * shading (SH, and ambient + main light).
 */
function estimateLighting(maps: Maps): {scale: number, fit: LightingEstimate} {
    const n = maps.width * maps.height
    const A = new Float32Array(3 * n), S = new Float32Array(3 * n), N = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) {
        const nx = maps.normals[4 * i] / 127.5 - 1, ny = maps.normals[4 * i + 1] / 127.5 - 1, nz = maps.normals[4 * i + 2] / 127.5 - 1
        const l = Math.hypot(nx, ny, nz) || 1
        N[3 * i] = nx / l; N[3 * i + 1] = ny / l; N[3 * i + 2] = nz / l
        for (let c = 0; c < 3; c++) {
            A[3 * i + c] = SRGB_TO_LINEAR[maps.albedoLin[4 * i + c]]
            S[3 * i + c] = SRGB_TO_LINEAR[maps.shading[4 * i + c]] * maps.shadingMax
        }
    }
    const k = shadingScale(maps.photo, A, S, 7)
    for (let i = 0; i < S.length; i++) S[i] *= k
    return {scale: k * maps.shadingMax, fit: fitLighting(N, S, {step: 5})}
}

/** Writes Marigold's float maps into the 8-bit maps. */
function applyResult(maps: Maps, task: MarigoldTask, r: MarigoldResult) {
    const n = maps.width * maps.height, u8 = (v: number) => v * 255 + 0.5
    if (task === 'depth') maps.depth = r.maps.depth
    if (task === 'normals') {
        const s = r.maps.normals, o = new Uint8ClampedArray(4 * n)
        for (let i = 0; i < n; i++) o.set([u8(s[3 * i] * 0.5 + 0.5), u8(s[3 * i + 1] * 0.5 + 0.5), u8(s[3 * i + 2] * 0.5 + 0.5), 255], 4 * i)
        maps.normals = o
    }
    if (task === 'appearance') {
        const a = r.maps.albedo, ro = r.maps.roughness, me = r.maps.metallic
        const albedo = new Uint8ClampedArray(4 * n), material = new Uint8ClampedArray(4 * n)
        for (let i = 0; i < n; i++) {
            albedo.set([u8(a[3 * i]), u8(a[3 * i + 1]), u8(a[3 * i + 2]), 255], 4 * i)
            material.set([255, u8(ro[i]), u8(me[i]), 255], 4 * i)
        }
        maps.albedo = albedo
        maps.material = material
    }
    if (task === 'lighting') {
        const a = r.maps.albedo, s = r.maps.shading, smax = highValue(s), enc = (v: number) => u8(linearToSrgb(Math.min(Math.max(v, 0), 1)))
        const albedoLin = new Uint8ClampedArray(4 * n), shading = new Uint8ClampedArray(4 * n)
        for (let i = 0; i < n; i++) {
            albedoLin.set([enc(a[3 * i]), enc(a[3 * i + 1]), enc(a[3 * i + 2]), 255], 4 * i)
            shading.set([enc(s[3 * i] / smax), enc(s[3 * i + 1] / smax), enc(s[3 * i + 2] / smax), 255], 4 * i)
        }
        maps.albedoLin = albedoLin
        maps.shading = shading
        maps.shadingMax = smax
    }
}

function makeTexture(data: Uint8ClampedArray, w: number, h: number, srgb: boolean) {
    // DataTexture rows go up from uv.y = 0 (no flipY): the top row of the image is at v = 0, see the uvs of the mesh
    const t = new DataTexture(new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength), w, h, RGBAFormat)
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    t.generateMipmaps = true
    t.minFilter = LinearMipmapLinearFilter
    t.magFilter = LinearFilter
    t.anisotropy = 4
    t.needsUpdate = true
    return t
}

const settings = {
    // relit: the photo's own light plus the edits (no edit shows the photo as it is); pbr: the maps alone, lit in 3D
    view: 'relit' as 'relit' | 'pbr' | 'photo' | 'albedo' | 'normals' | 'roughness' | 'metallic' | 'depth' | 'shading',
    photoLight: 1, // gain of the light in the photo (relit view)
    moveMainLight: false, // take the estimated main light out of the photo and add it back from mainAzimuth/mainElevation
    mainAzimuth: 0, // degrees, around the vertical, 0 = from the camera
    mainElevation: 0, // degrees
    pbrLighting: 'environment' as 'environment' | 'estimated' | 'estimated-sun', // pbr view: env map, the fitted SH light probe, or ambient + main light
    fov: 50, // vertical field of view assumed for the photo
    near: 1, // distance of depth 0
    range: 2.5, // distance from depth 0 to depth 1
    cutEdges: false, // leave gaps at depth jumps instead of stretched triangles
    lightFollows: true,
    lightDistance: 0.5,
    // Run Marigold
    tasks: {depth: true, normals: true, appearance: true, lighting: true} as Record<MarigoldTask, boolean>,
    steps: 4,
    tinyDecoder: false,
    status: 'Sample maps (precomputed)',
}

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        plugins: [new LoadingScreenPlugin({preset: 'Paper', colors: ['#f2a33a', '#7c8790', '#3f5d4c']})],
    })
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})
    viewer.scene.environmentIntensity = 0.25
    viewer.scene.backgroundColor?.set('#141414')

    const material = new PhysicalMaterial({roughness: 1, metalness: 1})
    material.normalMapType = ObjectSpaceNormalMap // the mesh is in the camera's frame, as Marigold's normals
    const flat = new UnlitMaterial()
    const mesh = new Mesh2<BufferGeometry2, PhysicalMaterial | UnlitMaterial>(new BufferGeometry2(), material)
    mesh.receiveShadow = true
    viewer.scene.addObject(mesh)
    // The shadows come from a copy cut at the depth jumps, drawn only in the shadow map: the triangles stretched across
    // a jump (from the edge of an object to the wall behind it) are not surfaces and would cast long false shadows
    const casterMaterial = new PhysicalMaterial()
    casterMaterial.colorWrite = false
    casterMaterial.depthWrite = false
    const caster = new Mesh2(new BufferGeometry2(), casterMaterial)
    caster.castShadow = true
    caster.name = 'Shadow caster'
    viewer.scene.addObject(caster)

    const light = viewer.scene.addObject(new PointLight2(0xffe2b8, 3))
    light.distance = 0
    light.decay = 2
    light.castShadow = true
    light.shadowMapSize.setScalar(1024)
    light.shadowNear = 0.05
    light.shadowFar = 20
    light.shadow.bias = -0.002
    light.shadow.normalBias = 0.01

    // The lights estimated from the photo: its main light (moved in the relit view, or with the ambient in the pbr view)
    // and its SH irradiance as a light probe (pbr view). The fit is in the camera's frame at rest, which is the world's.
    const sun = viewer.scene.addObject(new DirectionalLight2(0xffffff, 1))
    sun.castShadow = true
    sun.shadowMapSize.setScalar(2048)
    sun.shadowFrustum = 4
    sun.shadow.bias = -0.001
    sun.shadow.normalBias = 0.01
    sun.visible = false
    const ambient = viewer.scene.addObject(new AmbientLight2(0xffffff, 1))
    ambient.visible = false
    const probe = new LightProbe()
    probe.visible = false
    viewer.scene.add(probe)
    let lighting: {scale: number, fit: LightingEstimate} | null = null

    // Relit view: out = gain * (photo - main light taken out) + the light of the added lights (point light, moved main
    // light). The photo is linear, from the GPU's sRGB decode; with no edit (gain 1, nothing taken out, no added light)
    // this is the photo. The main light is taken out only as far as the photo has it, so its shadows stay dark:
    // albedo / π * min(irradiance - ambient, main light irradiance), the irradiance being π * k * shading.
    const photoLight = {
        tPhotoLight: {value: null as DataTexture | null},
        tShading: {value: null as DataTexture | null},
        uShadingScale: {value: 1},
        uPhotoGain: {value: 1},
        uPhotoMix: {value: 1},
        uMainRemove: {value: 0},
        uMainDir: {value: new Vector3(0, 0, 1)},
        uMainColor: {value: new Vector3()},
        uAmbient: {value: new Vector3()},
    }
    material.registerMaterialExtensions([{
        extraUniforms: photoLight,
        parsFragmentSnippet: `
            uniform sampler2D tPhotoLight;
            uniform sampler2D tShading;
            uniform float uShadingScale;
            uniform float uPhotoGain;
            uniform float uPhotoMix;
            uniform float uMainRemove;
            uniform vec3 uMainDir;
            uniform vec3 uMainColor;
            uniform vec3 uAmbient;
        `,
        shaderExtender: (shader) => {
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <opaque_fragment>', `
            #ifdef USE_MAP // the maps are set once the photo is loaded
            if (uPhotoMix > 0.5) {
                vec3 photoLinear = texture2D(tPhotoLight, vMapUv).rgb;
                vec3 photoIrradiance = PI * uShadingScale * texture2D(tShading, vMapUv).rgb;
                vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
                vec3 mainIrradiance = uMainColor * max(dot(worldNormal, uMainDir), 0.0);
                vec3 mainOut = diffuseColor.rgb * RECIPROCAL_PI * min(max(photoIrradiance - uAmbient, 0.0), mainIrradiance);
                outgoingLight += uPhotoGain * max(photoLinear - uMainRemove * mainOut, 0.0);
            }
            #endif
            `, {prepend: true})
        },
        isCompatible: (m) => m === material,
        computeCacheKey: 'marigold-photo-light',
    }])

    let maps: Maps = await loadSample()
    let textures: Record<'photo' | 'albedo' | 'normals' | 'material' | 'albedoLin' | 'shading', DataTexture> | null = null
    let viewTexture: DataTexture | null = null

    function updateTextures() {
        if (textures) Object.values(textures).forEach(t => t.dispose())
        const {width: w, height: h} = maps
        textures = {
            photo: makeTexture(maps.photo, w, h, true),
            albedo: makeTexture(maps.albedo, w, h, true),
            normals: makeTexture(maps.normals, w, h, false),
            material: makeTexture(maps.material, w, h, false),
            albedoLin: makeTexture(maps.albedoLin, w, h, true), // sRGB-encoded: the GPU decodes it to linear
            shading: makeTexture(maps.shading, w, h, true),
        }
        material.normalMap = textures.normals
        material.roughnessMap = textures.material // three.js reads roughness from G
        material.metalnessMap = textures.material // and metalness from B
        photoLight.tPhotoLight.value = textures.photo
        photoLight.tShading.value = textures.shading
        lighting = estimateLighting(maps)
        console.log('Marigold lighting', lighting.scale, lighting.fit)
        const d = lighting.fit.direction
        settings.mainAzimuth = Math.round(Math.atan2(d[0], d[2]) * 180 / Math.PI)
        settings.mainElevation = Math.round(Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180 / Math.PI)
        updateView()
    }

    // The lights of the current view, from the settings and the lighting estimate
    function updateLights() {
        const relit = settings.view === 'relit', pbr = settings.view === 'pbr', fit = lighting?.fit
        // relit: the albedo of the lighting model, which goes with its shading; pbr: the albedo of the appearance model
        const map = relit ? textures!.albedoLin : textures!.albedo
        if (material.map !== map) {
            material.map = map
            material.setDirty()
        }
        photoLight.uPhotoMix.value = relit ? 1 : 0
        photoLight.uPhotoGain.value = settings.photoLight
        photoLight.uShadingScale.value = lighting?.scale ?? 1
        photoLight.uMainRemove.value = relit && settings.moveMainLight ? 1 : 0
        if (fit) {
            photoLight.uMainDir.value.fromArray(fit.direction)
            photoLight.uMainColor.value.fromArray(fit.directional)
            photoLight.uAmbient.value.fromArray(fit.ambient)
            // three.js lights give irradiance color * intensity (* n.l), as the fit
            const m = Math.max(...fit.directional, 1e-6), a = Math.max(...fit.ambient, 1e-6)
            sun.color.setRGB(fit.directional[0] / m, fit.directional[1] / m, fit.directional[2] / m)
            sun.intensity = m
            ambient.color.setRGB(fit.ambient[0] / a, fit.ambient[1] / a, fit.ambient[2] / a)
            ambient.intensity = a
            fit.sh.forEach((c, i) => probe.sh.coefficients[i].set(c[0], c[1], c[2]))
        }
        const az = settings.mainAzimuth * Math.PI / 180, el = settings.mainElevation * Math.PI / 180
        const center = new Vector3(0, 0, -(settings.near + settings.range * 0.5))
        sun.position.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).multiplyScalar(5).add(center)
        sun.lookAt(center)
        sun.visible = !!fit && (relit && settings.moveMainLight || pbr && settings.pbrLighting === 'estimated-sun')
        ambient.visible = !!fit && pbr && settings.pbrLighting === 'estimated-sun'
        probe.visible = !!fit && pbr && settings.pbrLighting === 'estimated'
        sun.setDirty()
        ambient.setDirty()
        viewer.setDirty()
    }

    // The debug views show the values of a map as they are (an sRGB texture is not converted for the screen)
    function updateView() {
        viewTexture?.dispose()
        viewTexture = null
        const v = settings.view
        if (v === 'relit' || v === 'pbr') {
            mesh.material = material
            // the env map would be extra light on top of the photo: off in the relit view (its slider can add it)
            viewer.scene.environmentIntensity = v === 'pbr' && settings.pbrLighting === 'environment' ? 0.25 : 0
            updateLights()
        } else {
            let tex = v === 'photo' ? textures!.photo : v === 'albedo' ? textures!.albedo : v === 'shading' ? textures!.shading : null
            if (!tex) {
                const n = maps.width * maps.height, o = new Uint8ClampedArray(4 * n)
                for (let i = 0; i < n; i++) {
                    const g = v === 'roughness' ? maps.material[4 * i + 1] : v === 'metallic' ? maps.material[4 * i + 2] : 255 * (1 - maps.depth[i])
                    if (v === 'normals') o.set(maps.normals.subarray(4 * i, 4 * i + 4), 4 * i)
                    else o.set([g, g, g, 255], 4 * i)
                }
                tex = viewTexture = makeTexture(o, maps.width, maps.height, true)
            }
            flat.map = tex
            flat.setDirty()
            mesh.material = flat
        }
        viewer.setDirty()
    }

    // A grid in the camera's frame: each vertex is moved along its pixel's ray to the distance near + depth * range
    function updateMesh() {
        const {width: W, height: H, depth} = maps
        const gw = 320, gh = Math.max(2, Math.round(gw * H / W))
        const ty = Math.tan(settings.fov * Math.PI / 360), tx = ty * W / H
        const pos = new Float32Array((gw + 1) * (gh + 1) * 3), uv = new Float32Array((gw + 1) * (gh + 1) * 2), z = new Float32Array((gw + 1) * (gh + 1))
        for (let j = 0, k = 0; j <= gh; j++) for (let i = 0; i <= gw; i++, k++) {
            const u = i / gw, v = j / gh // v from the top
            // bilinear depth at the pixel centre
            const px = Math.min(Math.max(u * W - 0.5, 0), W - 1), py = Math.min(Math.max(v * H - 0.5, 0), H - 1)
            const x0 = Math.floor(px), y0 = Math.floor(py), x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1), fx = px - x0, fy = py - y0
            const d = (depth[y0 * W + x0] * (1 - fx) + depth[y0 * W + x1] * fx) * (1 - fy) + (depth[y1 * W + x0] * (1 - fx) + depth[y1 * W + x1] * fx) * fy
            const zz = z[k] = settings.near + d * settings.range
            pos.set([(2 * u - 1) * tx * zz, (1 - 2 * v) * ty * zz, -zz], 3 * k)
            uv.set([u, v], 2 * k)
        }
        // a triangle across a depth jump: its far vertex is more than 6% further than its near one
        const full: number[] = [], cut: number[] = []
        for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
            const a = j * (gw + 1) + i, b = a + 1, c = a + gw + 1, d = c + 1
            for (const [p, q, r] of [[a, c, b], [b, c, d]]) {
                full.push(p, q, r)
                if (Math.max(z[p], z[q], z[r]) <= 1.06 * Math.min(z[p], z[q], z[r])) cut.push(p, q, r)
            }
        }
        const position = new Float32BufferAttribute(pos, 3)
        const g = new BufferGeometry2()
        g.setAttribute('position', position)
        g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
        g.setIndex(settings.cutEdges ? cut : full)
        g.computeVertexNormals() // for the shadow's normal bias; the shading uses the normal map
        const gc = new BufferGeometry2()
        gc.setAttribute('position', position)
        gc.setAttribute('normal', g.getAttribute('normal'))
        gc.setIndex(cut)
        for (const [o, geom] of [[mesh, g], [caster, gc]] as const) {
            const old = o.geometry
            o.geometry = geom
            old.dispose()
            o.setDirty()
        }
        updateLights() // the main light aims at the middle of the mesh
    }

    function resetCamera() {
        const cam = viewer.scene.mainCamera
        cam.fov = settings.fov
        cam.position.set(0, 0, 0)
        cam.target.set(0, 0, -(settings.near + settings.range * 0.5))
        cam.setDirty()
        light.position.set(0.4, 0.3, -settings.near * 0.7)
        light.setDirty()
    }

    const controls = viewer.scene.mainCamera.controls as OrbitControls3
    // the depth mesh has only the front: keep the view close to the photo's
    controls.minAzimuthAngle = -0.35
    controls.maxAzimuthAngle = 0.35
    controls.minPolarAngle = Math.PI / 2 - 0.2
    controls.maxPolarAngle = Math.PI / 2 + 0.2
    controls.enablePan = false
    controls.minDistance = 0.3
    controls.maxDistance = 6

    updateTextures()
    updateMesh()
    resetCamera()

    // The light follows the pointer over the photo, a little in front of the surface
    const raycaster = new Raycaster(), pointer = new Vector2(), toCamera = new Vector3()
    viewer.canvas.addEventListener('pointermove', (e) => {
        if (!settings.lightFollows || e.buttons) return
        const r = viewer.canvas.getBoundingClientRect()
        pointer.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1)
        raycaster.setFromCamera(pointer, viewer.scene.mainCamera)
        const hit = raycaster.intersectObject(mesh, false)[0]
        if (!hit) return
        toCamera.copy(viewer.scene.mainCamera.position).sub(hit.point).normalize()
        light.position.copy(hit.point).addScaledVector(toCamera, settings.lightDistance)
        light.setDirty()
    })

    function setPhoto(m: Maps, status: string) {
        maps = m
        settings.status = status
        updateTextures()
        updateMesh()
        resetCamera()
    }

    async function openPhoto(file: Blob) {
        setPhoto(flatMaps(await readImage(file)), 'New photo: press Run Marigold')
    }
    const fileInput = document.createElement('input')
    fileInput.type = 'file'
    fileInput.accept = 'image/*'
    fileInput.onchange = async() => {
        const f = fileInput.files?.[0]
        fileInput.value = '' // the same file again is a change too
        if (f) await openPhoto(f)
    }
    window.addEventListener('dragover', e => e.preventDefault())
    window.addEventListener('drop', async(e) => {
        e.preventDefault()
        const f = e.dataTransfer?.files[0]
        if (f && f.type.startsWith('image/')) await openPhoto(f)
    })

    // Marigold in the browser: onnxruntime-web on WebGPU, fp16 models from threepipe cloud (about 1.8 GB per task)
    let marigold: MarigoldWeb | null = null
    let running = false
    async function runMarigold() {
        if (running) return
        const tasks = (['depth', 'normals', 'appearance', 'lighting'] as MarigoldTask[]).filter(t => settings.tasks[t])
        if (!tasks.length) return
        if (!await MarigoldWeb.isSupported()) {
            await viewer.dialog.alert('Marigold needs WebGPU with 16-bit float shaders (shader-f16): try a recent Chrome or Edge.')
            return
        }
        if (!await viewer.dialog.confirm(`Run Marigold (${tasks.join(', ')})? This downloads about ${(0.16 + 1.73 * tasks.length).toFixed(1)} GB of models (cached by the browser where it can) and needs about 3 GB of GPU memory.`)) return
        running = true
        try {
            if (!marigold) {
                const ort = await import('onnxruntime-web/webgpu')
                ort.env.wasm.wasmPaths = ORT_DIST
                marigold = new MarigoldWeb({ort})
            }
            const m = maps, decoder = settings.tinyDecoder ? 'tiny' : 'full'
            for (const task of tasks) {
                await marigold.load(task, p => {
                    settings.status = `${task}: ${p.cached ? 'reading' : 'downloading'} ${p.key} ${(p.loaded / 1e6).toFixed(0)} / ${(p.total / 1e6).toFixed(0)} MB`
                }, {decoder})
                settings.status = `${task}: running`
                const r = await marigold.predict(m.photo, m.width, m.height, {task, steps: settings.steps, decoder,
                    onStep: (i, n) => { settings.status = `${task}: step ${i} / ${n}` }})
                console.log('Marigold', task, r.timings)
                if (maps !== m) break // another photo was opened
                applyResult(m, task, r)
                updateTextures()
                if (task === 'depth') updateMesh()
            }
            settings.status = maps === m ? 'Done: ' + tasks.join(', ') : 'Stopped: a new photo was opened'
        } catch (e) {
            console.error(e)
            settings.status = 'Error: ' + (e as Error).message
        } finally {
            await marigold?.dispose() // free the GPU memory of the models for rendering
            running = false
        }
    }

    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    ui.appendChild(light.uiConfig)
    ui.appendChild(viewer.scene.uiConfig)

    // What the canvas shows, as a formula of the maps and lights in use (read by the card on every frame).
    // "albedo × (…)" is the PBR shading of the material by those lights: diffuse, and specular from roughness and metallic.
    const n2 = (v: number) => +v.toFixed(2)
    const render = {
        get formula() {
            const v = settings.view
            if (v !== 'relit' && v !== 'pbr') return {
                photo: 'photo', albedo: 'albedo (appearance model, sRGB)', normals: 'normals × 0.5 + 0.5 (camera space)',
                roughness: 'roughness', metallic: 'metallic', depth: '1 − depth (white is near)', shading: 'shading / its max (lighting model, sRGB-encoded)',
            }[v]
            const lights: string[] = []
            if (v === 'pbr' && probe.visible) lights.push('SH probe')
            if (ambient.visible) lights.push('ambient')
            if (sun.visible) lights.push(`main light (${settings.mainAzimuth}°, ${settings.mainElevation}°)`)
            if (viewer.scene.environmentIntensity > 0) lights.push(`${n2(viewer.scene.environmentIntensity)} × env map`)
            if (light.intensity > 0) lights.push(`${n2(light.intensity)} × point light`)
            const lit = lights.length ? `albedo × (${lights.join(' + ')})` : ''
            if (v === 'pbr') return lit || '0 (no light)'
            const g = settings.photoLight
            if (g === 0) return lit || '0 (no light)'
            const base = settings.moveMainLight ? '(photo − old main light)' : 'photo'
            const photo = g === 1 ? base : `${n2(g)} × ${base}`
            return lit ? `${photo} + ${lit}` : photo
        },
    }

    createExampleCard(viewer, {
        description: [
            'Relights a photo in 3D with the maps Marigold v1.1 predicts from it: depth makes the mesh, normals, albedo, roughness and metallic make the material. Move the pointer to move the light.',
            'Relit keeps the light of the photo (with no edit it is the photo) and adds the edits: a light, the photo light gain, or its main light moved, estimated from the shading and normals. PBR shows the maps alone, lit by an env map or the estimated light.',
            'Render shows what the canvas is: "albedo × (lights)" is the material shaded by those lights (diffuse, and specular from roughness and metallic). Relit uses the albedo of the lighting model, PBR the albedo of the appearance model.',
            'Run Marigold computes the maps in the browser (WebGPU, onnxruntime-web). Open or drop a photo of your own. Sample photo by Viaceslav Kat (Pexels).',
        ],
        actions: [
            {type: 'dropdown', label: 'View', property: [settings, 'view'], onChange: updateView, children: [
                'relit', 'pbr', 'photo', 'albedo', 'normals', 'roughness', 'metallic', 'depth', 'shading'].map(v => ({label: v === 'pbr' ? 'PBR' : v[0].toUpperCase() + v.slice(1), value: v}))},
            {type: 'monitor', label: 'Render', property: [render, 'formula']},
            {type: 'checkbox', label: 'Light follows pointer', property: [settings, 'lightFollows']},
            {type: 'slider', label: 'Light intensity', bounds: [0, 10], stepSize: 0.1, property: [light, 'intensity'], onChange: () => light.setDirty()},
            {type: 'slider', label: 'Environment', bounds: [0, 2], stepSize: 0.05, property: [viewer.scene, 'environmentIntensity'], onChange: () => viewer.setDirty()},
            {type: 'folder', label: 'Light of the photo', children: [
                {type: 'slider', label: 'Photo light', bounds: [0, 2], stepSize: 0.05, property: [settings, 'photoLight'], onChange: updateLights},
                {type: 'checkbox', label: 'Move main light', property: [settings, 'moveMainLight'], onChange: updateLights},
                {type: 'slider', label: 'Main light azimuth', bounds: [-180, 180], stepSize: 1, property: [settings, 'mainAzimuth'], onChange: updateLights},
                {type: 'slider', label: 'Main light elevation', bounds: [-90, 90], stepSize: 1, property: [settings, 'mainElevation'], onChange: updateLights},
                {type: 'dropdown', label: 'PBR lighting', property: [settings, 'pbrLighting'], onChange: updateView, children: [
                    {label: 'Environment map', value: 'environment'}, {label: 'Estimated (SH probe)', value: 'estimated'}, {label: 'Estimated (ambient + main light)', value: 'estimated-sun'}]},
            ]},
            {type: 'folder', label: 'Depth mesh', children: [
                {type: 'slider', label: 'Field of view', bounds: [20, 90], stepSize: 1, property: [settings, 'fov'], onChange: () => { updateMesh(); resetCamera() }},
                {type: 'slider', label: 'Depth range', bounds: [0.2, 6], stepSize: 0.1, property: [settings, 'range'], onChange: () => updateMesh()},
                {type: 'checkbox', label: 'Cut at depth jumps', property: [settings, 'cutEdges'], onChange: () => updateMesh()},
                {type: 'button', label: 'Reset view', icon: 'rotate-ccw', value: resetCamera},
            ]},
            {type: 'folder', label: 'Marigold', children: [
                {type: 'button', label: 'Open photo', icon: 'image', value: () => fileInput.click()},
                {type: 'checkbox', label: 'Depth', property: [settings.tasks, 'depth']},
                {type: 'checkbox', label: 'Normals', property: [settings.tasks, 'normals']},
                {type: 'checkbox', label: 'Albedo and material', property: [settings.tasks, 'appearance']},
                {type: 'checkbox', label: 'Lighting (albedo, shading)', property: [settings.tasks, 'lighting']},
                {type: 'slider', label: 'Steps', bounds: [1, 4], stepSize: 1, property: [settings, 'steps']},
                {type: 'checkbox', label: 'Tiny decoder (fast, approximate)', property: [settings, 'tinyDecoder']},
                {type: 'button', label: 'Run Marigold', icon: 'play', value: runMarigold},
                {type: 'monitor', label: 'Status', property: [settings, 'status']},
            ]},
        ],
    })
}

_testStart()
init().finally(_testFinish)
