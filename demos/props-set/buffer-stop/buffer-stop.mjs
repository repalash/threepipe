/**
 * buffer-stop: a friction buffer stop on 12 m of plain track (roads-set.spec.md 1.10): a buffer beam with two buffers
 * 1750 apart (RIV 38, via Wikipedia "Buffer (rail transport)") at 1.000 m above the top of rail, heads Ø 450, on two
 * welded A-frames whose four friction shoes are clamped to the running rails (they slide under a heavy impact: Wikipedia
 * "Buffer stop"). The beam's face striped red and white, a red lamp on top (chosen). The train comes from -x.
 *
 *     node demos/props-set/run.mjs buffer-stop
 *
 * The buffer faces stand 3.0 m inside the +x end (the spec's 1.5 m left no room behind them for shoes over 2.5 m).
 */
import {MM} from '../lib.mjs'
import {importMesh, barMesh, boxMesh, Mesh} from '../roads/mesh.mjs'
import {touchAll, probe, finishProbes} from '../roads/kit.mjs'
import {railOffset, restsOn} from '../roads/rail.mjs'
import * as railTrack from '../rail-track/rail-track.mjs'

export const TOR = 0.696, BUF = {gap: 1.750, h: 1.000, head: 0.450, headT: 0.050, plunger: [0.100, 0.170], casing: [0.135, 0.400]}
export const FACE_X = 3.0 // the buffers' faces
export const BEAM = {w: 2.4, h: 0.35, t: 0.30} // chosen
export const SHOE = {l: 0.40, w: 0.14, h: 0.080, span: 2.5} // chosen
export const meta = {id: 'buffer-stop', label: 'Friction buffer stop (on 12 m of track)'}

