/** The people, the garage and the house with what is in and around them, from simple shapes: one geometry with vertex colours each */
import {
    BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry,
    TorusGeometry, Vector3,
} from 'threepipe'
import {BED, BENCH, DOOR, FOOD_BOX, GARAGE, GARDENS, HOMES, PIECES, ResourceId, STAND, WALL, DESK, isA} from './sim.js'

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
const LOOKS: Record<string, Look> = {
    Rosa: {shirt: '#e2603f', trousers: '#6a3b52', shoes: '#33434d', skin: '#b67a50', hair: '#241a18', long: true},
    Omar: {shirt: '#e0a02e', trousers: '#4d5b34', shoes: '#5a3a22', skin: '#8f5d3b', hair: '#1c1512'},
    Kenji: {shirt: '#5a6fc0', trousers: '#33383f', shoes: '#f4f1e6', skin: '#e3b890', hair: '#17181c'},
    Ada: {shirt: '#8a5aa8', trousers: '#2f3f5c', shoes: '#f4f1e6', skin: '#edc3a2', hair: '#c9c4ba', long: true},
}
/** Somebody without a look of their own gets one of these, by their place in the list */
export const lookOf = (name: string, i: number): Look => LOOKS[name] ?? {...Object.values(LOOKS)[i % 4], shirt: ['#4f8f6b', '#b0604a', '#4a7fc0', '#a08a3a'][i % 4]}
const paintOf = (name: string): [string, string, string] => PAINT[name] ?? ['#6f8f7a', '#577362', '#8a5a33']
/** People from the town, in their coats */
export const TOWNSPEOPLE: Look[] = [
    {shirt: '#6f7a83', trousers: '#33383f', shoes: '#22292c', skin: '#d9a077', hair: '#7a3f22'},
    {shirt: '#a7937a', trousers: '#4a3f38', shoes: '#22292c', skin: '#7d4f33', hair: '#1c1512', long: true},
]
/** Those who work for you: all in your colour */
export const WORKPEOPLE: Look[] = [['#7d4f33', '#1c1512'], ['#f0c9a0', '#b5642c'], ['#d9a077', '#2b1d14'], ['#a56a43', '#1c1512'], ['#f0c9a0', '#d9b25a'], ['#c68a5e', '#5a3420']]
    .map(([skin, hair], i) => ({...YOU, trousers: '#5d5446', skin, hair, long: i % 2 === 0}))
