import {
    AnimationMixer, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh2, IObject3D, Matrix4, Mesh2,
    PhysicalMaterial, PlaneGeometry, PointLight2, Quaternion, SphereGeometry, SRGBColorSpace, ThreeViewer, TorusKnotGeometry, Vector3,
} from 'threepipe'

// The scenes that the levels of RenderQualityPlugin are judged on, always the same ones, each with something that moves.
// All from the asset catalog (https://cloud.threepipe.org/catalog), which has their licences and credits.

export interface TestScene {
    name: string
    /** a model, scaled to a radius of 30 */
    url?: string
    load?: (viewer: ThreeViewer) => Promise<void>
    /** where the camera goes round: how far, how high, what it looks at (up) */
    round: number, high: number, at: number
    sun: number, around: number
}

const FILES = 'https://files.threepipe.org/'
export const SCENES: Record<string, TestScene> = {
    street: {name: 'Street (Littlest Tokyo, Glen Fox, CC BY 4.0)', url: FILES + 'a/1e1b2e1c70052b02/LittlestTokyo.glb', round: 40, high: 15, at: 0, sun: 5, around: 0.7},
    town: {name: 'Harbour town', url: FILES + 'p/ssgi-worlds/scenes/tile_harbour/tile_harbour.glb', round: 21, high: 10, at: 0, sun: 5, around: 0.7},
    room: {name: 'Room (Dental treatment room, CC BY 4.0)', url: FILES + 'a/ef3f78f15ca43852/dental-treatment-room.glb', round: 34, high: 24, at: 0, sun: 5, around: 0.5},
    night: {name: 'Neon night', url: FILES + 'p/ssgi-worlds/scenes/tile_neon/tile_neon.glb', round: 24, high: 11, at: 0, sun: 0.6, around: 0.35},
    crowd: {name: 'Crowd (Kenney, CC0)', load: v => crowd(v, amount(25)), round: 9, high: 3.2, at: 0.8, sun: 3.5, around: 0.6},
    stress: {name: 'Stress test', load: stress, round: 15, high: 6, at: 1.5, sun: 4, around: 0.5},
}

/** How many: ?count=400 in the address */
const amount = (usual: number) => Math.max(1, Math.min(20000, Number(new URLSearchParams(location.search).get('count')) || usual))

/** Calls `f` before each frame, with the seconds since the start, while `group` is in the scene */
function each(viewer: ThreeViewer, group: IObject3D, f: (time: number, step: number) => void) {
    let time = 0
    const listener = (e: {deltaTime?: number}) => {
        if (!group.parent) { viewer.removeEventListener('preFrame', listener as any); return }
        const step = Math.min(100, e.deltaTime ?? 16) / 1000
        f(time += step, step)
        viewer.scene.setDirty()
    }
    viewer.addEventListener('preFrame', listener as any)
}

