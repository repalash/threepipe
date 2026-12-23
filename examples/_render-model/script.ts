// The thumbnail and video of a model, one setup for all (scripts/sample-assets/render-catalog.mjs). Set before the model
// loads: no ground and a transparent background, so a model that has its own ground or background keeps it.
import {
    EasingFunctions,
    AnimationClip,
    AnimationMixer,
    Box3,
    DataUtils,
    HalfFloatType,
    RGBAFormat,
    DirectionalLight2,
    HemisphereLight2,
    Mesh,
    Object3D,
    PhysicalMaterial,
    SphereGeometry,
    CanvasRecorderPlugin,
    CascadedShadowsPlugin,
    ChromaticAberrationPlugin,
    ClearcoatTintPlugin,
    CustomBumpMapPlugin,
    FilmicGrainPlugin,
    FragmentClippingExtensionPlugin,
    NoiseBumpMaterialPlugin,
    ObjectConstraintsPlugin,
    ParallaxMappingPlugin,
    VignettePlugin,
    GBufferPlugin,
    GLTFAnimationPlugin,
    GLTFKHRMaterialVariantsPlugin,
    GLTFMeshOptDecodePlugin,
    HDRiGroundPlugin,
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
import {applyRealScale, findSweep, frameBall, placeTilingView, setupCatalogEffects, setupMaterialStudio, TilingView} from './studio.js'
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
// the renderer of the asset's kind: model, environment (chrome and matte balls in front of it), material (a sphere with
// it, under the studio HDRI) or animation (the clip, played on `avatar`)
const kind = query.get('kind') ?? 'model'
// animation: the model it plays on (its preview_on link's model), and how its root moves: `xy` clips (walks) play in
// place, their travel on the ground taken out, so the video loops where it stands
const avatarUrl = query.get('avatar') ?? undefined
// the extension to load it with (its file's format or load_as): a URL without one (an asset link) picks no loader
const avatarFormat = query.get('avatarFormat') ?? undefined
const rootMotion = query.get('rootMotion') ?? 'none'
const MAX_CLIP_SECONDS = 8 // as long as an animated model's turntable at most
// where the camera looks from before it fits the view: a three-quarter view of a model, eye level for an HDRI
const DIRECTIONS: Record<string, number[]> = {model: [1, 0.45, 1.5], environment: [0, 0.12, 1], material: [0, 0.35, 1]}
/**
 * A model that lies flat (its height under FLAT of its width: a rug, a plank, food on a plate, a decal) is seen from above,
 * about 45 degrees down, instead of the model direction's 14 degrees, which shows it edge-on
 */
const FLAT = 0.2
const FLAT_DIRECTION = [1, 1.8, 1.5]
// material mode: a model to show the material on (a shader ball) and the name of its material to replace; else a sphere.
// Parts named in ballHide (material or node names, comma separated) are hidden (a floor, a second variant)
// environment: 'auto' exposes the preview from the HDRI's own brightness (sources that don't normalise their HDRIs), else a number
const exposureParam = query.get('exposure') ?? undefined
// a model's own environment (its row's metadata.environment: a research scene's HDR, its intensity scale), around it and
// behind it, instead of the studio's
const ownEnvironment = query.get('env') ?? undefined
const ownEnvironmentIntensity = parseFloat(query.get('envIntensity') ?? '1') || 1
const ownEnvironmentBackground = query.get('envBackground') !== '0'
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
// the material's real size in metres, `w,h` (from its catalog row), for its tiling on the ball and on the mat
const realSize = (query.get('realSize') ?? '').split(',').map(Number)
const materialSize: [number, number] | null = realSize.length === 2 && realSize.every(x => x > 0) ? [realSize[0], realSize[1]] : null
// how the material also shows flat: a round mat under the stand (default), a panel behind the ball, or none
const tilingView = (query.get('tiling') ?? 'mat') as TilingView
// how much of the frame the ball, its stand and its mat fill (studio.ts frameBall, by projection)
const BALL_MARGIN = 0.9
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
            model.userData.surfaceMeshes = [...model.userData.surfaceMeshes ?? [], o]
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

/** What an HDRI or a material is shown on: two balls (chrome, matte) or one sphere with the material. */
function previewObjects(viewer: ThreeViewer, material?: any) {
    const group = new Object3D()
    group.name = kind + ' preview'
    const sphere = (radius: number, m: any) => new Mesh(new SphereGeometry(radius, 128, 64), m)
    if (kind === 'environment') {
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

/**
 * A clip held in place on the ground: the travel of its root (the first position track: the pelvis of a Rocketbox clip),
 * from its first key to its last, is taken out of x and z, so the sway stays and a walk cycle loops on the spot.
 */
function inPlace(clip: AnimationClip) {
    const track = clip.tracks.find(t => t.name.endsWith('.position'))
    // a key per time (linear or step); a cubic spline's values also hold its tangents: left as it is
    if (!track || track.values.length !== track.times.length * 3) return clip
    const v = track.values, n = v.length / 3, times = track.times, t0 = times[0], span = times[n - 1] - t0 || 1
    const dx = v[(n - 1) * 3] - v[0], dz = v[(n - 1) * 3 + 2] - v[2]
    for (let i = 0; i < n; i++) {
        const f = (times[i] - t0) / span
        v[i * 3] -= dx * f
        v[i * 3 + 2] -= dz * f
    }
    return clip
}

/**
 * An animation asset: its clip on the model it is made for, from a fixed three-quarter view that frames the whole motion
 * (the bounds of the posed model at a few moments of the clip). The still is the pose at 40% of the clip; the video plays
 * it once (up to MAX_CLIP_SECONDS), at the clip's own speed.
 */
async function renderAnimation(viewer: ThreeViewer, recorder: CanvasRecorderPlugin) {
    if (!avatarUrl) throw new Error('an animation needs the model it plays on (avatar=)')
    const source = await viewer.import<any>(url, {fileExtension: loadAs})
    const clip = ((Array.isArray(source) ? source[0] : source)?.animations ?? [])[0] as AnimationClip | undefined
    if (!clip) throw new Error('no clip in the file')
    if (rootMotion === 'xy') inPlace(clip)
    const model = await viewer.load<any>(avatarUrl, {fileExtension: avatarFormat})
    if (!model) throw new Error('the model did not load')
    const mixer = new AnimationMixer(model)
    mixer.clipAction(clip).play()
    const pose = (t: number) => {
        mixer.setTime(t)
        model.updateMatrixWorld(true)
        viewer.scene.setDirty()
    }
    const box = new Box3()
    for (let i = 0; i <= 12; i++) {
        pose(clip.duration * i / 12)
        box.union(new Box3().setFromObject(model, true))
    }
    const center = box.getCenter(new Vector3()), radius = box.getSize(new Vector3()).length() / 2 || 1
    const camera = viewer.scene.mainCamera
    camera.controlsMode = ''
    camera.userData.autoLookAtTarget = true
    camera.fov = 30
    const distance = radius / Math.sin(camera.fov * Math.PI / 360) * 1.02
    camera.position.set(...DIRECTIONS.model as [number, number, number]).normalize().multiplyScalar(distance).add(center)
    camera.target.copy(center)
    // the near and far planes around the whole motion: the scene's automatic ones measure a skinned mesh in its rest pose,
    // so a clip that moves the body towards the camera (a sit-down, a turn) would be cut by the near plane
    camera.autoNearFar = false
    camera.minNearPlane = camera.near = Math.max(0.01, (distance - radius) * 0.5)
    camera.maxFarPlane = camera.far = distance + radius * 4
    camera.setDirty()
    const progressive = viewer.getPlugin(ProgressivePlugin)!
    progressive.maxFrameCount = 64
    pose(clip.duration * 0.4)
    await frames(viewer, 72)
    const still = await viewer.getScreenshotBlob({mimeType: 'image/png'})
    if (!still) throw new Error('no screenshot')
    const sendFrame = (window as any).__frame as undefined | ((name: string, data: string) => Promise<void>)
    let frameCount = 0
    const seconds = Math.min(MAX_CLIP_SECONDS, clip.duration)
    if (videoSeconds > 0 && sendFrame) {
        viewer.renderManager.renderScale = VIDEO_SCALE
        recorder.mimeType = 'image/png'
        recorder.endPaddingMs = 0
        recorder.frameSink = async({blob, name}) => {
            frameCount++
            await sendFrame(name, await toDataUrl(blob))
        }
        recorder.videoFrameRate = 24
        recorder.convergeMode = true
        progressive.maxFrameCount = 8
        const popmotion = viewer.getPlugin(PopmotionPlugin)!
        await recorder.record(async() => popmotion.animate({from: 0, to: seconds, duration: seconds * 1000, ease: EasingFunctions.linear, onUpdate: pose}).promise)
    }
    return {still, frameCount}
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
            B3DMLoadPlugin, I3DMLoadPlugin, PNTSLoadPlugin, CMPTLoadPlugin, TilesRendererPlugin,
            // what a file's own settings can use: sun shadows, a ground from the environment, material variants, constraints
            CascadedShadowsPlugin, HDRiGroundPlugin, GLTFKHRMaterialVariantsPlugin, ObjectConstraintsPlugin],
    })
    viewer.renderManager.stableNoise = true
    ;(window as any).__viewer = viewer // for scripts that check what loaded
    // off unless a file's settings turn them on: they change how a model looks, or need settings made for it
    for (const plugin of [SSGIPlugin, SSContactShadowsPlugin, DepthOfFieldPlugin, ChromaticAberrationPlugin, VignettePlugin, FilmicGrainPlugin, CascadedShadowsPlugin, HDRiGroundPlugin]) viewer.getPlugin(plugin as any)!.enabled = false
    // SSR, bloom and the rest at the catalog's settings (shared with the catalog page's live view)
    setupCatalogEffects(viewer)
    // a file with KHR_materials_variants shows its own (default) materials, as the glTF spec has it, not its first variant
    viewer.getPlugin(GLTFKHRMaterialVariantsPlugin)!.applyFirstVariantOnLoad = false
    const animation = viewer.addPluginSync(GLTFAnimationPlugin)
    const recorder = viewer.addPluginSync(CanvasRecorderPlugin)
    const tonemap = viewer.getPlugin(TonemapPlugin)
    if (tonemap) tonemap.tonemapBackground = false // contrast: setupCatalogEffects
    viewer.scene.backgroundColor = null as any
    const ground = viewer.addPluginSync(AdvancedGroundPlugin)
    ground.visible = false
    ground.autoBakeShadows = false
    if (kind === 'environment') {
        // the HDRI lights the balls and is the background, tone mapped like them
        const env = await viewer.setEnvironmentMap(url, {fileExtension: loadAs, setBackground: true})
        if (!env) throw new Error('the HDRI did not load')
        if (tonemap) tonemap.tonemapBackground = true
        previewExposure = exposureParam === 'auto' ? autoExposure(env) : parseFloat(exposureParam ?? '1') || 1
        if (tonemap) tonemap.exposure = previewExposure
    } else if (ownEnvironment) {
        const env = await viewer.setEnvironmentMap(ownEnvironment, {setBackground: ownEnvironmentBackground})
        if (!env) throw new Error('the model\'s environment did not load')
        // the intensity scales the light (a renderer's light units: PBRT's scale 6 for transparent-machines); the
        // background is the image as it was captured (scaled too, a sky turns white)
        viewer.scene.environmentIntensity = ownEnvironmentIntensity
        if (ownEnvironmentBackground && tonemap) tonemap.tonemapBackground = true
    } else await viewer.setEnvironmentMap(ENVIRONMENT)
    const rendererName = () => {
        const gl = viewer.renderManager.webglRenderer.getContext()
        const info = gl.getExtension('WEBGL_debug_renderer_info')
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    }
    if (kind === 'animation') {
        const {still, frameCount} = await renderAnimation(viewer, recorder)
        return {still: await toDataUrl(still), frames: frameCount, hasBackground: false, hasView: false, animated: true, renderer: rendererName(), needsLights: false}
    }

    // a view in the file's coordinates: the camera the file was saved with, the model's camera, or from inside a room
    const view = query.get('view') ? JSON.parse(query.get('view')!) as View : undefined
    // a saved file loads as it was saved; anything else is centered and scaled, or fitted below
    const loaded = kind === 'model' ? await viewer.load<any>(url, {...view?.saved ? {} : {autoCenter: true, autoScale: true, autoScaleRadius: 1}, fileExtension: loadAs}) :
        kind === 'material' && ball ? await shaderBall(viewer, await viewer.load<any>(url, {fileExtension: loadAs})) :
            previewObjects(viewer, kind === 'material' ? await viewer.load<any>(url, {fileExtension: loadAs}) : undefined)
    // a zip gives what was in it, a list
    const model = Array.isArray(loaded) ? loaded.length === 1 ? loaded[0] : viewer.scene.modelRoot : loaded
    if (!model || Array.isArray(loaded) && !loaded.length) throw new Error('nothing loaded')
    let studioKey: any
    if (kind === 'material' && ball) {
        studioKey = setupMaterialStudio(viewer, model, {stageColor, stand: query.get('stand') ?? undefined}).key
        const surface = model.userData.surfaceMeshes ?? [], material = surface[0]?.material
        applyRealScale(material, surface, materialSize)
        placeTilingView(viewer, model, material, materialSize, tilingView)
    }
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
        if (kind === 'material' && ball) await frameBall(viewer, model, BALL_MARGIN)
        else {
            const bounds = viewer.scene.getBounds(true)
            const center = bounds.getCenter(new Vector3()), extent = bounds.getSize(new Vector3())
            const flat = kind === 'model' && extent.y < FLAT * Math.max(extent.x, extent.z)
            camera.position.fromArray(flat ? FLAT_DIRECTION : DIRECTIONS[kind] ?? DIRECTIONS.model).add(center)
            camera.target.copy(center)
            camera.setDirty()
            await viewer.fitToView(undefined, FIT, 0.1)
        }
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
        if (studioKey) {
            // a material: the camera stays and the light turns around the ball (the HDRI and the key light together),
            // so the highlights sweep over the maps. A full turn by default;
            // `lightTurn=<degrees>` below 360 swings the light that far to each side and back instead (the backdrop, lit
            // by the same light, then stays bright). Both loop.
            // The swing slows at its ends like a pendulum (`lightSwing=sine`, default) or keeps one speed and turns back at
            // once (`linear`); a full turn keeps one speed. Time runs linearly (no easing of its own).
            const arc = parseFloat(query.get('lightTurn') ?? '360') * Math.PI / 180
            const triangle = (v: number) => v < 0.25 ? 4 * v : v < 0.75 ? 2 - 4 * v : 4 * v - 4
            const angleAt = (v: number) => arc >= Math.PI * 2 - 1e-6 ? v * Math.PI * 2 :
                arc * (query.get('lightSwing') === 'linear' ? triangle(v) : Math.sin(v * Math.PI * 2))
            const popmotion = viewer.getPlugin(PopmotionPlugin)!
            const keyOffset = studioKey.position.clone().sub(studioKey.target.position)
            const up = new Vector3(0, 1, 0), envStart = viewer.scene.environmentRotation.y
            await recorder.record(async() => popmotion.animate({
                from: 0, to: 1, duration: seconds * 1000, ease: EasingFunctions.linear,
                onUpdate: (v: number) => {
                    const a = angleAt(v)
                    viewer.scene.environmentRotation.y = envStart + a
                    studioKey.position.copy(keyOffset).applyAxisAngle(up, a).add(studioKey.target.position)
                    studioKey.updateMatrixWorld()
                    viewer.scene.setDirty()
                },
            }).promise)
        } else
            // a full turn, or a small one inside a room, where a full turn would go through the walls
            await recorder.recordCamera360(seconds, false, view?.inside ? INSIDE_ARC : 360, undefined, animated ? () => void (clips ? animation.playClips(clips) : animation.playAnimation()) : undefined)
    }
    return {still: await toDataUrl(still), frames: frameCount, hasBackground, hasView: !!view, animated, renderer: rendererName(), needsLights, exposure: previewExposure, stats: tiles || kind !== 'model' ? undefined : measure(viewer.scene.modelRoot)}
}

(window as any).__render = render().catch(e => ({error: String(e?.stack ?? e)}))
