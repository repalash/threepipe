/** The people, the garage and the house with what is in and around them, from simple shapes: one geometry with vertex colours each */
import {
    BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry,
    TorusGeometry, Vector3,
} from 'threepipe'
import {BuildingId, BUILDINGS, DISKS, DOOR, GARAGE, Garden, GARDENS, HOMES, IN, isA, OFFICE, OUT, PIECES, Point, ResourceId, ROW, STAND, TABLE, TradeId, Wire} from './sim.js'

type V3 = [number, number, number]
interface Part {geometry: BufferGeometry, color: string}
const part = (geometry: BufferGeometry, color: string, at: V3, turn: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): Part =>
    ({geometry: geometry.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale))), color})
/** A box that stands on y */
const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, turn?: V3) => part(new BoxGeometry(w, h, d), color, [x, y + h / 2, z], turn)
const ball = (r: number, color: string, x: number, y: number, z: number, scale?: V3) => part(new SphereGeometry(r, 14, 10), color, [x, y, z], undefined, scale)
const tube = (r1: number, r2: number, h: number, color: string, x: number, y: number, z: number, turn?: V3, sides = 12) => part(new CylinderGeometry(r1, r2, h, sides), color, [x, y, z], turn)
/** A limb from a to b */
const limb = (a: V3, b: V3, r: number, color: string): Part => {
    const from = new Vector3(...a), to = new Vector3(...b), d = to.clone().sub(from), q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize())
    return {geometry: new CylinderGeometry(r, r, d.length(), 8).applyMatrix4(new Matrix4().compose(from.add(to).multiplyScalar(0.5), q, new Vector3(1, 1, 1))), color}
}

function merge(parts: Part[]): BufferGeometry {
    const position: number[] = [], normal: number[] = [], color: number[] = [], c = new Color()
    for (const {geometry, color: name} of parts) {
        const g = geometry.index ? geometry.toNonIndexed() : geometry
        for (const v of g.attributes.position.array) position.push(v)
        for (const v of g.attributes.normal.array) normal.push(v)
        c.set(name)
        for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b)
    }
    const out = new BufferGeometry()
    out.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    out.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
    out.setAttribute('color', new BufferAttribute(new Float32Array(color), 3))
    return out
}

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Look {shirt: string, trousers: string, shoes: string, skin: string, hair: string, long?: boolean}
export const YOU: Look = {shirt: '#0f8a8d', trousers: '#40586b', shoes: '#f4f1e6', skin: '#d9a077', hair: '#4a2c1a'}
/** The colour of each company, and a darker one: yours first */
export const COLORS: [string, string][] = [['#0f8a8d', '#0b7376'], ['#e0663a', '#b84a24']]
/** Who runs each company */
export const bossOf = (side: number): Look => side ? {shirt: COLORS[side][0], trousers: '#3b3f46', shoes: '#22292c', skin: '#f0c9a0', hair: '#c9c4ba'} : YOU
const pick = <T>(a: T[], i: number) => a[i % a.length]
/** How somebody looks, by their place in the list. Not each their own: people share what they wear */
export const lookOf = (i: number): Look => {
    const [skin, hair] = pick([['#b67a50', '#241a18'], ['#8f5d3b', '#1c1512'], ['#e3b890', '#17181c'], ['#edc3a2', '#c9c4ba'], ['#7d4f33', '#1c1512'], ['#f0c9a0', '#b5642c'], ['#d9a077', '#6b4a2a'], ['#f0c9a0', '#d9b25a']], i)
    const [shirt, trousers, shoes] = pick([['#e2603f', '#6a3b52', '#33434d'], ['#e0a02e', '#4d5b34', '#5a3a22'], ['#5a6fc0', '#33383f', '#f4f1e6'], ['#8a5aa8', '#2f3f5c', '#f4f1e6'], ['#4f8f6b', '#5d5446', '#33434d'], ['#b0604a', '#40586b', '#5a3a22'], ['#c98aa0', '#4a3f38', '#22292c'], ['#e9e2d0', '#51615c', '#33434d']], (i * 3 + (i >> 3)) % 8)
    return {skin, hair, shirt, trousers, shoes, long: (i * 5 >> 2) % 2 === 0}
}
/** The same person in the colour of who they work for */
export const inYours = (look: Look, side = 0): Look => ({...look, shirt: COLORS[side][0], trousers: '#5d5446'})
const paintOf = (i: number): [string, string, string] => PAINT[i % PAINT.length]
/** Roof, its darker side, and door */
const PAINT: [string, string, string][] = [['#d9593c', '#b5452c', '#2d6f74'], ['#4f67b8', '#3f5297', '#c9764f'], ['#d79a2b', '#b57f1f', '#6b7d3a'], ['#7d5299', '#66417f', '#e0a02e'], ['#8a5a45', '#704736', '#4f7f8a'], ['#5f8f6a', '#4b7455', '#a83a1f'], ['#a65a78', '#874660', '#2d6f74']]
/** What somebody does with hands and legs */
export type Pose = 'stand' | 'walk' | 'carry' | 'work' | 'sit'
/** Where an arm and a leg begin, on the right side */
export const SHOULDER: V3 = [0.37, 1.72, 0], HIP: V3 = [0.2, 0.95, 0]
/** How long an arm is: from the shoulder to the hand */
export const ARM = 0.66
/** Somebody in parts, so that they can move: they look along +z. Arms and legs hang down from where they begin */
export function personParts({shirt, trousers, shoes, skin, hair, long}: Look): Record<'body' | 'arm' | 'leg' | 'bent', BufferGeometry> {
    return {
        body: merge([
            part(new CapsuleGeometry(0.4, 0.62, 6, 18), shirt, [0, 1.38, 0], undefined, [1, 1, 0.82]), part(new CylinderGeometry(0.36, 0.38, 0.22, 18), trousers, [0, 0.98, 0], undefined, [1, 1, 0.84]), tube(0.15, 0.17, 0.2, skin, 0, 2.02, 0),
            ball(0.44, skin, 0, 2.42, 0.02), ball(0.475, hair, 0, 2.52, -0.08, [1, 0.9, 0.96]), ball(0.3, hair, 0.1, 2.86, 0.16, long ? [0.1, 0.1, 0.1] : [1.1, 0.45, 0.8]),
            ...long ? [ball(0.44, hair, 0, 2.2, -0.2, [1, 1.25, 0.6]), ball(0.2, hair, 0, 2.98, -0.12)] : [],
            ball(0.06, '#1c2022', -0.15, 2.44, 0.43), ball(0.06, '#1c2022', 0.15, 2.44, 0.43), ball(0.07, skin, 0, 2.34, 0.46),
        ]),
        arm: merge([part(new CapsuleGeometry(0.135, ARM - 0.12, 4, 12), shirt, [0, -(ARM - 0.12) / 2, 0]), ball(0.15, skin, 0, -ARM, 0)]),
        leg: merge([part(new CapsuleGeometry(0.17, 0.6, 4, 12), trousers, [0, -0.4, 0]), box(0.3, 0.2, 0.48, shoes, 0, -0.95, 0.07)]),
        // on a chair
        bent: merge([limb([0, 0, 0], [0, 0, 0.55], 0.17, trousers), ball(0.16, trousers, 0, 0, 0.55), limb([0, 0, 0.55], [0, -0.45, 0.55], 0.15, trousers), box(0.3, 0.2, 0.48, shoes, 0, -0.55, 0.62)]),
    }
}

