/**
 * scree (rocks-set.spec.md 1.4): a talus slope tile, 4 m along the contour (x, tiles) and 6.2 m down the slope (+z):
 * concave, 35° in its upper part easing to 28° at the toe (talus near the angle of repose, concave with a gentler foot:
 * Statham 1973/1976, Bithell & Richards 2014), its blocks coarsening downslope (Kirkby & Statham 1975). The blocks lie
 * on the bed with their short axis across the slope, sunk 15% of their height into the fines. `snowy`: a 0.15 m snow
 * layer on the bed, cut round the blocks.
 * Deviation from the spec: the rise is 3.8 m, not 3.4 (with a 6.2 m run, 3.4 m leaves only 0.6 m of the 35° part).
 */
import {MM} from '../lib.mjs'
import {boulderBody} from '../boulder/boulder.mjs'
import {fit, addBody, inspectAll, detailOf, rng, subSeed, range, rotate} from '../rock-kit/rock-kit.mjs'

const v = (variant, seed) => ({params: {variant, seed}})
export const meta = {id: 'scree', label: 'Scree slope', ground: false, colors: {}, variants: {loose: v('loose', 1), snowy: v('snowy', 1)}}

export const W = 4.0, RUN = 6.2, RISE = 3.8, UP = 35, TOE = 28, SKIRT = 0.2, SNOW = 0.15
const tan = d => Math.tan(d * Math.PI / 180)
// the run of the 35° part, so that the two straight parts and the blend between them rise RISE over RUN
const BLEND = 1.0 // m of run over which the angle eases from 28 to 35° (chosen)
const RUN_UP = (RISE - RUN * tan(TOE) - BLEND / 2 * (tan(UP) - tan(TOE))) / (tan(UP) - tan(TOE))
const Z0 = -RUN / 2 // the top of the tile (against the cliff it falls from), y = RISE
/** The slope's angle (degrees) at z: 35° for the upper RUN_UP, 28° below, a linear blend between. */
const angleAt = z => { const t = (z - Z0 - RUN_UP) / BLEND; return t <= 0 ? UP : t >= 1 ? TOE : UP + (TOE - UP) * t }
/** The bed's top height at z (integrating the slope from the top). */
export function bedY(z) {
    const s = Math.min(Math.max(z - Z0, 0), RUN)
    const a = Math.min(s, RUN_UP), m = Math.min(Math.max(s - RUN_UP, 0), BLEND), l = Math.max(s - RUN_UP - BLEND, 0)
    // in the blend, tan(angle) changes linearly with z: its integral is m * (tanUP + (tanTOE - tanUP) * m / (2 BLEND))
    return RISE - a * tan(UP) - (m * (tan(UP) + (tan(TOE) - tan(UP)) * m / (2 * BLEND))) - l * tan(TOE)
}

/** The blocks: sizes coarsening downslope (b 0.08..0.25 m at the top to 0.25..0.9 m at the toe, chosen), angular. */
export function layout(seed, variant) {
    const r = rng(subSeed(seed, 1)), out = []
    const n = 900 // darts; the ones that fit are kept
    for (let k = 0; k < n; k++) {
        const t = r(), z = Z0 + t * RUN
        const lo = 0.08 + (0.25 - 0.08) * t, hi = 0.25 + (0.9 - 0.25) * t
        out.push({z, x: range(r, -W / 2, W / 2), b: Math.exp(range(r, Math.log(lo), Math.log(hi))), seed: Math.floor(r() * 1e9), yaw: range(r, -0.6, 0.6), t})
    }
    return out
}

