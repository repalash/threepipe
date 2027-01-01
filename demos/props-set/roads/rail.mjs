/**
 * The rail half of the kit (roads-set.spec.md 0.3, 1.7): the 60E1 rail (EN 13674-1 via ArcelorMittal: height 172, foot
 * 150, head 72, head depth 51, web 16.5 mm), inclined 1:40 toward the track centre (TSI 4.2.4.7), on 10 mm pads on
 * B70-class sleepers (2600 x 300, 214 at the seats, 175 at the centre) at 600 mm, in a ballast bed (ARTC CoP s4: 300
 * under the sleeper, 400 shoulder, 1 in 1.5 slopes) whose top is a faceted surface at LOD 0 and 1 (the rocks lesson).
 *
 * Track frame: a route along the track centreline (the kit's route frames, u to the left); the formation at y = 0.
 */
import {MM} from '../lib.mjs'
import {Mesh, loft, quad, at, area2, earClip, stations, importMesh, hash, prismMesh} from './mesh.mjs'

export const GAUGE = 1.435, GAUGE_DEPTH = 0.014 // TSI 4.2.4.1; measured 14 mm below the running surface (4.2.8.6)
export const INCL = Math.atan(1 / 40)
export const PAD = 0.010, BALLAST = 0.300, SHOULDER = 0.400, SLOPE = 1.5
export const SLEEPER = {L: 2.600, base: 0.300, top: 0.220, seat: 0.214, mid: 0.175, pitch: 0.600}
export const CRIB = BALLAST + SLEEPER.mid // the crib and shoulder top, level with the sleeper's centre (0.475)
export const FOOT_Y = BALLAST + SLEEPER.seat + PAD // the rail foot's bottom at the rail's centreline (0.524)
export const RAIL_AREA = 60.21 / 7850 // m2 (EN 13674-1 mass, steel 7850 kg/m3)
export const TRACKS = 4.0 // double track centres (TSI Table 4)

/**
 * The 60E1 section, local (w across, h up) in metres, the foot's bottom centre at (0, 0), counter-clockwise. Five
 * dimensions read; fillets and the head's crown chosen (spec 1.7): about 32 points at LOD 0, 16 at LOD 1, an I at LOD 2.
 */
export function rail60E1(lod = 0) {
    // the fillets and fishing surfaces are chosen so the section's area is 60E1's: 60.21 kg/m / 7850 kg/m3 = 7670 mm2
    // (LOD 0 7680, LOD 1 7675, LOD 2 7511 mm2); the head's underside slopes to the web as fishing surfaces do
    const half = lod === 0 ? [
        [0, 172], [12, 171.76], [23, 171.12], [27.4, 170.3], [32.2, 167.3], [35.2, 162.5], [36, 158.1], [36, 138], [35, 135.3], [33, 134.5],
        [14, 127.6], [11, 125.4], [9, 121.5], [8.25, 116], [8.25, 38], [9, 33.5], [11, 30], [14, 27.4], [70, 11.5], [73.5, 10.6], [75, 9.5], [75, 0],
    ] : lod === 1 ? [
        [0, 172], [23, 171.12], [32.2, 167.3], [36, 158.1], [36, 137], [33, 134.5], [12, 126.8], [8.25, 116], [8.25, 38], [13, 27.6], [70, 11.5], [75, 9.5], [75, 0],
    ] : [[0, 172], [36, 171.1], [36, 135], [8.25, 126], [8.25, 26], [75, 9.5], [75, 0]] // the top crowned: leaning in, its corner stays under 172
    const right = half.map(([w, h]) => [w / 1000, h / 1000]) // the right side, from the head's top centre to the foot's corner
    const left = right.filter(([w]) => w > 0).map(([w, h]) => [-w, h]).reverse() // the left side, foot corner to the top
    return ccw([...right, ...left])
}
const ccw = p => (area2(p) < 0 ? [...p].reverse() : p)

/** clip a polygon to h >= c (above) or h <= c (below), Sutherland-Hodgman */
export function clipH(poly, c, above) {
    const inside = p => above ? p[1] >= c : p[1] <= c
    const out = []
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length]
        const ia = inside(a), ib = inside(b)
        if (ia) out.push(a)
        if (ia !== ib) { const t = (c - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, c]) }
    }
    return out
}

