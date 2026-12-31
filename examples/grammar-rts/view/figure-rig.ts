import {BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, IcosahedronGeometry, Matrix3, Matrix4, Quaternion, Vector3} from 'threepipe'

// The period figures of the Meadow port (Palash's river study, rp18: port-tailor.js's lofted clothes and port-life.js's
// `figure` and its joints), as one skinned geometry per kind of figure. The port draws a person as instanced boxes,
// blobs, bars, posts and lofted garments, each owned by a joint; here those pieces are merged into one geometry whose
// vertices carry their joint (rigid skinning: one bone a vertex, weight 1), a colour slot (the person's skin, hair,
// coat, cloth, or a fixed colour) and an item (0: always drawn; a tool, a load, a hat, a helmet: drawn when the
// instance's mask has its bit). The joints are the port's (base → chest → look → head; base → hip → knee → foot;
// chest → arm → elbow) with a hand (wrist) on each forearm for what is held; their poses are functions of time
// (the port's walk and idle, and the game's work, fight, ride and death), baked at 30 frames a second into a bone
// texture (figures.ts). Plain three.js types only: this file runs in Node (the unit tests).

// ---------------------------------------------------------------------------------------------------------------
// port-tailor.js: a garment is a loft of horizontal bands (elevation, half-width, half-depth, forward offset, in
// metres on a 1.73 m figure), pleated, its seams and hems shaded through the vertex colours

/** the loft's segments round, times this (the far figures' shapes are made at half) */
let LOFT_DETAIL = 1
function loft(bands: number[][], pleat = 0, N0 = 12, arc = Math.PI): BufferGeometry {
    const N = Math.max(6, Math.round(N0 * LOFT_DETAIL / 2) * 2)
    const points: number[] = [], indices: number[] = [], colors: number[] = []
    for (const [j, [y, w, d, z = 0]] of bands.entries()) {
        for (let i = 0; i <= N; i++) {
            const a = (2 * i / N - 1) * arc
            const fold = Math.cos(8 * a + 0.28 * j) + 0.37 * Math.cos(5 * a - 0.31 * j)
            const f = 1 + pleat * fold * (1 - j / bands.length)
            // gentle seam and occlusion tones break up the solid cloth silhouette
            const lum = Math.min(1, 0.91 + pleat * 1.9 * fold - (j === 0 ? 0.17 : 0) - (j === bands.length - 1 ? 0.09 : 0))
            colors.push(lum, lum, lum)
            points.push(w * Math.sin(a) * f, y, z + d * Math.cos(a) * f)
            if (!j || i === N) continue
            const k = j * (N + 1) + i
            indices.push(k - N - 1, k - N, k, k - N, k + 1, k)
        }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    if (arc === Math.PI) {
        // the closed seam at the back: its two columns share a normal
        const n = geo.attributes.normal as BufferAttribute, a = new Vector3(), b = new Vector3()
        for (let i = 0; i < n.count; i += N + 1) {
            a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, i + N)).normalize()
            for (const j of [i, i + N]) n.setXYZ(j, a.x, a.y, a.z)
        }
    }
    return geo
}

/** port-tailor.js `clothing`'s shapes, and the game's armour and headgear in the same manner */
const makeShapes = (): Record<string, BufferGeometry> => ({
    tabard: loft([[0.168, 0.352, 0.378], [0.201, 0.354, 0.375], [0.351, 0.308, 0.322], [0.678, 0.278, 0.241], [0.878, 0.229, 0.185], [1.016, 0.187, 0.168]], 0.034, 14, 0.627),
    gorget: loft([[1.279, 0.221, 0.153, 0.016], [1.328, 0.201, 0.147, 0.012], [1.379, 0.136, 0.119], [1.409, 0.092, 0.096]], 0.042, 20, 1.21),
    mantle: loft([[0.437, 0.299, 0.208, -0.157], [0.461, 0.318, 0.214, -0.153], [0.511, 0.311, 0.208, -0.146], [0.839, 0.281, 0.182, -0.114], [1.108, 0.263, 0.183, -0.069], [1.259, 0.293, 0.167, -0.04], [1.343, 0.244, 0.147, -0.013], [1.391, 0.126, 0.106]], 0.054, 28),
    waist: loft([[0.973, 0.18, 0.156, 0.003], [0.981, 0.185, 0.157, 0.003], [1.028, 0.181, 0.154, 0.004], [1.035, 0.176, 0.153, 0.005]], 0, 20),
    hairline: loft([[1.412, 0.078, 0.059, -0.051], [1.459, 0.108, 0.082, -0.055], [1.507, 0.115, 0.088, -0.051], [1.567, 0.113, 0.093, -0.045], [1.633, 0.106, 0.105, -0.017], [1.675, 0.085, 0.087], [1.705, 0.008, 0.008]], 0.059, 20),
    load: loft([[-0.32, 0.015, 0.021], [-0.304, 0.13, 0.151], [-0.247, 0.171, 0.183], [-0.09, 0.188, 0.2], [0.117, 0.176, 0.193], [0.247, 0.152, 0.173], [0.292, 0.109, 0.123], [0.357, 0.041, 0.048], [0.403, 0.082, 0.081], [0.41, 0.027, 0.02]], 0.051, 18),
    doublet: loft([[0.744, 0.215, 0.175], [0.771, 0.224, 0.178], [0.87, 0.204, 0.164], [1, 0.159, 0.128], [1.19, 0.213, 0.155, 0.023], [1.29, 0.231, 0.14, 0.015], [1.357, 0.185, 0.104], [1.396, 0.085, 0.09]], 0.024, 16),
    skirt: loft([[0.071, 0.371, 0.337, -0.014], [0.12, 0.36, 0.336, -0.011], [0.37, 0.299, 0.275], [0.68, 0.25, 0.212], [0.86, 0.214, 0.166], [1.03, 0.155, 0.128]], 0.084, 32),
    cloak: loft([[0.52, 0.308, 0.175, -0.21], [0.57, 0.296, 0.166, -0.21], [0.9, 0.245, 0.16, -0.151], [1.263, 0.277, 0.128, -0.088], [1.37, 0.17, 0.123, -0.035], [1.406, 0.082, 0.08]], 0.075, 24),
    slacks: loft([[0.433, 0.073, 0.074], [0.467, 0.075, 0.081], [0.479, 0.092, 0.1], [0.533, 0.112, 0.128], [0.58, 0.115, 0.133], [0.71, 0.116, 0.132], [0.867, 0.098, 0.104]], 0.035),
    boot: loft([[0.084, 0.051, 0.061], [0.158, 0.049, 0.053], [0.31, 0.069, 0.08, -0.011], [0.357, 0.066, 0.075, -0.008], [0.381, 0.08, 0.081], [0.414, 0.082, 0.084], [0.421, 0.071, 0.075], [0.456, 0.075, 0.076]]),
    upper: loft([[1.032, 0.057, 0.062], [1.086, 0.072, 0.077], [1.203, 0.091, 0.099], [1.288, 0.096, 0.1], [1.342, 0.071, 0.069], [1.364, 0.013, 0.012]], 0.063),
    cuff: loft([[0.786, 0.046, 0.044, 0.055], [0.816, 0.048, 0.045, 0.05], [0.828, 0.061, 0.062, 0.047], [0.878, 0.066, 0.068, 0.038], [0.944, 0.068, 0.066, 0.017], [1.059, 0.062, 0.061]]),
    face: loft([[1.412, 0.032, 0.043, 0.036], [1.438, 0.066, 0.075, 0.034], [1.489, 0.089, 0.096, 0.017], [1.56, 0.096, 0.105, 0.012], [1.637, 0.091, 0.098], [1.683, 0.061, 0.069], [1.702, 0.008, 0.008]]),
    beard: loft([[1.375, 0.026, 0.028, 0.079], [1.432, 0.072, 0.052, 0.069], [1.475, 0.082, 0.056, 0.062], [1.503, 0.069, 0.024, 0.095]]),
    bonnet: loft([[1.426, 0.103, 0.084, -0.034], [1.57, 0.119, 0.126, -0.024], [1.64, 0.132, 0.142, -0.018], [1.709, 0.091, 0.097, -0.017], [1.726, 0.006, 0.006]]),
    felt: loft([[1.6, 0.186, 0.192], [1.615, 0.187, 0.191], [1.621, 0.108, 0.119], [1.701, 0.096, 0.101], [1.725, 0.077, 0.092], [1.729, 0, 0]], 0.006, 24),
    cap: loft([[1.591, 0.109, 0.122], [1.615, 0.114, 0.126], [1.63, 0.154, 0.166, 0.019], [1.667, 0.16, 0.161, 0.011], [1.694, 0.141, 0.143, 0.01], [1.722, 0.092, 0.091], [1.724, 0, 0]], 0.027, 20),
    basket: loft([[0, 0.106, 0.11], [0.026, 0.144, 0.146], [0.074, 0.158, 0.16], [0.084, 0.165, 0.169], [0.094, 0.163, 0.165], [0.21, 0.196, 0.196], [0.222, 0.213, 0.214], [0.255, 0.207, 0.204], [0.255, 0.186, 0.18], [0.224, 0.16, 0.155]], 0.023),
    // the soldiers' (the game's, in the tailor's manner): a tabard front and back, a hood, helmets by age, a breastplate
    surcoat: loft([[0.58, 0.25, 0.215, 0.004], [0.6, 0.252, 0.216, 0.004], [0.87, 0.222, 0.182], [1.0, 0.176, 0.146], [1.19, 0.228, 0.172, 0.023], [1.29, 0.244, 0.154, 0.015], [1.35, 0.196, 0.114]], 0.03, 18, 0.74),
    hood: loft([[1.3, 0.2, 0.17, -0.02], [1.36, 0.17, 0.15, -0.02], [1.44, 0.125, 0.12, -0.03], [1.56, 0.13, 0.13, -0.035], [1.66, 0.12, 0.125, -0.04], [1.73, 0.08, 0.09, -0.05], [1.78, 0.02, 0.03, -0.09]], 0.04, 22),
    coif: loft([[1.62, 0.112, 0.122], [1.66, 0.114, 0.124], [1.7, 0.1, 0.11], [1.73, 0.07, 0.078], [1.745, 0, 0]], 0.0, 18),
    kettle: loft([[1.585, 0.205, 0.212], [1.597, 0.206, 0.213], [1.604, 0.118, 0.13], [1.66, 0.118, 0.128], [1.72, 0.098, 0.104], [1.765, 0.05, 0.052], [1.778, 0, 0]], 0, 22),
    nasal: loft([[1.555, 0.112, 0.124], [1.585, 0.118, 0.13], [1.66, 0.104, 0.114], [1.74, 0.06, 0.064], [1.8, 0.012, 0.012], [1.805, 0, 0]], 0, 18),
    aventail: loft([[1.31, 0.19, 0.155, -0.01], [1.36, 0.15, 0.13, -0.015], [1.45, 0.118, 0.115, -0.02], [1.56, 0.115, 0.122, -0.01]], 0.02, 20, 2.35),
    greathelm: loft([[1.395, 0.108, 0.13, 0.012], [1.42, 0.12, 0.145, 0.012], [1.62, 0.124, 0.15, 0.01], [1.71, 0.12, 0.14, 0.004], [1.745, 0.092, 0.108], [1.752, 0, 0]], 0, 20),
})
const SHAPES = makeShapes()
LOFT_DETAIL = 0.5
/** the far figures' garments: half the segments round */
const SHAPES_FAR = makeShapes()
LOFT_DETAIL = 1

