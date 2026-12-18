/**
 * Connectors and the assembler: how kit parts snap together.
 *
 * A connector is a frame on a part (part space, metres): where it is, which way it faces (`normal`, pointing out of
 * the part), a reference direction across it (`up`, for roll), what it is (`kind`) and how big (`size`). Two
 * connectors mate when their kinds pair up (`stack-top` with `stack-bottom`, `stud` with `socket`, `face` with
 * `face`) and their sizes match. Mating puts the child's connector on the parent's, facing it (normals opposite),
 * with the child's `up` turned `roll` degrees from the parent's `up` about the shared axis.
 *
 * An assembly is a list of instances, each a part (`type`, `params`) placed either at a pose or attached to an
 * earlier instance through a pair of connectors. `assemble` resolves the poses, checks every mating, and returns the
 * placed parts: as `part` commands for a modelling document, or as world matrices for anything else.
 */

import type {PartDefinition, PartResult, Vec3} from '../types'

export interface Connector {
    /** Name, unique on the part: 'top', 'bottom', 'radial-0', 'stud-1-2', 'n' */
    name: string
    position: Vec3
    /** Unit vector out of the part. */
    normal: Vec3
    /** Unit vector across the connector, perpendicular to `normal`: what `roll` is measured from. */
    up: Vec3
    /** What it is; mates with its pair in {@link KIND_PAIRS}, or with the same kind when the kind pairs with itself. */
    kind: string
    /** Size class: mates only with the same size ('1.25m', 'stud', '2m'). */
    size: string
    /** Allowed roll steps in degrees when mating (e.g. 90 for a square socket); default any. */
    rollStep?: number
}

/** Kinds that mate with a different kind; any kind not listed mates with itself (a grid face with a grid face). */
export const KIND_PAIRS: Record<string, string> = {
    'stack-top': 'stack-bottom', 'stack-bottom': 'stack-top',
    'radial-out': 'radial-in', 'radial-in': 'radial-out',
    'stud': 'socket', 'socket': 'stud',
    'axle': 'axle-hole', 'axle-hole': 'axle',
    'pin': 'pin-hole', 'pin-hole': 'pin',
}

export function mates(a: Connector, b: Connector): string | null {
    const want = KIND_PAIRS[a.kind] ?? a.kind
    if (b.kind !== want) return `${a.kind} does not mate with ${b.kind}`
    if (a.size !== b.size) return `size ${a.size} does not mate with ${b.size}`
    return null
}

/** A kit part: a part definition that also says where things attach to it. */
export interface KitPartDefinition<P = Record<string, unknown>> extends PartDefinition<P> {
    connectors(params: P): Connector[]
}

// ---- small linear algebra (column-major 4x4 as in three.js Matrix4.elements)

export type Mat4 = number[]

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const neg = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]]

export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/** A matrix from a basis (columns x, y, z) and a translation. */
function basis(x: Vec3, y: Vec3, z: Vec3, t: Vec3): Mat4 {
    return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, t[0], t[1], t[2], 1]
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
    const out = new Array(16).fill(0)
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
    return out
}

/** Inverse of a rigid transform (rotation + translation). */
export function invertRigid(m: Mat4): Mat4 {
    const r = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]
    const t: Vec3 = [m[12], m[13], m[14]]
    // transpose of the rotation, and -R^T t
    const out = [r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, 0, 0, 0, 1]
    out[12] = -(r[0] * t[0] + r[1] * t[1] + r[2] * t[2])
    out[13] = -(r[3] * t[0] + r[4] * t[1] + r[5] * t[2])
    out[14] = -(r[6] * t[0] + r[7] * t[1] + r[8] * t[2])
    return out
}

export function applyPoint(m: Mat4, p: Vec3): Vec3 {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]
}

export function applyDir(m: Mat4, d: Vec3): Vec3 {
    return [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]]
}

/** The connector's own frame: x = up, y = normal × up... chosen so z = normal. */
function connectorFrame(c: Connector): Mat4 {
    const z = norm(c.normal)
    const x = norm(c.up)
    if (Math.abs(dot(x, z)) > 1e-6) throw new Error(`connector ${c.name}: up must be perpendicular to normal`)
    const y = cross(z, x)
    return basis(x, y, z, c.position)
}

/**
 * The child's part-to-world matrix that puts `childConn` on `parentConn` (parent already at `parentWorld`): the
 * child's connector frame turned to face the parent's (z flipped, x kept, then rolled by `roll` degrees about z).
 */
export function mateTransform(parentWorld: Mat4, parentConn: Connector, childConn: Connector, roll = 0): Mat4 {
    const a = (roll * Math.PI) / 180
    // the target frame for the child's connector, in parent part space: same position, normal reversed, up rolled
    const pz = norm(parentConn.normal), px = norm(parentConn.up), py = cross(pz, px)
    const ux: Vec3 = [px[0] * Math.cos(a) + py[0] * Math.sin(a), px[1] * Math.cos(a) + py[1] * Math.sin(a), px[2] * Math.cos(a) + py[2] * Math.sin(a)]
    const tz = neg(pz), tx = ux, ty = cross(tz, tx)
    const target = basis(tx, ty, tz, parentConn.position)
    // child part space -> child connector frame -> target frame in parent space -> world
    return multiply(parentWorld, multiply(target, invertRigid(connectorFrame(childConn))))
}