// ── the garage ───────────────────────────────────────────────────────────────────────────────────────────────────────

const BRICK = '#b0583f', DARK_BRICK = '#96482f', CREAM = '#efe4c8'
const W = GARAGE.w / 1000, D = GARAGE.h / 1000, T = 0.3, HIGH = 3.1, RISE = 2.1
const doorX = (DOOR.x + DOOR.w / 2 - GARAGE.x) / 1000 - W / 2, doorW = DOOR.w / 1000
/** Rows of bricks on a wall, some darker */
const bricks = (w: number, from: number, to: number, x: number, z: number, turned = false): Part[] => {
    const out: Part[] = []
    for (let y = from + 0.12, row = 0; y < to - 0.2; y += 0.42, row++) for (let i = 0; i < w / 1.3 - 0.6; i++) {
        if ((i * 7 + row * 5) % 4 > 1) continue
        const along = -w / 2 + 0.55 + i * 1.3 + row % 2 * 0.4
        if (along > w / 2 - 0.4) continue
        out.push(turned ? box(0.04, 0.2, 0.5, DARK_BRICK, x, y, along) : box(0.5, 0.2, 0.04, DARK_BRICK, x + along, y, z))
    }
    return out
}
function front(from: number, to: number): Part[] {
    const left = doorX - doorW / 2 + W / 2, right = W / 2 - doorX - doorW / 2, h = to - from, z = D / 2 - T / 2
    return [box(left, h, T, BRICK, -W / 2 + left / 2, from, z), box(right, h, T, BRICK, W / 2 - right / 2, from, z)]
}
/** Your garage, from its middle: that is where you live. Its door is closed */
export function garageGeometry(side = 0): BufferGeometry {
    const [ROOF, ROOF_DARK] = COLORS[side], over = 0.45, half = D / 2 + over, slope = Math.atan2(RISE, half), long = Math.hypot(half, RISE), left = doorX - doorW / 2 + W / 2, high = HIGH - 0.45
    const roof = (k: number) => part(new BoxGeometry(W + over * 2, 0.16, long + 0.08), k > 0 ? ROOF : ROOF_DARK, [0, HIGH + RISE / 2 - over * 0.25, k * half / 2], [k * slope, 0, 0])
    const seams = [-1, 1].flatMap(k => Array.from({length: 8}, (_, i) => part(new BoxGeometry(0.07, 0.08, long), ROOF_DARK, [-W / 2 + (i + 0.5) * W / 8, HIGH + RISE / 2 - over * 0.25 + 0.1, k * half / 2], [k * slope, 0, 0])))
    // the two ends under the roof, from thin steps
    const ends = Array.from({length: 14}, (_, i) => i).flatMap(i => {
        const h = RISE / 14, w = D * (1 - (i + 0.5) / 14) - 0.1
        return [-1, 1].map(s => box(T, h + 0.01, w, BRICK, s * (W / 2 - T / 2), HIGH - 0.02 + i * h * 0.93, 0))
    })
    return merge([
        box(W, HIGH, T, BRICK, 0, 0, -D / 2 + T / 2), ...[-1, 1].map(k => box(T, HIGH, D, BRICK, k * (W / 2 - T / 2), 0, 0)), box(doorW + 0.3, 0.06, 1.5, '#cfc6b2', doorX, 0, D / 2 + 0.7),
        roof(1), roof(-1), ...seams, ...ends, ...front(0, HIGH), box(doorW, 0.45, T, CREAM, doorX, high, D / 2 - T / 2),
        // the door, from five boards
        ...[0, 1, 2, 3, 4].map(i => box(doorW, high / 5 - 0.03, 0.1, i % 2 ? '#e2d6b8' : CREAM, doorX, i * high / 5, D / 2 - 0.08)), box(0.5, 0.08, 0.08, '#5a6468', doorX, 0.75, D / 2),
        ...[-1, 1].map(s => box(0.16, HIGH, 0.1, CREAM, doorX + s * (doorW / 2 + 0.02), 0, D / 2 + 0.03)), box(doorW + 0.35, 0.16, 0.1, CREAM, doorX, HIGH - 0.5, D / 2 + 0.05),
        box(1.9, 1.15, 0.08, CREAM, -2, 1.25, D / 2 + 0.01), box(1.65, 0.9, 0.08, '#2f4d57', -2, 1.37, D / 2 + 0.03), box(0.08, 0.9, 0.1, CREAM, -2, 1.37, D / 2 + 0.04),
        ...bricks(left - 0.4, 0.2, 1.2, -W / 2 + left / 2, D / 2 + 0.01), ...bricks(D - 0.4, 0.2, HIGH, W / 2 + 0.01, 0, true),
    ])
}
/** Light in its window */
export const garageLightGeometry = () => merge([-0.42, 0.42].map(x => box(0.76, 0.86, 0.02, '#ffd977', -2 + x, 1.39, D / 2 + 0.08)))

/** What is new at your garage and office in each age, from the middle of the garage: a mast with a dish, a banner, and plants in the office */
export const ageGeometry = (age: number) => {
    const ox = (OFFICE.x - GARAGE.x - GARAGE.w / 2) / 1000, oz = (OFFICE.y - GARAGE.y - GARAGE.h / 2) / 1000, w = OFFICE.w / 1000, top = HIGH + RISE
    const plant = (x: number, z: number) => [tube(0.26, 0.2, 0.42, '#b0583f', x, 0.27, z), ball(0.34, '#5f8c3e', x, 0.72, z), ball(0.24, '#7aab52', x + 0.14, 0.98, z + 0.05)]
    return merge(age === 1 ? [
        tube(0.07, 0.09, 2.6, '#5a6468', -2.4, top + 1, 0), limb([-3, top + 1.9, 0], [-1.8, top + 1.9, 0], 0.035, '#5a6468'), limb([-2.8, top + 1.5, 0], [-2, top + 1.5, 0], 0.035, '#5a6468'), part(new SphereGeometry(0.62, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), '#fffdf5', [-2.1, top + 0.85, 0.45], [2.1, 0, 0.2], [1, 0.7, 1]), ball(0.08, '#c43a2c', -2.4, top + 2.35, 0),
        // flags along the back wall, in turn
        ...Array.from({length: 16}, (_, i) => part(new ConeGeometry(0.2, 0.42, 4), ['#ffcf1a', '#5a6fc0', '#d8567a', '#fffdf5'][i % 4], [ox + 0.8 + i * (w - 1.6) / 15, 1.62 - Math.sin(i / 15 * Math.PI * 3) ** 2 * 0.14, oz + 0.1], [Math.PI, 0, 0], [1, 1, 0.2])), limb([ox + 0.4, 1.86, oz + 0.1], [ox + w - 0.4, 1.86, oz + 0.1], 0.025, '#5a6468'),
        ...plant(ox + 0.7, oz + 7.9), ...plant(ox + w - 0.6, oz + 4), ...plant(ox + w - 0.6, oz + OFFICE.h / 1000 - 0.7), ...plant(ox + 0.7, oz + OFFICE.h / 1000 - 0.7),
    ] : [box(0.01, 0.01, 0.01, '#fffdf5')])
}

