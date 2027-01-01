/**
 * The roads and rail kit's shared rules and parts (roads-set.spec.md section 0): the grid and datums, the road
 * sections (carriageway layers, channel, half-battered kerb, footway layers, edging), the marking runs, the 60E1 rail,
 * the B70-class sleeper, the ballast bed with its facets, and the kit's probes.
 *
 * Road frame: a straight piece runs along x; its left (+z) side is its left kerb. Road datum y = 0 is the road surface
 * at the kerb face (the channel line). Rail pieces stand on their formation; in a layout they go RAIL_Y below the road
 * datum (the shared formation, open question 1, answer A).
 */
import {MM} from '../lib.mjs'
import {sweep, loft, quad, line, arc, frames, stations, importMesh, Mesh, area2, hash, prismMesh, boxMesh, at} from './mesh.mjs'
export {MM}

export const GRID = 4.0, MODULE = 12.0, RAIL_Y = -0.420
// carriageway (CD 127: 3.65 m lanes; N. Yorks A1: crossfall 1:40, layers 45 / 60 / 90 / 225)
export const LANE = 3.65, FALL = 1 / 40, CH = 0.150
export const LAYERS = [['surface', 0.045], ['binder', 0.060], ['base', 0.090], ['sub-base', 0.225]]
export const FORMATION = 0.420
// kerb (Marshalls HB2 125 x 255, Edinburgh 11101: upstand 125, bed 150), footway (Inclusive Mobility: fall 1:50 to the
// kerb; N. Yorks A1: 20 / 60 / 225), edging 50 x 150 (chosen)
export const KERB = {w: 0.125, up: 0.125, h: 0.255, bot: -0.130, batter: 0.020, arris: 0.010, unit: 0.915, joint: 0.008}
export const FW = {fall: 1 / 50, surf: 0.020, bin: 0.060, sub: 0.225}
export const EDGING = {w: 0.050, h: 0.150}
export const BED = {bot: -0.300, haunch: 0.100} // the kerb bed's bottom, its haunch 100 behind the kerb (chosen)
export const MARK = {up: 0.003, down: 0.0015} // 3 mm proud, 1.5 mm into the surface (chosen)

/** a road type's half widths: W from the centreline to the kerb face, C the corridor */
export const roadType = lanes => lanes === 4 ? {W: 2 * LANE, C: 10.0, lanes} : {W: LANE, C: 6.0, lanes: 2}
/** the footway's end (inside the edging), from the kerb face */
export const fwEnd = T => T.C - EDGING.w - T.W

const S = (W, u) => (W - Math.abs(u)) * FALL // the crowned carriageway surface

/**
 * The carriageway layers' sections [u, v] (no channels): from -(W - CH) to W - CH, crowned at u = 0. `surface`:
 * 'asphalt' (four layers) or 'setts' (100 setts, 30 sand, 90 base, 200 sub-base).
 */
export function carriageway(T, surface = 'asphalt', lod = 0) {
    const e = T.W - CH, us = [-e, 0, e]
    // LOD 2 (153 m and more, the layers 2 px or less): the pavement as one section, its top course's material
    const depths = lod >= 2 ? [[surface === 'setts' ? 'setts' : 'surface', FORMATION]] : surface === 'setts' ? [['setts', 0.100], ['sand', 0.030], ['base', 0.090], ['sub-base', 0.200]] : LAYERS
    let d0 = 0
    return depths.map(([name, d]) => {
        const top = us.map(u => [u, S(T.W, u) - d0]), bot = us.map(u => [u, S(T.W, u) - d0 - d]).reverse()
        d0 += d
        return {name, poly: [...top, ...bot], slot: name === 'sub-base' ? 'rock-fines' : name === 'sand' ? 'rock-fines' : name === 'setts' ? 'stone' : 'asphalt'}
    })
}

/**
 * The kerb edge's sections in w (from the kerb face, + toward the footway) and v: channel, kerb, its bed and haunch, the
 * sub-base strip under them, the footway layers, the edging and its bed. `kt` is the kerb top (KERB.up; a dropped
 * kerb is lower), `top(w)` the footway surface, `chIn` the channel's inner top, `fe` the footway's end. `nodes` are
 * the footway's w samples (more where it warps).
 */
