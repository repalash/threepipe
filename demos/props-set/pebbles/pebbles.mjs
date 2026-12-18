/**
 * pebbles (rocks-set.spec.md 1.3): a 1 x 1 m patch of pebbles (Wentworth 1922: 4 to 64 mm, by the b-axis, Bunte & Abt
 * 2001), 35% of its plan covered (chosen), each pebble sunk by 25% of its height (chosen), none crossing the patch's
 * edge, so patches tile. `river`: rounded, the four Zingg shapes mixed, imbricated (the a-axis across the flow, tilted
 * 10 to 20° up-stream about it: flow along -z, chosen); `beach`: discs (c/b 0.3 to 0.55), well sorted; `gravel`:
 * angular, 12 to 32 mm.
 * Deviation from the spec: a pebble is an icosphere of level 1 (80 triangles) at LOD 0, not 2: at 35% cover a patch
 * holds 200 to 700 pebbles, and level 2 would put it at 60k to 220k triangles.
 */
import {MM} from '../lib.mjs'
import {rockBody, fit, addBody, inspectAll, detailOf, rng, subSeed, range, rotate, add, sub, mul, dot} from '../rock-kit/rock-kit.mjs'

const v = (variant, seed, extra = {}) => ({params: {variant, seed, ...extra}})
export const meta = {
    id: 'pebbles', label: 'Pebble patch', ground: false, colors: {},
    variants: {river: v('river', 1), beach: v('beach', 1, {slotColors: {rock: '#a39d93'}}), gravel: v('gravel', 1, {slotColors: {rock: '#8f8b85'}})},
}

export const PATCH = 1.0, COVER = 0.35, SINK = 0.25
export const KINDS = {
    river: {b: [0.016, 0.064], ba: [0.55, 0.92], cb: [0.45, 0.9], tilt: [10, 20], level: 1, scrapes: null, noise: {scale: 1.2, amp: 0.05, detail: 1}},
    beach: {b: [0.020, 0.056], ba: [0.7, 0.95], cb: [0.3, 0.55], tilt: [0, 0], level: 1, scrapes: null, noise: {scale: 1.0, amp: 0.04, detail: 1}},
    gravel: {b: [0.012, 0.032], ba: [0.6, 0.9], cb: [0.5, 0.85], tilt: [0, 0], level: 0, scrapes: {count: 5, minDist: 0.5, strength: 0.3, radius: 9, blend: 0.02}, noise: null},
}

/** The patch's pebbles (all draws, at every LOD): sizes, shapes, places; largest first, dart-thrown, boxes apart. */
export function layout(kind, seed) {
    const K = KINDS[kind], r = rng(subSeed(seed, 1))
    const drawn = []
    let area = 0
    while (area < COVER * PATCH * PATCH && drawn.length < 2000) {
        const bb = Math.exp(range(r, Math.log(K.b[0]), Math.log(K.b[1]))), a = bb / range(r, ...K.ba), c = bb * range(r, ...K.cb)
        drawn.push({b: bb, a, c, yaw: range(r, 0, Math.PI), tilt: range(r, ...K.tilt) * Math.PI / 180, seed: Math.floor(r() * 1e9)})
        area += Math.PI / 4 * a * bb
    }
    drawn.sort((p, q) => q.b - p.b)
    return drawn
}

/** A pebble's vertices at a level: its own box (a along x, c up, b along z), turned (yaw about y, then the tilt about
 *  its a-axis), placed so its lowest point is sunk by SINK of its height. */
