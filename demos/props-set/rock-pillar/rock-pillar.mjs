/**
 * rock-pillar (rocks-set.spec.md 1.6), game-sized defaults (spec open question 8):
 * - `hoodoo` 6 m: soft layers under a harder cap; harder layers stand out, softer ones recede (NPS Bryce Canyon: by
 *   their calcium-carbonate cement); the cap 0.6 m thick and 1.3 x the neck under it (chosen); a talus flare at the foot.
 * - `sea-stack` 20 m: bedded sandstone (Old Man of Hoy: soft pebbly beds between harder flagstones, a notched profile),
 *   flat faces along vertical joints (waves cut along joints and bedding), a notch 1.5 m high at the base where waves
 *   undercut it (Wikipedia "Stack (geology)"). Its origin is on the wave-cut platform.
 * - `spire` 12 m: a tall tapering pinnacle with no cap.
 * One column mesh per pillar: the radius at each height is a strata profile (a seeded sequence of hard and soft beds)
 * times a slow noise round the axis; joints are planes in the same radial function (a smooth crease), buried 0.3 to
 * 0.5 m (chosen) and cut flat there. Coarser levels are fitted into LOD 0's box.
 */
import {MM} from '../lib.mjs'
import {columnBody, fit, addBody, inspectAll, detailOf, rng, subSeed, range} from '../rock-kit/rock-kit.mjs'
import {perlinFbm} from '../rock-kit/noise.mjs'

const v = (variant, seed, color) => ({params: {variant, seed, slotColors: {rock: color}}})
export const meta = {
    id: 'rock-pillar', label: 'Rock pillar', ground: false, colors: {},
    variants: {hoodoo: v('hoodoo', 1, '#c98c6b'), 'hoodoo-s2': v('hoodoo', 2, '#c98c6b'), 'sea-stack': v('sea-stack', 1, '#9e5a45'), spire: v('spire', 1, '#8e8a83')},
}

// (chosen) shapes; after the first GPU sheet the beds' contrast came down and their edges softened (they read as a
// turned chess piece), and the noise round the axis went up
export const KINDS = {
    hoodoo: {H: 6, r: 0.55, embed: 0.3, rings: [120, 60, 30], segs: [64, 32, 16], beds: [0.25, 0.7], hard: [1.0, 1.1], soft: [0.8, 0.92], cap: 0.6, flare: 0.8, taper: 0.9, joints: 0, noise: 0.12, blend: 0.15},
    'sea-stack': {H: 20, r: 4.0, embed: 0.5, rings: [200, 100, 50], segs: [96, 48, 24], beds: [0.4, 2.0], hard: [1.0, 1.05], soft: [0.94, 0.98], cap: 0, flare: 0, taper: 0.7, joints: 4, notch: 1.5, noise: 0.1, blend: 0.25},
    spire: {H: 12, r: 1.5, embed: 0.4, rings: [150, 75, 38], segs: [64, 32, 16], beds: [0.5, 1.6], hard: [1.0, 1.05], soft: [0.92, 0.97], cap: 0, flare: 0.5, taper: 0.25, joints: 3, noise: 0.12, blend: 0.2},
}

/** The pillar's draws (made once, the same at every level): beds, joints, noise offsets. */
function draws(variant, seed) {
    const K = KINDS[variant], r = rng(subSeed(seed, 1))
    const beds = []
    let y = 0, hard = r() < 0.5
    while (y < K.H) { const th = range(r, ...K.beds); beds.push({y0: y, y1: y + th, k: range(r, ...(hard ? K.hard : K.soft))}); y += th; hard = !hard }
    const joints = []
    const a0 = range(r, 0, 2 * Math.PI)
    for (let i = 0; i < K.joints; i++) joints.push({a: a0 + 2 * Math.PI * i / K.joints + range(r, -0.4, 0.4), d: range(r, 0.62, 0.78)})
    return {beds, joints, off: [range(r, -50, 50), range(r, -50, 50), range(r, -50, 50)], ell: range(r, 0.75, 0.95)}
}

/** The bed factor at height y: the beds' hardness, blended over 8% of the radius at each bed boundary (chosen). */
function bedAt(beds, y, blend) {
    const i = beds.findIndex(b => y < b.y1), b = beds[Math.max(0, i < 0 ? beds.length - 1 : i)]
    const next = beds[beds.indexOf(b) + 1], prev = beds[beds.indexOf(b) - 1]
    if (next && b.y1 - y < blend) return b.k + (next.k - b.k) * (1 - (b.y1 - y) / blend) / 2
    if (prev && y - b.y0 < blend) return b.k + (prev.k - b.k) * (1 - (y - b.y0) / blend) / 2
    return b.k
}

