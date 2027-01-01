import {
    BoxGeometry,
    BufferGeometry,
    Euler,
    Matrix4,
    mergeGeometries,
    Quaternion,
    CapsuleGeometry,
    CatmullRomCurve3,
    CylinderGeometry,
    ExtrudeGeometry,
    LatheGeometry,
    Object3D,
    Shape,
    SphereGeometry,
    ThreeViewer,
    TorusGeometry,
    TubeGeometry,
    Vector2,
    Vector3,
} from 'threepipe'
import {Batch, palette, Part} from './geo.js'
import {skinVelocity} from '../render/skinvel.js'
import type {Sim, Pose} from '../physics/sim.js'
import {JEEP} from '../physics/config.js'
import type {VehicleConfig} from '../physics/config.js'

/** The jeep's parts: colours on three shared vertex-coloured materials (paint, matte, metal), plus glass and lamps. */
export function jeepMaterials(pal = palette(), paintColor = '#b8321c', rimColor = '#e8e2d2') {
    const P = (color: string): Part => ({mat: pal.paint, color})
    const M = (color: string): Part => ({mat: pal.matte, color})
    const X = (color: string): Part => ({mat: pal.metal, color})
    for (const x of [pal.paint, pal.metal]) x.envMapIntensity = 1.6
    return {
        pal,
        paint: P(paintColor),
        black: M('#1b1b1b'),
        chrome: X('#d9d9d9'),
        steel: X('#3a3b3d'),
        rim: P(rimColor),
        tyre: M('#1c1c1c'),
        seat: M('#5b3a22'),
        under: M('#121212'),
        can: P('#3f5a2a'),
        spring: X('#e0b020'),
        skin: M('#e3a37c'),
        shirt: M('#ece8dd'),
        pants: M('#4a5a33'),
        helmet: P('#f08a1a'),
        shades: X('#0a0a0a'),
        // lamps as bright paint (an emissive material of their own would cost a draw call in every pass)
        lens: P('#fff4d8'),
        tail: P('#c0160e'),
    }
}

export type Mats = ReturnType<typeof jeepMaterials>

/** Side outline of the body (x forward, y up), arches cut round the wheels at rest. */
function bodyShape(rear: number, front: number, wheelY: number, arch: number) {
    const s = new Shape()
    const a0 = Math.acos(Math.max(-1, (-1.62 - rear) / arch)) // rear arch meets the tail
    const yb = -0.08 // bottom of the sills
    const aEnd = Math.asin((yb - wheelY) / arch) // where an arch meets the sill line
    s.moveTo(-1.66, 0.0)
    s.lineTo(rear + arch * Math.cos(a0), wheelY + arch * Math.sin(a0))
    s.absarc(rear, wheelY, arch, a0, Math.PI - (Math.PI - aEnd) + 0, true)
    s.lineTo(front - arch * Math.cos(aEnd), yb)
    s.absarc(front, wheelY, arch, Math.PI - aEnd, 0.42, true)
    s.lineTo(1.72, -0.06)
    s.lineTo(1.75, 0.46)
    s.quadraticCurveTo(1.74, 0.6, 1.62, 0.61)
    s.lineTo(0.44, 0.65)
    s.lineTo(0.34, 0.64)
    s.lineTo(0.26, 0.3)
    s.lineTo(-0.66, 0.3)
    s.lineTo(-0.72, 0.68)
    s.lineTo(-1.56, 0.7)
    s.quadraticCurveTo(-1.67, 0.7, -1.67, 0.58)
    s.lineTo(-1.66, 0.0)
    return s
}

