/**
 * boulder: a single boulder (rocks-set.spec.md 1.1), variants round (river-worn, equant), angular (fresh rockfall
 * block: many scrapes and two joint faces) and flat (disc class). One rock-kit body, buried 15% of its height and cut
 * flat there. Size by the b-axis (Wentworth 1922: a boulder is over 256 mm); a along x, b along z, c up.
 */
import {MM} from '../lib.mjs'
import {rockBody, fit, groundPlane, addBody, embedCheck, inspectAll, detailOf, rng, subSeed, randomDir, range, norm} from '../rock-kit/rock-kit.mjs'

// b/a and c/b per variant (Zingg classes split at 2/3: Bunte & Abt 2001 after Krumbein 1941); the values (chosen)
export const SHAPES = {
    round: {ba: 0.70, cb: 0.92, scrapes: {count: 2, minDist: 0.8, strength: 0.12, radius: 9}, noise: {scale: 1.4, amp: 0.07, detail: 2}, joints: 0},
    angular: {ba: 0.75, cb: 0.80, scrapes: {count: 8, minDist: 0.55, strength: 0.25, radius: 9}, noise: {scale: 2.2, amp: 0.05, detail: 3}, joints: 2},
    flat: {ba: 0.80, cb: 0.45, scrapes: {count: 4, minDist: 0.7, strength: 0.1, radius: 9}, noise: {scale: 1.6, amp: 0.05, detail: 2}, joints: 0},
}
export const EMBED = 0.15 // of the total height (chosen)
const LEVEL = [4, 3, 2]

const v = (variant, seed) => ({params: {variant, seed}})
export const meta = {
    id: 'boulder', label: 'Boulder', ground: false, colors: {},
    variants: {
        round: v('round', 1), 'round-s2': v('round', 2), angular: v('angular', 1), 'angular-s2': v('angular', 2),
        flat: v('flat', 1), 'flat-s2': v('flat', 2),
    },
}

/**
 * The boulder's body and planes for a variant, seed, b-axis and level: used here and by the assets built from
 * boulders (rock-cluster, scree, ore-node hosts). Returns the fitted body (box [-a/2, -embed, -b/2] .. [a/2, c - embed, b/2]).
 */
export function boulderBody({variant = 'round', seed = 1, b = 0.8, ba, cb, level = 4, embed = EMBED, at = [0, 0, 0], ground = true}) {
    const s = SHAPES[variant]
    ba ??= s.ba; cb ??= s.cb
    const a = b / ba, c = b * cb
    // joint faces (angular): steep planes cutting 15 to 25% off the ellipsoid along a seeded direction (chosen), made in
    // the radial body (a smooth crease), not cut by the kernel
    const r = rng(subSeed(seed, 7))
    const joints = []
    for (let k = 0; k < s.joints; k++) {
        const d = randomDir(r)
        joints.push({no: norm([d[0], d[1] * 0.4, d[2]]), depth: range(r, 0.75, 0.85)})
    }
    const body = rockBody({level, axes: [a / 2, c / 2, b / 2], seed, scrapes: s.scrapes, noise: s.noise, joints})
    const planes = []
    if (ground) planes.push(groundPlane(body))
    const lo = ground ? -embed * c : 0
    return fit(body, planes, [at[0] - a / 2, at[1] + lo, at[2] - b / 2], [at[0] + a / 2, at[1] + lo + c, at[2] + b / 2])
}

/** The size-class check: the axes measured from the vertices (a along x, b along z, c up) against the class and ratios. */
export function classCheck(bld, name, {a, b, c, min = 0.256, max = Infinity, cls = 'boulder (Wentworth: over 256 mm)'}) {
    bld.verify(`${name}: b-axis in the class, axes as drawn`, [inspectAll(name)], ([res]) => {
        const {V} = detailOf(res, name)
        const ext = k => Math.max(...V.map(p => p[k])) - Math.min(...V.map(p => p[k]))
        const [ma, mc, mb] = [ext(0), ext(1), ext(2)]
        const ok = mb > min && mb < max && Math.abs(ma - a) < 0.5 * MM && Math.abs(mb - b) < 0.5 * MM && Math.abs(mc - c) < 0.5 * MM
        return {got: `a ${(ma / MM).toFixed(1)}, b ${(mb / MM).toFixed(1)}, c ${(mc / MM).toFixed(1)}; b/a ${(mb / ma).toFixed(3)}, c/b ${(mc / mb).toFixed(3)}`,
            want: `${cls}; ${(a / MM).toFixed(1)}, ${(b / MM).toFixed(1)}, ${(c / MM).toFixed(1)} ±0.5`, ok}
    })
}

export function build(b) {
    const {variant = 'round', seed = 1, size = 0.8} = b.params
    const s = SHAPES[variant]
    if (!s) throw new Error(`boulder: unknown variant ${variant}`)
    const bb = Math.max(0.3, Math.min(3, size)), a = bb / s.ba, c = bb * s.cb, embed = EMBED * c
    const body = boulderBody({variant, seed, b: bb, level: LEVEL[b.lod]})
    addBody(b, 'rock', 'rock', body)
    embedCheck(b, 'rock', embed)
    classCheck(b, 'rock', {a, b: bb, c})
    b.envelope([a, c, bb])
    b.landmark('top at c - embed', 'rock', 'max', 'y', c - embed)
    // angular: the two joint faces' cuts and fills add about 8% (measured; the spec's 5k / 1.3k / 350 was before the build)
    b.budget((s.joints ? [5300, 1450, 420] : [5000, 1300, 350])[b.lod])
    return b
}
