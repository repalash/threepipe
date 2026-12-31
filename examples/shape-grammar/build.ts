import {Vector3} from 'threepipe'
import {type Derivation, type Node, picked} from './blocks.js'
import {CHALK, LIME, type Mark, round, SAW} from './marks.js'
import {copyOf, extent, inTurn, landings, loosened, lowered, type Pose, poseOf, risen, still, until, type Way} from './motion.js'
import type {Step} from './stories.js'

// How a step of a story is done: which block comes when, where the lines are drawn, what is heard and what raises dust.

export interface Body {node: Node | null, pose: Pose, way: Way, /** what it is of, for its colour */ of: Node}
/** Something that happens at a moment: a thing touches down, a saw starts */
export interface Event {t: number, what: 'land' | 'saw' | 'draw' | 'hit' | 'work' | 'grow' | 'blast', pose: Pose, of?: Node, much: number}
export interface Doing {bodies: Body[], marks: Mark[], events: Event[], end: number}


/** the order in which some come: across as one looks at it, round the middle, or to the front */
export function keys(l: readonly Pose[], side: number, order?: Step['order']): number[] {
    if (order === 'round') { const c = l.reduce((sum, o) => sum.add(o.p), new Vector3()).divideScalar(Math.max(1, l.length)); return l.map(o => (Math.atan2(o.p.z - c.z, o.p.x - c.x) * side + Math.PI * 3.2) % (Math.PI * 2)) }
    if (order === 'front') return l.map(o => -o.p.z * side)
    return l.map(o => (o.p.x + o.p.z * 0.6) * side)
}

/** The ground at a place: the top of what lies there, lower than `below` */
export function groundAt(x: number, z: number, below: number, on: readonly Pose[]): number {
    let y = 0
    for (const o of on) {
        const h = extent(o), top = o.p.y + h.y
        if (top <= below + 0.02 && top > y && Math.abs(o.p.x - x) < h.x && Math.abs(o.p.z - z) < h.z) y = top
    }
    return y
}

/** stones a rule lays by calling itself for the rest: rows of them, each in the order they are laid */
function chains(l: readonly Node[]): Node[][] {
    const by = new Map<Node, Node[]>(), deep = (n: Node) => { let k = 0; for (let u: Node | null = n; u; u = u.up) k++; return k }
    for (const n of l) {
        let u = n
        while (u.up && (u.up.parts.length < 3 && !u.up.rules.some(k => /^(ArchFoot|Vault|PoolRim|RingRow)$/.test(k)))) u = u.up
        const root = u.up ?? u
        by.set(root, [...by.get(root) ?? [], n])
    }
    return [...by.values()].map(o => o.sort((a, b) => deep(a) - deep(b)))
}

/** The cuts that make a box into its pieces, deeper ones after the first; `done`: when the last one is through */
function cuts(n: Node, start: number, marks: Mark[], events: Event[]): number {
    let end = start
    const {box, parts} = n, back = box.q.clone().invert(), at = parts.map(c => c.box.p.clone().sub(box.p).applyQuaternion(back))
    if (parts.length > 1) {
        const spread = (k: 'x' | 'y' | 'z') => Math.max(...at.map(o => o[k])) - Math.min(...at.map(o => o[k])), axis = (['x', 'y', 'z'] as const).reduce((a, b) => spread(b) > spread(a) + 1e-3 ? b : a)
        const line = parts.map((c, i) => ({p: at[i][axis], half: c.box.s[axis] / 2})).sort((a, b) => a.p - b.p), many = line.length - 1
        const along: 'x' | 'z' = axis === 'x' ? 'z' : axis === 'z' ? 'x' : box.s.x >= box.s.z ? 'x' : 'z', time = Math.min(0.42, Math.max(0.16, box.s[along] / 9)), apart = Math.min(0.07, 0.8 / Math.max(1, many))
        for (let i = 0; i < many; i++) {
            const a = line[i].p + line[i].half, b = line[i + 1].p - line[i + 1].half
            if (Math.abs(b - a) > 0.12) continue
            const o = new Vector3()
            o[axis] = (a + b) / 2
            const s = box.s.clone().addScalar(0.014), t = start + i * apart
            s[axis] = 0.03
            marks.push({pose: poseOf(o.applyQuaternion(box.q).add(box.p), box.q, s), along, from: -1, start: t, time, color: SAW})
            events.push({t, what: 'saw', pose: box, much: Math.min(1, box.s[along] / 4)})
            end = Math.max(end, t + time)
        }
    }
    const deeper = parts.filter(c => c.leaf === undefined).map((c, i) => cuts(c, end + 0.02 + Math.min(0.5, i * 0.03), marks, events))
    return Math.max(end, ...deeper)
}

/** What of a step stays when it is done: the blocks (a rule's box whole, or pieces), in the order they came */
export function standing(tree: Derivation, steps: readonly Step[], upTo: number): Node[] {
    let out: Node[] = []
    steps.slice(0, upTo + 1).forEach(({set, pour, cut}) => {
        const had = new Set(out)
        out.push(...picked(tree, [...set ?? [], ...pour ?? []]).filter(n => !had.has(n)))
        if (cut) out = out.flatMap(n => n.rules.some(k => cut.includes(k)) ? pieces(n) : [n])
    })
    return out
}
export const pieces = (n: Node): Node[] => n.leaf !== undefined ? [n] : n.parts.flatMap(pieces)

