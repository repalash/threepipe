import {
    _testFinish,
    _testStart,
    BoxGeometry,
    Box3,
    CylinderGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    Object3D,
    PhysicalMaterial,
    PhysicsColliderComponent,
    ThreeViewer,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import {VehicleDamageComponent, VehicleDamagePlugin, XRAY_MODES} from '@threepipe/vehicle-damage/plugin'
// your own Rapier module: the standard build or the deterministic one (@dimforge/rapier3d-deterministic-compat)
import RAPIER from '@dimforge/rapier3d-compat'
import {createExampleCard} from '../examples-utils/example-card.js'

/**
 * Soft-body vehicle damage on a glTF car: Khronos' Car Concept gets a VehicleDamageComponent, which fits a damage lattice to the
 * car's own shape (its wheels found by name, left out, and used for the axles), and drives into a wall or a pole. The
 * car's meshes bend with the lattice and their paint scuffs where the metal bent; the x-ray shows the lattice.
 */
async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin, EntityComponentPlugin],
    })

    await RAPIER.init()
    const rapier = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER))
    const damage = viewer.addPluginSync(VehicleDamagePlugin)
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const physics = rapier.physics!

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#d9dde4')
    viewer.scene.environmentIntensity = 0.8
    // the camera on the car's front left, where it meets the obstacle
    viewer.scene.mainCamera.position.set(-7, 2.8, 0.4)
    viewer.scene.mainCamera.target.set(0.4, 0.6, 3.6)

    const sun = new DirectionalLight2(0xffffff, 2.5)
    sun.position.set(-6, 12, -2)
    sun.lookAt(0, 0, 3)
    sun.castShadow = true
    sun.shadowFrustum = 16
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    // the car. Car Concept is in metres and y-up, its nose to +z and its wheels on y = 0, as the car frame wants, but
    // its body is not centred on z = 0 (it runs from z -1.94 to 2.42). The car frame is the frame of the object with the
    // component: a root at the origin, with the model under it moved back by half the difference
    const model = await viewer.load<IObject3D>('https://samples.threepipe.org/khronos/CarConcept.glb')
    if (!model) throw new Error('the car did not load')
    const bounds = new Box3().setFromObject(model)
    const car = viewer.scene.addObject(new Object3D()) as IObject3D
    car.name = 'Car'
    car.add(model)
    model.position.z = -(bounds.min.z + bounds.max.z) / 2
    model.traverse(o => { o.castShadow = o.receiveShadow = true })
    // its wheels are the nodes WheelFrontL, WheelFrontR, WheelRearL and WheelRearR (the tyre, with the rim and the brake
    // under it), found by name; its steering wheel (InteriorSteeringWheel01...) is not one (names with 'steer' are not)
    const vehicle = ecp.addComponent(car, VehicleDamageComponent).component
    vehicle.mass = 1500
    // the component fitted the lattice to the car's shape as it started: what it found
    const fit = vehicle.bodyFit
    if (fit) console.log('Car Concept fitted:', fit.description, fit.notes)

    // the package simulates the body, not the wheels: the car slides on its floor. So the ground's collider is an
    // invisible box raised to the floor's height, and the wheels stand on the visible ground under it
    const floorY = fit?.description.floorY ?? 0
    const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(60, 1, 60), new PhysicalMaterial({color: '#9aa3ad', roughness: 0.9})))
    ground.position.y = -0.5
    ground.receiveShadow = true
    ground.name = 'Ground'
    const groundCollider = viewer.scene.addObject(new Mesh(new BoxGeometry(60, 1, 60)))
    groundCollider.name = 'Ground collider'
    groundCollider.visible = false
    groundCollider.position.y = floorY - 0.5
    ecp.addComponent(groundCollider, PhysicsColliderComponent).component.friction = 0.8

    // the obstacles: a concrete wall and a steel pole, fixed colliders from their geometry; the one in use stands 3 m
    // ahead of the car's nose, the other aside
    const length = bounds.max.z - bounds.min.z
    const wall = viewer.scene.addObject(new Mesh(new BoxGeometry(5, 1.6, 1), new PhysicalMaterial({color: '#b9b4aa', roughness: 0.85})))
    wall.name = 'Wall'
    const pole = viewer.scene.addObject(new Mesh(new CylinderGeometry(0.15, 0.15, 3, 24), new PhysicalMaterial({color: '#7d8590', roughness: 0.4, metalness: 0.8})))
    pole.name = 'Pole'
    const settings = {obstacle: 'wall' as 'wall' | 'pole', speed: 50, dent: '-', frontCrush: '-'}
    const place = () => {
        const ahead = length / 2 + 3
        wall.position.set(settings.obstacle === 'wall' ? 0 : 8, 0.8, ahead + 0.5)
        // the pole a little off the middle: it meets the bumper, not the badge
        pole.position.set(settings.obstacle === 'pole' ? 0.25 : -8, 1.5, ahead + 0.15)
    }
    place()
    for (const o of [wall, pole]) {
        o.castShadow = o.receiveShadow = true
        ecp.addComponent(o, PhysicsColliderComponent)
    }
    const launch = () => {
        // the damage body is the car's rigid body while the component plays
        vehicle.damage?.body.setLinvel({x: 0, y: 0, z: settings.speed / 3.6}, true)
    }
    const crash = () => {
        // stop puts the car back undamaged (and the obstacles' colliders are made again where they are now)
        ecp.stop()
        place()
        ecp.start()
        launch()
    }
    viewer.addEventListener('postFrame', () => {
        const r = vehicle.damage?.readouts()
        settings.dent = r ? (r.dent * 100).toFixed(1) + ' cm' : '-'
        settings.frontCrush = r ? (r.frontCrush * 100).toFixed(1) + ' cm' : '-'
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(VehicleDamagePlugin)
    ui.setupPluginUi(RapierPhysicsPlugin, {expanded: false})

    const credit = document.createElement('p')
    credit.style.cssText = 'font-size: 11px; opacity: 0.8; margin: 0.5em 0 0'
    credit.innerHTML = 'Car Concept: &copy; 2024 Darmstadt Graphics Group GmbH (Eric Chadwick), ' +
        '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>, from the ' +
        '<a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept" target="_blank">Khronos glTF Sample Assets</a>. ' +
        'The Khronos (&copy; 2015) and 3D Commerce (&copy; 2017) logos on it are trademarks of the Khronos Group, not under CC BY ' +
        '(<a href="https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/LICENSES/LicenseRef-LegalMark-Khronos.txt" target="_blank">Khronos legal mark</a>).'

    createExampleCard(viewer, {
        description: [
            '@threepipe/vehicle-damage on a glTF car: the VehicleDamageComponent fits a damage lattice to the car\'s shape (its wheels found by name and left out) and the car drives into a wall or a pole. The meshes bend with the lattice, and the paint scuffs and chips where the metal bent.',
            'The x-ray draws the lattice: blue at rest, amber where squeezed, red where stretched, crimson where bent for good. Crash puts the car back and drives it at the speed set.',
        ],
        actions: [
            {type: 'dropdown', label: 'Obstacle', property: [settings, 'obstacle'], children: ['wall', 'pole'].map(v => ({label: v, value: v})), onChange: crash},
            {type: 'slider', label: 'Speed (km/h)', bounds: [10, 90], stepSize: 5, property: [settings, 'speed']},
            {type: 'button', label: 'Crash', icon: 'rotate-ccw', value: crash},
            {type: 'dropdown', label: 'X-ray', property: [damage, 'xray'], children: XRAY_MODES.map(m => ({label: m, value: m}))},
            {type: 'button', label: 'Repair', icon: 'wand-sparkles', value: () => vehicle.repair()},
            {type: 'monitor', label: 'Deepest dent', property: [settings, 'dent']},
            {type: 'monitor', label: 'Front crush', property: [settings, 'frontCrush']},
        ],
        content: credit,
    })

    crash()
    // for the test screenshot: the crash to its end, stepped before the first frame (the same fixed steps as live)
    if (window.TESTING) {
        for (let i = 0; i < 60 * 10 && (i < 60 || physics.awakeCount() > 0 || !vehicle.damage?.damage.asleep); i++) physics.update(1 / 60)
    }
}

_testStart()
init().finally(_testFinish)
