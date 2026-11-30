import {
    _testFinish,
    _testStart,
    Box3B,
    CameraView,
    CameraViewPlugin,
    EasingFunctions,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    OrbitControls3,
    PhysicalMaterial,
    PickingPlugin,
    PointLight2,
    SphereGeometry,
    ThreeViewer,
    TorusKnotGeometry,
    TransformControlsPlugin,
    Vector3,
} from 'threepipe'
import {GaussianSplattingPlugin, ISplatObject} from '@threepipe/plugin-gaussian-splatting'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

/** The assets, change the URLs here to host them elsewhere (credits in the page) */
const ASSETS = {
    room: 'https://sparkjs.dev/assets/splats/fireplace.spz', // Spark sample, MIT License
    bust: 'https://samples.threepipe.org/poly-haven/marble_bust_01_2k.glb', // Poly Haven, CC0
    duck: 'https://samples.threepipe.org/poly-haven/rubber_duck_toy_2k.glb', // Poly Haven, CC0
    env: 'https://samples.threepipe.org/minimal/venice_sunset_1k.hdr',
}

/** The floor of the room (after centering it and scaling it to a radius of 2) */
const FLOOR = -1

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    plugins: [LoadingScreenPlugin, PickingPlugin, TransformControlsPlugin],
})
viewer.addPluginSync(GaussianSplattingPlugin)
viewer.scene.setBackgroundColor('#0b0c10')

/** Load a glb, scale it to a height and stand it on the floor at x, z */
async function placeModel(url: string, height: number, x: number, z: number, rotationY = 0) {
    const obj = await viewer.load<IObject3D>(url, {autoCenter: true})
    if (!obj) return
    const size = new Box3B().expandByObject(obj).getSize(new Vector3())
    obj.scale.multiplyScalar(height / size.y)
    obj.rotation.y = rotationY
    obj.position.set(x, 0, z)
    obj.updateMatrixWorld(true)
    const box = new Box3B().expandByObject(obj)
    obj.position.y += FLOOR - box.min.y
    obj.setDirty?.()
    return obj
}

async function init() {
    await viewer.setEnvironmentMap(ASSETS.env) // lights the meshes (not the background)
    viewer.scene.environmentIntensity = 0.7

    // the room: a Gaussian splat scene, centered and scaled to a radius of 2
    const room = await viewer.load<ISplatObject>(ASSETS.room, {autoCenter: true, autoScale: true, autoScaleRadius: 2})
    if (!room) return
    room.name = 'Room (splats)'
    await room._loadingPromise

    // warm light of the fire, for the meshes
    const fire = new PointLight2(0xffa04a, 3, 4, 1.5)
    fire.name = 'Fire light'
    fire.position.set(0.2, -0.55, -0.15)
    viewer.scene.addObject(fire)

    // meshes in the room: splats and meshes are sorted together, each hides what is behind it
    const [bust, duck] = await Promise.all([
        placeModel(ASSETS.bust, 0.36, 0.62, 0.82, -0.5),
        placeModel(ASSETS.duck, 0.14, -0.1, 0.45, 0.5),
    ])
    // PickingPlugin selects the meshes inside a model: name them after the model
    bust?.traverse(o => o.name = 'Marble bust')
    duck?.traverse(o => o.name = 'Rubber duck')

    const knot = viewer.scene.addObject(new Mesh(new TorusKnotGeometry(0.09, 0.03, 160, 24), new PhysicalMaterial({color: '#e8b04a', metalness: 1, roughness: 0.2})))
    knot.name = 'Gold knot'
    knot.position.set(-0.45, -0.62, 0.55) // in front of the armchair: move it behind to see the chair hide it

    const orb = viewer.scene.addObject(new Mesh(new SphereGeometry(0.07, 48, 24), new PhysicalMaterial({color: '#9fd4ff', emissive: '#3a8dff', emissiveIntensity: 1.2, roughness: 0.1})))
    orb.name = 'Orb'
    orb.position.set(0.3, FLOOR + 0.07, 0.8)

    // the orb floats through the room: in front of the fireplace, behind the shelves and the chair
    const chkOrb = document.getElementById('chk-orb') as HTMLInputElement
    let t = 0
    viewer.addEventListener('preFrame', (e) => {
        if (!chkOrb.checked) return
        t += Math.min(0.05, (e.deltaTime ?? 16) / 1000)
        orb.position.set(Math.sin(t * 0.6) * 1.05, -0.5 + Math.sin(t * 1.3) * 0.25, 0.05 + Math.cos(t * 0.6) * 0.75)
        orb.setDirty?.() // renders the next frame too: the viewer renders only while the orb moves
    })
    chkOrb.addEventListener('change', () => viewer.setDirty())

    // selection: PickingPlugin selects meshes and splats (Spark's raycast), TransformControlsPlugin follows it
    const picking = viewer.getPlugin(PickingPlugin)!
    const statSelected = document.getElementById('stat-selected')!
    picking.addEventListener('selectedObjectChanged', (e) => {
        statSelected.textContent = (e.object as IObject3D | null)?.name || '–'
    })

    const controls = viewer.scene.mainCamera.controls as OrbitControls3 | undefined
    if (controls) {
        controls.minDistance = 0.6
        controls.maxDistance = 6
    }

    // intro: into the room, from the open side
    const camera = viewer.scene.mainCamera
    camera.position.set(0.3, 0.6, 4.2)
    camera.target.set(0, -0.3, 0)
    camera.setDirty()
    viewer.getOrAddPluginSync(CameraViewPlugin).animateToView(
        portraitView('Room', new Vector3(1.1, -0.05, 2.8), new Vector3(0, -0.5, 0)),
        2000, EasingFunctions.easeInOutSine,
    )

    picking.setSelectedObject(knot)

    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    ui.setupPluginUi(GaussianSplattingPlugin)
    ui.setupPluginUi(TransformControlsPlugin, {expanded: false})
    ui.setupPluginUi(PickingPlugin, {expanded: false})
}

/**
 * A camera view that fits a portrait screen (a phone) too: the camera moves back so the subject fits the width, and
 * looks a little lower so the subject is above the card at the bottom of the page.
 */
function portraitView(name: string, position: Vector3, target: Vector3) {
    const aspect = viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)
    if (aspect < 1) {
        const k = Math.min(2.2, 1.15 / aspect)
        const offset = position.clone().sub(target)
        target = target.clone()
        target.y -= offset.length() * 0.12 * (k - 1)
        position = offset.multiplyScalar(k).add(target)
    }
    return new CameraView(name, position, target)
}

_testStart()
init().finally(_testFinish)
