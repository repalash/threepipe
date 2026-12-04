// The thumbnail and video of a model, one setup for all (scripts/sample-assets/render-catalog.mjs). Set before the model
// loads: no ground and a transparent background, so a model that has its own ground or background keeps it.
import {
    Box3,
    Color,
    DataUtils,
    HalfFloatType,
    RGBAFormat,
    DirectionalLight2,
    PCFSoftShadowMap,
    HemisphereLight2,
    Mesh,
    Object3D,
    PhysicalMaterial,
    SphereGeometry,
    CanvasRecorderPlugin,
    ChromaticAberrationPlugin,
    ClearcoatTintPlugin,
    CustomBumpMapPlugin,
    FilmicGrainPlugin,
    FragmentClippingExtensionPlugin,
    NoiseBumpMaterialPlugin,
    ParallaxMappingPlugin,
    VignettePlugin,
    GBufferPlugin,
    GLTFAnimationPlugin,
    GLTFMeshOptDecodePlugin,
    KTX2LoadPlugin,
    KTXLoadPlugin,
    PLYLoadPlugin,
    Rhino3dmLoadPlugin,
    STLLoadPlugin,
    USDZLoadPlugin,
    PopmotionPlugin,
    ProgressivePlugin,
    SSAAPlugin,
    SSAOPlugin,
    ThreeViewer,
    TonemapPlugin,
    Vector3,
} from 'threepipe'
import {extraImportPlugins} from '@threepipe/plugins-extra-importers'
import {BlendLoadPlugin} from '@threepipe/plugin-blend-importer'
import {GaussianSplattingPlugin} from '@threepipe/plugin-gaussian-splatting'
import {B3DMLoadPlugin, CMPTLoadPlugin, I3DMLoadPlugin, PNTSLoadPlugin, TilesRendererPlugin} from '@threepipe/plugin-3d-tiles-renderer'
import {AdvancedGroundPlugin, AnisotropyPlugin, BloomPlugin, DepthOfFieldPlugin, SSContactShadowsPlugin, SSGIPlugin, SSReflectionPlugin, TemporalAAPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'

const query = new URLSearchParams(location.search)
const url = query.get('m')!
const size = parseInt(query.get('size') ?? '512')
const videoSeconds = parseFloat(query.get('video') ?? '3') // 0: no video
// the extension to load it as, when the URL's own doesn't pick the loader (metadata.files[].load_as in the catalog)
const loadAs = query.get('format') ?? undefined
// model, hdri (chrome and matte balls in front of it) or material (a sphere with it, under the studio HDRI)
const kind = query.get('kind') ?? 'model'
// where the camera looks from before it fits the view: a three-quarter view of a model, eye level for an HDRI
const DIRECTIONS: Record<string, number[]> = {model: [1, 0.45, 1.5], hdri: [0, 0.12, 1], material: [0, 0.35, 1]}
// material mode: a model to show the material on (a shader ball) and the name of its material to replace; else a sphere.
// Parts named in ballHide (material or node names, comma separated) are hidden (a floor, a second variant)
// hdri mode: 'auto' exposes the preview from the HDRI's own brightness (sources that don't normalise their HDRIs), else a number
const exposureParam = query.get('exposure') ?? undefined
/** The preview exposure of an HDRI from its log-average luminance (Reinhard's key, 0.18: the median of Poly Haven's HDRIs, which look right at exposure 1) */
function autoExposure(texture: any) {
    const data = texture?.image?.data
    if (!data) return 1
    const half = texture.type === HalfFloatType, f = half ? DataUtils.fromHalfFloat : (v: number) => v
    const step = texture.format === RGBAFormat ? 4 : 3
    let sum = 0, n = 0
    for (let i = 0; i < data.length; i += step * 4) { // every 4th pixel is plenty
        const l = 0.2126 * f(data[i]) + 0.7152 * f(data[i + 1]) + 0.0722 * f(data[i + 2])
        if (Number.isFinite(l)) {
            sum += Math.log(1e-4 + Math.max(l, 0))
            n++
        }
    }
    const e = 0.18 / Math.exp(sum / Math.max(n, 1))
    return Math.round(Math.min(256, Math.max(1 / 64, e)) * 1000) / 1000
}
let previewExposure: number | undefined
const ball = query.get('ball') ?? undefined
const ballSurface = query.get('ballSurface') ?? undefined
const ballHide = (query.get('ballHide') ?? '').split(',').filter(Boolean)
// the studio of a material on a shader ball: the backdrop and floor colour (a mid grey that light and dark materials
// both read against), and how close the ball is framed
const stageColor = query.get('stageColor') ?? '#8f8f8f'
const BALL_FIT = 1.2
const ENVIRONMENT = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/brown_photostudio_02_1k.hdr' // CC0, Poly Haven
const INSIDE_ARC = 8 // degrees
const FIT = 1.5 // distance to the model, as in render3d-cli
// renders with more pixels than the files have: scripts/sample-assets/render-catalog.mjs shrinks them
const STILL_SCALE = parseFloat(query.get('stillScale') ?? '4')
const VIDEO_SCALE = parseFloat(query.get('videoScale') ?? '2')

interface View {position: number[], target: number[], yfov: number, aspect?: number, inside?: boolean, saved?: boolean}

const toDataUrl = async(blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
})