/** A block at a level: an angular boulder (whole), its c-axis along the bed's normal, sunk 15% of c into the bed. */
function blockMesh(k, level, fineBox = null) {
    const bd = boulderBody({variant: 'angular', seed: k.seed, b: k.b, level, ground: false})
    const ang = angleAt(k.z) * Math.PI / 180
    // turn: the yaw about the block's own up, then tilt it to lie on the slope (which falls towards +z)
    let pos = bd.pos.map(p => rotate(rotate(p, [0, 1, 0], k.yaw), [1, 0, 0], ang))
    if (fineBox) pos = fit({pos, faces: bd.faces}, [], fineBox.mn, fineBox.mx).pos
    return {...bd, pos, planes: [], centre: null}
}
/** Small blocks (b under 0.25 m) are an icosphere level coarser at every LOD (chosen, for the triangle budget). */
const fineLevel = k => k.b < 0.25 ? 1 : 2
const boxOf = pos => ({mn: [0, 1, 2].map(i => Math.min(...pos.map(p => p[i]))), mx: [0, 1, 2].map(i => Math.max(...pos.map(p => p[i])))})

/** Places at LOD 0: on the bed at (x, z), sunk 15% of c (along the vertical), plan boxes 5 mm apart, inside the tile. */
export function place(seed, variant) {
    const out = []
    for (const k of layout(seed, variant)) {
        const m0 = blockMesh(k, fineLevel(k))
        const moved = m0.pos.map(p => [p[0] + k.x, p[1], p[2] + k.z])
        // down until its lowest point relative to the bed is at -15% of c
        const c = k.b * 0.8, gap = Math.min(...moved.map(p => p[1] - bedY(p[2])))
        const dy = -gap - 0.15 * c
        const pos = moved.map(p => [p[0], p[1] + dy, p[2]])
        const {mn, mx} = boxOf(pos)
        if (mn[0] < -W / 2 + 5 * MM || mx[0] > W / 2 - 5 * MM || mn[2] < Z0 + 5 * MM || mx[2] > -Z0 - 5 * MM) continue
        if (out.some(o => mn[0] < o.mx[0] + 5 * MM && mx[0] > o.mn[0] - 5 * MM && mn[2] < o.mx[2] + 5 * MM && mx[2] > o.mn[2] - 5 * MM)) continue
        // under the snow: kept in the layout (the slope's grading counts it), not built
        const hidden = variant === 'snowy' && mx[1] < bedY((mn[2] + mx[2]) / 2) + SNOW + 0.03
        out.push({...k, d: [k.x, dy, k.z], mn, mx, sink: 0.15 * c, hidden})
    }
    return out
}