/** A knobby off-road tyre on a steel wheel, axle along z, both sides of the car at +-track. */
export function wheelGeometry(b: Batch, m: Mats, r: number, track: number, w = 0.3) {
    // tyre carcass: a lathe of the cross-section (rounded shoulders), revolved round y, then turned to the z axis
    const prof: Vector2[] = []
    const ri = r * 0.6
    for (let i = 0; i <= 16; i++) {
        const t = i / 16, a = -Math.PI / 2 + t * Math.PI
        const bulge = Math.cos(a) // 0 at the sidewalls' edges, 1 at the tread
        prof.push(new Vector2(ri + (r * 0.94 - ri) * Math.pow(Math.max(0, bulge), 0.35), (w / 2) * Math.sin(a) * (0.92 + 0.08 * bulge)))
    }
    const tyre = new LatheGeometry(prof, 40)
    // tread blocks, two staggered rows
    const block = new BoxGeometry(0.09 * r / 0.42, 0.05, 0.11 * w / 0.3)
    const blocks: [number, number, number][] = []
    const N = 26
    for (let i = 0; i < N; i++) for (const row of [-1, 1]) {
        const a = (i + (row > 0 ? 0.5 : 0)) / N * Math.PI * 2
        blocks.push([a, row * 0.075 * w / 0.3, 0])
    }
    // rim: a dished steel wheel
    const rimProf = [new Vector2(0.02, -0.04), new Vector2(0.08, -0.05), new Vector2(0.1, -0.02), new Vector2(0.2, -0.03), new Vector2(ri - 0.02, -0.06),
        new Vector2(ri + 0.01, -0.12), new Vector2(ri + 0.01, 0.12), new Vector2(ri - 0.03, 0.1)]
    const rim = new LatheGeometry(rimProf, 32)
    for (const side of [1, -1]) {
        const z = side * track
        b.add(tyre, m.tyre, [0, 0, z], [Math.PI / 2, 0, 0])
        for (const [a, dz] of blocks) b.add(block, m.tyre, [Math.cos(a) * r * 0.955, Math.sin(a) * r * 0.955, z + dz], [0, 0, a])
        b.add(rim, m.rim, [0, 0, z], [side * -Math.PI / 2, 0, 0])
        // sidewall band with raised lugs (lettering ring)
        b.add(new TorusGeometry(r * 0.78, 0.018, 6, 48), {mat: m.pal.matte, color: '#2b2b2b'}, [0, 0, z + side * w * 0.45])
        // hub and six lug nuts
        b.add(new CylinderGeometry(0.06, 0.07, 0.06, 16), m.rim, [0, 0, z + side * 0.07], [Math.PI / 2, 0, 0])
        for (let k = 0; k < 6; k++) {
            const a = k / 6 * Math.PI * 2
            b.add(new CylinderGeometry(0.013, 0.013, 0.03, 6), m.rim, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, z + side * 0.06], [Math.PI / 2, 0, 0])
            // cut-outs in the dish (dark discs)
            const a2 = a + Math.PI / 6
            b.add(new CylinderGeometry(0.035, 0.035, 0.01, 12), m.under, [Math.cos(a2) * 0.17, Math.sin(a2) * 0.17, z + side * 0.042], [Math.PI / 2, 0, 0])
        }
    }
}

/** Where a design's body is built: the wheels' x, the rest height of the hubs, the rear wheel's radius, the body's width. */
export interface BodyFrame {rear: number, front: number, restY: number, r: number, W: number}

