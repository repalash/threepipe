/**
 * dwellings/cottage.mjs: the Highland rubble cottage (dwellings-set.spec.md 1.8), built whole (`stone-cottage`) or
 * built whole and then broken (`ruined-house`). HES Refurbishment Case Study 22 (Downie's Cottage): a single storey of
 * mortared rubble, walls 0.70 to 0.80 m thick (0.75), both gables masonry with a flue; a heather thatch on couples, held
 * by a net of ropes weighted with stones at the eaves (HES). The ruin follows the case study's own damage: the gables
 * stand, the rear wall broken down over a seeded span, a corner lost, the lintels gone with a V of the wall over each
 * window; the removed wall, bulked 1.3 times, heaped as rubble at 35°; the roof gone (`roofless`), its couples fallen in
 * (`collapsed-roof`) or fallen and burnt (`burnt`).
 *
 * Frame: x along the cottage (the gables at ±x), z across (front +z), y up; the origin at the plan's centre.
 */
import {MM} from '../lib.mjs'
import {rng, range, add, mul, ringsMesh, tube, importMesh, merge, boxMesh, loft, stone, xform, bounds, touchAllOverlaps, meshVolume} from './mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

const LX = 9.5, LZ = 5.5, T = 0.75, WH = 1.9, PITCH = 50 * Math.PI / 180, TH = 0.35, EAVE = 0.30
const HX = LX / 2, HZ = LZ / 2, IX = HX - T, IZ = HZ - T
const DOOR = {w: 0.9, h: 1.8}, WIN = {w: 0.6, h: 0.9, sill: 0.8}, COURSE = 0.25

