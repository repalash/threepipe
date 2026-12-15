import {
    _testFinish,
    _testStart,
    DirectionalLight2,
    GBufferPlugin,
    ITexture,
    LoadingScreenPlugin,
    ProgressivePlugin,
    ThreeViewer,
    TonemapPlugin,
    UiObjectConfig,
} from 'threepipe'
import {
    applyCloudMaterial,
    CLOUD_OPACITY_C,
    CloudDetailExtension,
    CloudFormName,
    cloudForms,
    cloudLabDirection,
    CloudLabFilmToneMapping,
    cloudLabToThree,
    CloudLightingName,
    cloudLightingRigs,
    cloudSkyTexture,
    generateCloudVolume,
    VolumeCloudDebug,
    VolumeObject,
    VolumePlugin,
    VolumeShaftsPlugin,
} from '@threepipe/plugin-volume'
import {TemporalAAPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    // the sky and the sun are brighter than 1: a half float buffer, no RGBM clamp
    rgbm: false,
    // heavy for the software renderer of the screenshot tests
    renderScale: window.TESTING ? 0.5 : 'auto',
    // the shafts in the air round the cloud; the temporal filter averages the noise of the march and of the shafts
    // while the cloud moves (each frame is then the first of the progressive accumulation)
    plugins: [LoadingScreenPlugin, ProgressivePlugin, GBufferPlugin, TemporalAAPlugin, VolumePlugin, VolumeShaftsPlugin],
})

// Cloud Lab's eight cloud forms and seven lights (lovisdotio/cloud-lab, MIT), drawn with the cloud light of the volume
// plugin: the form is independent of the light, so a seed keeps its cloud from dawn to moonlight.
const state = {
    form: 'cumulus' as CloudFormName,
    light: 'gold' as CloudLightingName,
    seed: 18,
    erosion: 1.38,
    density: 1,
    scattering: 1,
    bearing: cloudLightingRigs.gold.bearing,
    elevation: cloudLightingRigs.gold.elevation,
    exposure: 0,
    model: 'cloud' as 'cloud' | 'standard',
    view: 'none' as VolumeCloudDebug,
    // Cloud Lab's render-time detail and motion
    detail: true,
    play: !window.TESTING,
    wind: 1,
    shear: 0.36,
    lift: 0.55,
    swirl: 0.32,
    // Cloud Lab's air
    haze: 1,
    rays: 1,
}

let cloud: VolumeObject | undefined
let detail: CloudDetailExtension | undefined
let sun: DirectionalLight2
let sky: ITexture | undefined

function buildCloud() {
    const data = generateCloudVolume(viewer.renderManager.webglRenderer, {form: state.form, seed: state.seed, erosion: state.erosion})
    const next = new VolumeObject(data, {unitScale: 1}) // 1 unit = 1 km
    // the erosion near the surface, finer than the voxels, and the motion; keeps its clock across new clouds
    const time = detail?.time ?? 0
    detail = new CloudDetailExtension(data.cloudLab)
    detail.time = time
    next.name = cloudForms[state.form].name
    next.position.set(...cloudLabToThree([0, cloudForms[state.form].center, 0]))
    const m = next.material
    applyCloudMaterial(m, state.form, state.density)
    if (cloud) {
        viewer.scene.remove(cloud)
        cloud.data?.dispose()
        cloud.dispose()
    }
    cloud = next
    viewer.scene.addObject(cloud)
    applyLook()
}

// the light of the rig: the sun's colour and direction, the sky behind, the sky and ground light on the cloud
function applyLight() {
    const rig = cloudLightingRigs[state.light]
    const dir = cloudLabDirection(state.bearing * Math.PI / 180, state.elevation * Math.PI / 180)
    sun.position.set(dir[0] * 40, dir[1] * 40, dir[2] * 40)
    sun.lookAt(0, 0, 0)
    sun.color.setRGB(rig.direct[0], rig.direct[1], rig.direct[2])
    // Cloud Lab's light is radiance times a phase function without its 1 / 4 pi
    sun.intensity = 4 * Math.PI
    sun.setDirty()
    const next = cloudSkyTexture({...rig, bearing: state.bearing, elevation: state.elevation})
    viewer.scene.background = next
    sky?.dispose()
    sky = next
    applyLook()
}