/** Roof, its darker side, and door */
const PAINT: Record<string, [string, string, string]> = {Rosa: ['#d9593c', '#b5452c', '#2d6f74'], Omar: ['#d79a2b', '#b57f1f', '#6b7d3a'], Kenji: ['#4f67b8', '#3f5297', '#c9764f'], Ada: ['#7d5299', '#66417f', '#e0a02e']}
export type Pose = 'stand' | 'stepLeft' | 'stepRight' | 'carry' | 'carryLeft' | 'carryRight' | 'workLeft' | 'workRight' | 'sitLeft' | 'sitRight'
const HANDS: Record<string, [V3, V3]> = {
    stand: [[-0.58, 1.12, 0.12], [0.58, 1.12, 0.12]], stepLeft: [[-0.55, 1.15, -0.25], [0.55, 1.15, 0.38]], stepRight: [[-0.55, 1.15, 0.38], [0.55, 1.15, -0.25]],
    carry: [[-0.55, 1.42, 0.75], [0.55, 1.42, 0.75]], workLeft: [[-0.3, 1.62, 0.8], [0.34, 1.4, 0.95]], workRight: [[-0.34, 1.4, 0.95], [0.3, 1.8, 0.7]],
    sitLeft: [[-0.24, 1.78, 0.82], [0.24, 1.66, 0.86]], sitRight: [[-0.24, 1.66, 0.86], [0.24, 1.78, 0.82]],
}
/** Looks along +z */
export function personGeometry({shirt, trousers, shoes, skin, hair, long}: Look, pose: Pose): BufferGeometry {
    const [left, right] = HANDS[pose.startsWith('carry') ? 'carry' : pose], sits = pose.startsWith('sit'), walks = pose.startsWith('step') || pose.startsWith('carry')
    const leg = !walks ? 0 : pose.endsWith('Left') ? 0.32 : pose.endsWith('Right') ? -0.32 : 0
    const g = merge([
        ...sits ? [-0.2, 0.2].flatMap(x => [limb([x, 0.95, 0], [x, 0.95, 0.55], 0.17, trousers), limb([x, 0.95, 0.55], [x, 0.5, 0.55], 0.15, trousers), box(0.3, 0.2, 0.48, shoes, x, 0.4, 0.62)]) : [
            limb([-0.2, 0.95, 0], [-0.2, 0.15, leg], 0.17, trousers), limb([0.2, 0.95, 0], [0.2, 0.15, -leg], 0.17, trousers),
            box(0.3, 0.2, 0.48, shoes, -0.2, 0, leg + 0.07), box(0.3, 0.2, 0.48, shoes, 0.2, 0, -leg + 0.07),
        ],
        part(new CapsuleGeometry(0.4, 0.62, 5, 14), shirt, [0, 1.38, 0], undefined, [1, 1, 0.82]),
        limb([-0.36, 1.72, 0], left, 0.135, shirt), limb([0.36, 1.72, 0], right, 0.135, shirt), ball(0.15, skin, ...left), ball(0.15, skin, ...right),
        ball(0.44, skin, 0, 2.42, 0.02), ball(0.475, hair, 0, 2.52, -0.08, [1, 0.9, 0.96]), ball(0.3, hair, 0.1, 2.86, 0.16, long ? [0.1, 0.1, 0.1] : [1.1, 0.45, 0.8]),
        ...long ? [ball(0.44, hair, 0, 2.2, -0.2, [1, 1.25, 0.6]), ball(0.2, hair, 0, 2.98, -0.12)] : [],
        ball(0.06, '#1c2022', -0.15, 2.44, 0.43), ball(0.06, '#1c2022', 0.15, 2.44, 0.43),
    ])
    // on a chair one is lower
    return sits ? g.translate(0, -0.4, 0) : g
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
/** Your corner at the back of the garage: a bed, and a box for food. From the middle of the garage */
export function cornerGeometry(): BufferGeometry {
    const mx = GARAGE.x + GARAGE.w / 2, my = GARAGE.y + GARAGE.h / 2, x = (BED.x + BED.w / 2 - mx) / 1000, z = (BED.y + BED.h / 2 - my) / 1000, w = BED.w / 1000, d = BED.h / 1000, fx = (FOOD_BOX.x - mx) / 1000, fz = (FOOD_BOX.y - my) / 1000
    return merge([
        box(w, 0.3, d, '#8a5a33', x, 0.08, z), box(w, 0.75, 0.1, '#6f4526', x, 0.08, z - d / 2 + 0.05), box(w - 0.1, 0.2, d - 0.15, '#f3ead6', x, 0.36, z + 0.03), box(w - 0.3, 0.16, 0.42, '#fffdf5', x, 0.54, z - d / 2 + 0.38),
        box(w, 0.1, d * 0.58, '#4a7fc0', x, 0.52, z + d * 0.2), box(w + 0.02, 0.12, 0.2, '#f3ead6', x, 0.52, z - d * 0.1), box(1, 0.45, 0.65, '#c99250', fx, 0.08, fz), box(1.06, 0.06, 0.7, '#8a5a33', fx, 0.5, fz),
    ])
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

// ── the houses, and what is beside them ───────────────────────────────────────────────────────────────────────────────

export function houseGeometry(name: string): BufferGeometry {
    const {house} = HOMES[0], [roof, dark, door] = paintOf(name), w = house.w / 1000, d = house.h / 1000, high = 2.7, rise = 1.7, over = 0.4, half = d / 2 + over, slope = Math.atan2(rise, half), long = Math.hypot(half, rise), wall = '#f3ead6', frame = '#fffdf5'
    const pane = (x: number): Part[] => [box(1.3, 1.15, 0.08, frame, x, 0.95, d / 2 + 0.01), box(1.06, 0.9, 0.08, '#3d5f68', x, 1.08, d / 2 + 0.03), box(0.07, 0.9, 0.1, frame, x, 1.08, d / 2 + 0.04), box(1.4, 0.1, 0.22, dark, x, 0.85, d / 2 + 0.1)]
    return merge([
        box(w, high, d, wall), box(w + 0.1, 0.25, d + 0.1, '#cfc6b2'), box(w + 1.2, 0.06, 2.6, '#dccfb0', 0.4, 0, d / 2 + 1.2),
        ...[-1, 1].map(side => part(new BoxGeometry(w + over * 2, 0.18, long + 0.08), side > 0 ? roof : dark, [0, high + rise / 2 - over * 0.25, side * half / 2], [side * slope, 0, 0])),
        ...Array.from({length: 12}, (_, i) => box(w - 0.02, rise / 12 + 0.01, d * (1 - (i + 0.5) / 12) - 0.1, wall, 0, high - 0.02 + i * rise / 12 * 0.93)),
        box(0.7, 1.7, 0.7, '#b0583f', 1.6, high + 0.5, -0.9), box(0.84, 0.16, 0.84, '#8f4631', 1.6, high + 2.2, -0.9),
        box(1.2, 2.1, 0.08, frame, -1.7, 0, d / 2 + 0.01), box(0.98, 1.98, 0.08, door, -1.7, 0, d / 2 + 0.03), ball(0.07, '#ffcf1a', -1.35, 1, d / 2 + 0.1), ...pane(0.2), ...pane(1.9),
        ...[-1.1, 1.1].flatMap(z => [box(0.08, 1.15, 1.2, frame, w / 2 + 0.01, 0.95, z), box(0.08, 0.9, 0.96, '#3d5f68', w / 2 + 0.03, 1.08, z)]),
    ])
}
const chair = (x: number, side: number) => [
    box(0.62, 0.08, 0.62, '#8a5a33', x, 0.42, 0), box(0.08, 0.75, 0.62, '#8a5a33', x + side * 0.3, 0.42, 0), ...[-1, 1].flatMap(i => [-1, 1].map(z => box(0.07, 0.42, 0.07, '#6f4526', x + i * 0.26, 0, z * 0.26))),
]
/** Windows with a light behind them */
export const windowsGeometry = () => {
    const {house} = HOMES[0], w = house.w / 1000, d = house.h / 1000
    return merge([...[0.2, 1.9].map(x => box(1.02, 0.86, 0.02, '#ffd977', x, 1.1, d / 2 + 0.075)), ...[-1.1, 1.1].map(z => box(0.02, 0.86, 0.92, '#ffd977', w / 2 + 0.075, 1.1, z))])
}
export const lampGeometry = () => merge([box(0.05, 0.42, 0.05, '#fff1b8'), ball(0.13, '#fff1b8', 0, 0.48, 0)])
/** The table, and what stays beside it whatever happens */
export function tableGeometry(name: string): BufferGeometry {
    const w = HOMES[0].table.w / 1000, d = HOMES[0].table.h / 1000, table = [box(w, 0.1, d, '#c98f52', 0, 0.82, 0), ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.1, 0.82, 0.1, '#8a5a33', x * (w / 2 - 0.08), 0, z * (d / 2 - 0.08))))]
    if (name === 'Rosa') return merge([
        // pages that went wrong
        ...table, ...chair(1.15, 1), ...[[1, 1], [1.35, 1.3], [1.6, 0.9], [1.05, 1.45], [1.9, 1.25], [0.85, 0.75]].map(([x, z], i) => part(new SphereGeometry(0.12, 5, 4), i % 2 ? '#fffdf5' : '#ece7d8', [x, 0.12, z], [i, i * 2, 0])),
        box(0.36, 0.1, 0.46, '#fffdf5', -0.1, 0.92, 0.47),
    ])
    // a stand under a cloth, and the tree the apples are from
    if (name === 'Omar') return merge([
        ...table, box(w + 0.06, 0.7, d + 0.06, '#f3ead6', 0, 0.2, 0), ...[-2, 0, 2].map(i => box(w + 0.1, 0.7, 0.24, '#c43a2c', 0, 0.2, i * 0.28)), box(w + 0.12, 0.05, d + 0.12, '#c98f52', 0, 0.9, 0),
        tube(0.16, 0.24, 1.5, '#7a5636', 2.5, 0.75, 0.3), ball(1.05, '#6d9c48', 2.5, 2.2, 0.3), ball(0.75, '#7aab52', 2.0, 1.9, 0.75), ball(0.7, '#5f8c3e', 3.05, 2.5, 0.05),
        ...[[1.75, 1.7, 1.42], [2.2, 2.35, 1.32], [2.75, 1.9, 1.3], [3.3, 2.2, 0.85], [2.6, 2.8, 1.05], [1.6, 2.2, 1.2]].map(([x, y, z]) => ball(0.13, '#c4372a', x, y, z)),
    ])
    // a chair for somebody to play with, and nobody in it
    if (name === 'Kenji') return merge([...table, ...chair(1.15, 1), ...chair(-1.15, -1)])
    if (name !== 'Ada') return merge([...table, ...chair(1.15, 1)])
    return merge([
        ...table, ...chair(1.15, 1), ...[-1, 0, 1].map(i => limb([2.7, 1.3, 0.5], [2.7 + Math.sin(i * 2.1) * 0.6, 0, 0.5 + Math.cos(i * 2.1) * 0.6], 0.045, '#8a5a33')),
        limb([2.35, 1.05, 0.75], [3.15, 1.95, 0.1], 0.16, '#f4f1e6'), limb([3.1, 1.9, 0.14], [3.3, 2.12, -0.02], 0.2, '#c9a227'), limb([2.2, 0.88, 0.87], [2.4, 1.1, 0.71], 0.08, '#c9a227'),
    ])
}
/** What a computer takes the place of, looked at from +z */
export function workGeometry(name: string): BufferGeometry {
    if (name === 'Kenji') return merge([
        box(0.76, 0.06, 0.76, '#5f3c20'), ...Array.from({length: 64}, (_, i) => i).filter(i => (i + (i >> 3)) % 2).map(i => box(0.085, 0.02, 0.085, '#efe4c8', (i % 8 - 3.5) * 0.085, 0.055, ((i >> 3) - 3.5) * 0.085)),
        ...[[-3, 3], [-1, 2], [1, 3], [2, 1], [3, 3]].map(([x, z]) => tube(0.02, 0.04, 0.16, '#fffdf5', (x + 0.5) * 0.085, 0.14, (z + 0.5) * 0.085, undefined, 8)),
        ...[[-3, -4], [-2, -2], [0, -4], [1, -3], [3, -4]].map(([x, z]) => tube(0.02, 0.04, 0.16, '#22292c', (x + 0.5) * 0.085, 0.14, (z + 0.5) * 0.085, undefined, 8)),
    ])
    if (name === 'Ada') return merge([box(0.5, 0.02, 0.66, '#fffdf5', -0.32, 0, 0.05, [0, 0.2, 0]), box(0.5, 0.02, 0.66, '#f3ead6', 0.3, 0.01, 0, [0, -0.15, 0]), box(0.34, 0.16, 0.4, '#fffdf5', 0.05, 0, -0.3), ...[0, 1, 2, 3, 4].map(i => box(0.34, 0.01, 0.03, '#40586b', 0.3, 0.032, -0.2 + i * 0.1, [0, -0.15, 0]))])
    // Omar's scraps of paper
    if (name === 'Omar') return merge([[-0.3, 0.05, 0.4], [0, -0.2, -0.3], [0.25, 0.1, 0.8], [-0.05, 0.2, 1.4]].map(([x, z, a], i) => box(0.2, 0.012, 0.16, i % 2 ? '#fffdf5' : '#efe4c8', x, 0.02 + i * 0.004, z, [0, a, 0])))
    return typewriterGeometry()
}
/** Words of little blocks: five rows of three */
const LETTERS: Record<string, string> = {J: '001001001101010', B: '110101110101110', C: '011100100100011', D: '110101101101110', F: '111100110100100', O: '010101101101010', R: '110101110101101', S: '011100010001110', A: '010101111101101', L: '100100100100111', T: '111010010010010', W: '101101111111101', N: '101111111111101', E: '111100110100111'}
const words = (text: string, k: number, color: string, y: number, z: number): Part[] => [...text].flatMap((l, i) => [...LETTERS[l] ?? ''].flatMap((on, n) =>
    on === '1' ? [box(k * 0.98, k * 0.98, 0.06, color, (i * 4 + n % 3 - (text.length * 4 - 1) / 2 + 0.5) * k, y + (4 - Math.floor(n / 3)) * k, z)] : []))