// ---------------------------------------------------------------------------------------------------------------
// the joints

/** The joints' indices in the bone texture (side −1 is the figure's right: it faces +z, so its right is −x) */
export const J = {base: 0, chest: 1, look: 2, head: 3, hip: (s: number) => s < 0 ? 4 : 7, knee: (s: number) => s < 0 ? 5 : 8, foot: (s: number) => s < 0 ? 6 : 9,
    arm: (s: number) => s < 0 ? 10 : 13, elbow: (s: number) => s < 0 ? 11 : 14, hand: (s: number) => s < 0 ? 12 : 15} as const
export const JOINTS = 16

/** The colour slots: a fixed colour (the vertex's), or the instance's skin, hair, coat (the owner's colour mixed in) or cloth */
export const SLOT = {fixed: 0, skin: 1, hair: 2, coat: 3, cloth: 4} as const

/** The items: bit (k − 1) of an instance's mask shows item k; item 0 is always drawn */
export const ITEM = {
    beard: 1, cap: 2, felt: 3, bonnet: 4, satchel: 5, cloak: 6,
    axe: 7, pick: 8, hammer: 9, hoe: 10, rod: 11, basket: 12,
    loadFood: 13, loadWood: 14, loadStone: 15, loadOre: 16,
    coif: 17, kettle: 18, nasal: 19, greathelm: 20, tabard: 21, plate: 22, apron: 23, knife: 24,
} as const
export const bit = (item: number) => item ? 2 ** (item - 1) : 0

/** A pose: the joints' angles (radians); per side [right, left] */
export interface Pose {
    /** the whole figure: raised (m), forward (m), pitched about the heels (a fall backward is negative), turned */
    rootY: number, rootZ: number, pitch: number, yaw: number
    lean: number, twist: number, bend: number, look: number, nod: number
    thigh: [number, number], spread: [number, number], shin: [number, number], foot: [number, number]
    arm: [number, number], out: [number, number], elbow: [number, number], wrist: [number, number]
}

const rest = (): Pose => ({rootY: 0, rootZ: 0, pitch: 0, yaw: 0, lean: 0, twist: 0, bend: 0, look: 0, nod: 0,
    thigh: [-0.033 - 0.094, -0.033 + 0.094], spread: [0, 0], shin: [0.072, 0.072], foot: [0.06, -0.04],
    arm: [0.13, 0.13], out: [0.04, 0.04], elbow: [-0.308, -0.308], wrist: [0, 0]})

const _a = new Matrix4(), _b = new Matrix4(), _c = new Matrix4(), _e = new Euler()

/** port-life.js `joint`: the parent's matrix, then a turn about a pivot (x, y, z) */
function joint(out: Matrix4, parent: Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    _e.set(rx, ry, rz, 'ZYX')
    return out.copy(parent).multiply(_a.makeTranslation(x, y, z)).multiply(_b.makeRotationFromEuler(_e)).multiply(_c.makeTranslation(-x, -y, -z))
}

/** The joints' matrices (in the figure's frame, its feet at the origin) of a pose */
export function posed(p: Pose, out: Matrix4[] = Array.from({length: JOINTS}, () => new Matrix4())): Matrix4[] {
    const id = new Matrix4()
    // the base: turned, raised, pitched about the heels
    out[J.base].makeRotationY(p.yaw).multiply(_a.makeTranslation(0, p.rootY, p.rootZ)).multiply(joint(new Matrix4(), id, 0, 0, -0.1, p.pitch, 0, 0))
    joint(out[J.chest], out[J.base], 0, 0.933, 0, p.lean, p.twist, p.bend)
    joint(out[J.look], out[J.chest], 0, 1.42, 0, 0, p.look, 0)
    joint(out[J.head], out[J.look], 0, 1.42, 0, p.nod, 0, 0)
    for (const [k, s] of [[0, -1], [1, 1]] as const) {
        joint(out[J.hip(s)], out[J.base], s * 0.101, 0.856, 0, p.thigh[k], 0, s * p.spread[k])
        joint(out[J.knee(s)], out[J.hip(s)], s * 0.101, 0.448, 0, p.shin[k], 0, 0)
        joint(out[J.foot(s)], out[J.knee(s)], s * 0.101, 0.102, 0, p.foot[k], 0, 0)
        joint(out[J.arm(s)], out[J.chest], s * 0.2, 1.297, 0, p.arm[k], 0, s * p.out[k])
        joint(out[J.elbow(s)], out[J.arm(s)], s * 0.226, 1.047, 0, p.elbow[k], 0, 0)
        joint(out[J.hand(s)], out[J.elbow(s)], s * 0.23, 0.79, 0.07, p.wrist[k], 0, 0)
    }
    return out
}

