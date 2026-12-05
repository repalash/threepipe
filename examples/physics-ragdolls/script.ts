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
        plugins: [LoadingScreenPlugin, EntityComponentPlugin],
    })
    const ecp = viewer.getPlugin(EntityComponentPlugin)!
    const engines = await physicsEngines(viewer)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.backgroundColor?.set('#d7dbe2')
    viewer.scene.environmentIntensity = 0.8
    viewer.scene.mainCamera.position.set(4, 7, 15)
    viewer.scene.mainCamera.target.set(3, 2.6, 0)

    const sun = new DirectionalLight2(0xffffff, 2.6)
    sun.position.set(-6, 16, 10)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowFrustum = 26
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
    // a landing at the top and twelve steps down along +x
    const steps = 12, rise = 0.45, run = 0.75, topY = (steps + 1) * rise
    fixed(3, topY, 4, -1.5, topY / 2, 0, '#c9c2b4')
    for (let i = 0; i < steps; i++) {
        const h = topY - (i + 1) * rise
        fixed(run, h, 4, i * run + run / 2, h / 2, 0, i % 2 ? '#d8d1c3' : '#bfb6a5')
    }
    // a wall along the far side
    fixed(Math.hypot(topY, steps * run) + 1, 1.4, 0.2, steps * run / 2 - 0.2, topY / 2 + 0.5, -2.1, '#a39a8b', -Math.atan2(topY, steps * run))

    // the character (Cesium Man by Cesium, CC BY 4.0) as ragdolls: each one loaded again
    const url = 'https://samples.threepipe.org/khronos/CesiumMan.glb'
    const ragdolls: {model: IObject3D, ragdoll: RagdollComponent}[] = []
    const counts = {ragdolls: 0}
    const drop = async(push = true) => {
        const model = await viewer.load<IObject3D>(url, {forceImport: true})
        if (!model) return
        const i = ragdolls.length
        // 1.8 m tall, standing on the landing, facing down the stairs
        model.updateMatrixWorld(true)
        let box = new Box3B().expandByObject(model)
        model.scale.multiplyScalar(1.8 / Math.max(box.max.y - box.min.y, 1e-3))
        model.updateMatrixWorld(true)
        box = new Box3B().expandByObject(model)
        model.position.set(-1.6, topY - box.min.y + 0.05, (i % 3 - 1) * 1.1)
        model.rotation.y = Math.PI / 2
        model.updateMatrixWorld(true)
        const ragdoll = ecp.addComponent(model, RagdollComponent).component
        ragdolls.push({model, ragdoll})
        counts.ragdolls = ragdolls.length
        if (push) ragdoll.applyImpulse({x: 260, y: 120, z: (Math.random() - 0.5) * 40})
        if (ragdolls.length > 6) {
            const old = ragdolls.shift()!
            ecp.removeComponent(old.model, old.ragdoll.uuid)
            old.model.removeFromParent()
            counts.ragdolls = ragdolls.length
        }
    }
    const throwAll = () => {
        for (const {ragdoll} of ragdolls) ragdoll.applyImpulse({x: 200, y: 320, z: (Math.random() - 0.5) * 60})
    }
    const reset = () => engines.plugin.reset()

    createExampleCard(viewer, {
        description: [
            'A skinned character turned into a ragdoll from its own skeleton (RagdollComponent: a capsule per bone, radii from the skinned vertices, joints with swing and twist limits), pushed down the stairs. Drop more, throw them again.',
            'The Engine dropdown runs the same ragdolls on Rapier or cannon-es. Character: Cesium Man by Cesium (CC BY 4.0), from the glTF Sample Assets.',
        ],
        actions: [
            ...engines.actions(),
            {type: 'button', label: 'Drop another', icon: 'plus', value: () => drop()},
            {type: 'button', label: 'Throw them', icon: 'arrow-up', value: throwAll},
            {type: 'button', label: 'Reset', icon: 'rotate-ccw', value: reset},
            {type: 'monitor', label: 'Ragdolls', property: [counts, 'ragdolls']},
        ],
    })

    // the test screenshot: the character standing on the landing, its bodies made, paused
    if (window.TESTING) engines.plugin.running = false
    await drop(!window.TESTING)
}

_testStart()
init().finally(_testFinish)

