import {
    _testFinish, _testStart,
    BoxGeometry,
    BufferGeometry2,
    Color,
    CylinderGeometry,
    ExtendedCopyPass,
    GBufferPlugin,
    GLTFAnimationPlugin,
    Group2,
    IObject3D,
    InstancedMesh2,
    LoadingScreenPlugin,
    Matrix4,
    Mesh,
    PhysicalMaterial,
    PlaneGeometry,
    Quaternion,
    RingGeometry,
    ThreeViewer,
    TorusGeometry,
    Vector3,
    Vector4,
} from 'threepipe'
import {SSReflectionPlugin, TemporalAAPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

// What the velocity buffer is for: temporal anti-aliasing (TAA) and the screen-space reflections blend each frame with
// the frames before, moved by how each pixel moved. Without the buffer they know only how the camera moved.
// That is enough for what stands still, but not for a moving object the camera follows, like a car in a racing game:
// it stays in place on the screen, so its pixels did not move, while the camera's motion says they did. TAA then blends
// in the wrong pixels: the car smears and leaves a ghost. The screen is split: left of the line the buffer holds the
// camera's motion only (as without the buffer), right of it the full motion (VelocityBufferPlugin.split).

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    renderScale: 'auto',
    plugins: [new LoadingScreenPlugin({preset: 'Blue', colors: ['#3f4f90', '#e0503a', '#8fa0d0']}), GBufferPlugin, SSReflectionPlugin],
})
viewer.scene.backgroundColor = new Color(0xeef1f4) // first, the loading screen has it too

const taa = viewer.addPluginSync(new TemporalAAPlugin())
const velocity = viewer.addPluginSync(new VelocityBufferPlugin())
// half and half: left, the camera motion only (as without the buffer); right, the full motion
velocity.split = 0.5
const animations = viewer.addPluginSync(GLTFAnimationPlugin)

type SceneName = 'roadside' | 'chase' | 'shapes'
const state = {
    scene: 'roadside' as SceneName,
    speed: 1,
    paused: false,
    showMotion: false,
    // a mirror road and floor: the screen-space reflections reuse the velocity buffer too (their history); the trucks'
    // reflections break up on the camera-only side, even with TAA's clamp on
    mirror: false,
    time: 0,
}

// ---------- trucks: driving round a road at 90 km/h; seen from the roadside (the camera still, the trucks crossing the
// screen: where the camera's motion says nothing of theirs) or chased (the camera behind one of them) ----------

// From threepipe's sample asset catalog (https://threepipe.org/guide/asset-catalog): Cesium Milk Truck, CC BY 4.0, by
// Cesium (Khronos glTF Sample Assets)
const TRUCK = 'https://samples.threepipe.org/khronos/CesiumMilkTruck.glb'
/** The truck model's front relative to +x (measured on the page). */
const TRUCK_YAW = Math.PI / 2
const ROAD_RADIUS = 30
/** m/s: 90 km/h, about 40 cm a frame at 60 fps (a few cm a frame, and TAA's colour clamp hides the error either way). */
const TRUCK_SPEED = 25
const POSTS = 160

