import {
    _testFinish, _testStart,
    BoxGeometry,
    Color,
    CylinderGeometry,
    ExtendedCopyPass,
    GBufferPlugin,
    GLTFAnimationPlugin,
    BufferGeometry2,
    Group2,
    IObject3D,
    InstancedMesh2,
    LoadingScreenPlugin,
    Matrix4,
    Mesh,
    PhysicalMaterial,
    PlaneGeometry,
    Quaternion,
    SphereGeometry,
    ThreeViewer,
    TorusGeometry,
    Vector3,
    Vector4,
} from 'threepipe'
import {SSReflectionPlugin, TemporalAAPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

// What the velocity buffer is for: temporal anti-aliasing (TAA) and the screen-space reflections blend each frame with
// the frames before, moved by how each pixel moved. Without the buffer they only know how the camera moved, so
// anything else that moves smears and leaves a trail (and so does its reflection on the floor). Turn the buffer off in
// the card to see it, and "Show motion" to see the buffer itself.

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    renderScale: 'auto',
    plugins: [LoadingScreenPlugin, GBufferPlugin, SSReflectionPlugin],
})

const taa = viewer.addPluginSync(new TemporalAAPlugin())
const velocity = viewer.addPluginSync(new VelocityBufferPlugin())
// half and half: left, the camera motion only (as without the buffer); right, the full motion
velocity.split = 0.5
const animations = viewer.addPluginSync(GLTFAnimationPlugin)

const state = {
    scene: 'shapes' as 'shapes' | 'models',
    speed: 1,
    paused: false,
    showMotion: false,
    time: 0,
}

// ---------- the floor: glossy, so the reflections of the moving things show their history too ----------

function floor() {
    const m = new Mesh(new PlaneGeometry(40, 40), new PhysicalMaterial({color: 0xd8dde3, roughness: 0.08, metalness: 0}))
    m.rotation.x = -Math.PI / 2
    m.name = 'floor'
    return m
}

// ---------- the shapes: a ring of instanced cubes (each with its own motion), a spinning wheel, a fast slider ----------

const RING = 300
const ringOrbits = Array.from({length: RING}, (_, i) => {
    // deterministic: the same ring on every load (and in the example's screenshot test)
    const r = (k: number) => {
        const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453
        return x - Math.floor(x)
    }
    return {
        radius: 2.4 + r(1) * 2.2,
        speed: (0.3 + r(2) * 0.9) * (r(3) < 0.3 ? -1 : 1), // some go the other way
        phase: r(4) * Math.PI * 2,
        height: 0.25 + r(5) * 0.9,
        bob: r(6) * Math.PI * 2,
        spin: 1 + r(7) * 3,
    }
})

function shapes() {
    const group = new Group2()
    group.name = 'shapes'

    const box = new BufferGeometry2()
    box.copy(new BoxGeometry(0.16, 0.16, 0.16))
    const ring = new InstancedMesh2(box, new PhysicalMaterial({roughness: 0.35}), RING)
    ring.name = 'instanced ring'
    const color = new Color()
    for (let i = 0; i < RING; i++) ring.setColorAt(i, color.setHSL(i / RING, 0.75, 0.55))
    group.add(ring)

    // a wheel with thin spokes: thin lines in motion are where a smear shows first
    const wheel = new Group2()
    wheel.name = 'spinning wheel'
    const metal = new PhysicalMaterial({color: 0x30343a, roughness: 0.3, metalness: 0.8})
    wheel.add(new Mesh(new TorusGeometry(0.9, 0.06, 12, 64), metal))
    for (let k = 0; k < 12; k++) {
        const spoke = new Mesh(new CylinderGeometry(0.015, 0.015, 1.8, 6), metal)
        spoke.rotation.z = k / 12 * Math.PI
        wheel.add(spoke)
    }
    wheel.position.set(0, 1.1, 0)
    group.add(wheel)

    const slider = new Mesh(new SphereGeometry(0.28, 32, 16), new PhysicalMaterial({color: 0xe8483b, roughness: 0.25}))
    slider.name = 'fast slider'
    group.add(slider)

    const q = new Quaternion(), p = new Vector3(), s = new Vector3(1, 1, 1), m = new Matrix4(), axis = new Vector3(0.3, 1, 0.2).normalize()
    const update = (t: number) => {
        for (let i = 0; i < RING; i++) {
            const o = ringOrbits[i], a = o.phase + o.speed * t
            p.set(Math.cos(a) * o.radius, o.height + Math.sin(t * 1.5 + o.bob) * 0.15, Math.sin(a) * o.radius)
            q.setFromAxisAngle(axis, t * o.spin)
            ring.setMatrixAt(i, m.compose(p, q, s))
        }
        ring.instanceMatrix.needsUpdate = true
        wheel.rotation.z = -t * 4
        slider.position.set(Math.sin(t * 1.3) * 5, 0.28, 2.2)
        group.setDirty?.()
    }
    return {group, update}
}

