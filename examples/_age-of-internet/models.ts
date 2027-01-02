/** The people, the garage and the house with what is in and around them, from simple shapes: one geometry with vertex colours each */
import {
    BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry,
    TorusGeometry, Vector3,
} from 'threepipe'
import {BRIDGES, BuildingId, BUILDINGS, DOOR, FIRMS, GARAGE, Garden, GARDENS, HALL, HOMES, RACK_ROW, RACK_STEP, SightId, SIGHTS_THERE, OFFICE, officeAt, PIECES, Point, ResourceId, RIVERS, rowOf, STAND, TABLE, TradeId, Wire, STUFF, StuffId} from './sim.js'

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
export type Pose = 'stand' | 'walk' | 'carry' | 'work' | 'sit' | 'stuck'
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
/** Who begins alone: the home, and beside it the garage without a roof, see `officeGeometry`. From the middle of the home. It is as big as the garage of the others */
export function homeGeometry(side = 0): BufferGeometry {
    const [ROOF, ROOF_DARK] = COLORS[side], over = 0.45, half = D / 2 + over, slope = Math.atan2(RISE, half), long = Math.hypot(half, RISE), wall = '#f3ead6', front_ = D / 2
    const pane = (x: number) => [box(1.5, 1.25, 0.08, CREAM, x, 1.1, front_ + 0.01), box(1.25, 1, 0.08, '#3d5f68', x, 1.22, front_ + 0.03), box(0.07, 1, 0.1, CREAM, x, 1.22, front_ + 0.04), box(1.25, 0.07, 0.1, CREAM, x, 1.7, front_ + 0.04), box(1.6, 0.26, 0.3, '#8a5a33', x, 0.8, front_ + 0.16), ...[-0.5, -0.17, 0.17, 0.5].map((k, i) => ball(0.13, ['#d8567a', '#ffcf1a', '#d8567a', '#fffdf5'][i], x + k, 1.13, front_ + 0.18))]
    return merge([
        box(W, HIGH, D, wall), box(W + 0.1, 0.3, D + 0.1, '#b0583f'),
        ...[1, -1].map(k => part(new BoxGeometry(W + over * 2, 0.16, long + 0.08), k > 0 ? ROOF : ROOF_DARK, [0, HIGH + RISE / 2 - over * 0.25, k * half / 2], [k * slope, 0, 0])),
        ...[-1, 1].flatMap(k => Array.from({length: 8}, (_, i) => part(new BoxGeometry(0.07, 0.08, long), ROOF_DARK, [-W / 2 + (i + 0.5) * W / 8, HIGH + RISE / 2 - over * 0.25 + 0.1, k * half / 2], [k * slope, 0, 0]))),
        ...Array.from({length: 14}, (_, i) => box(W - 0.02, RISE / 14 + 0.01, D * (1 - (i + 0.5) / 14) - 0.1, wall, 0, HIGH - 0.02 + i * RISE / 14 * 0.93)),
        // a door with a step and a small roof, a light beside it, and two windows with flowers
        box(1.35, 2.25, 0.08, CREAM, doorX, 0, front_ + 0.01), box(1.1, 2.1, 0.08, '#c4472f', doorX, 0, front_ + 0.03), box(0.5, 0.5, 0.06, '#ffe9a3', doorX, 1.35, front_ + 0.06), ball(0.07, '#ffcf1a', doorX + 0.4, 1, front_ + 0.1), box(1.9, 0.14, 1.1, '#cfc6b2', doorX, 0, front_ + 0.6), box(2, 0.12, 1, ROOF, doorX, 2.5, front_ + 0.5),
        ...pane(-2.6), ...pane(-0.3),
        // a chimney, and a letter box at the way
        box(0.8, 1.9, 0.8, '#b0583f', -2.8, HIGH + 0.5, -1.2), box(0.95, 0.16, 0.95, '#8f4631', -2.8, HIGH + 2.4, -1.2), box(0.1, 1, 0.1, '#8a5a33', doorX - 1.9, 0, front_ + 2.2), box(0.34, 0.3, 0.55, COLORS[side][0], doorX - 1.9, 1, front_ + 2.2), box(0.04, 0.3, 0.16, '#c4372a', doorX - 1.7, 1.2, front_ + 2.1),
    ])
}
/** Light in its window */
export const garageLightGeometry = () => merge([-0.42, 0.42].map(x => box(0.76, 0.86, 0.02, '#ffd977', -2 + x, 1.39, D / 2 + 0.08)))

