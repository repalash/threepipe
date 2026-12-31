import {Quaternion, Vector3} from 'threepipe'

// How things move here: as solid things do. Nothing grows, stretches or appears: a block has one size, comes from out of
// the picture, is lowered, slows down, and touches the ground at the pace a mason would set it down; a large one takes
// longer than a small one. It comes only when what it stands on is there. A saw cut moves nothing: a thin gap runs through
// the stone. What breaks falls by the physics engine (fall.ts). Only plants grow, and water rises.

/** Where a thing is: its middle, its turn, its size (metres) */
export interface Pose {p: Vector3, q: Quaternion, s: Vector3}

/** The way of one thing: where it is at a time (seconds of this step); false: it is not in the picture */
export interface Way {at(t: number, out: Pose): boolean, /** when it is at rest */ end: number}

export const poseOf = (p = new Vector3(), q = new Quaternion(), s = new Vector3(1, 1, 1)): Pose => ({p, q, s})
export const copyOf = (o: Pose): Pose => ({p: o.p.clone(), q: o.q.clone(), s: o.s.clone()})
const put = (out: Pose, o: Pose) => { out.p.copy(o.p); out.q.copy(o.q); out.s.copy(o.s) }

/** the pace at which a thing touches down (metres a second) */
const TOUCH = 0.45
/** how high over its place a thing comes into being: over the picture's upper edge */
const HIGH = 17

const turn = new Quaternion(), axis = new Vector3()

/** how long a thing of this size is lowered: a small stone under a second, a great slab nearly two */
export const lowering = ({s}: Pose) => Math.min(1.9, 0.95 + 0.27 * Math.log10(1 + s.x * s.y * s.z * 9))

export const still = (o: Pose): Way => ({end: 0, at: (_t, out) => { put(out, o); return true }})

/** Lowered from above onto its place, which it touches at `land`. `out`: then pushed home that way, as a panel into a frame */
export function lowered(o: Pose, land: number, out?: Vector3): Way {
    const time = lowering(o), swing = Math.sin(o.p.x * 7.3 + o.p.z * 3.1) * 0.6, push = out ? 0.34 : 0, set = land - push
    return {
        end: land,
        at(t, to) {
            const left = set - t
            if (left > time) return false
            put(to, o)
            if (left > 0) {
                const x = left / time
                // it brakes all the way down, and is at walking pace when it touches
                to.p.y += TOUCH * left + HIGH * x * x * x
                // it hangs, so it lags and swings a little; at rest when it is down
                to.p.x += swing * x * x
                to.q.premultiply(turn.setFromAxisAngle(axis.set(0.6, 0, 0.8), 0.045 * x * Math.sin(left * 6 + swing * 9)))
            }
            if (out) {
                const home = Math.min(1, Math.max(0, (t - set) / push))
                to.p.addScaledVector(out, 0.42 * (1 - home) * (1 - home))
            }
            return true
        },
    }
}

/** A plant: from a seedling to its size, quickly at first and ever slower */
export const grown = (o: Pose, start: number, time: number): Way => ({
    end: start + time,
    at(t, out) {
        const x = Math.min(1, (t - start) / time)
        if (x <= 0) return false
        put(out, o)
        const k = 0.04 + 0.96 * (1 - (1 - x) ** 2.4)
        out.s.multiplyScalar(k)
        out.p.y -= o.s.y * (1 - k) / 2
        return true
    },
})

/** Water let in: its surface comes up from below */
export const risen = (o: Pose, start: number, time: number): Way => ({
    end: start + time,
    at(t, out) {
        const x = Math.min(1, (t - start) / time)
        if (x <= 0) return false
        put(out, o)
        out.p.y -= (o.s.y * 0.5 + 0.12) * (1 - x) ** 1.5
        return true
    },
})

/** there from a moment on, or until one */
export const from = (way: Way, start: number): Way => ({end: Math.max(way.end, start), at: (t, out) => t >= start && way.at(t, out)})
export const until = (way: Way, stop: number): Way => ({end: Math.min(way.end, stop), at: (t, out) => t < stop && way.at(t, out)})