// ---------- the models: milk trucks driving round (their wheels turn by their own animation), instanced avocados ----------

// From threepipe's sample asset catalog (https://threepipe.org/guide/asset-catalog):
// Cesium Milk Truck, CC BY 4.0, by Cesium; Avocado, CC0, by Microsoft (Khronos glTF Sample Assets)
const TRUCK = 'https://samples.threepipe.org/khronos/CesiumMilkTruck.glb'
const AVOCADO = 'https://samples.threepipe.org/khronos/Avocado.glb'
const TRUCKS = 3, AVOCADOS = 200
/** The truck model's front relative to +x (checked on the page). */
const TRUCK_YAW = Math.PI / 2

async function models() {
    const group = new Group2()
    group.name = 'models'
    viewer.scene.addObject(group)
    const trucks: IObject3D[] = []
    // loaded once (loading the same file again gives the same object); the others are clones. Each one in the scene
    // gets its own animation mixer from GLTFAnimationPlugin (its wheels turn on their own)
    const first = await viewer.load<IObject3D>(TRUCK, {autoCenter: false, autoScale: false})
    if (first) {
        first.autoScale?.(1.1)
        group.add(first)
        trucks.push(first)
        for (let i = 1; i < TRUCKS; i++) {
            const copy = first.clone()
            group.add(copy)
            trucks.push(copy)
        }
    }

    // only its mesh is used (instanced), so it is imported, not added to the scene
    const avocado = await viewer.import<IObject3D>(AVOCADO)
    let field: InstancedMesh2 | undefined
    if (avocado) {
        avocado.updateMatrixWorld(true)
        let source: IObject3D | undefined
        avocado.traverse(o => { if (!source && o.isMesh && o.geometry) source = o })
        if (source?.geometry) {
            // the mesh's own transform baked into the geometry, scaled to ~12 cm
            const g = new BufferGeometry2()
            g.copy(source.geometry)
            g.applyMatrix4(source.matrixWorld)
            g.computeBoundingSphere()
            const k = 0.12 / (g.boundingSphere?.radius || 1)
            g.scale(k, k, k)
            field = new InstancedMesh2(g, source.material, AVOCADOS)
            field.name = 'instanced avocados'
            group.add(field)
        }
    }

    const q = new Quaternion(), p = new Vector3(), s = new Vector3(1, 1, 1), m = new Matrix4(), up = new Vector3(0, 1, 0)
    const update = (t: number) => {
        trucks.forEach((truck, i) => {
            const a = t * 0.45 + i * Math.PI * 2 / TRUCKS, r = 2.2
            truck.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
            // facing along the circle: the motion is (-sin a, 0, cos a); a model facing +x turned by -a - 90 deg
            truck.rotation.set(0, -a - Math.PI / 2 + TRUCK_YAW, 0)
            truck.setDirty?.()
        })
        if (field) {
            for (let i = 0; i < AVOCADOS; i++) {
                const o = ringOrbits[i], a = o.phase + o.speed * t * 0.8
                p.set(Math.cos(a) * (o.radius + 0.6), o.height + 0.2, Math.sin(a) * (o.radius + 0.6))
                q.setFromAxisAngle(up, t * o.spin)
                field.setMatrixAt(i, m.compose(p, q, s))
            }
            field.instanceMatrix.needsUpdate = true
        }
        group.setDirty?.()
    }
    return {group, update}
}

