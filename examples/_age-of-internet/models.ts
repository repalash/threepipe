/** The people, from simple shapes: one geometry with vertex colours for each kind */
import {
    BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry,
    TorusGeometry, Vector3,
} from 'threepipe'
import type {UnitKind} from './sim.js'

type V3 = [number, number, number]
interface Part {geometry: BufferGeometry, color: string}
const part = (geometry: BufferGeometry, color: string, at: V3, turn: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): Part =>
    ({geometry: geometry.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale))), color})
/** A box that stands on y */
const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, turn?: V3) => part(new BoxGeometry(w, h, d), color, [x, y + h / 2, z], turn)
const ball = (r: number, color: string, x: number, y: number, z: number, scale?: V3) => part(new SphereGeometry(r, 12, 9), color, [x, y, z], undefined, scale)
const tube = (r1: number, r2: number, h: number, color: string, x: number, y: number, z: number, turn?: V3, sides = 12) => part(new CylinderGeometry(r1, r2, h, sides), color, [x, y, z], turn)
const wheel = (r: number, x: number, y: number, z: number) => part(new TorusGeometry(r, r * 0.26, 6, 16), '#22292c', [x, y, z], [0, Math.PI / 2, 0])
/** A limb from a to b */
const limb = (a: V3, b: V3, r: number, color: string): Part => {
    const from = new Vector3(...a), to = new Vector3(...b), d = to.clone().sub(from), q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize())
    return {geometry: new CylinderGeometry(r, r, d.length(), 8).applyMatrix4(new Matrix4().compose(from.add(to).multiplyScalar(0.5), q, new Vector3(1, 1, 1))), color}
}

interface Look {shirt: string, trousers: string, skin: string, hair: string, left: V3, right: V3, sits?: boolean, beard?: boolean, longHair?: boolean}
function person({shirt, trousers, skin, hair, left, right, sits, beard, longHair}: Look, up = 0, back = 0): Part[] {
    const at = (p: V3): V3 => [p[0], p[1] + up, p[2] + back]
    const o = (x: number, y: number, z: number): V3 => at([x, y, z])
    return [
        ...sits ? [
            limb(o(-0.2, 0.95, 0), o(-0.24, 0.85, 0.5), 0.17, trousers), limb(o(0.2, 0.95, 0), o(0.24, 0.85, 0.5), 0.17, trousers),
            limb(o(-0.24, 0.85, 0.5), o(-0.24, 0.35, 0.5), 0.15, trousers), limb(o(0.24, 0.85, 0.5), o(0.24, 0.35, 0.5), 0.15, trousers),
        ] : [
            tube(0.17, 0.15, 0.8, trousers, -0.2, 0.5, 0), tube(0.17, 0.15, 0.8, trousers, 0.2, 0.5, 0),
            box(0.3, 0.2, 0.48, '#22292c', -0.2, 0, 0.07), box(0.3, 0.2, 0.48, '#22292c', 0.2, 0, 0.07),
        ],
        part(new CapsuleGeometry(0.4, 0.62, 5, 12), shirt, o(0, 1.38, 0), undefined, [1, 1, 0.82]),
        limb(o(-0.36, 1.72, 0), at(left), 0.135, shirt), limb(o(0.36, 1.72, 0), at(right), 0.135, shirt), ball(0.15, skin, ...at(left)), ball(0.15, skin, ...at(right)),
        ball(0.44, skin, ...o(0, 2.42, 0.02)), ball(0.475, hair, ...o(0, 2.5, -0.07), [1, 0.9, 0.96]),
        ...longHair ? [ball(0.42, hair, ...o(0, 2.2, -0.2), [1, 1.3, 0.6])] : [], ...beard ? [ball(0.3, hair, ...o(0, 2.2, 0.22), [1, 1.1, 0.75])] : [],
        ball(0.06, '#1c2022', ...o(-0.15, 2.44, 0.43)), ball(0.06, '#1c2022', ...o(0.15, 2.44, 0.43)),
    ]
}

/** Everybody looks along +z */
const LOOKS: Record<UnitKind, (team: string) => Part[]> = {
    intern: team => [
        ...person({shirt: '#f4f1e6', trousers: '#40586b', skin: '#d9a077', hair: '#6b3f22', left: [-0.35, 1.35, 0.6], right: [0.35, 1.35, 0.6]}),
        box(0.75, 0.5, 0.07, '#aab3b5', 0, 1.35, 0.72), box(0.6, 0.34, 0.02, '#8fe0e6', 0, 1.43, 0.67), box(0.55, 0.85, 0.32, team, 0, 1.15, -0.5),
        box(0.1, 0.7, 0.04, team, -0.13, 1.3, 0.33), box(0.1, 0.7, 0.04, team, 0.13, 1.3, 0.33),
    ],
    courier: team => [
        ...person({shirt: team, trousers: '#2f3b40', skin: '#c98d62', hair: '#2a1d1a', left: [-0.35, 1.45, 0.75], right: [0.35, 1.45, 0.75], sits: true}, 0.45, -0.15),
        tube(0.5, 0.5, 0.22, team, 0, 3.2, -0.18), box(0.5, 0.06, 0.4, team, 0, 3.07, 0.3), wheel(0.5, 0, 0.55, 1.15), wheel(0.5, 0, 0.55, -1.15),
        limb([0, 0.55, -1.15], [0, 1.25, -0.25], 0.07, '#ffcf1a'), limb([0, 0.55, 1.15], [0, 1.6, 0.8], 0.07, '#ffcf1a'), limb([0, 1.25, -0.25], [0, 1.35, 0.85], 0.07, '#ffcf1a'),
        limb([-0.45, 1.75, 0.7], [0.45, 1.75, 0.7], 0.05, '#22292c'), box(0.95, 0.8, 0.9, '#d99a4e', 0, 1.45, -1.2),
    ],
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

/** People of the city: plain clothes, nobody's colours */
const CITIZENS: Look[] = [
    {shirt: '#c9764f', trousers: '#4a4f55', skin: '#e0b08a', hair: '#6b3f22', left: [-0.6, 1.15, 0.2], right: [0.6, 1.15, 0.2]},
    {shirt: '#8d6a9f', trousers: '#3d4a63', skin: '#a8714a', hair: '#1f1a17', left: [-0.6, 1.15, 0.2], right: [0.6, 1.15, 0.2], longHair: true},
    {shirt: '#e6dcc0', trousers: '#6b5a42', skin: '#d9a077', hair: '#c9c4b8', left: [-0.6, 1.15, 0.2], right: [0.6, 1.15, 0.2]},
]
export const CITIZEN_LOOKS = CITIZENS.length
export const unitGeometry = (kind: UnitKind, team: string) => merge(LOOKS[kind](team))
export const citizenGeometry = (look: number) => merge(person(CITIZENS[look]))