/** the rail's local frame to the route section (u, v): the rail at u = uc on side sg (+1 left), leaning in by INCL */
export const toTrack = (uc, sg, y0 = FOOT_Y) => ([w, h]) => [uc + w * Math.cos(INCL) - sg * h * Math.sin(INCL), y0 + sg * w * Math.sin(INCL) + h * Math.cos(INCL)]

/**
 * The rail centre's offset from the track centreline so that the gauge faces are GAUGE apart 14 mm below the running
 * surface, for this level's section (solved on the section itself). Returns {uc, top}.
 */
export function railOffset(lod, section) {
    const P = section ?? rail60E1(lod)
    const T = toTrack(0, 1, 0)
    const W = P.map(T)
    const top = Math.max(...W.map(p => p[1]))
    // the inner (gauge) face of a left rail: the smallest u where a horizontal line at top - 14 mm crosses the section
    const y = top - GAUGE_DEPTH
    let umin = Infinity
    for (let i = 0; i < W.length; i++) {
        const a = W[i], b = W[(i + 1) % W.length]
        if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) umin = Math.min(umin, a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]))
    }
    // the head's widest point toward the gauge side, within 30 mm of the top: on a leaning rail it is below the gauge
    // point (14 mm down), by `bulge` (a flangeway's clear width is set by it)
    let wide = Infinity
    for (const [u, v] of W) if (v >= top - 0.030) wide = Math.min(wide, u)
    return {uc: GAUGE / 2 - umin, top: FOOT_Y + top, bulge: umin - wide}
}

/** a sleeper's top height across the track at u (from the centreline), for rails at +-uc: seats on the pads' planes */
export function sleeperProfile(uc, lod) {
    // LOD 2: a box (spec 3: sleepers stay as boxes at 2), its top at the rail foot's lowest corner (no pads there)
    if (lod >= 2) { const y = FOOT_Y - 0.075 * Math.sin(INCL); return [[0, y], [SLEEPER.L / 2, y]] }
    const seatY = (w, sg) => toTrack(sg * uc, sg, FOOT_Y - (lod >= 2 ? 0 : 0))([sg * w, lod >= 2 ? 0 : -PAD]) // [u, v] of the seat at local w
    const half = []
    const L = SLEEPER.L / 2, B = BALLAST
    // nodes from the centre outward (u >= 0, the left rail at +uc)
    half.push([0, B + SLEEPER.mid], [0.35, B + SLEEPER.mid], [0.60, B + SLEEPER.seat])
    const sIn = seatY(-0.075, 1), sOut = seatY(0.075, 1)
    half.push(sIn, sOut, [0.95, B + SLEEPER.seat], [L, B + SLEEPER.seat])
    return half
}

/**
 * The sleepers along a route at stations `ss` (their centres), each a loft along its length (radial on a curve) of a
 * trapezoid: 300 wide at its base on y = 0.300, 220 at its top. Returns one mesh (a shell per sleeper).
 */
export function sleepersMesh(route, ss, uc, lod, tracks = [0]) {
    const half = sleeperProfile(uc, lod)
    const prof = [...half.slice(1).map(([u, v]) => [-u, v]).reverse(), ...half]
    const m = new Mesh()
    for (const s of ss) {
        const fr = route.at(s)
        for (const tc of tracks) {
            const rings = prof.map(([u, v]) => {
                const pts = [[-SLEEPER.base / 2, BALLAST], [SLEEPER.base / 2, BALLAST], [SLEEPER.top / 2, v], [-SLEEPER.top / 2, v]]
                return pts.map(([a, y]) => { const p = at(fr, tc + u, y); return [p[0] + fr.t[0] * a, y, p[2] + fr.t[1] * a] })
            })
            const cap = [[-SLEEPER.base / 2, BALLAST], [SLEEPER.base / 2, BALLAST], [SLEEPER.top / 2, prof[0][1]], [-SLEEPER.top / 2, prof[0][1]]]
            const cap1 = [[-SLEEPER.base / 2, BALLAST], [SLEEPER.base / 2, BALLAST], [SLEEPER.top / 2, prof.at(-1)[1]], [-SLEEPER.top / 2, prof.at(-1)[1]]]
            m.merge(loft(rings, [cap, cap1]))
        }
    }
    return m
}