export function edgeSections({kt = KERB.up, top, chIn = CH * FALL, fe, lod = 0, nodes, kerb = 'hb', dy = 0} = {}) {
    if (dy) { const e = edgeSections({kt, top, chIn, fe, lod, nodes, kerb}); return Object.fromEntries(Object.entries(e).map(([k, p]) => [k, p.map(([w, v]) => [w, v + dy])])) }
    const fwN = w => KERB.up + (w - KERB.w) * FW.fall // the normal footway
    top ??= fwN
    const fwBotN = w => fwN(w) - FW.surf - FW.bin - FW.sub
    const hb = KERB.w + BED.haunch // the haunch's back
    nodes ??= [KERB.w, hb, fe]
    const ht = Math.max(kt - 0.155, KERB.bot + 0.005) // the haunch top behind the kerb (normal: -0.030)
    const out = {}
    out.ch = [[-CH, chIn], [0, 0], [0, -CH], [-CH, chIn - CH]]
    if (kerb === 'fb') { // full battered (CD 127 2.27.3): the whole upstand on a 45° face (chosen)
        const r = Math.min(kt, KERB.w - 0.03)
        out.kerb = [[0, KERB.bot], [KERB.w, KERB.bot], [KERB.w, kt], [r, kt], [0, 0]]
    } else {
        const f = kt / KERB.up
        out.kerb = lod === 0
            ? [[0, KERB.bot], [KERB.w, KERB.bot], [KERB.w, kt], [KERB.batter * f + KERB.arris * f, kt], [KERB.batter * f * (1 - KERB.arris / KERB.up), kt - KERB.arris * f], [0, 0]]
            : [[0, KERB.bot], [KERB.w, KERB.bot], [KERB.w, kt], [KERB.batter * f, kt], [0, 0]]
    }
    out.bed = [[-CH, chIn - CH], [0, -CH], [0, KERB.bot], [KERB.w, KERB.bot], [KERB.w, ht], [hb, fwBotN(hb)], [hb, BED.bot], [-CH, BED.bot]]
    out['sub-e'] = [[-CH, chIn - FORMATION], [0, -FORMATION], [hb, -FORMATION], [hb, BED.bot], [-CH, BED.bot]]
    const tops = nodes.map(w => [w, top(w)])
    out['fw-surf'] = [...tops, ...[...tops].reverse().map(([w, v]) => [w, v - FW.surf])]
    out['fw-bin'] = [...tops.map(([w, v]) => [w, v - FW.surf]), ...[...tops].reverse().map(([w, v]) => [w, v - FW.surf - FW.bin])]
    const subTop = tops.map(([w, v]) => [w, v - FW.surf - FW.bin])
    const subBot = [[fe, fwBotN(fe)], ...nodes.filter(w => w > hb + 1e-9 && w < fe - 1e-9).reverse().map(w => [w, fwBotN(w)]), [hb, fwBotN(hb)], [KERB.w, ht]]
    out['fw-sub'] = [...subTop, ...subBot]
    const et = top(fe)
    out.edge = [[fe, et], [fe + EDGING.w, et], [fe + EDGING.w, et - EDGING.h], [fe, et - EDGING.h]]
    out['edge-bed'] = [[fe, et - EDGING.h], [fe + EDGING.w, et - EDGING.h], [fe + EDGING.w, fwBotN(fe)], [fe, fwBotN(fe)]]
    if (lod >= 2) {
        // LOD 2 (153 m and more: the layers are 2 px): the kerb, channel and bed as one concrete section, the footway's
        // layers as one, the edging and its bed as one; the same outline, so the end sections keep their area
        return {
            kerb: kerbUnion(out, chIn, ht, hb, fwBotN),
            'sub-e': out['sub-e'],
            'fw-surf': [...tops, [fe, fwBotN(fe)], ...subBot.slice(1)],
            edge: [[fe, et], [fe + EDGING.w, et], [fe + EDGING.w, fwBotN(fe)], [fe, fwBotN(fe)]],
        }
    }
    return out
}
// the LOD 2 kerb: channel, kerb and bed in one outline
function kerbUnion(out, chIn, ht, hb, fwBotN) {
    const k = out.kerb // [0,bot] [w,bot] [w,kt] ...top/face... [0,0]
    return [[-CH, chIn], [0, 0], ...k.slice(2, -1).reverse(), [KERB.w, ht], [hb, fwBotN(hb)], [hb, BED.bot], [-CH, BED.bot]]
}
export const EDGE_SLOTS = {ch: 'concrete', kerb: 'concrete', bed: 'concrete', 'sub-e': 'rock-fines', 'fw-surf': 'asphalt', 'fw-bin': 'asphalt', 'fw-sub': 'rock-fines', edge: 'concrete', 'edge-bed': 'concrete'}
/** the units cut by joints at LOD 0 (precast kerbs and channel blocks, 915 + 8 mm) */
export const JOINTED = new Set(['ch', 'kerb', 'edge'])

/** the area of a set of sections (the reference section of a join) */
export const sectionArea = polys => polys.reduce((s, p) => s + Math.abs(area2(p)), 0)

/** the full reference section of a road type (carriageway, both edges): its area, for the end-section checks */
export function roadSectionArea(T, surface = 'asphalt') {
    const e = edgeSections({fe: fwEnd(T)})
    return sectionArea(carriageway(T, surface).map(r => r.poly)) + 2 * sectionArea(Object.values(e))
}

