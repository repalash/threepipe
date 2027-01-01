import {
    _testFinish,
    _testStart,
    BoxGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PhysicsBodyComponent,
    PhysicsColliderComponent,
    PhysicsSensorEvent,
    SphereGeometry,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {physicsEngines} from '../examples-utils/physics-engines.js'
import {buildMarbleRun, MARBLE_RADIUS} from './track.js'

/**
 * A marble machine: marbles zig-zag down four ramps, paddle wheels throw them onto the next ramp, a sensor gate counts
 * the laps and a lift (kinematic bodies moved by code) brings them back to the top. Threepipe's core physics components
 * on Rapier or cannon-es, switched live.
 */
async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'Blue'}), EntityComponentPlugin],
    })
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const engines = await physicsEngines(viewer)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#e4e1da')
    viewer.scene.environmentIntensity = 0.8
    viewer.scene.mainCamera.position.set(0.5, 9, 20)
    viewer.scene.mainCamera.target.set(-0.8, 7.6, 0)

    const sun = new DirectionalLight2(0xffffff, 2.4)
    sun.position.set(6, 16, 12)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 32
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    const mat = (color: string, roughness = 0.5, metalness = 0) => new PhysicalMaterial({color, roughness, metalness})
    const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(60, 1, 60), mat('#9c9a94', 0.95)))
    ground.position.y = -0.5
    ground.receiveShadow = true
    ecp.addComponent(ground, PhysicsColliderComponent)

    // the machine: four ramps, two paddle wheels, a feeder with a counting gate, a lift back to the top (track.ts)
    const run = buildMarbleRun(ecp, o => viewer.scene.addObject(o), {
        wood: mat('#c9965e', 0.65), rail: mat('#7a5a3a', 0.6), metal: mat('#c8a24a', 0.3, 0.9), wheel: mat('#d6402e', 0.45),
        glass: new PhysicalMaterial({color: '#cfe8ff', roughness: 0.05, transparent: true, opacity: 0.15, depthWrite: false}),
    })
    const motion = {spin: 3, time: 0}
    viewer.addEventListener('preFrame', e => {
        if (!ecp.running || !engines.plugin.running) return
        const dt = Math.min(0.1, (e.deltaTime || 0) / 1000)
        if (!dt) return
        motion.time += dt
        run.animate(motion.time, motion.spin)
        viewer.setDirty()
    })

    // marbles: components too, dropped onto the top ramp one by one; the lift brings them back up, the floor sensor puts
    // the ones that fly off back on the feeder
    const marbleGeometry = new SphereGeometry(MARBLE_RADIUS, 24, 16)
    const colors = ['#2f6fdf', '#e8302a', '#f5b829', '#1fa463', '#8e44ad', '#ffffff', '#ff7f2a', '#14b8c4'].map(c => mat(c, 0.15))
    const marbles: IObject3D[] = []
    const counts = {total: 40, laps: 0, strays: 0, best: '-'}
    const lapStart = new Map<IObject3D, number>()
    const addMarble = () => {
        const i = marbles.length
        const m = viewer.scene.addObject(new Mesh(marbleGeometry, colors[i % colors.length]))
        m.castShadow = true
        m.name = 'Marble ' + i
        const p = run.spawn(i)
        m.position.set(p.x, p.y, p.z)
        ecp.addComponent(m, {type: PhysicsColliderComponent.ComponentType, state: {density: 2500, restitution: 0.15, friction: 0.3}})
        ecp.addComponent(m, {type: PhysicsBodyComponent.ComponentType, state: {angularDamping: 0.3, canSleep: false}})
        marbles.push(m)
        lapStart.set(m, motion.time)
    }
    let nextAt = 0
    viewer.addEventListener('preFrame', () => {
        if (!ecp.running || marbles.length >= counts.total || motion.time < nextAt) return
        nextAt = motion.time + 0.3
        addMarble()
    })
    const onSensor = (e: PhysicsSensorEvent) => {
        const m = e.other
        if (!marbles.includes(m)) return
        if (e.sensor === run.gate) {
            // a lap: the counter, and the fastest lap of a marble
            counts.laps++
            const lap = motion.time - (lapStart.get(m) ?? motion.time)
            if (lap > 1 && (counts.best === '-' || lap < +counts.best)) counts.best = lap.toFixed(1)
            lapStart.set(m, motion.time)
        } else if (e.sensor === run.floor) {
            counts.strays++
            engines.plugin.setPose(m, run.restart)
            engines.plugin.setVelocity(m, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
        }
    }
    engines.plugin.addEventListener('sensorEnter', onSensor)
    engines.onChange.push(p => p.addEventListener('sensorEnter', onSensor))

    const reset = () => {
        for (const m of marbles) {
            for (const c of EntityComponentPlugin.GetComponents(m)) ecp.removeComponent(m, c.uuid)
            m.removeFromParent()
        }
        marbles.length = 0
        lapStart.clear()
        counts.laps = counts.strays = 0
        counts.best = '-'
        motion.time = nextAt = 0
        run.animate(0, motion.spin)
        engines.plugin.reset()
    }

    createExampleCard(viewer, {
        description: [
            'A marble machine: the marbles zig-zag down four ramps, the paddle wheels throw them onto the next one, a sensor gate on the feeder counts the laps, and the lift (a kinematic tray moved by code) carries them back to the top and tips them out. A sensor over the floor puts strays back.',
            'The Engine dropdown runs the same components on Rapier or cannon-es: compare the laps and the frame time.',
        ],
        actions: [
            ...engines.actions(),
            {type: 'slider', label: 'Wheel speed', property: [motion, 'spin'], bounds: [0, 6], stepSize: 0.1},
            {type: 'slider', label: 'Marbles', property: [counts, 'total'], bounds: [1, 80], stepSize: 1},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: reset},
            {type: 'monitor', label: 'Laps', property: [counts, 'laps']},
            {type: 'monitor', label: 'Fastest lap (s)', property: [counts, 'best']},
            {type: 'monitor', label: 'Strays', property: [counts, 'strays']},
        ],
    })

    if (window.TESTING) {
        for (let i = 0; i < 12; i++) addMarble()
        engines.simulate(1)
        // a still frame for the screenshot
        engines.plugin.running = false
    }
}

_testStart()
init().finally(_testFinish)
