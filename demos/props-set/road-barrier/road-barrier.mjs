/**
 * road-barrier: New Jersey precast concrete barrier, props-set.spec.md section 1.7.
 * Runs along x; the safety-shape profile is in the z-y plane. Pin-and-loop ends: each end has two loops that sit in
 * the next segment's end pockets, at staggered heights, so segments placed every L metres join without clashing.
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.7): FHWA New Jersey shape ----
const H = 813 * MM, BASE = 610 * MM, TOP = 152 * MM
const REVEAL = 76 * MM, BREAK = 330 * MM // 3 in vertical, then 55° up to 13 in, then 84° to the top
const halfAt = y => y <= REVEAL ? BASE / 2 : y <= BREAK ? BASE / 2 - (y - REVEAL) / Math.tan(55 * Math.PI / 180) : BASE / 2 - (BREAK - REVEAL) / Math.tan(55 * Math.PI / 180) - (y - BREAK) / Math.tan(84 * Math.PI / 180)
// (chosen) below
const L = 3048 * MM
const CHAMFER = 15 * MM, FILLET = 255 * MM // FHWA: a 10 in radius was formed where the two slopes meet
const FORK = [300 * MM, 100 * MM] // through-slots at the base, along z
const LOOP_OUT = 40 * MM, LOOP_W = 100 * MM, BAR = 10 * MM // bar radius
const POCKET = [LOOP_OUT + 15 * MM, 70 * MM, 140 * MM] // depth (x), height, width (z)
const LIFT = [150 * MM, 60 * MM, 80 * MM]

export const meta = {id: 'road-barrier', label: 'Jersey barrier (precast concrete)', colors: {}}

function section(lod) {
    const half = []
    half.push([BASE / 2, 0], [BASE / 2, REVEAL])
    if (lod === 0) {
        // fillet between the 55° and 84° faces: an arc of radius FILLET tangent to both
        const a1 = 55 * Math.PI / 180, a2 = 84 * Math.PI / 180, turn = a2 - a1
        const t = FILLET * Math.tan(turn / 2) // tangent length from the break
        const zb = halfAt(BREAK)
        const p1 = [zb + t * Math.cos(a1), BREAK - t * Math.sin(a1)] // on the 55° face, below the break
        const n = 4
        for (let i = 0; i <= n; i++) {
            const a = a1 + turn * i / n
            // the faces steepen going up, so the corner is concave: the arc's centre is on the air side
            const c = [p1[0] + FILLET * Math.sin(a1), p1[1] + FILLET * Math.cos(a1)]
            half.push([c[0] - FILLET * Math.sin(a), c[1] - FILLET * Math.cos(a)])
        }
    } else half.push([halfAt(BREAK), BREAK])
    if (lod < 2) half.push([TOP / 2, H - CHAMFER], [TOP / 2 - CHAMFER, H])
    else half.push([TOP / 2, H])
    // mirror to the other face: [z, y], counter-clockwise seen from +x
    return [...half.map(([z, y]) => [z, y]), ...half.slice().reverse().map(([z, y]) => [-z, y])]
}

export function build(b) {
    const lod = b.lod
    b.prismX('body', 'concrete', section(lod), -L / 2, L / 2)

    const cuts = []
    // fork-lift slots through the base at quarter points
    for (const [k, x] of [[0, -L / 4], [1, L / 4]]) {
        const n = `fork-${k}`
        b.run({op: 'primitive', type: 'cube', name: n, width: FORK[0], height: FORK[1] + 2 * MM, depth: BASE + 20 * MM, position: [x, FORK[1] / 2 - 1 * MM, 0]})
        cuts.push(n)
    }
    // pin-and-loop ends: +x end has loops at 200 / 500 and pockets at 350 / 650; -x end the other way round
    const ends = [[1, [200, 500], [350, 650]], [-1, [350, 650], [200, 500]]]
    // pockets at every level: the next segment's loops sit in them (the tiling check fails without them)
    for (const [s, loops, pockets] of ends) {
        for (const y of pockets) {
            const n = `pocket-${s > 0 ? 'p' : 'm'}${y}`
            b.run({op: 'primitive', type: 'cube', name: n, width: POCKET[0] * 2, height: POCKET[1], depth: POCKET[2], position: [s * L / 2, y * MM, 0]})
            cuts.push(n)
        }
    }
    // lifting recesses on top
    if (lod < 2) for (const [k, x] of [[0, -L / 4], [1, L / 4]]) {
        const n = `lift-${k}`
        b.run({op: 'primitive', type: 'cube', name: n, width: LIFT[0], height: LIFT[1] * 2, depth: LIFT[2], position: [x, H, 0]})
        cuts.push(n)
    }
    b.cut('body', cuts)

    if (lod < 2) {
        const steps = [8, 4][lod]
        // connection loops: a U of bar in a horizontal plane, its legs cast into the end face
        for (const [s, loops] of ends) for (const y of loops) {
            // the bar's centreline turns at LOOP_OUT - BAR, so its outer surface is LOOP_OUT past the end face
            const r = LOOP_W / 2 - BAR, tip = L / 2 + LOOP_OUT - BAR
            const path = [[s * (L / 2 - 60 * MM), y * MM, -r], [s * (tip - r), y * MM, -r]]
            for (let i = 1; i < steps; i++) { const a = -Math.PI / 2 + Math.PI * i / steps; path.push([s * (tip - r + r * Math.cos(a)), y * MM, r * Math.sin(a)]) }
            path.push([s * (tip - r), y * MM, r], [s * (L / 2 - 60 * MM), y * MM, r])
            const n = `loop-${s > 0 ? 'p' : 'm'}${y}`
            b.run({op: 'sweep', name: n, path: s > 0 ? path : path.map(p => [p[0], p[1], -p[2]]), radius: BAR, steps: [10, 6][lod], capEnds: true})
            b.add(n, 'steel-dark')
            b.allowOverlap(n, 'body', 'the loop legs are cast into the concrete')
        }
        // lifting loops in the top recesses: a U of bar standing up from the recess floor
        for (const [k, x] of [[0, -L / 4], [1, L / 4]]) {
            const r = 35 * MM
            const path = [[x - r, H - LIFT[1] - 40 * MM, 0], [x - r, H - LIFT[1] + 10 * MM, 0]]
            for (let i = 1; i < steps; i++) { const a = Math.PI - Math.PI * i / steps; path.push([x + r * Math.cos(a), H - LIFT[1] + 10 * MM + r * Math.sin(a), 0]) }
            path.push([x + r, H - LIFT[1] + 10 * MM, 0], [x + r, H - LIFT[1] - 40 * MM, 0])
            b.run({op: 'sweep', name: `lifter-${k}`, path, radius: 8 * MM, steps: [10, 6][lod], capEnds: true})
            b.add(`lifter-${k}`, 'steel-dark')
            b.allowOverlap(`lifter-${k}`, 'body', 'the lifting loop is cast into the recess floor')
        }
    } else {
        // LOD 2: each connection loop as a plain stub, so the outline, the bounds and the slots stay the same
        for (const [s, loops] of ends) for (const y of loops) {
            const x0 = s > 0 ? L / 2 - 30 * MM : -L / 2 - LOOP_OUT, x1 = s > 0 ? L / 2 + LOOP_OUT : -L / 2 + 30 * MM
            b.box(`loop-${s > 0 ? 'p' : 'm'}${y}`, 'steel-dark', [x0, y * MM - BAR, -LOOP_W / 2], [x1, y * MM + BAR, LOOP_W / 2])
            b.allowOverlap(`loop-${s > 0 ? 'p' : 'm'}${y}`, 'body', 'the stub is cast into the concrete')
        }
    }

    b.envelope([L + 2 * LOOP_OUT, H, BASE])
    b.landmark('height 813 (32 in)', 'body', 'max', 'y', H)
    b.landmark('length 3048 (concrete)', 'body', 'size', 'x', L)
    b.sectionWidth('base 610 (24 in)', 'body', 0, 'z', BASE)
    b.sectionWidth('reveal top 610 at 76 (3 in)', 'body', REVEAL, 'z', BASE)
    if (lod > 0) b.sectionWidth('break at 330 (13 in): 55° face', 'body', BREAK, 'z', 2 * halfAt(BREAK))
    b.sectionWidth(lod < 2 ? 'top 152 (6 in) below the chamfer' : 'top 152 (6 in)', 'body', lod < 2 ? H - CHAMFER : H, 'z', TOP)
    b.budget([2000, 700, 250][lod]) // spec said 500 / 100: the end pockets and the LOD 2 loop stubs cost more (spec updated)
    b.tile = {step: [L, 0, 0]}
    return b
}