async function chase() {
    const group = new Group2()
    group.name = 'chase'
    viewer.scene.addObject(group)

    const roadMaterial = new PhysicalMaterial({color: 0x5b6068, roughness: 0.55})
    const road = new Mesh(new RingGeometry(ROAD_RADIUS - 4, ROAD_RADIUS + 4, 160, 1), roadMaterial)
    road.rotation.x = -Math.PI / 2
    road.position.y = 0.005
    road.name = 'road'
    group.add(road)

    // red and white posts on both sides of the road: they stand still (the camera's motion is enough for them, on both
    // sides of the split)
    const post = new BufferGeometry2()
    post.copy(new BoxGeometry(0.22, 1.1, 0.22))
    post.translate(0, 0.55, 0)
    const posts = new InstancedMesh2(post, new PhysicalMaterial({roughness: 0.4}), POSTS)
    posts.name = 'posts'
    const m = new Matrix4(), color = new Color()
    for (let i = 0; i < POSTS; i++) {
        const a = i / (POSTS / 2) * Math.PI * 2, r = i % 2 ? ROAD_RADIUS + 4.6 : ROAD_RADIUS - 4.6
        posts.setMatrixAt(i, m.makeTranslation(Math.cos(a) * r, 0, Math.sin(a) * r))
        posts.setColorAt(i, color.set(Math.floor(i / 2) % 2 ? 0xe8483b : 0xf4f4f4))
    }
    group.add(posts)

    // three trucks one way round (inner lane; the chase follows the first) and three the other way (outer lane), evenly
    // spaced: one crosses the roadside view about every second. Loaded once (loading the same file again gives the same
    // object), the others are clones; GLTFAnimationPlugin turns each one's wheels
    const trucks: IObject3D[] = []
    const first = await viewer.load<IObject3D>(TRUCK, {autoCenter: false, autoScale: false})
    if (first) {
        first.autoScale?.(1.3)
        group.add(first)
        trucks.push(first)
        for (let i = 1; i < 6; i++) {
            const copy = first.clone()
            group.add(copy)
            trucks.push(copy)
        }
    }

    const camera = viewer.scene.mainCamera
    const p = new Vector3(), behind = new Vector3()
    // follow: the camera behind the first truck. It stays near the middle of the screen, where the camera's forward motion
    // moves nothing on screen either, so the camera's motion is almost its own there: little to see. Roadside: the camera
    // still beside the road, 7.5 m out, the trucks crossing the screen at 90 km/h
    const view = {follow: false}
    const update = (t: number) => {
        trucks.forEach((truck, i) => {
            // even: one way round in the inner lane; odd: the other way in the outer lane; a third of a lap apart
            const dir = i % 2 ? -1 : 1, r = i % 2 ? ROAD_RADIUS + 1.8 : ROAD_RADIUS - 1.8
            const a = dir * t * TRUCK_SPEED / r + Math.floor(i / 2) * Math.PI * 2 / 3 + (i % 2) * Math.PI / 3
            truck.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
            // along the road: the motion is dir * (-sin a, 0, cos a); a model facing +x turned by -a - 90 deg (+180 the
            // other way)
            truck.rotation.set(0, -a - Math.PI / 2 + TRUCK_YAW + (dir < 0 ? Math.PI : 0), 0)
            truck.setDirty?.()
        })
        if (!view.follow) {
            camera.position.set(ROAD_RADIUS + 7.5, 1.7, 0)
            camera.target.set(ROAD_RADIUS - 1, 1, 0)
            camera.setDirty()
        }
        // the camera behind the followed truck, a little above it
        const lead = trucks[0]
        if (lead && view.follow) {
            lead.getWorldPosition(p)
            const a = t * TRUCK_SPEED / (ROAD_RADIUS - 1.8)
            behind.set(Math.sin(a), 0, -Math.cos(a)).multiplyScalar(4.2)
            camera.position.copy(p).add(behind)
            camera.position.y = 1.9
            camera.target.copy(p)
            camera.target.y = 1
            camera.setDirty()
        }
        group.setDirty?.()
    }
    return {group, update, view, roadMaterial}
}

// ---------- shapes: a ring of instanced cubes (each with its own motion), a spinning wheel; the camera orbits ----------

const RING = 300
const ringOrbits = Array.from({length: RING}, (_, i) => {
    // deterministic: the same ring on every load
    const r = (k: number) => {
        const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453
        return x - Math.floor(x)
    }
    return {
        radius: 2.4 + r(1) * 2.2,
        speed: (1.5 + r(2) * 2.5) * (r(3) < 0.3 ? -1 : 1), // fast (rad/s); some go the other way
        phase: r(4) * Math.PI * 2,
        height: 0.25 + r(5) * 0.9,
        bob: r(6) * Math.PI * 2,
        spin: 2 + r(7) * 4,
    }
})