/** Where a hand holds things, in the figure's rest frame: the fist, its grip axis (+y of the frame) forward */
export const HAND = (s: number) => new Matrix4().makeTranslation(s * 0.23, 0.745, 0.08).multiply(new Matrix4().makeRotationX(Math.PI / 2))

// ---------------------------------------------------------------------------------------------------------------
// the clips: poses as functions of time (port-life.js's walk and idle; the rest in its manner)

const TAU = Math.PI * 2
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }
/** a keyed curve: [time, value] pairs, eased between (time in 0..1, wrapping when `loop`) */
function keys(k: [number, number][], t: number, loop = true): number {
    if (loop) t = ((t % 1) + 1) % 1
    // (the wrap from the last key to the first: none when the last is at 1, the first at 0)
    const wrap = k[0][0] + 1 - k[k.length - 1][0]
    if (t <= k[0][0]) return loop && wrap > 1e-6 ? mix(k[k.length - 1][1], k[0][1], ease((t + 1 - k[k.length - 1][0]) / wrap)) : k[0][1]
    for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return mix(k[i - 1][1], k[i][1], ease((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])))
    return loop && wrap > 1e-6 ? mix(k[k.length - 1][1], k[0][1], ease((t - k[k.length - 1][0]) / wrap)) : k[k.length - 1][1]
}

/** port-life.js's stride: the knee folds in the recovery half, the arms swing against the legs */
function stride(p: Pose, phase: number, o: {amp?: number, fold?: number, swing?: number, bob?: number, lean?: number} = {}) {
    const amp = o.amp ?? 0.373, fold = o.fold ?? 0.872, swing = o.swing ?? 0.321
    for (const [k, s] of [[0, -1], [1, 1]] as const) {
        const step = s * Math.cos(phase), bend = Math.max(0, -s * Math.sin(phase))
        const thigh = -step * amp - bend * 0.333 * (amp / 0.373) - 0.033
        const shin = 0.072 + fold * bend
        p.thigh[k] = thigh
        p.shin[k] = shin
        p.foot[k] = -thigh - shin + 0.23 * bend
        p.arm[k] = 0.13 + step * swing
    }
    p.lean = o.lean ?? 0.045
    p.twist = 0.079 * Math.cos(phase)
    p.yaw = 0.035 * Math.sin(phase)
    p.rootY = 0.039 - (o.bob ?? 0.027) * Math.cos(phase) ** 2 - 0.039
}

/** port-life.js's idle: a slow look round, a gesture now and then, weight shifting (a 12 s loop) */
function idle(p: Pose, t: number, calm = 1) {
    const w = TAU / 12
    const gesture = Math.max(0, Math.sin(2 * w * t)) ** 3 * calm
    p.lean = 0.118 * gesture + 0.017 * Math.sin(4 * w * t)
    p.twist = 0.144 * Math.sin(w * t)
    p.look = 0.443 * Math.sin(2 * w * t + 1.3)
    p.nod = -p.lean * 0.55 + 0.073 * Math.sin(7 * w * t) + 0.126 * gesture
    const reach = gesture
    p.arm = [0.13 + 0.064 * Math.sin(3 * w * t) - 0.56 * reach, 0.13 + 0.064 * Math.sin(3 * w * t + 2) - 0.56 * reach * 0.28]
    p.elbow = [-0.308 - 0.114 * Math.sin(3 * w * t) - 0.88 * reach, -0.308 - 0.114 * Math.sin(3 * w * t + 1) - 0.88 * reach * 0.28]
}

/** a soldier's ready stance: the weapon up in the right fist, the shield or bow in the left before the body */
function guard(p: Pose, t: number, kind: 'blade' | 'spear' | 'bow') {
    const w = TAU / 6
    p.thigh = [-0.2, 0.12]
    p.shin = [0.2, 0.12]
    p.foot = [0.0, -0.24]
    p.rootY = -0.012
    p.lean = 0.06 + 0.015 * Math.sin(w * t)
    p.look = 0.16 * Math.sin(w * t + 0.4)
    p.nod = -0.03
    if (kind === 'spear') { p.arm[0] = 0.05; p.elbow[0] = -1.35; p.wrist[0] = -0.12 } else if (kind === 'bow') { p.arm[0] = 0.12; p.elbow[0] = -0.35; p.wrist[0] = 0 } else { p.arm[0] = -0.28; p.elbow[0] = -1.15 + 0.04 * Math.sin(w * t); p.wrist[0] = -0.25 }
    p.out[0] = 0.12
    if (kind === 'bow') { p.arm[1] = 0.05; p.elbow[1] = -1.5; p.out[1] = 0.1; p.wrist[1] = 0 } else { p.arm[1] = -0.45; p.elbow[1] = -1.25; p.out[1] = 0.22; p.wrist[1] = 0.1 }
}

/** a two-handed blow from over the head down to `low` (a felling cut, a pick into a face), `at` the moment it lands */
function blow(p: Pose, u: number, low: number, at = 0.5, crouch = 0.1) {
    const raise = keys([[0, 0.25], [at - 0.25, 1], [at, 0], [at + 0.2, 0.05], [0.9, 0.3]], u)
    p.thigh = [-0.28 - crouch, 0.18]
    p.shin = [0.3 + crouch, 0.16]
    p.foot = [-0.02 - crouch * 0.5, -0.34]
    p.rootY = -0.03 - crouch * 0.12
    p.lean = mix(0.32 + crouch, -0.08, raise)
    p.twist = mix(0.2, -0.28, raise)
    p.nod = mix(0.2, -0.15, raise)
    for (const k of [0, 1]) {
        p.arm[k] = mix(low, -2.75, raise)
        p.elbow[k] = mix(-0.3, -1.05, raise)
        p.out[k] = k ? -0.08 : 0.06
        p.wrist[k] = mix(0.35, -0.2, raise)
    }
    p.arm[1] += 0.08
    p.elbow[1] -= 0.15
}

