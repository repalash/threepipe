/**
 * The castle kit's shared rules and parts (medieval-set.spec.md section 0): the grid, the wall section, the parapet
 * rhythm, arrow loops, putlog holes, the stub that takes a wall on a tower or the gatehouse, and a check that a part
 * rests on another (`restsOn`).
 *
 * Frame of a wall piece: x along the wall, y up, z out of the castle (the wall's centre line at z = 0, its outside
 * face at +T/2). Every piece ends in the same section, cut square on a grid line, so pieces join by touching faces.
 */
import {MM} from '../lib.mjs'

export const GRID = 1.0
export const T = 2.0 // wall thickness (chosen: Conwy 1.68-1.8 m, Caernarfon 1.82 m, Beaumaris inner 4.7 m)
export const WALK = 7.0 // the wall-walk (chosen: Caernarfon's is 6.70 m above the interior ground)
export const PARAPET = 0.45, SILL = 1.0, MERLON_H = 2.0 // Viollet-le-Duc, Créneau: 0.45 m thick, sill 1 m, merlons 2 m
export const PITCH = 3.0, MERLON = 2.1, CRENEL = 0.9 // Conwy: merlons 2.1 m at 0.9 m intervals
export const BATTER = 0.5, BATTER_H = 2.0 // the battered base spreads 0.5 m at the ground, up to 2.0 m (chosen)
export const CORBEL = 0.3 // the walk's corbelled edge on the inner face (chosen; Conwy's walk is corbelled out)
export const SLAB = 0.2 // the corbelled slab's depth (chosen)
export const TOWER_UP = 4.0 // towers rise one storey over the walk (chosen; Conwy towers up to 15 m)
export const SHAFT = 3.5, FOOT = 4.0 // a tower's shaft radius over the batter, its footprint half width
export const STUB0 = 3.2 // where a stub starts inside a shaft (bonded in: inside the shell, outside the rooms)
export const DOOR = {w: 0.9, h: 2.0} // the walk doors (chosen)
export const LOOP = {slit: 0.08, splay: 0.45, len: 1.2, low: 0.3, high: 0.6} // Viollet-le-Duc: 7-8 cm slit, 40-45 cm splay; 1.2 m long (chosen)
export const PUTLOG = {size: 0.15, depth: 0.3, dx: 3.0, dy: 1.5} // scaffold holes (chosen)

const zo = T / 2, zi = -T / 2
/** the walk's centre across the wall: between the corbelled edge and the parapet's inner face */
export const WALK_Z = ((zi - CORBEL) + (zo - PARAPET)) / 2

/** the wall body's section [z, y]: battered outside, plain inside, its top the walk */
export const wallSection = () => [[zi, 0], [zo + BATTER, 0], [zo, BATTER_H], [zo, WALK], [zi, WALK]]

/** a stone corbel's section [z, y], a quarter-round underside, standing out CORBEL from the inner face */
export const corbelSection = () => {
    const y1 = WALK - SLAB, y0 = y1 - 0.4, pts = [[zi, y0], [zi, y1], [zi - CORBEL, y1], [zi - CORBEL, y1 - 0.08]]
    for (let k = 1; k < 4; k++) { const a = k / 4 * Math.PI / 2; pts.push([zi - CORBEL + CORBEL * (1 - Math.cos(a)), y1 - 0.08 - (y1 - 0.08 - y0) * Math.sin(a)]) }
    return pts
}

/** an arrow loop cutter in a straight parapet at x = c: a slit at the outer face, splayed inside (section [x, z]) */
export function loopCutter(b, name, c, level, zOut = zo, zIn = zo - PARAPET) {
    const s = LOOP.slit / 2, w = LOOP.splay / 2, zs = zOut - 0.15
    const y0 = WALK + (level === 'high' ? LOOP.high : LOOP.low)
    b.prismY(name, null, [[c - s, zOut + 0.01], [c + s, zOut + 0.01], [c + s, zs], [c + w, zIn - 0.01], [c - w, zIn - 0.01], [c - s, zs]], y0, y0 + LOOP.len)
    return {y0, y1: y0 + LOOP.len, x0: c - s, x1: c + s, z0: zs, z1: zOut}
}

/**
 * The straight wall's parts from x0 to x1 (a multiple of PITCH long), prefix `p`: body, corbels, slab, and the parapet
 * in pitches of half a crenel, a merlon, half a crenel. `loops` alternate low and high, starting with `first`.
 */