/** the pads: 10 mm rubber under each rail on each sleeper (150 x 220), in the rail's leaning frame */
export function padsMesh(route, ss, uc, sg, tc = 0) {
    const m = new Mesh(), T = toTrack(sg * uc, sg)
    const sec = [[-0.075, -PAD], [0.075, -PAD], [0.075, 0], [-0.075, 0]].map(([w, h]) => T([sg * w, h]))
    for (const s of ss) {
        const fr = route.at(s)
        const ring = a => sec.map(([u, v]) => { const p = at(fr, tc + u, v); return [p[0] + fr.t[0] * a, v, p[2] + fr.t[1] * a] })
        m.merge(loft([ring(-SLEEPER.top / 2), ring(SLEEPER.top / 2)], [sec.map(([u, v]) => [u, v]), sec.map(([u, v]) => [u, v])]))
    }
    return m
}

/**
 * The ballast bed along a route: a closed solid on the formation, its section a trapezoid (top flat at CRIB from -ut to
 * ut, 1 in 1.5 slopes to +-ub on y = 0). At LOD 0 and 1 its top and slopes are a grid of `cell` facets, every inner
 * vertex moved by the seed (±jv up, ±js along the surface); the ends and the foot stay exact so pieces join.
 */
export function ballastMesh(route, s0, s1, {ut, ub, cell, jv, js, seed = 1, stationsAt, edges}) {
    const m = new Mesh()
    const sb = SLOPE * CRIB // the slope's run
    const slopeLen = Math.hypot(sb, CRIB)
    const st = stationsAt ?? stations(s0, s1, cell || (s1 - s0))
    // the top's edges at each station (u of its right and left edges): a constant half width, or `edges(s)` for a bed
    // that widens (a turnout's bearers)
    const E = st.map(s => edges ? edges(s) : [-ut, ut])
    const wMax = Math.max(...E.map(([a, c]) => c - a))
    const nS = cell ? Math.max(1, Math.round(slopeLen / cell)) : 1, nT = cell ? Math.max(1, Math.round(wMax / cell)) : 1
    // the section's top line: from the right foot up the slope, across the top, down to the left foot
    const lineAt = ([a, c]) => {
        const line = []
        for (let i = 0; i <= nS; i++) line.push([a - sb + sb * i / nS, CRIB * i / nS, 'sl', -1])
        for (let i = 1; i <= nT; i++) line.push([a + (c - a) * i / nT, CRIB, 'top', 0])
        for (let i = 1; i <= nS; i++) line.push([c + sb * i / nS, CRIB * (1 - i / nS), 'sl', 1])
        return line
    }
    const lines = E.map(lineAt), N = lines[0].length, K = st.length
    const P = st.map((s, k) => {
        const fr = route.at(s), line = lines[k]
        return line.map(([u, v, kind, side], i) => {
            let du = 0, dv = 0, ds = 0
            if (cell && k > 0 && k < K - 1 && i > 0 && i < N - 1) {
                const kk = Math.round(s / cell), h1 = hash(kk, i, seed, 1), h2 = hash(kk, i, seed, 2), h3 = hash(kk, i, seed, 3)
                ds = js * h1
                const corner = i === nS || i === N - 1 - nS
                if (corner) dv = jv * h3 // the shoulder's edge: up and down only
                else if (kind === 'top') { du = js * h2; dv = jv * h3 }
                else { // along the slope and out of it
                    const tn = [sb / slopeLen, -side * CRIB / slopeLen], nr = [side * CRIB / slopeLen, sb / slopeLen]
                    du = tn[0] * js * h2 + nr[0] * jv * h3; dv = tn[1] * js * h2 + nr[1] * jv * h3
                }
            }
            const p = at(fr, u + du, v + dv)
            return [p[0] + fr.t[0] * ds, v + dv, p[2] + fr.t[1] * ds]
        })
    })
    const id = P.map(r => r.map(p => m.v(p)))
    for (let k = 0; k + 1 < K; k++) {
        for (let i = 0; i + 1 < N; i++) quad(m, id[k][i], id[k][i + 1], id[k + 1][i + 1], id[k + 1][i])
        quad(m, id[k][N - 1], id[k][0], id[k + 1][0], id[k + 1][N - 1]) // the bottom, on the formation
    }
    const c0 = lines[0].map(([u, v]) => [u, v]), c1 = lines[K - 1].map(([u, v]) => [u, v])
    for (const t of earClip(c0)) m.f(...[...t].reverse().map(i => id[0][i]))
    for (const t of earClip(c1)) m.f(...t.map(i => id[K - 1][i]))
    return m.orient()
}