interface ClipDef {name: string, duration: number, loop: boolean, pose: (t: number) => Pose}
/** The clips, each baked over `duration` seconds; the game plays walks by the distance and attacks by the unit's rate */
export const CLIPS: ClipDef[] = [
    {name: 'idle', duration: 12, loop: true, pose: t => { const p = rest(); idle(p, t); return p }},
    // a stride (1.264 m of ground at the figure's size: port-life.js's 4.97 rad a metre) in a second
    {name: 'walk', duration: 1, loop: true, pose: t => { const p = rest(); stride(p, TAU * t); p.elbow = [-0.32, -0.32]; return p }},
    {name: 'run', duration: 1, loop: true, pose: t => {
        const p = rest(); stride(p, TAU * t, {amp: 0.62, fold: 1.45, swing: 0.62, bob: 0.06, lean: 0.2}); p.elbow = [-1.3, -1.3]; p.rootY += 0.03; return p
    }},
    // the porter's hoist (port-life.js): the load on the left shoulder, the left hand up holding it
    {name: 'carry', duration: 1, loop: true, pose: t => { const p = rest(); stride(p, TAU * t, {lean: 0.126}); p.arm[1] = -0.69; p.elbow[1] = -1.756; p.elbow[0] = -0.33; return p }},
    // soldiers: the stance, a step, the blow (it lands at the clip's start: the game restarts it at each hit)
    {name: 'guard', duration: 6, loop: true, pose: t => { const p = rest(); guard(p, t, 'blade'); return p }},
    {name: 'guard-spear', duration: 6, loop: true, pose: t => { const p = rest(); guard(p, t, 'spear'); return p }},
    {name: 'guard-bow', duration: 6, loop: true, pose: t => { const p = rest(); guard(p, t, 'bow'); return p }},
    {name: 'march', duration: 1, loop: true, pose: t => {
        const p = rest(); stride(p, TAU * t, {swing: 0.12}); p.arm[0] = -0.2 + 0.08 * Math.cos(TAU * t); p.elbow[0] = -1.1; p.wrist[0] = -0.25
        p.arm[1] = -0.35; p.elbow[1] = -1.2; p.out[1] = 0.2; return p
    }},
    {name: 'march-spear', duration: 1, loop: true, pose: t => {
        const p = rest(); stride(p, TAU * t, {swing: 0.12}); p.arm[0] = 0.05; p.elbow[0] = -1.35; p.wrist[0] = -0.12
        p.arm[1] = -0.35; p.elbow[1] = -1.2; p.out[1] = 0.2; return p
    }},
    {name: 'march-bow', duration: 1, loop: true, pose: t => {
        const p = rest(); stride(p, TAU * t); p.arm[1] = 0.05; p.elbow[1] = -1.5; p.out[1] = 0.1; return p
    }},
    {name: 'strike', duration: 1, loop: false, pose: u => {
        const p = rest(); guard(p, u, 'blade')
        // lands at 0, follows through, back on guard, raised again for the next before 1
        const r = keys([[0, 0], [0.12, -0.1], [0.45, 0.55], [0.8, 0.6], [1, 1]], u, false)
        p.arm[0] = mix(-0.35, -2.55, r); p.elbow[0] = mix(-0.15, -1.6, r); p.wrist[0] = mix(0.45, -0.5, r)
        p.out[0] = mix(0.05, 0.35, r)
        p.twist = mix(0.4, -0.35, r); p.lean = mix(0.26, -0.02, r)
        p.thigh[1] = mix(-0.42, 0.05, r); p.shin[1] = mix(0.3, 0.1, r); p.foot[1] = mix(0.12, -0.15, r)
        return p
    }},
    {name: 'thrust', duration: 1, loop: false, pose: u => {
        const p = rest(); guard(p, u, 'spear')
        // the spear driven level from the hip, drawn back, levelled again
        const r = keys([[0, 0], [0.15, 0.05], [0.5, 1], [0.85, 1], [1, 1]], u, false)
        p.arm[0] = mix(-0.95, 0.5, r); p.elbow[0] = mix(-0.55, -1.25, r); p.wrist[0] = mix(1.2, 0.75, r)
        p.twist = mix(0.35, -0.2, r); p.lean = mix(0.28, 0.04, r)
        p.thigh[1] = mix(-0.5, -0.1, r); p.shin[1] = mix(0.35, 0.15, r); p.foot[1] = mix(0.1, -0.05, r)
        return p
    }},
    {name: 'shoot', duration: 1, loop: false, pose: u => {
        const p = rest(); guard(p, u, 'bow')
        // loosed at 0: the string hand flies back; the next arrow nocked, drawn to the cheek, held
        const up = keys([[0, 1], [0.25, 1], [0.4, 0.6], [0.6, 1], [1, 1]], u, false)
        const draw = keys([[0, 1.15], [0.2, 1.2], [0.42, 0.1], [0.6, 0.25], [0.92, 1], [1, 1]], u, false)
        p.twist = -0.5; p.look = 0.5; p.nod = -0.04; p.lean = 0.03
        p.thigh = [-0.12, 0.2]; p.spread = [0.08, 0.1]
        p.arm[1] = mix(0.05, -1.5, up); p.elbow[1] = mix(-1.5, -0.05, up); p.out[1] = mix(0.1, -0.12, up); p.wrist[1] = mix(0, 0.02, up)
        p.arm[0] = mix(-1.05, -1.5, up); p.elbow[0] = mix(-0.4, -2.45, draw); p.out[0] = mix(0.05, 0.3, draw); p.wrist[0] = 0.3
        return p
    }},
    // the work: felling, mining, hoeing, hammering, picking, fishing
    {name: 'chop', duration: 1.1, loop: true, pose: t => { const p = rest(); blow(p, t / 1.1, -0.85, 0.55, 0.08); return p }},
    {name: 'mine', duration: 1.2, loop: true, pose: t => { const p = rest(); blow(p, t / 1.2, -0.35, 0.55, 0.2); return p }},
    {name: 'hoe', duration: 1.4, loop: true, pose: t => {
        const p = rest(); const u = t / 1.4
        const lift = keys([[0, 0], [0.45, 1], [0.62, 0], [1, 0]], u)
        const drag = keys([[0, 0], [0.62, 0], [0.85, 1], [1, 0]], u)
        p.thigh = [-0.3, 0.2]; p.shin = [0.35, 0.15]; p.foot = [-0.05, -0.35]; p.rootY = -0.03
        p.lean = 0.42 - 0.2 * lift + 0.08 * drag; p.nod = 0.25
        for (const k of [0, 1]) { p.arm[k] = mix(-0.75, -1.8, lift) + 0.35 * drag; p.elbow[k] = mix(-0.35, -0.9, lift); p.wrist[k] = mix(1.45, 0.7, lift) }
        p.arm[1] += 0.25; p.elbow[1] -= 0.35; p.out = [0.05, -0.1]
        return p
    }},
    {name: 'hammer', duration: 0.6, loop: true, pose: t => {
        const p = rest(); const u = t / 0.6
        const r = keys([[0, 0], [0.55, 1], [0.8, 0]], u)
        // down on one knee before the work, the left hand steadying it
        p.rootY = -0.33; p.thigh = [-1.25, 0.25]; p.shin = [1.5, 1.55]; p.foot = [-0.25, 0.1]
        p.lean = 0.3; p.nod = 0.3
        p.arm[0] = mix(-0.95, -2.0, r); p.elbow[0] = mix(-0.35, -1.5, r); p.wrist[0] = mix(0.55, 0.0, r)
        p.arm[1] = -0.9; p.elbow[1] = -0.45; p.out[1] = -0.08
        return p
    }},
    {name: 'gather', duration: 1.8, loop: true, pose: t => {
        const p = rest(); const u = t / 1.8
        const down = keys([[0, 0.2], [0.35, 1], [0.55, 1], [0.85, 0.15]], u)
        p.thigh = [-0.22 - 0.2 * down, 0.1 - 0.15 * down]; p.shin = [0.2 + 0.4 * down, 0.15 + 0.3 * down]; p.foot = [0.02 - 0.2 * down, -0.25 - 0.15 * down]
        p.rootY = -0.06 * down
        p.lean = 0.2 + 0.55 * down; p.nod = 0.25
        p.arm[0] = mix(-0.4, -0.95, down); p.elbow[0] = mix(-1.2, -0.2, down); p.wrist[0] = 0.3
        p.arm[1] = -0.046 - 0.2 * down; p.elbow[1] = -0.3
        return p
    }},
    {name: 'fish', duration: 4, loop: true, pose: t => {
        const p = rest(); const w = TAU / 4
        p.thigh = [-0.15, 0.1]; p.lean = 0.05; p.nod = 0.15; p.look = 0.1 * Math.sin(w * t)
        p.arm[0] = -0.55 + 0.04 * Math.sin(w * t); p.elbow[0] = -0.85; p.wrist[0] = -0.55 + 0.05 * Math.sin(2 * w * t)
        p.arm[1] = -0.5; p.elbow[1] = -0.75; p.out[1] = -0.15
        return p
    }},
    // riders: astride, the reins in the left hand; a cut from the saddle (landing at the start, as `strike`)
    {name: 'ride', duration: 3, loop: true, pose: t => {
        const p = rest(); const w = TAU / 3
        p.thigh = [-1.3, -1.3]; p.spread = [0.42, 0.42]; p.shin = [1.15, 1.15]; p.foot = [0.18, 0.18]
        p.lean = 0.08 + 0.02 * Math.sin(w * t); p.look = 0.2 * Math.sin(w * t)
        p.arm = [-0.3, -0.55]; p.elbow = [-1.1, -0.85]; p.out = [0.15, 0.05]; p.wrist = [-0.25, 0.2]
        return p
    }},
    {name: 'ride-strike', duration: 1, loop: false, pose: u => {
        const p = rest()
        p.thigh = [-1.3, -1.3]; p.spread = [0.42, 0.42]; p.shin = [1.15, 1.15]; p.foot = [0.18, 0.18]
        p.arm[1] = -0.55; p.elbow[1] = -0.85; p.wrist[1] = 0.2
        const r = keys([[0, 0], [0.12, -0.1], [0.5, 0.6], [0.8, 0.65], [1, 1]], u, false)
        p.arm[0] = mix(-0.2, -2.6, r); p.elbow[0] = mix(-0.1, -1.5, r); p.wrist[0] = mix(0.6, -0.5, r); p.out[0] = mix(0.4, 0.5, r)
        p.twist = mix(0.35, -0.3, r); p.lean = mix(0.22, 0.02, r)
        return p
    }},
    // held up by the collar: the legs kick, the arms are out for balance
    {name: 'dangle', duration: 1.2, loop: true, pose: t => {
        const p = rest(); const a = TAU * t / 1.2, k = Math.sin(a), q = Math.sin(a + 1.9)
        p.thigh = [-0.35 + 0.55 * k, -0.35 - 0.55 * k]; p.shin = [0.75 - 0.45 * q, 0.75 + 0.45 * q]; p.foot = [0.45, 0.45]; p.spread = [0.12, 0.12]
        p.arm = [-0.35 + 0.22 * q, -0.35 - 0.22 * q]; p.out = [0.95 + 0.16 * k, 0.95 - 0.16 * k]; p.elbow = [-0.5, -0.5]
        p.nod = 0.3; p.twist = 0.1 * k; p.look = 0.18 * q
        return p
    }},
    // with nothing to do (examples/grammar-sandbox): a hand up, both up and down for joy, down on the ground, asleep on it
    {name: 'wave', duration: 1.2, loop: true, pose: t => {
        const p = rest(); const k = Math.sin(TAU * t / 1.2)
        p.arm[0] = -2.75; p.out[0] = 0.25 + 0.28 * k; p.elbow[0] = -0.35; p.twist = 0.05 * k; p.nod = -0.06; p.lean = -0.03
        return p
    }},
    {name: 'dance', duration: 1.6, loop: true, pose: t => {
        const p = rest(); const a = TAU * t / 1.6, k = Math.sin(a), hop = Math.abs(Math.sin(a))
        p.rootY = 0.09 * hop; p.yaw = 0.5 * k; p.bend = 0.12 * k; p.twist = -0.3 * k; p.look = -0.25 * k
        p.thigh = [-0.1 - 0.75 * Math.max(0, k), -0.1 - 0.75 * Math.max(0, -k)]; p.shin = [0.1 + 1.05 * Math.max(0, k), 0.1 + 1.05 * Math.max(0, -k)]
        p.arm = [-1.5 - 1.1 * k, -1.5 + 1.1 * k]; p.out = [0.75, 0.75]; p.elbow = [-0.7, -0.7]
        return p
    }},
    {name: 'sit', duration: 9, loop: true, pose: t => {
        const p = rest(); const w = TAU / 9
        p.rootY = -0.74; p.thigh = [-1.95, -1.8]; p.shin = [1.9, 1.6]; p.foot = [0.05, 0.2]; p.spread = [0.2, 0.24]
        p.lean = 0.2 + 0.02 * Math.sin(2 * w * t); p.look = 0.4 * Math.sin(w * t); p.nod = 0.05 + 0.05 * Math.sin(3 * w * t)
        p.arm = [-0.85, -0.8]; p.elbow = [-0.75, -0.8]; p.out = [0.06, 0.06]
        return p
    }},
    {name: 'sleep', duration: 4, loop: true, pose: t => {
        const p = rest(); const breath = Math.sin(TAU * t / 4)
        p.rootY = 0.14; p.pitch = -1.53; p.thigh = [-0.55, -0.12]; p.shin = [0.95, 0.2]; p.foot = [0.3, 0.3]; p.spread = [0.08, 0.1]
        p.arm = [-0.35, 0.1]; p.elbow = [-1.45, -0.35]; p.out = [0.12, 0.3]; p.nod = 0.12 + 0.03 * breath; p.look = 0.35; p.lean = 0.02 * breath
        return p
    }},
    // down: the knees go, a fall on the back, the arms out (the figure then lies still)
    {name: 'die', duration: 1.4, loop: false, pose: t => {
        const p = rest(); const u = t / 1.4
        const buckle = ease(u / 0.3), fall = ease((u - 0.2) / 0.55), settle = ease((u - 0.7) / 0.3)
        p.thigh = [mix(-0.03, -0.9, buckle) + 0.75 * fall, mix(0.06, -0.7, buckle) + 0.35 * fall]
        p.shin = [mix(0.07, 1.4, buckle) - 1.1 * fall, mix(0.07, 1.2, buckle) - 0.6 * fall]
        p.rootY = -0.3 * buckle * (1 - fall) + 0.16 * fall
        p.pitch = -1.52 * fall
        p.lean = 0.3 * buckle * (1 - fall) - 0.1 * fall
        p.nod = -0.3 * fall + 0.25 * settle
        p.arm = [mix(0.13, -1.2, buckle) + 1.1 * fall, mix(0.13, -0.9, buckle) + 0.6 * fall]
        p.out = [0.2 + 0.9 * fall, 0.2 + 1.1 * fall]
        p.elbow = [-0.6 * (1 - fall) - 0.2, -0.5 * (1 - fall) - 0.4 * settle]
        p.look = 0.5 * settle
        return p
    }},
]