/**
 * Sweep a [u, v] section along `route` from s0 to s1 with stations `st` (positions on the route); `sec` may be a
 * function (frame) -> section. Returns the mesh.
 */
export const along = (sec, route, st) => sweep(sec, st.map(s => route.at(s)))

/**
 * A unit (a kerb between its joints) swept along the route's own stations: its end rings are interpolated between the
 * two stations around them, so on an arc its faces lie in the same chords as the continuous parts beside it.
 */
export function alongUnit(sec, route, st, a, c) {
    const S = sub(st, a, c)
    const ringAt = s => {
        const hit = st.find(x => Math.abs(x - s) < 1e-6)
        if (hit !== undefined || s <= st[0] || s >= st.at(-1)) { const fr = route.at(hit ?? s); return {ring: sec(fr).map(([u, v]) => at(fr, u, v)), sec: sec(fr)} }
        const k = st.findIndex(x => x > s), s0 = st[k - 1], s1 = st[k], t = (s - s0) / (s1 - s0)
        const f0 = route.at(s0), f1 = route.at(s1), p0 = sec(f0), p1 = sec(f1)
        const r0 = p0.map(([u, v]) => at(f0, u, v)), r1 = p1.map(([u, v]) => at(f1, u, v))
        return {ring: r0.map((p, i) => p.map((x, j) => x + (r1[i][j] - x) * t)), sec: p0.map((p, i) => p.map((x, j) => x + (p1[i][j] - x) * t))}
    }
    const R = S.map(ringAt)
    let rings = R.map(r => r.ring), caps = [R[0].sec, R.at(-1).sec]
    if (area2(caps[0]) < 0) { rings = rings.map(r => [...r].reverse()); caps = caps.map(p => [...p].reverse()) }
    return loft(rings, caps)
}

/** the station list on [a, b] from a route's full station list, with a and b themselves */
export const sub = (st, a, b) => [a, ...st.filter(s => s > a + 1e-6 && s < b - 1e-6), b]

/**
 * Units along [s0, s1]: n = round(len / pitch) units separated by `joint` gaps, the joints at the half pitches so the
 * piece ends cut through a unit (two half units meet at a join: the joint rhythm runs on across it). `scale` turns
 * centreline s into the unit line's own length (an offset line on an arc).
 */
export function units(s0, s1, {pitch = KERB.unit + KERB.joint, joint = KERB.joint, scale = 1} = {}) {
    const len = (s1 - s0) * scale, n = Math.max(1, Math.round(len / pitch)), p = (s1 - s0) / n, j = joint / scale
    const out = []
    let a = s0
    for (let k = 0; k < n; k++) {
        const b = s0 + (k + 0.5) * p
        out.push([a, b - j / 2]); a = b + j / 2
    }
    out.push([a, s1])
    return out
}

/**
 * The kerb edge swept along a route: the edge's sections placed at u = sgn * (off + w) (sgn +1: the footway on the
 * route's left). `opts.sec(fr)` may give the edge parameters per station (a dropped kerb), else `opts.edge`.
 * Jointed parts are cut into units at LOD 0. Returns the part names.
 */
export function edgeAlong(b, p, route, st, {sgn = 1, off = 0, edge = {}, edgeAt, unitScale, slots = EDGE_SLOTS, only, jointsAt, joints} = {}) {
    const names = []
    const E = fr => edgeSections({lod: b.lod, ...edge, ...(edgeAt ? edgeAt(fr) : {})})
    const pick = (fr, key) => E(fr)[key].map(([w, v]) => [sgn * (off + w), v])
    const keys = Object.keys(E(route.at(st[0])))
    // the joints: one set for the channel, kerb and edging (radial on an arc), from the kerb's own length
    // (on a curve, give `joints` that fall on the route's own stations: the units' faces then follow the same chords
    // as the parts beside them, so their shared faces coincide; see arcStations)
    let us = null
    if (b.lod === 0) us = joints ?? units(st[0], st.at(-1), {scale: unitScale ? unitScale(sgn * (off + KERB.w / 2)) : 1})
    for (const key of keys) {
        if (only && !only.includes(key)) continue
        const name = `${p}${key}`
        const sec = fr => pick(fr, key)
        let m
        if (b.lod === 0 && JOINTED.has(key)) {
            const uu = (jointsAt && jointsAt(key)) || us
            m = new Mesh()
            for (const [a, c] of uu) m.merge(alongUnit(sec, route, st, a, c))
        } else m = along(sec, route, st)
        importMesh(b, name, slots[key], m)
        names.push(name)
    }
    return names
}