/** Everything that breaks screen effects and shadows: things that spin, cross each other and the floor, thin wires, glass, cut-out leaves, characters, lamps and a sun that move, and now and then a cut of the camera */
async function stress(viewer: ThreeViewer) {
    const count = amount(600), group = new Group() as unknown as IObject3D
    const mesh = (geometry: any, material: any, x = 0, y = 0, z = 0) => {
        const m = new Mesh2<any>(geometry, material)
        m.position.set(x, y, z)
        m.castShadow = m.receiveShadow = true
        group.add(m as any)
        return m
    }
    const paint = (color: number, roughness = 0.6, more = {}) => new PhysicalMaterial({color, roughness, ...more})
    mesh(new PlaneGeometry(60, 60), paint(0xb8b4aa, 0.35)).rotation.x = -Math.PI / 2

    // instances: each on its own way, through the others and the floor
    const boxes = new InstancedMesh2(new BoxGeometry(0.34, 0.34, 0.34) as any, paint(0xffffff, 0.5) as any, count)
    boxes.castShadow = boxes.receiveShadow = true
    boxes.frustumCulled = false
    for (let i = 0; i < count; i++) boxes.setColorAt(i, new Color().setHSL(i * 0.618 % 1, 0.65, 0.5))
    group.add(boxes as any)

    // two that cross all the time, one half in the floor
    const knot = mesh(new TorusKnotGeometry(0.9, 0.28, 160, 24), paint(0xd23a2a, 0.25), -3, 1.6, 0), ball = mesh(new SphereGeometry(1, 48, 32), paint(0x2f6fd0, 0.15, {metalness: 0.6}))
    // thin: wires and a fence
    for (let i = 0; i < 40; i++) mesh(new CylinderGeometry(0.015, 0.015, 3, 6), paint(0x222222), 4.5, 1.5, -3 + i * 0.15)
    for (let i = 0; i < 6; i++) mesh(new CylinderGeometry(0.01, 0.01, 12, 6), paint(0x222222), 0, 3.4 + i * 0.12, -4).rotation.z = Math.PI / 2
    // glass, and leaves cut out of squares
    mesh(new BoxGeometry(2.4, 2.4, 0.15), paint(0xffffff, 0.05, {transmission: 1, thickness: 0.1}), 2, 1.2, 3)
    const leaves = paint(0xffffff, 0.8, {map: leafTexture(), alphaTest: 0.5, side: DoubleSide})
    for (let i = 0; i < 60; i++) {
        const l = mesh(new PlaneGeometry(1, 1), leaves, -5 + Math.cos(i * 2.4) * 0.9, 1.2 + (i % 12) * 0.16, 3 + Math.sin(i * 2.4) * 0.9)
        l.rotation.set(i, i * 1.7, i * 0.3)
    }
    // lamps that go round
    const lamps = [0xff5030, 0x30a0ff, 0x60ff60].map(c => {
        const lamp = new PointLight2(c, 25)
        lamp.position.y = 1.2
        group.add(lamp as any)
        return lamp
    })
    viewer.scene.addObject(group)
    await characters(viewer, group, 12, 5.5)

    const m = new Matrix4(), q = new Quaternion(), axis = new Vector3(), at = new Vector3(), one = new Vector3(1, 1, 1)
    const sun = () => viewer.scene.children.find((o: any) => o.name === 'sun') as IObject3D | undefined
    each(viewer, group, time => {
        for (let i = 0; i < count; i++) {
            const a = i * 2.39996 + time * (0.3 + i % 7 * 0.12), r = 1 + Math.sqrt(i / count) * 9
            at.set(Math.cos(a) * r, 1.1 + Math.sin(time * (0.7 + i % 5 * 0.2) + i) * 1.5, Math.sin(a) * r)
            q.setFromAxisAngle(axis.set(Math.sin(i), Math.cos(i), Math.sin(i * 0.7)).normalize(), time * (1 + i % 4))
            boxes.setMatrixAt(i, m.compose(at, q, one))
        }
        boxes.instanceMatrix.needsUpdate = true
        knot.rotation.set(time, time * 1.3, 0)
        ball.position.set(-3 + Math.sin(time * 2) * 1.8, 1 + Math.sin(time * 1.3) * 1.2, 0)
        lamps.forEach((l, i) => l.position.set(Math.cos(time + i * 2.1) * 4, 1.2, Math.sin(time + i * 2.1) * 4))
        sun()?.position.set(Math.cos(time * 0.15) * 40, 42, Math.sin(time * 0.15) * 40)
        sun()?.lookAt(0, 0, 0)
    })
}

/** A leaf, drawn: green with a transparent surround */
function leafTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = '#4f8f3a'
    for (let i = 0; i < 7; i++) {
        g.beginPath()
        g.ellipse(64 + Math.cos(i * 0.9) * 32, 64 + Math.sin(i * 0.9) * 32, 26, 11, i * 0.9, 0, 7)
        g.fill()
    }
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
}

/** Animated characters on a floor */
async function crowd(viewer: ThreeViewer, count: number) {
    const group = new Group() as unknown as IObject3D, floor = new Mesh2<any>(new PlaneGeometry(60, 60), new PhysicalMaterial({color: 0x8d9a78, roughness: 0.9}))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    group.add(floor as any)
    viewer.scene.addObject(group)
    await characters(viewer, group, count, 0)
}

/** Characters that walk, run, stand and wave: in rows, or round a circle of a radius */
async function characters(viewer: ThreeViewer, group: IObject3D, count: number, radius: number) {
    const clips = ['walk', 'sprint', 'idle', 'emote-yes'], mixers: AnimationMixer[] = []
    for (let i = 0; i < count; i++) {
        // (its own copy each: a skeleton can't be shared)
        const model = await viewer.assetManager.importer.importSingle<IObject3D>(FILES + 'a/05a3130338c06dcc/character-soldier.glb', {forceImport: true})
        if (!model) continue
        const row = Math.ceil(Math.sqrt(count)), a = i / count * Math.PI * 2
        if (radius) model.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius)
        else model.position.set((i % row - (row - 1) / 2) * 1.7, 0, (Math.floor(i / row) - (row - 1) / 2) * 1.7)
        model.rotation.y = radius ? -a : i * 2.4
        model.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
        group.add(model)
        const mixer = new AnimationMixer(model), clip = model.animations.find(c => c.name === clips[i % clips.length])
        if (clip) mixer.clipAction(clip).play()
        mixer.update(i * 0.31)
        mixers.push(mixer)
    }
    each(viewer, group, (_, step) => { for (const mixer of mixers) mixer.update(step) })
}
