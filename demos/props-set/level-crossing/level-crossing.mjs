/**
 * level-crossing: a 2-lane road over a single track (roads-set.spec.md 1.11), the road along z (40 m: ends at +-20 on
 * the grid), the track along x (24 m of rail-track, its formation RAIL_Y = -0.420 below the road datum, so the top of
 * rail is +0.276). The road is level with the rail top for 0.61 m past the outer rails (INDOT 47-1.0), then falls at a
 * constant grade to y = 0 at its ends, with vertical curves (r 200 m: r 400 does not fit in 20 m) at the breaks; its
 * crown fades out over 6 m toward the crossing and its kerbs and footways come down to the crossing's panels over 3 m.
 * Rubber panels flush with the rail heads, 70 mm flangeways. Half barriers on the nearside of each approach (MUTCD
 * 8D.03: down 1.2 m above the crown, red and white stripes at 406 mm, three lamps), two red 300 mm lamps on black
 * discs (8D.02) and a legend-free St Andrew's cross (8B.03: centre 2.74 m above the road edge) on each mast, 4.57 m or
 * more from the near rail. Variants: passive (crosses only, on posts), double (two tracks at 4.0 m; the road 48 m).
 *
 *     node demos/props-set/run.mjs level-crossing [--variant passive|double]
 */
import {MM} from '../lib.mjs'
import {line, stations, importMesh, barMesh, boxMesh, Mesh, at} from '../roads/mesh.mjs'
import {vertsOf, roadType, carriageway, edgeSections, edgeAlong, along, dashes, dashRuns, touchAll, probe, finishProbes, measureAt, near, endSection,
    roadSectionArea, KERB, FW, FALL, CH, FORMATION, LANE, MARK, fwEnd, RAIL_Y} from '../roads/kit.mjs'
import {railOffset, GAUGE, TRACKS, restsOn} from '../roads/rail.mjs'
import * as railTrack from '../rail-track/rail-track.mjs'

export const meta = {id: 'level-crossing', label: 'Level crossing (half barriers)', ground: false, origin: 'route',
    variants: {passive: {params: {variant: 'passive'}}, double: {params: {variant: 'double'}}},
    poses: [{label: 'barriers down', params: {barrier: 'down'}}]}
meta.variants['fault-boom'] = {params: {barrier: 'down', fault: 'boom'}} // a planted fault: the booms 20° short of down (must fail)

const matchP = (pat, n) => pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : pat === n
export const LC = {flat: 0.61, vc: 200, crownFade: 6.0, kerbFade: 3.0, flangeway: 0.070, boomUp: 88, boomH: 1.20, stripe: 0.406, mastZ: 5.6, mastX: 4.6, crossH: 2.74, lamp: 0.300, disc: 0.600}