/**
 * Stations and radial joints for an arc of length `len` (centreline): n units of about 923 mm, `m` (even) stations per
 * unit, so every joint (at the half pitches) is a station; LOD 1 and 2 take `coarse` steps and no joints.
 */
export function arcStations(len, lod, {m = 2, coarse = [48, 24]} = {}) {
    if (lod > 0) return {st: stations(0, len, len / coarse[lod - 1]), joints: null}
    const n = Math.max(1, Math.round(len / (KERB.unit + KERB.joint)))
    return {st: stations(0, len, len / (n * m)), joints: units(0, len, {pitch: len / n})}
}

/** the carriageway layers swept along a route (sections from `carriageway`) */
export function layersAlong(b, p, route, st, T, surface = 'asphalt') {
    const names = []
    for (const r of carriageway(T, surface, b.lod)) {
        if (r.name === 'setts' && b.lod === 0) continue // built as blocks by setts()
        const name = `${p}${r.name}`
        importMesh(b, name, r.slot, along(r.poly, route, st))
        names.push(name)
    }
    return names
}

/**
 * Granite setts 100 x 200 x 100 mm (chosen) in courses across the carriageway between the channels, 10 mm joints,
 * courses staggered by half a sett. Each sett a block with a slightly domed top (its edges 6 mm under its crown,
 * chosen), its top following the road's crown. The piece ends cut through the middle of a course (half setts), so two
 * pieces make whole courses across a join and the stagger runs on (an odd number of whole courses between). LOD 0 only:
 * at LOD 1 the joints are 0.2 px, so the course is a flat layer there. Returns {name, endArea} (the setts' area in the
 * end section, for the end-section check).
 */
export const SETT = {L: 0.100, W: 0.200, D: 0.100, J: 0.010, dome: 0.006}
export function setts(b, name, route, s0, s1, T) {
    const e = T.W - CH, {J, W: Wd, D, dome} = SETT
    let n = Math.round((s1 - s0) / (SETT.L + J)); if (n % 2) n++ // course pitches; whole courses between the halves: n - 1, odd
    const pc = (s1 - s0) / n
    const top = u => S(T.W, u)
    const m = new Mesh()
    let endArea = 0
    for (let k = 0; k <= n; k++) {
        const sc = s0 + k * pc, a = k === 0 ? s0 : sc - pc / 2 + J / 2, c = k === n ? s1 : sc + pc / 2 - J / 2
        const off = (k % 2) * (Wd + J) / 2
        let u = -e + J / 2 - off
        while (u < e - J / 2 - 1e-6) {
            const u0 = Math.max(u, -e + J / 2), u1 = Math.min(u + Wd, e - J / 2), um = (u0 + u1) / 2
            u += Wd + J
            if (u1 - u0 < 0.03) continue
            // the top ring (corners at the dome's edge, the crown point P at the course centre), and the ring below it
            const fa = route.at(a), fc = route.at(c), fm = route.at(sc)
            const ring = [[fa, u0], [fc, u0], [fc, u1], [fa, u1]]
            const pAt = k === 0 ? 3.5 : k === n ? 1.5 : -1 // P on the end face (half setts) or inside
            const sh = new Mesh()
            const T0 = ring.map(([fr, uu]) => sh.v(at(fr, uu, top(uu) - dome)))
            const B0 = ring.map(([fr, uu]) => sh.v(at(fr, uu, top(uu) - D)))
            const P = sh.v(at(fm, um, top(um)))
            if (pAt < 0) {
                for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; sh.f(B0[i], B0[j], T0[j], T0[i]); sh.f(P, T0[i], T0[j]) }
                sh.f(B0[3], B0[2], B0[1], B0[0])
            } else {
                const PB = sh.v(at(fm, um, top(um) - D)), ins = Math.ceil(pAt) // insert P between ring[ins-1] and ring[ins % 4]
                const Tt = [...T0.slice(0, ins), P, ...T0.slice(ins)], Bb = [...B0.slice(0, ins), PB, ...B0.slice(ins)]
                for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; sh.f(Bb[i], Bb[j], Tt[j], Tt[i]); if (Tt[i] !== P && Tt[j] !== P) sh.f(P, Tt[i], Tt[j]) }
                const bp = Bb.map(i => sh.V[i]), c0 = bp.reduce((q, p) => q.map((v, t) => v + p[t] / 5), [0, 0, 0])
                const C = sh.v(c0); for (let i = 0; i < 5; i++) sh.f(C, Bb[(i + 1) % 5], Bb[i])
                // the end face: (u0, bottom), (um, bottom), (u1, bottom), (u1, edge), (um, crown), (u0, edge)
                if (k === 0) endArea += Math.abs(area2([[u0, top(u0) - D], [um, top(um) - D], [u1, top(u1) - D], [u1, top(u1) - dome], [um, top(um)], [u0, top(u0) - dome]]))
            }
            m.merge(sh.orient())
        }
    }
    importMesh(b, name, 'stone', m)
    return {name, endArea}
}

