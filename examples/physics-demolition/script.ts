import {
    _testFinish,
    _testStart,
    BoxGeometry,
    CylinderGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PhysicsBodyComponent,
    PhysicsColliderComponent,
    PhysicsHitEvent,
    PhysicsJointComponent,
    Quaternion,
    SphereGeometry,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {physicsEngines} from '../examples-utils/physics-engines.js'

/**
 * Demolition: a round tower of 360 blocks placed asleep, a wrecking ball hanging from a crane on a rope joint, and a
 * cannon that fires heavy balls at the tower (click to fire at a point). All of it is threepipe's core physics
 * components, so the Engine dropdown runs it on Rapier or cannon-es, live.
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
    viewer.scene.backgroundColor?.set('#cfd6e0')
    viewer.scene.environmentIntensity = 0.7
    viewer.scene.mainCamera.position.set(-16, 11, 24)
    viewer.scene.mainCamera.target.set(1, 4.5, 0)

    const sun = new DirectionalLight2(0xffffff, 2.6)
    sun.position.set(-10, 20, 12)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 40
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    const mat = (color: string, roughness = 0.6, metalness = 0) => new PhysicalMaterial({color, roughness, metalness})
    const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(80, 1, 80), mat('#8d969f', 0.95)))
    ground.position.y = -0.5
    ground.receiveShadow = true
    ground.name = 'Ground'
    ecp.addComponent(ground, {type: PhysicsColliderComponent.ComponentType, state: {friction: 0.8}})

    // ---------- the tower: 24 rings of 15 blocks, every other ring turned half a block (a brick bond) ----------
    const rings = 24, perRing = 15, radius = 3.2, blockH = 0.5
    const blockGeometry = new BoxGeometry(2 * Math.PI * radius / perRing * 0.97, blockH, 0.7)
    const stone = [mat('#d8cfc0'), mat('#c7b9a3'), mat('#b49c80'), mat('#e9e3d8')]
    for (let ring = 0; ring < rings; ring++) {
        for (let i = 0; i < perRing; i++) {
            const a = (i + (ring % 2) * 0.5) / perRing * Math.PI * 2
            const m = new Mesh(blockGeometry, stone[(ring * 7 + i * 3) % stone.length])
            m.position.set(Math.cos(a) * radius, blockH / 2 + ring * blockH, Math.sin(a) * radius)
            m.rotation.y = -a + Math.PI / 2
            m.castShadow = m.receiveShadow = true
            m.name = `Block ${ring}.${i}`
            // placed asleep: the tower stands still until something hits it
            ecp.addComponent(viewer.scene.addObject(m), {type: PhysicsBodyComponent.ComponentType, state: {mass: 40, startAsleep: true}})
        }
    }

    // ---------- the crane and its wrecking ball on a rope ----------
    const steel = mat('#3b4250', 0.4, 0.7), yellow = mat('#f2b322', 0.5)
    const anchor = new Vector3(9.5, 15, 0)
    const mast = viewer.scene.addObject(new Mesh(new BoxGeometry(0.8, 16, 0.8), yellow))
    mast.position.set(14, 8, 0)
    mast.castShadow = true
    ecp.addComponent(mast, PhysicsColliderComponent)
    const jib = viewer.scene.addObject(new Mesh(new BoxGeometry(6, 0.6, 0.6), yellow))
    jib.position.set(11.6, 15.3, 0)
    jib.castShadow = true
    const ropeLength = 9
    const ball = viewer.scene.addObject(new Mesh(new SphereGeometry(1.1, 32, 24), steel))
    ball.name = 'Wrecking ball'
    ball.castShadow = true
    ball.position.set(anchor.x, anchor.y - ropeLength - 1.1, 0)
    ecp.addComponent(ball, {type: PhysicsBodyComponent.ComponentType, state: {mass: 2500, angularDamping: 0.5, linearDamping: 0.02}})
    const rope = ecp.addComponent(ball, PhysicsJointComponent).component
    rope.type = 'distance'
    rope.frameAPosition = [0, 1.1, 0] // the top of the ball
    rope.autoFrameB = false
    rope.frameBPosition = anchor.toArray() // on the world
    rope.limitEnabled = true
    rope.limitUpper = ropeLength
    // the rope drawn between the anchor and the ball's top each frame
    const ropeMesh = viewer.scene.addObject(new Mesh(new CylinderGeometry(0.06, 0.06, 1, 8), mat('#222222', 0.8)))
    ropeMesh.castShadow = true
    const top = new Vector3(), mid = new Vector3(), up = new Vector3(0, 1, 0), q = new Quaternion()
    viewer.addEventListener('preFrame', () => {
        top.set(0, 1.1, 0).applyQuaternion(ball.quaternion).add(ball.position)
        mid.addVectors(top, anchor).multiplyScalar(0.5)
        const len = top.distanceTo(anchor)
        if (ropeMesh.position.equals(mid) && Math.abs(ropeMesh.scale.y - len) < 1e-6) return
        ropeMesh.position.copy(mid)
        ropeMesh.quaternion.copy(q.setFromUnitVectors(up, top.sub(anchor).normalize()))
        ropeMesh.scale.set(1, len, 1)
        ropeMesh.updateMatrix()
        viewer.setDirty()
    })
    const swing = () => {
        // pulled back on its rope, away from the tower, and let go
        const a = 1.1
        const p = new Vector3(Math.sin(a) * (ropeLength + 1.1), -Math.cos(a) * (ropeLength + 1.1), 0).add(anchor)
        const look = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a)
        engines.plugin.setPose(ball, p, look)
        engines.plugin.setVelocity(ball, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    }

    // ---------- the cannon ----------
    const barrelAt = new Vector3(-14, 1.2, 9)
    const barrel = viewer.scene.addObject(new Mesh(new CylinderGeometry(0.45, 0.6, 3, 24), steel))
    barrel.position.copy(barrelAt)
    barrel.castShadow = true
    const aim = new Vector3(0, 4, 0)
    const pointBarrel = () => {
        barrel.quaternion.setFromUnitVectors(up, aim.clone().sub(barrelAt).normalize())
        barrel.updateMatrix()
    }
    pointBarrel()
    const hits = {count: 0, fastest: '0'}
    const shotGeometry = new SphereGeometry(0.35, 24, 16), shotMaterial = mat('#16181d', 0.35, 0.8)
    const shots: IObject3D[] = []
    const fire = (target?: Vector3) => {
        if (target) { aim.copy(target); pointBarrel() }
        const dir = aim.clone().sub(barrelAt).normalize()
        const m = viewer.scene.addObject(new Mesh(shotGeometry, shotMaterial))
        m.castShadow = true
        m.name = 'Cannonball'
        m.position.copy(barrelAt).addScaledVector(dir, 1.8)
        // a hit when it strikes something faster than 3 m/s
        ecp.addComponent(m, {type: PhysicsColliderComponent.ComponentType, state: {hitEvents: true, hitThreshold: 3, restitution: 0.1}})
        ecp.addComponent(m, {type: PhysicsBodyComponent.ComponentType, state: {mass: 80, ccd: true, angularDamping: 1, linearVelocity: dir.multiplyScalar(38).toArray()}})
        shots.push(m)
        if (shots.length > 24) {
            const old = shots.shift()!
            for (const c of EntityComponentPlugin.GetComponents(old)) ecp.removeComponent(old, c.uuid)
            old.removeFromParent()
        }
    }
    const onHit = (e: PhysicsHitEvent) => {
        hits.count++
        hits.fastest = Math.max(+hits.fastest, e.speed).toFixed(1)
    }
    engines.onChange.push(p => p.addEventListener('hit', onHit))
    engines.plugin.addEventListener('hit', onHit)

    // click: fire at the point on the tower (a ray into the physics world)
    const canvas = viewer.canvas
    let down: {x: number, y: number} | null = null
    canvas.addEventListener('pointerdown', e => { down = e.button === 0 ? {x: e.clientX, y: e.clientY} : null })
    canvas.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return
        down = null
        const r = canvas.getBoundingClientRect()
        const cam = viewer.scene.mainCamera
        const p = new Vector3((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1, 0.5).unproject(cam)
        const dir = p.sub(cam.position).normalize()
        const hit = engines.plugin.raycast(cam.position, dir, 200)
        if (hit && hit.object !== ground) fire(hit.point)
    })

    const reset = () => {
        for (const s of shots) {
            for (const c of EntityComponentPlugin.GetComponents(s)) ecp.removeComponent(s, c.uuid)
            s.removeFromParent()
        }
        shots.length = 0
        hits.count = 0
        hits.fastest = '0'
        engines.plugin.reset()
    }

    createExampleCard(viewer, {
        description: [
            'A tower of 360 blocks waits asleep. Swing the wrecking ball (a rope joint to the crane) or fire the cannon; click on the tower to aim. The cannonballs report hits with their speed.',
            'Everything is a core physics component: the Engine dropdown runs the same scene on Rapier or cannon-es, from its start. Compare the frame time when the tower comes down.',
        ],
        actions: [
            ...engines.actions(),
            {type: 'button', label: 'Swing the wrecking ball', icon: 'move-horizontal', value: swing},
            {type: 'button', label: 'Fire the cannon', icon: 'circle-dot', value: () => fire()},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: reset},
            {type: 'monitor', label: 'Hits', property: [hits, 'count']},
            {type: 'monitor', label: 'Fastest hit (m/s)', property: [hits, 'fastest']},
            {type: 'monitor', label: 'Awake bodies', property: [engines.stats, 'awake']},
        ],
    })

    if (window.TESTING) engines.simulate(1)
}

_testStart()
init().finally(_testFinish)