function pillarBody(variant, seed, lod) {
    const K = KINDS[variant], d = draws(variant, seed)
    const H = K.H + K.embed
    return columnBody({rings: K.rings[lod], segs: K.segs[lod], y: t => t * H - K.embed, radius: (t, a) => {
        const y = t * H - K.embed, yy = Math.max(0, y)
        let r = K.r * (1 - (1 - K.taper) * yy / K.H) // the taper
        r *= 1 / Math.hypot(Math.cos(a), Math.sin(a) / d.ell) // a slightly flattened section
        // the cap: 1.3 x the neck (the bed under it, made soft), its edge blended over 5 cm
        const neck = K.soft[0], capY = K.H - K.cap
        const bed = !K.cap ? bedAt(d.beds, yy, K.blend) : yy >= capY ? 1.3 * neck : yy > capY - 1.5 ? neck : bedAt(d.beds, yy, K.blend)
        r *= K.cap && Math.abs(yy - capY) < 0.05 ? neck + (1.3 * neck - neck) * (yy - capY + 0.05) / 0.1 : bed
        if (K.flare) r *= 1 + 0.6 * Math.exp(-yy / K.flare) // the talus flare at the foot
        if (K.notch) r *= yy < K.notch ? 0.7 + 0.3 * Math.pow(Math.abs(yy - K.notch / 2) / (K.notch / 2), 2) : 1 // wave notch, 30% deep at its middle (chosen)
        // the joints: vertical planes at distance d x (radius) along their azimuth; the radius is the smooth min
        for (const j of d.joints) {
            const c = Math.cos(a - j.a)
            if (c <= 0.05) continue
            const tj = j.d * K.r * (1 - (1 - K.taper) * yy / K.H) / c, k = 0.1 * K.r, h = Math.max(k - Math.abs(r - tj), 0) / k
            r = Math.min(r, tj) - h * h * k / 4
        }
        // the top closes in the last 2.5% (a rounded cap or the spire's point)
        const top = (y - (K.H - 0.025 * K.H)) / (0.025 * K.H)
        if (top > 0) r *= Math.sqrt(Math.max(0, 1 - top * top))
        // the noise: slow round the axis and up the height (lumps, not rings), then finer
        const p = [Math.cos(a) * 0.9 + d.off[0], y / K.r * 0.35 + d.off[1], Math.sin(a) * 0.9 + d.off[2]]
        return r * (1 + K.noise * perlinFbm(p, 4, 0.55, 2, false))
    }})
}

const boxOf = pos => ({mn: [0, 1, 2].map(i => Math.min(...pos.map(p => p[i]))), mx: [0, 1, 2].map(i => Math.max(...pos.map(p => p[i])))})
/** The mean distance from the axis of the ring of vertices nearest height y. */
function ringRadius(V, y) {
    const ys = [...new Set(V.map(p => p[1].toFixed(4)))].map(Number)
    const yr = ys.reduce((m, q) => Math.abs(q - y) < Math.abs(m - y) ? q : m, ys[0])
    const at = V.filter(p => Math.abs(p[1] - yr) < 1e-4)
    return at.reduce((s, p) => s + Math.hypot(p[0], p[2]), 0) / at.length
}

export function build(b) {
    const {variant = 'hoodoo', seed = 1} = b.params
    const K = KINDS[variant]
    if (!K) throw new Error(`rock-pillar: unknown variant ${variant}`)
    // every level fitted into LOD 0's box, centred on the axis
    const b0 = boxOf(pillarBody(variant, seed, 0).pos)
    const hx = Math.max(-b0.mn[0], b0.mx[0]), hz = Math.max(-b0.mn[2], b0.mx[2])
    const body = fit(pillarBody(variant, seed, b.lod), [{co: [0, -K.embed + 0.002, 0], no: [0, -1, 0]}], [-hx, -K.embed, -hz], [hx, K.H, hz])
    addBody(b, 'pillar', 'rock', body)
    b.landmark(`${K.H} m tall`, 'pillar', 'max', 'y', K.H, 1 * MM)
    b.landmark(`buried ${(K.embed / MM).toFixed(0)} mm (min y)`, 'pillar', 'min', 'y', -K.embed)
    if (variant === 'hoodoo') b.verify('the cap is wider than the neck under it (>= 1.2 x)', [inspectAll('pillar')], ([res]) => {
        const {V} = detailOf(res, 'pillar')
        const cap = ringRadius(V, K.H - K.cap / 2), neck = Math.min(...[0.2, 0.5, 0.8, 1.1, 1.4].map(dy => ringRadius(V, K.H - K.cap - dy)))
        return {got: `cap ${(cap / MM).toFixed(0)} mm, neck ${(neck / MM).toFixed(0)} mm: ${(cap / neck).toFixed(2)}`, want: '>= 1.2', ok: cap / neck >= 1.2}
    })
    if (variant === 'sea-stack') b.verify('the wave notch: narrower at 0.75 m than at 3 m', [inspectAll('pillar')], ([res]) => {
        const {V} = detailOf(res, 'pillar')
        const n = ringRadius(V, 0.75), up = ringRadius(V, 3)
        return {got: `${(n / MM).toFixed(0)} vs ${(up / MM).toFixed(0)} mm: ${(n / up).toFixed(3)}`, want: '< 0.95', ok: n / up < 0.95}
    })
    b.budget({hoodoo: [16000, 4000, 1100], 'sea-stack': [39000, 9800, 2500], spire: [19500, 4900, 1300]}[variant][b.lod])
    return b
}