export function build(b) {
    const {variant = 'loose', seed = 1} = b.params
    if (!['loose', 'snowy'].includes(variant)) throw new Error(`scree: unknown variant ${variant}`)
    // the bed: the profile swept along x, a 0.2 m buried skirt under it, a vertical back where the cliff stands
    const steps = [48, 24, 12][b.lod]
    const top = Array.from({length: steps + 1}, (_, i) => { const z = Z0 + RUN * i / steps; return [z, bedY(z)] })
    b.prismX('bed', 'rock-fines', [...top, [-Z0, -SKIRT], [Z0, -SKIRT]], -W / 2, W / 2)
    if (variant === 'snowy') {
        b.prismX('snow', 'snow', [...top.map(([z, y]) => [z, y + SNOW]), ...top.slice().reverse()], -W / 2, W / 2)
        b.touches('snow', 'bed', 'lies on the bed')
    }
    const all = place(seed, variant), ps = all.filter(k => !k.hidden)
    // LOD: blocks drop an icosphere level per step (fitted to the LOD 0 block's box, so bounds stay); at LOD 2 blocks
    // under 0.25 m (2 px at its 73 m) go, except the ones that make the tile's box
    const levelOf = k => Math.max(0, fineLevel(k) - b.lod)
    const ext = k => [ps.reduce((m, p, i) => p.mn[k] < ps[m].mn[k] ? i : m, 0), ps.reduce((m, p, i) => p.mx[k] > ps[m].mx[k] ? i : m, 0)]
    const keep = new Set([...ext(0), ...ext(1), ...ext(2)])
    const names = []
    ps.forEach((k, i) => {
        if (b.lod === 2 && k.b < 0.25 && !keep.has(i)) return
        const level = levelOf(k), fl = fineLevel(k)
        const fine = blockMesh(k, fl).pos.map(p => [p[0] + k.d[0], p[1] + k.d[1], p[2] + k.d[2]])
        const m = level === fl ? {...blockMesh(k, fl), pos: fine} : blockMesh(k, level, boxOf(fine))
        // a coarser block, fitted to the fine one's box, is let down again to the same depth in the bed (its lowest point
        // relative to the slope moved by up to 3 cm)
        if (level !== fl) { const g = Math.min(...m.pos.map(p => p[1] - bedY(p[2]))); m.pos = m.pos.map(p => [p[0], p[1] - g - k.sink, p[2]]) }
        const n = `block-${i}`
        addBody(b, n, 'rock', m, {star: false, smooth: 40})
        names.push(n)
        b.allowOverlap(n, 'bed', `sunk ${(k.sink / MM).toFixed(0)} mm into the fines`)
        if (variant === 'snowy') b.allowOverlap(n, 'snow', 'the snow is cut round it')
    })
    if (variant === 'snowy') b.cut('snow', names.map(n => { const c = `${n}-cut`; b.run({op: 'duplicate', object: n, name: c}); return c }))
    // checks: the slope angles, measured on the bed's top vertices; every block sunk into the bed; grading downslope
    b.verify(`slope: ${UP}° in the upper part, ${TOE}° at the toe`, [inspectAll('bed')], ([res]) => {
        const {V} = detailOf(res, 'bed')
        const topV = V.filter(p => Math.abs(p[1] - bedY(p[2])) < 1e-4 && p[0] > 0)
        const fitSlope = (z0, z1) => { const q = topV.filter(p => p[2] >= z0 - 1e-6 && p[2] <= z1 + 1e-6); const a = q.reduce((m, p) => p[2] < m[2] ? p : m), c = q.reduce((m, p) => p[2] > m[2] ? p : m); return Math.atan2(a[1] - c[1], c[2] - a[2]) * 180 / Math.PI }
        const up = fitSlope(Z0, Z0 + RUN_UP), toe = fitSlope(Z0 + RUN_UP + BLEND, -Z0)
        return {got: `${up.toFixed(2)}°, ${toe.toFixed(2)}°`, want: `${UP}°, ${TOE}° ±0.1`, ok: Math.abs(up - UP) <= 0.1 && Math.abs(toe - TOE) <= 0.1}
    })
    b.verify('every block is sunk into the bed (15% of its height, ±1 mm along the vertical)', names.map(inspectAll), res => {
        let bad = 0
        names.forEach((n, i) => {
            const {V} = detailOf(res[i], n), k = ps[Number(n.slice(6))]
            const sunk = -Math.min(...V.map(p => p[1] - bedY(p[2])))
            if (Math.abs(sunk - k.sink) > 1 * MM) bad++
        })
        return {got: `${names.length - bad}/${names.length}`, want: 'all', ok: bad === 0}
    })
    if (b.lod === 0) {
        const third = all.length / 3, sorted = [...all].sort((p, q) => p.z - q.z)
        const mean = a => a.reduce((s, k) => s + k.b, 0) / a.length
        const topB = mean(sorted.slice(0, Math.floor(third))), toeB = mean(sorted.slice(Math.ceil(2 * third)))
        b.verify('blocks coarsen downslope: mean b of the lowest third >= 1.5 x the top third', [], () => ({got: `${(toeB / MM).toFixed(0)} / ${(topB / MM).toFixed(0)} mm = ${(toeB / topB).toFixed(2)} (${all.length} blocks${all.length > ps.length ? `, ${all.length - ps.length} under the snow` : ''})`, want: '>= 1.5', ok: toeB / topB >= 1.5}))
    }
    b.landmark('bed: skirt 0.2 m below the ground', 'bed', 'min', 'y', -SKIRT)
    b.landmark(`bed: ${RISE} m rise`, 'bed', 'max', 'y', RISE)
    b.landmark('tile 4 m along the contour', 'bed', 'size', 'x', W)
    b.tile = {step: [W, 0, 0]}
    b.budget({loose: [24000, 6500, 1600], snowy: [30000, 9000, 2800]}[variant][b.lod])
    return b
}
