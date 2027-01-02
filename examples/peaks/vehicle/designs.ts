import {BoxGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector3} from 'threepipe'
import {BUGGY, MONSTER, TRACTOR} from '../physics/config.js'
import type {Batch, Part} from './geo.js'
import {PICKUP_DESIGN} from '../forest/pickup.js'
import {BodyFrame, CarDesign, JEEP_DESIGN, Mats} from './jeep.js'

/** A tube from a to b (frame members, roll bars), radius r. */
function tube(b: Batch, part: Part, pts: [number, number, number][], r = 0.03) {
    b.add(new TubeGeometry(new CatmullRomCurve3(pts.map(p => new Vector3(...p))), Math.max(2, pts.length * 4), r, 8), part)
}

/** A side profile extruded across the car, centred (z from -w/2 to w/2), with rounded edges. */
function slab(b: Batch, part: Part, pts: [number, number][], w: number, bevel = 0.04) {
    const s = new Shape()
    s.moveTo(...pts[0])
    for (const p of pts.slice(1)) s.lineTo(...p)
    s.lineTo(...pts[0])
    b.add(new ExtrudeGeometry(s, {depth: w - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3}), part, [0, 0, -w / 2 + bevel])
}

/** Fender flares over a wheel at x: an arc band each side. */
function flares(b: Batch, part: Part, x: number, y: number, r: number, z: number, depth: number) {
    const f = new Shape()
    f.absarc(0, 0, r + 0.12, 0.15, Math.PI - 0.15, false)
    f.absarc(0, 0, r, Math.PI - 0.15, 0.15, true)
    const g = new ExtrudeGeometry(f, {depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 24})
    for (const s of [1, -1]) b.add(g, part, [x, y, s > 0 ? z - depth / 2 : -z - depth / 2])
}

/** A monster truck: a lifted pickup, open cab with a roll bar and a light bar, chrome stacks, huge flares. */
function monsterBody(b: Batch, m: Mats, k: BodyFrame) {
    const W = k.W
    slab(b, m.paint, [[-1.75, -0.12], [1.72, -0.12], [1.86, 0.08], [1.84, 0.44], [-1.76, 0.46], [-1.8, 0.12]], W, 0.06)
    // bonnet with a scoop, windscreen frame, bed walls and tailgate
    slab(b, m.paint, [[0.52, 0.42], [1.84, 0.44], [1.8, 0.66], [0.56, 0.74]], W - 0.1)
    b.add(new BoxGeometry(0.5, 0.12, 0.5), m.black, [1.1, 0.76, 0])
    for (const z of [-W / 2 + 0.06, W / 2 - 0.06]) tube(b, m.paint, [[0.4, 0.68, z], [0.16, 1.06, z]], 0.03)
    tube(b, m.paint, [[0.16, 1.06, -W / 2 + 0.06], [0.16, 1.06, W / 2 - 0.06]], 0.03)
    b.add(new BoxGeometry(0.012, 0.34, W - 0.16), {mat: m.pal.metal, color: '#25323a'}, [0.29, 0.87, 0], [0, 0, 0.55])
    for (const z of [-W / 2 + 0.05, W / 2 - 0.05]) b.add(new BoxGeometry(1.12, 0.34, 0.06), m.paint, [-1.18, 0.6, z])
    b.add(new BoxGeometry(0.06, 0.34, W - 0.04), m.paint, [-1.74, 0.6, 0])
    // roll bar with a light bar, two chrome stacks behind the cab
    for (const z of [-0.62, 0.62]) tube(b, m.black, [[-0.62, 0.44, z], [-0.62, 1.12, z * 0.9]], 0.04)
    tube(b, m.black, [[-0.62, 1.12, -0.56], [-0.62, 1.12, 0.56]], 0.04)
    b.add(new BoxGeometry(0.1, 0.1, 0.9), m.black, [-0.58, 1.2, 0])
    for (let i = 0; i < 4; i++) b.add(new CylinderGeometry(0.045, 0.045, 0.03, 12), m.lens, [-0.52, 1.2, -0.33 + i * 0.22], [0, 0, Math.PI / 2])
    for (const z of [-0.5, 0.5]) b.add(new CylinderGeometry(0.05, 0.06, 0.7, 12), m.chrome, [-0.72, 0.8, z])
    // bull bar, grille, lamps, flares, a yellow stripe, seats and wheel
    tube(b, m.chrome, [[1.95, -0.05, -0.6], [2.0, 0.3, -0.5], [2.0, 0.3, 0.5], [1.95, -0.05, 0.6]], 0.035)
    b.add(new BoxGeometry(0.04, 0.3, 0.9), m.under, [1.86, 0.24, 0])
    for (const z of [-0.6, 0.6]) {
        b.add(new SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.lens, [1.86, 0.36, z], [0, 0, -Math.PI / 2], [1, 0.45, 1])
        b.add(new BoxGeometry(0.04, 0.12, 0.12), m.tail, [-1.78, 0.5, z * 1.15])
    }
    for (const x of [k.rear, k.front]) flares(b, m.black, x, k.restY, k.r + 0.06, W / 2 + 0.06, 0.36)
    for (const s of [1, -1]) b.add(new BoxGeometry(3.3, 0.08, 0.012), {mat: m.pal.paint, color: '#ffc52e'}, [0.05, 0.3, s * (W / 2 + 0.002)])
    for (const z of [0.36, -0.36]) {
        b.add(new BoxGeometry(0.46, 0.12, 0.46), m.seat, [-0.36, 0.38, z])
        b.add(new BoxGeometry(0.11, 0.52, 0.44), m.seat, [-0.62, 0.66, z], [0, 0, -0.18])
    }
    b.add(new BoxGeometry(0.16, 0.14, W - 0.1), m.black, [0.34, 0.62, 0])
    b.add(new TorusGeometry(0.15, 0.022, 8, 24), m.black, [0.06, 0.78, 0.34], [0, Math.PI / 2, -0.6])
    b.add(new BoxGeometry(3.2, 0.14, 1.2), m.under, [0, -0.2, 0])
}