/** Beside the way, so high up hangs the cable */
export const CABLE = {aside: 1.25, high: 3.3}
/** Along a piece of the way, a little to its side: every so many metres a point */
export function alongWire({line}: Wire, side = 0): V3[] {
    const out: V3[] = []
    line.slice(1).forEach((b, i) => {
        const a = line[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy)
        if (d < 300) return
        const n = Math.max(1, Math.round(d / 10500)), by = side ? -1 : 1, to = Math.abs(dx) > Math.abs(dy) ? [0, -CABLE.aside * by] : [CABLE.aside * by, 0]
        for (let k = i && out.length ? 1 : 0; k <= n; k++) out.push([(a.x + dx * k / n) / 1000 + to[0], CABLE.high, (a.y + dy * k / n) / 1000 + to[1]])
    })
    return out
}
/** Poles with a cable between them, that hangs down a little */
export function wireGeometry(wire: Wire, side = 0): BufferGeometry {
    const points = alongWire(wire, side), out: Part[] = []
    points.forEach(([x, y, z], i) => {
        out.push(tube(0.07, 0.1, y + 0.35, '#7a5636', x, (y + 0.35) / 2, z, undefined, 7), box(0.75, 0.09, 0.09, '#5f3c20', x, y, z, [0, i % 2 ? 0 : Math.PI / 4, 0]), ball(0.09, COLORS[side][0], x, y + 0.12, z))
        const next = points[i + 1]
        if (!next) return
        const at = (k: number): V3 => [x + (next[0] - x) * k, y + 0.14 - Math.sin(k * Math.PI) * 0.45, z + (next[2] - z) * k]
        for (let k = 0; k < 6; k++) out.push(limb(at(k / 6), at((k + 1) / 6), 0.035, '#22292c'))
    })
    return merge(out)
}

// ── the office ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** How high its floor is */
export const FLOOR = 0.06
/** The floor, two low walls, and what things lie on: from its corner at the back, on the left */
export function officeGeometry(side = 0): BufferGeometry {
    const w = OFFICE.w / 1000, d = OFFICE.h / 1000, at = (p: Point) => [(p.x - OFFICE.x) / 1000, (p.y - OFFICE.y) / 1000], wall = '#f3ead6', [cap, dark] = COLORS[side], [sx, sz] = at({x: DISKS.x + DISKS.w / 2, y: DISKS.y + DISKS.h / 2}), sw = DISKS.w / 1000, sd = DISKS.h / 1000
    const tiles: Part[] = []
    for (let x = 0; x < w; x++) for (let z = 0; z < Math.ceil(d); z++) {
        const long = Math.min(1, d - z)
        tiles.push(box(0.97, FLOOR, long - 0.03, (x + z) % 2 ? '#dcd7ca' : '#d3cdbe', x + 0.5, 0, z + long / 2))
    }
    const pallet = (p: Point, color: string) => {
        const [x, z] = at(p)
        return [box(1.36, 0.1, 1.1, color, x, FLOOR, z), ...[-1, 0, 1].map(i => box(1.36, 0.03, 0.26, '#d3a062', x, FLOOR + 0.1, z + i * 0.37))]
    }
    return merge([
        box(w + 0.3, FLOOR - 0.02, d + 0.3, '#b5ad9b', w / 2, 0, d / 2), ...tiles,
        box(w, 1.15, 0.2, wall, w / 2, 0, 0.1), box(0.2, 1.15, 7.5, wall, 0.1, 0, 3.75), box(w + 0.1, 0.1, 0.32, cap, w / 2, 1.15, 0.1), box(0.32, 0.1, 7.6, cap, 0.1, 1.15, 3.75),
        ...IN.slice(0, ROW.parts).flatMap(p => pallet(p, '#a9713c')), ...OUT.slice(0, ROW.done).flatMap(p => pallet(p, dark)),
        // a shelf for disks
        box(sw, 0.08, sd, '#c98f52', sx, 0.8, sz), box(sw, 0.06, sd, '#c98f52', sx, 0.35, sz), ...[-1, 1].map(i => box(0.08, 0.9, sd, '#8a5a33', sx + i * (sw / 2 - 0.04), 0, sz)),
        // its sign on the wall at the back
        ...[-1, 1].map(i => box(0.14, 2.3, 0.14, '#8a5a33', w / 2 + i * 1.9, 0, 0.1)), box(4.5, 1, 0.12, '#fffdf5', w / 2, 2.0, 0.1), ...words('OFFICE', 0.135, cap, 2.17, 0.18).map(p => ({...p, geometry: p.geometry.translate(w / 2, 0, 0)})),
    ])
}
/** One of the tables in the office */
export function benchGeometry(): BufferGeometry {
    const w = TABLE.w / 1000, d = TABLE.h / 1000
    return merge([box(w, 0.12, d, '#c98f52', 0, 0.9, 0), ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.14, 0.9, 0.14, '#8a5a33', x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12)))), box(w - 0.2, 0.08, d - 0.2, '#a9713c', 0, 0.3, 0)])
}

// ── a television, and the computer it becomes ────────────────────────────────────────────────────────────────────────

