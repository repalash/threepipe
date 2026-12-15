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
    CloudDetailExtension,
    cloudForms,
    cloudLabDirection,
    CloudLabFilmToneMapping,
    cloudLabExperiences,
    cloudLabExperienceView,
    cloudLabToThree,
    cloudLightingRigs,
    cloudSkyTexture,
    generateCloudVolume,
    VolumeObject,
    VolumePlugin,
    VolumeShaftsPlugin,
} from '@threepipe/plugin-volume'
import {TemporalAAPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    rgbm: false,
    renderScale: window.TESTING ? 0.5 : 'auto',
    // the shafts in the air round the cloud; the temporal filter averages the noise of the march and of the shafts
    // while the cloud moves (each frame is then the first of the progressive accumulation)
    plugins: [LoadingScreenPlugin, ProgressivePlugin, GBufferPlugin, TemporalAAPlugin, VolumePlugin, VolumeShaftsPlugin],
})

// Cloud Lab's six motion presets (lovisdotio/cloud-lab, MIT): a cloud, a light, its wind, and the camera flying round and
// through it, or panning slowly. The cloud and the camera share one clock.
const state = {
    experience: 'passage',
    play: !window.TESTING,
    pace: 1,
    time: 0,
}

let cloud: VolumeObject | undefined
let detail: CloudDetailExtension | undefined
let sun: DirectionalLight2
let sky: ITexture | undefined

function load() {
    const e = cloudLabExperiences[state.experience]
    const rig = cloudLightingRigs[e.lighting]
    const bearing = e.bearing ?? rig.bearing, elevation = e.elevation ?? rig.elevation
    // the cloud, its detail and its motion
    const data = generateCloudVolume(viewer.renderManager.webglRenderer, {form: e.form, seed: 18})
    const next = new VolumeObject(data, {unitScale: 1}) // 1 unit = 1 km
    next.name = cloudForms[e.form].name
    next.position.set(...cloudLabToThree([0, cloudForms[e.form].center, 0]))
    const m = applyCloudMaterial(next.material, e.form)
    m.cloudSkyLight.setRGB(rig.sky[0], rig.sky[1], rig.sky[2])
    m.cloudGroundLight.setRGB(rig.bounce[0], rig.bounce[1], rig.bounce[2])
    // Cloud Lab's air: haze toward the horizon colour, the near fade inside the cloud, the shafts
    m.haze = 0.0062 * rig.mist
    m.hazeColor.setRGB(rig.horizon[0], rig.horizon[1], rig.horizon[2])
    m.nearFade = 1.4 // km
    const shafts = viewer.getPlugin(VolumeShaftsPlugin)!
    shafts.rays = 1
    shafts.haze = rig.mist
    shafts.beams = rig.halo
    // a step of 45 m, also while moving (each frame is the first of its accumulation)
    m.samplingRate = 1.6
    m.interactiveSamplingRate = 1.6
    detail = new CloudDetailExtension(data.cloudLab)
    Object.assign(detail, {wind: e.wind, lift: e.lift ?? 0.55, shear: e.shear ?? 0.36, swirl: e.swirl ?? 0.32, time: state.time})
    m.registerMaterialExtensions([detail])
    if (cloud) {
        viewer.scene.remove(cloud)
        cloud.data?.dispose()
        cloud.dispose()
    }
    cloud = next
    viewer.scene.addObject(cloud)
    // the light of the rig
    const dir = cloudLabDirection(bearing * Math.PI / 180, elevation * Math.PI / 180)
    sun.position.set(dir[0] * 40, dir[1] * 40, dir[2] * 40)
    sun.lookAt(0, 0, 0)
    sun.color.setRGB(rig.direct[0], rig.direct[1], rig.direct[2])
    sun.intensity = 4 * Math.PI
    sun.setDirty()
    const tex = cloudSkyTexture({...rig, bearing, elevation})
    viewer.scene.background = tex
    sky?.dispose()
    sky = tex
    viewer.getPlugin(TonemapPlugin)!.exposure = Math.pow(2, e.exposure ?? 0)
    placeCamera()
}

// the camera of the preset at the current time
function placeCamera() {
    const camera = viewer.scene.mainCamera
    const aspect = viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)
    const view = cloudLabExperienceView(state.experience, state.time, aspect)
    const p = cloudLabToThree(view.position)
    const d = cloudLabDirection(view.yaw, view.pitch)
    camera.position.set(p[0], p[1], p[2])
    camera.target.set(p[0] + d[0], p[1] + d[1], p[2] + d[2])
    ;(camera as any).fov = view.fov
    camera.setDirty()
}

async function init() {
    // Cloud Lab's own tone curve (registered by VolumePlugin)
    viewer.getPlugin(TonemapPlugin)!.toneMapping = CloudLabFilmToneMapping
    viewer.scene.environment = null
    const camera = viewer.scene.mainCamera
    // the flight leads: the camera does not orbit; it can be inside the cloud, so it sees near and far
    camera.setInteractions(false, 'cloud-flight')
    camera.autoNearFar = false
    camera.minNearPlane = 0.005
    camera.maxFarPlane = 300

    sun = new DirectionalLight2('#ffffff', 4 * Math.PI)
    viewer.scene.addObject(sun)
    load()

    viewer.addEventListener('preFrame', (e: any) => {
        if (!state.play || !detail) return
        state.time += Math.min(0.1, (e.deltaTime ?? 16) / 1000) * state.pace
        detail.time = state.time
        placeCamera()
        viewer.setDirty()
    })

    const ids = Object.keys(cloudLabExperiences)
    const actions: UiObjectConfig[] = [
        {type: 'dropdown', label: 'Flight', property: [state, 'experience'], children: ids.map(value => ({label: cloudLabExperiences[value].name, value})),
            onChange: () => {
                state.time = 0
                load()
            }},
        {type: 'checkbox', label: 'Play', icon: 'play', property: [state, 'play']},
        {type: 'slider', label: 'Pace', property: [state, 'pace'], bounds: [0.25, 6], stepSize: 0.05},
        {type: 'slider', label: 'Time', property: [state, 'time'], bounds: [0, 54], stepSize: 0.1, onChange: () => {
            if (detail) detail.time = state.time
            placeCamera()
            viewer.setDirty()
        }},
    ]
    createExampleCard(viewer, {
        description: 'Cloud Lab\'s six flights: a cloud, a light, its wind, and the camera flying round and through it ' +
            '(Sun gate, Solar tide, Standing wave, Cathedral) or panning slowly (Updraft, Mesocyclone). ' +
            'The cloud and its light move with the wind on the same clock as the camera.',
        actions,
    })
}

_testStart()
init().finally(_testFinish)