const frames = async(viewer: ThreeViewer, count: number) => new Promise<void>(resolve => {
    let done = 0
    const onFrame = () => {
        if (++done < count) return
        viewer.removeEventListener('postFrame', onFrame)
        resolve()
    }
    viewer.addEventListener('postFrame', onFrame)
})

/**
 * The counts of what loaded, for formats the catalog can't read itself (glTF is counted from the file). Not for a
 * tileset: what is loaded depends on the view.
 */
function measure(root: any) {
    let triangles = 0, vertices = 0, points = 0, meshes = 0
    const materials = new Set<any>(), textures = new Set<any>(), clips = new Set<any>()
    root.traverse((o: any) => {
        for (const clip of o.animations ?? []) clips.add(clip)
        const geometry = o.geometry
        if (!geometry) return
        const count = geometry.attributes?.position?.count ?? 0
        const instances = o.isInstancedMesh ? o.count : 1
        if (o.isPoints) points += count * instances
        else if (o.isMesh) {
            meshes++
            triangles += Math.floor((geometry.index ? geometry.index.count : count) / 3) * instances
        }
        vertices += count * instances
        for (const material of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
            materials.add(material)
            for (const value of Object.values(material)) if ((value as any)?.isTexture) textures.add(value)
        }
    })
    return {triangles, vertices, points, meshes, materials: materials.size, textures: textures.size,
        animations: [...clips].map((clip: any) => ({name: clip.name, seconds: Math.round(clip.duration * 100) / 100}))}
}

/**
 * The first perspective camera in what a file loaded (not the viewer's), for formats whose cameras the catalog can't read
 * itself (glTF cameras come as `view`).
 */
function fileCamera(model: any): any {
    let found: any
    model.traverse((o: any) => {
        if (!found && o.isPerspectiveCamera) found = o
    })
    return found
}

/** A shader ball with the material on its surface (material mode with `ball`). */
async function shaderBall(viewer: ThreeViewer, material: any) {
    if (!material?.isMaterial) throw new Error('no material loaded')
    const model = await viewer.load<any>(ball!)
    if (!model) throw new Error('the shader ball did not load')
    let replaced = 0
    const hidden: any[] = []
    model.traverse((o: any) => {
        if (!o.material) return
        // by its material's name or its own (three's glTF loader writes spaces in node names as underscores)
        if (ballHide.includes(o.material.name) || ballHide.some(n => o.name === n || o.name === n.replace(/ /g, '_'))) hidden.push(o)
        else if (o.material.name === ballSurface) {
            o.material = material
            replaced++
        }
    })
    if (!replaced) throw new Error(`no material ${ballSurface} in the shader ball`)
    for (const o of hidden) o.removeFromParent()
    // centred and scaled on the ball alone: the studio sweep (TenselDensity_Plane, 4 m long) is set aside meanwhile and
    // put back under the same root, so it keeps its place under the ball
    const sweep = findSweep(model), sweepParent = sweep?.parent
    sweep?.removeFromParent()
    model.autoCenter?.()
    model.autoScale?.(1)
    if (sweep && sweepParent) sweepParent.add(sweep)
    return model
}

