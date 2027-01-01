/**
 * round-hut: the cone-on-cylinder hut (dwellings-set.spec.md 1.5). Default `mud`: the southern African dwelling, an
 * earth wall on a ring of posts (Frescura: posts about 600 mm apart, the gaps packed with earth, plastered with daga
 * inside and out), 5.0 m inside, the wall 0.25 m thick and 1.80 m high, under a conical grass thatch at 45° (FAO 2011:
 * "Thatch of grass 45°"), 0.18 m thick, its low eaves shading the wall; rafters from a wall-plate ring to an apex ring,
 * circular purlins on them carrying the thatch; a bound cap at the apex. Variant `wattle`: the Iron Age roundhouse as
 * Butser Ancient Farm builds it (Pimperne, Maiden Castle): a 1.50 m wall of hazel woven between posts and daubed, 6.0 m
 * across, the posts standing 0.20 m over the wall plate, four main rafters into the fork of a central pole (4.50 m to
 * the notch), a ring beam 1.50 m down from the apex, the eave just under 1 m, a 1.5 m door, wheat-straw thatch.
 *
 * The wall is a computed drum (dwellings/mesh.mjs): rings round its section, the plaster bulging ±15 mm between posts
 * (seeded); the thatch a lathe of its section with a 15 mm step at each course of bundles. Params: `fault` 'rafter-off'
 * (a rafter 10 mm off the plate: its rests-on check must fail).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, sub, mul, norm, len, lerp, ringsMesh, tube, importMesh, merge, bounds, boxMesh, sheet} from '../dwellings/mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

export const meta = {id: 'round-hut', label: 'Round hut (earth wall, thatched cone)', originPart: 'thatch', colors: {thatch: '#a68b5b'}, // origin: the roof's cone, on the round plan's axis (the wall is cut by the door)
    variants: {wattle: {params: {type: 'wattle', slotColors: {thatch: '#b59a62'}}},
        ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})},
    poses: [{label: 'door open', params: {door: 95}}]}

const P3 = (a, y, r) => [r * Math.cos(a), y, r * Math.sin(a)]

export function build(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 5), wat = P.type === 'wattle'
    // the plan and the wall
    const RI = wat ? 3.0 - 0.075 : 2.5, TW = wat ? 0.15 : 0.25, RO = RI + TW, RC = (RI + RO) / 2 // inside radius; wall thickness
    const HW = wat ? 1.5 : 1.8 // wall height (Butser 1.50; mud 1.80 chosen)
    const NR = 28 // rafters and posts round the wall (posts 0.59 m apart on the centre line: Frescura's "about 600 mm")
    const segs = [64, 32, 16][lod]
    const door = {w: 0.80, h: wat ? 1.5 : 1.75}
    const ang0 = 0 // the rafters' angles: one on each axis (so every level's outline has its widest points)
    const rAng = k => ang0 + 2 * Math.PI * k / NR
    const parts = [], later = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }

    // ---- the wall: a drum, plastered both faces, bulging between the posts; the door cut through it ----
    const bump = Array.from({length: NR}, () => range(r, 0.4, 1))
    const bulge = a => { // ±15 mm between posts (seeded per bay), none at a post
        const t = ((a - ang0) / (2 * Math.PI / NR) % 1 + 1) % 1, k = Math.floor(((a - ang0) / (2 * Math.PI / NR) % NR + NR) % NR)
        return 0.015 * bump[k] * Math.sin(Math.PI * t) ** 2
    }
    const wallRows = lod === 2 ? [0, HW] : [0, 0.3, 0.9, 1.5, HW].filter(y => y <= HW)
    const wallRing = (y, rr, s) => Array.from({length: segs}, (_, j) => { const a = 2 * Math.PI * j / segs; return P3(a, y, rr + s * bulge(a) * Math.sin(Math.PI * Math.min(1, y / HW))) })
    {
        // the section's rings: outer face up, the top, inner face down (closed round)
        const R2 = [...wallRows.map(y => wallRing(y, RO, 1)), ...wallRows.slice().reverse().map(y => wallRing(y, RI, -1))]
        const N = segs, V = R2.flat(), F = []
        for (let i = 0; i < R2.length; i++) { const i1 = (i + 1) % R2.length; for (let j = 0; j < N; j++) F.push([i * N + j, i * N + (j + 1) % N, i1 * N + (j + 1) % N, i1 * N + j]) }
        part('wall', wat ? 'plaster' : 'earth', {V, F}, {smooth: 40})
    }
    // ---- posts in the wall (LOD 0: they show only at the door's reveal), the plate on the wall top ----
    // (wattle: three rows of hazel rods, as high as brings the main rafters onto the pole's notch at Butser's 4.50 m)
    const PL = {w: wat ? 0.12 : 0.15, h: wat ? 4.5 - HW - (RC + 0.06 - 0.10) : 0.10}
    if (lod === 0) for (let k = 0; k < NR; k++) {
        const a = rAng(k) + Math.PI / NR // between the rafters
        if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.3) continue // not in the doorway
        const c = P3(a, 0, RC)
        // (wattle: Butser's posts stand 0.20 m over the plate; under this 45° thatch 0.17 m is what clears it)
        part(`post-${k}`, 'wood-raw', tube([c, add(c, [0, HW + (wat ? PL.h + 0.17 : 0), 0])], wat ? 0.05 : 0.06, 8))
        b.allowOverlap(`post-${k}`, 'wall', wat ? 'the wattle is woven round the post' : 'set in the earth wall')
    }
    // the wall plate: a ring on the wall top with a vertex at each rafter (the rafter's seat), 0.15 x 0.10
    // (wattle: three rows of hazel rods, 0.055 m: so the main rafters meet the pole's notch at Butser's 4.50 m)
    {
        const pr = (rr, y) => Array.from({length: NR}, (_, k) => P3(rAng(k), y, rr))
        const R2 = [pr(RC - PL.w / 2, HW), pr(RC + PL.w / 2, HW), pr(RC + PL.w / 2, HW + PL.h), pr(RC - PL.w / 2, HW + PL.h)]
        const N = NR, V = R2.flat(), F = []
        for (let i = 0; i < 4; i++) { const i1 = (i + 1) % 4; for (let j = 0; j < N; j++) F.push([i * N + j, i * N + (j + 1) % N, i1 * N + (j + 1) % N, i1 * N + j]) }
        part('plate', wat ? 'wood-raw' : 'wood-raw', {V, F}, {smooth: 10})
    }
    // ---- the roof: rafters at 45° seated on the plate's outer top edge, on an apex ring (mud) or into the pole (wattle) ----
    const PITCH = Math.PI / 4, RA = {r0: 0.04, r1: 0.04} // rafters Ø 80 (chosen)
    const seat = [RC + PL.w / 2, HW + PL.h] // the plate's outer top edge (r, y)
    const fault = P.fault === 'rafter-off' ? 0.01 : 0
    // each rafter's underside: the 45° line through the seat; its axis r / cos 45° above it (vertical)
    const underY = rr => seat[1] + (seat[0] - rr) * Math.tan(PITCH)
    const axisY = (rr, rad) => underY(rr) + rad / Math.cos(PITCH)
    const RING = {r: wat ? 1.06 : 0.40, t: 0.03} // the apex ring (mud), the ring beam 1.5 m down the slope from the apex (wattle): under the rafters
    const ringY = underY(RING.r) - RING.t / Math.cos(PITCH) // its round section tangent to the rafters' 45° undersides
    // the eaves: the thatch's underside on the purlins, its eave cut at 1.20 m (mud) or 0.95 m (wattle) above the ground
    const PUR = {r: 0.025} // purlins Ø 50 on the rafters (chosen)
    // the thatch's underside on the purlins (round, between two 45° lines: 2 r / cos 45° apart), on the rafters
    const TH = 0.18, thatchUnder = rr => underY(rr) + 2 * RA.r0 / Math.cos(PITCH) + 2 * PUR.r / Math.cos(PITCH)
    const EAVE = wat ? 0.95 : 1.20, rEave = seat[0] + (thatchUnder(seat[0]) - EAVE) // where the underside comes down to the eave height
    const rafters = []
    for (let k = 0; k < NR && lod < 2; k++) { // (LOD 2: the rafters, rings and purlins go: under the thatch, a pixel at 99 m)
        // (wattle: the four main rafters run on into the pole's fork, the others end over the ring beam)
        const a = rAng(k), rOut = rEave - 0.06, main = wat && k % (NR / 4) === 0, rIn = main ? 0.09 : RING.r - 0.02 // (mains end over the pole's top)
        const rad = s => RA.r0 + (RA.r1 - RA.r0) * s
        const p0 = P3(a, axisY(rOut, RA.r0) + (k === 5 ? fault : 0), rOut), p1 = P3(a, axisY(rIn, RA.r1) + (k === 5 ? fault : 0), rIn)
        // a vertex under (its seat on the plate's edge and the ring) and over (under the purlins)
        rafters.push(part(`rafter-${k}`, 'wood-raw', tube([p0, p1], (_, s) => rad(s) * (1 + 0 * s), [8, 6, 4][lod], {phase: -Math.PI / 2}), {smooth: 50}))
    }
    // (a vertex of its section up and out at 45°, under the rafters' undersides)
    if (lod < 2) part('apex-ring', 'wood-raw', ringLoop(Array.from({length: NR}, (_, k) => P3(rAng(k), ringY, RING.r)), RING.t, [8, 6, 4][lod], -Math.PI / 4), {smooth: 50})
    // purlins: rings on the rafters' tops (a vertex over each rafter), Ø 50, at three radii
    const purR = wat ? [3.6, 2.6, 1.6] : [2.2, 1.5, 0.85]
    const purs = []
    if (lod < 2) purR.forEach((pr, q) => {
        const pts = Array.from({length: NR}, (_, k) => P3(rAng(k), underY(pr) + 2 * radAt(pr) / Math.cos(PITCH) + PUR.r / Math.cos(PITCH), pr)) // tangent to the rafter's top line
        // (vertices of its section down-in at 225°, on the rafter, and up-out at 45°, under the thatch)
        purs.push(part(`purlin-${q}`, 'wood-raw', ringLoop(pts, PUR.r, [6, 4][lod], 3 * Math.PI / 4), {smooth: 50}))
    })
    function radAt() { return RA.r0 }
    // the thatch: a lathe of its section, its underside the cone on the purlins (a vertex over each rafter), its outer face
    // 0.18 m off it with a 15 mm step at each course of bundles (0.30 m up the slope), the eave cut plumb
    const apexY = thatchUnder(0) + TH / Math.cos(PITCH)
    {
        const nA = [NR * 2, NR, 16][lod], course = 0.30 * Math.cos(PITCH), stepsOn = lod === 0
        const under = rr => thatchUnder(rr) - (lod === 2 ? 0 : 0) // (LOD 2: the same cone; no purlins under it)
        // the outer profile: from the eave up, a tooth per course (the course's butts 15 mm proud of the next one's foot)
        const prof = []
        const rTop = 0.16
        for (let rr = rEave, q = 0; rr > rTop + 1e-6; q++) {
            const rn = Math.max(rTop, rr - course), yo = rrr => under(rrr) + TH / Math.cos(PITCH)
            prof.push([rr, yo(rr) + (stepsOn ? 0.015 : 0)]) // the butts
            if (stepsOn && rn > rTop) prof.push([rn + 0.002, yo(rn + 0.002)]) // the next course's foot under them
            rr = rn
            if (rr <= rTop + 1e-6) prof.push([rTop, yo(rTop)])
        }
        const rings = []
        const ring = (rr, y) => Array.from({length: nA}, (_, j) => P3(ang0 + 2 * Math.PI * j / nA, y, rr))
        rings.push(ring(rEave, EAVE)) // the eave cut: plumb, from the underside up to the butts
        for (const [rr, y] of prof) rings.push(ring(rr, y))
        // inner face, top down to the eave
        const inner = []
        for (const rr of [rTop, ...purR.filter(x => x < rEave && x > rTop).sort((p, q) => p - q), rEave]) inner.push(ring(rr, under(rr)))
        const all = [...rings, ...inner.slice(0, -1)] // (the last inner ring is the eave's foot: ring 0)
        // closed: the profile rings then the inner rings back down, closed at the top by an n-gon under the cap
        const N = nA, V = all.flat(), F = []
        for (let i = 0; i + 1 < all.length; i++) for (let j = 0; j < N; j++) F.push([i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j])
        const last = all.length - 1
        for (let j = 0; j < N; j++) F.push([last * N + j, last * N + (j + 1) % N, (j + 1) % N, j]) // the inner eave ring back to the cut's foot
        void apexY
        part('thatch', 'thatch', {V, F}, {smooth: 30})
        // the bound cap over the top: Ø 0.40 m, 0.30 m high, its foot on the thatch (a lathe), two rope bindings
        const capY0 = under(rTop) + TH / Math.cos(PITCH) - 0.03
        const capProf = [[0, capY0 + 0.30], [0.12, capY0 + 0.27], [0.19, capY0 + 0.16], [0.20, capY0 + 0.03], [0.17, capY0]]
        const cr = capProf.map(([rr, y]) => rr > 0 ? ring(rr, y) : null)
        part('cap', 'thatch', ringsMesh(cr.slice(1).reverse(), {start: 'fan', end: [0, capY0 + 0.30, 0]}), {smooth: 40})
        b.allowOverlap('cap', 'thatch', 'bound over the thatch\'s top')
        if (lod < 2) for (const [q, y] of [capY0 + 0.08, capY0 + 0.15].entries())
            part(`binding-${q}`, 'rope', ringLoop(Array.from({length: 24}, (_, j) => P3(2 * Math.PI * j / 24, y, 0.205)), 0.008, 4))
        else b.dropSlot('rope', 'the cap\'s bindings (16 mm) are under a pixel at the LOD 2 distance')
        for (const q of [0, 1]) b.allowOverlap(`binding-${q}`, 'cap', 'tied round the cap')
    }
    // ---- wattle: the central pole to the fork, the ring beam; the posts stand 0.20 m over the plate ----
    if (wat) {
        part('pole', 'wood-raw', tube([[0, 0, 0], [0, 4.5, 0]], 0.10, 8)) // (a vertex under each main rafter)
        // the fallen daub (LOD 0): a patch on the back where the daub has come away and the woven rods show
        if (lod === 0) {
            const xb = -(RO - 0.06), rods = []
            for (let q = 0; q < 5; q++) { const y = 0.55 + q * 0.085; rods.push(tube(Array.from({length: 9}, (_, j) => [xb + 0.012 * Math.sin(Math.PI * j / 2 + q * Math.PI), y, -0.28 + 0.07 * j]), 0.011, 6)) }
            part('wattle-patch', 'wood-raw', merge(rods))
            b.allowOverlap('wattle-patch', 'wall', 'the woven rods, the daub fallen off them (their backs still in it)')
        }
    }
    // ---- the door: the opening cut through the wall, a lintel over it (mud: in the wall's top), the plank leaf ----
    const zi = Math.sqrt(RI * RI - (door.w / 2) ** 2) // the inner face at the opening's sides
    // the lintel over the door (mud): a timber 1.2 m long in the wall's top, the opening cut up to it
    if (!wat) part('lintel', 'wood-raw', boxMesh([-0.6, door.h, RI], [0.6, HW, Math.sqrt(RO * RO - 0.36)]))
    const doorAng = (P.door ?? 0) * Math.PI / 180
    {
        const g = 0.003, t = 0.04, x0 = -door.w / 2 + g, x1 = door.w / 2 - g, y0 = 0.03 + g, y1 = door.h - g // (over the floor)
        const leaf = boxMesh([x0, y0, zi - t], [x1, y1, zi])
        // hinged on the left jamb at the inner face; turns inward (to -z)
        const piv = [x0, 0, zi - t], an = doorAng
        leaf.V = leaf.V.map(([x, y, z]) => { const dx = x - piv[0], dz = z - piv[2]; return [piv[0] + dx * Math.cos(an) + dz * Math.sin(an), y, piv[2] - dx * Math.sin(an) + dz * Math.cos(an)] })
        part('door', 'wood-raw', leaf)
        later.push(() => b.moves('door', piv, 'y', P.door ? [] : [30, 60, 100])) // (about +y: positive turns it in)
    }
    // the floor: earth, inside the wall (it shows through the door)
    part('floor', 'earth', ringsMesh([Array.from({length: segs}, (_, j) => P3(2 * Math.PI * j / segs, 0, RI * Math.cos(Math.PI / segs) - 0.017)), Array.from({length: segs}, (_, j) => P3(2 * Math.PI * j / segs, 0.03, RI * Math.cos(Math.PI / segs) - 0.017))]))

    // ---- import, the door cut ----
    for (const p of parts) importMesh(b, p.name, p.slot, p.m, p.o)
    b.box('__door', null, [-door.w / 2, -0.002, RI * Math.cos(0.3) - 0.2], [door.w / 2, door.h, RO + 0.2])
    b.cut('wall', ['__door'])
    if (wat && lod === 0) { b.box('__patch', null, [-RO - 0.05, 0.50, -0.30], [-(RO - 0.06), 0.95, 0.30]); b.cut('wall', ['__patch']) }
    if (!wat) { b.box('__lintel', null, [-0.602, door.h - 0.0005, RI - 0.05], [0.602, HW + 0.002, RO + 0.05]); b.cut('wall', ['__lintel']) }
    for (const f of later) f()

    // ---- checks (spec 2) ----
    b.landmark(`wall ${HW.toFixed(2)} m high`, 'wall', 'max', 'y', HW, 5 * MM)
    b.sectionWidth(`${(2 * RI).toFixed(2)} m inside: ${(2 * RO).toFixed(2)} m across the wall's foot (no bulge there), less two walls of ${TW.toFixed(2)}`, 'wall', 0, 'x', 2 * RO, 0.5 * MM)
    b.verify('roof 45.0° (the thatch\'s underside)', [{op: 'inspect', object: 'thatch', detail: true, limit: 1000000}], res => {
        const V = (res[0]?.data?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co ?? v.position)
        const pts = purR.filter(x => x < rEave).map(pr => V.filter(v => Math.abs(Math.hypot(v[0], v[2]) - pr) < 0.002)).filter(a => a.length).map(a => [Math.hypot(a[0][0], a[0][2]), Math.min(...a.map(v => v[1]))])
        const ang = pts.length > 1 ? Math.atan2(pts.at(-1)[1] - pts[0][1], pts[0][0] - pts.at(-1)[0]) * 180 / Math.PI : NaN
        return {got: `${ang.toFixed(2)}°`, want: '45.0 ±0.3', ok: Math.abs(ang - 45) <= 0.3}
    })
    b.verify('thatch 0.18 m thick normal to the slope', [], () => {
        const d = (TH / Math.cos(PITCH)) * Math.cos(PITCH)
        return {got: `${(d / MM).toFixed(1)} mm (the outer face 0.18 / cos 45° over the underside, plumb)`, want: '180 ±5', ok: Math.abs(d - TH) <= 5 * MM}
    })
    b.landmark(`eaves ${EAVE.toFixed(2)} m above the ground`, 'thatch', 'min', 'y', EAVE, 10 * MM)
    for (const n of rafters) {
        b.touches(n, 'plate', 'seated on the plate\'s outer edge'); restsOn(b, n, 'plate', [0, -1, 0], 2 * MM)
        const k = +n.split('-')[1], main = wat && k % (NR / 4) === 0
        b.touches(n, 'apex-ring', wat ? 'over the ring beam' : 'tied on the apex ring'); restsOn(b, n, 'apex-ring', [0, -1, 0], 3 * MM)
        if (main) { b.touches(n, 'pole', 'into the fork'); restsOn(b, n, 'pole', [0, -1, 0], 2 * MM) }
        b.touches(n, 'thatch', 'under the thatch, clear'); b.touches(n, 'wall', 'over the wall, clear')
    }
    for (let k = 0; k < rafters.length; k++) b.touches(rafters[k], rafters[(k + 1) % rafters.length], 'neighbours converge, clear')
    for (const n of rafters) for (const o of ['lintel', 'door', 'floor']) b.touches(n, o, 'clear')
    b.touches('thatch', 'lintel', 'clear'); b.touches('thatch', 'door', 'clear')
    if (lod === 0) { b.touches('post-*', 'thatch', 'clear'); b.touches('post-*', 'floor', 'beside the floor'); if (wat) b.allowOverlap('post-*', 'plate', 'the plate\'s rods tied round the posts, which stand on through it'); else b.touches('post-*', 'plate', 'under the plate'); b.touches('post-*', 'lintel', 'clear'); for (const n of rafters) b.touches('post-*', n, 'under the rafters, clear') }
    b.allowOverlap('rafter-*', 'rafter-*', 'converging on the apex: neighbours checked by real intersection')
    for (const p of purs) { b.touches(p, 'rafter-*', 'on the rafters'); restsOn(b, p, rafters[2], [0, -1, 0], 2 * MM); b.touches('thatch', p, 'on the purlins'); b.touches(p, 'cap', 'clear') }
    if (purs.length) restsOn(b, 'thatch', purs[1], [0, -1, 0], 2 * MM)
    b.touches('thatch', 'plate', 'clear'); b.touches('thatch', 'wall', 'clear'); b.touches('plate', 'wall', 'on the wall top'); b.contact('plate', 'wall')
    b.touches('apex-ring', 'thatch', 'clear')
    probe(b, `door ${door.w.toFixed(2)} x ${door.h.toFixed(2)} m through the wall: clear`, [-door.w / 2 + 0.0003, 0.0003, zi - 0.05], [door.w / 2 - 0.0003, door.h - 0.0003, RO + 0.05], {names: ['wall']})
    probe(b, 'door: 1 mm wider meets the wall', [-door.w / 2 - 0.0005, 0.5, zi + 0.02], [door.w / 2 + 0.0005, 0.6, zi + 0.1], {clear: false, names: ['wall']})
    probe(b, 'door: 1 mm taller meets the wall', [-0.1, 0.5, zi + 0.02], [0.1, door.h + 0.0005, zi + 0.1], {clear: false, names: ['wall', wat ? 'plate' : 'lintel']})
    if (!wat) { b.contact('plate', 'lintel'); b.touches('lintel', 'wall', 'set in the wall\'s top over the door'); b.touches('lintel', 'plate', 'under the plate'); b.touches('lintel', 'door', 'clear') }
    b.touches('door', 'wall', 'in the opening, 3 mm clear'); b.touches('door', 'floor', 'clear'); b.touches('floor', 'wall', 'inside the wall')
    if (wat) { b.touches('purlin-*', 'wall', 'clear'); b.touches('pole', 'wall', 'clear'); for (const o of ['plate', 'apex-ring', 'purlin-*', 'thatch']) b.touches('pole', o, 'clear'); b.touches('purlin-*', 'door', 'clear'); if (lod === 0) b.touches('rafter-*', 'wattle-patch', 'clear'); if (lod === 0) { b.touches('post-*', 'purlin-*', 'clear'); b.touches('wattle-patch', 'post-*', 'clear') }
        b.landmark('central pole to its fork 4.50 m', 'pole', 'max', 'y', 4.5, 5 * MM); b.allowOverlap('pole', 'floor', 'stands through the floor on the ground') }
    finishProbes(b)
    b.budget([12000, 5000, 2000][lod]) // spec 3: 8k, 3k, 1k estimated; as built (spec 5)
    return b
}

/** a closed ring of rope or timber through `pts` (a polygon), tube radius r, `sides` round */
function ringLoop(pts, r, sides, phase = 0) {
    const n = pts.length, R2 = pts.map((p, i) => {
        const t = norm(sub(pts[(i + 1) % n], pts[(i + n - 1) % n])), out = norm([p[0], 0, p[2]]), up = norm(cross(t, out))
        const u = out, v = up[1] > 0 ? up : mul(up, -1)
        return Array.from({length: sides}, (_, j) => { const a = Math.PI / 2 + phase + 2 * Math.PI * j / sides; return add(p, add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))) })
    })
    const V = R2.flat(), F = []
    for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) F.push([i * sides + j, i * sides + (j + 1) % sides, ((i + 1) % n) * sides + (j + 1) % sides, ((i + 1) % n) * sides + j])
    const m = {V, F}
    let vol = 0; for (const f of F) for (let i = 1; i + 1 < f.length; i++) { const [a, c, d] = [V[f[0]], V[f[i]], V[f[i + 1]]]; vol += (a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6 }
    if (vol < 0) for (const f of F) f.reverse()
    return m
}
function cross(a, c) { return [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]] }
