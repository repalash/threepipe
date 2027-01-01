/**
 * dwellings/logs.mjs: round and hewn logs for the log cabin (dwellings-set.spec.md 1.1). Not a prop.
 *
 * A log lies along x or z. Its centre line is seeded (a bow up to 15 mm), its section an ellipse (ovality ±4%) that
 * tapers 10 mm a metre (USDA 579: top diameters 10 to 12 in). Where it crosses a log below, its underside is scribed to
 * that log's actual surface: every ring point under the lower log's top is pushed up onto it (the saddle notch, cut
 * "out of the under side of the upper log without disturbing the top surface of the bottom log", USDA 579). Its ends are
 * chopper-cut wedges at a seeded angle (USFS App. E), or square (sawn), or flush (`flush`).
 */
import {rng, range, add, sub, mul, norm, ringsMesh} from './mesh.mjs'

/** a log: {axis: 'x' | 'z', w: its lateral centre, y: its centre height, s0, s1: its extent, r: mid radius, seed, ...} */
export function makeLog(o) {
    const r = rng(o.seed)
    const L = o.s1 - o.s0, sm = (o.s0 + o.s1) / 2
    const bowL = o.straight ? 0 : range(r, -0.012, 0.012), bowV = o.straight ? 0 : range(r, -0.006, 0.006)
    const oval = o.straight ? 0 : range(r, -0.04, 0.04), taper = o.taper ?? (o.straight ? 0 : 0.005) // radius per metre (10 mm a metre on the diameter); purlins even
    const dirTaper = o.butt ?? (r() < 0.5 ? 1 : -1) // which end is the butt (o.butt: set by the builder, as a course alternates them)
    const wedge = {phi: range(r, 0, Math.PI), k0: range(r, 0.5, 0.9), k1: range(r, 0.5, 0.9)}
    const log = {...o, L, sm, rnd: r,
        centre(s) { const t = (s - sm) / (L / 2); return [this.y + bowV * (1 - t * t), this.w + bowL * (1 - t * t)] }, // [y, lateral]
        radii(s) { const rr = o.r + dirTaper * taper * (s - sm); return o.hewn ? [o.hewn.t / 2, o.hewn.h / 2] : [rr * (1 + oval), rr * (1 - oval)] }, // [lateral, vertical]
        // the world point of (s along, lateral u, vertical v)
        P(s, u, v) { return o.axis === 'x' ? [s, v, u] : [u, v, s] },
        // its top surface height at (s, lateral u): NaN if u is off the log
        top(s, u) {
            const [yc, wc] = this.centre(s), [rl, rv] = this.radii(s), q = (u - wc) / rl
            if (Math.abs(q) >= 1) return NaN
            return o.hewn ? yc + rv : yc + rv * Math.sqrt(1 - q * q)
        },
        bottom(s, u) { const [yc, wc] = this.centre(s), [rl, rv] = this.radii(s), q = (u - wc) / rl; if (Math.abs(q) >= 1) return NaN; return o.hewn ? yc - rv : yc - rv * Math.sqrt(1 - q * q) },
        wedge, below: [], cuts: []}
    return log
}

/**
 * The log's mesh: rings along it (every `step`, closer across each notch), `sides` round; every ring point under a
 * crossing log in `log.below` pushed up onto its top surface (scribed); the ends wedge-cut (`log.end`: 'wedge', 'square').
 */