/** Each stone of a cut comes free: from where it lay in the block to its own place, a few centimetres at most */
export const loosened = (was: Pose, o: Pose, start: number): Way => ({
    end: start + 0.22,
    at(t, out) {
        if (t < start) return false
        const x = Math.min(1, (t - start) / 0.22), k = 1 - (1 - x) ** 3
        put(out, o)
        out.p.lerpVectors(was.p, o.p, k)
        out.q.slerpQuaternions(was.q, o.q, k)
        return true
    },
})

/** Off the ground at `start`: slowly at first, ever faster; `gone` later it is out of sight */
export const lifted = (o: Pose, start: number, gone: number): Way => ({
    end: start + gone,
    at(t, out) {
        const x = Math.max(0, t - start)
        put(out, o)
        out.p.y += 2.6 * x * x
        return x < gone
    },
})

/** A recorded way: sixty places a second, as x y z and a turn, from `start` on */
export const recorded = (o: Pose, track: Float32Array, start = 0): Way => {
    const n = track.length / 7
    return {
        end: start + (n - 1) / 60,
        at(t, out) {
            put(out, o)
            const x = Math.min(n - 1.001, Math.max(0, (t - start) * 60)), i = Math.floor(x), f = x - i, a = i * 7, b = a + 7
            out.p.set(track[a] + (track[b] - track[a]) * f, track[a + 1] + (track[b + 1] - track[a + 1]) * f, track[a + 2] + (track[b + 2] - track[a + 2]) * f)
            out.q.set(track[a + 3], track[a + 4], track[a + 5], track[a + 6]).slerp(turn.set(track[b + 3], track[b + 4], track[b + 5], track[b + 6]), f)
            return true
        },
    }
}

/** the middle and the half sizes of a pose as seen along the world's axes */
export function extent({q, s}: Pose, out = new Vector3()): Vector3 {
    const x = axis.set(1, 0, 0).applyQuaternion(q), ax = Math.abs(x.x) * s.x, ay = Math.abs(x.y) * s.x, az = Math.abs(x.z) * s.x
    const y = axis.set(0, 1, 0).applyQuaternion(q), bx = Math.abs(y.x) * s.y, by = Math.abs(y.y) * s.y, bz = Math.abs(y.z) * s.y
    const z = axis.set(0, 0, 1).applyQuaternion(q)
    return out.set((ax + bx + Math.abs(z.x) * s.z) / 2, (ay + by + Math.abs(z.y) * s.z) / 2, (az + bz + Math.abs(z.z) * s.z) / 2)
}

/** The moments of some things in the order of their `keys`, `apart` from one to the next */
export function inTurn(keys: readonly number[], apart: number, first = 0): number[] {
    const out: number[] = []
    keys.map((_, i) => i).sort((a, b) => keys[a] - keys[b]).forEach((i, k) => { out[i] = first + k * apart })
    return out
}

/** When each of some things touches down: at its moment in `wished`, but not before what it stands on is down */
export function landings(poses: readonly Pose[], wished: readonly number[]): number[] {
    const out = [...wished], half = poses.map(o => extent(o))
    const foot = (i: number) => poses[i].p.y - half[i].y
    for (const i of poses.map((_, k) => k).sort((a, b) => foot(a) - foot(b))) {
        for (let j = 0; j < poses.length; j++) {
            if (j === i || foot(j) >= foot(i) - 0.02) continue
            const gap = foot(i) - (poses[j].p.y + half[j].y)
            if (gap < -0.6 && half[j].y > 0.3 || gap > 0.15) continue
            if (Math.abs(poses[i].p.x - poses[j].p.x) < half[i].x + half[j].x + 0.02 && Math.abs(poses[i].p.z - poses[j].p.z) < half[i].z + half[j].z + 0.02) out[i] = Math.max(out[i], out[j] + 0.13)
        }
    }
    return out
}