/** A dune buggy: a tube-frame roll cage on a flat pan, a wedge nose, the engine out back, a bucket seat. */
function buggyBody(b: Batch, m: Mats, k: BodyFrame) {
    const W = k.W
    b.add(new BoxGeometry(2.6, 0.06, W - 0.2), m.under, [0, -0.08, 0])
    slab(b, m.paint, [[0.85, -0.1], [1.52, 0.02], [1.5, 0.22], [0.8, 0.32]], W - 0.3, 0.05)
    // engine, air box and exhaust
    b.add(new BoxGeometry(0.5, 0.36, 0.6), {mat: m.pal.metal, color: '#4a4c50'}, [-1.05, 0.14, 0])
    b.add(new CylinderGeometry(0.12, 0.12, 0.12, 16), m.black, [-1.0, 0.4, 0.2])
    tube(b, m.chrome, [[-1.1, 0.12, -0.3], [-1.3, 0.1, -0.35], [-1.38, 0.2, -0.35]], 0.03)
    // the cage: main hoop, front hoop, side bars, roof bars, diagonals
    const c = m.paint
    for (const z of [-0.5, 0.5]) {
        tube(b, c, [[-0.72, -0.05, z], [-0.72, 0.6, z], [-0.66, 0.96, z * 0.85]])
        tube(b, c, [[0.62, -0.05, z * 0.7], [0.4, 0.4, z * 0.75], [0.0, 0.92, z * 0.8]])
        tube(b, c, [[-0.66, 0.96, z * 0.85], [0.0, 0.92, z * 0.8]])
        tube(b, c, [[-0.72, 0.2, z], [0.62, 0.05, z * 0.7]])
        tube(b, c, [[-0.72, -0.05, z], [-1.3, 0.3, z * 0.8]])
    }
    tube(b, c, [[-0.66, 0.96, -0.42], [-0.66, 0.96, 0.42]])
    tube(b, c, [[0.0, 0.92, -0.4], [0.0, 0.92, 0.4]])
    tube(b, c, [[-0.72, 0.1, -0.5], [-0.66, 0.9, 0.42]], 0.025)
    // a small wing on the cage, the bucket seat, the wheel, number boards
    b.add(new BoxGeometry(0.34, 0.03, 1.0), m.black, [-0.8, 1.04, 0], [0, 0, 0.12])
    b.add(new BoxGeometry(0.42, 0.1, 0.42), m.seat, [-0.3, 0.2, 0.18])
    b.add(new BoxGeometry(0.1, 0.56, 0.42), m.seat, [-0.54, 0.46, 0.18], [0, 0, -0.25])
    b.add(new CylinderGeometry(0.02, 0.02, 0.4, 8), m.black, [0.32, 0.52, 0.18], [0, 0, 0.9])
    b.add(new TorusGeometry(0.13, 0.02, 8, 24), m.black, [0.15, 0.66, 0.18], [0, Math.PI / 2, -0.55])
    for (const s of [1, -1]) b.add(new CylinderGeometry(0.16, 0.16, 0.01, 24), {mat: m.pal.matte, color: '#f4f1e6'}, [1.1, 0.14, s * ((W - 0.3) / 2 + 0.006)], [Math.PI / 2, 0, 0])
    for (const z of [-0.3, 0.3]) {
        b.add(new SphereGeometry(0.07, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.lens, [1.5, 0.22, z], [0, 0, -Math.PI / 2], [1, 0.45, 1])
        b.add(new BoxGeometry(0.03, 0.08, 0.08), m.tail, [-1.32, 0.3, z * 1.5])
    }
}

/** A farm tractor: a narrow bonnet with a grille and a stack, fenders over the big rear wheel, a seat and a ROPS frame. */
function tractorBody(b: Batch, m: Mats, k: BodyFrame) {
    slab(b, m.paint, [[-0.25, 0.02], [1.62, 0.02], [1.72, 0.2], [1.66, 0.58], [-0.2, 0.62]], 0.78, 0.06)
    b.add(new BoxGeometry(0.04, 0.42, 0.62), m.under, [1.72, 0.32, 0])
    for (let i = 0; i < 7; i++) b.add(new BoxGeometry(0.03, 0.02, 0.6), m.chrome, [1.74, 0.16 + i * 0.055, 0])
    // the chassis under the bonnet, front weights, the stack with a rain cap
    b.add(new BoxGeometry(2.2, 0.2, 0.5), m.under, [0.55, -0.12, 0])
    b.add(new BoxGeometry(0.22, 0.3, 0.7), m.black, [1.78, -0.08, 0])
    b.add(new CylinderGeometry(0.05, 0.05, 0.75, 12), m.black, [0.9, 0.95, 0.2])
    b.add(new CylinderGeometry(0.07, 0.05, 0.06, 12), m.black, [0.9, 1.34, 0.2], [0, 0, 0.3])
    // fenders over the rear wheel, a platform, the seat on a post, the steering column and wheel
    flares(b, m.paint, k.rear, k.restY, k.r + 0.06, 0.62, 0.42)
    b.add(new BoxGeometry(0.9, 0.05, 1.2), m.steel, [-0.55, 0.12, 0])
    b.add(new CylinderGeometry(0.04, 0.04, 0.3, 8), m.steel, [-0.5, 0.28, 0])
    b.add(new BoxGeometry(0.4, 0.08, 0.42), m.black, [-0.5, 0.44, 0])
    b.add(new BoxGeometry(0.08, 0.38, 0.42), m.black, [-0.72, 0.62, 0], [0, 0, -0.15])
    tube(b, m.black, [[0.0, 0.58, 0], [-0.08, 0.86, 0]], 0.025)
    b.add(new TorusGeometry(0.15, 0.02, 8, 24), m.black, [-0.1, 0.88, 0], [Math.PI / 2, 0, 0.25])
    // ROPS frame, head and work lamps
    for (const z of [-0.55, 0.55]) tube(b, {mat: m.pal.matte, color: '#202020'}, [[-0.8, 0.1, z], [-0.8, 1.0, z]], 0.04)
    tube(b, {mat: m.pal.matte, color: '#202020'}, [[-0.8, 1.0, -0.55], [-0.8, 1.0, 0.55]], 0.04)
    for (const z of [-0.3, 0.3]) {
        b.add(new SphereGeometry(0.08, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.lens, [1.72, 0.46, z], [0, 0, -Math.PI / 2], [1, 0.45, 1])
        b.add(new BoxGeometry(0.04, 0.08, 0.08), m.tail, [-0.84, 0.75, z * 1.7])
    }
    b.add(new BoxGeometry(0.02, 0.05, 0.5), {mat: m.pal.paint, color: '#ffd23a'}, [1.0, 0.3, 0.4])
}

export const MONSTER_DESIGN: CarDesign = {
    id: 'monster', name: 'Monster truck', blurb: 'Huge wheels, 4x4, heavy in the air', config: MONSTER, paint: '#2f6fd6', body: monsterBody,
    width: 1.6, track: 0.95, tyreWidth: 0.55, hand: [0.1, 0.86], foot: [0.44, 0.36],
    lamps: {head: [[1.9, 0.36, 0.6], [1.9, 0.36, -0.6]], tail: [[-1.8, 0.5, 0.7], [-1.8, 0.5, -0.7]]},
    exhaust: [-0.72, 1.16],
}
export const BUGGY_DESIGN: CarDesign = {
    id: 'buggy', name: 'Dune buggy', blurb: 'Light and fast, flips in a blink', config: BUGGY, paint: '#f0b419', body: buggyBody,
    width: 1.2, track: 0.82, tyreWidth: 0.34, hand: [0.16, 0.66], foot: [0.62, 0.16],
    lamps: {head: [[1.53, 0.22, 0.3], [1.53, 0.22, -0.3]], tail: [[-1.34, 0.3, 0.45], [-1.34, 0.3, -0.45]]},
    exhaust: [-1.4, 0.2],
}
export const TRACTOR_DESIGN: CarDesign = {
    id: 'tractor', name: 'Tractor', blurb: 'Climbs anything, slowly; sips diesel', config: TRACTOR, paint: '#3a8a2e', rim: '#f2c21b', body: tractorBody,
    width: 0.8, track: 0.72, tyreWidth: 0.44, hand: [-0.06, 0.92], foot: [0.18, 0.2],
    lamps: {head: [[1.76, 0.46, 0.3], [1.76, 0.46, -0.3]], tail: [[-0.86, 0.75, 0.5], [-0.86, 0.75, -0.5]]},
    exhaust: [0.9, 1.36],
}

/** The garage, in the menu's order. */
export const DESIGNS: Record<string, CarDesign> = {jeep: JEEP_DESIGN, monster: MONSTER_DESIGN, buggy: BUGGY_DESIGN, tractor: TRACTOR_DESIGN, pickup: PICKUP_DESIGN}