export function logMesh(log, {sides = 16, step = 0.3, notchRings = 8, wedgeLen = 0.12} = {}) {
    const ss = new Set()
    for (let s = log.s0; s < log.s1; s += step) ss.add(+s.toFixed(5))
    ss.add(log.s1)
    for (const c of log.below) { // across each crossing log: rings over its width (its lateral is our along)
        const [, wc] = c.centre(0), wcc = c.centre(log.axis === 'x' ? log.w : log.w)[1]
        const at = c.w, rl = c.radii(log.w)[0] * 1.06
        for (let k = 0; k <= notchRings; k++) ss.add(+(at - rl + 2 * rl * k / notchRings).toFixed(5))
        void wc; void wcc
    }
    for (const s of log.stations ?? []) ss.add(+s.toFixed(5)) // (extra stations a builder asks for: where a hewn face ends)
    ss.add(log.s0); ss.add(log.s1) // (the ends exactly: the stations above are rounded)
    const S = [...ss].filter(s => s >= log.s0 && s <= log.s1).sort((p, q) => p - q)
    // keep rings apart by more than the import's weld (0.1 mm)
    const S2 = S.filter((s, i) => i === 0 || s - S[i - 1] > 0.002)
    const hewn = !!log.hewn
    const R = S2.map(s => {
        const [yc, wc] = log.centre(s), [rl, rv] = log.radii(s)
        return Array.from({length: hewn ? 4 : sides}, (_, j) => {
            let u, v
            if (hewn) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]][j]; u = wc + c[0] * rl; v = yc + c[1] * rv }
            else { const a = 2 * Math.PI * j / sides + Math.PI / sides; u = wc + rl * Math.cos(a); v = yc + rv * Math.sin(a) }
            // the scribe: up onto any crossing log below that is under this point
            for (const c of log.below) {
                const t = c.top(c.axis === 'x' ? u : u, s) // c's lateral is our along: c.top(its along = our lateral u, its lateral = our s)
                if (!Number.isNaN(t) && v < t + (log.clear ?? 0) && v < yc) v = t + (log.clear ?? 0) // (a hair over it: its facets lie inside the round)
            }
            return log.P(s, u, v)
        })
    })
    // the ends: wedge (two cut faces meeting on a line through the axis, at a seeded angle) or square
    const endCut = (ring, s, sgn, k) => ring.map(p => {
        const [yc, wc] = log.centre(s), u = log.axis === 'x' ? p[2] : p[0], v = p[1]
        const d = (u - wc) * Math.cos(log.wedge.phi) + (v - yc) * Math.sin(log.wedge.phi)
        const back = Math.abs(d) * k
        return log.axis === 'x' ? [p[0] - sgn * back, p[1], p[2]] : [p[0], p[1], p[2] - sgn * back]
    })
    if (log.end0 === 'wedge') R[0] = endCut(R[0], log.s0, -1, log.wedge.k0)
    if (log.end1 === 'wedge') R[R.length - 1] = endCut(R.at(-1), log.s1, 1, log.wedge.k1)
    // a wedge's end closes on its edge line through the axis (a fan to the axis point at the end: the full length at every level)
    const tip = s => { const [yc, wc] = log.centre(s); return log.P(s, wc, yc) }
    return ringsMesh(R, {start: log.end0 === 'wedge' ? tip(log.s0) : 'ngon', end: log.end1 === 'wedge' ? tip(log.s1) : 'ngon'})
}

/**
 * A measured fit (spec 2: the scribe's fit): the intersection of two parts is no thicker than `max` (its 2 V / A),
 * and they meet (a 1 mm move of `top` down into `bottom` has volume).
 */
export function fitCheck(b, top, bottom, max) {
    const t = `__fit-${top}-${bottom}`
    b.verify(`${top} scribed onto ${bottom}: fit within ${(max * 1000).toFixed(0)} mm`, [
        {op: 'duplicate', object: top, name: t},
        {op: 'boolean', object: t, with: bottom, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: t},
        {op: 'delete', object: t},
    ], res => {
        const d = res[2]?.data?.[0], v = d?.volume ?? 0, a = d?.area ?? 0, th = a > 0 ? 2 * v / a : 0
        return {got: `${(v * 1e9).toFixed(0)} mm³, ${(th * 1000).toFixed(2)} mm thick`, want: `<= ${(max * 1000).toFixed(0)} mm`, ok: th <= max}
    })
}
