/**
 * gas-cylinder: 13 kg propane cylinder, props-set.spec.md section 1.5. Generic: no maker's valve, name or label.
 * A welded body (shell + two 2:1 elliptical heads) on a foot ring, a shroud with two hand holes, a valve inside it.
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.5): Calor 13 kg propane, 580 x Ø315 ----
const H = 580 * MM, D = 315 * MM, R = D / 2
// (chosen) below
const HEAD = R / 2 // 2:1 elliptical head depth = D / 4
const RING_R = 140 * MM, RING_T = 3 * MM, BOTTOM_APEX = 15 * MM
const COLLAR_R = 115 * MM, COLLAR_T = 3 * MM, COLLAR_H = 120 * MM
const HOLE_W = 100 * MM, HOLE_H = 40 * MM
const DRAIN_W = 50 * MM, DRAIN_H = 20 * MM

export const meta = {id: 'gas-cylinder', label: 'Gas cylinder (13 kg propane)', colors: {'steel-paint': '#a32219'}}

// the height of the elliptical head surface at radius r (top head: above shell top; bottom head: below shell bottom)
const headRise = r => HEAD * Math.sqrt(Math.max(0, 1 - (r / R) ** 2))

export function build(b) {
    const lod = b.lod
    const seg = [48, 24, 12][lod]
    const collarBase = H - COLLAR_H
    const shellTop = collarBase - headRise(COLLAR_R - COLLAR_T / 2)
    const shellBottom = BOTTOM_APEX + HEAD
    const n = [10, 5, 2][lod]

    // body: bottom head (apex up from the ground), shell, top head, as one lathe profile running up the axis
    const prof = [[0, BOTTOM_APEX]]
    // the shell is 1 mm under the published Ø315 so the weld beads are the widest point (the published figure)
    const RS = lod === 0 ? R - 1 * MM : R
    for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push([RS * Math.sin(a), shellBottom - HEAD * Math.cos(a)]) }
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push([RS * Math.cos(a), shellTop + HEAD * Math.sin(a)]) }
    prof[prof.length - 1][0] = 0
    b.lathe('body', 'steel-paint', prof, {segments: seg, smooth: 40})

    // girth welds where the heads meet the shell (LOD 0)
    if (lod === 0) for (const [i, y] of [[0, shellBottom], [1, shellTop]].map(([i, y]) => [i, y])) {
        b.lathe(`weld-${i}`, 'steel-paint', [[R - 2 * MM, y - 3 * MM], [R - 0.3 * MM, y - 1.5 * MM], [R, y], [R - 0.3 * MM, y + 1.5 * MM], [R - 2 * MM, y + 3 * MM]], {segments: seg, closed: true, smooth: 60})
        b.allowOverlap(`weld-${i}`, 'body', 'a weld bead on the seam')
    }

    // foot ring: a tube welded under the bottom head, with three drain notches
    const ringTop = shellBottom - headRise(RING_R - RING_T / 2)
    b.lathe('foot-ring', 'steel-paint', [[RING_R - RING_T, 0], [RING_R, 0], [RING_R, ringTop], [RING_R - RING_T, ringTop]], {segments: seg, closed: true})
    b.allowOverlap('foot-ring', 'body', 'the ring is welded to the bottom head')
    if (lod < 2) {
        const cuts = []
        for (let k = 0; k < 3; k++) {
            const a = k * 2 * Math.PI / 3 + Math.PI / 6
            const name = `drain-${k}`
            b.run({op: 'primitive', type: 'cube', name, width: DRAIN_W, height: DRAIN_H * 2, depth: 30 * MM, position: [Math.cos(a) * RING_R, 0, Math.sin(a) * RING_R], rotation: [0, -a + Math.PI / 2, 0]})
            cuts.push(name)
        }
        b.cut('foot-ring', cuts)
    }

    // shroud (collar): a tube on the top head with two hand holes, rolled top edge
    const top = lod === 0 ? [[COLLAR_R, H - 3 * MM], [COLLAR_R - 1 * MM, H], [COLLAR_R - COLLAR_T + 1 * MM, H], [COLLAR_R - COLLAR_T, H - 3 * MM]] : [[COLLAR_R, H], [COLLAR_R - COLLAR_T, H]]
    b.lathe('collar', 'steel-paint', [[COLLAR_R - COLLAR_T, collarBase], [COLLAR_R, collarBase], ...top], {segments: seg, closed: true})
    b.allowOverlap('collar', 'body', 'the collar is welded to the top head')
    if (lod < 2) {
        const holes = []
        for (const s of [1, -1]) {
            const name = `hand-${s > 0 ? 'a' : 'b'}`
            b.run({op: 'primitive', type: 'cylinder', name, radius: HOLE_H / 2, height: 40 * MM, axis: 'x', segments: [16, 8][lod], position: [s * COLLAR_R, H - 45 * MM, -(HOLE_W - HOLE_H) / 2]})
            b.run({op: 'primitive', type: 'cylinder', name: name + '2', radius: HOLE_H / 2, height: 40 * MM, axis: 'x', segments: [16, 8][lod], position: [s * COLLAR_R, H - 45 * MM, (HOLE_W - HOLE_H) / 2]})
            b.run({op: 'primitive', type: 'cube', name: name + '3', width: 40 * MM, height: HOLE_H, depth: HOLE_W - HOLE_H, position: [s * COLLAR_R, H - 45 * MM, 0]})
            holes.push(name, name + '2', name + '3')
        }
        b.cut('collar', holes)
    }

    // valve on the top apex, inside the collar (LOD 0 and 1)
    const apex = shellTop + HEAD
    if (lod < 2) {
        const vs = [32, 16][lod]
        b.lathe('valve-body', 'brass', [[0, apex - 2 * MM], [20 * MM, apex - 2 * MM], [20 * MM, apex + 18 * MM], [14 * MM, apex + 24 * MM], [14 * MM, apex + 52 * MM], [0, apex + 52 * MM]], {segments: vs})
        b.allowOverlap('valve-body', 'body', 'the valve is screwed into the boss')
        b.cyl('valve-outlet', 'brass', [10 * MM, apex + 34 * MM, 0], 9 * MM, 26 * MM, {axis: 'x', segments: vs / 2})
        b.allowOverlap('valve-outlet', 'valve-body', 'the outlet is part of the valve body')
        const wy = apex + 52 * MM
        b.lathe('handwheel', 'steel-dark', [[0, wy], [30 * MM, wy], [32 * MM, wy + 5 * MM], [30 * MM, wy + 10 * MM], [0, wy + 10 * MM]], {segments: vs})
        b.contact('handwheel', 'valve-body')
        for (const v of ['valve-body', 'valve-outlet', 'handwheel']) b.touches('collar', v, 'the valve stands inside the hollow collar')
    } else b.dropSlot('brass', 'the valve is inside the collar and under a few pixels at the LOD 2 distance')
    if (lod === 2) b.dropSlot('steel-dark', 'the handwheel goes with the valve')

    b.envelope([D, H, D], 1 * MM)
    b.landmark('height 580', 'collar', 'max', 'y', H)
    b.landmark('diameter 315 (shell + weld bead)', lod === 0 ? 'weld-0' : 'body', 'size', 'x', D)
    b.landmark('foot ring on the ground', 'foot-ring', 'min', 'y', 0)
    if (lod < 2) b.landmark('valve below the collar top', 'handwheel', 'max', 'y', Math.min(H - 5 * MM, apex + 62 * MM), 6 * MM)
    b.budget([5000, 1500, 300][lod])
    return b
}