function applyLook() {
    if (!cloud) return
    const rig = cloudLightingRigs[state.light]
    const m = cloud.material
    m.density = cloudForms[state.form].extinction * state.density / CLOUD_OPACITY_C // as applyCloudMaterial
    m.lightModel = state.model
    m.cloudScattering = state.scattering
    m.cloudDebug = state.view
    m.cloudSkyLight.setRGB(rig.sky[0], rig.sky[1], rig.sky[2])
    m.cloudGroundLight.setRGB(rig.bounce[0], rig.bounce[1], rig.bounce[2])
    // Cloud Lab's air: its haze (0.0062 per km times haze and the light's mist) toward the horizon colour, and the shafts
    m.haze = 0.0062 * state.haze * rig.mist
    m.hazeColor.setRGB(rig.horizon[0], rig.horizon[1], rig.horizon[2])
    m.nearFade = 1.4 // km
    const shafts = viewer.getPlugin(VolumeShaftsPlugin)!
    shafts.rays = state.rays
    shafts.haze = state.haze * rig.mist
    shafts.beams = state.haze * rig.halo
    if (detail) {
        Object.assign(detail, {wind: state.wind, shear: state.shear, lift: state.lift, swirl: state.swirl})
        const on = (m.materialExtensions ?? []).includes(detail)
        if (state.detail && !on) m.registerMaterialExtensions([detail])
        if (!state.detail && on) m.unregisterMaterialExtensions([detail])
    }
    // the detail is 5 m features on 72 m voxels: steps of 45 m, as Cloud Lab; while the cloud moves every frame is the
    // first of its accumulation, so it is drawn at the full rate too
    m.samplingRate = state.detail ? 1.6 : 1
    m.interactiveSamplingRate = state.play ? m.samplingRate : 0.5
    // the standard light model: its shadows and scattering octaves, for comparison
    m.shadows = true
    m.multipleScattering = 0.5
    m.anisotropy = 0.6
    m.setDirty()
    viewer.getPlugin(TonemapPlugin)!.exposure = Math.pow(2, state.exposure)
    viewer.setDirty()
}

// Cloud Lab's view of the form: from its focus, back along +z (three.js -z), widened for a narrow canvas
function frameCloud() {
    const f = cloudForms[state.form]
    const camera = viewer.scene.mainCamera
    const aspect = viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)
    const distance = f.distance * Math.pow(Math.max(1, 1.53 / aspect), 0.68)
    const dir = cloudLabDirection(0, f.pitch)
    const focus = cloudLabToThree(f.focus)
    camera.position.set(focus[0] - distance * dir[0], focus[1] - distance * dir[1], focus[2] - distance * dir[2])
    camera.target.set(focus[0], focus[1], focus[2])
    ;(camera as any).fov = f.fov
    camera.setDirty()
}