export function build(b) {
    const lod = b.lod
    b.place(railTrack, 'T', {params: {}})
    const {uc, top} = railOffset(lod)
    const yc = TOR + BUF.h, seg = [48, 24, 12][lod]
    const xh = FACE_X, xp = xh + BUF.headT, xc = xp + BUF.plunger[1], xb = xc + BUF.casing[1], xb1 = xb + BEAM.t
    const parts = []
    for (const [s, sd] of [[1, 'l'], [-1, 'r']]) {
        const z = s * BUF.gap / 2
        parts.push(b.cyl(`head-${sd}`, 'steel-dark', [xh, yc, z], BUF.head / 2, BUF.headT, {axis: 'x', segments: seg}),
            b.cyl(`plunger-${sd}`, 'steel-galv', [xp, yc, z], BUF.plunger[0], BUF.plunger[1], {axis: 'x', segments: seg / 2}),
            b.cyl(`casing-${sd}`, 'steel-dark', [xc, yc, z], BUF.casing[0], BUF.casing[1], {axis: 'x', segments: seg / 2}))
    }
    // the beam, striped across its face: 8 bands of 300 mm, red and white (chosen), each a block of the beam
    const n = 8, bw = BEAM.w / n
    for (let k = 0; k < n; k++) {
        const z0 = -BEAM.w / 2 + k * bw
        parts.push(b.box(`beam-${k}`, k % 2 ? 'paint-white' : 'paint-red', [xb, yc - BEAM.h / 2, z0], [xb1, yc + BEAM.h / 2, z0 + bw]))
    }
    // a red lamp on the beam's top centre: a housing and its lens facing the train
    parts.push(b.box('lamp-box', 'steel-dark', [xb + 0.05, yc + BEAM.h / 2, -0.09], [xb + 0.23, yc + BEAM.h / 2 + 0.18, 0.09]))
    parts.push(b.cyl('lamp-lens', 'led-red', [xb + 0.05 - 0.02, yc + BEAM.h / 2 + 0.09, 0], 0.065, 0.02, {axis: 'x', segments: 24}))
    // each side: an A-frame over its rail. Front shoe under the beam, rear shoe 2.5 m over both; a post from the front
    // shoe to the beam, a raking strut from the beam's back to the rear shoe, a tie along the rail between the shoes
    const xs1 = xb - 0.12, xs2 = xs1 + SHOE.span - SHOE.l
    const yS = TOR + SHOE.h
    for (const [s, sd] of [[1, 'l'], [-1, 'r']]) {
        const z = s * uc // over the rail's centre
        const zh = z - s * 0.150 * Math.sin(Math.atan(1 / 40)) // the head's centre: the rail leans in by 1:40
        for (const [k, x0] of [[1, xs1], [2, xs2]]) {
            // the shoe: a block on the rail head (its crown carries it) with a cheek clear of each side of the head
            const m = boxMesh([x0, top, zh - SHOE.w / 2], [x0 + SHOE.l, yS, zh + SHOE.w / 2])
            for (const c of [-1, 1]) m.merge(boxMesh([x0, top - 0.045, zh + c * 0.053 - 0.012], [x0 + SHOE.l, top - 0.0005, zh + c * 0.053 + 0.012]))
            parts.push(importMesh(b, `shoe-${sd}${k}`, 'steel-dark', m))
        }
        const B = 0.12 // the frame's members: 120 mm box sections (chosen)
        parts.push(importMesh(b, `post-${sd}`, 'steel-dark', boxMesh([xs1 + 0.14, yS, z - B / 2], [xs1 + 0.14 + B, yc - BEAM.h / 2, z + B / 2])))
        parts.push(importMesh(b, `strut-${sd}`, 'steel-dark', barMesh([xb1 - 0.02, yc + BEAM.h / 2 - 0.08, z], [xs2 + SHOE.l / 2, yS + 0.04, z], B, B)))
        parts.push(importMesh(b, `tie-${sd}`, 'steel-dark', boxMesh([xs1 + SHOE.l, yS, z - 0.04], [xs2, yS + 0.10, z + 0.04])))
    }
    parts.push(importMesh(b, 'cross-tie', 'steel-dark', boxMesh([xs1 + 0.14, 1.10, -uc + 0.06], [xs1 + 0.14 + 0.12, 1.22, uc - 0.06])))
    // contacts: every member stands on, or is welded to, the next (Manifold: they touch, no more)
    const welded = (a, c) => { const has = k => [a, c].some(x => x.startsWith(k)); return has('strut') && (has('shoe') || has('tie') || has('beam')) }
    touchAll(b, 'welded frame members on their shoes', parts.filter(p => b._meshes?.has(p)), welded)
    const T = p => `T/${p}`
    b.touches('head-*', 'plunger-*', 'the head is on its plunger')
    b.touches('plunger-*', 'casing-*', 'the plunger stands out of its casing')
    b.touches('casing-*', 'beam-*', 'the casings are bolted to the beam\'s face')
    for (let k = 0; k + 1 < n; k++) b.touches(`beam-${k}`, `beam-${k + 1}`, 'the bands are one beam')
    b.touches('lamp-*', 'beam-*', 'the lamp on the beam'); b.touches('lamp-lens', 'lamp-box', 'the lens in its housing')
    b.touches('post-*', 'beam-*', 'posts welded under the beam')
    b.allowOverlap('strut-*', 'shoe-*', 'the struts\' feet are welded into the rear shoes')
    b.allowOverlap('strut-*', 'tie-*', 'the strut\'s foot is welded over the tie\'s end')
    b.touches('shoe-*', 'T/rail-*', 'the shoes\' cheeks stand clear of the rail\'s head (bolted below it)')
    b.allowOverlap('strut-*', 'beam-*', 'the strut\'s head is welded into the beam\'s back')
    b.touches('shoe-*', 'T/head-*', 'the shoes clamp the rail heads: the shoe bears on the head\'s crown')
    b.allowOverlap('lamp-lens', 'beam-*', 'the lens stands proud of the housing\'s front over the beam')
    for (const k of ['l1', 'l2', 'r1', 'r2']) restsOn(b, `shoe-${k}`, T(`head-${k[0]}`))
    // the buffers: 1750 apart, 1.000 over the top of rail, heads Ø 450
    for (const [s, sd] of [[1, 'l'], [-1, 'r']]) {
        b.landmark(`buffer ${sd}: centre ${s * 875} mm off the track centre`, `head-${sd}`, 'centre', 'z', s * BUF.gap / 2, 1 * MM)
        b.landmark(`buffer ${sd}: centre 1.000 over the top of rail`, `head-${sd}`, 'centre', 'y', yc, 1 * MM)
        b.landmark(`buffer ${sd}: head Ø 450`, `head-${sd}`, 'size', 'z', BUF.head, 1 * MM)
        b.landmark(`buffer ${sd}: face 3.0 m inside the end`, `head-${sd}`, 'min', 'x', FACE_X, 0.5 * MM)
    }
    // the train (GC kinematic: 3.15 wide, 0.10 to 4.70 over the rail) stops at the buffers: up to their faces it is
    // clear; 0.5 mm further it meets both heads and nothing else
    const box = x1 => [[-6, TOR + 0.10, -1.575], [x1, TOR + 4.70, 1.575]]
    probe(b, 'a train up to the buffer faces is clear', ...box(FACE_X - 0.0005))
    const heads = n => n === 'head-l' || n === 'head-r'
    probe(b, 'a train 0.5 mm into the stop meets nothing but the heads', [FACE_X - 0.1, TOR + 0.10, -1.575], [FACE_X + 0.0005, TOR + 4.70, 1.575], {names: n => !heads(n)})
    for (const h of ['head-l', 'head-r']) probe(b, `... and it meets ${h}`, [FACE_X - 0.1, TOR + 0.10, -1.575], [FACE_X + 0.0005, TOR + 4.70, 1.575], {clear: false, names: [h]})
    finishProbes(b)
    b.budget([24000, 7000, 1200][lod])
    return b
}