/** The jeep's body (bone 0 of the car's skeleton): pressed-steel panels, flares, bumpers, grille, lamps, windscreen, seats. */
export function jeepBody(body: Batch, m: Mats, k: BodyFrame) {
    const {rear, front, restY, r} = k
    const shape = bodyShape(rear, front, restY, r + 0.11)
    const W = k.W
    const ext = new ExtrudeGeometry(shape, {depth: W, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 4, curveSegments: 24})
    body.add(ext, m.paint, [0, 0, -W / 2])
    // arch flares (black): an annulus sector extruded, each side
    const flare = new Shape()
    const R0 = r + 0.1, R1 = r + 0.2
    flare.absarc(0, 0, R1, 0.25, Math.PI - 0.12, false)
    flare.absarc(0, 0, R0, Math.PI - 0.12, 0.25, true)
    const flareG = new ExtrudeGeometry(flare, {depth: 0.24, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 20})
    for (const wx of [rear, front]) for (const side of [1, -1]) body.add(flareG, m.black, [wx, restY, side > 0 ? W / 2 - 0.06 : -W / 2 - 0.18])
    // bumpers and tow hooks
    body.add(new BoxGeometry(0.16, 0.16, 1.72), m.black, [1.82, 0.0, 0])
    body.add(new BoxGeometry(0.16, 0.16, 1.62), m.black, [-1.74, 0.04, 0])
    for (const z of [-0.5, 0.5]) body.add(new TorusGeometry(0.05, 0.016, 8, 16, Math.PI), m.tail, [1.9, 0.0, z], [Math.PI / 2, 0, -Math.PI / 2])
    // grille: dark inset with chrome bars, round headlamps with chrome bezels
    body.add(new BoxGeometry(0.04, 0.34, 0.86), m.under, [1.77, 0.22, 0])
    for (let i = 0; i < 6; i++) body.add(new BoxGeometry(0.03, 0.022, 0.84), m.chrome, [1.79, 0.08 + i * 0.056, 0])
    for (const z of [-0.56, 0.56]) {
        body.add(new CylinderGeometry(0.12, 0.13, 0.08, 24), m.chrome, [1.77, 0.38, z], [0, 0, Math.PI / 2])
        body.add(new SphereGeometry(0.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.lens, [1.8, 0.38, z], [0, 0, -Math.PI / 2], [1, 0.45, 1])
        // tail lamps
        body.add(new BoxGeometry(0.04, 0.12, 0.1), m.tail, [-1.72, 0.48, z * 1.15])
    }
    // bonnet hinge strip and latches
    for (const z of [-0.66, 0.66]) body.add(new BoxGeometry(0.08, 0.03, 0.05), m.black, [1.55, 0.61, z])
    // windscreen frame: posts, top bar, glass
    const ws = (t: number) => new Vector3(0.36 - 0.22 * t, 0.66 + 0.4 * t, 0)
    for (const z of [-0.7, 0.7]) {
        const c = new CatmullRomCurve3([ws(0).setZ(z), ws(1).setZ(z)])
        body.add(new TubeGeometry(c, 2, 0.028, 8), m.paint)
    }
    body.add(new CylinderGeometry(0.03, 0.03, 1.44, 10), m.paint, [ws(1).x, ws(1).y, 0], [Math.PI / 2, 0, 0])
    body.add(new CylinderGeometry(0.03, 0.03, 1.44, 10), m.paint, [ws(0).x, ws(0).y, 0], [Math.PI / 2, 0, 0])
    // seats (driver near side, passenger far side), rear bench
    for (const z of [0.34, -0.36]) {
        body.add(new BoxGeometry(0.46, 0.12, 0.46), m.seat, [-0.36, 0.38, z])
        body.add(new BoxGeometry(0.11, 0.52, 0.44), m.seat, [-0.62, 0.66, z], [0, 0, -0.18])
    }
    // dashboard, steering column and wheel (near side)
    body.add(new BoxGeometry(0.16, 0.14, 1.3), m.black, [0.3, 0.6, 0])
    body.add(new CylinderGeometry(0.02, 0.02, 0.34, 8), m.black, [0.16, 0.66, 0.34], [0, 0, 0.9])
    body.add(new TorusGeometry(0.15, 0.022, 8, 24), m.black, [0.04, 0.76, 0.34], [0, Math.PI / 2, -0.6], [1, 1, 1])
    // spare wheel on the tail
    const spare = new Batch()
    wheelGeometry(spare, m, r * 0.92, 0)
    // floor and underbody between the arches
    body.add(new BoxGeometry(2.9, 0.06, 1.36), m.under, [0.0, 0.29, 0])
    body.add(new BoxGeometry(1.0, 0.18, 1.2), m.under, [0, -0.02, 0])
    for (const z of [-0.45, 0.45]) body.add(new BoxGeometry(3.3, 0.1, 0.08), m.steel, [0.02, -0.12, z]) // frame rails
    // jerry can on the rear deck, exhaust
    body.add(new BoxGeometry(0.34, 0.42, 0.16), m.can, [-1.2, 0.93, -0.42])
    body.add(new CylinderGeometry(0.035, 0.035, 0.5, 10), m.steel, [-1.6, -0.12, -0.5], [0, 0, Math.PI / 2])
    // side detail: a cream stripe, rocker steps between the arches, louvres on the bonnet sides, side lamps
    for (const side of [1, -1]) {
        const z = side * (W / 2 + 0.05)
        body.add(new BoxGeometry(2.9, 0.07, 0.012), m.rim, [0.05, 0.47, z])
        body.add(new BoxGeometry(1.1, 0.08, 0.16), m.black, [0.0, -0.06, side * (W / 2 + 0.09)])
        for (let i = 0; i < 5; i++) body.add(new BoxGeometry(0.035, 0.14, 0.01), m.under, [1.0 + i * 0.09, 0.47, z + side * 0.004])
        body.add(new BoxGeometry(0.1, 0.05, 0.02), m.tail, [1.6, 0.3, z])
        body.add(new CylinderGeometry(0.035, 0.035, 0.02, 12), m.chrome, [-1.38, 0.55, z], [Math.PI / 2, 0, 0]) // fuel cap
    }
    // windscreen glass (opaque, dark and reflective: a transparent pane would cost a pass), bonnet bulge
    body.add(new BoxGeometry(0.012, 0.36, 1.32), {mat: m.pal.metal, color: '#25323a'}, [0.25, 0.86, 0], [0, 0, 0.5])
    body.add(new BoxGeometry(1.0, 0.05, 0.5), m.paint, [1.05, 0.645, 0], [0, 0, -0.02])
    // shovel and axe strapped to the near side of the tub, door hinges
    const wood = {mat: m.pal.matte, color: '#8a6440'}, blade = {mat: m.pal.metal, color: '#6b6e72'}
    body.add(new CylinderGeometry(0.018, 0.018, 1.0, 8), wood, [-1.12, 0.5, W / 2 + 0.07], [0, 0, Math.PI / 2 - 0.08])
    body.add(new BoxGeometry(0.22, 0.17, 0.02), blade, [-0.55, 0.53, W / 2 + 0.07], [0, 0, -0.08])
    body.add(new CylinderGeometry(0.016, 0.016, 0.7, 8), wood, [-1.1, 0.33, W / 2 + 0.08], [0, 0, Math.PI / 2])
    body.add(new BoxGeometry(0.1, 0.12, 0.02), blade, [-1.48, 0.36, W / 2 + 0.08])
    for (const y of [0.18, 0.5]) body.add(new BoxGeometry(0.08, 0.05, 0.02), m.steel, [0.3, y, W / 2 + 0.06])
    // mirror
    body.add(new BoxGeometry(0.03, 0.08, 0.12), m.chrome, [0.38, 0.78, 0.86])
    body.add(new CylinderGeometry(0.008, 0.008, 0.16, 6), m.black, [0.36, 0.7, 0.8], [0.6, 0, 0])
    body.addBatch(spare, [-1.84, 0.36, 0], [0, Math.PI / 2, 0])

}

/**
 * A car of the garage: its physics (VehicleConfig) and its look: the body (built on bone 0 of the shared skeleton:
 * the wheels, suspension and driver are built from the config for every car), its paint, the wheels' track and tyre
 * width, and the points the driver's hands and feet reach for, the lamps and the exhaust in the chassis frame.
 */
export interface CarDesign {
    id: string
    name: string
    blurb: string
    config: VehicleConfig
    paint: string
    rim?: string
    body: (b: Batch, m: Mats, k: BodyFrame) => void
    width?: number
    track?: number
    tyreWidth?: number
    hand: [number, number]
    foot: [number, number]
    lamps: {head: [number, number, number][], tail: [number, number, number][]}
    exhaust: [number, number]
    /** Builds the visual instead of buildCar's own (a loaded model: forest/pickup.ts). */
    build?: (viewer: ThreeViewer, design: CarDesign) => JeepVisual
}

export interface JeepVisual {
    /** Adds mud to the body (or washes it off). */
    dirty?: (by: number) => void
    root: Object3D
    update: (sim: Sim) => void
    /** Interpolated wheel poses of the last update. */
    wheelPoses: Pose[]
    materials: Mats
    /** Resolves when a loaded model is in place. */
    ready?: Promise<void>
    dispose: () => void
}

/**
 * The jeep, built in code: a pressed-steel body with wheel arches (an extruded side profile with rounded edges),
 * flares, bumpers, grille, lamps, windscreen frame, seats, steering wheel, spare wheel and a jerry can; knobby
 * tyres on steel wheels; trailing arms and coil-over shocks that follow the suspension; and the driver (helmet,
 * shades, vest) whose torso and head follow their physics bodies, his arms reaching for the wheel by two-bone IK.
 */
export function buildCar(viewer: ThreeViewer, design: CarDesign): JeepVisual {
    if (design.build) return design.build(viewer, design)
    const cfg = design.config
    const m = jeepMaterials(undefined, design.paint, design.rim)
    const root = new Object3D()
    root.name = 'Jeep'
    const rear = cfg.wheels[0].anchor[0], front = cfg.wheels[1].anchor[0]
    const r = cfg.wheels[0].radius
    const restY = cfg.wheels[0].anchor[1] - 0.07
    const track = design.track ?? 0.8

    const body = new Batch(true)
    design.body(body, m, {rear, front, restY, r, W: design.width ?? 1.38})

    // Everything that moves is a bone of one skeleton, so the whole jeep (body, wheels, suspension, driver) draws in
    // one call per material: 0 body, 1-2 wheels, 3 torso, 4 head, 5-12 suspension parts, 13-20 limbs.
    const BONE = {wheel: 1, torso: 3, head: 4, susp: 5, limb: 13, count: 21}

    // wheels, each in its own frame (axle along z)
    cfg.wheels.forEach((w, i) => {
        body.bone = BONE.wheel + i
        wheelGeometry(body, m, w.radius, track, design.tyreWidth)
    })

    // suspension: trailing arm (pivot on the frame toward the middle, to the hub) and a coil-over (upper mount above
    // the hub, to the hub), both sides; base geometry along +x with unit length, stretched to length each frame.
    const unit = (list: [BufferGeometry, [number, number, number], [number, number, number]?][]) =>
        mergeGeometries(list.map(([g, p, rot]) => {
            const c = (g.index ? g.toNonIndexed() : g.clone())
            for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k)
            return c.applyMatrix4(new Matrix4().compose(new Vector3(...p), new Quaternion().setFromEuler(new Euler(...(rot ?? [0, 0, 0]))), new Vector3(1, 1, 1)))
        }))!
    const sides = [-0.62, 0.62]
    const armG = unit([-0.55, 0.55].map(z => [new BoxGeometry(1, 0.07, 0.06), [0.5, 0, z]]))
    const shockG = unit(sides.map(z => [new CylinderGeometry(0.035, 0.035, 0.22, 10), [0.11, 0, z], [0, 0, Math.PI / 2]]))
    const rodG = unit(sides.map(z => [new CylinderGeometry(0.016, 0.016, 1, 8), [0.5, 0, z], [0, 0, Math.PI / 2]]))
    const coilG = unit(sides.map(z => {
        const pts: Vector3[] = []
        for (let k = 0; k <= 56; k++) {
            const t = k / 56, a = t * Math.PI * 2 * 7
            pts.push(new Vector3(t, Math.cos(a) * 0.05, z + Math.sin(a) * 0.05))
        }
        return [new TubeGeometry(new CatmullRomCurve3(pts), 63, 0.011, 4), [0, 0, 0]]
    }))
    cfg.wheels.forEach((_, i) => {
        const parts: [BufferGeometry, Part][] = [[armG, m.steel], [shockG, m.steel], [rodG, m.chrome], [coilG, m.spring]]
        parts.forEach(([g, part], k) => {
            body.bone = BONE.susp + i * 4 + k
            body.add(g, part)
        })
    })
    const susp = cfg.wheels.map((w) => {
        const dir = w.anchor[0] < 0 ? 1 : -1 // arms point toward the middle
        return {pivot: new Vector3(w.anchor[0] + dir * 0.75, w.anchor[1] + 0.02, 0), mount: new Vector3(w.anchor[0] + dir * 0.12, w.anchor[1] + 0.52, 0)}
    })

    // driver: torso (vest over a shirt), head with helmet and shades; arms and legs follow by IK
    body.bone = BONE.torso
    body.add(new CapsuleGeometry(0.16, 0.26, 6, 16), m.shirt, [0, 0.02, 0], [0, 0, 0], [1, 1, 1.05])
    body.add(new CapsuleGeometry(0.166, 0.14, 6, 16), m.pants, [0, -0.2, 0])
    body.add(new CylinderGeometry(0.06, 0.07, 0.1, 12), m.skin, [0, 0.27, 0])
    body.bone = BONE.head
    body.add(new SphereGeometry(0.135, 18, 12), m.skin, [0.02, -0.02, 0])
    const helmet = {mat: m.pal.matte, color: m.helmet.color}, shades = {mat: m.pal.matte, color: '#0a0a0a'}
    body.add(new SphereGeometry(0.155, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet, [-0.01, 0.0, 0], [0, 0, 0.25])
    body.add(new BoxGeometry(0.06, 0.012, 0.3), helmet, [0.13, 0.03, 0], [0, 0, -0.1]) // peak
    body.add(new BoxGeometry(0.03, 0.05, 0.25), shades, [0.14, -0.02, 0])
    body.add(new SphereGeometry(0.03, 10, 8), m.skin, [0.155, -0.06, 0])
    const armSeg = unit([[new CapsuleGeometry(0.055, 1, 3, 8), [0.5, 0, 0], [0, 0, Math.PI / 2]]])
    const legSeg = unit([[new CapsuleGeometry(0.075, 1, 3, 8), [0.5, 0, 0], [0, 0, Math.PI / 2]]])
    for (let k = 0; k < 8; k++) {
        body.bone = BONE.limb + k
        body.add(k < 4 ? armSeg : legSeg, k < 4 ? m.skin : m.pants)
    }

    const sk = body.buildSkinned('Jeep', BONE.count)
    // motion vectors of the parts that move inside the mesh (wheels, suspension, driver) for TAA and the GI denoiser
    const vel = skinVelocity(viewer, sk.skeleton, sk.root.children.filter((c: any) => c.isSkinnedMesh) as any)
    const bodyMesh = sk.root
    const bones = sk.bones
    root.add(bodyMesh)
    viewer.scene.addObject(root as any)

    const pose: Pose = {x: 0, y: 0, angle: 0}
    const tmp = new Vector3(), tmp2 = new Vector3()
    const toWorld = (p: Pose, lx: number, ly: number, out: Vector3) => {
        const c = Math.cos(p.angle), s = Math.sin(p.angle)
        return out.set(p.x + c * lx - s * ly, p.y + s * lx + c * ly, out.z)
    }
    const inv = new Matrix4(), mtx = new Matrix4(), q = new Quaternion(), zAxis = new Vector3(0, 0, 1), sc = new Vector3(), at = new Vector3()
    /** Places bone i along a to b (world xy, at depth z), stretched to the length, in the chassis frame. */
    const span = (i: number, a: Vector3, b: Vector3, z = 0) => {
        q.setFromAxisAngle(zAxis, Math.atan2(b.y - a.y, b.x - a.x))
        mtx.compose(at.set(a.x, a.y, z), q, sc.set(Math.max(0.01, Math.hypot(b.x - a.x, b.y - a.y)), 1, 1))
        bones[i].matrix.multiplyMatrices(inv, mtx)
    }
    /** Places bone i at a pose (world), in the chassis frame. */
    const place = (i: number, p: Pose, z: number) => {
        q.setFromAxisAngle(zAxis, p.angle)
        mtx.compose(at.set(p.x, p.y, z), q, sc.set(1, 1, 1))
        bones[i].matrix.multiplyMatrices(inv, mtx)
    }
    /** Two-bone IK in the plane: elbow (knee) point for a limb from a to b with segment lengths l1, l2, bending toward bend. */
    const ik = (a: Vector3, b: Vector3, l1: number, l2: number, bend: 1 | -1, out: Vector3) => {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.min(l1 + l2 - 1e-3, Math.hypot(dx, dy))
        const ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
        const ang = Math.atan2(dy, dx) + bend * Math.acos(Math.max(-1, Math.min(1, ca)))
        return out.set(a.x + Math.cos(ang) * l1, a.y + Math.sin(ang) * l1, 0)
    }
    const sh = new Vector3(), hand = new Vector3(), el = new Vector3(), hip = new Vector3(), foot = new Vector3(), knee = new Vector3()
    const chassisPose: Pose = {x: 0, y: 0, angle: 0}
    const torsoPose: Pose = {x: 0, y: 0, angle: 0}
    const wheelPoses: Pose[] = cfg.wheels.map(() => ({x: 0, y: 0, angle: 0}))

    const update = (sim: Sim) => {
        vel.capture()
        const v = sim.vehicle
        sim.pose(v.chassis, chassisPose)
        bodyMesh.position.set(chassisPose.x, chassisPose.y, 0)
        bodyMesh.rotation.set(0, 0, chassisPose.angle)
        bodyMesh.updateMatrix()
        inv.copy(bodyMesh.matrix).invert()
        for (let i = 0; i < v.wheels.length; i++) {
            const p = sim.pose(v.wheels[i], wheelPoses[i])
            place(BONE.wheel + i, p, 0)
            const s = susp[i]
            tmp2.set(p.x, p.y, 0)
            toWorld(chassisPose, s.pivot.x, s.pivot.y, tmp)
            span(BONE.susp + i * 4, tmp, tmp2)
            toWorld(chassisPose, s.mount.x, s.mount.y, tmp)
            for (let k = 1; k < 4; k++) span(BONE.susp + i * 4 + k, tmp, tmp2)
        }
        sim.pose(v.torso, torsoPose)
        place(BONE.torso, torsoPose, 0.34)
        sim.pose(v.head, pose)
        place(BONE.head, pose, 0.34)
        // arms: shoulders on the torso, hands on the wheel rim (or hanging when thrown out)
        toWorld(torsoPose, 0.03, 0.2, sh)
        if (!v.crashed) toWorld(chassisPose, design.hand[0], design.hand[1], hand)
        else toWorld(torsoPose, 0.25, -0.15, hand)
        ik(sh, hand, 0.3, 0.3, -1, el)
        for (let k = 0; k < 2; k++) {
            const z = k ? 0.16 : 0.52
            span(BONE.limb + k * 2, sh, el, z)
            span(BONE.limb + k * 2 + 1, el, hand, z)
        }
        // legs: hips at the bottom of the torso, feet on the pedals
        toWorld(torsoPose, 0.04, -0.24, hip)
        if (!v.crashed) toWorld(chassisPose, design.foot[0], design.foot[1], foot)
        else toWorld(torsoPose, 0.5, -0.5, foot)
        ik(hip, foot, 0.42, 0.42, 1, knee)
        for (let k = 0; k < 2; k++) {
            const z = k ? 0.24 : 0.44
            span(BONE.limb + 4 + k * 2, hip, knee, z)
            span(BONE.limb + 4 + k * 2 + 1, knee, foot, z)
        }
        root.updateMatrixWorld(true)
    }
    const dispose = () => {
        root.removeFromParent()
        for (const c of sk.root.children as any[]) c.geometry?.dispose?.()
    }
    return {root, update, materials: m, wheelPoses, dispose}
}

/** The jeep (the starter car). */
export const JEEP_DESIGN: CarDesign = {
    id: 'jeep', name: 'Jeep', blurb: 'The all-rounder', config: JEEP, paint: '#b8321c', body: jeepBody,
    hand: [0.08, 0.84], foot: [0.42, 0.36],
    lamps: {head: [[1.84, 0.38, 0.56], [1.84, 0.38, -0.56]], tail: [[-1.75, 0.48, 0.64], [-1.75, 0.48, -0.64]]},
    exhaust: [-1.85, -0.12],
}
