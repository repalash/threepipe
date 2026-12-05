import {
    _testFinish,
    _testStart,
    BoxGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    Object3D,
    PhysicalMaterial,
    PhysicsBodyComponent,
    PhysicsColliderComponent,
    PhysicsSensorEvent,
    SphereGeometry,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {physicsEngines} from '../examples-utils/physics-engines.js'

/**
 * A marble run: marbles roll down ramps onto a spinning paddle wheel and a lift (kinematic bodies moved by code), and
 * into a cup. Sensors count them: one in the cup (the marble goes back to the top), one over the floor for the ones
 * that fly off. Threepipe's core physics components on Rapier or cannon-es, switched live.
 */
async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin, EntityComponentPlugin],
    })
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const engines = await physicsEngines(viewer)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#e4e1da')
    viewer.scene.environmentIntensity = 0.8
    viewer.scene.mainCamera.position.set(2, 7, 17)
    viewer.scene.mainCamera.target.set(0, 4.2, 0)

    const sun = new DirectionalLight2(0xffffff, 2.4)
    sun.position.set(6, 16, 12)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 24
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    const mat = (color: string, roughness = 0.5, metalness = 0) => new PhysicalMaterial({color, roughness, metalness})
    const wood = mat('#c9965e', 0.65), rail = mat('#7a5a3a', 0.6), brass = mat('#c8a24a', 0.3, 0.9), red = mat('#d6402e', 0.45)

    /** A box with a collider component (fixed: no body above it), turned about z. */
    const slab = (w: number, h: number, d: number, x: number, y: number, z: number, rotZ = 0, material = wood, parent?: Object3D) => {
        const m = viewer.scene.addObject(new Mesh(new BoxGeometry(w, h, d), material))
        m.position.set(x, y, z)
        m.rotation.z = rotZ
        m.castShadow = m.receiveShadow = true
        parent?.add(m)
        ecp.addComponent(m, {type: PhysicsColliderComponent.ComponentType, state: {friction: 0.4, restitution: 0.2}})
        return m
    }
    /** A ramp from (x1, y1) to (x2, y2) with rails on both sides. */
    const ramp = (x1: number, y1: number, x2: number, y2: number) => {
        const len = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1)
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2
        slab(len, 0.2, 1.3, cx, cy, 0, a)
        for (const z of [-0.7, 0.7]) slab(len, 0.5, 0.1, cx - Math.sin(a) * 0.15, cy + Math.cos(a) * 0.15, z, a, rail)
    }

    const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(40, 1, 40), mat('#9c9a94', 0.95)))
    ground.position.y = -0.5
    ground.receiveShadow = true
    ecp.addComponent(ground, PhysicsColliderComponent)

    // the track
    ramp(-7, 9.2, 2.2, 7.4)
    slab(0.2, 2, 1.5, -7.2, 9.8, 0) // the hopper's back
    ramp(7, 5.1, -3.4, 3.3)
    slab(0.2, 4, 1.5, 7.3, 6, 0) // a wall that stops what the wheel flings
    ramp(-6.4, 1.3, 3.2, 0.6)
    // the cup at the end, raised over the floor sensor
    slab(1.6, 0.2, 1.6, 4.2, 0.5, 0, 0, brass)
    for (const [x, z, w, d] of [[3.4, 0, 0.1, 1.6], [5, 0, 0.1, 1.6], [4.2, -0.8, 1.6, 0.1], [4.2, 0.8, 1.6, 0.1]]) slab(w, 0.8, d, x, 0.9, z, 0, brass)
    const cupSensor = slab(1.4, 0.4, 1.4, 4.2, 0.8, 0, 0, brass)
    cupSensor.visible = false
    EntityComponentPlugin.GetComponent(cupSensor, PhysicsColliderComponent)!.sensor = true
    // the floor: marbles that fly off
    const floorSensor = slab(40, 0.3, 40, 0, 0.15, 0, 0, wood)
    floorSensor.visible = false
    EntityComponentPlugin.GetComponent(floorSensor, PhysicsColliderComponent)!.sensor = true

    // the paddle wheel: a kinematic body turned by code, its paddles collider components below it
    const wheel = viewer.scene.addObject(new Object3D())
    wheel.name = 'Paddle wheel'
    wheel.position.set(3.6, 6.1, 0)
    for (let i = 0; i < 4; i++) slab(2.4, 0.18, 1.2, 0, 0, 0, i * Math.PI / 4, red, wheel)
    ecp.addComponent(wheel, {type: PhysicsBodyComponent.ComponentType, state: {type: 'kinematic'}})

    // the lift: a kinematic platform going up and down at the end of the second ramp
    const lift = viewer.scene.addObject(new Object3D())
    lift.name = 'Lift'
    lift.position.set(-4.7, 3, 0)
    slab(1.8, 0.2, 1.3, 0, 0, 0, 0.12, brass, lift)
    ecp.addComponent(lift, {type: PhysicsBodyComponent.ComponentType, state: {type: 'kinematic'}})

    const motion = {spin: 1.6, time: 0}
    viewer.addEventListener('preFrame', e => {
        if (!ecp.running || !engines.plugin.running) return
        const dt = Math.min(0.1, (e.deltaTime || 0) / 1000)
        if (!dt) return
        motion.time += dt
        wheel.rotation.z -= motion.spin * dt
        lift.position.y = 2.2 + Math.sin(motion.time * 1.8) * 0.95
        viewer.setDirty()
    })

    // marbles: components too, dropped into the hopper one by one, sent back up from the cup and the floor
    const marbleGeometry = new SphereGeometry(0.17, 24, 16)
    const colors = ['#2f6fdf', '#e8302a', '#f5b829', '#1fa463', '#8e44ad', '#ffffff'].map(c => mat(c, 0.15))
    const marbles: IObject3D[] = []
    const counts = {total: 30, inCup: 0, lost: 0}
    let seed = 3
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const top = (i: number) => ({x: -6.6 + random() * 0.3, y: 9.9 + (i % 5) * 0.4, z: (random() - 0.5) * 0.6})
    const addMarble = () => {
        const i = marbles.length
        const m = viewer.scene.addObject(new Mesh(marbleGeometry, colors[i % colors.length]))
        m.castShadow = true
        m.name = 'Marble ' + i
        const p = top(i)
        m.position.set(p.x, p.y, p.z)
        ecp.addComponent(m, {type: PhysicsColliderComponent.ComponentType, state: {density: 2500, restitution: 0.3, friction: 0.3}})
        ecp.addComponent(m, {type: PhysicsBodyComponent.ComponentType, state: {angularDamping: 0.3, canSleep: false}})
        marbles.push(m)
    }
    let nextAt = 0
    viewer.addEventListener('preFrame', () => {
        if (!ecp.running || marbles.length >= counts.total || motion.time < nextAt) return
        nextAt = motion.time + 0.35
        addMarble()
    })
    const recycle = (o: Object3D) => {
        const p = top(marbles.indexOf(o as IObject3D))
        engines.plugin.setPose(o, p)
        engines.plugin.setVelocity(o, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    }
    const onSensor = (e: PhysicsSensorEvent) => {
        if (!marbles.includes(e.otherBody)) return
        if (e.sensor === cupSensor) counts.inCup++
        else if (e.sensor === floorSensor) counts.lost++
        else return
        recycle(e.otherBody)
    }
    engines.plugin.addEventListener('sensorEnter', onSensor)
    engines.onChange.push(p => p.addEventListener('sensorEnter', onSensor))

    const reset = () => {
        for (const m of marbles) {
            for (const c of EntityComponentPlugin.GetComponents(m)) ecp.removeComponent(m, c.uuid)
            m.removeFromParent()
        }
        marbles.length = 0
        counts.inCup = counts.lost = 0
        motion.time = nextAt = 0
        engines.plugin.reset()
    }

    createExampleCard(viewer, {
        description: [
            'Marbles roll down the ramps, ride the paddle wheel and the lift (kinematic bodies moved by code) and drop into the cup. A sensor in the cup counts them and sends them back to the top; another catches the ones that fly off.',
            'The Engine dropdown runs the same components on Rapier or cannon-es.',
        ],
        actions: [
            ...engines.actions(),
            {type: 'slider', label: 'Wheel speed', property: [motion, 'spin'], bounds: [0, 4], stepSize: 0.1},
            {type: 'slider', label: 'Marbles', property: [counts, 'total'], bounds: [1, 80], stepSize: 1},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: reset},
            {type: 'monitor', label: 'In the cup', property: [counts, 'inCup']},
            {type: 'monitor', label: 'Flew off', property: [counts, 'lost']},
        ],
    })

    if (window.TESTING) {
        for (let i = 0; i < 8; i++) addMarble()
        engines.simulate(1)
        // a still frame for the screenshot
        engines.plugin.running = false
    }
}

_testStart()
init().finally(_testFinish)
