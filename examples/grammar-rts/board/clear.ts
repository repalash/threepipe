// The eye does not go into a thing: what stands about it is a few boxes, and along the way one looks it backs out of those it would be in.

/** a thing that stands there, by its two corners (metres) */
export interface Solid {x0: number, y0: number, z0: number, x1: number, y1: number, z1: number}
/** it stays so far out of them */
export const AIR = 0.9

type Way = readonly [number, number, number]
const within = (all: readonly Solid[], x: number, y: number, z: number, way: Way, d: number) => { const ex = x + way[0] * d, ey = y + way[1] * d, ez = z + way[2] * d; return all.find(b => ex > b.x0 - AIR && ex < b.x1 + AIR && ey > b.y0 && ey < b.y1 + AIR && ez > b.z0 - AIR && ez < b.z1 + AIR) }
/** How far from a place (along `way`, of length 1) the eye is to be, if it is asked to be so far and may stand in none of them: farther off, or
 * nearer if that is the shorter way out (under a tree's crown), but never nearer than `least` */
export function clearOf(all: readonly Solid[], x: number, y: number, z: number, way: Way, far: number, least = far): number {
    const go = (out: boolean) => {
        let d = far
        for (let tries = 0; tries < 8; tries++) {
            const s = within(all, x, y, z, way, d)
            if (!s) return d
            // (where that way comes into it, and where it leaves)
            let on = -Infinity, off = Infinity
            for (const [o, v, lo, hi] of [[x, way[0], s.x0 - AIR, s.x1 + AIR], [y, way[1], s.y0, s.y1 + AIR], [z, way[2], s.z0 - AIR, s.z1 + AIR]]) if (Math.abs(v) > 1e-6) { on = Math.max(on, ((v > 0 ? lo : hi) - o) / v); off = Math.min(off, ((v > 0 ? hi : lo) - o) / v) }
            d = out ? off + 0.02 : on - 0.02
            if (!out && d < least) return -Infinity
        }
        return out ? d : -Infinity
    }
    const off = go(true), on = least < far ? go(false) : -Infinity
    return far - on < off - far ? on : off
}
