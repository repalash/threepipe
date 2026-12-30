import {Color, Matrix4, Quaternion, Vector3} from 'threepipe'

// How things move here. Each thing a rule does has one movement of its own, always the same: what is cut is sliced from
// one end, what is raised grows from the ground, what is put somewhere comes down and lands, what is laid follows the one
// laid before. Neighbours start a little after each other, in one direction, so the eye can follow; and what was there
// before stays itself: it goes to its new place. (After Heer and Robertson, Animated Transitions in Statistical Data
// Graphics, 2007: simple, staged, staggered, predictable; and Lasseter, Principles of Traditional Animation, 1987.)

/** Where a thing is: its middle, its turn, its size (metres) */
export interface Pose {p: Vector3, q: Quaternion, s: Vector3}

export type How = 'cut' | 'raise' | 'drop' | 'lay' | 'pop' | 'leave' | 'fall' | 'go' | 'stay'

/** One thing's way: from where (none: it is new) to where, how, when it starts and how long it takes (seconds) */
export interface Move {from: Pose | null, to: Pose, how: How, start: number, time: number, /** cut: the way the slices go, and how far this one */ along?: Vector3}

export const outCubic = (x: number) => 1 - (1 - x) ** 3
export const inOut = (x: number) => x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2
/** past its goal a little, and back */
export const outBack = (x: number, much = 1.1) => 1 + (much + 1) * (x - 1) ** 3 + much * (x - 1) ** 2

const up = new Vector3(0, 1, 0), v = new Vector3(), tip = new Quaternion()
/** the pose with its height times `k`, standing on the same foot */
function standing(out: Pose, k: number) {
    const h = out.s.y
    out.s.y = Math.max(0.004, h * k)
    out.p.addScaledVector(v.copy(up).applyQuaternion(out.q), (out.s.y - h) / 2)
}

/** Where it is at `t` seconds; false: not to be seen yet */
export function at(m: Move, t: number, out: Pose): boolean {
    const x = m.time <= 0 ? 1 : Math.min(1, Math.max(0, (t - m.start) / m.time)), {from, to} = m
    out.p.copy(to.p); out.q.copy(to.q); out.s.copy(to.s)
    if (m.how !== 'leave' && m.how !== 'fall' && x >= 1 || m.how === 'stay') return true
    switch (m.how) {
    case 'cut': {
        // the slice as it lies in what is cut; then it moves off along the cut, and back to its place a hair apart
        if (!from) return x > 0
        const k = inOut(Math.min(1, x / 0.7))
        out.p.lerpVectors(from.p, to.p, k)
        out.s.lerpVectors(from.s, to.s, k)
        if (m.along) out.p.addScaledVector(m.along, Math.sin(Math.PI * outCubic(x)))
        return true
    }
    case 'raise': {
        if (from) { out.p.copy(from.p); out.s.copy(from.s) } else if (x <= 0) return false
        // its spot on the ground first, then up
        const spot = from ? 1 : outCubic(Math.min(1, x / 0.25)), k = Math.max(0, (x - (from ? 0 : 0.2)) / (from ? 1 : 0.8))
        out.p.copy(to.p); out.s.copy(to.s)
        out.s.x *= spot; out.s.z *= spot
        standing(out, Math.max(from ? from.s.y / to.s.y : 0, outBack(k, 0.7)))
        return true
    }
    case 'drop': {
        if (x <= 0) return false
        // it falls, touches, gives a little and is still
        const fall = Math.min(1, x / 0.62), land = Math.max(0, (x - 0.62) / 0.38)
        out.p.y += 2.2 * (1 - fall * fall)
        out.s.multiplyScalar(outCubic(Math.min(1, x / 0.2)))
        if (land > 0) standing(out, 1 - 0.1 * Math.sin(Math.PI * land) * (1 - land))
        return true
    }
    case 'lay': {
        // out of the one laid before it, along and round to its own place
        if (x <= 0) return false
        const k = outCubic(x)
        if (from) { out.p.lerpVectors(from.p, to.p, k); out.q.slerpQuaternions(from.q, to.q, k); out.s.lerpVectors(from.s, to.s, k) } else out.s.multiplyScalar(k)
        return true
    }
    case 'pop': {
        // a piece in the place of its box: up from the foot, a little too big, and still
        if (x <= 0) return false
        const h = to.s.y, k = Math.max(0.01, outBack(x, 1.4))
        out.s.multiplyScalar(k)
        out.p.addScaledVector(v.copy(up).applyQuaternion(to.q), h * (k - 1) / 2)
        return true
    }
    case 'fall': {
        // it tips, falls to the ground, and is gone
        const {p: o, s: size} = to, turn = x * x, ground = Math.min(size.x, size.y, size.z) / 2, a0 = Math.sin(o.x * 12.9 + o.z * 78.2 + o.y * 37.7) * 7
        v.set(Math.cos(a0), 0, Math.sin(a0))
        out.p.addScaledVector(v, 1.1 * x * Math.min(1, o.y))
        out.p.y = Math.max(ground, o.y - (o.y - ground) * Math.min(1, turn * 1.7))
        out.q.premultiply(tip.setFromAxisAngle(v.set(-v.z, 0, v.x), -1.5 * Math.min(1, turn * 1.6)))
        out.s.multiplyScalar(1 - Math.max(0, (x - 0.75) / 0.25))
        return x < 0.995
    }
    case 'leave': {
        // down and gone
        if (from) { out.p.copy(from.p); out.q.copy(from.q); out.s.copy(from.s) }
        const k = 1 - x * x
        out.p.y -= x * x * Math.max(0, out.p.y - out.s.y / 2)
        out.s.multiplyScalar(k)
        return k > 0.01
    }
    default: {
        if (!from) return x > 0
        // to its new place over a low arch, higher the further it goes
        const k = inOut(x), far = from.p.distanceTo(to.p)
        out.p.lerpVectors(from.p, to.p, k)
        out.p.y += Math.sin(Math.PI * k) * Math.min(1.8, Math.max(0, far - 0.4) * 0.22)
        out.q.slerpQuaternions(from.q, to.q, k)
        out.s.lerpVectors(from.s, to.s, k)
        return true
    }
    }
}