/** the elastic clips (LOD 0): each a 20 mm bar bent over from its shoulder to the rail foot's top, and the shoulders */
export function fasteningMesh(route, ss, uc, sg, tc = 0) {
    const clips = new Mesh(), shoulders = new Mesh(), T = toTrack(sg * uc, sg)
    // in the rail's frame: the shoulder outside the foot (local w 85 to 135 mm), the clip's toe on the foot at w 62
    for (const side of [1, -1]) { // the foot's outer (field) and inner (gauge) sides
        const w0 = side * 0.085, w1 = side * 0.135
        const sh = [[w0, -PAD], [w1, -PAD], [w1, 0.040], [w0, 0.040]].map(([w, h]) => T([sg * w, h]))
        // the clip's centreline: from inside the shoulder's eye, up and over, down onto the foot (toe 10 mm over the
        // foot's top surface at w 62: the foot's top is 13.8 mm high there, the bar's radius 10, 0.5 mm bite)
        const path = [[0.120, 0.030], [0.112, 0.050], [0.098, 0.058], [0.082, 0.052], [0.070, 0.036], [0.062, 0.0233]].map(([w, h]) => T([sg * side * w, h]))
        for (const s of ss) {
            const fr = route.at(s)
            const ring = a => sh.map(([u, v]) => { const p = at(fr, tc + u, v); return [p[0] + fr.t[0] * a, v, p[2] + fr.t[1] * a] })
            shoulders.merge(loft([ring(-0.05), ring(0.05)], [sh, sh]))
            clips.merge(tube(path.map(([u, v]) => at(fr, tc + u, v)), 0.010, 6))
        }
    }
    return {clips, shoulders}
}

/** a tube of radius r along a 3D polyline (n sides), capped; frames by projecting a fixed reference */
export function tube(path, r, n) {
    const rings = []
    for (let k = 0; k < path.length; k++) {
        const a = path[Math.max(0, k - 1)], c = path[Math.min(path.length - 1, k + 1)]
        let t = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const l = Math.hypot(...t); t = t.map(x => x / l)
        let ref = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
        let u = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]]; const lu = Math.hypot(...u); u = u.map(x => x / lu)
        const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]
        rings.push(Array.from({length: n}, (_, i) => { const q = 2 * Math.PI * i / n; return [0, 1, 2].map(j => path[k][j] + r * (Math.cos(q) * u[j] + Math.sin(q) * v[j])) }))
    }
    const cap = Array.from({length: n}, (_, i) => [Math.cos(2 * Math.PI * i / n), Math.sin(2 * Math.PI * i / n)])
    return loft(rings, [cap, cap])
}

/** a rail's sections (body and head band) swept along a route at stations st */
export function railMeshes(route, st, uc, sg, lod, tc = 0) {
    const P = rail60E1(lod), T = toTrack(sg * uc, sg)
    const band = 0.162 // the top 10 mm of the head: the polished running band
    const body = clipH(P, band, false).map(T), head = clipH(P, band, true).map(T)
    const sw = sec => { const S = area2(sec) < 0 ? [...sec].reverse() : sec; return loft(st.map(s => { const fr = route.at(s); return S.map(([u, v]) => at(fr, tc + u, v)) }), [S, S]) }
    return {body: sw(body), head: sw(head), bodySec: body, headSec: head}
}

export const BED = {ut: SLEEPER.L / 2 + SHOULDER, ub: SLEEPER.L / 2 + SHOULDER + SLOPE * CRIB} // 1.7, 2.4125: bed 4.825
/** the ballast's facets per level (spec 0.6): 125 mm, ±20 / ±30 mm at LOD 0; 250 mm, ±25 at LOD 1; none at LOD 2 */
export const FACETS = [{cell: 0.125, jv: 0.020, js: 0.030}, {cell: 0.250, jv: 0.025, js: 0.025}, {cell: 0, jv: 0, js: 0}]

/**
 * Plain track along a route from s0 to s1: the bed, the sleepers at `ss` (their centres), pads, rails (body and head
 * band), and at LOD 0 the clips and shoulders. `tracks`: the track centres' offsets (u). `railSt`: the rails' stations.
 * Returns {parts, sleepers, rails: [{name, head, sg, tc}], uc, top}.
 */