const PLANK = '#d3a062', POST = '#8a5a33'
/** The stand, in the order you build it */
export const STAND_TOP = 0.95
export const standGeometries = (): BufferGeometry[] => {
    const w = STAND.w / 1000, d = STAND.h / 1000
    return [
        [-1, 0, 1].flatMap(x => [-1, 1].map(z => box(0.14, STAND_TOP - 0.1, 0.14, POST, x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12)))),
        [-1, 0, 1].map(i => box(w, 0.1, d / 3 - 0.02, i ? PLANK : '#c99250', 0, STAND_TOP - 0.1, i * d / 3)),
        [-1, 1].map(x => box(0.13, 2.45, 0.13, POST, x * (w / 2 - 0.35), STAND_TOP, -d / 2 + 0.1)),
        [box(w + 0.5, 1.05, 0.1, '#fffdf5', 0, 2.5, -d / 2 + 0.2), box(w + 0.6, 0.1, 0.12, '#c43a2c', 0, 3.52, -d / 2 + 0.2), box(w + 0.6, 0.1, 0.12, '#c43a2c', 0, 2.42, -d / 2 + 0.2)],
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
    // a sheet on a stick
    if (what === 'post') return merge([box(0.09, 1.7, 0.09, POST), box(0.95, 0.72, 0.05, '#fffdf5', 0, 0.98, 0.07), box(0.95, 0.12, 0.055, '#e08a2c', 0, 1.6, 0.07), ...words('JOB', 0.062, '#33434d', 1.2, 0.11)])
    // a disk in its paper sleeve, leaning back
    if (isA(what, 'programs')) return merge([box(0.36, 0.36, 0.02, '#22292c', 0, 0.07, 0, [-0.16, 0, 0]), box(0.38, 0.26, 0.035, color, 0, 0, 0.012, [-0.16, 0, 0]), box(0.24, 0.1, 0.01, '#fffdf5', 0, 0.09, 0.022, [-0.16, 0, 0])])
    return merge([box(0.5, 0.4, 0.45, color), box(0.52, 0.06, 0.12, '#fffdf5', 0, 0.36)])
}
/** Your desk, for the computer that you keep */
export function deskGeometry(): BufferGeometry {
    const w = DESK.w / 1000, d = DESK.h / 1000
    return merge([box(w, 0.09, d, '#d9b98a', 0, 0.83, 0), ...[-1, 1].map(x => box(0.09, 0.83, d - 0.1, '#b08a58', x * (w / 2 - 0.08), 0, 0)), box(w - 0.2, 0.42, 0.05, '#b08a58', 0, 0.4, -d / 2 + 0.08)])
}
/** The box beside a table where finished pieces lie */
export const crateGeometry = () => merge([box(1.16, 0.42, 0.56, '#c99250'), ...[0.04, 0.24].map(y => box(1.2, 0.13, 0.6, PLANK, 0, y)), box(1.24, 0.05, 0.64, '#8a5a33', 0, 0.42)])
/** The way to the town, and a sign that says so */
export const signpostGeometry = () => merge([box(0.13, 2.1, 0.13, POST), box(2.15, 0.72, 0.09, '#fffdf5', -0.15, 1.45, 0.08), ...words('TOWN', 0.105, '#33434d', 1.55, 0.14).map(p => ({...p, geometry: p.geometry.translate(-0.15, 0, 0)})), part(new CylinderGeometry(0.51, 0.51, 0.09, 3), '#fffdf5', [-1.4, 1.81, 0.08], [Math.PI / 2, -Math.PI / 6, 0])])
const bench = (x: number, z: number, turn: number): Part[] => [
    box(1.2, 0.09, 0.42, '#b9804a', 0, 0.42), box(1.2, 0.4, 0.07, '#b9804a', 0, 0.6, -0.2), ...[-0.48, 0.48].map(i => box(0.09, 0.42, 0.38, '#5a6468', i)),
].map(p => ({...p, geometry: p.geometry.rotateY(turn).translate(x, 0, z)}))
const bush = (x: number, z: number, r: number, color: string) => ball(r, color, x, r * 0.6, z, [1, 0.85, 1])
/** A garden, from its middle: a hedge with a way in on each side, benches, and a pond or flowers. The first has the pond */
export function gardenGeometry(i: number): BufferGeometry {
    const g = GARDENS[i], w = g.w / 1000, d = g.h / 1000, mw = g.middle.w / 2000, md = g.middle.h / 2000, out: Part[] = [], colors = ['#f0502f', '#ffcf1a', '#fffaf0', '#c45fb0']
    out.push(box(w, 0.03, d, '#b9cc74'), part(new CylinderGeometry(1, 1, 0.03, 36), '#dfcf9d', [0, 0.03, 0], undefined, [mw + 1, 1, md + 1]))
    for (const s of [-1, 1]) for (let x = -w / 2; x <= w / 2; x += 0.55) if (Math.abs(x) > 1.1) out.push(bush(x, s * d / 2, 0.36, x * 7 % 2 > 1 ? '#5f8c3e' : '#6d9c48'))
    for (const s of [-1, 1]) for (let z = -d / 2 + 0.5; z < d / 2 - 0.3; z += 0.55) if (Math.abs(z) > 1.1) out.push(bush(s * w / 2, z, 0.36, z * 7 % 2 > 1 ? '#6d9c48' : '#5f8c3e'))
    if (i === 0) {
        out.push(part(new CylinderGeometry(1, 1.04, 0.16, 32), '#cfc6b2', [0, 0.08, 0], undefined, [mw + 0.1, 1, md + 0.1]), part(new CylinderGeometry(1, 1, 0.02, 32), '#5fb4cf', [0, 0.165, 0], undefined, [mw - 0.06, 1, md - 0.06]))
        for (const [x, z] of [[-0.6, 0.2], [0.5, -0.3], [0.2, 0.45]]) out.push(tube(0.2, 0.2, 0.02, '#6d9c48', x, 0.185, z), ball(0.07, '#fff0f5', x + 0.05, 0.22, z))
    } else {
        out.push(box(mw * 2, 0.24, md * 2, '#8a5a33'), box(mw * 2 - 0.16, 0.05, md * 2 - 0.16, '#5f4026', 0, 0.22))
        for (let k = 0; k < 40; k++) {
            const x = (k % 8 - 3.5) * 0.3, z = ((k >> 3) - 2) * 0.32
            out.push(tube(0.02, 0.02, 0.3, '#5f8c3e', x, 0.4, z, undefined, 5), ball(0.11, colors[(k >> 3) % 4], x, 0.56 + k % 3 * 0.04, z))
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