export function build(b) {
    const P = b.params, v = P.variant ?? 'active', dbl = v === 'double', lod = b.lod, down = P.barrier === 'down'
    const drive = P.drive === 'left' ? -1 : 1
    const T = roadType(2), E = dbl ? 24 : 20
    const tracks = dbl ? [TRACKS / 2, -TRACKS / 2] : [0]
    const {uc, top: tr} = railOffset(lod)
    const TOR = RAIL_Y + tr // +0.276
    b.place(railTrack, 'T', {move: [0, RAIL_Y, 0], params: {length: 24, double: dbl}})
    // the panels' half width: 0.61 m past the outermost rail's outer head edge
    const outer = Math.max(...tracks) + uc + 0.036
    const t1 = outer + LC.flat
    // the profile: level to t1, a crest curve, a constant grade, a sag curve to y = 0 at E (r = LC.vc on both curves)
    const D = E - t1, r = LC.vc, g = (D - Math.sqrt(D * D - 4 * r * TOR)) / (2 * r), Lv = r * g
    const prof = z => { const s = Math.abs(z) - t1; if (s <= 0) return TOR; if (s < Lv) return TOR - s * s / (2 * r); if (s < D - Lv) return TOR - g * Lv / 2 - g * (s - Lv); const q = D - s; return q * q / (2 * r) }
    const fade = (s, L) => { const t = Math.min(1, Math.max(0, s / L)); return t * t * (3 - 2 * t) }
    const parts = [], marks = []
    const fe = fwEnd(T)
    for (const side of [1, -1]) {
        const route = line([0, side * t1], [0, side], D), tag = side > 0 ? 'n' : 's'
        const z30 = 0.757 + 9.144 // INDOT's 30 ft from the near rail (from the track centre on its near side)
        const st = [...new Set([...stations(0, D, lod === 0 ? 0.5 : lod === 1 ? 1.0 : 2.5), Lv, D - Lv, LC.kerbFade, ...(dbl ? [] : [z30 - t1]), ...stations(0, LC.crownFade, lod === 0 ? 0.5 : 1.5)])].map(s => Math.min(D, Math.max(0, s))).filter((s, i, a) => a.indexOf(s) === i).sort((a, c) => a - c)
        const p = s => prof(t1 + s), c = s => fade(s, LC.crownFade), k = s => fade(s, LC.kerbFade)
        // the carriageway layers: their tops the profile plus the fading crown, their depths as the road's
        for (const L of carriageway(T, 'asphalt', lod)) {
            const sec = fr => { const s = fr.s; return L.poly.map(([u, y]) => { const crownY = (T.W - Math.abs(u)) * FALL; return [u, p(s) + y - crownY + c(s) * crownY] }) }
            const n = `${tag}-${L.name}`
            importMesh(b, n, L.slot, along(sec, route, st)); parts.push(n)
        }
        // the edges: the kerb and footway coming down to the panels' level as they near the crossing
        for (const [sgn, sd] of [[1, 'l'], [-1, 'r']]) {
            const edgeAt = fr => { const s = fr.s, kk = k(s), kt = Math.max(0.003, KERB.up * kk); return {kt, top: w => kt + (w - KERB.w) * FW.fall * kk, chIn: CH * FALL * c(s), fe, dy: p(s)} }
            parts.push(...edgeAlong(b, `${tag}-${sd}-`, route, st, {sgn, off: T.W, edge: {fe}, edgeAt}))
        }
        // the centre line (TSM 1008 dashes, centred in whole modules), on the ramp
        const h = (u, fr) => p(fr.s) + c(fr.s) * (T.W - Math.abs(u)) * FALL
        const m = dashes(b, `mark-${tag}`, route, 0, 0.100, dashRuns(LC.crownFade, D - LC.crownFade, 6.0, 2.0), h, {step: 0.5})
        marks.push(m)
    }
    // the panels: across the corridor (x -6 to 6), on the sleepers' seats, flush with the rail heads; 70 mm flangeways
    const seat = RAIL_Y + (lod >= 2 ? 0.524 - 0.075 * Math.sin(Math.atan(1 / 40)) : 0.514), ySeat = seat // the sleepers' top where the panels bear (LOD 2: the box sleepers)
    const panels = []
    const zs = [...tracks].sort((a, c) => c - a) // from +z down
    const span = [] // [z0, z1, kind]
    // outer panels and the panels between tracks; the inner panel of each track
    let zTop = t1
    for (const tc of zs) {
        span.push(['field', tc + uc + 0.050, zTop]) // from the rail's field side (10 mm off the head) out
        span.push(['inner', tc - GAUGE / 2 + LC.flangeway, tc + GAUGE / 2 - LC.flangeway])
        zTop = tc - uc - 0.050
    }
    span.push(['field', -t1, zTop])
    let kp = 0
    // each panel steps clear of the rails' fastenings below 180 mm over the seat... in world terms: its edge 10 mm off the
    // head above y 0.180, set back to clear the shoulders and clips (135 mm from the rail's centre) below
    const yStep = RAIL_Y + 0.524 + 0.075
    for (const [kind, z0, z1] of span) {
        const lo = Math.min(z0, z1), hi = Math.max(z0, z1)
        const back = (z, tc0) => z // placeholder
        let sec
        if (kind === 'inner') {
            const tc = (lo + hi) / 2, sb = tc + uc - 0.140, sa = tc - uc + 0.140 // inside the gauge-side shoulders
            sec = [[lo, TOR], [hi, TOR], [hi, yStep], [sb, yStep], [sb, ySeat], [sa, ySeat], [sa, yStep], [lo, yStep]]
        } else {
            const railSide = Math.abs(z0) < Math.abs(z1) || (z0 < z1 && kp > 0) ? z0 : z1 // the edge next to a rail
            const sgn = Math.sign((railSide === z0 ? z1 : z0) - railSide)
            // the rail's centre this edge is beside, and the setback past its field-side shoulder
            const rc = railSide - sgn * (0.050 - 0.0), sbk = rc + sgn * (0.140 - 0.050) + sgn * 0.050 - sgn * 0.050
            const set = railSide + sgn * 0.143 // 193 mm from the rail's centre: past the shoulders (135) and the seat, on the sleeper's flat end
            const far = railSide === z0 ? z1 : z0
            // the panel between two tracks is clear of fastenings on both its edges
            const other = kind === 'field' && Math.abs(far) < t1 - 1e-6 ? far - sgn * 0.143 : far
            sec = [[railSide, TOR], [far, TOR], [far, yStep], [other, yStep], [other, ySeat], [set, ySeat], [set, yStep], [railSide, yStep]]
        }
        const n = `panel-${kp++}`
        importMesh(b, n, 'rubber', along(sec.map(([z, y]) => [z, y]), line([-T.C, 0], [1, 0], 2 * T.C), [0, 2 * T.C]))
        panels.push(n)
    }
    // the road's layers give way to the track's ballast where they meet it (the road is built over the bed's shoulders)
    let kc = 0
    for (const n of parts) {
        const B = b._meshes.get(n).bounds()
        if (Math.min(Math.abs(B.min[2]), Math.abs(B.max[2])) > (dbl ? 4.5 : 2.5) && Math.sign(B.min[2]) === Math.sign(B.max[2])) continue
        if (B.min[1] > RAIL_Y + 0.5) continue
        const cut = `__bal-${kc++}`
        b.run({op: 'duplicate', object: 'T/ballast', name: cut}); b.run({op: 'boolean', object: n, with: cut, operation: 'DIFFERENCE'})
    }
    // the equipment: a mast on the nearside footway of each approach; its lights face the approach, its boom turns in
    // a plane 0.40 m in front of the mast (clear of the lights and the cross) about an arm from the mast
    const yRoad = z => prof(z) // the road edge (channel line) at z
    const masts = []
    for (const side of [1, -1]) {
        // the approach from z = side * E toward the track; traffic heading -side * z keeps right: its nearside is x of
        // sign side (right-hand traffic), -side with drive 'left'
        const tag = side > 0 ? 'n' : 's', fz = side // the front faces the approaching traffic: +side in z
        const xs = drive * side * LC.mastX, zm = side * (LC.mastZ + (dbl ? TRACKS / 2 : 0))
        const y0 = yRoad(zm) + KERB.up + (LC.mastX - T.W - KERB.w) * FW.fall // the footway's top at the mast
        const H = v === 'passive' ? 3.4 : 3.6
        importMesh(b, `plinth-${tag}`, 'concrete', boxMesh([xs - 0.25, y0 - 0.35, zm - 0.25], [xs + 0.25, y0 + 0.05, zm + 0.25]))
        b.cyl(`mast-${tag}`, 'steel-galv', [xs, y0 + 0.05 - 0.05, zm], 0.057, H + 0.05, {segments: [24, 12, 8][lod]})
        const m = {tag, xs, zm, y0, side}
        masts.push(m)
        // the St Andrew's cross: two white blades 1.20 x 0.23 with a red border, crossed, centre 2.74 above the road
        const yc = yRoad(zm) + LC.crossH, cz = zm + fz * 0.070
        const cr = new Mesh(), cw = new Mesh()
        for (const [k, a] of [[0, Math.PI / 4], [1, -Math.PI / 4]]) {
            const dz = cz + fz * (0.005 + k * 0.012), dx = Math.cos(a) * 0.60, dy = Math.sin(a) * 0.60
            cr.merge(barMesh([xs - dx, yc - dy, dz], [xs + dx, yc + dy, dz], 0.010, 0.23)) // 10 mm thick (along z), 230 wide
            if (k === 1) cw.merge(barMesh([xs - dx * 0.93, yc - dy * 0.93, dz + fz * 0.0075], [xs + dx * 0.93, yc + dy * 0.93, dz + fz * 0.0075], 0.005, 0.15))
            else { // the back blade's face, in two halves either side of the front blade
                for (const [f0, f1] of [[-0.93, -0.16], [0.16, 0.93]]) cw.merge(barMesh([xs + dx * f0, yc + dy * f0, dz + fz * 0.0075], [xs + dx * f1, yc + dy * f1, dz + fz * 0.0075], 0.005, 0.15))
            }
        }
        importMesh(b, `cross-${tag}`, 'paint-red', cr); importMesh(b, `cross-face-${tag}`, 'paint-white', cw)
        importMesh(b, `cross-clamp-${tag}`, 'steel-dark', boxMesh([xs - 0.06, yc - 0.06, zm + fz * 0.0], [xs + 0.06, yc + 0.06, cz]).transform(p => [p[0], p[1], p[2]]))
        b.landmark(`cross ${tag}: centre ${LC.crossH} m above the road edge`, `cross-${tag}`, 'centre', 'y', yc, 1 * MM)
        b.verify(`mast ${tag}: ${(Math.abs(zm) - (Math.max(...tracks) + uc)).toFixed(2)} m from the near rail (>= 4.57)`, [], () => ({got: (Math.abs(zm) - Math.max(...tracks) - uc).toFixed(3), want: '>= 4.570', ok: Math.abs(zm) - Math.max(...tracks) - uc >= 4.57}))
        if (v === 'passive') continue
        // two red lamps, 300 mm, side by side on black discs of 600, facing the approach, with hoods (LOD 0)
        const yl = yRoad(zm) + 1.80, dz0 = zm + fz * 0.070
        importMesh(b, `lamp-arm-${tag}`, 'steel-dark', boxMesh([xs - 0.64, yl - 0.04, Math.min(zm, dz0)], [xs + 0.64, yl + 0.04, Math.max(zm, dz0)]))
        for (const [s2, q] of [[-1, 'b'], [1, 'a']]) {
            const xl = xs + s2 * 0.34, zlo = z => Math.min(z, z + fz * 0) // the cylinders run along z from their low end
            const d0 = dz0, d1 = dz0 + fz * 0.020, l1 = d1 + fz * 0.060
            b.cyl(`disc-${tag}${q}`, 'steel-dark', [xl, yl, Math.min(d0, d1)], LC.disc / 2, 0.020, {axis: 'z', segments: [32, 16, 8][lod]})
            b.cyl(`lamp-${tag}${q}`, 'led-red', [xl, yl, Math.min(d1, l1)], LC.lamp / 2, 0.060, {axis: 'z', segments: [32, 16, 8][lod]})
            if (lod === 0) importMesh(b, `hood-${tag}${q}`, 'steel-dark', boxMesh([xl - 0.17, yl + 0.152, Math.min(d1, d1 + fz * 0.22)], [xl + 0.17, yl + 0.172, Math.max(d1, d1 + fz * 0.22)]))
        }
        b.landmark(`lamp ${tag}a: Ø 300`, `lamp-${tag}a`, 'size', 'y', LC.lamp, 1 * MM)
        // the boom: in the plane z = zm + 0.40 (toward the approach), from its pivot at the mast's x out to 0.5 m past the
        // centre line; 406 mm bands, red and white; three red lamps on it; turning 88° up about z
        const crown = yRoad(zm) + T.W * FALL * fade(Math.abs(zm) - t1, LC.crownFade)
        // the pivot 0.80 m road-ward of the mast, so the boom stands up beside the lamps and the cross, not in front of
        // them (chosen); an L-shaped arm from the mast carries it
        const px = xs - Math.sign(xs) * 0.80
        const yb = crown + LC.boomH, zb = zm + fz * 0.40, pivot = [px, yb, zb]
        const xEnd = -drive * side * 0.5, len = Math.abs(xEnd - px), dir = Math.sign(xEnd - px)
        importMesh(b, `boom-arm-${tag}`, 'steel-dark', boxMesh([Math.min(xs, px) - 0.04, yb - 0.05, Math.min(zm + fz * 0.06, zm + fz * 0.14)], [Math.max(xs, px) + 0.04, yb + 0.05, Math.max(zm + fz * 0.06, zm + fz * 0.14)]))
        importMesh(b, `boom-arm2-${tag}`, 'steel-dark', boxMesh([px - 0.04, yb - 0.05, Math.min(zm + fz * 0.10, zb - fz * 0.052)], [px + 0.04, yb + 0.05, Math.max(zm + fz * 0.10, zb - fz * 0.052)]))
        b.allowOverlap(`boom-arm2-${tag}`, `boom-arm-${tag}`, 'the arm\'s two limbs are welded')
        const bw = 0.08, bh = 0.10, nB = Math.ceil((len - 0.10) / LC.stripe), white = new Mesh(), red = new Mesh()
        for (let i = 0; i < nB; i++) {
            const a = px + dir * (0.10 + i * LC.stripe), c2 = px + dir * Math.min(len, 0.10 + (i + 1) * LC.stripe)
            ;(i % 2 ? white : red).merge(boxMesh([Math.min(a, c2), yb - bh / 2, zb - bw / 2], [Math.max(a, c2), yb + bh / 2, zb + bw / 2]))
        }
        const nw = importMesh(b, `boom-${tag}`, 'paint-white', white), nr = importMesh(b, `boom-red-${tag}`, 'paint-red', red)
        const hub = importMesh(b, `hub-${tag}`, 'steel-dark', boxMesh([px - 0.10, yb - 0.10, zb - bw / 2], [px + 0.10, yb + 0.10, zb + bw / 2]))
        const bl = []
        if (lod < 2) for (let i = 0; i < 3; i++) { const xl = px + dir * (0.10 + (len - 0.10) * (0.3 + 0.3 * i)); bl.push(b.cyl(`boom-lamp-${tag}${i}`, 'led-red', [xl, yb + bh / 2, zb], 0.05, 0.05, {segments: [16, 8][lod]})) }
        // the moving parts: the white bands carry the red bands, the hub and the lamps
        const upA = dir * LC.boomUp
        b.moves(hub, pivot, 'z', down ? [0, upA / 3, 2 * upA / 3, upA] : [0, -upA / 3, -2 * upA / 3, -upA])
        for (const n of [nw, nr, ...bl]) b.attach(n, hub)
        if (!down) for (const n of [nw, nr, hub, ...bl]) b.run({op: 'transform', object: n, angle: upA * Math.PI / 180, axis: 'z', pivot})
        if (down && b.params.fault === 'boom') for (const n of [nw, nr, hub, ...bl]) b.run({op: 'transform', object: n, angle: dir * 20 * Math.PI / 180, axis: 'z', pivot})
        m.boom = {nw, nr, hub, pivot, dir, yb, crown, len}
        b.touches(`boom-${tag}`, `boom-red-${tag}`, 'the bands are one boom'); b.touches(`boom-${tag}`, `hub-${tag}`, 'the boom in its hub'); b.touches(`boom-red-${tag}`, `hub-${tag}`, 'the boom in its hub')
        for (const n of bl) { b.touches(n, `boom-${tag}`, 'lamps on the boom'); b.touches(n, `boom-red-${tag}`, 'lamps on the boom') }
    }
    b.allowOverlap('mast-*', 'plinth-*', 'the masts are set into their plinths (grouted)')
    for (const pre of ['plinth-', 'mast-']) for (const q of ['n-', 's-']) b.allowOverlap(`${pre}*`, `${q}*`, 'the plinths are cast into the footway, the masts stand in them')
    b.allowOverlap('cross-*', 'cross-*', 'the blades are bolted face to face, their white faces laid on them')
    for (const x of ['cross-clamp-*', 'lamp-arm-*', 'boom-arm-*']) b.allowOverlap(x, 'mast-*', 'clamped round the mast')
    b.allowOverlap('cross-clamp-*', 'cross-*', 'the clamp holds the blades')
    for (const t of ['n', 's']) { b.touches(`mast-${t}`, `cross-${t}`, 'the cross stands in front of its mast on the clamp'); b.touches(`mast-${t}`, `cross-face-${t}`, 'the cross stands in front of its mast') }
    b.touches('mast-*', 'hood-*', 'the hoods clear the mast')
    for (const t of ['na', 'nb', 'sa', 'sb']) { b.touches(`mast-${t[0]}`, `disc-${t}`, 'the discs clear the mast'); b.touches(`mast-${t[0]}`, `lamp-${t}`, 'the lamps clear the mast') }
    const allowed = (a, c) => b.checks.allowOverlap.some(p => !p.touch && ((matchP(p.a, a) && matchP(p.b, c)) || (matchP(p.a, c) && matchP(p.b, a))))
    touchAll(b, 'pavement layers, kerbs, units, panels and fittings laid against each other', [...b._meshes.keys()],
        (a, c) => ((a.startsWith('mark') || c.startsWith('mark')) && [a, c].some(x => x.endsWith('-surface'))) || allowed(a, c) || [a, c].some(x => x.startsWith('T/')))
    for (const m of marks) b.allowOverlap(m, `${m.endsWith('n') ? 'n' : 's'}-surface`, 'markings laid 1.5 mm into the surface')
    for (const pn of panels) { restsOn(b, pn, 'T/sleepers'); b.touches(pn, 'T/*', 'panels on the sleepers, beside the rails and their fastenings') }
    for (const n of parts.filter(n => b._meshes.has(n))) b.touches(n, 'T/*', 'the road is built over the bed\'s shoulders')
    // checks (spec 2): panels flush, INDOT at 30 ft, the ends at y = 0, flangeways, booms, the car and the train
    for (const pn of panels) b.landmark(`${pn}: flush with the rail top (+0.276)`, pn, 'max', 'y', TOR, 1 * MM)
    b.landmark('panels 0.61 m past the outer rail\'s head (z)', panels[0], 'max', 'z', t1, 1 * MM)
    for (const [tag, z] of [['n', E], ['s', -E]]) {
        measureAt(b, `road at its ${tag} end`, [...(lod < 2 ? [{label: 'channel line y = 0 (the channel\'s top at the kerb face)', object: `${tag}-l-ch`, where: q => near(q[2], z, 0.5 * MM) && near(Math.abs(q[0]), T.W, 0.5 * MM), what: 'max', want: 0, tol: 0.5 * MM}] : []),
            {label: 'kerb top +0.125', object: `${tag}-l-kerb`, where: q => near(q[2], z, 0.5 * MM), what: 'max', want: KERB.up}])
        endSection(b, `end section at z = ${z}`, 'z', z, z > 0 ? -1 : 1, [-0.6, -T.C - 0.01], [0.5, T.C + 0.01], roadSectionArea(T), parts.filter(n => n.startsWith(tag)))
    }
    if (!dbl) measureAt(b, 'INDOT: the road 30 ft from the near rail, against the rail top (-0.152 to +0.076)', [{label: 'crown at 9.90 m (north)', object: 'n-surface', where: q => near(q[2], 0.757 + 9.144, 2 * MM), what: 'max', want: TOR - 0.038, tol: 0.114}])
    for (const tc of tracks) for (const sg of [1, -1]) {
        const g0 = tc + sg * GAUGE / 2, z0 = g0 - sg * LC.flangeway + sg * 0.5 * MM, z1 = g0 - sg * 0.5 * MM
        probe(b, `flangeway 70 mm inside the rail at ${(tc + sg * uc).toFixed(3)}: clear across the road`, [-T.C, TOR - 0.040, Math.min(z0, z1)], [T.C, TOR + 0.002, Math.max(z0, z1)])
    }
    // the train (GC kinematic) along the track through the crossing, booms up or down
    for (const tc of tracks) probe(b, `the train's body along the track at z ${tc}`, [-12, TOR + 0.10, tc - 1.575], [12, TOR + 4.70, tc + 1.575])
    // a car (4.90 x 1.84 x 1.45, 0.15 over the road at the hump) on each approach lane: blocked by a boom that is down
    if (v !== 'passive') for (const m of masts) {
        const x0 = m.xs > 0 ? 0.4 : -0.4 - 1.84, zFrom = m.zm > 0 ? E : -E
        probe(b, `a car on the ${m.tag} approach ${down ? 'is stopped by the boom' : 'passes (boom up)'}`, [x0, TOR + 0.15, Math.min(zFrom, 0)], [x0 + 1.84, TOR + 0.15 + 1.45, Math.max(zFrom, 0)], {clear: !down, names: n => !n.startsWith('mark')})
        if (down) b.landmark(`boom ${m.tag}: 1.20 over the crown`, m.boom.hub, 'centre', 'y', m.boom.crown + LC.boomH, 1 * MM)
        // the boom's attitude from its far end: up, its top at 88° (the spec's "within 2° of vertical"); down, level.
        // (Its bounds: the parts are turned by transforms, which inspect's vertices do not include.)
        const B = m.boom, lastRed = (Math.ceil((B.len - 0.10) / LC.stripe) - 1) % 2 === 0, tip = lastRed ? B.nr : B.nw
        if (down) {
            b.landmark(`boom ${m.tag}: down, level (its height 100 mm)`, tip, 'size', 'y', 0.10, 0.5 * MM)
            b.verify(`boom ${m.tag}: bands of ${LC.stripe * 1000} mm`, [{op: 'inspect', object: B.nr, detail: true, limit: 1e6}], ([rd]) => {
                const xs = [...new Set(vertsOf(rd).map(q => Math.round(Math.abs(q[0] - B.pivot[0]) * 1e4) / 1e4))].sort((x, y) => x - y)
                const w = xs.slice(1).map((x, i) => x - xs[i]).filter(d => d > 0.05)
                const full = w.slice(0, -1) // the band at the boom's end is cut to its length
                return {got: full.map(d => (d * 1000).toFixed(1)).join(', ') + ' mm', want: '406 ±0.5 (red bands and the white gaps between)', ok: full.length > 1 && full.every(d => Math.abs(d - LC.stripe) < 0.5 * MM)}
            })
        } else b.landmark(`boom ${m.tag}: up at 88° (within 2° of vertical): its tip's top`, tip, 'max', 'y', B.yb + B.len * Math.sin(LC.boomUp * Math.PI / 180) + 0.05 * Math.cos(LC.boomUp * Math.PI / 180), 1 * MM)
    }
    finishProbes(b)
    b.budget(([90000, 40000, 12000][lod]) * (dbl ? 1.5 : 1))
    return b
}