export function track(b, p, route, s0, s1, {ss, tracks = [0], seed = 1, railSt, bed = true, bedStep = 3.0}) {
    const lod = b.lod, {uc, top} = railOffset(lod)
    const parts = []
    if (bed) {
        const lo = Math.min(...tracks), hi = Math.max(...tracks)
        // a double bed is one trapezoid over both tracks; its facets centred on the route (u from the lowest track)
        const f = FACETS[lod]
        const m = ballastMesh({len: route.len, at: s => { const fr = route.at(s); return {...fr, p: [fr.p[0] - fr.t[1] * (lo + hi) / 2, fr.p[1] + fr.t[0] * (lo + hi) / 2]} }}, s0, s1,
            {ut: BED.ut + (hi - lo) / 2, ub: BED.ub + (hi - lo) / 2, ...f, seed, stationsAt: f.cell || !(route.r || route.parts) ? undefined : stations(s0, s1, bedStep)})
        parts.push(importMesh(b, `${p}ballast`, 'ballast', m, {smooth: f.cell ? 1 : 30}))
    }
    parts.push(importMesh(b, `${p}sleepers`, 'concrete', sleepersMesh(route, ss, uc, lod, tracks)))
    const rails = []
    const st = railSt ?? (route.r || route.parts ? [s0, ...ss.filter(s => s > s0 && s < s1), s1] : [s0, s1]) // a straight rail needs only its ends
    tracks.forEach((tc, ti) => {
        const tag = tracks.length > 1 ? `${'ab'[ti]}-` : ''
        for (const [sg, sd] of [[1, 'l'], [-1, 'r']]) {
            if (lod < 2) parts.push(importMesh(b, `${p}pad-${tag}${sd}`, 'rubber', padsMesh(route, ss, uc, sg, tc)))
            const {body, head} = railMeshes(route, st, uc, sg, lod, tc)
            const rn = importMesh(b, `${p}rail-${tag}${sd}`, 'rust', body), hn = importMesh(b, `${p}head-${tag}${sd}`, 'steel-galv', head)
            parts.push(rn, hn)
            rails.push({name: rn, head: hn, sg, tc, pad: `${p}pad-${tag}${sd}`})
            if (lod === 0) {
                const {clips, shoulders} = fasteningMesh(route, ss, uc, sg, tc)
                parts.push(importMesh(b, `${p}clips-${tag}${sd}`, 'steel-dark', clips, {smooth: 70}), importMesh(b, `${p}shoulders-${tag}${sd}`, 'steel-dark', shoulders))
            }
        }
    })
    if (lod === 1) b.dropSlot('steel-dark', 'the clips and shoulders (20 mm bars) are 0.6 px at the LOD 1 distance (spec 0.6)')
    if (lod === 2) { b.dropSlot('steel-dark', 'the clips and shoulders (20 mm bars): under a pixel'); b.dropSlot('rubber', 'the 10 mm pads: under a pixel at 117 m; the sleepers\' seats rise to the rails') }
    return {parts, rails, uc, top}
}

/**
 * The track's overlap rules: the sleepers sunk into the ballast to their seats, the shoulders cast into the sleepers, the
 * clips' legs in the shoulders' eyes and their toes bearing on the rail foot; everything else only touches.
 */
export function trackOverlaps(b, p, T) {
    b.allowOverlap(`${p}sleepers`, `${p}ballast`, 'the sleepers are bedded in the ballast: their bases 175 below the crib, the crib level with their centre tops (ARTC CoP s4)')
    b.allowOverlap(`${p}shoulders*`, `${p}sleepers`, 'cast-in shoulders: 40 mm into the sleeper')
    b.allowOverlap(`${p}clips*`, `${p}shoulders*`, 'the clip\'s leg is driven into the shoulder\'s eye')
    b.allowOverlap(`${p}clips*`, `${p}rail*`, 'the clip\'s toe bears on the rail foot (a 6-sided bar on the sloped foot: under 1 mm in)')
}

/** a check that `top` rests on `bottom`: a copy moved 1 mm down meets it, and at rest it does not sink (castle/kit's restsOn) */
export function restsOn(b, top, bottom, dist = 1 * MM) {
    const t = `__rest-${top}`
    b.verify(`${top} rests on ${bottom}`, [
        {op: 'duplicate', object: top, name: t, move: [0, -dist, 0]},
        {op: 'boolean', object: t, with: bottom, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: t},
        {op: 'delete', object: t},
    ], r => { const v = r[2]?.data?.[0]?.volume ?? 0; return {got: `${(v * 1e9).toFixed(0)} mm³ in contact over 1 mm`, want: '> 0', ok: v > 1e-9} })
}