/**
 * The studio of a material on the shader ball: everything but the sphere stays the same from one material to the next,
 * so the material is judged against it. A mid-grey satin stand (the ball's own stand is near-black car paint, which hid
 * shadows and reflections), the chrome pipes as they are, a glossy floor with soft baked shadows and planar reflections,
 * contact shadows where the stand meets the floor, and a backdrop of the floor's colour.
 */
function materialStage(viewer: ThreeViewer, model: any, ground: AdvancedGroundPlugin) {
    // the stand: photographic middle grey (18% reflectance, #767676), a satin non-metal; the pipes keep their chrome and
    // the colour chart its texture: fixed references next to the material
    const stand = new PhysicalMaterial({name: 'Stand', color: new Color(0x767676), roughness: 0.5, metalness: 0})
    model.traverse((o: any) => {
        if (!o.isMesh) return
        if (o.material?.name === 'Carpaint') o.material = stand
        o.castShadow = true
        o.receiveShadow = true
    })
    // the backdrop: the file's own curved sweep, seamless (no horizon), a neutral grey that reflects the ball softly
    const sweep = findSweep(model)
    if (sweep) {
        sweep.material = new PhysicalMaterial({name: 'Backdrop', color: new Color(stageColor), roughness: 0.45, metalness: 0})
        sweep.castShadow = false
    }
    ground.visible = false
    viewer.scene.backgroundColor = new Color(stageColor)
    // one key light from the upper left, with soft shadows on the stand and the sweep (contact shadows need a light)
    viewer.scene.updateMatrixWorld(true)
    const box = boundsOf(ballParts(model)), center = box.getCenter(new Vector3()), extent = box.getSize(new Vector3()).length()
    const key = new DirectionalLight2(0xffffff, 2)
    key.position.copy(center).add(new Vector3(-1.4, 2.4, 1.6).multiplyScalar(extent))
    key.target.position.copy(center)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.radius = 6
    key.shadow.bias = -0.0002
    key.shadow.normalBias = 0.01
    const cam = key.shadow.camera as any
    cam.left = cam.bottom = -extent * 2; cam.right = cam.top = extent * 2; cam.near = 0.01; cam.far = extent * 10
    viewer.scene.addObject(key)
    viewer.scene.add(key.target)
    viewer.renderManager.renderer.shadowMap.enabled = true
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    // ambient occlusion and contact shadows where things touch. Not SSGI: here it darkens the whole studio (the stand
    // turns black, measured on 2026-12-04, also at a radius made for this scale), filed in
    // issues/open/ssgi-darkens-material-studio-2026-12-04.md; with SSGI on, SSAO turns itself off
    viewer.getPlugin(SSGIPlugin)!.enabled = false
    viewer.getPlugin(SSAOPlugin)!.enabled = true
    viewer.getPlugin(SSContactShadowsPlugin)!.enabled = true
}
/** The parts of the shader ball without its sweep (the ball, the stand, the pipes, the chart): what is framed and lit */
function ballParts(model: any) {
    const sweep = findSweep(model), parts: any[] = []
    model.traverse((o: any) => { if (o.isMesh && o !== sweep && o.visible) parts.push(o) })
    return parts
}
function boundsOf(objects: any[]) {
    const box = new Box3()
    for (const o of objects) box.expandByObject(o, true)
    return box
}
/** The studio sweep of Jesus Sandoval's ball: the mesh whose material is TenselDensity_Plane (or one that replaced it) */
function findSweep(model: any) {
    let sweep: any
    model.traverse((o: any) => { if (!sweep && o.isMesh && ['TenselDensity_Plane', 'Backdrop'].includes(o.material?.name)) sweep = o })
    return sweep
}

/** What an HDRI or a material is shown on: two balls (chrome, matte) or one sphere with the material. */
function previewObjects(viewer: ThreeViewer, material?: any) {
    const group = new Object3D()
    group.name = kind + ' preview'
    const sphere = (radius: number, m: any) => new Mesh(new SphereGeometry(radius, 128, 64), m)
    if (kind === 'hdri') {
        const chrome = sphere(0.5, new PhysicalMaterial({color: 0xffffff, metalness: 1, roughness: 0}))
        const matte = sphere(0.5, new PhysicalMaterial({color: 0xcccccc, metalness: 0, roughness: 1}))
        chrome.position.x = -0.55
        matte.position.x = 0.55
        group.add(chrome, matte)
    } else {
        if (!material?.isMaterial) throw new Error('no material loaded')
        group.add(sphere(1, material))
    }
    viewer.scene.addObject(group)
    return group
}