// ---------- the motion view: the velocity buffer drawn over the screen ----------

// the buffer packs the motion in red (x) and green (y), 0.5 for none; blue is 1 where something was drawn. Shown with
// blue at 0.5: grey is still, redder moves right, greener moves up (cyan/blue-ish: left / down)
const motionMaterial = new ExtendedCopyPass((s: string) => `${s} = vec4(${s}.rg, 0.5, 1.);`).material
viewer.addEventListener('postRender', () => {
    if (!state.showMotion || !velocity.target) return
    const c = viewer.canvas
    viewer.renderManager.blit(null, {
        source: velocity.target.texture,
        viewport: new Vector4(0, 0, c.width, c.height),
        material: motionMaterial,
        respectColorSpace: false,
    })
})

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})
    viewer.scene.backgroundColor = new Color(0xeef1f4)

    viewer.scene.addObject(floor())
    const sceneShapes = shapes()
    viewer.scene.addObject(sceneShapes.group)
    let sceneModels: Awaited<ReturnType<typeof models>> | undefined

    const camera = viewer.scene.mainCamera
    camera.position.set(0, 3.2, 8.5)
    camera.target.set(0, 0.6, 0)
    camera.setDirty()
    const controls = camera.controls as any
    if (controls) {
        controls.autoRotate = true
        controls.autoRotateSpeed = 0.6
    }

    const setScene = async(s: 'shapes' | 'models') => {
        state.scene = s
        if (s === 'models' && !sceneModels) {
            sceneModels = await models()
            animations.loopAnimations = true
            await animations.playAnimation()
        }
        sceneShapes.group.visible = s === 'shapes'
        if (sceneModels) sceneModels.group.visible = s === 'models'
        viewer.scene.setDirty({refreshScene: true})
    }

    viewer.addEventListener('preFrame', (e) => {
        if (!state.paused) state.time += (e.deltaTime || 0) / 1000 * state.speed
        animations.animationSpeed = state.paused ? 0 : state.speed
        if (state.scene === 'shapes') sceneShapes.update(state.time)
        else sceneModels?.update(state.time)
        if (!state.paused) viewer.setDirty()
    })

    createExampleCard(viewer, {
        description: [
            'TAA and the floor reflections blend each frame with the ones before. The velocity buffer tells them how each pixel moved.',
            'Left of the split the buffer holds the camera motion only, as without it: the moving things smear there and their reflections drag behind. The floor stays sharp, since camera motion is known anyway. Drag the split, or turn the buffer off.',
            'Show motion draws the buffer: grey is still, redder moves right, greener moves up. Every cube in the ring has its own motion. Turn off the camera orbit to see only the objects move.',
        ],
        actions: [
            {type: 'slider', label: 'Split', property: [velocity, 'split'], bounds: [0, 1], stepSize: 0.01},
            {type: 'checkbox', label: 'Velocity buffer', property: [velocity, 'enabled'], onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'TAA', property: [taa, 'enabled'], onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'Show motion', property: [state, 'showMotion'], onChange: () => viewer.setDirty()},
            {
                type: 'dropdown', label: 'Scene', property: [state, 'scene'],
                children: [{label: 'Shapes', value: 'shapes'}, {label: 'Models', value: 'models'}],
                onChange: () => setScene(state.scene),
            },
            {type: 'slider', label: 'Speed', property: [state, 'speed'], bounds: [0, 3], stepSize: 0.1},
            {type: 'checkbox', label: 'Pause', property: [state, 'paused'], onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'Camera orbit', property: [controls, 'autoRotate'], hidden: () => !controls},
        ],
    })
}

_testStart()
init().finally(_testFinish)