/** What is new on the roof in each age, from the middle of the garage: a mast with a dish */
export const ageGeometry = (age: number) => {
    const top = HIGH + RISE
    return merge(age === 1 ? [
        tube(0.07, 0.09, 2.6, '#5a6468', -2.4, top + 1, 0), limb([-3, top + 1.9, 0], [-1.8, top + 1.9, 0], 0.035, '#5a6468'), limb([-2.8, top + 1.5, 0], [-2, top + 1.5, 0], 0.035, '#5a6468'), part(new SphereGeometry(0.62, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), '#fffdf5', [-2.1, top + 0.85, 0.45], [2.1, 0, 0.2], [1, 0.7, 1]), ball(0.08, '#c43a2c', -2.4, top + 2.35, 0),
    ] : [box(0.01, 0.01, 0.01, '#fffdf5')])
}
/** And in the first office, from its corner at the back: a string of flags, and plants */
export function partyGeometry(level: number): BufferGeometry {
    const {office} = officeAt({x: 0, y: 0, level}), w = office.w / 1000, d = office.h / 1000
    const plant = (x: number, z: number) => [tube(0.26, 0.2, 0.42, '#b0583f', x, 0.27, z), ball(0.34, '#5f8c3e', x, 0.72, z), ball(0.24, '#7aab52', x + 0.14, 0.98, z + 0.05)]
    return merge([
        // flags along the back wall, in turn
        ...Array.from({length: 16}, (_, i) => part(new ConeGeometry(0.2, 0.42, 4), ['#ffcf1a', '#5a6fc0', '#d8567a', '#fffdf5'][i % 4], [0.8 + i * (w - 1.6) / 15, 1.62 - Math.sin(i / 15 * Math.PI * 3) ** 2 * 0.14, 0.1], [Math.PI, 0, 0], [1, 1, 0.2])), limb([0.4, 1.86, 0.1], [w - 0.4, 1.86, 0.1], 0.025, '#5a6468'),
        ...plant(0.7, Math.min(7.9, d - 1.6)), ...plant(w - 0.6, 4), ...plant(w - 0.6, d - 0.7), ...plant(0.7, d - 0.7),
    ])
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
export function officeGeometry(side = 0, level = 1, sign = 'OFFICE'): BufferGeometry {
    const {office, done, ...lie} = officeAt({x: OFFICE.x, y: OFFICE.y, level}), w = office.w / 1000, d = office.h / 1000, row = rowOf({level}), at = (p: Point) => [(p.x - office.x) / 1000, (p.y - office.y) / 1000], wall = '#f3ead6', [cap, dark] = COLORS[side]
    const tiles: Part[] = []
    for (let x = 0; x < w; x++) for (let z = 0; z < Math.ceil(d); z++) {
        const long = Math.min(1, d - z)
        tiles.push(box(0.97, FLOOR, long - 0.03, (x + z) % 2 ? '#dcd7ca' : '#d3cdbe', x + 0.5, 0, z + long / 2))
    }
    const long_ = level ? 1.36 : 0.84, pallet = (p: Point, color: string, long = long_) => {
        const [x, z] = at(p)
        return [box(long, 0.1, 1.1, color, x, FLOOR, z), ...[-1, 0, 1].map(i => box(long, 0.03, 0.26, '#d3a062', x, FLOOR + 0.1, z + i * 0.37))]
    }
    // who begins alone has the garage for it: bare concrete, walls of brick, tools on the wall, and the door rolled up at the front
    const isGarage = !level, tall = isGarage ? 2.1 : 1.15, gap = 2.7
    const garage = !isGarage ? [] : [
        ...bricks(w - 0.6, 0.2, tall, w / 2, 0.22), box(0.22, tall * 0.5, d, BRICK, w - 0.1, 0, d / 2), box(0.32, 0.1, d + 0.1, cap, w - 0.1, tall * 0.5, d / 2),
        // the front: a low wall, and the gate
        box(w - gap - 0.4, 0.6, 0.2, BRICK, (w + gap + 0.4) / 2, 0, d - 0.1), box(w - gap - 0.4, 0.1, 0.3, cap, (w + gap + 0.4) / 2, 0.6, d - 0.1),
        ...[0.25, gap + 0.4].map(x => box(0.2, 2.5, 0.2, CREAM, x, 0, d - 0.1)), box(gap + 0.4, 0.26, 0.26, CREAM, gap / 2 + 0.32, 2.5, d - 0.1), part(new CylinderGeometry(0.26, 0.26, gap - 0.1, 14), '#e2d6b8', [gap / 2 + 0.32, 2.24, d - 0.4], [0, 0, Math.PI / 2]),
        // tools on a board, tyres, and where oil dropped
        box(1.9, 0.8, 0.07, '#c99250', w - 1.25, 1.2, 0.25), ...[-0.66, -0.33, 0, 0.33, 0.66].map((x, i) => box(i % 2 ? 0.07 : 0.13, i % 2 ? 0.55 : 0.4, 0.05, ['#c4372a', '#5a6468', '#ffcf1a', '#5a6468', '#3f5297'][i], w - 1.25 + x, 1.32, 0.31)), ...[0.2, 0.5].map(y => part(new TorusGeometry(0.28, 0.13, 7, 16), '#2b3236', [0.62, y, 2.5], [Math.PI / 2, 0, 0])), tube(0.5, 0.5, 0.004, '#a39d90', 1.7, FLOOR + 0.004, d - 1.6),
    ]
    return merge([
        box(w + 0.3, FLOOR - 0.02, d + 0.3, '#b5ad9b', w / 2, 0, d / 2), ...isGarage ? [box(w, FLOOR, d, '#c3beb2', w / 2, 0, d / 2)] : tiles, ...garage,
        box(w, tall, 0.2, isGarage ? BRICK : wall, w / 2, 0, 0.1), box(0.2, tall, isGarage ? d : 7.5, wall, 0.1, 0, isGarage ? d / 2 : 3.75), box(w + 0.1, 0.1, 0.32, cap, w / 2, tall, 0.1), ...isGarage ? [] : [box(0.32, 0.1, 7.6, cap, 0.1, 1.15, 3.75)],
        ...STUFF.flatMap(k => lie[k].slice(0, row[k]).flatMap(p => pallet(p, '#a9713c'))), ...done.slice(0, row.done).flatMap(p => pallet(p, dark, 1.36)),
        // its sign on the wall at the back
        ...isGarage ? [box(2, 0.75, 0.12, '#fffdf5', 1.7, 1.66, 0.18), ...words(sign, 0.12, cap, 1.8, 0.26).map(p => ({...p, geometry: p.geometry.translate(1.7, 0, 0)}))] : [...[-1, 1].map(i => box(0.14, 2.3, 0.14, '#8a5a33', w / 2 + i * 1.9, 0, 0.1)), box(4.5, 1, 0.12, '#fffdf5', w / 2, 2.0, 0.1), ...words(sign, sign.length < 3 ? 0.17 : 0.135, cap, 2.17, 0.18).map(p => ({...p, geometry: p.geometry.translate(w / 2, 0, 0)}))],
    ])
}
/** Walls and a roof over it, for whoever looks from far away. From its corner at the back, like the floor */
export function lidGeometry(side = 0, level = 1, sign = 'OFFICE'): BufferGeometry {
    const {office} = officeAt({x: 0, y: 0, level}), w = office.w / 1000, d = office.h / 1000, isGarage = !level, [roof, dark] = COLORS[side], wall = isGarage ? BRICK : '#f3ead6'
    const high = isGarage ? 2.5 : 3, rise = isGarage ? 1.1 : 2, over = isGarage ? 0.25 : 0.4, half = d / 2 + over, slope = Math.atan2(rise, half), long = Math.hypot(half, rise), ribs = Math.round(w / 1.15), y = high + rise / 2 - over * 0.25, big = sign.length < 3
    return merge([
        box(w, high, d, wall, w / 2, 0, d / 2), ...Array.from({length: 12}, (_, i) => box(w - 0.02, rise / 12 + 0.01, d * (1 - (i + 0.5) / 12) - 0.1, wall, w / 2, high - 0.02 + i * rise / 12 * 0.93, d / 2)),
        ...[1, -1].flatMap(k => [
            part(new BoxGeometry(w + over * 2, 0.16, long + 0.08), k > 0 ? roof : dark, [w / 2, y, d / 2 + k * half / 2], [k * slope, 0, 0]),
            ...Array.from({length: ribs}, (_, i) => part(new BoxGeometry(0.07, 0.08, long), dark, [(i + 0.5) * w / ribs, y + 0.1, d / 2 + k * half / 2], [k * slope, 0, 0])),
        ]),
        // the gate of the garage is down. An office has a door, and windows all along
        ...isGarage ? [box(2.9, 2.2, 0.08, CREAM, 1.7, 0, d + 0.02), ...[0, 1, 2, 3, 4].map(i => box(2.6, 0.36, 0.08, '#e2d6b8', 1.7, 0.04 + i * 0.41, d + 0.05)), box(1.5, 0.9, 0.08, CREAM, 4.6, 1, d + 0.01), box(1.3, 0.72, 0.08, '#3d5f68', 4.6, 1.09, d + 0.03)] : [
            box(w + 0.06, 0.4, d + 0.06, dark, w / 2, 0, d / 2), box(2.4, 2.3, 0.08, CREAM, 3, 0, d + 0.04), box(2.1, 2.1, 0.08, '#3d5f68', 3, 0, d + 0.06), box(0.08, 2.1, 0.1, CREAM, 3, 0, d + 0.07),
            ...[0, 1, 2, 3].flatMap(i => [box(2, 1.3, 0.08, CREAM, 6.3 + i * 2.8, 0.95, d + 0.02), box(1.76, 1.08, 0.08, '#3d5f68', 6.3 + i * 2.8, 1.06, d + 0.04)]),
        ],
        // its sign stands on the roof at the front
        ...[box(big ? 2.4 : 4.9, 1.05, 0.14, '#fffdf5', w / 2 + (isGarage ? 1 : 0), high + 0.25, d + 0.1), ...words(sign, big ? 0.18 : 0.145, roof, high + 0.43, d + 0.2).map(p => ({...p, geometry: p.geometry.translate(w / 2 + (isGarage ? 1 : 0), 0, 0)}))],
    ])
}
/** The same for a server hall, from its middle: flat, with fans on it */
export function hallLidGeometry(side = 0): BufferGeometry {
    const w = HALL.w / 1000, d = HALL.h / 1000, [cap, dark] = COLORS[side]
    return merge([
        box(w, 3.2, d, '#dfe6e6'), box(w + 0.06, 0.4, d + 0.06, dark), box(w + 0.3, 0.3, d + 0.3, cap, 0, 3.2), box(w - 0.5, 0.04, d - 0.5, '#aab8bd', 0, 3.5),
        ...[-3, 0, 3].flatMap(x => [box(1.7, 0.8, 1.7, '#93a2a7', x, 3.5, -0.8), tube(0.62, 0.62, 0.08, '#33434d', x, 4.34, -0.8)]), ...[0, 1, 2, 3, 4].map(i => box(1.5, 0.22, 0.08, '#8fa3ad', -2.9, 0.7 + i * 0.4, d / 2 + 0.03)),
        box(1.5, 2.2, 0.08, '#5a6468', 0.2, 0, d / 2 + 0.03), box(4.6, 1.05, 0.14, '#fffdf5', 2.6, 2.3, d / 2 + 0.12), ...words('SERVER', 0.145, cap, 2.47, d / 2 + 0.22).map(p => ({...p, geometry: p.geometry.translate(2.6, 0, 0)})),
    ])
}
/** Where the cabinets stand in a server hall, from its middle (m): three rows, with room to walk between them */
export const RACKS = Array.from({length: 18}, (_, i) => ({x: (i % RACK_ROW - (RACK_ROW - 1) / 2) * RACK_STEP / 1000, z: 2.35 - Math.floor(i / RACK_ROW) * 2.15}))
/** So much bigger is a server in the hall than in somebody's hands */
export const RACKED = 1.75
/** A cool floor with a low wall at the back and at the left, its sign, and a fan that keeps it cool */
export function hallGeometry(side = 0): BufferGeometry {
    const w = HALL.w / 1000, d = HALL.h / 1000, [cap, dark] = COLORS[side], wall = '#dfe6e6', tiles: Part[] = []
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) tiles.push(box(0.97, FLOOR, 0.97, (x + z) % 2 ? '#c3ced1' : '#b7c3c7', x + 0.5 - w / 2, 0, z + 0.5 - d / 2))
    return merge([
        box(w + 0.3, FLOOR - 0.02, d + 0.3, '#93a2a7'), ...tiles,
        box(w, 1.5, 0.2, wall, 0, 0, 0.1 - d / 2), box(0.2, 1.5, d, wall, 0.1 - w / 2, 0, 0), box(w + 0.1, 0.1, 0.32, cap, 0, 1.5, 0.1 - d / 2), box(0.32, 0.1, d + 0.1, cap, 0.1 - w / 2, 1.5, 0),
        ...[-1, 1].map(i => box(0.14, 2.7, 0.14, dark, i * 2.7, 0, 0.1 - d / 2)), box(5.6, 1.15, 0.12, '#fffdf5', 0, 2.1, 0.1 - d / 2), ...words('SERVER', 0.155, cap, 2.29, 0.18 - d / 2),
        // pipes, and the fan
        ...[0, 1].map(i => box(w - 1.2, 0.12, 0.12, '#8fa3ad', 0.3, 0.9 + i * 0.25, 0.3 - d / 2)), box(1.5, 0.9, 1.3, '#aab8bd', w / 2 - 0.95, FLOOR, 0.95 - d / 2), tube(0.5, 0.5, 0.06, '#33434d', w / 2 - 0.95, 0.99, 0.95 - d / 2), ...[0, 1, 2].map(i => box(0.9, 0.03, 0.12, '#dfe6e6', w / 2 - 0.95, 1.03, 0.95 - d / 2, [0, i * Math.PI / 3, 0])),
    ])
}
/** Where a cabinet can stand, and its lights */
export const rackPadGeometry = () => merge([box(1.16, 0.03, 0.96, '#8fa0a6')])
export const rackLightGeometry = (k: number) => merge([0, 1, 2, 3, 4].filter(i => (i + k) % 3 !== 2).map(i => box(0.07, 0.05, 0.02, ['#7dffa8', '#ffcf1a', '#7dd8ff'][(i + k) % 3], 0.17 + (i + k) % 2 * 0.07, 0.13 + i * 0.18, 0.275)))
/** One of the tables in the office */
export function benchGeometry(): BufferGeometry {
    const w = TABLE.w / 1000, d = TABLE.h / 1000
    return merge([box(w, 0.12, d, '#c98f52', 0, 0.9, 0), ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.14, 0.9, 0.14, '#8a5a33', x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12)))), box(w - 0.2, 0.08, d - 0.2, '#a9713c', 0, 0.3, 0)])
}