/** Things are looked at from +z */
export const tvGeometry = () => merge([
    box(1.15, 0.85, 0.75, '#8a5a33', 0, 0.1), box(0.76, 0.62, 0.05, '#d8c8a4', -0.13, 0.22, 0.37), box(0.64, 0.5, 0.05, '#5b6f6c', -0.13, 0.28, 0.39),
    tube(0.08, 0.08, 0.06, '#efe4c8', 0.42, 0.72, 0.4, [Math.PI / 2, 0, 0]), tube(0.08, 0.08, 0.06, '#efe4c8', 0.42, 0.5, 0.4, [Math.PI / 2, 0, 0]), box(0.18, 0.16, 0.03, '#5f3c20', 0.42, 0.2, 0.38),
    limb([0, 0.95, 0], [-0.4, 1.55, -0.05], 0.025, '#5a6468'), limb([0, 0.95, 0], [0.4, 1.55, -0.05], 0.025, '#5a6468'), ...[-1, 1].map(x => box(0.1, 0.1, 0.5, '#5f3c20', x * 0.4)),
])
/** Each piece where it sits in the finished computer */
const PIECE: Record<typeof PIECES[number], () => Part[]> = {
    board: () => [box(1, 0.06, 0.72, '#1f7a4e', 0, 0.02), box(0.24, 0.07, 0.24, '#22292c', -0.2, 0.08, 0.12), box(0.3, 0.06, 0.12, '#22292c', 0.25, 0.08, 0.2), box(0.12, 0.05, 0.3, '#ffcf1a', 0.38, 0.08, -0.1)],
    power: () => [box(0.42, 0.42, 0.34, '#a9b1b3', 0.27, 0.09, -0.16), tube(0.12, 0.12, 0.36, '#d9793a', 0.27, 0.6, -0.16)],
    screen: () => [box(0.8, 0.6, 0.12, '#5b6f6c', 0, 0.26, 0.3), box(0.5, 0.42, 0.24, '#7d8f8c', -0.1, 0.34, 0.14), tube(0.09, 0.16, 0.3, '#7d8f8c', -0.1, 0.55, -0.08, [-Math.PI / 2, 0, 0])],
    // around the others: the screen looks out of it
    case: () => [
        box(1.14, 0.1, 0.84, '#e3d9bd', 0, 0.98, 0), box(1.14, 0.98, 0.06, '#d6cbab', 0, 0, -0.39), box(0.06, 0.98, 0.84, '#e3d9bd', -0.54, 0, 0), box(0.06, 0.98, 0.84, '#d6cbab', 0.54, 0, 0),
        box(1.14, 0.24, 0.1, '#efe6cd', 0, 0, 0.39), box(1.14, 0.14, 0.1, '#efe6cd', 0, 0.86, 0.39), box(0.2, 0.7, 0.1, '#efe6cd', -0.47, 0.2, 0.39), box(0.2, 0.7, 0.1, '#efe6cd', 0.47, 0.2, 0.39),
        ...[-3, -2, -1, 0, 1].map(i => box(0.06, 0.1, 0.04, i % 2 ? '#c43a2c' : '#33434d', i * 0.13 - 0.05, 0.07, 0.46)), box(0.09, 0.09, 0.04, '#2b3236', 0.42, 0.07, 0.46),
    ],
}
export const pieceGeometry = (piece: typeof PIECES[number]) => merge(PIECE[piece]())
/** The lines on a screen that is on */
export const glowGeometry = () => merge([box(0.76, 0.58, 0.02, '#0d3a22', 0, 0.27, 0.4), box(0.5, 0.06, 0.02, '#7dffa8', -0.06, 0.7, 0.42), box(0.34, 0.06, 0.02, '#7dffa8', -0.14, 0.57, 0.42), box(0.42, 0.06, 0.02, '#7dffa8', -0.1, 0.44, 0.42)])
export const tuftGeometry = () => merge([-0.12, 0.02, 0.15].map((x, i) => part(new ConeGeometry(0.07, 0.42 + i % 2 * 0.16, 4), i === 1 ? '#7d9a45' : '#8aa84e', [x, 0.2, i % 2 * 0.08], [0, 0, -x * 1.8])))
export const flowerGeometry = () => merge([tube(0.02, 0.02, 0.32, '#7d9a45', 0, 0.16, 0, undefined, 5), ball(0.1, '#fffaf0', 0, 0.34, 0, [1, 0.6, 1]), ball(0.05, '#ffcf1a', 0, 0.39, 0)])

// ── the houses, and what is beside them ───────────────────────────────────────────────────────────────────────────────