function pebbleMesh(p, kind, level, at) {
    const K = KINDS[kind]
    const ax = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)]
    const turn = q => rotate(rotate(q, [0, 1, 0], p.yaw), ax, p.tilt)
    const turnedAt = lv => {
        const body = fit(rockBody({level: lv, axes: [p.a / 2, p.c / 2, p.b / 2], seed: p.seed, scrapes: K.scrapes, noise: K.noise}), [], [-p.a / 2, -p.c / 2, -p.b / 2], [p.a / 2, p.c / 2, p.b / 2])
        return {...body, pos: body.pos.map(turn)}
    }
    // the LOD 0 pebble, turned, gives the box; a coarser level is turned and then fitted into that same box, so every
    // level has the same bounds (a turned icosahedron's corners otherwise stick out several mm past the finer pebble's)
    const fine = turnedAt(K.level), box = boxOf(fine.pos)
    const body = level === K.level ? {...fine, scale: [1, 1, 1], move: [0, 0, 0], centre: [0, 0, 0]} : fit(turnedAt(level), [], box.mn, box.mx)
    const h = box.mx[1] - box.mn[1], dy = -box.mn[1] - SINK * h
    const pos = body.pos.map(q => [q[0] + at[0], q[1] + dy, q[2] + at[1]])
    return {...body, pos, axes: {ax, yaw: p.yaw, tilt: p.tilt}, sink: SINK * h}
}

const boxOf = pos => { const mn = [0, 1, 2].map(k => Math.min(...pos.map(q => q[k]))), mx = [0, 1, 2].map(k => Math.max(...pos.map(q => q[k]))); return {mn, mx} }

/** Places on the patch: dart throwing with the LOD 0 meshes' plan boxes kept 1 mm apart and inside the patch. */
export function place(kind, seed) {
    const r = rng(subSeed(seed, 2)), K = KINDS[kind]
    const out = []
    for (const p of layout(kind, seed)) {
        for (let tries = 0; tries < 60; tries++) {
            const at = [range(r, -PATCH / 2, PATCH / 2), range(r, -PATCH / 2, PATCH / 2)]
            const m = pebbleMesh(p, kind, K.level, at), {mn, mx} = boxOf(m.pos)
            if (mn[0] < -PATCH / 2 + 1 * MM || mx[0] > PATCH / 2 - 1 * MM || mn[2] < -PATCH / 2 + 1 * MM || mx[2] > PATCH / 2 - 1 * MM) continue
            if (out.some(o => mn[0] < o.mx[0] + 1 * MM && mx[0] > o.mn[0] - 1 * MM && mn[2] < o.mx[2] + 1 * MM && mx[2] > o.mn[2] - 1 * MM)) continue
            out.push({...p, at, mn, mx})
            break
        }
    }
    return out
}