/**
 * Marking dashes along a route: a line at u = uc, width w, dashes [a, b] in route s. Each dash a thin prism: top 3 mm
 * over the surface `h(u)`, bottom 1.5 mm into it, a vertex wherever the surface creases (`breaks` in u).
 */
export function dashes(b, name, route, uc, w, ranges, h, {slot = 'paint-white', step, breaks = [0]} = {}) {
    const m = new Mesh()
    const us = [uc - w / 2, ...breaks.filter(x => x > uc - w / 2 + 1e-6 && x < uc + w / 2 - 1e-6), uc + w / 2]
    for (const [a, c] of ranges) {
        const st = stations(a, c, step ?? (route.r ? 1.0 : c - a)) // a straight route over a ruled surface needs only the dash's ends
        const sec = fr => [...us.map(u => [u, h(u, fr) + MARK.up]), ...[...us].reverse().map(u => [u, h(u, fr) - MARK.down])]
        m.merge(along(sec, route, st))
    }
    importMesh(b, name, slot, m)
    return name
}

/** dash ranges for a run of length L in modules of about `mod` (whole modules), mark `mk` at each module's start */
export function dashRuns(s0, L, mod, mk) {
    // each mark centred in its module: a piece ends half a gap from its last mark at both ends, so pieces join with a
    // whole gap whichever way round each is placed
    const n = Math.max(1, Math.round(L / mod)), m = L / n, out = []
    for (let k = 0; k < n; k++) out.push([s0 + k * m + (m - mk) / 2, s0 + k * m + (m + mk) / 2])
    return out
}

/**
 * The road's markings (spec 0.4) along a route of length L: UK (TSM ch 5) or US (MUTCD) by `std`; lane lines for 4
 * lanes, a single lane line for one-way. `scaleAt(u)` turns a centreline length into the length along the offset
 * line (arcs), so dashes keep their length. Returns the part names.
 */
export function markings(b, p, route, L, T, {std = 'uk', oneway = false, scaleAt = () => 1, h} = {}) {
    h ??= u => S(T.W, u)
    const out = []
    const run = (u, mk, mod) => { const k = scaleAt(u); return dashRuns(0, L, mod / k, mk / k) }
    if (std === 'none') return out
    if (std === 'uk') {
        if (oneway) out.push(dashes(b, `${p}mark-lane`, route, 0, 0.100, run(0, 1.0, 6.0), h))
        else out.push(dashes(b, `${p}mark-centre`, route, 0, T.lanes === 4 ? 0.150 : 0.100, run(0, 2.0, 6.0), h))
        if (T.lanes === 4) for (const s of [1, -1]) out.push(dashes(b, `${p}mark-lane-${s > 0 ? 'l' : 'r'}`, route, s * LANE, 0.100, run(s * LANE, 1.0, 6.0), h))
    } else {
        if (oneway) out.push(dashes(b, `${p}mark-lane`, route, 0, 0.150, run(0, 3.0, 12.0), h))
        else for (const s of [1, -1]) out.push(dashes(b, `${p}mark-centre-${s > 0 ? 'l' : 'r'}`, route, s * 0.125, 0.150, [[0, L]], h, {slot: 'reflective-yellow', step: route.r ? 1.0 : L}))
        if (T.lanes === 4) for (const s of [1, -1]) out.push(dashes(b, `${p}mark-lane-${s > 0 ? 'l' : 'r'}`, route, s * LANE, 0.150, run(s * LANE, 3.0, 12.0), h))
    }
    return out
}

/**
 * A straight or curved road: layers, both edges, markings, along `route` (stations `st`). `jointScale(u)` turns
 * centreline s into a unit line's length (arcs). Returns {parts, marks}.
 */
export function road(b, p, route, st, T, {surface = 'asphalt', std = 'uk', oneway = false, scaleAt, joints} = {}) {
    const parts = []
    const fe = fwEnd(T)
    if (surface === 'gravel') return {parts: gravelRoad(b, p, route, st), marks: []}
    parts.push(...layersAlong(b, p, route, st, T, surface === 'setts' ? 'setts' : 'asphalt'))
    let settsEnd
    if (surface === 'setts' && b.lod === 0) { const r = setts(b, `${p}setts`, route, st[0], st.at(-1), T); parts.push(r.name); settsEnd = r.endArea }
    for (const [sgn, sd] of [[1, 'l'], [-1, 'r']])
        parts.push(...edgeAlong(b, `${p}${sd}-`, route, st, {sgn, off: T.W, edge: {fe}, unitScale: scaleAt, joints}))
    const marks = surface === 'asphalt' ? markings(b, p, route, route.len, T, {std, oneway, scaleAt}) : []
    return {parts, marks, settsEnd}
}