async function init() {
    const tonemap = viewer.getPlugin(TonemapPlugin)!
    // Cloud Lab's own tone curve (registered by VolumePlugin)
    tonemap.toneMapping = CloudLabFilmToneMapping
    // only the rig lights the cloud: the sky texture is the background, not the environment
    viewer.scene.environment = null

    // the motion: Cloud Lab's clock, in seconds
    viewer.addEventListener('preFrame', (e: any) => {
        if (!state.play || !detail || !state.detail) return
        detail.time += Math.min(0.1, (e.deltaTime ?? 16) / 1000)
        viewer.setDirty()
    })

    sun = new DirectionalLight2('#ffffff', 4 * Math.PI)
    viewer.scene.addObject(sun)
    applyLight()
    buildCloud()
    frameCloud()

    const forms = Object.keys(cloudForms) as CloudFormName[]
    const lights = Object.keys(cloudLightingRigs) as CloudLightingName[]
    const actions: UiObjectConfig[] = [
        {type: 'dropdown', label: 'Cloud', property: [state, 'form'], children: forms.map(value => ({label: cloudForms[value].name, value})),
            onChange: () => {
                buildCloud()
                frameCloud()
            }},
        {type: 'dropdown', label: 'Light', property: [state, 'light'], children: lights.map(value => ({label: cloudLightingRigs[value].name, value})),
            onChange: () => {
                state.bearing = cloudLightingRigs[state.light].bearing
                state.elevation = cloudLightingRigs[state.light].elevation
                applyLight()
            }},
        {type: 'slider', label: 'Seed', property: [state, 'seed'], bounds: [0, 999], stepSize: 1, onChange: buildCloud},
        {type: 'button', label: 'New seed', icon: 'sparkles', value: () => {
            state.seed = Math.floor(Math.random() * 1000)
            buildCloud()
        }},
        {type: 'slider', label: 'Erosion', property: [state, 'erosion'], bounds: [0.25, 2.2], stepSize: 0.01, onChange: buildCloud},
        {type: 'slider', label: 'Density', property: [state, 'density'], bounds: [0.15, 2.5], stepSize: 0.01, onChange: applyLook},
        {type: 'slider', label: 'Scattering', property: [state, 'scattering'], bounds: [0.12, 2], stepSize: 0.01, onChange: applyLook},
        {type: 'slider', label: 'Sun bearing', property: [state, 'bearing'], bounds: [-180, 180], stepSize: 1, onChange: applyLight},
        {type: 'slider', label: 'Sun elevation', property: [state, 'elevation'], bounds: [-10, 89], stepSize: 0.5, onChange: applyLight},
        {type: 'slider', label: 'Exposure', property: [state, 'exposure'], bounds: [-2.5, 2.5], stepSize: 0.05, onChange: applyLook},
        {type: 'slider', label: 'Haze', property: [state, 'haze'], bounds: [0, 2.5], stepSize: 0.01, onChange: applyLook},
        {type: 'slider', label: 'Rays', property: [state, 'rays'], bounds: [0, 3], stepSize: 0.01, onChange: applyLook},
        {type: 'checkbox', label: 'Detail', property: [state, 'detail'], onChange: applyLook},
        {type: 'checkbox', label: 'Play', icon: 'play', property: [state, 'play'], onChange: applyLook},
        {type: 'slider', label: 'Wind', property: [state, 'wind'], bounds: [0, 24], stepSize: 0.1, onChange: applyLook},
        {type: 'slider', label: 'Shear', property: [state, 'shear'], bounds: [-2, 2], stepSize: 0.01, onChange: applyLook},
        {type: 'slider', label: 'Lift', property: [state, 'lift'], bounds: [0, 2], stepSize: 0.01, onChange: applyLook},
        {type: 'slider', label: 'Swirl', property: [state, 'swirl'], bounds: [0, 2], stepSize: 0.01, onChange: applyLook},
        {type: 'dropdown', label: 'Light model', property: [state, 'model'], children: ['cloud', 'standard'].map(label => ({label})), onChange: applyLook},
        {type: 'dropdown', label: 'View', property: [state, 'view'], children: ['none', 'sun', 'sky', 'mass', 'below', 'direct'].map(label => ({label})), onChange: applyLook},
    ]
    createExampleCard(viewer, {
        description: 'Cloud Lab\'s eight cloud forms under its seven lights: seeded scaffolds of ellipsoids shaped into billows, ' +
            'clefts and flat bases, lit by the cloud light model (soft sun through a cone of mips, slow scattering orders, ' +
            'light from lit neighbours, sky and ground fill), with its erosion finer than the voxels and its wind. Change the cloud, ' +
            'the light, the seed, the sun or the wind; View shows each part of the light.',
        actions,
    })
}

_testStart()
init().finally(_testFinish)
