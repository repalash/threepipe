/**
 * treehouse: a backyard play hut on a platform in a host tree (dwellings-set.spec.md 1.7). The platform's two beams run
 * front to back either side of the trunk: at the back each sits in a floating steel bracket on a treehouse attachment
 * bolt (TAB: a 32 mm perch, a 76 mm collar sunk 25 mm into the trunk), at the front on a 4x4 post with a knee brace.
 * Joists (2x8 at 16 in) across the beams, decking (2x6, 6 mm gaps), a guard 36 in high with 2x2 balusters (no opening
 * passes a 4 in sphere: IRC R312), a fixed ladder at the front (rungs 12 in apart, 16 in clear, the rails 42 in past the
 * deck: OSHA 1910.23), a board-and-batten hut 1.8 x 1.8 m with a shed roof at 15° (eave 1.7 m), shingled. The host tree:
 * a broadleaf trunk Ø 0.60 m at 1.3 m, flaring to 1.0 m at the ground, bark ridges 10 mm deep, forking at 3.2 m into
 * three limbs reaching 6.0 m; no leaves (the vegetation generators bring them).
 *
 * Variants: `platform` (survival: the bare platform, a rope rail, a tarp lean-to on it), `posts` (no tree: the platform
 * on four posts with knee braces). Frame: x across, z front (+z: the ladder and the hut's door), the trunk behind the
 * platform. Param `fault`: 'baluster-removed' (the 4 in sphere check must fail).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, mul, tube, ringsMesh, importMesh, bounds, sheet, boxMesh, merge, touchAllOverlaps} from '../dwellings/mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

export const meta = {id: 'treehouse', label: 'Treehouse (play hut in a host tree)', colors: {shingle: '#6d6457'},
    variants: {platform: {params: {kind: 'platform'}}, posts: {params: {tree: false}},
        ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})},
    poses: [{label: 'door open', params: {door: 95}}]}

// lumber, actual sizes (nominal 2x10, 2x8, 2x6, 2x4, 2x2, 4x4, 1x6, 1x3), m
const L = {b10: [0.038, 0.235], j8: [0.038, 0.184], d6: [0.038, 0.140], s4: [0.038, 0.089], s2: [0.038, 0.038], p4: [0.089, 0.089], w6: [0.019, 0.140], bt: [0.019, 0.064]}
const DECK_Y = 2.40, GUARD = 0.914, SPH = 0.102 // deck top (chosen); IRC R312: 36 in guard, 4 in sphere
const JS = 0.406, NJ = 7, GAP = 0.006, NDB = 16 // joists 16 in apart (7: 2.47 m); 16 deck boards, 6 mm gaps
const RUNG = 0.305, CLEAR = 0.406, RAIL_UP = 1.07 // OSHA 1910.23: 12 in, 16 in, 42 in
const HUT = {w: 1.8, d: 1.8, eave: 1.7, pitch: 15 * Math.PI / 180, door: [0.6, 1.3], win: [0.5, 0.5, 0.7]} // chosen
const TAB = {perch: 0.016, collar: 0.038, sunk: 0.025, proud: 0.05} // 1.25 in perch, 3 in collar sunk 1 in (the bolt maker)

/** the trunk's mean radius at height y: Ø 1.0 m at the ground flaring in to Ø 0.60 m by 1.3 m, tapering 12 mm a metre above */
const rT = y => 0.30 + 0.20 * Math.exp(-y / 0.35) - 0.012 * Math.max(0, y - 1.3)
const RIDGE = 0.005 // bark ridges ±5 mm (10 mm deep, chosen)

