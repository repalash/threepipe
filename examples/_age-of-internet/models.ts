/** You, the garage and what is in it, from simple shapes: one geometry with vertex colours each */
import {
    BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry,
    Vector3,
} from 'threepipe'
import {BENCH, DOOR, GARAGE, PIECES, WALL} from './sim.js'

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

// ── you ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const SHIRT = '#0f8a8d', TROUSERS = '#40586b', SKIN = '#d9a077', HAIR = '#4a2c1a'
export type Pose = 'stand' | 'stepLeft' | 'stepRight' | 'carry' | 'carryLeft' | 'carryRight' | 'workLeft' | 'workRight'
const HANDS: Record<string, [V3, V3]> = {
    stand: [[-0.58, 1.12, 0.12], [0.58, 1.12, 0.12]], stepLeft: [[-0.55, 1.15, -0.25], [0.55, 1.15, 0.38]], stepRight: [[-0.55, 1.15, 0.38], [0.55, 1.15, -0.25]],
    carry: [[-0.55, 1.42, 0.75], [0.55, 1.42, 0.75]], workLeft: [[-0.3, 1.62, 0.8], [0.34, 1.4, 0.95]], workRight: [[-0.34, 1.4, 0.95], [0.3, 1.8, 0.7]],
}
/** Looks along +z */
export function youGeometry(pose: Pose): BufferGeometry {
    const [left, right] = HANDS[pose.startsWith('carry') ? 'carry' : pose], leg = pose.endsWith('Left') && !pose.startsWith('work') ? 0.32 : pose.endsWith('Right') && !pose.startsWith('work') ? -0.32 : 0
    return merge([
        limb([-0.2, 0.95, 0], [-0.2, 0.15, leg], 0.17, TROUSERS), limb([0.2, 0.95, 0], [0.2, 0.15, -leg], 0.17, TROUSERS),
        box(0.3, 0.2, 0.48, '#f4f1e6', -0.2, 0, leg + 0.07), box(0.3, 0.2, 0.48, '#f4f1e6', 0.2, 0, -leg + 0.07),
        part(new CapsuleGeometry(0.4, 0.62, 5, 14), SHIRT, [0, 1.38, 0], undefined, [1, 1, 0.82]),
        limb([-0.36, 1.72, 0], left, 0.135, SHIRT), limb([0.36, 1.72, 0], right, 0.135, SHIRT), ball(0.15, SKIN, ...left), ball(0.15, SKIN, ...right),
        ball(0.44, SKIN, 0, 2.42, 0.02), ball(0.475, HAIR, 0, 2.52, -0.08, [1, 0.9, 0.96]), ball(0.3, HAIR, 0.1, 2.86, 0.16, [1.1, 0.45, 0.8]),
        ball(0.06, '#1c2022', -0.15, 2.44, 0.43), ball(0.06, '#1c2022', 0.15, 2.44, 0.43),
    ])
}

// ── the garage ───────────────────────────────────────────────────────────────────────────────────────────────────────