/** Euler XYZ (three.js order, radians) of a rotation matrix, for a `part` command's `rotation`. */
export function eulerXYZ(m: Mat4): Vec3 {
    const m11 = m[0], m12 = m[4], m13 = m[8], m22 = m[5], m23 = m[9], m32 = m[6], m33 = m[10]
    const y = Math.asin(Math.max(-1, Math.min(1, m13)))
    if (Math.abs(m13) < 0.9999999) return [Math.atan2(-m23, m33), y, Math.atan2(-m12, m11)]
    return [Math.atan2(m32, m22), y, 0]
}

/** A rotation matrix from Euler XYZ (three.js order) and a position. */
export function fromPose(position: Vec3 = [0, 0, 0], rotation: Vec3 = [0, 0, 0]): Mat4 {
    const [a, b, c] = rotation
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c)
    // three.js Matrix4.makeRotationFromEuler, order XYZ
    const x: Vec3 = [cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc]
    const y: Vec3 = [-cb * sc, ca * cc - sa * sb * sc, sa * cc + ca * sb * sc]
    const z: Vec3 = [sb, -sa * cb, ca * cb]
    return basis(x, y, z, position)
}

// ---- assemblies

export interface Placement {
    /** Instance id, unique in the assembly. */
    id: string
    /** Part type ('kit/rocket/tank'). */
    type: string
    params?: Record<string, unknown>
    /** Either a pose ... */
    position?: Vec3
    rotation?: Vec3
    /** ... or an attachment to an earlier instance: its connector `to`, onto this part's connector `via`. */
    attach?: {parent: string, to: string, via: string, roll?: number}
}

export interface PlacedPart {
    id: string
    type: string
    params: Record<string, unknown>
    world: Mat4
    position: Vec3
    rotation: Vec3
    /** Connectors in world space, with which instance they are joined to (if any). */
    connectors: (Connector & {joinedTo?: string})[]
}

export interface AssemblyResult {
    parts: PlacedPart[]
    /** Mating problems; an empty list means every attachment is valid. */
    errors: string[]
}

/** Resolve an assembly: poses, matings, roll steps. Parts must be kit parts (with connectors) to be attached to or by. */
export function assemble(placements: Placement[], parts: Map<string, PartDefinition<any>>): AssemblyResult {
    const placed = new Map<string, PlacedPart>()
    const local = new Map<string, Connector[]>()
    const errors: string[] = []
    for (const p of placements) {
        if (placed.has(p.id)) { errors.push(`${p.id}: repeated id`); continue }
        const def = parts.get(p.type)
        if (!def) { errors.push(`${p.id}: unknown part type ${p.type}`); continue }
        const params = p.params ?? {}
        const conns = 'connectors' in def ? (def as KitPartDefinition).connectors(params) : []
        let world: Mat4 = fromPose(p.position, p.rotation)
        if (p.attach) {
            const parent = placed.get(p.attach.parent)
            const pc = local.get(p.attach.parent)?.find(c => c.name === p.attach!.to)
            const cc = conns.find(c => c.name === p.attach!.via)
            if (!parent) { errors.push(`${p.id}: parent ${p.attach.parent} is not placed before it`); continue }
            if (!pc) { errors.push(`${p.id}: ${p.attach.parent} has no connector ${p.attach.to}`); continue }
            if (!cc) { errors.push(`${p.id}: ${p.type} has no connector ${p.attach.via}`); continue }
            const why = mates(pc, cc)
            if (why) errors.push(`${p.id}.${cc.name} -> ${p.attach.parent}.${pc.name}: ${why}`)
            const roll = p.attach.roll ?? 0
            const step = pc.rollStep ?? cc.rollStep
            if (step && Math.abs(roll / step - Math.round(roll / step)) > 1e-9) errors.push(`${p.id}: roll ${roll} is not a multiple of ${step}`)
            world = mateTransform(parent.world, pc, cc, roll)
            const pj = parent.connectors.find(c => c.name === pc.name)!
            if (pj.joinedTo) errors.push(`${p.id}: ${p.attach.parent}.${pc.name} is already joined to ${pj.joinedTo}`)
            pj.joinedTo = p.id
        }
        const worldConns = conns.map(c => ({...c, position: applyPoint(world, c.position), normal: norm(applyDir(world, c.normal)), up: norm(applyDir(world, c.up)),
            joinedTo: p.attach && c.name === p.attach.via ? p.attach.parent : undefined}))
        local.set(p.id, conns)
        placed.set(p.id, {id: p.id, type: p.type, params, world, position: [world[12], world[13], world[14]], rotation: eulerXYZ(world), connectors: worldConns})
    }
    return {parts: [...placed.values()], errors}
}

/** `part` commands that build an assembly in a modelling document (one object per instance). */
export function assemblyCommands(result: AssemblyResult, opts: {prefix?: string, lod?: number} = {}): Record<string, unknown>[] {
    return result.parts.map(p => ({
        op: 'part', type: p.type, name: `${opts.prefix ?? ''}${p.id}`,
        params: opts.lod === undefined ? p.params : {...p.params, lod: opts.lod},
        position: p.position, rotation: p.rotation,
    }))
}

/** Radial symmetry: `n` copies of a placement attached to connectors `<base>-0` .. `<base>-(n-1)` of the parent. */
export function radial(p: Placement, n: number): Placement[] {
    if (!p.attach) throw new Error('radial: the placement must attach to a parent')
    return Array.from({length: n}, (_, i) => ({...p, id: `${p.id}-${i}`, attach: {...p.attach!, to: `${p.attach!.to}-${i}`}}))
}

/** Build a part and return its connectors next to it (for tests and previews). */
export function buildKitPart<P>(def: KitPartDefinition<P>, params: P): PartResult & {connectors: Connector[]} {
    return {...def.build(params), connectors: def.connectors(params)}
}