/** When each of some starts: in the order of `key`, `apart` seconds from one to the next, all of them within `most` */
export function inTurn(keys: readonly number[], apart: number, most: number): number[] {
    const order = keys.map((_, i) => i).sort((a, b) => keys[a] - keys[b]), step = Math.min(apart, most / Math.max(1, keys.length - 1)), out: number[] = []
    order.forEach((i, k) => { out[i] = k * step })
    return out
}

/** Which of the old each of the new was: the nearest of its kind, the surest pairs first; -1 for one that is new */
export function pairs(old: readonly {pose: Pose, kind: string}[], now: readonly {pose: Pose, kind: string}[], most = Infinity): number[] {
    const out = now.map(() => -1), taken = new Set<number>(), near: [number, number, number][] = []
    const by = new Map<string, number[]>()
    old.forEach((o, i) => { const l = by.get(o.kind); if (l) l.push(i); else by.set(o.kind, [i]) })
    now.forEach((n, j) => { for (const i of by.get(n.kind) ?? []) { const d = old[i].pose.p.distanceToSquared(n.pose.p) + old[i].pose.s.distanceToSquared(n.pose.s) * 0.3; if (d < most * most) near.push([d, i, j]) } })
    near.sort((a, b) => a[0] - b[0])
    for (const [, i, j] of near) if (out[j] < 0 && !taken.has(i)) { out[j] = i; taken.add(i) }
    return out
}

const a = new Matrix4(), b = new Matrix4(), one = new Vector3(1, 1, 1), k3 = new Vector3(), qi = new Quaternion()
/** The matrix that takes a thing made for the pose `home` to the pose `now` */
export function carry(home: Pose, now: Pose, out: Matrix4): Matrix4 {
    k3.set(now.s.x / home.s.x, now.s.y / home.s.y, now.s.z / home.s.z)
    a.compose(now.p, now.q, k3)
    b.compose(v.set(0, 0, 0), qi.copy(home.q).invert(), one).multiply(out.makeTranslation(-home.p.x, -home.p.y, -home.p.z))
    return out.multiplyMatrices(a, b)
}

/** a box, and one that has just come */
export const PLAIN = new Color('#fbf7ee'), NEW = new Color('#f0935a')
