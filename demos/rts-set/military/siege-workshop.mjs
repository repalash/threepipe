/**
 * siege-workshop (military set, README spec): 4x4 tiles (8 x 8 m). A tall open-gabled timber shed (ridge front to
 * back, the whole front gable open on a big truss) beside a half-built trebuchet frame in the yard: sleepers, two
 * A-frames, the axle, the long arm leaning in it, an empty counterweight box. A jib crane lifts a beam over it. A log
 * pile, squared timbers under a team tarp, a spare wheel leaning on the shed, rope coils. Moving part: the crane
 * `siege-workshop-crane` (mast, jib, rope and load; pivot at the mast foot, turns about +Y).
 */
import {finish} from '../lib.mjs'
import {Kit, gableProfile, bannerOutline, roofFit} from './kit.mjs'

const PI = Math.PI

export default async s => {
    const k = new Kit(s, 'sw')
    await k.begin()

    // ---- shed ------------------------------------------------------------------------------------------------
    k.label = 'shed'
    const W = {x0: -3.4, x1: 0.8, z0: -3.4, z1: 0.7}
    const wx = (W.x0 + W.x1) / 2, wz = (W.z0 + W.z1) / 2, ww = W.x1 - W.x0, wd = W.z1 - W.z0
    const plinthY = 0.25, top = 3.7
    await k.box('stone', [ww + 0.35, plinthY, wd + 0.35], [wx, plinthY / 2, wz], {bevel: 0.05})
    await k.box('timber-light', [ww - 0.1, 0.1, wd - 0.1], [wx, plinthY + 0.05, wz], {bevel: 0.02})
    const px = [W.x0 + 0.14, wx, W.x1 - 0.14], pz = [W.z0 + 0.14, wz - 0.7, wz + 0.7, W.z1 - 0.14]
    for (const x of [px[0], px[2]]) for (const z of pz) await k.box('timber', [0.3, top - plinthY, 0.3], [x, (plinthY + top) / 2, z], {bevel: 0.04})
    await k.box('timber', [0.3, top - plinthY, 0.3], [wx, (plinthY + top) / 2, W.z0 + 0.14], {bevel: 0.04})
    // wall plates, back wall of planks, half-height plank side walls
    for (const x of [px[0], px[2]]) await k.box('timber', [0.3, 0.3, wd + 0.2], [x, top + 0.15, wz], {bevel: 0.04})
    await k.box('timber-light', [ww - 0.3, top - plinthY - 0.1, 0.14], [wx, (plinthY + top) / 2, W.z0 + 0.14], {bevel: 0.03})
    for (const x of [px[0], px[2]]) {
        await k.box('timber-light', [0.12, 1.3, wd - 0.9], [x, plinthY + 0.65, wz - 0.3], {bevel: 0.03})
        await k.box('timber', [0.18, 0.14, wd - 0.6], [x, plinthY + 1.35, wz - 0.3], {bevel: 0})
    }
    // knee braces along the sides
    for (const x of [px[0], px[2]]) for (const z of pz) for (const d of [-1, 1]) {
        if ((z === pz[0] && d < 0) || (z === pz[3] && d > 0)) continue
        await k.beam('timber', [x, top - 0.6, z], [x, top, z + d * 0.6], 0.14, {h: 0.14, bevel: 0})
    }
    // roof: tile gable, ridge front to back, big open front gable with a truss
    const Rf = roofFit(ww / 2, 0.45, top + 0.3, {t: 0.24, pitch: 40, plateOut: 0.15})
    await k.prism('roof-tile', gableProfile(Rf.half, Rf.eaveY, Rf.ridgeY, Rf.t, {courses: 5, step: 0.07}), -(W.z1 + 0.5), -(W.z0 - 0.4),
        {rotY: PI / 2, pos: [wx, 0, 0]})
    await k.box('timber', [0.3, 0.22, wd + 1.05], [wx, Rf.ridgeY + 0.02, wz + 0.05], {bevel: 0.05})
    for (const d of [-1, 1]) await k.beam('timber', [wx + d * Rf.half, Rf.eaveY - 0.1, W.z1 + 0.52], [wx, Rf.ridgeY - 0.06, W.z1 + 0.52], 0.12, {h: 0.24})
    for (const z of [W.z1 - 0.14, W.z0 + 0.14]) {
        await k.box('timber', [ww + 0.2, 0.26, 0.26], [wx, top + 0.15, z], {bevel: 0.04})
        await k.box('timber', [0.24, Rf.under(0) - top - 0.35, 0.24], [wx, (top + 0.3 + Rf.under(0) - 0.03) / 2, z], {bevel: 0})
        for (const d of [-1, 1]) await k.beam('timber', [wx + d * 0.12, top + 0.4, z], [wx + d * 1.2, Rf.under(1.2) - 0.12, z], 0.16, {h: 0.16, bevel: 0})
    }
    await k.prism('timber-light', [[-ww / 2, top + 0.28], [ww / 2, top + 0.28], [ww / 2, Rf.under(ww / 2) - 0.03], [0, Rf.under(0) - 0.03], [-ww / 2, Rf.under(ww / 2) - 0.03]]
        .map(([x, y]) => [x + wx, y]), -(W.z0 + 0.12), -(W.z0 - 0.02), {rotY: PI / 2})
    // team pennant on the front gable apex
    await k.rod('timber', [wx, Rf.ridgeY - 0.1, W.z1 + 0.55], [wx, Rf.ridgeY + 1.3, W.z1 + 0.55], 0.05, {segments: 5})
    await k.plate('team', [[0, 0], [1.1, -0.22], [0.9, -0.36], [1.1, -0.5], [0, -0.7]], 0.05, [wx + 0.04, Rf.ridgeY + 1.25, W.z1 + 0.55])
    // inside: a trestle with a half-shaped beam, so the open gable shows work
    for (const x of [wx - 0.9, wx + 0.9]) for (const d of [-0.3, 0.3]) await k.beam('timber', [x, plinthY, -0.9 + d], [x, plinthY + 0.8, -0.9], 0.1, {h: 0.1, bevel: 0})
    await k.box('timber-light', [2.6, 0.3, 0.3], [wx, plinthY + 0.95, -0.9], {bevel: 0.04})

    // ---- half-built trebuchet frame in the yard ---------------------------------------------------------------
    k.label = 'trebuchet'
    const T = {x: 2.4, z: -0.6}
    for (const dx of [-0.75, 0.75]) {
        const x = T.x + dx
        await k.box('timber', [0.3, 0.3, 3.6], [x, 0.15, T.z], {bevel: 0.04})
        for (const dz of [-1.3, 1.3]) await k.beam('timber', [x, 0.25, T.z + dz], [x, 3.15, T.z], 0.24, {h: 0.24, bevel: 0.03})
        await k.box('timber', [0.26, 0.24, 1.6], [x, 1.45, T.z], {bevel: 0})
    }
    for (const dz of [-1.5, 1.5]) await k.box('timber', [1.8, 0.24, 0.26], [T.x, 0.42, T.z + dz], {bevel: 0.03})
    await k.post('timber-light', 0.14, 2.0, [T.x - 1.0, 3.05, T.z], {segments: 8, rot: [0, 0, -PI / 2], chamfer: 0.03}) // axle
    for (const dx of [-1.0, 1.0]) await k.lathe('rope', [[0, 0], [0.18, 0], [0.18, 0.14], [0, 0.14]], [T.x + dx * 0.95, 3.05, T.z], {segments: 8, rot: [0, 0, -PI / 2]})
    // the arm, leaning through the frame from the ground, its sling rope hanging off the tip
    const armA = [T.x, 0.2, T.z + 2.35], armB = [T.x, 4.3, T.z - 1.5]
    await k.beam('timber-light', armA, armB, 0.24, {h: 0.3, bevel: 0.04})
    await k.rod('rope', [T.x, 4.28, T.z - 1.48], [T.x + 0.05, 2.9, T.z - 1.65], 0.03, {segments: 4})
    // empty counterweight box beside the frame
    const Cb = {x: T.x + 0.1, z: T.z - 2.7}
    for (const [dx, dz] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) await k.box('timber', [0.16, 1.0, 0.16], [Cb.x + dx, 0.5, Cb.z + dz], {bevel: 0})
    for (const y of [0.15, 0.95]) {
        for (const dz of [-0.4, 0.4]) await k.box('timber-light', [1.15, 0.16, 0.1], [Cb.x, y, Cb.z + dz], {bevel: 0})
        for (const dx of [-0.5, 0.5]) await k.box('timber-light', [0.1, 0.16, 0.95], [Cb.x + dx, y, Cb.z], {bevel: 0})
    }

    // ---- jib crane (moving part) lifting a beam over the frame -------------------------------------------------
    k.label = 'crane'
    const Cr = {x: 0.9, z: 2.6}
    await k.box('stone', [0.9, 0.3, 0.9], [Cr.x, 0.15, Cr.z], {bevel: 0.05})
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await k.beam('timber', [Cr.x + dx * 0.7, 0.3, Cr.z + dz * 0.7], [Cr.x, 1.4, Cr.z], 0.14, {h: 0.14, bevel: 0})
    const crane = []
    crane.push(await k.box('timber', [0.3, 5.2, 0.3], [Cr.x, 0.3 + 2.6, Cr.z], {bevel: 0.04}))
    const tip = [Cr.x + 2.4, 5.0, Cr.z - 1.3]
    crane.push(await k.beam('timber', [Cr.x, 5.1, Cr.z], tip, 0.22, {h: 0.26, extend: 0.2}))
    crane.push(await k.beam('timber', [Cr.x, 3.3, Cr.z], [Cr.x + 1.7, 5.03, Cr.z - 0.53], 0.14, {h: 0.14, bevel: 0}))
    crane.push(await k.lathe('timber-light', [[0, 0], [0.15, 0], [0.15, 0.1], [0, 0.1]], [tip[0] - 0.1, tip[1] - 0.2, tip[2] - 0.05], {segments: 8, rot: [PI / 2, 0, 0]}))
    const hookY = 1.55
    crane.push(await k.rod('rope', [tip[0] - 0.1, tip[1] - 0.25, tip[2]], [tip[0] - 0.1, hookY + 0.2, tip[2]], 0.03, {segments: 4}))
    crane.push(await k.box('timber', [0.18, 0.3, 0.14], [tip[0] - 0.1, hookY + 0.12, tip[2]], {bevel: 0.03}))
    for (const d of [-1, 1]) crane.push(await k.rod('rope', [tip[0] - 0.1, hookY, tip[2]], [tip[0] - 0.1, hookY - 0.55, tip[2] + d * 0.55], 0.025, {segments: 4}))
    crane.push(await k.box('timber-light', [0.26, 0.26, 2.0], [tip[0] - 0.1, hookY - 0.68, tip[2]], {bevel: 0.04}))
    crane.push(await k.rod('timber', [Cr.x, 5.45, Cr.z], [Cr.x, 6.3, Cr.z], 0.04, {segments: 5}))
    crane.push(await k.plate('team', bannerOutline(0.45, 0.75, 0.2), 0.05, [Cr.x - 0.26, 6.25, Cr.z]))
    await k.group('siege-workshop-crane', crane, [Cr.x, 0.3, Cr.z])

    // ---- materials: log pile, squared timbers under a team tarp, a spare wheel, rope coils --------------------
    k.label = 'stock'
    const L = {x: -2.4, z: 2.3}
    const logs = [[-0.42, 0.2], [0, 0.2], [0.42, 0.2], [-0.21, 0.55], [0.21, 0.55], [0, 0.9]]
    for (const [dz, y] of logs) {
        await k.post('timber', 0.2, 2.6, [L.x - 1.3, y, L.z + dz * 1.0], {segments: 7, rot: [0, 0, -PI / 2], chamfer: 0.04})
        await k.post('timber-light', 0.15, 2.64, [L.x - 1.32, y, L.z + dz * 1.0], {segments: 7, rot: [0, 0, -PI / 2], chamfer: 0})
    }
    for (const dx of [-0.9, 0.9]) await k.box('timber', [0.14, 0.7, 0.14], [L.x + dx, 0.35, L.z + 0.6], {bevel: 0})
    // squared timbers stacked crosswise with a team tarp thrown over the top
    const Q = {x: -1.3, z: 1.65}
    for (const [i, y] of [0.12, 0.36, 0.6].entries()) for (const d of [-0.35, 0, 0.35]) {
        await k.box('timber-light', i % 2 ? [0.22, 0.22, 1.8] : [1.8, 0.22, 0.22], [Q.x + (i % 2 ? d : 0), y, Q.z + (i % 2 ? 0 : d)], {bevel: 0.02})
    }
    await k.prism('team', [[-0.65, 0.72], [0.65, 0.72], [0.72, 0.25], [0.66, 0.25], [0.6, 0.78], [-0.6, 0.78], [-0.66, 0.25], [-0.72, 0.25]]
        .map(([z, y]) => [z + Q.z, y + 0.02]), Q.x - 0.7, Q.x + 0.5, {bevel: 0.015})
    // spare wheel leaning on the shed's east side
    const Wh = {x: W.x1 + 0.35, y: 0.75, z: -2.3}
    await k.run({op: 'primitive', type: 'torus', name: 'sw-wheel', radius: 0.68, tubeRadius: 0.1, segments: 14, tubeSegments: 5,
        position: [Wh.x, Wh.y, Wh.z], rotation: [0, 0, PI / 2 - 0.25]})
    k.tag('sw-wheel', 'timber')
    await k.post('timber-light', 0.16, 0.3, [Wh.x - 0.15 * Math.cos(0.25), Wh.y - 0.15 * Math.sin(0.25) + 0.0, Wh.z], {segments: 8, rot: [0, 0, -PI / 2 - 0.25]})
    for (let i = 0; i < 4; i++) {
        const a = i * PI / 4
        const u = [0, Math.cos(a) * 0.62, Math.sin(a) * 0.62]
        const tilt = v => [Wh.x + v[1] * Math.sin(0.25), Wh.y + v[1] * Math.cos(0.25), Wh.z + v[2]]
        await k.beam('timber-light', tilt([0, -u[1], -u[2]]), tilt(u), 0.08, {h: 0.06, bevel: 0})
    }
    // rope coils
    for (const [x, z, y] of [[0.9, 1.3, 0.09], [1.05, 1.0, 0.09], [0.98, 1.15, 0.27]]) {
        const name = k.id()
        await k.run({op: 'primitive', type: 'torus', name, radius: 0.28, tubeRadius: 0.09, segments: 10, tubeSegments: 5, position: [x, y, z]})
        k.tag(name, 'rope')
    }

    await k.checkSolids()
    await k.paintAll()
    await k.deliver('siege-workshop', ['siege-workshop-crane'])
    await finish(s)
}