/** The lines and spots that are on the ground when a step is done */
export function drawn(tree: Derivation, steps: readonly Step[], upTo: number, side: number, moving: boolean): {marks: Mark[], events: Event[], end: number} {
    const marks: Mark[] = [], events: Event[] = []
    let end = 0
    steps.slice(0, upTo + 1).forEach((step, i) => {
        const now = moving && i === upTo, begin = (o: ReturnType<typeof round>, at: Pose) => {
            if (now) { events.push({t: o.marks[0].start, what: 'draw', pose: at, much: o.end - o.marks[0].start}); end = Math.max(end, o.end) } else for (const k of o.marks) k.time = k.start = 0
            marks.push(...o.marks)
        }
        if (step.line) {
            let t = 0.15
            for (const n of picked(tree, step.line.map(rule => ({rule, whole: true})))) { const o = round(n.box, 0, 0.09, LIME, t, 24); begin(o, n.box); t = o.end - 0.25 }
        }
        // (a spot is covered by what is set on it)
        if (step.spot && (i === upTo || i === upTo - 1 && moving)) {
            const l = picked(tree, step.spot.map(rule => ({rule, whole: true}))), under2 = standing(tree, steps, i).map(n => n.box), poses = l.map(n => n.box), order = keys(poses, side, 'round').map((k, j) => ({k, j})).sort((a, b) => a.k - b.k)
            const each = Math.min(0.13, 2 / l.length)
            order.forEach(({j}, k) => { const {box} = l[j], o = round(box, groundAt(box.p.x, box.p.z, box.p.y - extent(box).y + 0.05, under2), 0.045, under2.length ? CHALK : LIME, 0.15 + k * each, 13); begin(o, box) })
        }
    })
    return {marks, events, end}
}

/** How step `k` goes, from what the one before has left standing */
export function build(tree: Derivation, steps: readonly Step[], k: number, side: number): Doing {
    const step = steps[k], before = k > 0 ? standing(tree, steps, k - 1) : [], bodies: Body[] = [], {marks, events, end: lines} = drawn(tree, steps, k, side, true)
    let end = lines
    const cutting = new Set(step.cut ? before.filter(n => n.rules.some(q => step.cut!.includes(q))) : [])
    for (const n of before) if (!cutting.has(n)) bodies.push({node: n, of: n, pose: n.box, way: still(n.box)})

    if (step.set) {
        const had = new Set(before), fresh = picked(tree, step.set).filter(n => !had.has(n)), poses = fresh.map(n => n.box)
        let land: number[]
        if (step.order === 'chain') {
            // stone after stone, from both ends of an arch to its middle, or once round
            const rows = chains(fresh), when = new Map<Node, number>()
            rows.forEach((row, r) => {
                const arch = row.some(n => n.mesh === 'Wedge'), each = arch ? 0.24 : Math.min(0.13, 1.45 / row.length)
                row.forEach((n, i) => when.set(n, 1.35 + r * (arch ? 0.22 : Math.min(0.3, 0.6 / Math.max(1, rows.length - 1))) + (arch ? Math.min(i, row.length - 1 - i) + (i > (row.length - 1) / 2 ? 0.5 : 0) : i) * each))
            })
            land = landings(poses, fresh.map(n => when.get(n)!))
        } else land = landings(poses, inTurn(keys(poses, side, step.order), Math.min(0.17, 2.3 / Math.max(1, fresh.length)), 1.45))
        fresh.forEach((n, i) => {
            const face = step.fit ? outward(n.box, poses) : undefined
            bodies.push({node: n, of: n, pose: n.box, way: lowered(n.box, land[i], face)})
            events.push({t: land[i], what: 'land', pose: n.box, of: n, much: Math.cbrt(n.box.s.x * n.box.s.y * n.box.s.z)})
            end = Math.max(end, land[i])
        })
        end += 0.35
    }
    if (step.pour) for (const n of picked(tree, step.pour)) { bodies.push({node: n, of: n, pose: n.box, way: risen(n.box, 0.1, 2)}); end = Math.max(end, 2.1) }
    if (cutting.size) {
        const l = [...cutting], order = keys(l.map(n => n.box), side, 'round').map((q, i) => ({q, i})).sort((a, b) => a.q - b.q), apart = Math.min(0.1, 1.4 / l.length), saws: Mark[] = []
        const done = order.map(({i}, r) => ({n: l[i], t: cuts(l[i], 0.2 + r * apart, saws, events)})), all = Math.max(...done.map(o => o.t)) + 0.12
        for (const {n} of done) {
            // the block stands as it was until it is cut through; then its pieces do
            bodies.push({node: n, of: pieces(n)[0], pose: n.box, way: until(still(n.box), all)})
            for (const c of pieces(n)) bodies.push({node: c, of: c, pose: c.box, way: loosened(lying(c, n), c.box, all)})
        }
        for (const m of saws) { m.stop = all; marks.push(m) }
        end = Math.max(end, all + 0.3)
    }
    events.sort((a, b) => a.t - b.t)
    return {bodies, marks, events, end}
}

/** where a piece lay in the block it was sawn from: square to it */
function lying(c: Node, n: Node): Pose {
    const o = copyOf(c.box)
    let u: Node = c
    while (u.up && u.up !== n && u.up.box.q.angleTo(n.box.q) > 0.005) u = u.up
    if (o.q.angleTo(n.box.q) < 0.12) o.q.copy(n.box.q)
    return o
}

/** which way is out of the house for something flat on its wall */
function outward(o: Pose, all: readonly Pose[]): Vector3 {
    const c = all.reduce((sum, b) => sum.add(b.p), new Vector3()).divideScalar(all.length), face = new Vector3(0, 0, 1).applyQuaternion(o.q)
    face.y = 0
    return face.normalize().multiplyScalar(face.dot(o.p.clone().sub(c)) < 0 ? -1 : 1)
}