const FLOOR_HIGH = 2.6, BASE = 0.5
/** The windows of each floor, from the middle of the building: at the front, or at its right */
const windowsOf = (kind: BuildingId, floor: number): {x: number, y: number, z: number, side: boolean}[] => {
    const {w, h: d} = BUILDINGS[kind]
    if (kind === 'house') return [...[0.4, 2.3].map(x => ({x, y: 1.08, z: d / 2, side: false})), ...[-1.1, 1.1].map(z => ({x: w / 2, y: 1.08, z, side: true}))]
    // the door is in the way on the ground floor
    return [...[-3.2, -1.1, 1.1, 3.2].slice(floor ? 0 : 1).map(x => ({x, y: BASE + floor * FLOOR_HIGH + 0.9, z: d / 2, side: false})), ...[-1.6, 1.6].map(z => ({x: w / 2, y: BASE + floor * FLOOR_HIGH + 0.9, z, side: true}))]
}
/** A building from its middle, in one of the colours, with room for so many tables before it */
export function buildingGeometry(kind: BuildingId, paint: number, tables: number, owner = 0): BufferGeometry {
    const {w, h: d, floors} = BUILDINGS[kind], [roof, dark, door] = kind === 'quarters' ? [...COLORS[owner], '#e0a02e'] : paintOf(paint), frame = '#fffdf5', wide = Math.max(w + 1.2, tables ? 3.4 + tables * 3.7 : 0), slab = box(wide, FLOOR, 2.9, '#dccfb0', (wide - w) / 2 - 0.2, 0, d / 2 + 1.35)
    const panes = Array.from({length: floors}, (_, f) => windowsOf(kind, f)).flat().flatMap(({x, y, z, side}) => side ?
        [box(0.08, 1.15, 1.2, frame, x + 0.01, y - 0.13, z), box(0.08, 0.9, 0.96, '#3d5f68', x + 0.03, y, z)] :
        [box(1.3, 1.15, 0.08, frame, x, y - 0.13, z + 0.01), box(1.06, 0.9, 0.08, '#3d5f68', x, y, z + 0.03), box(0.07, 0.9, 0.1, frame, x, y, z + 0.04), box(1.4, 0.1, 0.22, dark, x, y - 0.23, z + 0.1)])
    const at = -w / 2 + 1.3, entry = [box(1.2, 2.1, 0.08, frame, at, 0, d / 2 + 0.01), box(0.98, 1.98, 0.08, door, at, 0, d / 2 + 0.03), ball(0.07, '#ffcf1a', at + 0.35, 1, d / 2 + 0.1)]
    if (kind === 'block') {
        const high = BASE + floors * FLOOR_HIGH, wall = ['#ecd9bd', '#e5c9b4', '#d8d6c6', '#dfd0c8'][paint % 4]
        return merge([
            slab, box(w, high, d, wall), box(w + 0.12, BASE, d + 0.12, '#b8ae9a'), ...panes, ...entry, box(1.7, 0.12, 1, roof, at, 2.35, d / 2 + 0.5),
            // a band under each floor, and balconies
            ...Array.from({length: floors - 1}, (_, f) => box(w + 0.1, 0.14, d + 0.1, dark, 0, BASE + (f + 1) * FLOOR_HIGH - 0.02, 0)),
            ...Array.from({length: floors - 1}, (_, f) => f + 1).flatMap(f => [box(2.6, 0.12, 0.95, '#cfc6b2', 2.15, BASE + f * FLOOR_HIGH - 0.05, d / 2 + 0.5), box(2.6, 0.62, 0.07, roof, 2.15, BASE + f * FLOOR_HIGH + 0.05, d / 2 + 0.95), ...[-1, 1].map(k => box(0.07, 0.62, 0.9, roof, 2.15 + k * 1.27, BASE + f * FLOOR_HIGH + 0.05, d / 2 + 0.5))]),
            // a flat roof with an edge, a way up, and a water tank
            box(w + 0.4, 0.22, d + 0.4, dark, 0, high), box(w - 0.1, 0.06, d - 0.1, '#a49b8b', 0, high + 0.21), ...[-1, 1].map(k => box(w + 0.4, 0.3, 0.16, roof, 0, high + 0.2, k * (d / 2 + 0.12))), ...[-1, 1].map(k => box(0.16, 0.3, d + 0.4, roof, k * (w / 2 + 0.12), high + 0.2, 0)),
            box(2, 1.5, 1.8, wall, -2.4, high + 0.2, -1), box(2.2, 0.12, 2, dark, -2.4, high + 1.7, -1), tube(0.75, 0.75, 1.2, '#8a5a33', 2.4, high + 1.35, -0.9, undefined, 14), part(new ConeGeometry(0.85, 0.5, 14), dark, [2.4, high + 2.2, -0.9]), ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.1, 0.6, 0.1, '#5f3c20', 2.4 + x * 0.45, high + 0.2, -0.9 + z * 0.45))),
        ])
    }
    const high = 2.7, rise = 1.7, over = 0.4, half = d / 2 + over, slope = Math.atan2(rise, half), long = Math.hypot(half, rise), wall = '#f3ead6'
    return merge([
        slab, box(w, high, d, wall), box(w + 0.1, 0.25, d + 0.1, '#cfc6b2'), ...panes, ...entry,
        ...[-1, 1].map(side => part(new BoxGeometry(w + over * 2, 0.18, long + 0.08), side > 0 ? roof : dark, [0, high + rise / 2 - over * 0.25, side * half / 2], [side * slope, 0, 0])),
        ...Array.from({length: 12}, (_, i) => box(w - 0.02, rise / 12 + 0.01, d * (1 - (i + 0.5) / 12) - 0.1, wall, 0, high - 0.02 + i * rise / 12 * 0.93)),
        box(0.7, 1.7, 0.7, '#b0583f', 1.6, high + 0.5, -0.9), box(0.84, 0.16, 0.84, '#8f4631', 1.6, high + 2.2, -0.9),
    ])
}
/** Light in the windows of one floor */
export const windowsGeometry = (kind: BuildingId, floor: number) => merge(windowsOf(kind, floor).map(({x, y, z, side}) => side ? box(0.02, 0.86, 0.92, '#ffd977', x + 0.075, y + 0.02, z) : box(1.02, 0.86, 0.02, '#ffd977', x, y + 0.02, z + 0.085)))
export const treeGeometry = () => merge([tube(0.16, 0.26, 1.7, '#7a5636', 0, 0.85, 0, undefined, 7), part(new SphereGeometry(1.3, 9, 7), '#6d9c48', [0, 2.5, 0], undefined, [1, 0.85, 1]), part(new SphereGeometry(0.85, 8, 6), '#7aab52', [-0.75, 2.2, 0.55]), part(new SphereGeometry(0.9, 8, 6), '#5f8c3e', [0.7, 2.6, -0.35]), part(new SphereGeometry(0.7, 8, 6), '#78a850', [0.3, 3.1, 0.3])])
export const lampGeometry = () => merge([box(0.05, 0.42, 0.05, '#fff1b8'), ball(0.13, '#fff1b8', 0, 0.48, 0)])
const chair = (x: number, side: number) => [
    box(0.62, 0.08, 0.62, '#8a5a33', x, 0.42, 0), box(0.08, 0.75, 0.62, '#8a5a33', x + side * 0.3, 0.42, 0), ...[-1, 1].flatMap(i => [-1, 1].map(z => box(0.07, 0.42, 0.07, '#6f4526', x + i * 0.26, 0, z * 0.26))),
]
/** The table, and what stays beside it whatever happens */
export function tableGeometry(trade: TradeId): BufferGeometry {
    const w = HOMES[0].table.w / 1000, d = HOMES[0].table.h / 1000, table = [box(w, 0.1, d, '#c98f52', 0, 0.82, 0), ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.1, 0.82, 0.1, '#8a5a33', x * (w / 2 - 0.08), 0, z * (d / 2 - 0.08))))]
    if (trade === 'writer') return merge([
        // pages that went wrong
        ...table, ...chair(1.15, 1), ...[[1, 1], [1.35, 1.3], [1.6, 0.9], [1.05, 1.45], [1.9, 1.25], [0.85, 0.75]].map(([x, z], i) => part(new SphereGeometry(0.12, 5, 4), i % 2 ? '#fffdf5' : '#ece7d8', [x, 0.12, z], [i, i * 2, 0])),
        box(0.36, 0.1, 0.46, '#fffdf5', -0.1, 0.92, 0.47),
    ])
    // a stand under a cloth, and the tree the apples are from
    if (trade === 'grower') return merge([
        ...table, box(w + 0.06, 0.7, d + 0.06, '#f3ead6', 0, 0.2, 0), ...[-2, 0, 2].map(i => box(w + 0.1, 0.7, 0.24, '#c43a2c', 0, 0.2, i * 0.28)), box(w + 0.12, 0.05, d + 0.12, '#c98f52', 0, 0.9, 0),
        tube(0.16, 0.24, 1.5, '#7a5636', 2.5, 0.75, 0.3), ball(1.05, '#6d9c48', 2.5, 2.2, 0.3), ball(0.75, '#7aab52', 2.0, 1.9, 0.75), ball(0.7, '#5f8c3e', 3.05, 2.5, 0.05),
        ...[[1.75, 1.7, 1.42], [2.2, 2.35, 1.32], [2.75, 1.9, 1.3], [3.3, 2.2, 0.85], [2.6, 2.8, 1.05], [1.6, 2.2, 1.2]].map(([x, y, z]) => ball(0.13, '#c4372a', x, y, z)),
    ])
    // a chair for somebody to play with, and nobody in it
    // a stand with a cloth, for who runs a place
    if (trade === 'cinema' || trade === 'cafe') return merge([...table, box(w + 0.06, 0.7, d + 0.06, trade === 'cafe' ? '#fffdf5' : '#7d2f4a', 0, 0.2, 0), box(w + 0.12, 0.05, d + 0.12, '#c98f52', 0, 0.9, 0), ...[-1, 1].map(z => box(0.07, 2.2, 0.07, '#8a5a33', -w / 2 + 0.1, 0, z * d / 2)), ...[-2, -1, 0, 1, 2].map(k => box(1.5, 0.05, 0.36, k % 2 ? '#fffdf5' : trade === 'cafe' ? '#4f8f6b' : '#d8567a', 0.1, 2.2, k * 0.36, [0, 0, -0.12]))])
    if (trade === 'puzzler') return merge([...table, ...chair(1.15, 1), ...chair(-1.15, -1)])
    if (trade !== 'mapper') return merge([...table, ...chair(1.15, 1)])
    return merge([
        ...table, ...chair(1.15, 1), ...[-1, 0, 1].map(i => limb([2.7, 1.3, 0.5], [2.7 + Math.sin(i * 2.1) * 0.6, 0, 0.5 + Math.cos(i * 2.1) * 0.6], 0.045, '#8a5a33')),
        limb([2.35, 1.05, 0.75], [3.15, 1.95, 0.1], 0.16, '#f4f1e6'), limb([3.1, 1.9, 0.14], [3.3, 2.12, -0.02], 0.2, '#c9a227'), limb([2.2, 0.88, 0.87], [2.4, 1.1, 0.71], 0.08, '#c9a227'),
    ])
}
/** What a computer takes the place of, looked at from +z */
export function workGeometry(trade: TradeId): BufferGeometry {
    if (trade === 'puzzler') return merge([
        box(0.76, 0.06, 0.76, '#5f3c20'), ...Array.from({length: 64}, (_, i) => i).filter(i => (i + (i >> 3)) % 2).map(i => box(0.085, 0.02, 0.085, '#efe4c8', (i % 8 - 3.5) * 0.085, 0.055, ((i >> 3) - 3.5) * 0.085)),
        ...[[-3, 3], [-1, 2], [1, 3], [2, 1], [3, 3]].map(([x, z]) => tube(0.02, 0.04, 0.16, '#fffdf5', (x + 0.5) * 0.085, 0.14, (z + 0.5) * 0.085, undefined, 8)),
        ...[[-3, -4], [-2, -2], [0, -4], [1, -3], [3, -4]].map(([x, z]) => tube(0.02, 0.04, 0.16, '#22292c', (x + 0.5) * 0.085, 0.14, (z + 0.5) * 0.085, undefined, 8)),
    ])
    if (trade === 'mapper') return merge([box(0.5, 0.02, 0.66, '#fffdf5', -0.32, 0, 0.05, [0, 0.2, 0]), box(0.5, 0.02, 0.66, '#f3ead6', 0.3, 0.01, 0, [0, -0.15, 0]), box(0.34, 0.16, 0.4, '#fffdf5', 0.05, 0, -0.3), ...[0, 1, 2, 3, 4].map(i => box(0.34, 0.01, 0.03, '#40586b', 0.3, 0.032, -0.2 + i * 0.1, [0, -0.15, 0]))])
    // scraps of paper
    // rolls of tickets, or a plate
    if (trade === 'cinema') return merge([tube(0.13, 0.13, 0.12, '#d8567a', -0.15, 0.06, 0), tube(0.13, 0.13, 0.12, '#ffcf1a', 0.18, 0.06, 0.05), box(0.3, 0.02, 0.1, '#fffdf5', 0.05, 0, 0.25)])
    if (trade === 'cafe') return merge([tube(0.24, 0.2, 0.03, '#fffdf5', 0, 0.015, 0), tube(0.1, 0.08, 0.16, '#fffdf5', 0.34, 0.08, 0.1)])
    if (trade === 'grower' || trade === 'none') return merge([[-0.3, 0.05, 0.4], [0, -0.2, -0.3], [0.25, 0.1, 0.8], [-0.05, 0.2, 1.4]].map(([x, z, a], i) => box(0.2, 0.012, 0.16, i % 2 ? '#fffdf5' : '#efe4c8', x, 0.02 + i * 0.004, z, [0, a, 0])))
    return typewriterGeometry()
}
/** Words of little blocks: five rows of three */
const LETTERS: Record<string, string> = {I: '111010010010111', J: '001001001101010', B: '110101110101110', C: '011100100100011', D: '110101101101110', F: '111100110100100', O: '010101101101010', R: '110101110101101', S: '011100010001110', A: '010101111101101', L: '100100100100111', T: '111010010010010', W: '101101111111101', N: '101111111111101', E: '111100110100111'}
const words = (text: string, k: number, color: string, y: number, z: number): Part[] => [...text].flatMap((l, i) => [...LETTERS[l] ?? ''].flatMap((on, n) =>
    on === '1' ? [box(k * 0.98, k * 0.98, 0.06, color, (i * 4 + n % 3 - (text.length * 4 - 1) / 2 + 0.5) * k, y + (4 - Math.floor(n / 3)) * k, z)] : []))
