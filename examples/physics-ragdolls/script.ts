import {
    _testFinish,
    _testStart,
    Box3B,
    BoxGeometry,
    DirectionalLight2,
    EntityComponentPlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PhysicsBodyComponent,
    PhysicsColliderComponent,
    RagdollComponent,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {physicsEngines} from '../examples-utils/physics-engines.js'

/**
 * Ragdolls down the stairs: a skinned character (Cesium Man, from the glTF sample assets) becomes a ragdoll from its own
 * skeleton with threepipe's RagdollComponent (a capsule body per bone, joints with swing and twist limits), and is
 * thrown down a flight of stairs. On Rapier or cannon-es, switched live.
 */
async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'Sticker'}), EntityComponentPlugin],
    })
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const engines = await physicsEngines(viewer)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#d7dbe2')
    viewer.scene.environmentIntensity = 0.8
    viewer.scene.mainCamera.position.set(3.2, 3.8, 8.5)
    viewer.scene.mainCamera.target.set(2.2, 1.3, 0)

    const sun = new DirectionalLight2(0xffffff, 2.6)
    sun.position.set(-6, 16, 10)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 14
    sun.shadowMapSize.setScalar(2048)
    viewer.scene.addObject(sun)

    const mat = (color: string, roughness = 0.7) => new PhysicalMaterial({color, roughness})
    const fixed = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, rotZ = 0) => {
        const m = new Mesh(new BoxGeometry(w, h, d), mat(color))
        m.position.set(x, y, z)
        m.rotation.z = rotZ
        m.castShadow = m.receiveShadow = true
        const o = viewer.scene.addObject(m)
        ecp.addComponent(o, {type: PhysicsColliderComponent.ComponentType, state: {friction: 0.8}})
        return o
    }
    fixed(40, 1, 30, 4, -0.5, 0, '#8e959c')
    // A grand staircase at a person's scale (a 1.8 m character): 18 steps of 0.18 m rise and 0.28 m run, 2.6 m wide,
    // a landing at the top. (The first version's 0.45 x 0.75 m steps were 2.5 times a real stair: a ragdoll landed on one
    // and lay there.)
    const steps = 18, rise = 0.18, run = 0.28, width = 2.6, topY = steps * rise
    fixed(2.4, topY, width, -1.2, topY / 2, 0, '#c9c2b4')
    for (let i = 0; i < steps; i++) {
        const h = topY - (i + 1) * rise
        if (h > 0) fixed(run, h, width, i * run + run / 2, h / 2, 0, i % 2 ? '#d8d1c3' : '#bfb6a5')
    }
    // a balustrade along the far side (the camera looks from the near side)
    const pitch = -Math.atan2(topY, steps * run), len = Math.hypot(topY, steps * run)
    fixed(len + 0.4, 0.9, 0.12, steps * run / 2, topY / 2 + 0.45, -width / 2 - 0.08, '#8a7f70', pitch)
    // padded crates at the bottom to land in
    for (let i = 0; i < 6; i++) {
        const c = viewer.scene.addObject(new Mesh(new BoxGeometry(0.6, 0.6, 0.6), mat(['#e8302a', '#2f6fdf', '#f5b829'][i % 3], 0.5)))
        c.position.set(steps * run + 1.2 + (i % 3) * 0.65, 0.3 + Math.floor(i / 3) * 0.6, -0.3 + (i % 2) * 0.6)
        c.castShadow = c.receiveShadow = true
        ecp.addComponent(c, {type: PhysicsBodyComponent.ComponentType, state: {mass: 8}})
    }

    // the character (Cesium Man by Cesium, CC BY 4.0) as ragdolls: each one loaded again
    const url = 'https://samples.threepipe.org/khronos/CesiumMan.glb'
    const ragdolls: {model: IObject3D, ragdoll: RagdollComponent}[] = []
    const score = {ragdolls: 0, furthest: '0.0'}
    const lanes = [0, -0.75, 0.75]
    /** A character standing at the top edge, turned into a ragdoll, and (unless `still`) launched down the stairs. */
    const launch = async(still = false) => {
        const model = await viewer.load<IObject3D>(url, {forceImport: true})
        if (!model) return
        const i = ragdolls.length
        // 1.8 m tall, standing at the top of the stairs, facing down them
        model.updateMatrixWorld(true)
        let box = new Box3B().expandByObject(model)
        model.scale.multiplyScalar(1.8 / Math.max(box.max.y - box.min.y, 1e-3))
        model.updateMatrixWorld(true)
        box = new Box3B().expandByObject(model)
        model.position.set(-0.5, topY - box.min.y + 0.02, lanes[i % lanes.length])
        model.rotation.y = Math.PI / 2
        model.updateMatrixWorld(true)
        const ragdoll = ecp.addComponent(model, RagdollComponent).component
        ragdolls.push({model, ragdoll})
        score.ragdolls = ragdolls.length
        if (!still) shove(ragdoll)
        if (ragdolls.length > 9) {
            const old = ragdolls.shift()!
            ecp.removeComponent(old.model, old.ragdoll.uuid)
            old.model.removeFromParent()
            score.ragdolls = ragdolls.length
        }
    }
    /** A running dive: 4.5 m/s forward and up a little for the whole body, and a push on the top part to tip it over. */
    const shove = (ragdoll: RagdollComponent) => {
        ragdoll.setVelocity({x: 4.5, y: 1.5, z: (Math.random() - 0.5) * 0.6})
        const top = ragdoll.parts.reduce((a, b) => b.proxy.position.y > a.proxy.position.y ? b : a, ragdoll.parts[0])
        if (top) engines.plugin.applyImpulse(top.proxy, {x: 25, y: 0, z: 0})
    }
    const throwAll = () => {
        for (const {ragdoll} of ragdolls) ragdoll.applyImpulse({x: 150, y: 450, z: (Math.random() - 0.5) * 60})
    }
    // the score: how far down the stairs the ragdolls got (their lowest part's distance from the top step)
    viewer.addEventListener('postFrame', () => {
        let best = +score.furthest
        for (const {ragdoll} of ragdolls) for (const p of ragdoll.parts) best = Math.max(best, p.proxy.position.x)
        score.furthest = best.toFixed(1)
    })
    const reset = () => {
        score.furthest = '0.0'
        engines.plugin.reset()
    }

    createExampleCard(viewer, {
        description: [
            'Stair dive: launch the ragdolls down a grand staircase and see how far they tumble. Each is a skinned character turned into a ragdoll from its own skeleton (RagdollComponent: a capsule per bone, radii from the skinned vertices, joints with swing and twist limits).',
            'The Engine dropdown runs the same ragdolls on Rapier or cannon-es. Character: Cesium Man by Cesium (CC BY 4.0), from the glTF Sample Assets.',
        ],
        actions: [
            ...engines.actions(),
            {type: 'button', label: 'Launch a ragdoll', icon: 'plus', value: () => launch()},
            {type: 'button', label: 'Throw them up', icon: 'arrow-up', value: throwAll},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: reset},
            {type: 'monitor', label: 'Ragdolls', property: [score, 'ragdolls']},
            {type: 'monitor', label: 'Furthest (m)', property: [score, 'furthest']},
        ],
    })

    // three to start with, one after the other (the test screenshot: them standing at the top, paused)
    if (window.TESTING) engines.plugin.running = false
    for (let i = 0; i < 3; i++) {
        await launch(!!window.TESTING)
        if (!window.TESTING) await new Promise(r => setTimeout(r, 500))
    }
}

_testStart()
init().finally(_testFinish)