/**
 * The gravel road (spec 1.1 dirt): running surface 6.0 m crowned 4 % (Gravel Roads manual), 150 wearing course on 150
 * base (chosen), shoulders 1.5 m falling 1:4 to 0.375 below the edge, then flat to the 12 m corridor. y = 0 at the
 * running surface's edge.
 */
export const GRAVEL = {half: 3.0, crown: 0.04, wear: 0.150, base: 0.150, sh: 1.5, shDrop: 0.375, C: 6.0, shBot: 0.150}
export function gravelSections() {
    const G = GRAVEL, s = u => (G.half - Math.abs(u)) * G.crown
    const us = [-G.half, 0, G.half]
    const wear = [...us.map(u => [u, s(u)]), ...[...us].reverse().map(u => [u, s(u) - G.wear])]
    const base = [...us.map(u => [u, s(u) - G.wear]), ...[...us].reverse().map(u => [u, s(u) - G.wear - G.base])]
    const sh = sg => [[G.half, 0], [G.half + G.sh, -G.shDrop], [G.C, -G.shDrop], [G.C, -G.shDrop - G.shBot], [G.half + G.sh, -G.shDrop - G.shBot], [G.half, -G.wear - G.base]].map(([u, v]) => [sg * u, v])
    return {wear, base, 'sh-l': sh(1), 'sh-r': sh(-1)}
}
function gravelRoad(b, p, route, st) {
    const out = []
    for (const [k, poly] of Object.entries(gravelSections())) out.push(importMesh(b, `${p}${k}`, k === 'base' ? 'ballast' : 'rock-fines', along(poly, route, st)))
    return out
}

// ---------------------------------------------------------------------------------------------------------------
// checks

/**
 * Declare as touching every pair of the given parts whose computed meshes' boxes overlap by more than 0.05 mm on every
 * axis (run.mjs then proves each is only a touch, by a Manifold intersection), except the pairs in `skip`.
 */
export function touchAll(b, why, names, skip = () => false) {
    const ns = names ?? [...(b._meshes?.keys() ?? [])]
    const bx = ns.filter(n => b._meshes.has(n)).map(n => [n, b._bx?.get(n) ?? b._meshes.get(n).bounds()])
    const t = 0.05 * MM
    for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) {
        const [a, A] = bx[i], [c, C] = bx[j]
        if ([0, 1, 2].every(k => Math.min(A.max[k], C.max[k]) - Math.max(A.min[k], C.min[k]) > t) && !skip(a, c)) b.touches(a, c, why)
    }
}

/**
 * A probe box (axis-aligned, or turned `rotY` radians about its centre) against `names` (default: every closed part),
 * as castle/kit.mjs's probe: `clear` nothing in it, else something must be. With `fill`, the share of the box filled
 * must reach `fill` (a wheel track's slab). Deferred: call finishProbes(b) at the end of the build.
 */
