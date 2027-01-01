import {
    _testFinish,
    _testStart,
    BoxGeometry,
    CapsuleGeometry,
    CharacterControllerComponent,
    CylinderGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    Group,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    Object3D,
    PhysicalMaterial,
    PhysicsBodyComponent,
    PhysicsColliderComponent,
    PhysicsSensorEvent,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {physicsEngines} from '../examples-utils/physics-engines.js'

/**
 * A character: walk with WASD or the arrow keys, jump with space. It climbs steps, stands on slopes up to its max slope,
 * pushes crates and rides moving platforms. A CharacterControllerComponent ('kinematic': collide and slide, on Rapier's
 * own controller or the core one on cannon-es; 'dynamic': a floating rigid body), on Rapier or cannon-es, switched live.
 */
async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'Enamel pin'}), EntityComponentPlugin],
    })
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const engines = await physicsEngines(viewer)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#bfd3e6')
    viewer.scene.environmentIntensity = 0.8

    const sun = new DirectionalLight2(0xffffff, 2.5)
    sun.position.set(8, 18, 10)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 40
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    const mat = (color: string, roughness = 0.6, metalness = 0) => new PhysicalMaterial({color, roughness, metalness})
    /** A fixed collider: placed first (the collider is made at its pose), then the component. */
    const fixed = (m: Mesh, name: string, x: number, y: number, z: number, rotX = 0) => {
        m.castShadow = m.receiveShadow = true
        m.name = name
        m.position.set(x, y, z)
        m.rotation.x = rotX
        const o = viewer.scene.addObject(m)
        ecp.addComponent(o, PhysicsColliderComponent)
        return o
    }
    fixed(new Mesh(new BoxGeometry(60, 1, 60), mat('#8fa38a', 0.95)), 'Ground', 0, -0.5, 0)

    // steps (0.2 high: under the step height), a slope that is walkable, one that is too steep
    for (let i = 0; i < 8; i++) {
        fixed(new Mesh(new BoxGeometry(2.5, 0.2 * (i + 1), 1), mat(i % 2 ? '#d9d2c5' : '#c8bfae')), 'Step ' + i, -6, 0.1 * (i + 1), -2 - i)
    }
    fixed(new Mesh(new BoxGeometry(3, 0.3, 6)), 'Slope (30 degrees)', 4, 1.4, -6, Math.PI / 6).material = mat('#b9a58a')
    fixed(new Mesh(new BoxGeometry(3, 0.3, 4)), 'Slope (60 degrees, too steep)', 10, 1.6, -5, Math.PI / 3).material = mat('#a5866a')

    // crates to push
    const crate = mat('#c7883f', 0.7)
    for (let i = 0; i < 9; i++) {
        const size = 0.6 + (i % 3) * 0.2
        const m = new Mesh(new BoxGeometry(size, size, size), crate)
        m.position.set(-1 + (i % 3) * 1.4, size / 2 + Math.floor(i / 3) * 0.01, 4 + Math.floor(i / 3) * 1.4)
        m.castShadow = m.receiveShadow = true
        m.name = 'Crate ' + i
        ecp.addComponent(viewer.scene.addObject(m), {type: PhysicsBodyComponent.ComponentType, state: {mass: 10 * size ** 3 / 0.2}})
    }

    // moving platforms: kinematic bodies moved by code (the character rides them)
    const platform = (x: number, y: number, z: number, w: number, d: number, color: string, name: string) => {
        const m = new Mesh(new BoxGeometry(w, 0.3, d), mat(color, 0.4, 0.3))
        m.position.set(x, y, z)
        m.castShadow = m.receiveShadow = true
        m.name = name
        const o = viewer.scene.addObject(m)
        // its own collider component: coins (sensor colliders) ride below it, and a body with collider components gets only
        // those (no 'auto' collider from its mesh): without this one the platforms were coins only, and the hero fell
        // through the turntable
        ecp.addComponent(o, PhysicsColliderComponent)
        ecp.addComponent(o, {type: PhysicsBodyComponent.ComponentType, state: {type: 'kinematic'}})
        return o
    }
    const slider = platform(6, 0.6, 3, 2.5, 2.5, '#3d7be0', 'Sliding platform')
    const elevator = platform(10, 0.4, 3, 2.5, 2.5, '#e05a3d', 'Elevator')
    const turntable = platform(0, 0.25, 12, 5, 5, '#6c4bd1', 'Turntable')
    const time = {t: 0}
    viewer.addEventListener('preFrame', e => {
        if (!ecp.running || !engines.plugin.running) return
        const dt = Math.min(0.1, (e.deltaTime || 0) / 1000)
        if (!dt) return
        time.t += dt
        slider.position.x = 6 + Math.sin(time.t * 0.8) * 3
        elevator.position.y = 2.2 + Math.sin(time.t * 0.7) * 1.8
        turntable.rotation.y += 0.5 * dt
    })

    // the character: a capsule and a nose (its facing); the object's origin is at its feet
    const hero = viewer.scene.addObject(new Group())
    hero.name = 'Hero'
    hero.position.set(0, 0.1, 0)
    const bodyMesh = new Mesh(new CapsuleGeometry(0.3, 1.0, 6, 16), mat('#f2f2f0', 0.35))
    bodyMesh.position.y = 0.95
    const nose = new Mesh(new CylinderGeometry(0.06, 0.1, 0.25, 12), mat('#e8302a', 0.4))
    nose.rotation.x = Math.PI / 2
    nose.position.set(0, 1.45, 0.3)
    const visual = new Group()
    visual.add(bodyMesh, nose)
    for (const m of [bodyMesh, nose]) m.castShadow = m.receiveShadow = true
    hero.add(visual)
    const character = ecp.addComponent(hero, CharacterControllerComponent).component
    character.height = 1.8
    character.radius = 0.3
    character.maxSpeed = 5
    character.jumpSpeed = 6

    // input: WASD / arrows relative to the camera, space to jump
    const keys = new Set<string>()
    window.addEventListener('keydown', e => {
        keys.add(e.code)
        if (e.code === 'Space') character.jump = true
    })
    window.addEventListener('keyup', e => keys.delete(e.code))
    const camera = viewer.scene.mainCamera
    camera.position.set(0, 5, 9)
    camera.target.set(0, 1, 0)
    const forward = new Vector3(), right = new Vector3(), last = new Vector3().copy(hero.position)
    viewer.addEventListener('preFrame', () => {
        camera.getWorldDirection(forward)
        forward.y = 0
        forward.normalize()
        right.crossVectors(forward, new Vector3(0, 1, 0))
        const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
        const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
        character.move.copy(forward).multiplyScalar(f).addScaledVector(right, r)
        if (character.move.lengthSq() > 1) character.move.normalize()
        // face the motion
        if (character.move.lengthSq() > 0.01) visual.rotation.y = Math.atan2(character.move.x, character.move.z)
        // the camera follows (keeping its offset)
        if (!hero.position.equals(last)) {
            const d = hero.position.clone().sub(last)
            camera.position.add(d)
            camera.target.add(d)
            camera.setDirty()
            last.copy(hero.position)
        }
    })

    // coins to collect: sensors (a sphere each), some on the moving platforms (as colliders below a kinematic body they
    // ride with it); a coin the hero touches is taken: its collider removed, its mesh hidden
    const coinGeometry = new CylinderGeometry(0.22, 0.22, 0.05, 24), gold = mat('#f5c518', 0.25, 0.9)
    const coinSpots: [Object3D | null, number, number, number][] = [
        [null, -6, 2.5, -9], [null, -6, 1.5, -4], [null, 4, 3.4, -8.2], [null, 2, 0.9, 6], [null, -1, 2.0, 7],
        [slider, 0, 0.9, 0], [elevator, 0, 0.9, 0], [turntable, 1.8, 0.9, 0], [turntable, -1.8, 0.9, 0], [null, 12, 0.9, 3],
        [null, -10, 0.9, 6], [null, -3, 0.9, -3],
    ]
    const coins: {object: IObject3D, visual: Mesh}[] = []
    const addCoinCollider = (o: IObject3D) => ecp.addComponent(o, {type: PhysicsColliderComponent.ComponentType, state: {shape: 'sphere', fit: false, radius: 0.4, sensor: true}})
    for (const [parent, x, y, z] of coinSpots) {
        const coin = viewer.scene.addObject(new Object3D())
        coin.name = 'Coin'
        coin.position.set(x, y, z)
        if (parent) parent.add(coin)
        const disc = new Mesh(coinGeometry, gold)
        disc.rotation.x = Math.PI / 2
        disc.castShadow = true
        coin.add(disc)
        coin.updateMatrixWorld(true)
        addCoinCollider(coin)
        coins.push({object: coin, visual: disc})
    }
    const score = {coins: 0, of: coins.length}
    viewer.addEventListener('preFrame', e => {
        for (const c of coins) if (c.visual.visible) c.visual.rotation.z += 2.5 * Math.min(0.1, (e.deltaTime || 0) / 1000)
    })
    const onSensor = (e: PhysicsSensorEvent) => {
        if (e.other !== hero) return
        const c = coins.find(x => x.object === e.sensor)
        if (!c || !c.visual.visible) return
        c.visual.visible = false
        for (const comp of EntityComponentPlugin.GetComponents(c.object)) ecp.removeComponent(c.object, comp.uuid)
        score.coins++
        viewer.setDirty()
    }
    engines.plugin.addEventListener('sensorEnter', onSensor)
    engines.onChange.push(p => p.addEventListener('sensorEnter', onSensor))
    const resetGame = () => {
        for (const c of coins) {
            if (c.visual.visible) continue
            c.visual.visible = true
            addCoinCollider(c.object)
        }
        score.coins = 0
        engines.plugin.reset()
        last.copy(hero.position)
    }

    const state = {grounded: 'no', speed: '0.0', ground: '-'}
    viewer.addEventListener('postFrame', () => {
        state.grounded = character.grounded ? 'yes' : 'no'
        state.speed = Math.hypot(character.velocity.x, character.velocity.z).toFixed(1)
        state.ground = (character.groundObject as Object3D | null)?.name || '-'
    })

    createExampleCard(viewer, {
        description: [
            'Collect the 12 coins: WASD or the arrow keys to walk, space to jump. Climb the steps, walk up the 30 degree slope (the 60 degree one is too steep), push the crates, ride the platforms, the elevator and the turntable.',
            'A CharacterControllerComponent: kinematic (collide and slide; Rapier\'s KinematicCharacterController on Rapier, the core mover on cannon-es) or dynamic (a floating rigid body). The Engine dropdown switches live.',
        ],
        actions: [
            ...engines.actions(),
            {type: 'dropdown', label: 'Mode', property: [character, 'mode'], children: [{label: 'Kinematic', value: 'kinematic'}, {label: 'Dynamic', value: 'dynamic'}]},
            {type: 'button', label: 'Jump', icon: 'arrow-up', value: () => { character.jump = true }},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: resetGame},
            {type: 'monitor', label: 'Coins', property: [score, 'coins']},
            {type: 'monitor', label: 'Grounded', property: [state, 'grounded']},
            {type: 'monitor', label: 'Speed (m/s)', property: [state, 'speed']},
            {type: 'monitor', label: 'Standing on', property: [state, 'ground']},
        ],
    })

    if (window.TESTING) {
        engines.simulate(1)
        // a still frame for the screenshot
        engines.plugin.running = false
    }
}

_testStart()
init().finally(_testFinish)
