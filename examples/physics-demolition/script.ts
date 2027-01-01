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
        plugins: [new LoadingScreenPlugin({preset: 'Clay', colors: ['#b5523a', '#d07a52', '#8d3a28']}), EntityComponentPlugin],
    })
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const engines = await physicsEngines(viewer)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#cfd6e0')
    viewer.scene.environmentIntensity = 0.7
    // the camera faces the side the wrecking ball and the cannon hit (+x, +z): from the other side the hole they knock in
    // the tower was behind it
    viewer.scene.mainCamera.position.set(23, 10, 25)
    viewer.scene.mainCamera.target.set(4, 5, 0)

    const sun = new DirectionalLight2(0xffffff, 2.6)
    sun.position.set(14, 20, 10)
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
    // Each block fits in its wedge of the ring: its inner corners stay inside the wedge when its length is at most
    // 2 (r - depth / 2) tan(pi / n). Longer blocks (the ring's mean circumference / n) overlap their neighbours at the inner
    // face, and the engines push them apart as soon as they wake: cannon-es blew the top rings out, and Rapier's
    // overlapping pile (pushed apart in its first step, then put back to sleep) absorbed a cannonball without moving.
    const rings = 24, perRing = 15, radius = 3.2, blockH = 0.5, depth = 0.7
    const blockGeometry = new BoxGeometry(2 * (radius - depth / 2) * Math.tan(Math.PI / perRing) * 0.98, blockH, depth)
    const stone = [mat('#d8cfc0'), mat('#c7b9a3'), mat('#b49c80'), mat('#e9e3d8'), mat('#a8553f'), mat('#cdbb98'), mat('#8f8a80')]
    const blocks: {object: Mesh, y: number}[] = []
    let seed = 11
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    for (let ring = 0; ring < rings; ring++) {
        for (let i = 0; i < perRing; i++) {
            const a = (i + (ring % 2) * 0.5) / perRing * Math.PI * 2
            const m = new Mesh(blockGeometry, stone[Math.floor(random() * stone.length)])
            m.position.set(Math.cos(a) * radius, blockH / 2 + ring * blockH, Math.sin(a) * radius)
            m.rotation.y = -a + Math.PI / 2
            m.castShadow = m.receiveShadow = true
            m.name = `Block ${ring}.${i}`
            // placed asleep: the tower stands still until something hits it
            ecp.addComponent(viewer.scene.addObject(m), {type: PhysicsBodyComponent.ComponentType, state: {mass: 40, startAsleep: true}})
            blocks.push({object: m, y: m.position.y})
        }
    }

    // ---------- the crane and its wrecking ball on a rope ----------
    // the mast stands behind the ball's swing (its jib reaches over to the anchor along z): a mast in the plane of the
    // swing stood in the ball's arc, and the ball, pulled back through it, came to rest against it
    const steel = mat('#3b4250', 0.4, 0.7), yellow = mat('#f2b322', 0.5)
    const anchor = new Vector3(8, 15, 0)
    const mast = viewer.scene.addObject(new Mesh(new BoxGeometry(0.8, 16, 0.8), yellow))
    mast.position.set(8, 8, -5)
    mast.castShadow = true
    ecp.addComponent(mast, PhysicsColliderComponent)
    const jib = viewer.scene.addObject(new Mesh(new BoxGeometry(0.6, 0.6, 6), yellow))
    jib.position.set(8, 15.3, -2.4)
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
        // pulled back on its rope, away from the tower (+x, nothing in the way), and let go: it swings through the bottom
        // into the tower (about 11 m/s at the tower)
        const a = 1.25
        const p = new Vector3(Math.sin(a) * (ropeLength + 1.1), -Math.cos(a) * (ropeLength + 1.1), 0).add(anchor)
        const look = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a)
        engines.plugin.setPose(ball, p, look)
        engines.plugin.setVelocity(ball, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    }

    // ---------- the cannon ----------
    const barrelAt = new Vector3(15, 1.2, 7)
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
        score.shots++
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
    // the score: blocks knocked off their ring (half a block lower or out of place), counted a few times a second
    const score = {down: 0, shots: 0}
    let counted = 0
    viewer.addEventListener('postFrame', () => {
        if (++counted % 15) return
        let down = 0
        for (const b of blocks) {
            const r = Math.hypot(b.object.position.x, b.object.position.z)
            if (b.object.position.y < b.y - blockH / 2 || Math.abs(r - radius) > depth) down++
        }
        score.down = down
    })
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
        score.shots = 0
        engines.plugin.reset()
    }

    createExampleCard(viewer, {
        description: [
            'Bring the tower down: 360 blocks wait asleep. Swing the wrecking ball (a rope joint to the crane) or fire the cannon; click on the tower to aim. Score: the blocks knocked off their rings, with as few shots as you can.',
            'Everything is a core physics component: the Engine dropdown runs the same scene on Rapier or cannon-es, from its start. Compare the physics time when the tower comes down: cannon-es (pure JavaScript) takes about 30 ms a step for the awake tower and keeps most of it awake, Rapier a few ms until it falls asleep.',
        ],
        actions: [
            ...engines.actions(),
            {type: 'button', label: 'Swing the wrecking ball', icon: 'move-horizontal', value: swing},
            {type: 'button', label: 'Fire the cannon', icon: 'circle-dot', value: () => fire()},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: reset},
            {type: 'monitor', label: 'Blocks down', property: [score, 'down']},
            {type: 'monitor', label: 'Shots', property: [score, 'shots']},
            {type: 'monitor', label: 'Hits', property: [hits, 'count']},
            {type: 'monitor', label: 'Fastest hit (m/s)', property: [hits, 'fastest']},
            {type: 'monitor', label: 'Awake bodies', property: [engines.stats, 'awake']},
        ],
    })

    if (window.TESTING) engines.simulate(1)
}

_testStart()
init().finally(_testFinish)