/** Every clip's frames: a row a frame (30 a second), each joint's matrix in the figure's frame */
export const FPS = 30
export interface BakedClip {name: string, start: number, frames: number, duration: number, loop: boolean}
export function bakeClips(): {clips: Map<string, BakedClip>, rows: number, data: Float32Array<ArrayBuffer>} {
    const clips = new Map<string, BakedClip>()
    let rows = 0
    for (const c of CLIPS) {
        const frames = Math.max(1, Math.round(c.duration * FPS) + (c.loop ? 0 : 1))
        clips.set(c.name, {name: c.name, start: rows, frames, duration: c.duration, loop: c.loop})
        rows += frames
    }
    // three texels a joint (the rows of its 3×4 matrix)
    const data = new Float32Array(rows * JOINTS * 3 * 4)
    const mats = Array.from({length: JOINTS}, () => new Matrix4())
    for (const c of CLIPS) {
        const b = clips.get(c.name)!
        for (let f = 0; f < b.frames; f++) {
            posed(c.pose(c.loop ? f / FPS : Math.min(c.duration, f / FPS)), mats)
            const row = b.start + f
            for (let j = 0; j < JOINTS; j++) {
                const e = mats[j].elements, o = (row * JOINTS * 3 + j * 3) * 4
                for (let r = 0; r < 3; r++) { data[o + r * 4] = e[r]; data[o + r * 4 + 1] = e[r + 4]; data[o + r * 4 + 2] = e[r + 8]; data[o + r * 4 + 3] = e[r + 12] }
            }
        }
    }
    return {clips, rows, data}
}