export function straightWall(b, p, x0, x1, {first = 'low', putlogs = true} = {}) {
    const lod = b.lod
    const body = `${p}body`
    b.prismX(body, 'stone', wallSection(), x0, x1)
    b.smooth.set(body, 5) // flat masonry: the batter's 14° break stays crisp
    const cut = []
    // putlog holes (LOD 0 and 1): rows every 1.5 m up, mid-pitch along, both faces
    if (putlogs && lod === 0) { // LOD 1 drops them (spec 3: 0.15 m holes, a judgement)
        let k = 0
        for (let x = x0 + PITCH / 2; x < x1; x += PUTLOG.dx) for (let y = PUTLOG.dy; y < WALK - 0.5; y += PUTLOG.dy) for (const side of [1, -1]) {
            if (side > 0 && y < BATTER_H + 0.2) continue // not in the battered base
            const zf = side > 0 ? zo : zi, h = PUTLOG.size / 2
            const n = `${p}putlog-${k++}`
            b.box(n, null, [x - h, y - h, side > 0 ? zf - PUTLOG.depth : zf - 0.01], [x + h, y + h, side > 0 ? zf + 0.01 : zf + PUTLOG.depth])
            cut.push(n)
        }
    }
    b.cut(body, cut)
    // corbels every 1.5 m (at quarter pitches), the slab on them
    const corbels = []
    for (let x = x0 + PITCH / 4; x < x1; x += PITCH / 2) {
        const n = `${p}corbel-${corbels.length}`
        b.prismX(n, 'stone', corbelSection(), x - 0.15, x + 0.15)
        b.contact(body, n, 'z')
        corbels.push(n)
    }
    const slab = `${p}slab`
    b.box(slab, 'stone', [x0, WALK - SLAB, zi - CORBEL], [x1, WALK, zi])
    for (const n of corbels) b.contact(slab, n)
    b.contact(body, slab, 'z')
    parapetRun(b, p, x0, x1, {first})
    return {body, slab, corbels}
}

/** the parapet along a straight run from x0 to x1 on the outer face: breasts under the crenels, merlons with loops */
export function parapetRun(b, p, x0, x1, {first = 'low', zOut = zo, support} = {}) {
    const lod = b.lod, zIn = zOut - PARAPET, on = support ?? `${p}body`
    const n = Math.round((x1 - x0) / PITCH)
    const merlons = [], breasts = []
    for (let k = 0; k <= n; k++) {
        // the breast under a crenel: half crenels at the ends, full ones between pitches
        const a = k === 0 ? x0 : x0 + k * PITCH - CRENEL / 2, c = k === n ? x1 : x0 + k * PITCH + CRENEL / 2
        const br = `${p}breast-${k}`
        b.box(br, 'stone', [a, WALK, zIn], [c, WALK + SILL, zOut], {round: 7 * MM})
        b.contact(br, on)
        breasts.push(br)
    }
    for (let k = 0; k < n; k++) {
        const c = x0 + k * PITCH + PITCH / 2, m = `${p}merlon-${k}`
        b.box(m, 'stone', [c - MERLON / 2, WALK, zIn], [c + MERLON / 2, WALK + MERLON_H, zOut], {round: 7 * MM})
        b.contact(m, on)
        if (lod < 2) {
            const level = (k % 2 === 0) === (first === 'low') ? 'low' : 'high'
            const l = loopCutter(b, `${m}-loop`, c, level, zOut, zIn)
            b.cut(m, [`${m}-loop`])
            b.opening(`loop in ${m} (${level})`, m, [l.x0, l.y0, l.z0], [l.x1, l.y1, l.z1], 'z')
        }
        merlons.push(m)
    }
    return {merlons, breasts}
}