function shapes() {
    const group = new Group2()
    group.name = 'shapes'
    viewer.scene.addObject(group)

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

    const q = new Quaternion(), p = new Vector3(), s = new Vector3(1, 1, 1), m = new Matrix4(), axis = new Vector3(0.3, 1, 0.2).normalize()
    const update = (t: number) => {
        for (let i = 0; i < RING; i++) {
            const o = ringOrbits[i], a = o.phase + o.speed * t
            p.set(Math.cos(a) * o.radius, o.height + Math.sin(t * 3 + o.bob) * 0.15, Math.sin(a) * o.radius)
            q.setFromAxisAngle(axis, t * o.spin)
            ring.setMatrixAt(i, m.compose(p, q, s))
        }
        ring.instanceMatrix.needsUpdate = true
        wheel.rotation.z = -t * 6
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
    // in CSS pixels: the renderer scales a screen viewport by its pixel ratio (canvas.width is in device pixels)
    const c = viewer.canvas
    viewer.renderManager.blit(null, {
        source: velocity.target.texture,
        viewport: new Vector4(0, 0, c.clientWidth, c.clientHeight),
        material: motionMaterial,
        respectColorSpace: false,
    })
})

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})

    const floorMaterial = new PhysicalMaterial({color: 0xd8dde3, roughness: 0.12, metalness: 0})
    const floor = new Mesh(new PlaneGeometry(120, 120), floorMaterial)
    const setMirror = () => {
        const road = scenes.trucks?.roadMaterial
        for (const [mat, rough] of [[floorMaterial, 0.12], [road, 0.55]] as const) {
            if (!mat) continue
            mat.roughness = state.mirror ? 0 : rough
            mat.metalness = state.mirror ? 1 : 0
            mat.setDirty()
        }
    }
    floor.rotation.x = -Math.PI / 2
    floor.name = 'floor'
    viewer.scene.addObject(floor)

    const camera = viewer.scene.mainCamera
    const controls = camera.controls as {autoRotate?: boolean, autoRotateSpeed?: number} | undefined
    const scenes: {trucks?: Awaited<ReturnType<typeof chase>>, shapes?: ReturnType<typeof shapes>} = {}

    const setScene = async(s: SceneName) => {
        state.scene = s
        const key = s === 'shapes' ? 'shapes' : 'trucks'
        if (key === 'trucks') {
            if (!scenes.trucks) {
                scenes.trucks = await chase()
                setMirror()
                animations.loopAnimations = true
                await animations.playAnimation()
            }
            scenes.trucks.view.follow = s === 'chase'
        } else scenes.shapes ??= shapes()
        for (const [name, sc] of Object.entries(scenes)) if (sc) sc.group.visible = name === key
        // the trucks' views place the camera; in the shapes scene the camera orbits and can be dragged
        camera.setInteractions(s === 'shapes', 'velocity-example')
        if (controls) {
            controls.autoRotate = s === 'shapes'
            controls.autoRotateSpeed = 1.5
        }
        if (s === 'shapes') {
            camera.position.set(0, 3.2, 8.5)
            camera.target.set(0, 0.6, 0)
            camera.setDirty()
        }
        viewer.scene.setDirty({refreshScene: true})
    }

    viewer.addEventListener('preFrame', (e) => {
        if (!state.paused) state.time += (e.deltaTime || 0) / 1000 * state.speed
        animations.animationSpeed = state.paused ? 0 : state.speed * 2
        scenes[state.scene === 'shapes' ? 'shapes' : 'trucks']?.update(state.time)
        if (!state.paused) viewer.setDirty()
    })

    createExampleCard(viewer, {
        description: [
            'TAA blends each frame with the ones before, moved by how each pixel moved. The velocity buffer tells it how; without it, only the camera\'s motion is known.',
            'The screen is split. Left: camera motion only, as without the buffer. Right: with it. Roadside: the camera is still and the trucks cross the screen at 90 km/h, where the camera\'s motion says nothing of theirs. Chase follows a truck, which stays where the camera\'s own motion is nearly right for it: little to see. The road and posts look the same on both sides.',
            'TAA clamps each pixel\'s history to the colours around it, which hides most of the error: turn TAA clamp off to see it whole (the left side ghosts, the right stays sharp). Mirror road shows it in the screen-space reflections, which reuse the buffer too: the trucks\' reflections break up on the left, even with the clamp on.',
            'Show motion draws the buffer (grey: still, redder: moving right, greener: moving up). Render scale sets the pixels per screen pixel.',
        ],
        actions: [
            {type: 'slider', label: 'Split', property: [velocity, 'split'], bounds: [0, 1], stepSize: 0.01},
            // pixels per CSS pixel ('auto' starts it at the device's pixel ratio, at most 2): lower, each pixel covers more,
            // and the smear left of the split is plainer to see
            {type: 'slider', label: 'Render scale', property: [viewer.renderManager, 'renderScale'], bounds: [0.25, 2], stepSize: 0.05, onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'Velocity buffer', property: [velocity, 'enabled'], onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'TAA', property: [taa, 'enabled'], onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'Show motion', property: [state, 'showMotion'], onChange: () => viewer.setDirty()},
            // off: TAA keeps the history it reprojected whatever it is, so the camera-only side ghosts and smears; on (as
            // normally), it clamps the history to the colours around each pixel, which hides most of it
            {type: 'checkbox', label: 'TAA clamp', property: [taa.pass!, 'clamp'], onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'Mirror road', property: [state, 'mirror'], onChange: setMirror},
            {
                type: 'dropdown', label: 'Scene', property: [state, 'scene'],
                children: [{label: 'Roadside', value: 'roadside'}, {label: 'Chase', value: 'chase'}, {label: 'Shapes', value: 'shapes'}],
                onChange: () => setScene(state.scene),
            },
            {type: 'slider', label: 'Speed', property: [state, 'speed'], bounds: [0, 2], stepSize: 0.1},
            {type: 'checkbox', label: 'Pause', property: [state, 'paused'], onChange: () => viewer.setDirty()},
        ],
    })

    await setScene('roadside')
}

_testStart()
init().finally(_testFinish)