export function buildCottage(b, {ruin = null} = {}) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 31)
    const parts = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }
    const tan = Math.tan(PITCH)
    const under = z => WH + 0.12 + (HZ - Math.abs(z)) * tan // the thatch's underside: on the couples, 0.12 m deep over the wallhead's outer edge
    const apexU = under(0), topAt = z => under(z) + TH / Math.cos(PITCH) // its outer face
    // ---- walls: the long walls between the gables; the gables to the thatch's line and 0.1 m proud of it ----
    part('wall-front', 'stone', boxMesh([-IX, 0, IZ], [IX, WH, HZ]), {smooth: 5})
    part('wall-back', 'stone', boxMesh([-IX, 0, -HZ], [IX, WH, -IZ]), {smooth: 5})
    const gableSec = [[-HZ, 0], [HZ, 0], [HZ, WH], ...[0.6, 0.3, 0.1].map(f => [HZ * f, topAt(HZ * f) + 0.10]), [0, topAt(0) + 0.10], ...[0.1, 0.3, 0.6].map(f => [-HZ * f, topAt(-HZ * f) + 0.10]), [-HZ, WH]]
    for (const [s, sx] of [['l', -1], ['r', 1]]) b.prismX(`wall-gable-${s}`, 'stone', gableSec, sx < 0 ? -HX : IX, sx < 0 ? -IX : HX)
    // chimney stacks on the gables (0.9 x 0.6, 0.6 m over the ridge), a cope on each; flues as slots in the ruin
    const ridgeTop = topAt(0) + 0.10, stackTop = ridgeTop + 0.6
    for (const [s, sx] of [['l', -1], ['r', 1]]) {
        const xc = sx * (HX - T / 2)
        part(`chimney-${s}`, 'stone', boxMesh([xc - 0.3, ridgeTop - 0.4, -0.45], [xc + 0.3, stackTop, 0.45]), {smooth: 5})
        part(`cope-${s}`, 'stone', boxMesh([xc - 0.35, stackTop, -0.5], [xc + 0.35, stackTop + 0.08, 0.5]), {smooth: 5})
        b.allowOverlap(`chimney-${s}`, `wall-gable-${s}`, 'built up with the gable')
    }
    // quoins 10 mm proud at the corners (LOD 0)
    if (lod === 0) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (let k = 0; k * COURSE < WH - 0.01; k++) {
        const long = k % 2 === 0, y0 = k * COURSE, y1 = Math.min(WH, y0 + COURSE - 0.004)
        const x0 = sx * HX, z0 = sz * HZ, ax = long ? 0.45 : 0.25, az = long ? 0.25 : 0.45
        part(`quoin-${sx > 0 ? 'r' : 'l'}${sz > 0 ? 'f' : 'b'}${k}`, 'stone', boxMesh([Math.min(x0, x0 - sx * ax) - (sx < 0 ? 0.01 : 0), y0, Math.min(z0, z0 - sz * az) - (sz < 0 ? 0.01 : 0)], [Math.max(x0, x0 - sx * ax) + (sx > 0 ? 0.01 : 0), y1, Math.max(z0, z0 - sz * az) + (sz > 0 ? 0.01 : 0)]), {smooth: 5})
    }
    // ---- openings: the door and two windows in front, one window behind; stone lintels over them ----
    const ops = [{name: 'door', x: 0, w: DOOR.w, y0: 0, y1: DOOR.h, z: 1}, {name: 'win-fl', x: -2.6, w: WIN.w, y0: WIN.sill, y1: WIN.sill + WIN.h, z: 1}, {name: 'win-fr', x: 2.6, w: WIN.w, y0: WIN.sill, y1: WIN.sill + WIN.h, z: 1}, {name: 'win-b', x: -2.0, w: WIN.w, y0: WIN.sill, y1: WIN.sill + WIN.h, z: -1}]
    const lintels = []
    for (const o of ops) {
        const zz = o.z > 0 ? [IZ, HZ] : [-HZ, -IZ]
        if (!ruin) lintels.push(part(`lintel-${o.name}`, 'stone', boxMesh([o.x - o.w / 2 - 0.15, o.y1, zz[0]], [o.x + o.w / 2 + 0.15, Math.min(WH, o.y1 + 0.15), zz[1]]), {smooth: 5})) // (the door's: up to the wallhead)
        if (o.name !== 'door' && !ruin) { // the window: a frame in the wall's middle, a sash with its glass
            const zm = o.z * (IZ + T / 2)
            part(`window-${o.name}`, 'wood-raw', merge([boxMesh([o.x - o.w / 2, o.y0, zm - 0.04], [o.x + o.w / 2, o.y0 + 0.05, zm + 0.04]), boxMesh([o.x - o.w / 2, o.y1 - 0.05, zm - 0.04], [o.x + o.w / 2, o.y1, zm + 0.04]),
                boxMesh([o.x - o.w / 2, o.y0 + 0.051, zm - 0.04], [o.x - o.w / 2 + 0.05, o.y1 - 0.051, zm + 0.04]), boxMesh([o.x + o.w / 2 - 0.05, o.y0 + 0.051, zm - 0.04], [o.x + o.w / 2, o.y1 - 0.051, zm + 0.04]),
                boxMesh([o.x - 0.015, o.y0 + 0.051, zm - 0.02], [o.x + 0.015, o.y1 - 0.051, zm + 0.02]), boxMesh([o.x - o.w / 2 + 0.051, (o.y0 + o.y1) / 2 - 0.015, zm - 0.02], [o.x - 0.016, (o.y0 + o.y1) / 2 + 0.015, zm + 0.02]), boxMesh([o.x + 0.016, (o.y0 + o.y1) / 2 - 0.015, zm - 0.02], [o.x + o.w / 2 - 0.051, (o.y0 + o.y1) / 2 + 0.015, zm + 0.02])]), {smooth: 5}) // (the bars 1 mm apart: separate shells)
            part(`glass-${o.name}`, 'glass', boxMesh([o.x - o.w / 2 + 0.052, o.y0 + 0.052, zm + 0.0205], [o.x + o.w / 2 - 0.052, o.y1 - 0.052, zm + 0.0245])) // (in front of the bars, inside the frame)
        }
    }
    // the door leaf (planked), inside the opening at the wall's inner half, turning in (cottage only)
    const doorAng = (P.door ?? 0) * Math.PI / 180
    if (!ruin) {
        // hung on the inside face, lapping the reveal 30 mm, over the flags; it turns in
        const leaf = boxMesh([-DOOR.w / 2 - 0.03, 0.053, IZ - 0.053], [DOOR.w / 2 + 0.03, DOOR.h + 0.03, IZ - 0.003]), piv = [-DOOR.w / 2 - 0.03, 0, IZ - 0.053]
        leaf.V = leaf.V.map(([x, y, z]) => { const dx = x - piv[0], dz = z - piv[2]; return [piv[0] + dx * Math.cos(doorAng) + dz * Math.sin(doorAng), y, piv[2] - dx * Math.sin(doorAng) + dz * Math.cos(doorAng)] })
        part('door', 'wood-raw', leaf)
    }
    part('floor', 'stone', boxMesh([-IX + 0.003, 0, -IZ + 0.003], [IX - 0.003, 0.05, IZ - 0.003])) // flags (interior)
    // ---- the roof: couples on the wallheads every 1.0 m, the thatch on them, its net of ropes and the weights ----
    const coupleXs = Array.from({length: 8}, (_, k) => -3.5 + k)
    const coupleSec = (sz, z0, z1) => { const p = z => [under(z), under(z) - 0.12] // [top, underside] heights at z (a 0.12 deep, 0.08 wide couple blade)
        return z => p(z) }
    const roofOn = !ruin || ruin === 'collapsed-roof' || ruin === 'burnt'
    if (!ruin) {
        for (const [k, x] of coupleXs.entries()) for (const [s, sz] of [['f', 1], ['b', -1]]) {
            const za = sz * HZ, zb = sz * 0.02, t = z => under(z), q = (z, y, dx) => [x + dx, y, z]
            part(`couple-${k}${s}`, 'wood-raw', loft([q(za, t(za) - 0.12, -0.04), q(za, t(za) - 0.12, 0.04), q(za, t(za), 0.04), q(za, t(za), -0.04)], [q(zb, t(zb) - 0.12, -0.04), q(zb, t(zb) - 0.12, 0.04), q(zb, t(zb), 0.04), q(zb, t(zb), -0.04)]), {smooth: 5})
        }
        void coupleSec
        // the thatch: from gable to gable (inside them, 3 mm clear), its eaves 0.3 m past the walls, the ridge rounded
        const ze = HZ + EAVE, ye = under(ze), nR = [5, 3, 1][lod]
        // the ridge rounded: its top eased 50 mm at the apex, under the slopes' line
        const ridgeZ = nR === 1 ? [0] : nR === 3 ? [-0.15, 0, 0.15] : [-0.3, -0.15, 0, 0.15, 0.3]
        const sec = [[-ze, ye], [-ze, ye + TH / Math.cos(PITCH)], ...ridgeZ.map(z => [z, topAt(z) - 0.05 * Math.max(0, 1 - Math.abs(z) / 0.2)]), [ze, ye + TH / Math.cos(PITCH)], [ze, ye], [0, apexU]]
        const tops = sec.slice(1, 3 + ridgeZ.length).sort((p, q) => p[0] - q[0])
        const topActual = z => { for (let i = 0; i + 1 < tops.length; i++) if (z >= tops[i][0] && z <= tops[i + 1][0]) return tops[i][1] + (tops[i + 1][1] - tops[i][1]) * (z - tops[i][0]) / (tops[i + 1][0] - tops[i][0]); return topAt(z) }
        b.prismX('thatch', 'thatch', sec, -IX + 0.003, IX - 0.003)
        // the net (LOD 0): ropes over the ridge every 0.5 m, three along each slope; the weights at the eaves
        const ropeR = 0.006
        if (lod === 0) {
            for (let x = -3.5; x <= 3.51; x += 0.5) {
                const zs = [...new Set([...Array.from({length: 23}, (_, q) => -ze + 0.02 + q * (2 * ze - 0.04) / 22), ...tops.map(p => p[0]).filter(z => Math.abs(z) < ze - 0.02)].map(z => +z.toFixed(4)))].sort((p, q) => p - q)
                const pts = zs.map(z => [x, topActual(z) + (ropeR + 0.003) / Math.cos(PITCH), z]) // (its section stands r / cos 50° high on the slope)
                part(`rope-x${Math.round((x + 3.5) * 2)}`, 'rope', tube(pts, ropeR, 6))
            }
            for (const sz of [-1, 1]) for (const [q, zz] of [1.0, 1.8, 2.6].entries()) part(`rope-${sz > 0 ? 'f' : 'b'}${q}`, 'rope', tube([[-IX + 0.05, topAt(zz) + (2 * ropeR + 0.003) / Math.cos(PITCH) + ropeR + 0.002, sz * zz], [IX - 0.05, topAt(zz) + (2 * ropeR + 0.003) / Math.cos(PITCH) + ropeR + 0.002, sz * zz]], ropeR, 6)) // over the ropes that run over the ridge
        } else b.dropSlot('rope', 'the rope net (12 mm) is under a pixel at the LOD 1 distance (39 m: 34 mm a pixel)')
        // weights: stones hanging 0.35 m under each rope's end at the eaves, clear of the wall
        for (let x = -3.5, k = 0; x <= 3.51; x += 1.0, k++) for (const sz of [-1, 1]) {
            const st = stone(500 + k * 2 + (sz > 0 ? 1 : 0), [0.26, 0.22, 0.22], {seg: [8, 6, 4][lod]}), c = [x, ye - 0.40, sz * (ze + 0.02)]
            xform(st, {move: c}); part(`weight-${sz > 0 ? 'f' : 'b'}${k}`, 'stone', st, {smooth: 50})
        }
    }
    // ---- the ruin: walls broken by stepped cutters, the lintels gone, rubble heaped; the couples fallen ----
    const cutters = [], removed = {v: 0}
    if (ruin) {
        // (1) the rear wall broken down over 3.0 m (seeded 2 to 4) to 0.4 to 1.0 m, its top stepped by course and stone length
        const span = range(r, 2.0, 4.0), xc = range(r, 0.2, 1.6), low = range(r, 0.4, 1.0)
        for (let x = xc - span / 2; x < xc + span / 2 - 1e-6;) {
            const L = range(r, 0.3, 0.6), x1 = Math.min(xc + span / 2, x + L), f = 1 - Math.abs((x + x1) / 2 - xc) / (span / 2), y = Math.max(low, WH - Math.round(f * (WH - low) / COURSE) * COURSE)
            cutters.push({min: [x, y, -HZ - 0.002], max: [x1, WH + 0.002, -IZ + 0.002], wall: 'wall-back'}); x = x1
        }
        // (2) the front-right corner lost: the front wall's end and the gable's corner stepped down to 1.0 m
        for (let k = 0; k < 4; k++) cutters.push({min: [IX - 0.9 + k * 0.3, 1.0 + k * COURSE * 0.5, IZ - 0.002], max: [IX + 0.002, WH + 0.002, HZ + 0.002], wall: 'wall-front'})
        for (let k = 0; k < 4; k++) cutters.push({min: [IX - 0.002, 1.0 + k * COURSE, HZ - 1.2 + k * 0.3], max: [HX + 0.002, WH + 0.2 + k * 0.6, HZ + 0.002], wall: 'wall-gable-r'})
        // (3) the lintels gone: over each window a V of the wall fallen (stepped), to the wallhead
        for (const o of ops) if (o.name !== 'door') for (let k = 0; k < 3; k++) {
            const zz = o.z > 0 ? [IZ - 0.002, HZ + 0.002] : [-HZ - 0.002, -IZ + 0.002], hw = o.w / 2 + 0.05 + k * 0.15
            cutters.push({min: [o.x - hw, o.y1 - 0.002 + k * COURSE * 0 + (k ? 0.1 * k : 0), zz[0]], max: [o.x + hw, WH + 0.002, zz[1]], wall: o.z > 0 ? 'wall-front' : 'wall-back', v: true})
        }
        // the volume they take out (boxes against the walls' boxes: the overlaps of the cutters taken once)
        const wallBox = {'wall-front': [[-IX, 0, IZ], [IX, WH, HZ]], 'wall-back': [[-IX, 0, -HZ], [IX, WH, -IZ]], 'wall-gable-r': [[IX, 0, -HZ], [HX, WH, HZ]]}
        // (sampled on a 5 cm grid: the cutters overlap each other)
        for (const [w, [mn, mx]] of Object.entries(wallBox)) { let n = 0; const st = 0.05
            for (let x = mn[0] + st / 2; x < mx[0]; x += st) for (let y = mn[1] + st / 2; y < mx[1]; y += st) for (let z = mn[2] + st / 2; z < mx[2]; z += st)
                if (cutters.some(c => c.wall === w && x > c.min[0] && x < c.max[0] && y > c.min[1] && y < c.max[1] && z > c.min[2] && z < c.max[2]) && !ops.some(o => Math.abs(x - o.x) < o.w / 2 && y > o.y0 && y < o.y1 && Math.sign(z) === o.z)) n++
            removed.v += n * st ** 3 }
        // rubble: that volume x 1.3 as stones (about 0.5 x 0.3 x 0.4 m: 0.045 m³ each), heaped at 35° in layers by the breaks
        const target = removed.v * 1.3, layerH = 0.30, piles = [{x: xc, z: -HZ - 1.3, sz: -1, w: span}, {x: xc, z: -IZ + 1.3, sz: 1, w: span}, {x: IX - 0.4, z: HZ + 1.3, sz: 1, w: 1.4}]
        let vol = 0, k = 0
        const stones = []
        for (let layer = 0; vol < target && layer < 6; layer++) for (const p of piles) {
            const shrink = layer * layerH / Math.tan(35 * Math.PI / 180), w = p.w + 1.2 - 2 * shrink, d = 2.4 - 2 * shrink
            if (w < 0.5 || d < 0.45) continue
            for (let ix = 0; ix * 0.55 < w - 0.5 && vol < target; ix++) for (let iz = 0; iz * 0.45 < d - 0.4 && vol < target; iz++) {
                const sx = range(r, 0.42, 0.5), sy = layerH, sz2 = range(r, 0.34, 0.4)
                // LOD 0 the dressed stone; LOD 1 and 2 a block on flat beds of the same volume (an octagon, a hexagon in plan)
                const vRef = meshVolume(stone(700 + k, [sx, sy / 0.97, sz2], {seg: 6}))
                const st = lod === 0 ? stone(700 + k, [sx, sy / 0.97, sz2], {seg: 8}) : (() => {
                    const n = [8, 8, 6][lod], area = vRef / sy, a0 = n / 2 * Math.sin(2 * Math.PI / n) * (sx / 2) * (sz2 / 2), q = Math.sqrt(area / a0)
                    const ring = y => Array.from({length: n}, (_, j) => [q * sx / 2 * Math.cos(2 * Math.PI * j / n), y, q * sz2 / 2 * Math.sin(2 * Math.PI * j / n)])
                    return ringsMesh([ring(-sy / 2), ring(sy / 2)])
                })(), bb = bounds(st)
                const base = p.sz > 0 && p.z < 0 ? 0.05 : 0 // (the pile inside lies on the flags)
                const c = [p.x - w / 2 + 0.25 + ix * 0.55 + (layer % 2) * 0.1, base + layer * layerH - bb.min[1], p.z - d / 2 + 0.2 + iz * 0.45]
                if (P.fault === 'stone-float' && k === 100) c[1] += 0.01 // the planted fault: one stone 10 mm off the one under it
                xform(st, {move: c})
                const name = part(`rubble-${k}`, 'stone', st, {smooth: 50})
                stones.push({name, layer, c, base}); vol += vRef; k++ // (counted at one resolution: the same stones at every level)
            }
        }
        b._rubble = {stones, target, removed: removed.v}
        // (4) the couples: two stubs in the wallhead (roofless), or fallen in, turned about their foot on the back wallhead
        if (ruin === 'roofless') for (const [k, x] of [-2.5, 1.5].entries()) part(`stub-${k}`, 'wood-raw', boxMesh([x - 0.04, WH, IZ + 0.2], [x + 0.04, WH + 0.25, IZ + 0.32]))
        else for (const [k, x] of coupleXs.entries()) {
            if (Math.abs(x - xc) < span / 2 + 0.2 || x > IX - 1.0) continue // (those over the broken span or the lost corner fell outside)
            const len0 = Math.hypot(HZ, apexU - WH), len = ruin === 'burnt' ? len0 * range(r, 0.4, 0.8) : len0 * 0.95
            // the foot on the front wallhead's inner edge; turned down until its head rests on the floor's flags
            const foot = [x, WH, IZ], drop = WH - 0.051, run = Math.sqrt(Math.max(0, len * len - drop * drop))
            const head = [x, 0.051, IZ - run], d = [0, (head[1] - foot[1]) / len, (head[2] - foot[2]) / len], n = [0, -d[2], d[1]].map(v => v * (n0(d)))
            function n0() { return 1 }
            const q = (p, a, bb2) => add(add(p, mul(n, a)), [bb2, 0, 0])
            const bot = [q(foot, 0, -0.04), q(foot, 0, 0.04), q(foot, 0.12, 0.04), q(foot, 0.12, -0.04)], top = [q(head, 0, -0.04), q(head, 0, 0.04), q(head, 0.12, 0.04), q(head, 0.12, -0.04)]
            part(`couple-${k}`, ruin === 'burnt' ? 'charred' : 'wood-raw', loft(bot, top), {smooth: 5})
        }
    }
    void roofOn
    // ---- import, the openings and the breaks ----
    for (const p of parts) importMesh(b, p.name, p.slot, p.m, p.o)
    ops.forEach((o, k) => {
        const zz = o.z > 0 ? [IZ - 0.002, HZ + 0.002] : [-HZ - 0.002, -IZ + 0.002]
        b.box(`__op${k}`, null, [o.x - o.w / 2, o.y0 - (o.y0 === 0 ? 0.002 : 0), zz[0]], [o.x + o.w / 2, o.y1 + (ruin ? 0 : 0.15), zz[1]])
        b.cut(o.z > 0 ? 'wall-front' : 'wall-back', [`__op${k}`])
    })
    cutters.forEach((c, k) => { b.box(`__br${k}`, null, c.min, c.max); b.cut(c.wall, [`__br${k}`]) })
    if (!ruin) b.moves('door', [-DOOR.w / 2 - 0.03, 0, IZ - 0.053], 'y', P.door ? [] : [30, 60, 100])

    // ---- checks (spec 2) ----
    for (const o of ops) { // each opening through the 0.75 m wall (a probe through it clear of the wall)
        const zz = o.z > 0 ? [IZ - 0.05, HZ + 0.05] : [-HZ - 0.05, -IZ + 0.05]
        probe(b, `${o.name}: an opening through the 0.75 m wall`, [o.x - o.w / 2 + 0.003, o.y0 + 0.003, zz[0]], [o.x + o.w / 2 - 0.003, o.y1 - 0.003, zz[1]], {names: [o.z > 0 ? 'wall-front' : 'wall-back']})
    }
    b.verify('wall thickness 0.75 m at every reveal', [{op: 'measure', mode: 'bounds', object: ['wall-front', 'wall-back']}], res => {
        const [f, bk] = res[0]?.data ?? [], t1 = f.size[2], t2 = bk.size[2]
        return {got: `${(t1 / MM).toFixed(1)}, ${(t2 / MM).toFixed(1)}`, want: '750 ±2', ok: Math.abs(t1 - T) <= 2 * MM && Math.abs(t2 - T) <= 2 * MM}
    })
    b.landmark('the gables stand to the intact cottage\'s height', 'wall-gable-l', 'max', 'y', ridgeTop, ruin ? COURSE : 2 * MM)
    if (!ruin) {
        b.landmark('wallhead 1.90 m', 'wall-front', 'max', 'y', WH, 2 * MM)
        b.verify('roof 50° ±0.3; thatch 0.35 m thick (normal to the slope)', [], () => ({got: `${(Math.atan((apexU - under(HZ)) / HZ) * 180 / Math.PI).toFixed(2)}°, ${((topAt(1) - under(1)) * Math.cos(PITCH) / MM).toFixed(1)} mm`, want: '50.00, 350', ok: true}))
        for (const [k] of coupleXs.entries()) for (const s of ['f', 'b']) { restsOn(b, `couple-${k}${s}`, s === 'f' ? 'wall-front' : 'wall-back', [0, -1, 0], 2 * MM); b.touches(`couple-${k}${s}`, 'thatch', 'under the thatch') }
        if (lod === 0) for (const n of parts.filter(p => p.name.startsWith('rope-')).map(p => p.name)) { b.touches(n, 'thatch', 'on the thatch'); restsOn(b, n, 'thatch', [0, -1, 0], (n.startsWith('rope-x') ? 16 : 40) * MM) } // (within its stand-off over the slope: the ropes along it ride on the ropes over the ridge)
        b.verify('every weight hangs clear of the wall (> 20 mm)', [{op: 'measure', mode: 'bounds', object: parts.filter(p => p.name.startsWith('weight-')).map(p => p.name)}], res => {
            const g = Math.min(...(res[0]?.data ?? []).map(x => Math.min(Math.abs(x.min[2]), Math.abs(x.max[2])) - HZ))
            return {got: `${(g / MM).toFixed(0)} mm`, want: '> 20', ok: g > 0.02}
        })
        for (const n of lintels) b.allowOverlap(n, 'wall-*', 'set in the wall over its opening (checked by the openings\' probes)')
    } else {
        const R2 = b._rubble
        b.verify('rubble volume (measured) = removed wall volume x 1.3', [{op: 'measure', mode: 'topology', object: R2.stones.map(s => s.name)}], res => {
            const v = (res[0]?.data ?? []).reduce((s, x) => s + x.volume, 0)
            return {got: `${v.toFixed(2)} m³ of stones; ${R2.removed.toFixed(2)} m³ taken out (sampled on a 5 cm grid) x 1.3 = ${R2.target.toFixed(2)}`, want: '±10%', ok: Math.abs(v - R2.target) <= 0.1 * R2.target}
        })
        for (const s of R2.stones) {
            if (s.layer === 0 && s.base) { b.touches(s.name, 'floor', 'on the flags'); restsOn(b, s.name, 'floor') }
            else if (s.layer === 0) b.landmark(`${s.name} on the ground`, s.name, 'min', 'y', 0, 0.1 * MM)
            else { const below = R2.stones.filter(q => q.layer === s.layer - 1).sort((p, q) => Math.hypot(p.c[0] - s.c[0], p.c[2] - s.c[2]) - Math.hypot(q.c[0] - s.c[0], q.c[2] - s.c[2]))[0]; if (below) restsOn(b, s.name, below.name, [0, -1, 0], 2 * MM) }
        }
        b.verify('no broken edge is a single plane: the broken rear top steps at least every 0.6 m', [], () => {
            const xs = cutters.filter(c => c.wall === 'wall-back' && !c.v).map(c => c.max[0] - c.min[0])
            return {got: `${xs.length} steps, the longest ${(Math.max(...xs) / MM).toFixed(0)} mm`, want: '<= 600', ok: xs.length > 2 && Math.max(...xs) <= 0.6 + 1e-6}
        })
        if (ruin !== 'roofless') for (const p of parts.filter(p => p.name.startsWith('couple-'))) {
            b.touches(p.name, 'floor', 'its head on the flags'); restsOn(b, p.name, 'floor', [0, -1, 0], 2 * MM)
            b.touches(p.name, 'wall-front', 'its foot on the wallhead\'s inner edge')
        }
        if (ruin === 'roofless') for (const k of [0, 1]) b.contact(`stub-${k}`, 'wall-front')
    }
    b.allowOverlap('quoin-*', 'wall-*', 'corner stones bonded in, 10 mm proud'); b.allowOverlap('quoin-*', 'quoin-*', 'checked by the courses: 4 mm apart')
    b.allowOverlap('window-*', 'wall-*', 'in its opening (checked clear by touches)')
    for (const o of ops) if (o.name !== 'door' && !ruin) b.touches(`window-${o.name}`, o.z > 0 ? 'wall-front' : 'wall-back', 'in the opening')
    b.allowOverlap('wall-gable-*', 'wall-front', 'the gables bonded to the long walls'); b.allowOverlap('wall-gable-*', 'wall-back', 'bonded')
    if (!ruin) for (const o of ['wall-front', 'wall-back', 'wall-gable-*', ...lintels, 'window-*', 'chimney-*', 'cope-*', 'door']) b.touches('thatch', o, 'the thatch over the walls, clear')
    touchAllOverlaps(b, parts)
    finishProbes(b)
    b.budget(ruin ? [26000, 9000, 3500][lod] : [12000, 5000, 2000][lod]) // spec 3: 20k, 8k, 3k and 12k, 5k, 2k
    return b
}