/** how many frames a clip is */
export function rowsOf(clip: string): number { const c = CLIPS.find(q => q.name === clip); return c ? Math.round(c.duration * FPS) : 0 }

/** A clip's row at time t (looping or held at the end) */
export function rowOf(b: BakedClip, t: number): number {
    const f = Math.floor(t * FPS)
    return b.start + (b.loop ? ((f % b.frames) + b.frames) % b.frames : Math.min(b.frames - 1, Math.max(0, f)))
}

// ---------------------------------------------------------------------------------------------------------------
// the builder: port-kit.js's Batch (box, post, blob, bar, wear), into one geometry

type Paint = number | {slot: number, shade?: number}
const cube = new BoxGeometry(), rod = new CylinderGeometry(0.5, 0.5, 1, 9), ball = new IcosahedronGeometry(0.5, 1), cone = new CylinderGeometry(0.29, 0.5, 1, 9)
const disc = new CylinderGeometry(0.5, 0.5, 1, 18), pebble = new IcosahedronGeometry(0.5, 0), thin = new CylinderGeometry(0.5, 0.5, 1, 5)
const PRIMS: Record<string, BufferGeometry> = {box: cube, rod, ball, cone, disc, pebble, thin}
const _q = new Quaternion(), _p = new Vector3(), _d = new Vector3(), _n3 = new Matrix3(), _v = new Vector3()
const Y = new Vector3(0, 1, 0)

interface Chunk {g: BufferGeometry, m: Matrix4, color: Color, slot: number, joint: number, item: number}

export class FigureBuilder {
    private _base = new Matrix4()
    private _chunks: Chunk[] = []
    /** the far version: half-round garments, six-sided rods, twenty-face balls, pieces under 6 cm left out */
    constructor(readonly far = false) {}
    /** the joint and the item the next pieces belong to */
    joint: number = J.base
    item = 0

    frame(m: Matrix4, fn: () => void) {
        const last = this._base
        this._base = last.clone().multiply(m)
        fn()
        this._base = last
    }

    put(kind: string, x: number, y: number, z: number, w: number, h: number, d: number, c: Paint, q?: Quaternion) {
        if (w <= 0 || h <= 0 || d <= 0) return
        if (this.far && !SHAPES[kind] && Math.max(w, h, d) * Math.cbrt(Math.abs(this._base.determinant())) < 0.06) return
        const g = this.far ? SHAPES_FAR[kind] ?? (kind === 'ball' ? pebble : kind === 'rod' || kind === 'cone' ? thin : PRIMS[kind]) ?? cube : SHAPES[kind] ?? PRIMS[kind] ?? cube
        const m = new Matrix4().compose(_p.set(x, y, z), q ?? _q.identity(), _d.set(w, h, d)).premultiply(this._base)
        const slot = typeof c === 'number' ? SLOT.fixed : c.slot
        const color = typeof c === 'number' ? new Color(c) : new Color().setScalar(c.shade ?? 1)
        this._chunks.push({g, m, color, slot, joint: this.joint, item: this.item})
    }
    box(x: number, y: number, z: number, w: number, h: number, d: number, c: Paint, kind = 'box', rx = 0, ry = 0, rz = 0) {
        this.put(kind, x, y, z, w, h, d, c, rx || ry || rz ? new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')) : undefined)
    }
    post(x: number, y: number, z: number, r: number, h: number, c: Paint, k = 'rod') { this.put(k, x, y, z, 2 * r, h, 2 * r, c) }
    /** a ball (under 7 cm across: the 20-face one, as eyes, berries and buttons are seen from the RTS camera) */
    blob(x: number, y: number, z: number, w: number, h: number, d: number, c: Paint, k = 'ball') { this.put(k === 'ball' && Math.max(w, h, d) < 0.07 ? 'pebble' : k, x, y, z, w, h, d, c) }
    bar(a: number[], b: number[], w: number, c: Paint, k = 'box', depth = w) {
        if (k === 'rod' && w < 0.03) k = 'thin'
        const v = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = v.length()
        if (l < 0.001) return
        this.put(k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, l, depth, c, new Quaternion().setFromUnitVectors(Y, v.normalize()))
    }
    wear(kind: string, c: Paint, x = 0, y = 0, z = 0) { this.box(x, y, z, 1, 1, 1, c, kind) }

    /** The merged geometry: position, normal, color (the fixed colour, or the slot's shade), aRig (joint, slot, item) */
    build(): BufferGeometry {
        let nv = 0, ni = 0
        for (const c of this._chunks) { nv += c.g.attributes.position.count; ni += c.g.index ? c.g.index.count : c.g.attributes.position.count }
        const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), rig = new Float32Array(nv * 3)
        const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
        let v0 = 0, i0 = 0
        for (const c of this._chunks) {
            const P = c.g.attributes.position as BufferAttribute, N = c.g.attributes.normal as BufferAttribute, C = c.g.attributes.color as BufferAttribute | undefined
            _n3.getNormalMatrix(c.m)
            const flip = c.m.determinant() < 0
            for (let i = 0; i < P.count; i++) {
                _v.fromBufferAttribute(P, i).applyMatrix4(c.m)
                pos.set([_v.x, _v.y, _v.z], (v0 + i) * 3)
                _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize()
                nor.set([_v.x, _v.y, _v.z], (v0 + i) * 3)
                const lum = C ? C.getX(i) : 1
                col.set([c.color.r * lum, c.color.g * lum, c.color.b * lum], (v0 + i) * 3)
                rig.set([c.joint, c.slot, c.item], (v0 + i) * 3)
            }
            const I = c.g.index
            const n = I ? I.count : P.count
            for (let k = 0; k < n; k += 3) {
                const a = I ? I.getX(k) : k, b = I ? I.getX(k + 1) : k + 1, d = I ? I.getX(k + 2) : k + 2
                idx[i0 + k] = v0 + a
                idx[i0 + k + 1] = v0 + (flip ? d : b)
                idx[i0 + k + 2] = v0 + (flip ? b : d)
            }
            v0 += P.count
            i0 += n
        }
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(pos, 3))
        g.setAttribute('normal', new BufferAttribute(nor, 3))
        g.setAttribute('color', new BufferAttribute(col, 3))
        g.setAttribute('aRig', new BufferAttribute(rig, 3))
        g.setIndex(new BufferAttribute(idx, 1))
        g.computeBoundingSphere()
        g.boundingSphere!.radius += 1.2
        return g
    }
}

// ---------------------------------------------------------------------------------------------------------------
// the figures: port-life.js `figure` (a Folk man, a Folk woman), and the soldiers and riders in its manner

/** Undyed and earth-dyed wools the owner's colour is mixed into (no reds: a red into a blue goes purple) */
export const WOOLS = [0x6b604f, 0x5a5e42, 0x7d6a55, 0x4f4a44, 0x8a7a64, 0x6a5a48]
/** A coat in the owner's colour: the colour into a wool (sRGB hex in, linear out), `k` of the colour */
export function teamCoat(team: Color, wool: number, k: number, out = new Color()): Color {
    return out.set(wool).lerp(team, k)
}

export type FigureKind = 'folkMan' | 'folkWoman' | 'hewer' | 'pikeward' | 'yewbow' | 'outrider' | 'pathfinder'
export const FIGURE_KINDS: FigureKind[] = ['folkMan', 'folkWoman', 'hewer', 'pikeward', 'yewbow', 'outrider', 'pathfinder']

const leather = 0x4a3427, linen = 0xf8edda, iron = 0x5f6368, steel = 0x9aa0a6, wood = 0x7a5536, darkWood = 0x5a3d26
const skin = {slot: SLOT.skin}, hair = {slot: SLOT.hair}, coat = {slot: SLOT.coat}, cloth = {slot: SLOT.cloth}