export function build(b) {
    const {variant = 'river', seed = 1} = b.params
    const K = KINDS[variant]
    if (!K) throw new Error(`pebbles: unknown variant ${variant}`)
    const ps = place(variant, seed)
    // per level: an icosphere level lower each step (the gravel's icosahedra stay icosahedra); pebbles too small for the
    // level's distance drop (lod.md: under about 3 px at LOD 2's 18 m, where 1 px is 15.5 mm; the gravel at LOD 1 keeps
    // its larger half), except the ones that make the patch's box (the bounds must not move)
    const level = Math.max(0, K.level - b.lod)
    const sorted = ps.map(p => p.b).sort((x, y) => x - y), median = sorted[Math.floor(sorted.length / 2)]
    const minB = [0, variant === 'gravel' ? median * 1.05 : 0, variant === 'gravel' ? sorted[Math.floor(sorted.length * 0.88)] : 0.045][b.lod] // gravel LOD 2: its largest 12% (about 1.7 px and up)
    const ext = k => [ps.reduce((m, p, i) => p.mn[k] < ps[m].mn[k] ? i : m, 0), ps.reduce((m, p, i) => p.mx[k] > ps[m].mx[k] ? i : m, 0)]
    const keep = new Set([...ext(0), ...ext(1), ...ext(2)])
    // the patch's box centred on the origin (the props' origin rule), from the LOD 0 meshes so every level moves alike;
    // the box is at most the tile, so centring keeps every pebble inside it
    const e0 = boxOf(ps.flatMap(p => [p.mn, p.mx]))
    const sh = [-(e0.mn[0] + e0.mx[0]) / 2, -(e0.mn[2] + e0.mx[2]) / 2]
    const names = [], all = []
    ps.forEach((p, i) => {
        if (p.b < minB && !keep.has(i)) return
        const m = pebbleMesh(p, variant, level, [p.at[0] + sh[0], p.at[1] + sh[1]]), n = `pebble-${i}`
        addBody(b, n, 'rock', m, {smooth: 60, star: false})
        names.push(n); all.push({n, p, m})
        b.landmark(`${n} sunk ${(m.sink / MM).toFixed(1)} mm`, n, 'min', 'y', -m.sink)
    })
    b.smooth.forEach((_, k) => { if (k.startsWith('pebble-')) b.smooth.set(k, variant === 'gravel' ? 30 : 60) })
    // the grain-size class and the drawn shape, measured on every kept pebble along its own axes
    // (at LOD 0: a coarser level is fitted into the fine pebble's box, so its own axes say nothing; run.mjs checks that
    // every level keeps LOD 0's bounds)
    if (b.lod === 0) b.verify(`every pebble's b-axis is a pebble's (Wentworth: 4 to 64 mm) and its axes are as drawn (±0.5 mm)`, [{op: 'inspect', object: names, detail: true, limit: 10000000}], ([res]) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.objects ?? []
        let bad = 0, lo = Infinity, hi = 0
        // a coarser level is fitted to the fine pebble's box (bounds kept), which shears it a little: axes at LOD 0 only
        const tol = b.lod === 0 ? 0.5 * MM : 4 * MM
        for (const {n, p, m} of all) {
            const o = list.find(x => x.name === n), V = o.vertices
            const ax = m.axes.ax, bz = rotate(rotate([0, 0, 1], [0, 1, 0], p.yaw), ax, p.tilt), cy = rotate(rotate([0, 1, 0], [0, 1, 0], p.yaw), ax, p.tilt)
            const span = d => { const t = V.map(q => dot(q, d)); return Math.max(...t) - Math.min(...t) }
            const [ma, mb, mc] = [span(ax), span(bz), span(cy)]
            lo = Math.min(lo, mb); hi = Math.max(hi, mb)
            if (!(mb > 0.004 && mb < 0.064) || Math.abs(ma - p.a) > tol || Math.abs(mb - p.b) > tol || Math.abs(mc - p.c) > tol) bad++
        }
        return {got: `${all.length} pebbles, b from ${(lo / MM).toFixed(1)} to ${(hi / MM).toFixed(1)} mm, ${bad} off`, want: `all in 4..64 mm, axes ±${(tol / MM).toFixed(1)}`, ok: bad === 0 && all.length > 0}
    })
    b.verify('the patch stays inside its 1 x 1 m tile (so tiles in x and z never clash)', [{op: 'measure', mode: 'bounds'}], ([res]) => {
        const bs = res.data ?? []
        const mn = [0, 2].map(k => Math.min(...bs.map(o => o.min[k]))), mx = [0, 2].map(k => Math.max(...bs.map(o => o.max[k])))
        return {got: `x ${(mn[0] / MM).toFixed(1)} .. ${(mx[0] / MM).toFixed(1)}, z ${(mn[1] / MM).toFixed(1)} .. ${(mx[1] / MM).toFixed(1)} mm`, want: 'within ±500', ok: mn.every(v => v >= -PATCH / 2) && mx.every(v => v <= PATCH / 2)}
    })
    if (b.lod === 0) {
        const cover = ps.reduce((s, p) => s + Math.PI / 4 * p.a * p.b, 0) / (PATCH * PATCH)
        b.verify('plan cover (drawn ellipses of the placed pebbles)', [], () => ({got: `${(cover * 100).toFixed(1)}% (${ps.length} pebbles)`, want: '>= 25% (35% drawn; some darts miss)', ok: cover >= 0.25}))
    }
    b.tile = {step: [PATCH, 0, 0]}
    const env = boxOf(all.flatMap(x => x.m.pos))
    b.envelope(env.mx.map((x, k) => x - env.mn[k]))
    b.budget({river: [26000, 6500, 1500], beach: [26000, 6500, 1500], gravel: [16000, 8000, 2000]}[variant][b.lod])
    return b
}