export function probe(b, label, min, max, {clear = true, names, rotY = 0, fill, area} = {}) {
    const k = (b._probes = (b._probes ?? 0) + 1), pp = `__probe-${k}`, q = `__probe-${k}-left`
    const size = [0, 1, 2].map(i => max[i] - min[i]), c = [0, 1, 2].map(i => (min[i] + max[i]) / 2)
    const deferred = {label, cmds: [], fn: () => ({got: 'finishProbes was not called', want: '', ok: false})}
    ;(b._dprobes ??= []).push({deferred, size, c, pp, q, clear, names, rotY, fill, area})
    ;(b.checks.verify ??= []).push(deferred)
    return deferred
}
export function finishProbes(b) {
    for (const {deferred, size, c, pp, q, clear, names, rotY, fill, area} of b._dprobes ?? []) {
        let parts = (typeof names === 'function' ? b.checks.closed.filter(names) : names ?? b.checks.closed).filter(n => b.objects.includes(n))
        // only the parts whose boxes can reach the probe (from the computed meshes; placed parts are kept)
        const r = Math.hypot(size[0], size[2]) / 2
        parts = parts.filter(n => { const m = b._meshes?.get(n); if (!m) return true; const B = b._bx?.get(n) ?? m.bounds(); return B.min[0] <= c[0] + r && B.max[0] >= c[0] - r && B.min[2] <= c[2] + r && B.max[2] >= c[2] - r && B.min[1] <= c[1] + size[1] / 2 && B.max[1] >= c[1] - size[1] / 2 })
        if (!parts.length) {
            deferred.cmds = []
            deferred.fn = () => clear ? {got: 'no part near it', want: '0 (clear)', ok: true} : {got: 'no part near it', want: fill ? `>= ${(fill * 100).toFixed(0)} % filled` : '> 0', ok: false}
            continue
        }
        deferred.cmds = [
            {op: 'primitive', type: 'cube', name: pp, width: size[0], height: size[1], depth: size[2], position: c},
            ...(rotY ? [{op: 'transform', object: pp, angle: rotY, axis: 'y', pivot: c}] : []),
            {op: 'duplicate', object: pp, name: q},
            {op: 'boolean', object: q, with: parts, operation: 'DIFFERENCE', cutters: 'keep'},
            {op: 'measure', mode: 'topology', object: pp},
            {op: 'measure', mode: 'topology', object: q},
            {op: 'delete', object: [pp, q]},
        ]
        const o = rotY ? 1 : 0
        deferred.fn = res => {
            const v0 = res[3 + o]?.data?.[0]?.volume ?? 0, v1 = res[4 + o]?.data?.[0]?.volume ?? 0, hit = v0 - v1
            deferred._vol = hit; deferred._box = v0
            // the slice's real thickness from its own measured volume (float32 vertex positions far from the origin
            // move its faces by up to 0.5 µm: 0.1 % of a 0.5 mm slice)
            if (area) { const A = hit / v0 * area.face; deferred._A = A; if (area.ref == null) return {got: `${A.toFixed(5)} m²`, want: 'compared below', ok: true}; return {got: `${A.toFixed(5)} m²`, want: `${area.ref.toFixed(5)} m² ±0.1 %`, ok: Math.abs(A - area.ref) <= 0.001 * area.ref} }
            deferred._ok = clear ? hit < 1e-9 : hit > 1e-9
            if (fill) return {got: `${(100 * hit / v0).toFixed(2)} % filled`, want: `>= ${(fill * 100).toFixed(0)} %`, ok: hit / v0 >= fill}
            return clear ? {got: `${(hit * 1e9).toFixed(0)} mm³ of parts in it`, want: '0 (clear)', ok: hit < 1e-9}
                : {got: `${(hit * 1e9).toFixed(0)} mm³ of parts in it`, want: '> 0 (blocked)', ok: hit > 1e-9}
        }
    }
}

/**
 * The end-section check (spec 2): a 0.5 mm slice just inside an end plane (axis 'x' or 'z' at `value`, the inside on
 * side `dir`), over [lo, hi] in (y, the other horizontal axis), filled by `names`: its area must equal `ref` within 0.1 %.
 */
export function endSection(b, label, axis, value, dir, lo, hi, ref, names) {
    const h = 0.5 * MM
    const a = dir > 0 ? value : value - h, c = dir > 0 ? value + h : value
    const mn = axis === 'x' ? [a, lo[0], lo[1]] : [lo[1], lo[0], a], mx = axis === 'x' ? [c, hi[0], hi[1]] : [hi[1], hi[0], c]
    return probe(b, label, mn, mx, {names, area: {ref, h, face: (hi[0] - lo[0]) * (hi[1] - lo[1])}})
}

/** the vertices of an inspect result (world: plus the object's position) */
export function vertsOf(r) {
    const d = r?.data, list = Array.isArray(d) ? d : d?.objects ?? [d], o = list[0]
    const p = o?.transform?.position ?? o?.position ?? [0, 0, 0]
    return (o?.vertices ?? []).map(v => (Array.isArray(v) ? v : v.co ?? v.position)).map(v => [v[0] + p[0], v[1] + p[1], v[2] + p[2]])
}

/**
 * Measured heights (or any coordinate) of parts at a place, from their vertices: rows of
 * {label, object, where(v) -> bool, axis (0 x, 1 y, 2 z), what: 'min' | 'max', want, tol}. One inspect per object.
 */
export function measureAt(b, label, rows) {
    const objs = [...new Set(rows.map(r => r.object))]
    b.verify(label, objs.map(o => ({op: 'inspect', object: o, detail: true, limit: 10000000})), res => {
        const V = Object.fromEntries(objs.map((o, i) => [o, vertsOf(res[i])]))
        return rows.map(r => {
            const vs = V[r.object].filter(r.where).map(v => r.val ? r.val(v) : v[r.axis ?? 1])
            const got = vs.length ? (r.what === 'min' ? Math.min(...vs) : r.what === 'span' ? Math.max(...vs) - Math.min(...vs) : Math.max(...vs)) : NaN
            const tol = r.tol ?? 0.5 * MM
            return {label: r.label, got: vs.length ? (got / MM).toFixed(2) : 'no vertices there', want: `${(r.want / MM).toFixed(2)} ±${(tol / MM).toFixed(2)}`, ok: Math.abs(got - r.want) <= tol}
        })
    })
}
/** x, y, z near a value (within 0.05 mm: inspect rounds to 0.01 mm) */
export const near = (a, v, t = 0.05 * MM) => Math.abs(a - v) <= t