/** A held thing in the hand `s`, built in the fist's frame (its grip axis +y), owned by that hand */
function held(b: FigureBuilder, s: number, item: number, fn: () => void) {
    const j = b.joint, it = b.item
    b.joint = J.hand(s)
    b.item = item
    b.frame(HAND(s), fn)
    b.joint = j
    b.item = it
}

/** The tools and loads of the Folk: each an item */
function tools(b: FigureBuilder) {
    // an axe: an ash haft, a bearded iron head (the edge leads the swing: toward the frame's +z)
    held(b, -1, ITEM.axe, () => {
        b.post(0, 0.26, 0, 0.018, 0.78, wood)
        b.box(0, 0.6, 0.05, 0.03, 0.09, 0.1, iron)
        b.box(0, 0.575, 0.11, 0.022, 0.16, 0.05, iron)
    })
    // a pick: a haft, a curved double point
    held(b, -1, ITEM.pick, () => {
        b.post(0, 0.25, 0, 0.018, 0.75, wood)
        b.bar([0, 0.6, 0], [0, 0.57, 0.2], 0.03, iron)
        b.bar([0, 0.6, 0], [0, 0.57, -0.17], 0.028, iron)
        b.blob(0, 0.6, 0, 0.05, 0.06, 0.05, iron)
    })
    // a mallet
    held(b, -1, ITEM.hammer, () => {
        b.post(0, 0.12, 0, 0.016, 0.42, wood)
        b.box(0, 0.33, 0.0, 0.07, 0.07, 0.15, darkWood)
    })
    // a hoe: a long handle, the blade at its end turned toward the ground
    held(b, -1, ITEM.hoe, () => {
        b.post(0, 0.35, 0, 0.017, 1.3, wood)
        b.box(0, 0.98, 0.07, 0.15, 0.03, 0.14, iron)
    })
    // a rod and its line
    held(b, -1, ITEM.rod, () => {
        b.bar([0, -0.2, 0], [0, 2.1, 0], 0.022, 0x8d6c44, 'rod')
        b.bar([0, 2.1, 0], [0, 2.08, 0.9], 0.006, 0xd8d0c0, 'rod')
    })
    // a knife (for the hunt's butchering)
    held(b, -1, ITEM.knife, () => {
        b.post(0, 0.04, 0, 0.016, 0.1, darkWood)
        b.box(0, 0.16, 0.008, 0.008, 0.16, 0.03, steel)
    })
    // port-life.js's basket on the left forearm, berries in it
    b.joint = J.elbow(1)
    b.item = ITEM.basket
    const cx = 0.361
    b.wear('basket', 0xcb9155, cx, 0.365, 0.144)
    for (const q of [-1, 1]) b.bar([0.263, 0.777, 0.078], [cx, 0.593, 0.139 + q * 0.179], 0.024, 0x865f38)
    for (let j = 0; j < 7; j++) b.blob(cx + 0.122 * Math.cos(j), 0.61 + (j === 6 ? 0.05 : 0), 0.144 + 0.12 * Math.sin(j), 0.081, 0.089, 0.091, j % 2 ? 0xa43926 : 0x939139)
    // the loads on the left shoulder (port-life.js's porter): a sack, logs, stones, ore
    b.joint = J.chest
    b.item = ITEM.loadFood
    b.box(0.297, 1.488, -0.018, 1, 1, 1, 0xd5b885, 'load', 1.72)
    b.bar([0.115, 1.518, -0.103], [0.132, 1.363, 0.142], 0.022, leather)
    b.item = ITEM.loadStone
    b.box(0.297, 1.488, -0.018, 1, 1, 1, 0x9c968b, 'load', 1.72)
    b.blob(0.3, 1.6, 0.02, 0.14, 0.11, 0.15, 0xa9a397)
    b.item = ITEM.loadOre
    b.box(0.297, 1.488, -0.018, 1, 1, 1, 0x8c6a55, 'load', 1.72)
    b.blob(0.3, 1.6, 0.02, 0.13, 0.1, 0.13, 0x9a5a3e)
    b.item = ITEM.loadWood
    for (const [dx, dy, r] of [[0, 0, 0.07], [0.1, 0.02, 0.06], [0.05, 0.1, 0.065]] as const) {
        b.bar([0.25 + dx, 1.46 + dy, -0.5], [0.25 + dx, 1.5 + dy, 0.5], r * 2, [0x7a5a3a, 0x8a6844, 0x6d5034][Math.round(dx * 20) % 3], 'rod')
        for (const e of [-1, 1]) b.post(0.25 + dx, 1.48 + dy + e * 0.02, e * 0.5, r * 0.9, 0.01, 0xc9a77a)
    }
    b.joint = J.base
    b.item = 0
}

/** The head: port-life.js's face, nose, mouth, eyes, brows, ears, hair; the hats as items */
function head(b: FigureBuilder, o: {dress: boolean}) {
    b.joint = J.head
    b.wear('face', skin)
    b.blob(0, 1.518, 0.123, 0.039, 0.054, 0.053, skin)
    b.blob(0, 1.469, 0.112, 0.061, 0.012, 0.018, 0x804b3b)
    b.wear('hairline', hair)
    for (const k of [-1, 1]) {
        b.blob(k * 0.039, 1.545, 0.111, 0.023, 0.011, 0.01, 0x352720)
        b.blob(k * 0.04, 1.562, 0.11, 0.042, 0.01, 0.011, hair)
        b.blob(k * 0.097, 1.53, 0, 0.034, 0.061, 0.038, skin)
    }
    if (o.dress) {
        b.item = ITEM.bonnet
        b.wear('bonnet', 0xfff6e4)
        b.blob(0, 1.59, -0.134, 0.161, 0.146, 0.135, 0xdfd5c5)
    } else {
        b.item = ITEM.beard
        b.wear('beard', hair)
        b.item = ITEM.cap
        b.wear('cap', {slot: SLOT.cloth, shade: 0.8})
        b.item = ITEM.felt
        b.wear('felt', 0x47352a)
        b.post(0, 1.638, 0.002, 0.111, 0.037, 0x302520)
    }
    b.item = 0
    b.joint = J.base
}

/** The body below the head: port-life.js's doublet, belt, neck, collar, buttons, legs, feet, arms and hands */
function body(b: FigureBuilder, o: {dress: boolean, coatSlot: Paint, sleeves: Paint, legs: Paint, buttons?: boolean}) {
    b.joint = J.chest
    // (the owner's colour on the upper body, to read from afar: a woman's bodice in her coat, her skirt in her cloth)
    b.wear('doublet', o.dress ? {slot: SLOT.coat, shade: 0.8} : o.coatSlot)
    if (o.dress) {
        b.joint = J.base
        b.wear('skirt', cloth)
        b.item = ITEM.apron
        b.wear('tabard', 0xf9ebd2)
        b.item = 0
        b.joint = J.chest
        b.wear('gorget', 0xfff6de)
    }
    b.wear('waist', leather)
    b.box(0, 1.006, 0.166, 0.066, 0.047, 0.015, 0xba9056)
    b.post(0, 1.386, 0, 0.072, 0.159, skin)
    b.post(0, 1.366, 0, 0.102, 0.052, 0xefe0c5, 'cone')
    if (o.buttons) for (let j = 0; j < 4; j++) b.blob(0, 1.101 + 0.058 * j, 0.18, 0.018, 0.022, 0.014, 0xb59767)
    for (const k of [-1, 1]) {
        const x = k * 0.101
        if (!o.dress) { b.joint = J.hip(k); b.wear('slacks', o.legs, x) }
        b.joint = J.knee(k)
        if (!o.dress) b.wear('boot', leather, x)
        b.joint = J.foot(k)
        b.blob(x, 0.068, 0.046, 0.135, 0.127, 0.249, 0x382723)
        b.joint = J.arm(k)
        b.wear('upper', o.sleeves, k * 0.223)
        b.joint = J.elbow(k)
        b.wear('cuff', o.sleeves, k * 0.23)
        b.joint = J.hand(k)
        b.blob(k * 0.23, 0.764, 0.073, 0.084, 0.125, 0.085, skin)
    }
    b.joint = J.base
}

