/**
 * stone-slab (rocks-set.spec.md 1.5): `flat`, a bedded slab lying flat, its faces bedding planes and its outline one
 * Voronoi cell; `standing`, a standing stone 3.0 m above ground, a quarter of its length buried (Stonehenge Stone 56:
 * 2.13 of 8.71 m, English Heritage); `menhir`, 5.0 m above ground, tapering to the top, buried 24%.
 */
import {MM} from '../lib.mjs'
import {rockBody, columnBody, fit, groundPlane, addBody, embedCheck, rng, subSeed, range, norm} from '../rock-kit/rock-kit.mjs'
import {perlinFbm} from '../rock-kit/noise.mjs'

const v = (variant, seed, extra = {}) => ({params: {variant, seed, ...extra}})
const SARSEN = {slotColors: {rock: '#b4ab98'}} // (chosen) sarsen grey-buff
const SANDSTONE = {slotColors: {rock: '#a8987c'}} // (chosen)
export const meta = {
    id: 'stone-slab', label: 'Stone slab', ground: false, colors: {},
    variants: {
        flat: v('flat', 1, SANDSTONE), 'flat-s2': v('flat', 2, SANDSTONE),
        standing: v('standing', 1, SARSEN), 'standing-s2': v('standing', 2, SARSEN),
        menhir: v('menhir', 1, SARSEN), 'menhir-s2': v('menhir', 2, SARSEN),
    },
}

// (chosen) sizes, spec table 1.5; buried fraction of the whole length 24% (Stone 56) for the two upright variants
export const SIZES = {
    flat: {w: 1.2, d: 0.8, above: 0.10, embed: 0.02},
    standing: {w: 1.2, d: 0.6, above: 3.0, embed: 1.0},
    menhir: {w: 1.6, d: 1.0, above: 5.0, embed: 1.6},
}

function flatSlab(b, seed, {w, d, above, embed}) {
    const r = rng(subSeed(seed, 1))
    const level = [4, 3, 2][b.lod]
    // a flattened ellipsoid, a little larger than the slab, cut by the bedding and one Voronoi cell's walls
    // a superellipsoid (exponent 4, chosen): flat faces with rounded edges; its noisy top is the riven bedding face
    const body = rockBody({level, axes: [w * 0.62, 0.075, d * 0.62], seed, power: 4, noise: {scale: 2.2, amp: 0.035, detail: 4}})
    const planes = []
    // the Voronoi cell of the centre seed of a jittered 3 x 3 grid (spacing = the slab's size): its walls are the
    // bisector planes to the 8 neighbours, tilted up to 12° from vertical (chosen) so the edges are not sawn
    const sx = w * 0.62, sz = d * 0.62
    const jit = () => [range(r, -0.3, 0.3), range(r, -0.3, 0.3)]
    const c0 = jit()
    for (const [i, j] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
        const q = jit(), p = [(i + q[0] - c0[0]) * sx * 1.4, (j + q[1] - c0[1]) * sz * 1.4]
        const n = norm([p[0], range(r, -0.2, 0.2) * Math.hypot(p[0], p[1]), p[1]])
        planes.push({co: [p[0] / 2, 0, p[1] / 2], no: n})
    }
    // the base: the ground cut, a flat bedding face (the top is the body's own surface)
    planes.push({co: [0, -0.05, 0], no: [0, -1, 0]})
    return fit(body, planes, [-w / 2, -embed, -d / 2], [w / 2, above, d / 2])
}

function uprightStone(b, seed, variant, {w, d, above, embed}) {
    const r = rng(subSeed(seed, 2))
    const H = above + embed, L = b.lod
    const rings = [[60, 30, 15], [80, 40, 19]][variant === 'menhir' ? 1 : 0][L], segs = [[40, 20, 10], [48, 24, 12]][variant === 'menhir' ? 1 : 0][L]
    const taper = variant === 'menhir' ? range(r, 0.45, 0.55) : range(r, 0.15, 0.25) // top width / base (chosen)
    const lean = [range(r, -0.04, 0.04), range(r, -0.04, 0.04)] // a slight lean of the axis per height (chosen)
    const off = [range(r, -50, 50), range(r, -50, 50), range(r, -50, 50)]
    const n = 3 // superellipse exponent: a rounded slab section (chosen)
    const body = columnBody({rings, segs, y: t => t * H, radius: (t, a) => {
        const ca = Math.cos(a), sa = Math.sin(a)
        let rr = 1 / Math.pow(Math.abs(ca / (w / 2)) ** n + Math.abs(sa / (d / 2)) ** n, 1 / n)
        rr *= 1 - (1 - (variant === 'menhir' ? taper : 1 - taper)) * t
        // the rounded top: the last 8% of the height closes as a quarter ellipse (chosen)
        if (t > 0.92) rr *= Math.sqrt(Math.max(0, 1 - ((t - 0.92) / 0.08) ** 2))
        // the bottom 3% closes too (cut away by the ground plane)
        if (t < 0.03) rr *= Math.sqrt(Math.max(0, 1 - ((0.03 - t) / 0.03) ** 2))
        const p = [ca * 1.5 + off[0], t * H / w * 1.5 + off[1], sa * 1.5 + off[2]]
        return rr * (1 + 0.09 * perlinFbm(p, 4, 0.55, 2, false))
    }})
    // the lean: shear x and z by height (after the radial shape, so it stays star-shaped about the leaning axis)
    body.pos = body.pos.map(p => [p[0] + lean[0] * p[1], p[1], p[2] + lean[1] * p[1]])
    body.axisLean = lean
    const ground = groundPlane(body, 0.02)
    // a broken top: a plane 4 to 9% below the top, tilted 15 to 35° (chosen), so the top is not a smooth dome
    const tilt = range(r, 15, 35) * Math.PI / 180, az = range(r, 0, 2 * Math.PI)
    const top = {co: [lean[0] * H * 0.95, H * range(r, 0.91, 0.96), lean[1] * H * 0.95], no: norm([Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)])}
    return fit(body, [ground, top], [-w / 2, -embed, -d / 2], [w / 2, above, d / 2])
}

export function build(b) {
    const {variant = 'flat', seed = 1} = b.params
    const S = SIZES[variant]
    if (!S) throw new Error(`stone-slab: unknown variant ${variant}`)
    let body
    if (variant === 'flat') body = flatSlab(b, seed, S)
    else {
        body = uprightStone(b, seed, variant, S)
        // the star check's axis leans with the stone: its point at height y is the lean times the pre-fit height
        const {scale, move, axisLean} = body
        body.axisAt = y => { const y0 = (y - move[1]) / scale[1]; return [axisLean[0] * y0 * scale[0] + move[0], y, axisLean[1] * y0 * scale[2] + move[2]] }
    }
    addBody(b, 'stone', 'rock', body, {smooth: variant === 'flat' ? [40, 45, 50][b.lod] : undefined})
    embedCheck(b, 'stone', S.embed, variant === 'flat' ? 0.4 : 0.6)
    b.envelope([S.w, S.above + S.embed, S.d])
    b.landmark(`top ${(S.above / MM).toFixed(0)} mm above ground`, 'stone', 'max', 'y', S.above)
    b.budget({flat: [3500, 1000, 420], standing: [6000, 1500, 400], menhir: [8000, 2000, 520]}[variant][b.lod])
    return b
}