export function build(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 21), tree = P.tree !== false, hut = P.kind !== 'platform'
    const boxes = [], comp = []
    const board = (name, slot, min, max) => { b.board(name, slot, min, max); boxes.push({name, min, max}); return name }
    const mesh = (name, slot, m, o = {}) => { comp.push({name, slot, m, o}); return name }

    // ---- the frame's heights, bottom up ----
    const dbY0 = DECK_Y - L.d6[0], jY0 = dbY0 - L.j8[1], bmY1 = jY0, bmY0 = bmY1 - L.b10[1] // deck boards, joists, beams
    // ---- plan ----
    const rAtBeam = rT(bmY0), crest = rT(bmY0 - 0.03) + RIDGE // the trunk's ridge line where the bolts go in
    const c1 = crest + TAB.proud, bx0 = tree ? c1 + 0.017 : 0.40, bx1 = bx0 + 2 * L.b10[0] // the beams: 2 plies of 2x10 beside the collar and the bracket's cheek
    const zD0 = tree ? rT(DECK_Y) + RIDGE + 0.085 : -1.237, zD1 = zD0 + (NJ - 1) * JS + L.j8[0] // the deck's back and front edges
    const xD = (NDB * L.d6[1] + (NDB - 1) * GAP) / 2 // half the deck's width (1.165 m)
    const zBm0 = tree ? -0.12 : zD0, zBm1 = zD1 // the beams run from the bolts (or the back posts) to the front
    void rAtBeam

    // ---- the tree ----
    if (tree) {
        const N = [48, 20, 10][lod], ys = lod === 2 ? [0, 0.12, 0.35, 0.7, 1.3, 2.3, 3.3] : [0, 0.05, 0.12, 0.22, 0.35, 0.5, 0.7, 0.95, 1.3, 1.8, 2.3, 2.8, 3.1, 3.3]
        const ph = Array.from({length: 4}, () => range(r, 0, 2 * Math.PI))
        const rings = ys.map(y => Array.from({length: N}, (_, j) => {
            const a = 2 * Math.PI * j / N
            // bark ridges: 24 round, wandering a little with height (LOD 0; a 10 mm relief is under a pixel beyond)
            const ridge = lod === 0 ? RIDGE * Math.cos(24 * a + 0.6 * Math.sin(1.7 * y + ph[0])) : 0
            const buttress = 0.06 * Math.exp(-y / 0.25) * Math.cos(5 * a + ph[1]) // root flare in five spurs
            const rr = rT(y) + ridge + buttress
            return [rr * Math.cos(a), y, rr * Math.sin(a)]
        }))
        mesh('trunk', 'bark', ringsMesh(rings, {start: 'ngon', end: [0, 3.55, 0]}), {smooth: 30})
        // three scaffold limbs from the fork (3.2 m) to 6.0 m, leaning 30° out, away from the hut (back and to the sides)
        const dirs = [[0, -1], [-0.87, -0.5], [0.87, -0.5]], nL = [16, 8, 6][lod]
        dirs.forEach(([dx, dz], k) => {
            const lean = range(r, 0.45, 0.58), base = [dx * 0.06, 3.0, dz * 0.06], len = (6.0 - 3.0) / Math.cos(lean)
            const path = Array.from({length: 6}, (_, q) => { const s = len * q / 5, bend = 0.15 * Math.sin(Math.PI * q / 5); return [base[0] + dx * (s * Math.sin(lean) + bend), base[1] + s * Math.cos(lean), base[2] + dz * (s * Math.sin(lean) + bend)] })
            mesh(`limb-${k}`, 'bark', tube(path, (_, s) => 0.17 - 0.11 * s, nL, {end: 'fan'}), {smooth: 30})
        })
        b.allowOverlap('limb-*', 'trunk', 'grown from the fork: each limb\'s base runs 0.2 m down into the trunk top (a union of wood)')
        b.allowOverlap('limb-*', 'limb-*', 'grown from the fork: their bases merge')
    }

    // ---- supports: TABs and brackets (tree), posts with footings and knee braces ----
    const sides = [['l', -1], ['r', 1]], tabY = bmY0 - 0.008 - TAB.perch // the perch's axis: under the bracket's plate
    for (const [s, sx] of sides) {
        if (tree) {
            const xa = sx * (crest - TAB.sunk), xb = sx * c1, xc = sx * (bx1 + 0.007 + 0.045)
            mesh(`tab-collar-${s}`, 'steel-dark', tube([[xa, tabY, 0], [xb, tabY, 0]], TAB.collar, [16, 10, 6][lod]))
            mesh(`tab-perch-${s}`, 'steel-dark', tube([[xb, tabY, 0], [xc, tabY, 0]], TAB.perch, [12, 8, 6][lod]))
            // the floating bracket: a plate on the perch, a cheek either side of the beam (1 mm clear)
            const p0 = sx * (bx0 - 0.007), p1 = sx * (bx1 + 0.007)
            const [A, B2, C, D] = [bx0 - 0.007, bx0 - 0.001, bx1 + 0.001, bx1 + 0.007].map(v => sx * v), yb = bmY0 - 0.008, yt = bmY0 + 0.12
            const U = z => [[A, yb, z], [D, yb, z], [D, yt, z], [C, yt, z], [C, bmY0, z], [B2, bmY0, z], [B2, yt, z], [A, yt, z]]
            mesh(`bracket-${s}`, 'steel-dark', ringsMesh([U(-0.075), U(0.075)])) // a U: the plate under the beam, a cheek either side
            mesh(`tab-nut-${s}`, 'steel-dark', boxMesh([Math.min(p1, p1 + sx * 0.025), tabY - 0.025, -0.025], [Math.max(p1, p1 + sx * 0.025), tabY + 0.025, 0.025]))
        }
        // the beam: two plies of 2x10
        for (const q of [0, 1]) { const xa = sx * (bx0 + q * L.b10[0]), xb = sx * (bx0 + (q + 1) * L.b10[0]); board(`beam-${s}${q}`, 'wood-raw', [Math.min(xa, xb), bmY0, zBm0], [Math.max(xa, xb), bmY1, zBm1]) }
        // posts (4x4) under the beam: at the front, and at the back without a tree; each on a footing, with a knee brace
        const xm = sx * (bx0 + L.b10[0])
        for (const [e, zp] of (tree ? [['f', zD1 - 0.30]] : [['f', zD1 - 0.30], ['b', zD0 + 0.30]])) {
            board(`footing-${s}${e}`, 'stone', [xm - 0.15, 0, zp - 0.15], [xm + 0.15, 0.15, zp + 0.15])
            board(`post-${s}${e}`, 'wood-raw', [xm - L.p4[0] / 2, 0.15, zp - L.p4[1] / 2], [xm + L.p4[0] / 2, bmY0, zp + L.p4[1] / 2])
            // the knee brace (2x4) at 45° from the post's inner face up to the beam's underside, 0.6 m along it
            const dz = e === 'f' ? -1 : 1, zf = zp + dz * L.p4[1] / 2, cut = L.s4[1] * Math.SQRT2, y1 = bmY0 - 0.6 - cut
            b.prismX(`brace-${s}${e}`, 'wood-raw', [[zf, y1], [zf, y1 + cut], [zf + dz * 0.6, bmY0], [zf + dz * (0.6 + cut), bmY0]], xm - L.s4[0] / 2, xm + L.s4[0] / 2)
            boxes.push({name: `brace-${s}${e}`, min: [xm - 0.02, y1, Math.min(zf, zf + dz * (0.6 + cut))], max: [xm + 0.02, bmY0, Math.max(zf, zf + dz * (0.6 + cut))]})
        }
    }
    // ---- joists and decking ----
    const joists = [], decks = []
    for (let j = 0; j < NJ; j++) joists.push(board(`joist-${j}`, 'wood-raw', [-xD, jY0, zD0 + j * JS], [xD, jY0 + L.j8[1], zD0 + j * JS + L.j8[0]]))
    if (lod === 0) for (let k = 0; k < NDB; k++) { const x0 = -xD + k * (L.d6[1] + GAP); decks.push(board(`deck-${k}`, 'wood-raw', [x0, dbY0, zD0], [x0 + L.d6[1], DECK_Y, zD1])) }
    else decks.push(board('deck-0', 'wood-raw', [-xD, dbY0, zD0], [xD, DECK_Y, zD1])) // (LOD 1 and 2: the 6 mm gaps are under a pixel: 23 mm at 27 m)

    // ---- the hut (board and batten, shed roof) ----
    const zH0 = zD0 + 0.05, zH1 = zH0 + HUT.d, hx = HUT.w / 2, tanP = Math.tan(HUT.pitch)
    const roofY = z => DECK_Y + HUT.eave + (z - zH0) * tanP // the roof's underside (the rafters' seat) over the walls' outer line
    const doorAng = (P.door ?? 0) * Math.PI / 180
    let nRows = 0
    if (hut) {
        const T = L.w6[0]
        // walls: panels with sloped tops (the roof's line); battens over the board joints outside (LOD 0 and 1)
        const wall = (name, x0, x1, z0, z1) => {
            const y = (x, z) => roofY(z)
            const bot = [[x0, DECK_Y, z0], [x1, DECK_Y, z0], [x1, DECK_Y, z1], [x0, DECK_Y, z1]], top = bot.map(([x, , z]) => [x, y(x, z), z])
            return mesh(name, 'wood-raw', ringsMesh([bot, top]))
        }
        wall('wall-back', -hx, hx, zH0, zH0 + T); wall('wall-front', -hx, hx, zH1 - T, zH1)
        wall('wall-l', -hx, -hx + T, zH0 + T + 0.001, zH1 - T - 0.001); wall('wall-r', hx - T, hx, zH0 + T + 0.001, zH1 - T - 0.001)
        if (lod < 2) { // battens 1x3 every board width (0.14 m) on each wall's outer face
            const bat = []
            for (let x = -hx + 0.14; x < hx - 0.05; x += 0.14) { if (Math.abs(x) < HUT.door[0] / 2 + 0.04) continue; bat.push(boxMesh([x - L.bt[1] / 2, DECK_Y, zH1], [x + L.bt[1] / 2, roofY(zH1) - 0.002, zH1 + L.bt[0]])); bat.push(boxMesh([x - L.bt[1] / 2, DECK_Y, zH0 - L.bt[0]], [x + L.bt[1] / 2, roofY(zH0) - 0.002, zH0])) }
            for (let z = zH0 + 0.14; z < zH1 - 0.05; z += 0.14) for (const sx of [-1, 1]) {
                if (sx > 0 && Math.abs(z - (zH0 + zH1) / 2) < HUT.win[0] / 2 + 0.04) continue
                bat.push(ringsMesh([[[sx * hx, DECK_Y, z - 0.032], [sx * (hx + 0.019), DECK_Y, z - 0.032], [sx * (hx + 0.019), DECK_Y, z + 0.032], [sx * hx, DECK_Y, z + 0.032]], [[sx * hx, roofY(z - 0.032) - 0.002, z - 0.032], [sx * (hx + 0.019), roofY(z - 0.032) - 0.002, z - 0.032], [sx * (hx + 0.019), roofY(z + 0.032) - 0.002, z + 0.032], [sx * hx, roofY(z + 0.032) - 0.002, z + 0.032]]]))
            }
            mesh('battens', 'wood-raw', merge(bat))
        }
        // rafters (2x4 on edge) on the walls' tops, 0.1 m past the front and back walls
        const rz0 = zH0 - 0.10, rz1 = zH1 + 0.10, cP = Math.cos(HUT.pitch)
        for (const [k, x] of [-hx, -L.s4[0] / 2, hx - L.s4[0]].entries()) {
            const sec = [[rz0, roofY(rz0)], [rz1, roofY(rz1)], [rz1, roofY(rz1) + L.s4[1] / cP], [rz0, roofY(rz0) + L.s4[1] / cP]]
            b.prismX(`rafter-${k}`, 'wood-raw', sec, x, x + L.s4[0])
            boxes.push({name: `rafter-${k}`, min: [x, roofY(rz0), rz0], max: [x + L.s4[0], roofY(rz1) + 0.1, rz1]})
        }
        // the roof: sheathing (15 mm) over the rafters, 0.1 m past the side walls; shingles in courses from the low eave up
        const off = L.s4[1] / cP, rx = hx + 0.10
        const slab = (name, slot, z0, z1, y0, t0, t1, x = rx) => { // a slab on the roof's plane: from z0 to z1, its underside y0 over the seat line, thickness t0 at z0 and t1 at z1
            const u = z => roofY(z) + y0
            return mesh(name, slot, ringsMesh([[[-x, u(z0), z0], [x, u(z0), z0], [x, u(z1), z1], [-x, u(z1), z1]], [[-x, u(z0) + t0, z0], [x, u(z0) + t0, z0], [x, u(z1) + t1, z1], [-x, u(z1) + t1, z1]]]))
        }
        slab('sheathing', 'wood-raw', rz0, rz1, off, 0.015 / cP, 0.015 / cP)
        if (lod === 0) { // shingle courses: 0.127 m to the weather, each over the one below (two deep), 10 mm butts
            const e = 0.127, t = 0.010, rows = []
            for (let z = rz0, k = 0; z < rz1 - 1e-6; z += e, k++) rows.push({z0: z, z1: Math.min(rz1, z + 2 * e), k})
            // each course's underside rides 2t at its butt down to the sheathing at its top edge (as shingles lie), so its lower
            // half lies on the upper half of the course below
            rows.forEach(({z0, z1, k}) => { const u = z => roofY(z) + off + 0.015 / cP, ride = z => 2 * t / cP * (1 - (z - z0) / (2 * e))
                const ring = h => [[-rx, u(z0) + ride(z0) + h, z0], [rx, u(z0) + ride(z0) + h, z0], [rx, u(z1) + ride(z1) + h, z1], [-rx, u(z1) + ride(z1) + h, z1]]
                mesh(`shingle-${k}`, 'shingle', ringsMesh([ring(0), ring(t / cP)])) })
            nRows = rows.length
        } else slab('shingles', 'shingle', rz0, rz1, off + 0.015 / cP, 0.012 / cP, 0.012 / cP)
        // the door leaf (planked, 19 mm) in its opening, 3 mm clear, hinged on its left jamb, turning in
        const [dw, dh] = HUT.door, piv = [-dw / 2 + 0.003, 0, zH1 - T]
        const leaf = boxMesh([-dw / 2 + 0.003, DECK_Y + 0.003, zH1 - T], [dw / 2 - 0.003, DECK_Y + dh - 0.003, zH1])
        leaf.V = leaf.V.map(([x, y, z]) => { const dx = x - piv[0], dz = z - piv[2]; return [piv[0] + dx * Math.cos(doorAng) + dz * Math.sin(doorAng), y, piv[2] - dx * Math.sin(doorAng) + dz * Math.cos(doorAng)] })
        mesh('door', 'wood-raw', leaf)
    }

    // ---- the guard: posts, a top rail, balusters (hut) or two ropes (platform) ----
    const gTop = DECK_Y + GUARD, pY1 = gTop - L.s4[0], gp = L.p4[0], balusters = {}
    const runs = [ // [name, axis, fixed coordinate (the post's centre line), from, to]: posts at both ends
        ['front-l', 'x', zD1 - gp / 2, -xD + gp / 2, -0.29], ['front-r', 'x', zD1 - gp / 2, 0.29, xD - gp / 2],
        ['side-l', 'z', -xD + gp / 2, zD0 + gp / 2, zD1 - gp / 2], ['side-r', 'z', xD - gp / 2, zD0 + gp / 2, zD1 - gp / 2],
        ...(hut ? [['back-l', 'x', zD0 + gp / 2, -xD + gp / 2, -hx - 0.005 - gp / 2], ['back-r', 'x', zD0 + gp / 2, hx + 0.005 + gp / 2, xD - gp / 2]] : [['back', 'x', zD0 + gp / 2, -xD + gp / 2, xD - gp / 2]])]
    const postAt = new Map()
    const gpost = (x, z) => { const key = `${x.toFixed(3)},${z.toFixed(3)}`; if (!postAt.has(key)) postAt.set(key, board(`gpost-${postAt.size}`, 'wood-raw', [x - gp / 2, DECK_Y, z - gp / 2], [x + gp / 2, hut ? pY1 : gTop, z + gp / 2])); return postAt.get(key) }
    const rails = []
    for (const [name, ax, c, a0, a1] of runs) {
        const P0 = ax === 'x' ? [a0, c] : [c, a0], P1 = ax === 'x' ? [a1, c] : [c, a1]
        gpost(...P0); gpost(...P1)
        if (hut) {
            // the top rail (2x4 flat) over the posts; balusters (2x2) between them, under 102 mm apart
            // (the side rails butt against the front and back rails' ends over the corner posts)
            const lo = ax === 'x' ? [a0 - gp / 2, pY1, c - L.s4[1] / 2] : [c - L.s4[1] / 2, pY1, a0 + gp / 2], hi = ax === 'x' ? [a1 + gp / 2, gTop, c + L.s4[1] / 2] : [c + L.s4[1] / 2, gTop, a1 - gp / 2]
            rails.push(board(`rail-${name}`, 'wood-raw', lo, hi))
            // balusters (2x2) between the posts, every gap (post to baluster, baluster to baluster) the same and under 102 mm
            const span = a1 - a0 - gp, n = Math.ceil((span + L.s2[0]) / (0.09 + L.s2[0])), gap = (span - (n - 1) * L.s2[0]) / n
            const list = [postAt.get(`${(ax === 'x' ? a0 : c).toFixed(3)},${(ax === 'x' ? c : a0).toFixed(3)}`)]
            for (let q = 1; q < n; q++) {
                if (P.fault === 'baluster-removed' && name === 'side-l' && q === 3) continue
                const t0 = a0 + gp / 2 + q * gap + (q - 1) * L.s2[0]
                const x0 = ax === 'x' ? t0 : c - L.s2[1] / 2, z0 = ax === 'x' ? c - L.s2[1] / 2 : t0
                if (lod < 2) list.push(board(`bal-${name}-${q}`, 'wood-raw', [x0, DECK_Y, z0], [x0 + L.s2[0], pY1, z0 + L.s2[1]]))
            }
            list.push(postAt.get(`${(ax === 'x' ? a1 : c).toFixed(3)},${(ax === 'x' ? c : a1).toFixed(3)}`))
            if (lod === 2) board(`infill-${name}`, 'wood-raw', ax === 'x' ? [a0 + gp / 2, DECK_Y, c - 0.004] : [c - 0.004, DECK_Y, a0 + gp / 2], ax === 'x' ? [a1 - gp / 2, pY1, c + 0.004] : [c + 0.004, pY1, a1 - gp / 2]) // (LOD 2: the balusters as a panel at their mean plane)
            balusters[name] = {list, ax}
        } else for (const [q, y] of [[0, DECK_Y + 0.45], [1, gTop - 0.05]].values()) { // two ropes from post to post (LOD 0 and 1)
            if (lod === 2) continue
            const pa = ax === 'x' ? [a0 + gp / 2, y, c] : [c, y, a0 + gp / 2], pb = ax === 'x' ? [a1 - gp / 2, y, c] : [c, y, a1 - gp / 2]
            mesh(`rope-${name}-${q}`, 'rope', tube([pa, pb], 0.008, 6))
        }
    }
    // ---- the platform's tarp lean-to: a ridge rope between the back posts, the tarp down to the deck 1.4 m forward ----
    if (!hut) {
        const yR = gTop - 0.15, zR = zD0 + gp, zL = zR + 1.4, tw = 1.8
        if (lod < 2) mesh('ridge-rope', 'rope', tube([[-xD + gp, yR, zD0 + gp / 2], [xD - gp, yR, zD0 + gp / 2]], 0.006, 6))
        const sag = 0.03
        const S = (u, v) => { const y = yR - 0.006 - (yR - 0.006 - DECK_Y - 0.003) * v - sag * 4 * v * (1 - v) * 0.5, z = zD0 + gp / 2 + 0.006 + (zL - zD0 - gp / 2) * v; return [-tw / 2 + tw * u, y, z] }
        mesh('tarp', 'fabric-a', sheet(S, [12, 6, 3][lod], [8, 4, 2][lod], -0.003), {smooth: 30})
    }
    // ---- the ladder: two 2x4 rails standing on the ground against the deck's front, 16 in clear, rungs every 12 in ----
    const lz0 = zD1, lz1 = zD1 + L.s4[1], rails2 = []
    for (const [s, sx] of sides) { const xa = sx * CLEAR / 2, xb = sx * (CLEAR / 2 + L.s4[0]); rails2.push(board(`ladder-rail-${s}`, 'wood-raw', [Math.min(xa, xb), 0, lz0], [Math.max(xa, xb), DECK_Y + RAIL_UP, lz1])) }
    const rungs = []
    for (let k = 1; k * RUNG < DECK_Y - 0.1; k++) rungs.push(mesh(`rung-${k}`, 'wood-raw', tube([[-CLEAR / 2, k * RUNG, (lz0 + lz1) / 2], [CLEAR / 2, k * RUNG, (lz0 + lz1) / 2]], 0.016, [12, 8, 4][lod])))

    // ---- import the computed parts; centre the footprint ----
    for (const p of comp) importMesh(b, p.name, p.slot, p.m, p.o)
    if (lod === 2 && !hut) b.dropSlot('rope', 'the rope rail and ridge rope (12 to 16 mm) are under a pixel at the LOD 2 distance (81 m: 70 mm a pixel)')
    if (lod === 2 && tree) b.dropSlot('steel-dark', 'the bolts and brackets (32 to 76 mm) are under a pixel at the LOD 2 distance (81 m: 70 mm a pixel)')
    const all = [...boxes.map(q => ({min: q.min, max: q.max})), ...comp.map(p => bounds(p.m))]
    const mn = [0, 2].map(i => Math.min(...all.map(q => q.min[i]))), mx = [0, 2].map(i => Math.max(...all.map(q => q.max[i])))
    const sh = [-(mn[0] + mx[0]) / 2, 0, -(mn[1] + mx[1]) / 2]
    if (hut) b.moves('door', [piv0(HUT, zH1, L.w6[0])[0], 0, zH1 - L.w6[0]], 'y', P.door ? [] : [30, 60, 100])
    b.shift(sh)

    // ---- checks (spec 2) ----
    const under = x => decks[Math.max(0, Math.min(decks.length - 1, Math.floor((x + xD) / (L.d6[1] + GAP))))] // the deck board under x (before the shift)
    b.landmark('deck top 2.40 m', decks[0], 'max', 'y', DECK_Y, 5 * MM)
    if (hut) for (const q of rails) b.landmark(`${q}: guard top 0.914 m over the deck`, q, 'max', 'y', DECK_Y + GUARD, 5 * MM)
    for (const [name, {list, ax}] of Object.entries(balusters)) if (lod < 2) b.gapsUnder(`guard ${name}: no opening passes a 4 in (102 mm) sphere`, list, ax, SPH)
    b.verify('ladder: 16 in (406 mm) clear between the rails; the rails 42 in (1.07 m) over the deck', [{op: 'measure', mode: 'bounds', object: rails2}], res => {
        const [l, rr] = res[0]?.data ?? [], clear = rr.min[0] - l.max[0], up = Math.min(l.max[1], rr.max[1]) - DECK_Y
        return [{label: 'clear', got: (clear / MM).toFixed(1), want: '406 ±2', ok: Math.abs(clear - CLEAR) <= 2 * MM}, {label: 'rails over the deck', got: (up / MM).toFixed(1), want: '1070 ±2', ok: Math.abs(up - RAIL_UP) <= 2 * MM}]
    })
    rungs.forEach((n, k) => b.landmark(`${n} at ${((k + 1) * RUNG).toFixed(3)} m (12 in apart)`, n, 'centre', 'y', (k + 1) * RUNG, 2 * MM))
    for (const n of rungs) { b.touches(n, 'ladder-rail-*', 'between the rails, against their faces') }
    for (const s of ['l', 'r']) b.landmark(`ladder rail ${s} on the ground`, `ladder-rail-${s}`, 'min', 'y', 0, 0.1 * MM)
    joists.forEach((n, j) => b.landmark(`${n} at ${(j * JS).toFixed(3)} m (16 in apart)`, n, 'min', 'z', zD0 + j * JS + sh[2], 1 * MM))
    if (lod === 0) { b.gapsUnder('decking gaps 6 mm (under 7)', decks, 'x', 0.007); b.gapsOver('decking gaps 6 mm (over 5)', decks, 'x', 0.005) }
    for (const s of ['l', 'r']) {
        if (tree) {
            b.allowOverlap(`tab-collar-${s}`, 'trunk', 'the collar sunk 25 mm into the trunk (the landmark below measures it)')
            b.landmark(`tab ${s}: the collar enters the trunk by 25 mm (from the bark's ridge line)`, `tab-collar-${s}`, s === 'l' ? 'max' : 'min', 'x', (s === 'l' ? -1 : 1) * (crest - TAB.sunk) + sh[0], 2 * MM)
            b.touches(`tab-perch-${s}`, `tab-collar-${s}`, 'the perch out of the collar'); b.touches(`tab-perch-${s}`, `bracket-${s}`, 'under the plate'); b.allowOverlap(`tab-nut-${s}`, `tab-perch-${s}`, 'threaded on the perch\'s end'); b.touches(`tab-nut-${s}`, `bracket-${s}`, 'against the cheek')
            if (lod < 2) { restsOn(b, `bracket-${s}`, `tab-perch-${s}`); restsOn(b, `beam-${s}0`, `bracket-${s}`); restsOn(b, `beam-${s}1`, `bracket-${s}`) }
            b.touches(`bracket-${s}`, `beam-${s}*`, 'the beam in the bracket, 1 mm clear of the cheeks')
        }
        for (const e of tree ? ['f'] : ['f', 'b']) {
            b.contact(`beam-${s}0`, `post-${s}${e}`); b.contact(`post-${s}${e}`, `footing-${s}${e}`); b.landmark(`footing ${s}${e} on the ground`, `footing-${s}${e}`, 'min', 'y', 0, 0.1 * MM)
            restsOn(b, `brace-${s}${e}`, `post-${s}${e}`, [0, 0, e === 'f' ? 1 : -1]); restsOn(b, `beam-${s}0`, `brace-${s}${e}`)
        }
        b.touches(`beam-${s}0`, `beam-${s}1`, 'the two plies nailed together')
    }
    for (const j of joists) { restsOn(b, j, 'beam-l0'); restsOn(b, j, 'beam-r0') }
    for (const d of decks) restsOn(b, d, joists[3])
    if (hut) {
        for (const [w, x] of [['wall-back', 0.07], ['wall-front', 0.5], ['wall-l', -hx + 0.01], ['wall-r', hx - 0.01]]) restsOn(b, w, under(x))
        for (const k of [0, 1, 2]) restsOn(b, `rafter-${k}`, k === 1 ? 'wall-front' : k === 0 ? 'wall-l' : 'wall-r', [0, -1, 0], 1 * MM)
        restsOn(b, 'sheathing', 'rafter-1')
        b.allowOverlap('battens', 'wall-*', 'nailed on the boards\' joints (face to face)'); b.touches('battens', 'wall-*', 'on the walls\' outer faces')
        b.touches('rafter-*', 'wall-*', 'on the walls\' tops'); b.touches('rafter-*', 'battens', 'clear'); b.touches('sheathing', 'rafter-*', 'on the rafters')
        if (lod === 0) { for (let k = 0; k < nRows; k++) b.touches(`shingle-${k}`, 'sheathing', 'on the sheathing'); for (let k = 0; k + 1 < nRows; k++) { b.touches(`shingle-${k + 1}`, `shingle-${k}`, 'each course over the one below'); restsOn(b, `shingle-${k + 1}`, `shingle-${k}`) } } else b.touches('shingles', 'sheathing', 'on the sheathing')
        for (const w of ['wall-l', 'wall-r']) for (const v of ['wall-front', 'wall-back']) b.touches(w, v, 'the corners: side walls between the front and back walls, 1 mm clear')
        b.touches('door', 'wall-front', 'in the opening, 3 mm clear'); b.touches('door', 'deck-*', 'over the deck, 3 mm clear')
        const [dw, dh] = HUT.door, [ww, wh, ws] = HUT.win
        b.prismZ('__dooropen', null, [[-dw / 2, DECK_Y - 0.002], [dw / 2, DECK_Y - 0.002], [dw / 2, DECK_Y + dh], [-dw / 2, DECK_Y + dh]].map(([x, y]) => [x + sh[0], y]), zH1 - L.w6[0] - 0.002 + sh[2], zH1 + 0.002 + sh[2])
        b.cut('wall-front', ['__dooropen'])
        const zw = (zH0 + zH1) / 2 + sh[2]
        b.prismX('__winopen', null, [[zw - ww / 2, DECK_Y + ws], [zw + ww / 2, DECK_Y + ws], [zw + ww / 2, DECK_Y + ws + wh], [zw - ww / 2, DECK_Y + ws + wh]], hx - L.w6[0] - 0.002 + sh[0], hx + 0.002 + sh[0])
        b.cut('wall-r', ['__winopen'])
        probe(b, `door opening ${dw} x ${dh} m (clear of the front wall)`, [-dw / 2 + 0.001 + sh[0], DECK_Y + 0.001, zH1 - 0.03 + sh[2]], [dw / 2 - 0.001 + sh[0], DECK_Y + dh - 0.001, zH1 + 0.03 + sh[2]], {names: ['wall-front']})
        probe(b, 'the hut: a 1.0 m child stands inside under the low eave', [-0.3 + sh[0], DECK_Y + 0.01, zH0 + 0.2 + sh[2]], [0.3 + sh[0], DECK_Y + 1.0, zH0 + 0.5 + sh[2]])
    } else {
        b.touches('tarp', 'ridge-rope', 'hung from the ridge rope'); b.touches('tarp', 'gpost-*', 'clear'); b.touches('ridge-rope', 'gpost-*', 'tied round the back posts')
        b.touches('rope-*', 'gpost-*', 'tied round the posts'); b.touches('tarp', 'deck-*', 'its edge on the deck')
    }
    for (const [key, g] of postAt) restsOn(b, g, under(+key.split(',')[0]))
    b.touches('gpost-*', 'rail-*', 'the top rail on the posts'); b.touches('bal-*', 'rail-*', 'under the top rail'); b.touches('ladder-rail-*', 'joist-*', 'against the front joist'); b.touches('ladder-rail-*', 'deck-*', 'against the deck boards\' ends')
    b.touches('brace-*', 'post-*', 'against the post'); b.touches('brace-*', 'beam-*', 'under the beam')
    if (tree) { b.touches('limb-*', 'shingle*', 'clear'); b.touches('limb-*', 'sheathing', 'clear'); b.touches('trunk', 'beam-*', 'clear'); b.touches('trunk', 'joist-*', 'clear') }
    // every other pair whose boxes overlap (sloped and round parts): checked clear by real intersection
    touchAllOverlaps(b, [...boxes.map(q => ({name: q.name, m: boxMesh(q.min, q.max)})), ...comp])
    finishProbes(b)
    b.budget([25000, 10000, 3500][lod]) // spec 3
    return b
}

/** the door's hinge line (its leaf's inner face at the left jamb) */
function piv0(H, zH1, T) { return [-H.door[0] / 2 + 0.003, 0, zH1 - T] }