// ── scrap, and the computer it becomes ────────────────────────────────────────────────────────────────────────

/** Things are looked at from +z */
const tvGeometry = () => merge([
    box(1.15, 0.85, 0.75, '#8a5a33', 0, 0.1), box(0.76, 0.62, 0.05, '#d8c8a4', -0.13, 0.22, 0.37), box(0.64, 0.5, 0.05, '#5b6f6c', -0.13, 0.28, 0.39),
    tube(0.08, 0.08, 0.06, '#efe4c8', 0.42, 0.72, 0.4, [Math.PI / 2, 0, 0]), tube(0.08, 0.08, 0.06, '#efe4c8', 0.42, 0.5, 0.4, [Math.PI / 2, 0, 0]), box(0.18, 0.16, 0.03, '#5f3c20', 0.42, 0.2, 0.38),
    limb([0, 0.95, 0], [-0.4, 1.55, -0.05], 0.025, '#5a6468'), limb([0, 0.95, 0], [0.4, 1.55, -0.05], 0.025, '#5a6468'), ...[-1, 1].map(x => box(0.1, 0.1, 0.5, '#5f3c20', x * 0.4)),
])
/** What people throw away: from each of these things one gets that */
export const JUNK: Record<StuffId, (() => BufferGeometry)[]> = {
    metal: [
        // a washing machine
        () => merge([box(0.85, 1, 0.75, '#dfe4e2'), box(0.85, 0.16, 0.02, '#a9b1b3', 0, 0.82, 0.38), tube(0.28, 0.28, 0.05, '#7d8f8c', 0, 0.44, 0.39, [Math.PI / 2, 0, 0]), tube(0.2, 0.2, 0.06, '#33434d', 0, 0.44, 0.4, [Math.PI / 2, 0, 0]), tube(0.05, 0.05, 0.05, '#c4472f', 0.3, 0.9, 0.4, [Math.PI / 2, 0, 0])]),
        // a toaster
        () => merge([box(0.8, 0.52, 0.46, '#c3c9c8', 0, 0.06), box(0.84, 0.08, 0.5, '#33434d'), ...[-1, 1].map(z => box(0.56, 0.02, 0.09, '#33434d', 0, 0.575, z * 0.1)), box(0.46, 0.34, 0.07, '#c98f52', 0, 0.44, 0.1), box(0.08, 0.06, 0.14, '#33434d', 0.43, 0.38)]),
        // a fan
        () => merge([tube(0.3, 0.34, 0.08, '#dfe4e2', 0, 0.04, 0), limb([0, 0.06, 0], [0, 0.6, 0], 0.045, '#a9b1b3'), part(new TorusGeometry(0.38, 0.03, 6, 20), '#a9b1b3', [0, 0.66, 0.1]), tube(0.09, 0.09, 0.24, '#5a6fc0', 0, 0.66, 0.02, [Math.PI / 2, 0, 0]), ...[0, 1, 2].map(i => box(0.14, 0.3, 0.03, '#5a6fc0', Math.sin(i * 2.094) * 0.18, 0.51 + Math.cos(i * 2.094) * 0.18, 0.1, [0, 0, -i * 2.094]))]),
        // a typewriter
        () => merge([box(0.95, 0.2, 0.8, '#4f67b8'), box(0.8, 0.24, 0.34, '#3f5297', 0, 0.2, -0.18), tube(0.09, 0.09, 1, '#22292c', 0, 0.5, -0.22, [0, 0, Math.PI / 2]), ...[0, 1, 2].flatMap(r => [-3, -2, -1, 0, 1, 2, 3].map(x => box(0.07, 0.04, 0.07, '#fffdf5', x * 0.115, 0.2, 0.08 + r * 0.12))), box(0.6, 0.42, 0.02, '#fffdf5', 0, 0.52, -0.26, [-0.2, 0, 0])]),
    ],
    wires: [
        // a radio
        () => merge([box(1, 0.6, 0.42, '#c4472f'), tube(0.2, 0.2, 0.05, '#ffe9a3', -0.25, 0.3, 0.22, [Math.PI / 2, 0, 0]), box(0.36, 0.14, 0.03, '#fffdf5', 0.24, 0.36, 0.22), ...[0.12, 0.36].map(x => tube(0.05, 0.05, 0.05, '#33434d', x, 0.18, 0.23, [Math.PI / 2, 0, 0])), limb([0.4, 0.6, -0.1], [0.75, 1.25, -0.1], 0.02, '#5a6468')]),
        // a telephone
        () => merge([box(0.62, 0.22, 0.56, '#2f6b5c'), box(0.44, 0.2, 0.4, '#2f6b5c', 0, 0.2, -0.04), tube(0.17, 0.17, 0.05, '#fffdf5', 0, 0.28, 0.2, [Math.PI / 3, 0, 0]), box(0.86, 0.12, 0.16, '#24544a', 0, 0.44, -0.04), ...[-1, 1].map(x => box(0.18, 0.12, 0.2, '#24544a', x * 0.36, 0.36, -0.04))]),
        // a record player
        () => merge([box(1.05, 0.24, 0.82, '#8a5a33'), tube(0.33, 0.33, 0.04, '#22292c', -0.12, 0.27, 0), tube(0.1, 0.1, 0.05, '#ffcf1a', -0.12, 0.28, 0), limb([0.4, 0.32, -0.26], [0.16, 0.32, 0.16], 0.025, '#dfe4e2'), box(1.05, 0.72, 0.06, '#a9744a', 0, 0.24, -0.41, [-0.18, 0, 0])]),
    ],
    chips: [
        tvGeometry,
        // a computer that does not work any more
        () => merge([box(0.95, 0.24, 0.8, '#cbbf9d'), box(0.76, 0.6, 0.62, '#d8cdae', 0, 0.24, -0.04), box(0.58, 0.42, 0.03, '#22292c', 0, 0.34, 0.27), limb([-0.2, 0.7, 0.29], [0.02, 0.5, 0.29], 0.012, '#dfe4e2'), limb([0.02, 0.5, 0.29], [0.2, 0.42, 0.29], 0.012, '#dfe4e2')]),
        // a game with a stick
        () => merge([box(0.7, 0.16, 0.6, '#22292c'), box(0.62, 0.03, 0.2, '#8a5a33', 0, 0.16, 0.18), tube(0.03, 0.03, 0.42, '#33434d', 0, 0.36, -0.08), tube(0.08, 0.08, 0.08, '#c4472f', 0, 0.58, -0.08), tube(0.06, 0.06, 0.04, '#c4472f', 0.24, 0.18, 0.02)]),
    ],
}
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
    if (kind === 'firm') return []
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
    if (kind === 'block' || kind === 'tower') {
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
// ── the city ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What is on the roof of each company, from the middle of the roof: one can tell from far away who that is */
const ON_ROOF: ((h: number) => Part[])[] = [
    // a banana, peeled half way
    h => [...Array.from({length: 7}, (_, i) => {
        const a = -1.1 + i * 0.37
        return ball(0.95 - Math.abs(i - 3) * 0.14, '#ffd83d', Math.sin(a) * 3.4, h + 5.2 - Math.cos(a) * 3.4, 0, [1, 1.15, 0.9])
    }), ball(0.3, '#6b4a2a', -3.1, h + 4, 0), ball(0.34, '#6b4a2a', 3.1, h + 4.1, 0), tube(0.16, 0.2, 1.2, '#8a939c', 0, h + 0.6, 0)],
    // a burger with a gold chain
    h => [tube(2.5, 2.3, 0.8, '#d9943f', 0, h + 0.6, 0, undefined, 24), tube(2.7, 2.7, 0.35, '#7aab52', 0, h + 1.15, 0, undefined, 9), tube(2.5, 2.5, 0.6, '#6f3f22', 0, h + 1.6, 0, undefined, 24), box(3.9, 0.12, 3.9, '#ffcf1a', 0, h + 1.9, 0, [0, 0.5, 0]), part(new SphereGeometry(2.55, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#e2a04a', [0, h + 2.05, 0], undefined, [1, 0.75, 1]),
        ...Array.from({length: 14}, (_, i) => ball(0.12, '#fffaf0', Math.cos(i * 2.4) * (0.5 + i % 4 * 0.45), h + 3.9 - (i % 4) ** 2 * 0.1, Math.sin(i * 2.4) * (0.5 + i % 4 * 0.45), [1.5, 0.8, 1])), ...Array.from({length: 9}, (_, i) => ball(0.24, '#ffcf1a', -2.4 + i * 0.6, h + 1.5 - Math.sin(i / 8 * Math.PI) * 0.9, 2.65))],
    // the head of a moose, on a wheel
    h => [tube(2.1, 2.1, 0.7, '#22292c', 0, h + 2.1, 0, [Math.PI / 2, 0, 0], 24), tube(1.35, 1.35, 0.74, '#c9d2d8', 0, h + 2.1, 0, [Math.PI / 2, 0, 0], 24), ball(0.85, '#7a5636', 0, h + 2.3, 0.7, [0.85, 1.1, 0.9]), ball(0.62, '#94704a', 0, h + 1.65, 1.35, [0.95, 0.8, 1]), ...[-1, 1].flatMap(k => [ball(0.1, '#22292c', k * 0.36, h + 2.6, 1.35), limb([k * 0.5, h + 3, 0.6], [k * 2.1, h + 3.7, 0.5], 0.2, '#d9c39a'), ...[0, 1, 2].map(i => limb([k * (1 + i * 0.5), h + 3.2 + i * 0.22, 0.55], [k * (1.1 + i * 0.55), h + 4.3 + i * 0.1, 0.55], 0.15, '#d9c39a'))])],
    // two socks that do not match
    h => [-1, 1].flatMap(k => {
        const [a, b] = k < 0 ? ['#c4372a', '#fffdf5'] : ['#5a6fc0', '#ffcf1a'], x = k * 1.7
        return [...[0, 1, 2, 3].map(i => tube(0.75, 0.75, 0.75, i % 2 ? b : a, x, h + 4.6 - i * 0.75, 0, undefined, 16)), ball(0.8, a, x, h + 1.6, 0.05), limb([x, h + 1.3, 0.1], [x, h + 1.05, 1.7], 0.66, b), ball(0.68, a, x, h + 1.05, 1.75)]
    }),
    // a fish with a chimney
    h => [ball(1.5, '#5f9ec0', 0, h + 2.2, 0, [2.1, 1, 0.75]), ball(1.2, '#dbe7ee', 0.3, h + 1.8, 0, [2, 0.75, 0.68]), ...[-1, 1].map(k => part(new ConeGeometry(0.9, 1.9, 4), '#3f7fa3', [-3.7, h + 2.2 + k * 0.65, 0], [0, 0, k * 0.75 - Math.PI / 2], [1, 1, 0.3])), ball(0.26, '#fffdf5', 2.1, h + 2.6, 0.95), ball(0.13, '#22292c', 2.2, h + 2.6, 1.17), tube(0.42, 0.42, 1.5, '#c4372a', -0.3, h + 4.1, 0), tube(0.44, 0.44, 0.4, '#fffdf5', -0.3, h + 4.3, 0), box(5, 0.4, 1.6, '#8a5a33', 0, h, 0)],
    // a newspaper that shouts
    h => [box(5.2, 3.6, 0.3, '#fffdf5', 0, h + 0.3, 0, [-0.12, 0, 0]), ...words('GOSSIP', 0.13, '#22292c', h + 3, 0.32), box(2, 1.3, 0.1, '#8a939c', -1.3, h + 1.2, 0.22, [-0.12, 0, 0]), ...[0, 1, 2, 3, 4].map(i => box(2, 0.12, 0.1, '#8a939c', 1.2, h + 1.2 + i * 0.28, 0.24, [-0.12, 0, 0])), ...[-1, 1].map(k => box(0.2, 1, 0.2, '#5a6468', k * 2, h, -0.2))],
    // an aeroplane on a cloud
    h => [...[[-1.8, 1, 0, 1.1], [0, 1.25, 0.2, 1.45], [1.8, 1, -0.1, 1.15], [0.9, 0.8, 0.8, 0.9]].map(([x, y, z, r]) => ball(r, '#fffdf5', x, h + y, z)), limb([-2.3, h + 3.2, 0], [2.4, h + 3.8, 0], 0.55, '#e8eef4'), ball(0.56, '#5a6fc0', 2.5, h + 3.82, 0, [1.3, 1, 1]), box(1.3, 0.12, 5.4, '#c9d2d8', 0.1, h + 3.4, 0, [0, 0, 0.13]), box(0.8, 0.1, 2, '#c9d2d8', -2.1, h + 3.3, 0, [0, 0, 0.13]), box(0.9, 1.3, 0.14, '#5a6fc0', -2.2, h + 3.4, 0, [0, 0, 0.13])],
    // an alarm clock that never stops
    h => [tube(2.2, 2.2, 1, '#7d5299', 0, h + 2.9, 0, [Math.PI / 2, 0, 0], 28), tube(1.85, 1.85, 1.06, '#fffdf5', 0, h + 2.9, 0, [Math.PI / 2, 0, 0], 28), ...Array.from({length: 12}, (_, i) => box(0.12, i % 3 ? 0.22 : 0.42, 0.06, '#22292c', Math.sin(i / 6 * Math.PI) * 1.5, h + 2.75 + Math.cos(i / 6 * Math.PI) * 1.5, 0.55)), limb([0, h + 2.9, 0.62], [0.55, h + 3.9, 0.62], 0.09, '#22292c'), limb([0, h + 2.9, 0.62], [-0.9, h + 3.2, 0.62], 0.11, '#c4372a'),
        ...[-1, 1].flatMap(k => [part(new SphereGeometry(0.8, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#ffcf1a', [k * 1.45, h + 4.75, 0], [0, 0, -k * 0.6]), limb([k * 1.2, h + 1.2, 0], [k * 1.7, h, 0], 0.2, '#5f3c20')])],
]
/** Those that are a building of their own */
function ownGeometry(what: NonNullable<typeof FIRMS[number]['model']>, w: number, d: number): BufferGeometry {
    const glass = '#8fb6c4', face = d / 2
    if (what === 'fuel') return merge([
        box(w, 0.08, d, '#b5b1a5'), box(4.4, 3, 3.4, '#fffdf5', -3, 0, -face + 1.8), box(4.6, 0.35, 3.6, '#c4372a', -3, 3, -face + 1.8), box(2.4, 1.5, 0.1, glass, -2.6, 0.8, -face + 3.52), ...[-1, 1].flatMap(x => [box(0.3, 4.1, 0.3, '#8a939c', 1.4 + x * 2.6, 0, 1)]), box(8, 0.5, 5, '#fffdf5', 1.4, 4.1, 0.8), box(8.1, 0.2, 5.1, '#c4372a', 1.4, 4.25, 0.8),
        ...[0, 2.6].flatMap(x => [box(0.8, 1.7, 0.6, '#c4372a', x, 0.1, 1), box(0.55, 0.45, 0.64, '#fffdf5', x, 1.1, 1), limb([x + 0.42, 1.4, 1], [x + 0.6, 0.6, 1.2], 0.05, '#22292c')]), box(0.2, 5.4, 0.2, '#8a939c', w / 2 - 0.5, 0, face - 0.5), tube(0.85, 0.85, 0.2, '#ffcf1a', w / 2 - 0.5, 5.6, face - 0.5, [Math.PI / 2, 0, 0], 20),
    ])
    if (what === 'school') return merge([
        box(w + 1, FLOOR, d + 2, '#cfc9ba', 0, 0, 0.6), box(w, 5.2, d - 1.4, '#b0583f', 0, 0, -0.7), box(w + 0.4, 0.35, d - 1, '#fffdf5', 0, 5.2, -0.7), ...[0, 1].flatMap(f => [-5.6, -4, -2.4, 2.4, 4, 5.6].flatMap(x => [box(1.15, 1.4, 0.1, '#fffdf5', x, 0.8 + f * 2.4, face - 1.38), box(0.95, 1.2, 0.12, '#3d5f68', x, 0.9 + f * 2.4, face - 1.37)])),
        box(3, 6.4, 0.5, '#c97a5c', 0, 0, face - 1.3), box(1.7, 2.2, 0.1, '#33586b', 0, 0, face - 1), box(2.2, 2.4, 2.2, '#fffdf5', 0, 6.4, -0.7), part(new ConeGeometry(1.9, 1.8, 4), '#33586b', [0, 9.7, -0.7], [0, Math.PI / 4, 0]), tube(0.75, 0.75, 0.1, '#fffdf5', 0, 5.3, face - 1.02, [Math.PI / 2, 0, 0], 20), limb([0, 5.3, face - 0.95], [0.3, 5.7, face - 0.95], 0.05, '#22292c'), limb([0, 5.3, face - 0.95], [-0.3, 5.1, face - 0.95], 0.05, '#22292c'),
        limb([w / 2 + 0.1, 0, face + 0.3], [w / 2 + 0.1, 5, face + 0.3], 0.07, '#8a939c'), box(1.3, 0.8, 0.05, '#ffcf1a', w / 2 - 0.55, 4.1, face + 0.3),
    ])
    return merge([
        box(w + 0.6, 0.1, d + 0.6, '#a9a498'), box(w, 4, d - 1, '#c9bfa8', 0, 0, -0.5), ...[0, 1, 2, 3].flatMap(i => [part(new CylinderGeometry(1.75, 1.75, d - 1, 3), i % 2 ? '#8a939c' : '#a9b1b3', [-w / 2 + 1.75 + i * w / 4, 4.4, -0.5], [Math.PI / 2, 0, 0], [1, 1, 0.8])]), ...[-4.6, -1.6, 1.4].map(x => box(2, 1.3, 0.1, '#3d5f68', x, 1.7, face - 0.96)), box(2.4, 2.8, 0.1, '#5a6fc0', 5, 0, face - 0.96),
        ...[-1, 1].flatMap(k => [tube(0.55, 0.75, 9, '#b0583f', k * 2.4 + 2, 6.5, -face + 1.6), tube(0.6, 0.6, 0.5, '#fffdf5', k * 2.4 + 2, 9.6, -face + 1.6)]), ...[0, 1, 2].map(i => tube(0.45, 0.45, 1.1, ['#c4372a', '#5a6fc0', '#ffcf1a'][i], -5.6 + i * 1.05, 0.55, face - 0.3)),
    ])
}
/** From these years on people build in another way: with walls and painted signs, with dark bands of glass, all of glass with a name for the web, and bright with colours */
export const STYLES = [1975, 1984, 1995, 2004]
export const styleOf = (year: number) => Math.max(0, STYLES.findLastIndex(y => y <= year))
/** A colour between two others */
const mixed = (a: string, b: string, much: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - much) + parseInt(b.slice(i, i + 2), 16) * much).toString(16).padStart(2, '0')).join('')
const LETTERS_IN = ['#4f67b8', '#c4472f', '#e0a02e', '#4f9a4a']
/** A company from its middle, with so many floors: its name over the door, and something big on the roof. While they build a crane stands there, and poles around the top */
export function firmGeometry(i: number, floors = FIRMS[i].floors, style = 0, grows = false): BufferGeometry {
    const {colors: [wall, dark], name, model} = FIRMS[i], {w, h: d} = {...BUILDINGS.firm, ...FIRMS[i].w && {w: FIRMS[i].w!, h: FIRMS[i].h!}}, each = 2.9, high = 0.4 + floors * each, face = d / 2
    if (model) return ownGeometry(model, w, d)
    // how high the glass is on each floor, its colour, and how many posts are between it
    const [tall, blue, shade, posts] = ([[1.5, '#33586b', '#2b4b5c', 5], [1.95, '#2a3a4c', '#22303f', 3], [2.72, '#5f86b8', '#4f74a4', 7], [2.72, '#b4cdea', '#9fbbdc', 4]] as const)[style], up = (each - 0.16 - tall) / 2, isGlass = style > 1
    // a little of their own colour is in it, so that one still knows them from afar
    const [glass, side] = [blue, shade].map(o => isGlass ? mixed(o, style === 3 ? wall : dark, 0.3) : o)
    const label = name.replace(/^The /, '').split(' ').slice(0, 2).join(' ').toUpperCase().replace(/[^A-Z ]/g, '').trim(), board = [['#fffdf5', dark], [dark, '#ffe9a3'], ['#fffdf5', '#33586b'], ['#fffdf5', '']][style]
    return merge([
        box(w + 2, FLOOR, 3.4, '#cfc9ba', 0.5, 0, face + 1.6), box(w, high, d, wall), box(w + 0.2, 0.4, d + 0.2, dark),
        ...Array.from({length: floors}, (_, f) => 0.4 + f * each).flatMap((y, f) => [
            // on the ground a door and shop windows, above it glass
            ...f ? [box(w - (isGlass ? 0.3 : 0.9), tall, 0.1, glass, 0, y + up, face), ...Array.from({length: posts}, (_, k) => box(isGlass ? 0.07 : 0.12, tall, 0.16, isGlass ? '#e8eef0' : wall, (k - (posts - 1) / 2) * (w - 0.9) / (posts + 0.2), y + up, face + 0.02))] : [box(1.5, 2.1, 0.12, dark, -w / 2 + 1.5, 0.05, face + 0.02), box(1.1, 1.8, 0.14, '#8fb6c4', -w / 2 + 1.5, 0.1, face + 0.03), box(w - 4.2, 1.5, 0.12, '#8fb6c4', 1.5, 0.75, face + 0.02)],
            box(0.1, tall, d - (isGlass ? 0.3 : 0.9), side, w / 2, y + up, 0), box(w + 0.16, 0.16, d + 0.16, style === 3 ? '#fffdf5' : dark, 0, y + each - 0.16, 0),
        ]),
        // in the newest way one edge has their colour, from the ground to the roof
        ...style === 3 ? [box(0.5, high, 0.5, dark, w / 2 - 0.1, 0, face - 0.1)] : [],
        // its name over the ground floor
        box(w - 0.4, 0.85, 0.2, board[0], 0, 2.55, face + 0.12), ...style === 1 ? [box(w - 0.3, 0.07, 0.24, board[1], 0, 2.53, face + 0.12), box(w - 0.3, 0.07, 0.24, board[1], 0, 3.35, face + 0.12)] : [],
        ...words(style === 2 ? label.replace(/ /g, '') + '.COM' : label, 0.105, board[1] || LETTERS_IN, 2.72, face + 0.23),
        box(w + 0.4, 0.3, d + 0.4, dark, 0, high), ...ON_ROOF[i](high + 0.3), ...grows ? crane(w, d, high) : [],
    ])
}
/** They build here: a crane on the roof, and poles around the top */
const crane = (w: number, d: number, high: number): Part[] => {
    const x = -w / 2 + 0.9, z = -d / 2 + 0.9, top = high + 8.5, yellow = '#e0a02e', pole = '#8a939c', all = [[-w / 2 - 0.5, d / 2 + 0.5], [0, d / 2 + 0.5], [w / 2 + 0.5, d / 2 + 0.5], [w / 2 + 0.5, 0], [w / 2 + 0.5, -d / 2 - 0.5]]
    return [
        box(0.5, top - high, 0.5, yellow, x, high, z), box(w + 2.5, 0.4, 0.4, yellow, x + w / 2 - 0.6, top, z), box(1, 0.8, 0.9, '#5a6468', x - 2, top - 0.5, z), box(0.9, 1, 0.9, '#fffdf5', x, top - 1.1, z + 0.3),
        limb([x, top + 1.8, z], [x + w - 0.6, top + 0.4, z], 0.05, pole), limb([x, top + 1.8, z], [x - 2, top + 0.4, z], 0.05, pole), box(0.3, 1.8, 0.3, yellow, x, top, z), limb([x + w - 2, top, z], [x + w - 2, top - 2.6, z], 0.04, '#22292c'), box(1.6, 0.3, 0.9, '#b0583f', x + w - 2, top - 2.9, z),
        ...all.map(([a, b]) => limb([a, high - 3.2, b], [a, high + 2.4, b], 0.06, pole)), ...[high - 2, high + 0.6].flatMap(y => [box(w + 1.1, 0.1, 0.7, '#c99250', 0, y, d / 2 + 0.5), box(0.7, 0.1, d + 1.1, '#c99250', w / 2 + 0.5, y, 0)]), box(w + 1.1, 0.06, 0.06, pole, 0, high + 2.3, d / 2 + 0.5), box(0.06, 0.06, d + 1.1, pole, w / 2 + 0.5, high + 2.3, 0),
    ]
}
/** What people have on the roof of their home, in each of the STYLES: aerials, then dishes, then the sun */
export function onRoofGeometry(kind: BuildingId, style: number): BufferGeometry {
    const {h: d, floors} = BUILDINGS[kind], isFlat = kind === 'block' || kind === 'tower', grey = '#5a6468'
    const aerial = (x: number, y: number, z: number, long = 1.9) => [limb([x, y, z], [x, y + long, z], 0.035, grey), ...[0, 1, 2, 3].map(k => limb([x - 0.55 + k * 0.1, y + long - k * 0.24, z], [x + 0.55 - k * 0.1, y + long - k * 0.24, z], 0.022, grey))]
    const dish = (x: number, y: number, z: number, r: number) => [limb([x, y, z], [x, y + 0.55, z], 0.05, grey), part(new SphereGeometry(r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), '#f4f1e6', [x + 0.1, y + 0.45 + r * 0.2, z + r * 0.9], [1.9, 0, 0.3], [1, 0.7, 1]), limb([x + 0.1, y + 0.7, z + 0.1], [x + 0.2, y + 1, z + r * 1.3], 0.025, grey)]
    if (isFlat) {
        const y = BASE + floors * FLOOR_HIGH + 0.27
        return merge(style === 0 ? [...aerial(-0.3, y, 1.4), ...aerial(1.3, y, 1.9, 2.3), ...aerial(0.3, y, -1.6)] : style === 1 ? [...dish(-0.4, y, 0.6, 0.75), ...dish(1.3, y, 1, 0.6), ...aerial(0.3, y, -1.6)] :
            style === 2 ? [...dish(-3, y, 1, 0.5), ...dish(-1.4, y, 1.2, 0.5), ...dish(0.2, y, 1, 0.5), ...dish(1.8, y, 1.2, 0.5)] :
                [...[-3, -1.2, 0.6, 2.4].flatMap(x => [part(new BoxGeometry(1.6, 0.07, 1.9), '#2b3f6b', [x, y + 0.62, 1], [0.42, 0, 0]), part(new BoxGeometry(1.7, 0.05, 2), '#d5dbde', [x, y + 0.57, 1], [0.42, 0, 0]), box(0.06, 0.95, 0.06, grey, x, y, 0.3)])])
    }
    // on the side of the roof that one sees
    const high = 2.7, rise = 1.7, half = d / 2 + 0.4, slope = Math.atan2(rise, half), on = (z: number) => high + rise - 0.1 + 0.1 - rise * z / half
    return merge(style === 0 ? aerial(-2.2, high + rise - 0.1, 0) : style === 1 ? dish(-2.1, on(0.9), 0.9, 0.6) : style === 2 ? [...dish(-2.5, on(0.9), 0.9, 0.38), part(new BoxGeometry(1, 0.1, 0.9), '#fffdf5', [-0.5, on(1.4) + 0.08, 1.4], [slope, 0, 0]), part(new BoxGeometry(0.8, 0.12, 0.7), '#8fb6c4', [-0.5, on(1.4) + 0.1, 1.4], [slope, 0, 0])] :
        [-2.4, -1.15, 0.1].flatMap(x => [part(new BoxGeometry(1.15, 0.08, 1.7), '#2b3f6b', [x, on(1.35) + 0.13, 1.35], [slope, 0, 0]), part(new BoxGeometry(1.22, 0.06, 1.78), '#d5dbde', [x, on(1.35) + 0.09, 1.35], [slope, 0, 0])]))
}
const RAIL = '#e8e3d4'
/** Something to look at, from the middle of its ground */
export const sightGeometry = (what: SightId): BufferGeometry => {
    const {w, h: d} = SIGHTS_THERE[what], glass = '#8fb6c4', face = d / 2
    if (what === 'wheel') return merge([
        box(w, 0.2, d, '#b5ad9b'), ...[-1, 1].flatMap(k => [limb([-3.4, 0, k * 1.6], [0, 9.5, k * 0.9], 0.24, '#fffdf5'), limb([3.4, 0, k * 1.6], [0, 9.5, k * 0.9], 0.24, '#fffdf5')]), tube(0.5, 0.5, 2.6, '#c4372a', 0, 9.5, 0, [Math.PI / 2, 0, 0]),
        ...[-0.7, 0.7].map(z => part(new TorusGeometry(8, 0.17, 8, 44), '#c4372a', [0, 9.5, z])), part(new TorusGeometry(5, 0.1, 6, 36), '#ffcf1a', [0, 9.5, 0]),
        ...Array.from({length: 12}, (_, i) => i / 6 * Math.PI).flatMap((a, i) => {
            const x = Math.sin(a) * 8, y = 9.5 + Math.cos(a) * 8
            return [limb([0, 9.5, 0], [x, y, 0], 0.06, '#fffdf5'), box(1.25, 1.1, 1.1, ['#5a6fc0', '#ffcf1a', '#4f9a4a', '#d8567a'][i % 4], x, y - 1.5, 0), box(1.4, 0.16, 1.3, '#fffdf5', x, y - 0.35, 0)]
        }),
    ])
    if (what === 'stadium') return merge([
        // rows of seats around the grass, higher at the back
        ...[0, 1, 2, 3].flatMap(i => [box(w - i * 0.1, 1 + (3 - i) * 0.9, 0.9, ['#c4372a', '#fffdf5'][i % 2], 0, 0, -d / 2 + 0.45 + i * 0.9), ...[-1, 1].map(k => box(0.9, 1 + (3 - i) * 0.9, d - 0.6, ['#c4372a', '#fffdf5'][i % 2], k * (w / 2 - 0.45 - i * 0.9), 0, 0))]),
        box(w - 7.6, 0.12, d - 5, '#6fae4f', 0, 0.02, 1.3), box(0.1, 0.14, d - 5, '#fffdf5', 0, 0.02, 1.3), part(new TorusGeometry(1.2, 0.05, 6, 28), '#fffdf5', [0, 0.16, 1.3], [Math.PI / 2, 0, 0]),
        ...[-1, 1].flatMap(k => [limb([k * w / 2.1, 0, -d / 2 + 0.3], [k * w / 2.1, 9, -d / 2 + 0.3], 0.16, '#8a939c'), box(2.2, 1.3, 0.3, '#fffbe0', k * w / 2.1, 8.6, -d / 2 + 0.5, [0.35, 0, 0])]), box(6.4, 2, 0.3, '#22292c', 0, 5.2, -d / 2), ...words('GO FLOPPIES', 0.11, '#ffcf1a', 5.9, -d / 2 + 0.2), ...[-1, 1].map(k => box(0.2, 5.4, 0.2, '#8a939c', k * 2.6, 0, -d / 2 - 0.05)),
    ])
    if (what === 'mast') return merge([
        box(w, 0.4, d, '#b5ad9b'), ...[-1, 1].flatMap(x => [-1, 1].map(z => limb([x * 2.2, 0.4, z * 2.2], [x * 0.35, 24, z * 0.35], 0.15, '#c4372a'))),
        ...Array.from({length: 7}, (_, i) => i).flatMap(i => {
            const y = 2 + i * 3.1, r = 2.2 - 1.85 * (y - 0.4) / 23.6, q = 2.2 - 1.85 * (y + 2.7) / 23.6, color = i % 2 ? '#fffdf5' : '#c4372a'
            return ([[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]).flatMap(([a, b, c, e]) => [limb([a * r, y, b * r], [c * r, y, e * r], 0.07, color), limb([a * r, y, b * r], [c * q, y + 3.1, e * q], 0.05, color)])
        }), tube(0.12, 0.2, 6, '#fffdf5', 0, 27, 0), ball(0.35, '#ff4a3a', 0, 30.1, 0), ...[-1, 1].map(k => part(new SphereGeometry(1.1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), '#fffdf5', [k * 1.1, 14, 0.8], [1.6, 0, -k * 0.5])),
    ])
    // glasses, a tie that is too short, and a computer under the arm
    if (what === 'statue') return merge([
        box(w, 0.4, d, '#b8ae9a'), box(3.2, 2.2, 3.2, '#cfc6b2', 0, 0.4), box(3.6, 0.3, 3.6, '#b8ae9a', 0, 2.6), ...words('NERD', 0.17, '#6f6a5c', 1.2, 1.62),
        ...[-0.45, 0.45].map(x => limb([x, 2.9, 0], [x, 5, 0], 0.36, '#6f9a86')), part(new CapsuleGeometry(0.95, 1.6, 6, 16), '#7dab95', [0, 6.4, 0], undefined, [1, 1, 0.75]), limb([0.95, 7.2, 0], [1.6, 9.2, 0.2], 0.27, '#7dab95'), ball(0.34, '#7dab95', 1.65, 9.4, 0.2), limb([-0.95, 7.2, 0], [-1.2, 5.6, 0.5], 0.27, '#7dab95'), box(1.1, 0.9, 0.8, '#6f9a86', -1.1, 5, 0.75),
        ball(0.85, '#8ab8a2', 0, 8.6, 0.1), ball(0.9, '#6f9a86', 0, 8.85, -0.12, [1, 0.8, 1]), ...[-1, 1].map(k => part(new TorusGeometry(0.27, 0.07, 6, 16), '#4b7455', [k * 0.33, 8.65, 0.88])), box(0.14, 0.06, 0.06, '#4b7455', 0, 8.62, 0.95), box(0.26, 0.85, 0.1, '#4b7455', 0, 6.7, 0.72),
    ])
    // each a little higher or lower, with an awning of its own
    if (what === 'shops') return merge([box(w + 1, FLOOR, d + 2.4, '#cfc9ba', 0, 0, 0.6), ...[['#e9b7a0', '#c4372a', 4.2], ['#cfe0d6', '#3f7f6d', 5.6], ['#f1e3a6', '#5a6fc0', 4.8]].flatMap(([wall, paint, high], i) => {
        const x = (i - 1) * w / 3, wide = w / 3 - 0.1, h = Number(high), a = String(wall), b = String(paint)
        return [box(wide, h, d - 1, a, x, 0, -0.5), box(wide + 0.1, 0.3, d - 0.8, b, x, h, -0.5), box(wide - 1.8, 1.7, 0.1, glass, x + 0.5, 0.6, face - 0.95), box(0.95, 2.1, 0.1, b, x - wide / 2 + 0.75, 0, face - 0.95),
            ...[0, 1, 2, 3, 4, 5].map(k => box(wide / 6, 0.09, 1.3, k % 2 ? '#fffdf5' : b, x + (k - 2.5) * wide / 6, 2.7, face - 0.4, [0.35, 0, 0])), ...h > 4.5 ? [-1, 1].map(k => box(1.1, 1.1, 0.1, '#3d5f68', x + k * 1.05, 3.5, face - 0.96)) : []]
    })])
    return merge([
        tube(4.3, 4.5, 3, '#ece6d6', 0, 1.5, 0, undefined, 26), tube(4.55, 4.55, 0.35, '#5a6fc0', 0, 3.1, 0, undefined, 26), part(new SphereGeometry(4.3, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#dfe6e8', [0, 3.2, 0]), box(1.3, 4, 3.6, '#22292c', 0, 3.6, 2.3, [-0.5, 0, 0]),
        limb([0, 5, 1.2], [0, 8.8, 4], 0.75, '#fffdf5'), limb([0, 8.6, 3.85], [0, 9.3, 4.4], 0.95, '#5a6fc0'), box(1.4, 2.2, 0.3, '#5a6fc0', 0, 0, 4.4), ...[-1, 1].map(k => ball(0.5, '#5f8c3e', k * 1.5, 0.5, 4.5)),
    ])
}
/** The water of a river from its middle: its banks are not straight, and a little lighter */
export function riverGeometry(i: number, grow = 0): BufferGeometry {
    const {w, h} = RIVERS[i], n = 200, long = h / 1000 + 420, out: number[] = [], up: number[] = [], color: number[] = [], c = new Color(grow ? '#cdbf8d' : '#4f9fc4')
    const at = (k: number, side: number): V3 => [side * (w / 2000 - 0.4 + grow) + Math.sin(k * 0.55 + i * 2 + (side > 0 ? 1.3 : 0)) * 0.55 + Math.sin(k * 0.23) * 0.4, 0, (k / n - 0.5) * long]
    for (let k = 0; k < n; k++) for (const [a, b] of [[k, -1], [k + 1, -1], [k, 1], [k, 1], [k + 1, -1], [k + 1, 1]]) {
        out.push(...at(a, b))
        up.push(0, 1, 0)
        color.push(c.r, c.g, c.b)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(up), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3))
    return g
}
/** A bridge from its middle: it is flat, so that one walks over it like over a path. The first ones are red with two towers, the others of stone */
export function bridgeGeometry(i: number): BufferGeometry {
    const w = BRIDGES[i].w / 1000, d = BRIDGES[i].h / 1000, red = '#c4472f'
    if (i % 2) return merge([
        box(w, 0.1, d - 0.5, '#bdb6a6', 0, -0.03), ...[-1, 1].flatMap(k => [box(w, 0.75, 0.4, '#d8d0bd', 0, 0, k * (d / 2 - 0.2)), box(w, 0.16, 0.56, '#a79f8e', 0, 0.75, k * (d / 2 - 0.2)), ...Array.from({length: 7}, (_, n) => box(0.55, 1.15, 0.6, '#a79f8e', -w / 2 + 0.4 + n * (w - 0.8) / 6, 0, k * (d / 2 - 0.2)))]),
        ...[-1, 1].flatMap(k => [-1, 1].flatMap(m => [tube(0.05, 0.07, 1.6, '#33434d', m * w / 3, 1.9, k * (d / 2 - 0.2)), ball(0.2, '#fff1b8', m * w / 3, 2.8, k * (d / 2 - 0.2))])),
    ])
    const high = 9, hang = (x: number) => 1.6 + (high - 2) * Math.min(1, Math.abs(x) / (w * 0.3)) ** 2
    return merge([
        box(w, 0.1, d - 0.4, '#8f9296', 0, -0.03), ...[-1, 1].flatMap(k => [
            box(w, 0.14, 0.14, red, 0, 0.95, k * (d / 2 - 0.15)), ...Array.from({length: 13}, (_, n) => box(0.09, 0.95, 0.09, red, -w / 2 + 0.2 + n * (w - 0.4) / 12, 0, k * (d / 2 - 0.15))),
            ...[-1, 1].map(m => box(0.65, high, 0.5, red, m * w * 0.3, 0, k * (d / 2 - 0.1))),
            // the ropes from tower to tower, and down to both ends
            ...Array.from({length: 12}, (_, n) => (n - 6) / 6 * w * 0.3).flatMap(x => {
                const next = x + w * 0.05
                return [limb([x, hang(x), k * (d / 2 - 0.1)], [next, hang(next), k * (d / 2 - 0.1)], 0.08, red), limb([x, hang(x), k * (d / 2 - 0.1)], [x, 0.95, k * (d / 2 - 0.1)], 0.03, RAIL)]
            }), ...[-1, 1].map(m => limb([m * w * 0.3, high - 0.4, k * (d / 2 - 0.1)], [m * w / 2, 0.9, k * (d / 2 - 0.1)], 0.08, red)),
        ]), ...[-1, 1].flatMap(m => [box(0.5, 0.5, d, red, m * w * 0.3, high - 0.6), box(0.4, 0.4, d, red, m * w * 0.3, high - 3)]),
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
const LETTERS: Record<string, string> = {'.': '000000000000010', Q: '111101101111001', G: '011100101101011', H: '101101111101101', K: '101101110101101', M: '101111111101101', P: '110101110100100', U: '101101101101111', V: '101101101101010', X: '101101010101101', Y: '101101010010010', I: '111010010010111', J: '001001001101010', B: '110101110101110', C: '011100100100011', D: '110101101101110', F: '111100110100100', O: '010101101101010', R: '110101110101101', S: '011100010001110', A: '010101111101101', L: '100100100100111', T: '111010010010010', W: '101101111111101', N: '101111111111101', E: '111100110100111'}
/** In one colour, or each letter in the next of some */
const words = (text: string, k: number, color: string | string[], y: number, z: number): Part[] => [...text].flatMap((l, i) => [...LETTERS[l] ?? ''].flatMap((on, n) =>
    on === '1' ? [box(k * 0.98, k * 0.98, 0.06, typeof color === 'string' ? color : color[i % color.length], (i * 4 + n % 3 - (text.length * 4 - 1) / 2 + 0.5) * k, y + (4 - Math.floor(n / 3)) * k, z)] : []))
const PLANK = '#d3a062', POST = '#8a5a33'
/** The stand, in the order you build it */
export const STAND_TOP = 0.95
/** So far one board of a stand is above the other */
export const BOARD = 0.78
export const standGeometries = (side = 0, level = 0): BufferGeometry[] => {
    // a bigger one has more boards above each other, and its sign is higher
    const [paint] = COLORS[side], w = STAND.w / 1000, d = STAND.h / 1000, up = level * BOARD
    return [
        [-1, 0, 1].flatMap(x => [-1, 1].map(z => box(0.14, STAND_TOP - 0.1, 0.14, POST, x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12)))),
        [-1, 0, 1].map(i => box(w, 0.1, d / 3 - 0.02, i ? PLANK : '#c99250', 0, STAND_TOP - 0.1, i * d / 3)),
        [...[-1, 1].map(x => box(0.13, 2.45 + up, 0.13, POST, x * (w / 2 - 0.35), STAND_TOP, -d / 2 + 0.1)), ...Array.from({length: level}, (_, k) => box(w - 0.1, 0.07, 0.62, PLANK, 0, STAND_TOP + (k + 1) * BOARD - 0.07, -0.18))],
        [box(w + 0.5, 1.05, 0.1, '#fffdf5', 0, 2.5 + up, -d / 2 + 0.2), box(w + 0.6, 0.14, 0.12, paint, 0, 3.52 + up, -d / 2 + 0.2), box(w + 0.6, 0.14, 0.12, paint, 0, 2.38 + up, -d / 2 + 0.2), box(w - 0.1, 0.34, 0.05, paint, 0, STAND_TOP - 0.42, d / 2 - 0.02)],
        words('FOR SALE', 0.14, '#c43a2c', 2.68 + up, -d / 2 + 0.27),
    ].map(merge)
}
/** Stands before the headquarters while somebody is being hired */
export const jobsGeometry = (side = 0) => merge([...[-1, 1].map(i => box(0.12, 1.5, 0.12, POST, i * 0.95, 0, 0)), box(2.4, 1.05, 0.1, '#fffdf5', 0, 1.1, 0), box(2.5, 0.12, 0.14, COLORS[side][0], 0, 2.12, 0), box(2.5, 0.12, 0.14, COLORS[side][0], 0, 1.02, 0), ...words('JOBS', 0.135, '#c43a2c', 1.3, 0.07)])
/** On its sign while nobody is there */
export const closedGeometry = (level = 0) => merge(words('CLOSED', 0.14, '#56665f', 2.68 + level * BOARD, -STAND.h / 2000 + 0.27))
/** Planks against the side of the garage */
export const planksGeometry = () => merge([0, 1, 2, 3, 4].map(i => box(2.3 - i % 2 * 0.2, 0.09, 0.28, i % 2 ? '#c99250' : PLANK, i % 2 * 0.06, (i >> 1) * 0.1, (i % 2 - 0.5) * 0.3)))
/** The ground of the scrap heap, and what nobody can use */
export const heapGeometry = () => merge([
    part(new CylinderGeometry(1.75, 1.95, 0.08, 18), '#b09a6c', [0, 0.04, 0], undefined, [1, 1, 0.8]), part(new TorusGeometry(0.36, 0.15, 7, 16), '#2b3236', [-1.15, 0.2, 0.75], [Math.PI / 2, 0, 0]), part(new TorusGeometry(0.36, 0.15, 7, 16), '#33383f', [-1.05, 0.42, 0.7], [Math.PI / 2 - 0.2, 0, 0]),
    box(0.6, 0.45, 0.45, '#8f9a94', 1.2, 0.05, 0.7, [0, 0.5, 0.15]), box(0.5, 0.3, 0.35, '#a86f3c', 0.6, 0.05, 1.05, [0, -0.3, 0]), box(0.9, 0.05, 0.5, '#7d8f8c', 0.1, 0.09, 1.1, [0.1, 0.2, 0]),
    limb([1.3, 0.1, -0.6], [0.7, 1.5, -0.9], 0.05, '#5a6468'), limb([-1.4, 0.1, -0.3], [-0.6, 0.9, -1], 0.05, '#8a5a33'),
])
/** One of a thing, as it lies about or is carried. What has no model of its own is a box in its colour */
export const thingGeometry = (what: ResourceId, color = '#a9b1b3'): BufferGeometry => {
    // in the office each kind is flat, and piled up
    if (what === 'metal') return merge([-0.3, 0, 0.3].flatMap(z => [box(1.15, 0.05, 0.2, '#b9c8cf', 0, 0.13, z), box(1.15, 0.13, 0.06, '#8fa3ad', 0, 0, z)]))
    if (what === 'wires') return merge([part(new TorusGeometry(0.34, 0.09, 7, 20), '#d9793a', [-0.08, 0.09, 0], [Math.PI / 2, 0, 0]), part(new TorusGeometry(0.21, 0.07, 7, 18), '#f0985a', [-0.08, 0.1, 0], [Math.PI / 2, 0, 0]), limb([0.22, 0.09, 0.2], [0.56, 0.05, 0.36], 0.04, '#f0985a')])
    if (what === 'chips') return merge([box(1, 0.06, 0.8, '#1f7a4e'), ...[-0.28, 0.12].flatMap(x => [-0.2, 0.18].map(z => box(0.26, 0.08, 0.22, '#22292c', x, 0.06, z))), box(0.1, 0.05, 0.6, '#ffcf1a', 0.41, 0.06, 0)])
    // a narrow cabinet with flat boxes in it
    if (what === 'server') return merge([box(0.62, 1, 0.5, '#2b3740'), box(0.66, 0.05, 0.54, '#3f4f5a', 0, 1), ...[0, 1, 2, 3, 4].map(i => box(0.54, 0.13, 0.03, '#5a6c78', 0, 0.09 + i * 0.18, 0.25)), ...[0, 1, 2, 3, 4].map(i => box(0.2, 0.03, 0.01, '#9fb2bd', -0.13, 0.14 + i * 0.18, 0.268))])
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
    // a disk in its paper sleeve, leaning back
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