async function render() {
    const canvas = document.getElementById('mcanvas') as HTMLCanvasElement
    canvas.style.width = canvas.style.height = size + 'px'
    const viewer = new ThreeViewer({
        // half-float: RGBM uses the alpha channel, and glass is lost on a transparent background
        canvas, msaa: false, rgbm: false, renderScale: STILL_SCALE,
        plugins: [GLTFMeshOptDecodePlugin, KTX2LoadPlugin, ProgressivePlugin, PopmotionPlugin, GBufferPlugin, SSAOPlugin, SSAAPlugin, VelocityBufferPlugin, TemporalAAPlugin,
            SSReflectionPlugin, SSGIPlugin, SSContactShadowsPlugin, DepthOfFieldPlugin, BloomPlugin, ChromaticAberrationPlugin, VignettePlugin, FilmicGrainPlugin,
            AnisotropyPlugin, ClearcoatTintPlugin, CustomBumpMapPlugin, NoiseBumpMaterialPlugin, ParallaxMappingPlugin, FragmentClippingExtensionPlugin,
            // every format the viewer opens, as in examples/model-viewer
            KTXLoadPlugin, PLYLoadPlugin, STLLoadPlugin, USDZLoadPlugin, Rhino3dmLoadPlugin, BlendLoadPlugin, GaussianSplattingPlugin, ...extraImportPlugins,
            B3DMLoadPlugin, I3DMLoadPlugin, PNTSLoadPlugin, CMPTLoadPlugin, TilesRendererPlugin],
    })
    viewer.renderManager.stableNoise = true
    ;(window as any).__viewer = viewer // for scripts that check what loaded
    // off unless a file's settings turn them on: they change how a model looks, or need settings made for it
    for (const plugin of [SSGIPlugin, SSContactShadowsPlugin, DepthOfFieldPlugin, ChromaticAberrationPlugin, VignettePlugin, FilmicGrainPlugin]) viewer.getPlugin(plugin as any)!.enabled = false
    const ssr = viewer.getPlugin(SSReflectionPlugin)! as any
    if (ssr.pass) Object.assign(ssr.pass, {stepCount: 32, intensity: 1, tolerance: 1, power: 1.1})
    const bloom = viewer.getPlugin(BloomPlugin)! as any
    if (bloom.pass) Object.assign(bloom.pass, {intensity: 0.05, threshold: 2})
    const animation = viewer.addPluginSync(GLTFAnimationPlugin)
    const recorder = viewer.addPluginSync(CanvasRecorderPlugin)
    const tonemap = viewer.getPlugin(TonemapPlugin)
    if (tonemap) Object.assign(tonemap, {tonemapBackground: false, contrast: 1.05})
    viewer.scene.backgroundColor = null as any
    const ground = viewer.addPluginSync(AdvancedGroundPlugin)
    ground.visible = false
    ground.autoBakeShadows = false
    if (kind === 'hdri') {
        // the HDRI lights the balls and is the background, tone mapped like them
        const env = await viewer.setEnvironmentMap(url, {fileExtension: loadAs, setBackground: true})
        if (!env) throw new Error('the HDRI did not load')
        if (tonemap) tonemap.tonemapBackground = true
        previewExposure = exposureParam === 'auto' ? autoExposure(env) : parseFloat(exposureParam ?? '1') || 1
        if (tonemap) tonemap.exposure = previewExposure
    } else await viewer.setEnvironmentMap(ENVIRONMENT)

    // a view in the file's coordinates: the camera the file was saved with, the model's camera, or from inside a room
    const view = query.get('view') ? JSON.parse(query.get('view')!) as View : undefined
    // a saved file loads as it was saved; anything else is centered and scaled, or fitted below
    const loaded = kind === 'model' ? await viewer.load<any>(url, {...view?.saved ? {} : {autoCenter: true, autoScale: true, autoScaleRadius: 1}, fileExtension: loadAs}) :
        kind === 'material' && ball ? await shaderBall(viewer, await viewer.load<any>(url, {fileExtension: loadAs})) :
            previewObjects(viewer, kind === 'material' ? await viewer.load<any>(url, {fileExtension: loadAs}) : undefined)
    // a zip gives what was in it, a list
    const model = Array.isArray(loaded) ? loaded.length === 1 ? loaded[0] : viewer.scene.modelRoot : loaded
    if (!model || Array.isArray(loaded) && !loaded.length) throw new Error('nothing loaded')
    if (kind === 'material' && ball) materialStage(viewer, model, ground)
    // a file that loaded nothing to draw (a parse error the loader only logged) fails, not an empty preview
    if (kind === 'model' && !model.tilesRenderer) {
        const loadedStats = measure(viewer.scene.modelRoot)
        if (!loadedStats.triangles && !loadedStats.points && !loadedStats.meshes) throw new Error('nothing to draw was loaded (see the errors above)')
    }
    // Phong, Lambert and toon materials (OBJ, 3MF, Collada, VRML) don't use the environment map, the only light here, and
    // would render black: those models get a hemisphere light and a directional light from above the front
    let needsLights = false
    viewer.scene.modelRoot.traverse((o: any) => {
        for (const m of [o.material ?? []].flat()) if (m.isMeshPhongMaterial || m.isMeshLambertMaterial || m.isMeshToonMaterial) needsLights = true
    })
    if (needsLights) {
        viewer.scene.addObject(new HemisphereLight2(0xffffff, 0x505050, 2))
        const sun = new DirectionalLight2(0xffffff, 2.5)
        sun.position.set(1, 2, 1.5)
        viewer.scene.addObject(sun)
    }
    // a 3D tileset streams the tiles the camera sees: wait for them after the camera is set
    const tiles = model.tilesRenderer as undefined | {loadProgress: number, addEventListener: (type: string, listener: () => void) => void, removeEventListener: (type: string, listener: () => void) => void}

    const camera = viewer.scene.mainCamera
    camera.controlsMode = '' // nobody orbits here; controls keep their own state and limits (minDistance) and move the camera
    camera.userData.autoLookAtTarget = true
    if (view?.saved) {
        // the file's settings have set the camera on load
    } else if (view) {
        viewer.scene.updateMatrixWorld(true) // the transform of autoCenter and autoScale
        const box = new Box3().setFromObject(model, true)
        const radius = box.getSize(new Vector3()).length() / 2 || 1
        // the frame is square: the same width of view as the camera (glTF gives the height of the view and maybe an
        // aspect ratio; without one these scenes are wide renders)
        const aspect = view.aspect && view.aspect !== 1 ? view.aspect : 16 / 9
        camera.fov = 2 * Math.atan(Math.tan(view.yfov / 2) * aspect) * 180 / Math.PI
        // inside a room: the automatic near plane cuts away what is close
        camera.autoNearFar = false
        camera.position.fromArray(view.position).applyMatrix4(model.matrixWorld)
        camera.target.fromArray(view.target).applyMatrix4(model.matrixWorld)
        // a world with a far backdrop (a 4 km sea) has a big radius, but its view can stand in a room: the near plane
        // also follows the distance to what the camera looks at
        camera.minNearPlane = camera.near = Math.min(radius * 0.001, camera.position.distanceTo(camera.target) * 0.005)
        camera.maxFarPlane = camera.far = radius * 50
        camera.setDirty()
    } else if (kind === 'model' && fileCamera(model)) {
        // a camera that came with the file (a .blend's scene camera): its view, square, like a glTF camera above
        const fc = fileCamera(model)!
        viewer.scene.updateMatrixWorld(true)
        const position = new Vector3().setFromMatrixPosition(fc.matrixWorld)
        const direction = new Vector3(0, 0, -1).transformDirection(fc.matrixWorld)
        const box = new Box3().setFromObject(model, true)
        const distance = Math.max(position.distanceTo(box.getCenter(new Vector3())), 0.01)
        // its own vertical view, widened only when the file says it is wide (an aspect that isn't three's default 1)
        camera.fov = fc.aspect && fc.aspect > 1 ? 2 * Math.atan(Math.tan(fc.fov * Math.PI / 360) * fc.aspect) * 180 / Math.PI : fc.fov
        camera.position.copy(position)
        camera.target.copy(position).addScaledVector(direction, distance)
        camera.setDirty()
    } else {
        // from the preview's direction around the middle of what loaded: a file can keep its own placement (a saved
        // threepipe scene is marked centered and scaled, and loads where it was), and fitToView keeps the direction from
        // the camera to that middle
        viewer.scene.updateMatrixWorld(true)
        // a shader ball is framed on itself, not on its floor
        const framed = kind === 'material' && ball ? ballParts(model) : undefined
        const center = (framed ? boundsOf(framed) : viewer.scene.getBounds(true)).getCenter(new Vector3())
        // a shader ball is seen from its author's camera direction (the file's camera), framed closer, on the ball alone
        const own = framed ? fileCamera(model) : undefined
        const direction = own ? new Vector3().setFromMatrixPosition(own.matrixWorld).sub(center).normalize() : new Vector3().fromArray(DIRECTIONS[kind] ?? DIRECTIONS.model)
        camera.position.copy(direction).add(center)
        camera.target.copy(center)
        camera.setDirty()
        await viewer.fitToView(framed, framed ? BALL_FIT : FIT, 0.1)
    }

    if (tiles) {
        await frames(viewer, 2) // the tiles renderer picks the tiles of this view on render
        await new Promise<void>(resolve => {
            const timeout = setTimeout(done, 60_000)
            function done() {
                clearTimeout(timeout)
                tiles!.removeEventListener('tiles-load-end', check)
                resolve()
            }
            function check() {
                if (tiles!.loadProgress >= 1) done()
            }
            tiles.addEventListener('tiles-load-end', check)
            check()
        })
    }

    if (ground.visible) { // the model turned it on
        const baked = new Promise<void>(resolve => {
            if (!ground.shadowBaker || !ground.bakedShadows) return resolve()
            ground.shadowBaker.addEventListener('shadowBaked' as any, () => resolve())
        })
        ground.bakeShadows()
        await Promise.race([baked, new Promise(resolve => setTimeout(resolve, 10_000))])
    }

    const progressive = viewer.getPlugin(ProgressivePlugin)!
    progressive.maxFrameCount = 64
    await frames(viewer, 72) // the samples converge, textures are uploaded
    const still = await viewer.getScreenshotBlob({mimeType: 'image/png'})
    if (!still) throw new Error('no screenshot')
    const hasBackground = !!(viewer.scene.background || viewer.scene.backgroundColor)

    // the frames go to the script that opened this page, which encodes them; with no script there is no video
    const sendFrame = (window as any).__frame as undefined | ((name: string, data: string) => Promise<void>)
    let frameCount = 0
    const animated = animation.animationDuration > 0
    if (videoSeconds > 0 && sendFrame) {
        viewer.renderManager.renderScale = VIDEO_SCALE
        recorder.mimeType = 'image/png'
        recorder.endPaddingMs = 0 // the video loops
        recorder.frameSink = async({blob, name}) => {
            frameCount++
            await sendFrame(name, await toDataUrl(blob))
        }
        recorder.videoFrameRate = 24
        recorder.convergeMode = true
        progressive.maxFrameCount = 8
        // the clips to play and how long they are, from the catalog; without them, all
        const clips = query.get('play') ? JSON.parse(query.get('play')!) as string[] : undefined
        const clipSeconds = parseFloat(query.get('playSeconds') ?? '') || animation.animationDuration / 1000
        const seconds = animated ? Math.min(8, Math.max(videoSeconds, clipSeconds)) : videoSeconds
        // a full turn, or a small one inside a room, where a full turn would go through the walls
        await recorder.recordCamera360(seconds, false, view?.inside ? INSIDE_ARC : 360, undefined, animated ? () => void (clips ? animation.playClips(clips) : animation.playAnimation()) : undefined)
    }
    const gl = viewer.renderManager.webglRenderer.getContext()
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    return {still: await toDataUrl(still), frames: frameCount, hasBackground, hasView: !!view, animated, renderer, needsLights, exposure: previewExposure, stats: tiles || kind !== 'model' ? undefined : measure(viewer.scene.modelRoot)}
}

(window as any).__render = render().catch(e => ({error: String(e?.stack ?? e)}))