const BRICK = '#b0583f', DARK_BRICK = '#96482f', CREAM = '#efe4c8', ROOF = '#0f8a8d', ROOF_DARK = '#0b7376'
const W = GARAGE.w / 1000, D = GARAGE.h / 1000, T = WALL / 1000, HIGH = 3.1, LOW = 0.4, RISE = 2.1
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
/** What always stands: the floor, the two far walls, and the feet of the two near ones */
export const garageGeometry = () => merge([
    box(W, 0.08, D, '#cfc6b2'), box(W, HIGH, T, BRICK, 0, 0, -D / 2 + T / 2), box(T, HIGH, D, BRICK, -W / 2 + T / 2, 0, 0),
    box(T, LOW, D, BRICK, W / 2 - T / 2, 0, 0), ...front(0, LOW), box(doorW + 0.3, 0.1, 1.5, '#cfc6b2', doorX, 0, D / 2 + 0.7),
    // tools on the back wall, a shelf, a lamp
    box(3.4, 1.1, 0.06, '#c99a5b', -1.4, 1.75, -D / 2 + T + 0.03), box(0.12, 0.7, 0.05, '#5a6468', -2.6, 1.95, -D / 2 + T + 0.09), box(0.4, 0.16, 0.06, '#5a6468', -2.6, 2.55, -D / 2 + T + 0.09),
    box(0.1, 0.75, 0.05, '#c43a2c', -2, 1.95, -D / 2 + T + 0.09), tube(0.2, 0.2, 0.05, '#ffcf1a', -1.4, 2.35, -D / 2 + T + 0.09, [Math.PI / 2, 0, 0]), box(0.55, 0.12, 0.05, '#5a6468', -0.7, 2.2, -D / 2 + T + 0.09),
    box(1.5, 0.08, 0.5, '#8a5a33', 2.7, 1.9, -D / 2 + T + 0.25), box(0.4, 0.4, 0.35, '#d99a4e', 2.4, 1.98, -D / 2 + T + 0.25), box(0.35, 0.28, 0.35, '#4a7fc0', 2.95, 1.98, -D / 2 + T + 0.25),
])
function front(from: number, to: number): Part[] {
    const left = doorX - doorW / 2 + W / 2, right = W / 2 - doorX - doorW / 2, h = to - from, z = D / 2 - T / 2
    return [box(left, h, T, BRICK, -W / 2 + left / 2, from, z), box(right, h, T, BRICK, W / 2 - right / 2, from, z)]
}
/** What goes out of the way while you are inside: the roof and the two near walls */
export function lidGeometry(): BufferGeometry {
    const over = 0.45, half = D / 2 + over, slope = Math.atan2(RISE, half), long = Math.hypot(half, RISE), left = doorX - doorW / 2 + W / 2
    const roof = (side: number) => part(new BoxGeometry(W + over * 2, 0.16, long + 0.08), side > 0 ? ROOF : ROOF_DARK, [0, HIGH + RISE / 2 - over * 0.25, side * half / 2], [side * slope, 0, 0])
    const seams = [-1, 1].flatMap(side => Array.from({length: 8}, (_, i) => part(new BoxGeometry(0.07, 0.08, long), ROOF_DARK, [-W / 2 + (i + 0.5) * W / 8, HIGH + RISE / 2 - over * 0.25 + 0.1, side * half / 2], [side * slope, 0, 0])))
    // the two ends under the roof, from thin steps
    const ends = Array.from({length: 14}, (_, i) => i).flatMap(i => {
        const h = RISE / 14, w = D * (1 - (i + 0.5) / 14) - 0.1
        return [-1, 1].map(s => box(T, h + 0.01, w, BRICK, s * (W / 2 - T / 2), HIGH - 0.02 + i * h * 0.93, 0))
    })
    return merge([
        roof(1), roof(-1), ...seams, ...ends, ...front(LOW, HIGH), box(doorW, 0.45, T, CREAM, doorX, HIGH - 0.45, D / 2 - T / 2), box(T, HIGH - LOW, D, BRICK, W / 2 - T / 2, LOW, 0),
        ...[-1, 1].map(s => box(0.16, HIGH, 0.1, CREAM, doorX + s * (doorW / 2 + 0.02), 0, D / 2 + 0.03)), box(doorW + 0.35, 0.16, 0.1, CREAM, doorX, HIGH - 0.5, D / 2 + 0.05),
        box(1.9, 1.15, 0.08, CREAM, -2, 1.25, D / 2 + 0.01), box(1.65, 0.9, 0.08, '#2f4d57', -2, 1.37, D / 2 + 0.03), box(0.08, 0.9, 0.1, CREAM, -2, 1.37, D / 2 + 0.04),
        ...bricks(left - 0.4, LOW, 1.2, -W / 2 + left / 2, D / 2 + 0.01), ...bricks(D - 0.4, LOW, HIGH, W / 2 + 0.01, 0, true),
    ])
}
export function benchGeometry(): BufferGeometry {
    const w = BENCH.w / 1000, d = BENCH.h / 1000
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
