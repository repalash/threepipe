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
    Raycaster,
    SphereGeometry,
    ThreeViewer,
    Vector2,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import type {RapierBodyComponent as BodyComponent} from '@threepipe/rapier/plugin'
import {createFixedColliders, RapierBodyComponent, RapierColliderComponent, RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
// your own Rapier module: the standard build or the deterministic one (@dimforge/rapier3d-deterministic-compat)
import RAPIER from '@dimforge/rapier3d-compat'
import {createExampleCard} from '../examples-utils/example-card.js'

/**
 * A physics playground: click anywhere to throw a ball there. A brick wall, a plank tower and a run of growing dominoes
 * into a pyramid of crates wait at rest (`startAsleep`), boxes rain into the middle, and a spinning sweeper (a kinematic
 * body moved by code) pushes them around. Everything but the thrown balls is a body or collider component: Reset (stop,
 * then play) puts it all back.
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
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const physics = rapier.physics!

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#d9dde4')
    viewer.scene.environmentIntensity = 0.6
    viewer.scene.mainCamera.position.set(11, 10, 18)
    viewer.scene.mainCamera.target.set(-1.8, 1.2, -0.5)

    const sun = new DirectionalLight2(0xffffff, 2.5)
    sun.position.set(8, 16, 10)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 34
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    // the ground: a fixed triangle mesh collider made through the code API, there while the components are stopped too
    const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(60, 1, 60), new PhysicalMaterial({color: '#9aa3ad', roughness: 0.9})))
    ground.position.y = -0.5
    ground.receiveShadow = true
    ground.name = 'Ground'
    createFixedColliders(physics, ground, {friction: 0.8})

    const mat = (color: string, roughness = 0.45, metalness = 0) => new PhysicalMaterial({color, roughness, metalness})
    const red = mat('#e8302a'), white = mat('#f2f2f0'), blue = mat('#2f6fdf'), yellow = mat('#f5b829'), wood = mat('#c8955a', 0.7)
    const steel = mat('#5d6570', 0.35, 0.6)

    /** A mesh with a body component (an 'auto' collider from its geometry). The settings go in as the component's initial
     * state: the components run already, so a body starts as it is added (`startAsleep` set after that would wait for the
     * next start). */
    const body = (mesh: Mesh, name: string, setup: Partial<Pick<BodyComponent, 'mass' | 'startAsleep' | 'angularDamping' | 'type' | 'ccd'>> = {}) => {
        mesh.castShadow = mesh.receiveShadow = true
        mesh.name = name
        return ecp.addComponent<typeof RapierBodyComponent>(viewer.scene.addObject(mesh), {type: RapierBodyComponent.ComponentType, state: setup}).component
    }

    // a brick wall at rest: placed asleep, it stands still until something hits it
    const brick = new BoxGeometry(1, 0.5, 0.5), halfBrick = new BoxGeometry(0.5, 0.5, 0.5)
    for (let row = 0; row < 7; row++) {
        // even rows: 9 bricks; odd rows: a half brick at each end and 8 bricks between, 9 m long either way
        const odd = row % 2 === 1
        const xs = odd ? [-4.25, ...Array.from({length: 8}, (_, i) => -3.5 + i), 4.25] : Array.from({length: 9}, (_, i) => -4 + i)
        xs.forEach((x, i) => {
            const half = odd && (i === 0 || i === xs.length - 1)
            const m = new Mesh(half ? halfBrick : brick, (row * 3 + i) % 7 === 0 ? white : red)
            m.position.set(x, 0.25 + row * 0.5, -6)
            body(m, `Brick ${row}.${i}`, {mass: half ? 12 : 25, startAsleep: true})
        })
    }

    // a run of dominoes along a curve, each 8 % taller than the one before (the domino effect: a 0.5 m one topples a
    // 2.5 m one in the end), the last one falling into a pyramid of crates
    const curve = (t: number) => ({x: -8.5 + 14 * t, z: 7.5 - 5 * t * t})
    const dominoes: BodyComponent[] = []
    let last = curve(0), run = 0, height = 0.5, end = {x: 0, z: 0, dx: 1, dz: 0}
    for (let t = 0; t <= 1; t += 0.001) {
        const p = curve(t)
        run += Math.hypot(p.x - last.x, p.z - last.z)
        last = p
        // the next one stands 0.55 of the current one's height ahead, so the current one reaches it as it falls
        if (dominoes.length && run < 0.55 * height / 1.08) continue
        run = 0
        const m = new Mesh(new BoxGeometry(0.15 * height, height, 0.45 * height), dominoes.length % 2 ? white : blue)
        m.position.set(p.x, height / 2, p.z)
        const dx = 14, dz = -10 * t, l = Math.hypot(dx, dz)
        m.rotation.y = Math.atan2(-dz, dx) // the thin side along the curve
        dominoes.push(body(m, `Domino ${dominoes.length}`, {mass: 3 * (height / 0.5) ** 3 / 8, startAsleep: true}))
        end = {x: p.x, z: p.z, dx: dx / l, dz: dz / l}
        height *= 1.08
    }
    const pushDominoes = () => {
        const first = dominoes[0].body
        if (!first) return
        const q = first.rotation()
        // along the domino's local +x (the curve's direction), near its top
        const dir = {x: 1 - 2 * (q.y * q.y + q.z * q.z), z: 2 * (q.x * q.z - q.w * q.y)}
        const p = first.translation()
        first.applyImpulseAtPoint({x: dir.x * 0.6, y: 0, z: dir.z * 0.6}, {x: p.x, y: p.y + 0.2, z: p.z}, true)
    }

    // a pyramid of crates where the last domino falls: far enough that the domino hits it well into its fall, when fast
    const lastHeight = height / 1.08, crate = new BoxGeometry(0.6, 0.6, 0.6)
    const gap = 0.8 * lastHeight + 0.3
    const pyramidAt = {x: end.x + end.dx * gap, z: end.z + end.dz * gap}
    for (let row = 0; row < 5; row++) {
        for (let i = 0; i < 5 - row; i++) {
            const across = (i - (4 - row) / 2) * 0.6 // rows across the run's direction
            const m = new Mesh(crate, (row + i) % 2 ? yellow : white)
            m.position.set(pyramidAt.x - end.dz * across, 0.3 + row * 0.6, pyramidAt.z + end.dx * across)
            m.rotation.y = Math.atan2(-end.dz, end.dx)
            body(m, `Crate ${row}.${i}`, {mass: 3, startAsleep: true})
        }
    }

    // a plank tower to throw balls at: three planks a layer, crossed
    const plank = new BoxGeometry(1.5, 0.3, 0.5), woodDark = mat('#9a6a3c', 0.7)
    const towerAt = {x: -7.5, z: -1.5}
    for (let layer = 0; layer < 14; layer++) {
        for (let i = 0; i < 3; i++) {
            const m = new Mesh(plank, layer % 2 ? woodDark : wood)
            const across = (i - 1) * 0.5
            if (layer % 2) {
                m.rotation.y = Math.PI / 2
                m.position.set(towerAt.x + across, 0.15 + layer * 0.3, towerAt.z)
            } else m.position.set(towerAt.x, 0.15 + layer * 0.3, towerAt.z + across)
            body(m, `Plank ${layer}.${i}`, {mass: 5, startAsleep: true})
        }
    }

    // boxes and balls raining into the middle
    let seed = 7
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const colors = [red, white, blue, yellow]
    for (let i = 0; i < 36; i++) {
        const sphere = random() < 0.35
        const size = 0.45 + random() * 0.5
        const m = new Mesh(sphere ? new SphereGeometry(size / 2, 24, 16) : new BoxGeometry(size, size, size), colors[i % colors.length])
        m.position.set((random() - 0.5) * 3.6, 3 + random() * 8, -0.5 + (random() - 0.5) * 3.6)
        m.rotation.set(random() * Math.PI, random() * Math.PI, 0)
        // Rapier has no rolling resistance: without angular damping a sphere rolls forever and the pile never sleeps
        body(m, (sphere ? 'Sphere ' : 'Box ') + i, {mass: size * 20, angularDamping: sphere ? 1.5 : 0.2})
    }

    // compound bodies: a body component on a group, a collider component on each part (placed where the part is)
    for (let i = 0; i < 3; i++) {
        const dumbbell = viewer.scene.addObject(new Object3D())
        dumbbell.name = 'Dumbbell ' + i
        dumbbell.position.set(-1.5 + i * 1.5, 12 + i * 2, -0.5 + (random() - 0.5) * 2)
        dumbbell.rotation.set(random(), random() * Math.PI, 0)
        const bar = viewer.scene.addObject(new Mesh(new CylinderGeometry(0.1, 0.1, 1.6, 16), steel))
        bar.rotation.z = Math.PI / 2
        const weights = [-0.8, 0.8].map(x => {
            const weight = viewer.scene.addObject(new Mesh(new SphereGeometry(0.32, 24, 16), steel))
            weight.position.x = x
            return weight
        })
        for (const part of [bar, ...weights]) {
            part.castShadow = part.receiveShadow = true
            dumbbell.add(part)
            ecp.addComponent(part, RapierColliderComponent) // a cylinder and two spheres ('auto')
        }
        ecp.addComponent(dumbbell, {type: RapierBodyComponent.ComponentType, state: {mass: 30, angularDamping: 1.5}})
    }

    // the sweeper: a kinematic body, moved by code; the plugin moves its body after it, pushing whatever it meets
    const sweeper = viewer.scene.addObject(new Object3D())
    sweeper.name = 'Sweeper'
    sweeper.position.set(0, 0, -0.5)
    const arm = viewer.scene.addObject(new Mesh(new BoxGeometry(6.4, 0.5, 0.35), yellow))
    arm.position.y = 0.3
    const hub = viewer.scene.addObject(new Mesh(new CylinderGeometry(0.45, 0.45, 0.9, 24), steel))
    hub.position.y = 0.45
    for (const part of [arm, hub]) {
        part.castShadow = part.receiveShadow = true
        sweeper.add(part)
        ecp.addComponent(part, RapierColliderComponent)
    }
    ecp.addComponent(sweeper, {type: RapierBodyComponent.ComponentType, state: {type: 'kinematic'}})
    const spin = {on: false, speed: 1.6}
    viewer.addEventListener('preFrame', e => {
        if (!spin.on || !ecp.running) return
        sweeper.rotation.y += spin.speed * Math.min(0.1, (e.deltaTime || 0) / 1000)
        viewer.setDirty()
    })

    // thrown balls: the code API, the same loop as the components; the oldest goes when there are too many
    const ballGeometry = new SphereGeometry(0.3, 24, 16), ballMaterial = mat('#1c1c1c', 0.5)
    const balls: {mesh: Mesh, body: ReturnType<typeof physics.addBall>['body']}[] = []
    const removeBall = (b: typeof balls[number]) => {
        physics.removeBody(b.body)
        b.mesh.removeFromParent()
    }
    const raycaster = new Raycaster(), ndc = new Vector2()
    const throwBall = (x = 0, y = 0) => {
        const camera = viewer.scene.mainCamera
        ndc.set(x, y)
        raycaster.setFromCamera(ndc, camera)
        const {origin, direction} = raycaster.ray
        const start = origin.clone().addScaledVector(direction, 1.5)
        const mesh = new Mesh(ballGeometry, ballMaterial)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.name = 'Thrown ball'
        viewer.scene.addObject(mesh)
        const b = physics.addBall(0.3, {position: start, linearVelocity: direction.clone().multiplyScalar(26), ccd: true}, {density: 2500, restitution: 0.2})
        rapier.bind(mesh, b.body)
        balls.push({mesh, body: b.body})
        if (balls.length > 16) removeBall(balls.shift()!)
    }
    // a click (not a drag of the camera) throws a ball at that point
    const canvas = viewer.canvas
    let down: {x: number, y: number, t: number} | null = null
    canvas.addEventListener('pointerdown', e => { down = e.button === 0 ? {x: e.clientX, y: e.clientY, t: performance.now()} : null })
    canvas.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 400) return
        const r = canvas.getBoundingClientRect()
        throwBall((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1)
        down = null
    })

    const reset = () => {
        for (const b of balls) removeBall(b)
        balls.length = 0
        spin.on = false
        ecp.stop()
        ecp.start()
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(RapierPhysicsPlugin, {expanded: false})
    ui.setupPluginUi(EntityComponentPlugin)

    createExampleCard(viewer, {
        description: [
            '@threepipe/rapier: click anywhere to throw a ball, push the dominoes, spin the sweeper. The wall, the tower, the dominoes and the crates are placed asleep (startAsleep) and wait for a hit; the sweeper is a kinematic body turned by code.',
            'Every object is a body or collider component (the dumbbells are one body with a collider per part); the balls use the code API. Reset puts everything back the same way each time. Once all is asleep, rendering stops.',
        ],
        actions: [
            {type: 'button', label: 'Throw a ball', icon: 'circle-dot', value: () => throwBall()},
            {type: 'button', label: 'Push the dominoes', icon: 'arrow-right', value: pushDominoes},
            {type: 'checkbox', label: 'Spin the sweeper', property: [spin, 'on']},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: reset},
            {type: 'checkbox', label: 'Debug view', property: [rapier, 'debug']},
            {type: 'monitor', label: 'Awake bodies', property: [rapier, 'awake']},
        ],
    })

    // for the test screenshot: the rain at rest, stepped before the first frame (the same fixed steps as live)
    if (window.TESTING) {
        for (let i = 0; i < 60 * 60 && (i < 30 || physics.awakeCount() > 0); i++) physics.update(1 / 60)
    }
}

_testStart()
init().finally(_testFinish)
