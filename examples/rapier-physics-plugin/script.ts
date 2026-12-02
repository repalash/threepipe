import {
    _testFinish,
    _testStart,
    BoxGeometry,
    CylinderGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    LoadingScreenPlugin,
    Mesh,
    Object3D,
    PhysicalMaterial,
    SphereGeometry,
    ThreeViewer,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createFixedColliders, RapierBodyComponent, RapierColliderComponent, RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
// your own Rapier module: the standard build or the deterministic one (@dimforge/rapier3d-deterministic-compat)
import RAPIER from '@dimforge/rapier3d-compat'
import {createExampleCard} from '../examples-utils/example-card.js'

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
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const physics = rapier.physics!

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#d9dde4')
    viewer.scene.environmentIntensity = 0.6
    viewer.scene.mainCamera.position.set(13, 9, 16)
    viewer.scene.mainCamera.target.set(0, 1.5, 0)

    const sun = new DirectionalLight2(0xffffff, 2.5)
    sun.position.set(6, 14, 8)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 30
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    // the ground: a fixed triangle mesh collider made through the code API, there while the components are stopped too
    // (a RapierColliderComponent with no body above it would be a fixed collider that plays and stops with the others)
    const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(60, 1, 60), new PhysicalMaterial({color: '#9aa3ad', roughness: 0.9})))
    ground.position.y = -0.5
    ground.receiveShadow = true
    ground.name = 'Ground'
    createFixedColliders(physics, ground, {friction: 0.8})

    // a pile of boxes and spheres: a body component each, with the 'auto' collider from its geometry (box, sphere)
    let seed = 7
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const colors = ['#e8302a', '#f2f2f0', '#2f6fdf', '#f5b829']
    const materials = colors.map(color => new PhysicalMaterial({color, roughness: 0.45}))
    for (let i = 0; i < 60; i++) {
        const sphere = random() < 0.35
        const size = 0.5 + random() * 0.6
        const mesh = viewer.scene.addObject(new Mesh(sphere ? new SphereGeometry(size / 2, 24, 16) : new BoxGeometry(size, size, size), materials[i % materials.length]))
        mesh.position.set((random() - 0.5) * 5, 2 + random() * 12, (random() - 0.5) * 5)
        mesh.rotation.set(random() * Math.PI, random() * Math.PI, 0)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.name = (sphere ? 'Sphere ' : 'Box ') + i
        const body = ecp.addComponent(mesh, RapierBodyComponent).component
        // Rapier has no rolling resistance: without angular damping a sphere rolls forever and the pile never sleeps
        if (sphere) body.angularDamping = 1.5
    }

    // compound bodies: a body component on a group, a collider component on each part (placed where the part is)
    const steel = new PhysicalMaterial({color: '#5d6570', roughness: 0.35, metalness: 0.6})
    for (let i = 0; i < 3; i++) {
        const dumbbell = viewer.scene.addObject(new Object3D())
        dumbbell.name = 'Dumbbell ' + i
        dumbbell.position.set(-1.5 + i * 1.5, 16 + i * 2, (random() - 0.5) * 2)
        dumbbell.rotation.set(random(), random() * Math.PI, 0)
        const bar = viewer.scene.addObject(new Mesh(new CylinderGeometry(0.12, 0.12, 2, 16), steel))
        bar.rotation.z = Math.PI / 2
        const weights = [-1, 1].map(x => {
            const weight = viewer.scene.addObject(new Mesh(new SphereGeometry(0.4, 24, 16), steel))
            weight.position.x = x
            return weight
        })
        for (const part of [bar, ...weights]) {
            part.castShadow = part.receiveShadow = true
            dumbbell.add(part)
            ecp.addComponent(part, RapierColliderComponent) // a cylinder and two spheres ('auto')
        }
        const body = ecp.addComponent(dumbbell, RapierBodyComponent).component
        body.mass = 20
        body.angularDamping = 1.5
    }

    // one body through the code API: a heavy ball made with the plugin's world and bound to a mesh, in the same loop
    const ballMesh = new Mesh(new SphereGeometry(0.9, 32, 24), new PhysicalMaterial({color: '#1c1c1c', roughness: 0.5}))
    ballMesh.castShadow = ballMesh.receiveShadow = true
    ballMesh.name = 'Ball (code API)'
    viewer.scene.addObject(ballMesh)
    const ball = physics.addBall(0.9, {position: {x: 5, y: 0.9, z: 7}}, {density: 3000, restitution: 0.2})
    rapier.bind(ballMesh, ball.body)
    const throwBall = () => {
        physics.teleport(ball.body, {x: -11, y: 2, z: 0})
        ball.body.setLinvel({x: 16, y: 3, z: 0}, true)
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(RapierPhysicsPlugin, {expanded: true})
    ui.setupPluginUi(EntityComponentPlugin)

    createExampleCard(viewer, {
        description: [
            '@threepipe/rapier: Rapier physics with body and collider components (the dumbbells are a body with a collider per part). Stop restores the pile, Play drops it again (the same way each time).',
            'The viewer redraws only while something moves: once the pile sleeps, rendering stops. The black ball is bound through the code API.',
        ],
        actions: [
            {type: 'button', label: 'Play', icon: 'play', value: () => ecp.start()},
            {type: 'button', label: 'Stop', icon: 'square', value: () => ecp.stop()},
            {type: 'button', label: 'Throw the ball', icon: 'arrow-right', value: throwBall},
            {type: 'checkbox', label: 'Debug view', property: [rapier, 'debug']},
            {type: 'checkbox', label: 'Running', property: [rapier, 'running']},
            {type: 'monitor', label: 'Awake bodies', property: [rapier, 'awake']},
        ],
    })

    // for the test screenshot: the pile at rest, stepped before the first frame (the same fixed steps as live)
    if (window.TESTING) {
        for (let i = 0; i < 60 * 60 && (i < 30 || physics.awakeCount() > 0); i++) physics.update(1 / 60)
    }
}

_testStart()
init().finally(_testFinish)