const PLANK = '#d3a062', POST = '#8a5a33'
/** The stand, in the order you build it */
export const STAND_TOP = 0.95
export const standGeometries = (side = 0): BufferGeometry[] => {
    const [paint] = COLORS[side], w = STAND.w / 1000, d = STAND.h / 1000
    return [
        [-1, 0, 1].flatMap(x => [-1, 1].map(z => box(0.14, STAND_TOP - 0.1, 0.14, POST, x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12)))),
        [-1, 0, 1].map(i => box(w, 0.1, d / 3 - 0.02, i ? PLANK : '#c99250', 0, STAND_TOP - 0.1, i * d / 3)),
        [-1, 1].map(x => box(0.13, 2.45, 0.13, POST, x * (w / 2 - 0.35), STAND_TOP, -d / 2 + 0.1)),
        [box(w + 0.5, 1.05, 0.1, '#fffdf5', 0, 2.5, -d / 2 + 0.2), box(w + 0.6, 0.14, 0.12, paint, 0, 3.52, -d / 2 + 0.2), box(w + 0.6, 0.14, 0.12, paint, 0, 2.38, -d / 2 + 0.2), box(w - 0.1, 0.34, 0.05, paint, 0, STAND_TOP - 0.42, d / 2 - 0.02)],
        words('FOR SALE', 0.14, '#c43a2c', 2.68, -d / 2 + 0.27),
    ].map(merge)
}
/** On its sign while nobody is there */
export const closedGeometry = () => merge(words('CLOSED', 0.14, '#56665f', 2.68, -STAND.h / 2000 + 0.27))
/** Planks against the side of the garage */
export const woodGeometry = () => merge([0, 1, 2, 3, 4, 5].map(i => part(new BoxGeometry(0.1, 2.2 + i % 3 * 0.15, 0.3), i % 2 ? PLANK : '#c99250', [0.1 - i % 2 * 0.1, 1.02, -0.95 + i * 0.36], [0, 0, 0.32])))
export const planksGeometry = () => merge([0, 1, 2, 3, 4].map(i => box(2.3 - i % 2 * 0.2, 0.09, 0.28, i % 2 ? '#c99250' : PLANK, i % 2 * 0.06, (i >> 1) * 0.1, (i % 2 - 0.5) * 0.3)))
/** The ground of the scrap heap, and what nobody can use */
export const heapGeometry = () => merge([
    part(new CylinderGeometry(1.75, 1.95, 0.08, 18), '#b09a6c', [0, 0.04, 0], undefined, [1, 1, 0.8]), part(new TorusGeometry(0.36, 0.15, 7, 16), '#2b3236', [-1.15, 0.2, 0.75], [Math.PI / 2, 0, 0]), part(new TorusGeometry(0.36, 0.15, 7, 16), '#33383f', [-1.05, 0.42, 0.7], [Math.PI / 2 - 0.2, 0, 0]),
    box(0.6, 0.45, 0.45, '#8f9a94', 1.2, 0.05, 0.7, [0, 0.5, 0.15]), box(0.5, 0.3, 0.35, '#a86f3c', 0.6, 0.05, 1.05, [0, -0.3, 0]), box(0.9, 0.05, 0.5, '#7d8f8c', 0.1, 0.09, 1.1, [0.1, 0.2, 0]),
    limb([1.3, 0.1, -0.6], [0.7, 1.5, -0.9], 0.05, '#5a6468'), limb([-1.4, 0.1, -0.3], [-0.6, 0.9, -1], 0.05, '#8a5a33'),
])
/** One of a thing, as it lies about or is carried. What has no model of its own is a box in its colour */
export const thingGeometry = (what: ResourceId, color = '#a9b1b3'): BufferGeometry => {
    if (what === 'tv') return tvGeometry()
    if (what === 'wood') return planksGeometry()
    if (what === 'cash') return coinsGeometry()
    if (what === 'apples') return bagGeometry()
    if (what === 'book') return merge([box(0.36, 0.11, 0.46, '#fffdf5', 0.01, 0.015), box(0.4, 0.03, 0.5, '#c43a2c'), box(0.4, 0.03, 0.5, '#c43a2c', 0, 0.115), box(0.03, 0.14, 0.5, '#a02c20', -0.19), box(0.22, 0.01, 0.1, '#ffcf1a', 0.02, 0.146, -0.08)])
    // a sheet with a little board on it
    if (what === 'puzzles') return merge([box(0.42, 0.07, 0.5, '#fffdf5'), box(0.3, 0.01, 0.3, '#5a6fc0', 0, 0.07, 0.04), ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => box(0.07, 0.012, 0.07, '#fffdf5', (i % 4 - 1.5) * 0.075, 0.071, (i % 2 + (i >> 2) * 2 - 1.5) * 0.075 + 0.04))])
    // a rolled map of the sky
    if (what === 'map') return merge([tube(0.085, 0.085, 0.62, '#2f3f7c', 0, 0.09, 0, [0, 0, Math.PI / 2]), tube(0.09, 0.09, 0.07, '#ffcf1a', 0, 0.09, 0, [0, 0, Math.PI / 2]), tube(0.06, 0.06, 0.63, '#fffdf5', 0, 0.09, 0, [0, 0, Math.PI / 2])])
    if (what === 'cable') return merge([0, 1, 2].map(i => part(new TorusGeometry(0.3, 0.075, 7, 18), i % 2 ? '#22292c' : '#33434d', [0, 0.08 + i * 0.13, 0], [Math.PI / 2, 0, 0])))
    // a flat case, a colour screen with a window on it, a keyboard and a mouse
    if (what === 'desktop') return merge([
        box(0.86, 0.17, 0.62, '#d8d2c0', 0, 0, -0.1), box(0.3, 0.03, 0.02, '#8d8776', 0.2, 0.08, 0.21), box(0.74, 0.62, 0.52, '#e8e3d4', 0, 0.18, -0.12), box(0.6, 0.46, 0.02, '#2f6fb3', 0, 0.27, 0.14),
        box(0.36, 0.28, 0.02, '#fffdf5', -0.06, 0.34, 0.152), box(0.36, 0.06, 0.02, '#1f3f7c', -0.06, 0.58, 0.156), box(0.22, 0.03, 0.02, '#8a939c', -0.1, 0.5, 0.158), box(0.26, 0.03, 0.02, '#8a939c', -0.08, 0.43, 0.158), box(0.6, 0.035, 0.02, '#c9c4b4', 0, 0.27, 0.156),
        box(0.66, 0.05, 0.22, '#d8d2c0', -0.06, 0, 0.42), ...[0, 1, 2].map(i => box(0.58, 0.02, 0.045, '#fffdf5', -0.06, 0.05, 0.36 + i * 0.06)), box(0.1, 0.05, 0.15, '#fffdf5', 0.4, 0, 0.42),
    ])
    if (what === 'ticket') return merge([box(0.34, 0.02, 0.17, '#d8567a'), box(0.2, 0.022, 0.1, '#fffdf5', 0.02, 0.002)])
    if (what === 'cake') return merge([tube(0.17, 0.14, 0.02, '#fffdf5', 0, 0.01, 0), box(0.2, 0.11, 0.13, '#e9c98a', 0, 0.02), box(0.21, 0.04, 0.14, '#d8567a', 0, 0.11), ball(0.03, '#c4372a', 0, 0.17, 0)])
    // a sheet on a stick
    if (what === 'post') return merge([box(0.09, 1.7, 0.09, POST), box(0.95, 0.72, 0.05, '#fffdf5', 0, 0.98, 0.07), box(0.95, 0.12, 0.055, '#e08a2c', 0, 1.6, 0.07), ...words('JOB', 0.062, '#33434d', 1.2, 0.11)])
    // a disk in its paper sleeve, leaning back
    if (isA(what, 'programs')) return merge([box(0.36, 0.36, 0.02, '#22292c', 0, 0.07, 0, [-0.16, 0, 0]), box(0.38, 0.26, 0.035, color, 0, 0, 0.012, [-0.16, 0, 0]), box(0.24, 0.1, 0.01, '#fffdf5', 0, 0.09, 0.022, [-0.16, 0, 0])])
    return merge([box(0.5, 0.4, 0.45, color), box(0.52, 0.06, 0.12, '#fffdf5', 0, 0.36)])
}
/** The box beside a table where finished pieces lie */
export const crateGeometry = () => merge([box(1.16, 0.42, 0.56, '#c99250'), ...[0.04, 0.24].map(y => box(1.2, 0.13, 0.6, PLANK, 0, y)), box(1.24, 0.05, 0.64, '#8a5a33', 0, 0.42)])
const bench = (x: number, z: number, turn: number): Part[] => [
    box(1.2, 0.09, 0.42, '#b9804a', 0, 0.42), box(1.2, 0.4, 0.07, '#b9804a', 0, 0.6, -0.2), ...[-0.48, 0.48].map(i => box(0.09, 0.42, 0.38, '#5a6468', i)),
].map(p => ({...p, geometry: p.geometry.rotateY(turn).translate(x, 0, z)}))
const bush = (x: number, z: number, r: number, color: string) => ball(r, color, x, r * 0.6, z, [1, 0.85, 1])
/** Under the open sky: a screen, and three rows of chairs */
function cinemaGeometry(g: Garden): BufferGeometry {
    const w = g.w / 1000, d = g.h / 1000, at = (p: Point) => [(p.x - g.x) / 1000 - w / 2, (p.y - g.y) / 1000 - d / 2], out: Part[] = [box(w, 0.04, d, '#a98f86')], [sx, sz] = at({x: g.middle.x + g.middle.w / 2, y: g.middle.y + g.middle.h / 2}), high = 3.4, wide = 6.6
    out.push(...[-1, 1].map(k => box(0.22, 4.7, 0.22, '#5f3c20', sx + k * (wide / 2 + 0.2), 0, sz)), box(wide + 0.4, high + 0.4, 0.16, '#33262c', sx, 1.1, sz), box(wide, high, 0.06, '#fffdf5', sx, 1.3, sz + 0.09))
    // the film: a house, a hill and the sun
    out.push(box(wide - 0.2, 1.1, 0.03, '#8aa84e', sx, 1.35, sz + 0.13), part(new CircleGeometry(0.55, 24), '#ffcf1a', [sx + 1.9, 3.8, sz + 0.14]), box(1.3, 1, 0.03, '#d9593c', sx - 1.2, 2.2, sz + 0.15), box(0.4, 0.6, 0.03, '#33262c', sx - 1.2, 2.2, sz + 0.17))
    for (const b of g.benches) {
        const [x, z] = at(b)
        out.push(box(0.75, 0.09, 0.6, '#7d2f4a', x, 0.45, z + 0.5), box(0.75, 0.75, 0.09, '#94405c', x, 0.5, z + 0.82), ...[-1, 1].map(k => box(0.07, 0.45, 0.5, '#33262c', x + k * 0.33, 0, z + 0.5)))
    }
    for (const k of [-1, 1]) out.push(...[0, 1, 2, 3].map(i => bush(k * (w / 2 - 0.3), -d / 2 + 3 + i * 1.6, 0.42, i % 2 ? '#5f8c3e' : '#6d9c48')))
    return merge(out)
}
/** Four tables under parasols, with two chairs each */
function cafeGeometry(g: Garden): BufferGeometry {
    const w = g.w / 1000, d = g.h / 1000, out: Part[] = [box(w, 0.04, d, '#d9c39a'), ...Array.from({length: 7}, (_, i) => box(w - 0.3, 0.045, 0.06, '#c4ab7c', 0, 0, (i - 3) * 1.25))]
    for (let i = 0; i < g.benches.length; i += 2) {
        const a = g.benches[i], b = g.benches[i + 1], x = ((a.x + b.x) / 2 - g.x) / 1000 - w / 2, z = (a.y - g.y) / 1000 - d / 2, stripe = i % 4 ? '#4f8f6b' : '#d8567a'
        out.push(tube(0.55, 0.55, 0.06, '#fffdf5', x, 0.82, z, undefined, 20), tube(0.05, 0.05, 2.7, '#8a5a33', x, 1.35, z), part(new ConeGeometry(1.45, 0.55, 8), stripe, [x, 2.75, z]), ball(0.07, '#fffdf5', x, 3.05, z))
        for (const [p, k] of [[a, -1], [b, 1]] as const) {
            const cx = (p.x - g.x) / 1000 - w / 2 + k * 0.45
            out.push(box(0.5, 0.07, 0.5, '#8a5a33', cx, 0.46, z), box(0.07, 0.6, 0.5, '#a9713c', cx + k * 0.24, 0.5, z), ...[-1, 1].flatMap(u => [-1, 1].map(v => box(0.06, 0.46, 0.06, '#5f3c20', cx + u * 0.2, 0, z + v * 0.2))))
        }
    }
    for (const x of [-1, 1]) out.push(...[-1, 1].map(z => bush(x * (w / 2 - 0.4), z * (d / 2 - 0.4), 0.45, '#5f8c3e')))
    return merge(out)
}
/** A garden, from its middle: a hedge with a way in on each side, benches, and a pond or flowers. The first has the pond */
export function gardenGeometry(i: number): BufferGeometry {
    const g = GARDENS[i]
    if (g.what === 'cinema') return cinemaGeometry(g)
    if (g.what === 'cafe') return cafeGeometry(g)
    const w = g.w / 1000, d = g.h / 1000, mw = g.middle.w / 2000, md = g.middle.h / 2000, out: Part[] = [], colors = ['#f0502f', '#ffcf1a', '#fffaf0', '#c45fb0']
    out.push(box(w, 0.03, d, '#b9cc74'), part(new CylinderGeometry(1, 1, 0.03, 36), '#dfcf9d', [0, 0.03, 0], undefined, [mw + 1, 1, md + 1]))
    for (const s of [-1, 1]) for (let x = -w / 2; x <= w / 2; x += 0.55) if (Math.abs(x) > 1.1) out.push(bush(x, s * d / 2, 0.36, x * 7 % 2 > 1 ? '#5f8c3e' : '#6d9c48'))
    for (const s of [-1, 1]) for (let z = -d / 2 + 0.5; z < d / 2 - 0.3; z += 0.55) if (Math.abs(z) > 1.1) out.push(bush(s * w / 2, z, 0.36, z * 7 % 2 > 1 ? '#6d9c48' : '#5f8c3e'))
    if (g.what === 'pond') {
        out.push(part(new CylinderGeometry(1, 1.04, 0.16, 32), '#cfc6b2', [0, 0.08, 0], undefined, [mw + 0.1, 1, md + 0.1]), part(new CylinderGeometry(1, 1, 0.02, 32), '#5fb4cf', [0, 0.165, 0], undefined, [mw - 0.06, 1, md - 0.06]))
        for (const [x, z] of [[-0.6, 0.2], [0.5, -0.3], [0.2, 0.45]]) out.push(tube(0.2, 0.2, 0.02, '#6d9c48', x, 0.185, z), ball(0.07, '#fff0f5', x + 0.05, 0.22, z))
    } else {
        out.push(box(mw * 2, 0.24, md * 2, '#8a5a33'), box(mw * 2 - 0.16, 0.05, md * 2 - 0.16, '#5f4026', 0, 0.22))
        for (let k = 0; k < 60; k++) {
            const x = (k % 10 - 4.5) * 0.32, z = ((k / 10 | 0) - 2.5) * 0.36
            out.push(tube(0.02, 0.02, 0.3, '#5f8c3e', x, 0.4, z, undefined, 5), ball(0.11, colors[(k / 10 | 0) % 4], x, 0.56 + k % 3 * 0.04, z))
        }
    }
    for (const b of g.benches) {
        const x = (b.x - g.x) / 1000 - w / 2, z = (b.y - g.y) / 1000 - d / 2, turn = Math.atan2(b.looks.x, b.looks.y)
        out.push(...bench(x - Math.sin(turn) * 0.5, z - Math.cos(turn) * 0.5, turn))
    }
    // a tree in a corner
    out.push(tube(0.13, 0.2, 1.3, '#7a5636', w / 2 - 0.9, 0.65, -d / 2 + 0.9), ball(0.85, '#6d9c48', w / 2 - 0.9, 1.9, -d / 2 + 0.9), ball(0.6, '#7aab52', w / 2 - 1.35, 1.65, -d / 2 + 1.25))
    return merge(out)
}
export const appleGeometry = () => merge([ball(0.1, '#c4372a', 0, 0.1, 0), box(0.02, 0.07, 0.02, '#5f3c20', 0, 0.18, 0)])
export const bagGeometry = () => merge([box(0.5, 0.5, 0.34, '#d9b98a'), ball(0.13, '#c4372a', -0.12, 0.54, 0.02), ball(0.13, '#c4372a', 0.12, 0.55, -0.03), ball(0.12, '#b8c94a', 0, 0.6, 0.06)])
/** Looked at from +z */
const typewriterGeometry = () => merge([
    box(0.62, 0.16, 0.56, '#33434d'), box(0.6, 0.2, 0.26, '#33434d', 0, 0.12, -0.14), tube(0.06, 0.06, 0.78, '#1c2022', 0, 0.38, -0.16, [0, 0, Math.PI / 2]), box(0.4, 0.42, 0.02, '#fffdf5', 0, 0.38, -0.2, [-0.15, 0, 0]),
    ...[0, 1, 2].flatMap(j => [-2, -1, 0, 1, 2].map(i => box(0.07, 0.03, 0.05, '#efe4c8', i * 0.1, 0.16, 0.04 + j * 0.08))),
])
export const coinsGeometry = () => merge([[-0.22, 0], [0.04, 0.1], [0.25, -0.05]].flatMap(([x, z], k) => Array.from({length: 2 + k % 2 * 2}, (_, i) => tube(0.17, 0.17, 0.07, i % 2 ? '#e0a818' : '#ffcf1a', x, 0.05 + i * 0.08, z, undefined, 16))))
/** A puff of smoke, and a bird with its wings in two parts */
export const puffGeometry = () => new SphereGeometry(0.42, 10, 8)
export const birdGeometry = () => merge([part(new ConeGeometry(0.07, 0.5, 6), '#39474d', [0, 0, 0], [Math.PI / 2, 0, 0])])
export const wingGeometry = () => merge([box(0.55, 0.02, 0.2, '#4b5a60', 0.28, 0, 0)])