/**
 * Tactile blister paving at an uncontrolled crossing's dropped kerb (DfT, Guidance on the Use of Tactile Paving
 * Surfaces, 2021: 2.2, 2.4.2, Figure 2): 400 mm slabs of 6 x 6 flat-topped blisters at 66.8 mm (33 from the edges),
 * 5 mm high, about 25 mm across their tops, buff; across the full width of the flush kerb, 1200 mm deep (in the
 * direct line of travel). The slabs replace the footway's surface and binder courses (80 mm: chosen) and follow its
 * ramp. Along a route (the kerb face line, the footway on side sgn) from s = a to c; `top(w)` the footway's surface.
 */
export function tactile(b, p, route, a, c, top, {sgn = 1, fw = [], depth = 1.2, merged = false} = {}) {
    // merged (one footway part at the coarser levels): the hole is cut 90 mm deep and the slabs fill it
    const th = merged ? FW.surf + FW.bin + 0.010 : FW.surf + FW.bin
    const lod = b.lod, S = 0.400, nS = Math.max(1, Math.round((c - a) / S)), ls = (c - a) / nS, nW = Math.round(depth / S), w0 = KERB.w
    const P = (s, w, v) => { const fr = route.at(s); return at(fr, sgn * w, v) }
    // the footway's courses give way (the cutter 2 mm past the kerb's back and 10 mm under the binder: no shared faces)
    const cut = new Mesh()
    const ring = (s, ws) => ws.map(([w, v]) => P(s, w, v))
    const secC = [[w0 - 0.002, top(w0) + 0.05], [w0 + depth, top(w0 + depth) + 0.05], [w0 + depth, top(w0 + depth) - FW.surf - FW.bin - 0.012], [w0 - 0.002, top(w0) - FW.surf - FW.bin - 0.012]] // 12 mm under the courses: at the merged levels a 2 mm bed under the slabs, no shared face
    // the cutter runs 2 mm past the slabs along the kerb: no faces shared
    cut.merge(loft([ring(a - 0.002, secC), ring(c + 0.002, secC)], [secC.map(([w, v]) => [sgn * w, v]), secC.map(([w, v]) => [sgn * w, v])]))
    for (const n of fw) {
        const k = `__tac-${n}`
        b.run({op: 'import', data: Buffer.from(cut.orient().obj()).toString('base64'), format: 'obj', name: k, weld: 1e-5})
        b.run({op: 'boolean', object: n, with: k, operation: 'DIFFERENCE'})
    }
    const slabs = new Mesh(), blisters = new Mesh()
    for (let i = 0; i < nS; i++) for (let j = 0; j < nW; j++) {
        const J = 0.0015 // half of a 3 mm joint between slabs (chosen): the slabs are separate, sand-jointed
        const s0 = a + i * ls + J, s1 = a + (i + 1) * ls - J, u0 = w0 + j * S + J, u1 = w0 + (j + 1) * S - J
        const sec = [[u0, top(u0)], [u1, top(u1)], [u1, top(u1) - th], [u0, top(u0) - th]]
        slabs.merge(loft([ring(s0, sec), ring(s1, sec)], [sec.map(([w, v]) => [sgn * w, v]), sec.map(([w, v]) => [sgn * w, v])]))
        if (lod > 0) continue
        for (let q = 0; q < 6; q++) for (let r = 0; r < 6; r++) {
            const sc = s0 - J + (0.033 + q * (ls - 0.066) / 5), wc = u0 - J + 0.033 + r * 0.0668, y0 = top(wc) - 0.0005, n = 6
            const base = [], tp = []
            for (let k2 = 0; k2 < n; k2++) { const an = 2 * Math.PI * k2 / n; base.push([sc + 0.0175 * Math.cos(an), wc + 0.0175 * Math.sin(an)]); tp.push([sc + 0.0125 * Math.cos(an), wc + 0.0125 * Math.sin(an)]) }
            const m = new Mesh(), B = base.map(([s, w]) => m.v(P(s, w, y0))), T = tp.map(([s, w]) => m.v(P(s, w, y0 + 0.0055)))
            for (let k2 = 0; k2 < n; k2++) { const k3 = (k2 + 1) % n; quad(m, B[k2], B[k3], T[k3], T[k2]) }
            for (let k2 = 1; k2 + 1 < n; k2++) { m.f(T[0], T[k2], T[k2 + 1]); m.f(B[0], B[k2 + 1], B[k2]) }
            blisters.merge(m.orient())
        }
    }
    const out = [importMesh(b, `${p}tactile`, 'paving-buff', slabs.orient())]
    if (lod === 0) { out.push(importMesh(b, `${p}blisters`, 'paving-buff', blisters, {smooth: 50})); b.allowOverlap(`${p}blisters`, `${p}tactile`, 'the blisters are cast with their slabs (0.5 mm into them here)') }
    return out
}