/** port-life.js's satchel (a pouch on a strap) and cloak or mantle, as items */
function extras(b: FigureBuilder) {
    b.joint = J.chest
    b.item = ITEM.satchel
    b.blob(-0.168, 0.92, 0.112, 0.133, 0.171, 0.129, leather)
    b.bar([-0.184, 0.935, 0.163], [-0.141, 1.02, 0.11], 0.031, 0x785037)
    b.bar([-0.15, 1.01, 0.117], [0.119, 1.338, 0.108], 0.041, leather)
    b.item = ITEM.cloak
    b.wear('cloak', {slot: SLOT.cloth, shade: 0.75})
    b.item = 0
    b.joint = J.base
}

/** A soldier's kit by age, as items: a padded coif, a kettle hat, a nasal helm and mail hood, a great helm; a tabard; plate */
function armour(b: FigureBuilder) {
    b.joint = J.head
    b.item = ITEM.coif
    b.wear('coif', 0x6b5a45)
    b.item = ITEM.kettle
    b.wear('kettle', iron)
    b.item = ITEM.nasal
    b.wear('nasal', iron)
    b.box(0, 1.53, 0.128, 0.022, 0.1, 0.012, iron)
    b.wear('aventail', 0x7d8287)
    b.item = ITEM.greathelm
    b.wear('greathelm', steel)
    b.box(0, 1.555, 0.16, 0.17, 0.012, 0.01, 0x15171a)
    b.blob(0, 1.79, -0.02, 0.07, 0.12, 0.16, coat)
    b.item = ITEM.tabard
    b.joint = J.chest
    b.wear('surcoat', coat)
    b.box(0, 0, 0, 1, 1, 1, coat, 'surcoat', 0, Math.PI, 0)
    b.box(0, 1.006, 0.19, 0.06, 0.044, 0.012, 0xba9056)
    // plate (under the tabard): pauldrons, couters and vambraces, knee cops
    b.item = ITEM.plate
    for (const k of [-1, 1]) {
        b.joint = J.arm(k)
        b.blob(k * 0.225, 1.3, 0, 0.17, 0.12, 0.2, steel)
        b.joint = J.elbow(k)
        b.blob(k * 0.226, 1.04, -0.01, 0.1, 0.09, 0.1, steel)
        b.box(k * 0.23, 0, 0, 1.12, 1, 1.12, steel, 'cuff')
        b.joint = J.knee(k)
        b.blob(k * 0.101, 0.46, 0.06, 0.1, 0.1, 0.07, steel)
    }
    b.item = 0
    b.joint = J.base
}

/** A round shield in the left fist (its face forward on guard), the owner's colour on it */
function roundShield(b: FigureBuilder, r: number) {
    held(b, 1, 0, () => {
        b.frame(new Matrix4().makeTranslation(0, 0.02, 0.05).multiply(new Matrix4().makeRotationX(Math.PI / 2)), () => {
            b.post(0, 0, 0, r, 0.025, coat, 'disc')
            b.post(0, 0.006, 0, r + 0.012, 0.018, iron, 'disc')
            b.blob(0, 0.022, 0, r * 0.36, 0.06, r * 0.36, steel)
        })
    })
}

/** One figure kind's geometry (`far`: the lighter one for the distant view) */
export function buildFigure(kind: FigureKind, far = false): BufferGeometry {
    const b = new FigureBuilder(far)
    const soldier = !['folkMan', 'folkWoman'].includes(kind)
    const dress = kind === 'folkWoman'
    body(b, {dress, coatSlot: soldier ? cloth : coat, sleeves: soldier ? cloth : dress ? linen : coat, legs: soldier ? 0x4e4038 : cloth, buttons: !soldier && !dress})
    head(b, {dress})
    if (!soldier) { extras(b); tools(b) }
    if (soldier && kind !== 'pathfinder') armour(b)
    if (kind === 'hewer') {
        // a bearded axe and a buckler
        held(b, -1, 0, () => {
            b.post(0, 0.2, 0, 0.02, 0.72, wood)
            b.box(0, 0.52, 0.06, 0.03, 0.08, 0.11, iron)
            b.box(0, 0.49, 0.125, 0.024, 0.2, 0.05, steel)
        })
        roundShield(b, 0.2)
    } else if (kind === 'pikeward') {
        // a long spear and a tall shield
        held(b, -1, 0, () => {
            b.post(0, 0.35, 0, 0.02, 2.7, wood)
            b.bar([0, 1.7, 0], [0, 1.98, 0], 0.05, steel, 'cone', 0.016)
            b.post(0, -1.0, 0, 0.024, 0.06, iron)
        })
        held(b, 1, 0, () => {
            b.frame(new Matrix4().makeTranslation(0, 0.02, 0.06), () => {
                b.box(0, 0, 0, 0.42, 0.62, 0.03, coat)
                b.box(0, 0, -0.003, 0.45, 0.65, 0.022, iron)
                b.box(0, 0, 0.018, 0.06, 0.62, 0.01, {slot: SLOT.coat, shade: 0.6})
                b.blob(0, 0, 0.02, 0.08, 0.08, 0.05, steel)
            })
        })
    } else if (kind === 'yewbow') {
        // a longbow in the left fist (its belly toward the target), a quiver at the back
        held(b, 1, 0, () => {
            const pts: number[][] = []
            for (let i = 0; i <= 8; i++) { const a = (i / 8 - 0.5) * 2; pts.push([0, a * 0.85, -0.16 * a * a]) }
            for (let i = 0; i < 8; i++) b.bar(pts[i], pts[i + 1], 0.028 - 0.01 * Math.abs(i - 3.5) / 3.5, 0x8a5a2e, 'rod')
            b.bar(pts[0], pts[8], 0.005, 0xe8e0cc, 'rod')
            b.post(0, 0, 0, 0.026, 0.12, leather)
        })
        b.joint = J.chest
        b.bar([0.12, 0.95, -0.2], [-0.1, 1.45, -0.16], 0.11, leather, 'rod')
        for (const dx of [-0.02, 0.015, 0.03]) b.bar([-0.1 + dx, 1.45, -0.16], [-0.14 + dx, 1.58, -0.15], 0.012, 0xe8dcc2, 'rod')
        b.bar([0.17, 1.33, 0.11], [-0.15, 0.98, 0.14], 0.03, leather)
        b.joint = J.base
    } else if (kind === 'outrider') {
        // a sword and a round shield
        held(b, -1, 0, () => {
            b.post(0, 0.02, 0, 0.018, 0.14, leather)
            b.blob(0, -0.07, 0, 0.045, 0.045, 0.045, 0xb08d4a)
            b.box(0, 0.1, 0, 0.03, 0.025, 0.2, 0xb08d4a)
            b.box(0, 0.5, 0, 0.012, 0.76, 0.055, steel)
        })
        roundShield(b, 0.26)
    } else if (kind === 'pathfinder') {
        // a hooded cloak, a horn, a short spear
        b.joint = J.chest
        b.wear('cloak', {slot: SLOT.coat, shade: 0.72})
        b.joint = J.head
        b.wear('hood', {slot: SLOT.coat, shade: 0.8})
        b.joint = J.chest
        b.bar([0.2, 0.98, 0.05], [0.12, 0.9, 0.16], 0.05, 0xd9c8a0, 'cone')
        held(b, -1, 0, () => {
            b.post(0, 0.25, 0, 0.017, 1.7, wood)
            b.bar([0, 1.1, 0], [0, 1.28, 0], 0.04, steel, 'cone', 0.014)
        })
        b.joint = J.base
    }
    return b.build()
}
