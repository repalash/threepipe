import {
    _testFinish,
    _testStart,
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PhysicsColliderComponent,
    ThreeViewer,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {RapierPhysicsPlugin, signedVolume} from '@threepipe/rapier/plugin'
import {VehicleDamageComponent, VehicleDamagePlugin, standInBody, XRAY_MODES} from '@threepipe/vehicle-damage/plugin'
// your own Rapier module: the standard build or the deterministic one (@dimforge/rapier3d-deterministic-compat)
import RAPIER from '@dimforge/rapier3d-compat'
import {createExampleCard} from '../examples-utils/example-card.js'

/**
 * Soft-body vehicle damage: a box car (the package's stand-in body, an 80s three-box shape) driven into a concrete wall. The
 * VehicleDamageComponent gives the car a damage body in the RapierPhysicsPlugin's world: a plastic shell lattice dents
 * from the contacts, the car's mesh bends with it, and its paint creases, scratches and chips where the metal bent. The
 * x-ray shows the lattice, coloured by what the metal is doing. Crash again (stop, then play) puts the car back.
 */
async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin, EntityComponentPlugin],
    })

    // the -compat builds load their WebAssembly in init()
    await RAPIER.init()
    const rapier = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER))
    const damage = viewer.addPluginSync(VehicleDamagePlugin)
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const physics = rapier.physics!

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#d9dde4')
    viewer.scene.environmentIntensity = 0.7
    viewer.scene.mainCamera.position.set(-7, 3.2, 1.2)
    viewer.scene.mainCamera.target.set(0.4, 0.5, 4.2)

    const sun = new DirectionalLight2(0xffffff, 2.5)
    sun.position.set(-6, 12, -2)
    sun.lookAt(0, 0, 3)
    sun.castShadow = true
    sun.shadowFrustum = 16
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    // the ground: a collider component, a fixed box (its shape 'auto' from the box geometry). Not a triangle mesh: the
    // car slides on its floor (it has no wheels), and a sliding hull can catch on the edge between two triangles
    const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(60, 1, 60), new PhysicalMaterial({color: '#9aa3ad', roughness: 0.9})))
    ground.position.y = -0.5
    ground.receiveShadow = true
    ground.name = 'Ground'
    ecp.addComponent(ground, PhysicsColliderComponent).component.friction = 0.8

    // the wall: a collider component (a fixed box from its geometry), its face at z = 6
    const wall = viewer.scene.addObject(new Mesh(new BoxGeometry(5, 1.6, 1), new PhysicalMaterial({color: '#b9b4aa', roughness: 0.85})))
    wall.position.set(0, 0.8, 6.5)
    wall.castShadow = wall.receiveShadow = true
    wall.name = 'Wall'
    ecp.addComponent(wall, PhysicsColliderComponent)

    // the car: the stand-in body's outer surface (+z forward, its origin on the ground) as a mesh
    const surface = standInBody().surface.tessellate(0.04)
    const positions = Float32Array.from(surface.positions as ArrayLike<number>)
    const quads = surface.quads as ArrayLike<number>
    let index: number[] = []
    for (let i = 0; i < quads.length; i += 4) index.push(quads[i], quads[i + 1], quads[i + 2], quads[i], quads[i + 2], quads[i + 3])
    // three.js front faces are counter-clockwise: flip the triangles if the surface faces inward
    if (signedVolume(positions, index) < 0) index = index.map((v, i) => i % 3 === 1 ? index[i + 1] : i % 3 === 2 ? index[i - 1] : v)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    const car = viewer.scene.addObject(new Mesh(geometry, new PhysicalMaterial({color: '#c0170b', roughness: 0.35, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08})))
    car.name = 'Car'
    car.castShadow = car.receiveShadow = true
    // no wheels: the body rests on its floor, 0.3 m above its origin (where the wheels would touch the ground)
    car.position.set(0, -0.29, 0)
    const vehicle = ecp.addComponent(car, VehicleDamageComponent).component

    const settings = {speed: 50, dent: '-', frontCrush: '-'}
    const launch = () => {
        // the damage body is the car's rigid body while the component plays, in the physics plugin like any body
        rapier.setVelocity(car, {x: 0, y: 0, z: settings.speed / 3.6})
    }
    const crash = () => {
        ecp.stop()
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

    createExampleCard(viewer, {
        description: [
            '@threepipe/vehicle-damage: a car with a VehicleDamageComponent driven into a wall. Its damage body is a plastic shell lattice in the Rapier world: the contacts dent it, the mesh bends with it, and the paint creases and chips where the metal bent.',
            'The x-ray draws the lattice: blue at rest, amber where squeezed, red where stretched, crimson where bent for good. Crash again puts the car back (stop, then play) and drives it at the speed set.',
        ],
        actions: [
            {type: 'slider', label: 'Speed (km/h)', bounds: [10, 90], stepSize: 5, property: [settings, 'speed']},
            {type: 'button', label: 'Crash again', icon: 'rotate-ccw', value: crash},
            {type: 'dropdown', label: 'X-ray', property: [damage, 'xray'], children: XRAY_MODES.map(m => ({label: m, value: m}))},
            {type: 'button', label: 'Repair', icon: 'wand-sparkles', value: () => vehicle.repair()},
            {type: 'monitor', label: 'Deepest dent', property: [settings, 'dent']},
            {type: 'monitor', label: 'Front crush', property: [settings, 'frontCrush']},
        ],
    })

    launch()
    // for the test screenshot: the crash to its end, stepped before the first frame (the same fixed steps as live)
    if (window.TESTING) {
        for (let i = 0; i < 60 * 10 && (i < 60 || physics.awakeCount() > 0 || !vehicle.damage?.damage.asleep); i++) physics.update(1 / 60)
    }
}

_testStart()
init().finally(_testFinish)