/** a wall side of a tower or the gatehouse: [direction, outside], e.g. ['+x', '+z']; a bare '+x' or '-x' has its outside +z */
export const wallSide = w => Array.isArray(w) ? w : [w, w[1] === 'x' ? '+z' : null]
const unitOf = a => ({'+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1]})[a] // [x, z]

/**
 * A stub of the wall section on a tower or the gatehouse: it runs out along `dir` ('+x', '-x', '+z', '-z') from STUB0
 * inside the shaft to the footprint's edge FOOT, with its outer face (batter, parapet) towards `out`, so the curtain
 * wall that butts on it continues its section. Built along x (mirrored as needed: the section is not symmetric), then
 * turned a quarter turn for a z side.
 */
export function stub(b, p, dir, out) {
    const [dx, dz] = unitOf(dir), [ox, oz] = unitOf(out)
    if (dx * ox + dz * oz !== 0) throw new Error(`stub ${p}: its outside ${out} must be across its direction ${dir}`)
    // in the local frame the run is along x; a quarter turn ((x, z) -> (z, -x)) takes local x to -z and local z to +x
    const q = dx ? 0 : 1
    const sd = q ? -dz : dx, so = q ? ox : oz // the run's sign along local x, the outside's sign along local z
    const zs = v => v * so, x0 = sd > 0 ? STUB0 : -FOOT, x1 = sd > 0 ? FOOT : -STUB0
    const body = `${p}body`, slab = `${p}slab`, merlon = `${p}merlon`
    b.prismX(body, 'stone', wallSection().map(([z, y]) => [zs(z), y]), x0, x1)
    b.smooth.set(body, 5)
    const sz = [zs(zi - CORBEL), zs(zi)].sort((a, c) => a - c), mz = [zs(zo - PARAPET), zs(zo)].sort((a, c) => a - c)
    b.box(slab, 'stone', [x0, WALK - SLAB, sz[0]], [x1, WALK, sz[1]])
    b.box(merlon, 'stone', [x0, WALK, mz[0]], [x1, WALK + MERLON_H, mz[1]], {round: 7 * MM})
    const names = [body, slab, merlon]
    b.contact(merlon, body)
    // the slab against the body's inner face, which looks along -outside: after the turn, along turnQ of it
    const d = turnQ([0, 0, -so], q), ax = d[0] ? 'x' : 'z', neg = (d[0] || d[2]) < 0
    if (neg) b.contact(body, slab, ax); else b.contact(slab, body, ax)
    if (q) b.run({op: 'transform', object: names, angle: Math.PI / 2, axis: 'y', pivot: [0, 0, 0]})
    return {names, q}
}

/** the centre of the walk door for a stub: on the stub's line, WALK_Z towards the inside */
export function walkDoorAt(dir, out) {
    const [ox, oz] = unitOf(out)
    return [ox * WALK_Z, oz * WALK_Z] // [x, z] offset across the run (WALK_Z is negative: inward)
}

/**
 * A check that `top` rests on `bottom`: copies of the two, `top` moved 1 mm against `dir` (down by default), must
 * intersect (it was touching), and at rest they must not (it does not sink). Volumes from Manifold.
 */
export function restsOn(b, top, bottom, dir = [0, -1, 0], dist = 1 * MM) {
    const t = `__rest-${top}-${bottom}`
    b.verify(`${top} rests on ${bottom}${dist > 1.0001 * MM ? ` (within ${(dist / MM).toFixed(1)} mm)` : ''}`, [
        {op: 'duplicate', object: top, name: t, move: dir.map(v => v * dist)},
        {op: 'boolean', object: t, with: bottom, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: t},
        {op: 'delete', object: t},
    ], r => {
        const v = r[2]?.data?.[0]?.volume ?? 0
        return {got: `${(v * 1e9).toFixed(0)} mm³ in contact over ${(dist / MM).toFixed(1)} mm`, want: '> 0', ok: v > 1e-9}
    })
}

/** a quarter turn about +y, as the transform command turns: (x, z) -> (z, -x) */
export const turnQ = (v, q) => { let [x, y, z] = v; for (let i = 0; i < ((q % 4) + 4) % 4; i++) [x, z] = [z, -x]; return [x, y, z] }

/**
 * A probe check: a box from `min` to `max` against the parts `names` (all closed parts when omitted). With
 * `clear: true` nothing may be inside it (a walkway, a cart's way); with `clear: false` something must be (a gate shut).
 * Volume by Manifold: the probe less the parts, against the probe.
 */
export function probe(b, label, min, max, {clear = true, names} = {}) {
    const k = (b._probes = (b._probes ?? 0) + 1), p = `__probe-${k}`, q = `__probe-${k}-left`
    const size = [0, 1, 2].map(i => max[i] - min[i]), c = [0, 1, 2].map(i => (min[i] + max[i]) / 2)
    // its commands are filled in by finishProbes, once every part exists
    const deferred = {label, cmds: [], fn: () => ({got: 'finishProbes was not called', want: '', ok: false})}
    ;(b._deferredProbes ??= []).push({deferred, size, c, p, q, clear, names})
    ;(b.checks.verify ??= []).push(deferred)
    return deferred
}

/** fill in the probes' commands once every part exists: call at the end of build */
export function finishProbes(b) {
    for (const {deferred, size, c, p, q, clear, names} of b._deferredProbes ?? []) {
        const parts = (names ?? b.checks.closed).filter(n => b.objects.includes(n))
        deferred.cmds = [
            {op: 'primitive', type: 'cube', name: p, width: size[0], height: size[1], depth: size[2], position: c},
            {op: 'duplicate', object: p, name: q},
            {op: 'boolean', object: q, with: parts, operation: 'DIFFERENCE', cutters: 'keep'},
            {op: 'measure', mode: 'topology', object: p},
            {op: 'measure', mode: 'topology', object: q},
            {op: 'delete', object: [p, q]},
        ]
        deferred.fn = r => {
            const v0 = r[3]?.data?.[0]?.volume ?? 0, v1 = r[4]?.data?.[0]?.volume ?? 0, hit = v0 - v1
            return clear ? {got: `${(hit * 1e9).toFixed(0)} mm³ of parts in it`, want: '0 (clear)', ok: hit < 1e-9}
                : {got: `${(hit * 1e9).toFixed(0)} mm³ of parts in it`, want: '> 0 (blocked)', ok: hit > 1e-9}
        }
    }
}
