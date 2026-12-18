/**
 * chapel (military set, README spec): 3x4 tiles (6 x 8 m). A small stone church: a nave under a steep tiled roof with
 * tall round-headed windows and stepped buttresses, a half-round apse at the back, and a square bell tower at the
 * front: arched belfry open on four sides with the bell in it, corner pinnacles, a tall tiled spire with a gold cross;
 * a team banner over the arched door, a stone cross in front. Moving part: the bell `chapel-bell` (pivot at its axle).
 */
import {finish} from '../lib.mjs'
import {Kit, gableProfile, bannerOutline, roofFit} from './kit.mjs'

const PI = Math.PI

export default async s => {
    const k = new Kit(s, 'ch')
    await k.begin()

    // an arched cutter (box + half cylinder), centred on x, z, sill at y0, along `axis`
    let cuts = 0
    const archCut = async(x, y0, z, w, h, depth, axis = 'z') => {
        const a = `cut-a${++cuts}`, b = `cut-b${cuts}`
        const along = axis === 'z' ? {width: w, depth} : {width: depth, depth: w}
        await k.run({op: 'primitive', type: 'cube', name: a, ...along, height: h - w / 2 + 0.01, position: [x, y0 + (h - w / 2) / 2, z]})
        await k.run({op: 'primitive', type: 'cylinder', name: b, radius: w / 2, depth, axis, segments: 10, position: [x, y0 + h - w / 2, z]})
        return [a, b]
    }

    // ---- nave ----------------------------------------------------------------------------------------------
    k.label = 'nave'
    const N = {x0: -1.9, x1: 1.9, z0: -2.4, z1: 0.95}
    const nx = 0, nz = (N.z0 + N.z1) / 2, nw = N.x1 - N.x0, nd = N.z1 - N.z0
    const plinthY = 0.4, wallTop = 3.6
    await k.box('stone-dark', [nw + 0.4, plinthY, nd + 0.3], [nx, plinthY / 2, nz], {bevel: 0.05})
    await k.box('stone', [nw, wallTop - plinthY, nd], [nx, (plinthY + wallTop) / 2, nz], {bevel: 0.05, name: 'ch-nave'})
    const winZ = [N.z0 + 0.65, nz, N.z1 - 0.65]
    const cutters = []
    for (const z of winZ) for (const x of [N.x1, N.x0]) cutters.push(...await archCut(x, 1.3, z, 0.55, 1.6, 0.4, 'x'))
    await k.run({op: 'boolean', object: 'ch-nave', with: cutters})
    for (const z of winZ) for (const x of [N.x1 - 0.13, N.x0 + 0.13]) {
        await k.box('stone-dark', [0.06, 1.55, 0.56], [x, 1.3 + 0.78, z], {bevel: 0}) // dark glass at the back of the recess
        await k.box('stone-dark', [0.3, 0.12, 0.8], [x + Math.sign(x) * 0.2, 1.24, z], {bevel: 0.02}) // sill
    }
    // stepped buttresses between the windows
    for (const z of [N.z0 + 0.12, (winZ[0] + winZ[1]) / 2, (winZ[1] + winZ[2]) / 2]) for (const sx of [-1, 1]) {
        await k.box('stone', [0.44, 1.9, 0.3], [sx * (nw / 2 + 0.17), plinthY + 0.95, z], {bevel: 0.05})
        await k.box('stone', [0.3, 0.55, 0.26], [sx * (nw / 2 + 0.1), plinthY + 1.9 + 0.27, z], {bevel: 0.05})
    }
    await k.box('stone-dark', [nw + 0.12, 0.2, nd + 0.1], [nx, wallTop - 0.1, nz], {bevel: 0.03}) // cornice
    // steep roof along z
    k.label = 'roof'
    const Rf = roofFit(nw / 2, 0.45, wallTop + 0.05, {t: 0.24, pitch: 55, plateOut: 0.06})
    await k.prism('roof-tile', gableProfile(Rf.half, Rf.eaveY, Rf.ridgeY, Rf.t, {courses: 6, step: 0.07}), -(N.z1 + 0.2), -(N.z0 - 0.35), {rotY: PI / 2})
    await k.box('stone-dark', [0.3, 0.24, nd + 0.55], [nx, Rf.ridgeY + 0.03, nz - 0.07], {bevel: 0.05})
    await k.prism('stone', [[-nw / 2, wallTop - 0.2], [nw / 2, wallTop - 0.2], [nw / 2, Rf.under(nw / 2) - 0.03], [0, Rf.under(0) - 0.03], [-nw / 2, Rf.under(nw / 2) - 0.03]],
        -(N.z0 + 0.3), -N.z0, {rotY: PI / 2})
    // apse: a half-round of stone with a half-cone roof
    k.label = 'apse'
    const Ar = 1.3
    await k.run({op: 'lathe', name: 'ch-apse', profile: [[0, 0], [Ar + 0.2, 0], [Ar + 0.2, plinthY], [Ar, plinthY], [Ar, wallTop - 0.4], [0, wallTop - 0.4]],
        segments: 10, angle: PI, position: [nx, 0, N.z0], rotation: [0, PI / 2, 0]})
    k.tag('ch-apse', 'stone')
    await k.run({op: 'lathe', name: 'ch-apse-roof', profile: [[0, wallTop - 0.5], [Ar + 0.25, wallTop - 0.5], [Ar + 0.25, wallTop - 0.3], [0, Rf.ridgeY - 0.9]],
        segments: 10, angle: PI, position: [nx, 0, N.z0], rotation: [0, PI / 2, 0]})
    k.tag('ch-apse-roof', 'roof-tile')

    // ---- bell tower ------------------------------------------------------------------------------------------
    k.label = 'tower'
    const T = {z: N.z1 + 1.05, w: 2.3, top: 7.2}
    await k.box('stone-dark', [T.w + 0.5, plinthY + 0.2, T.w + 0.5], [0, (plinthY + 0.2) / 2, T.z], {bevel: 0.05})
    await k.box('stone', [T.w + 0.2, 1.2, T.w + 0.2], [0, plinthY + 0.6, T.z], {bevel: 0.05})
    await k.box('stone', [T.w, T.top - plinthY, T.w], [0, (T.top + plinthY) / 2, T.z], {bevel: 0.05, name: 'ch-tower'})
    const bel = 5.0, belH = 1.6
    const tc = [...await archCut(0, plinthY, T.z + T.w / 2, 1.2, 2.5, 0.5, 'z'), // door
        ...await archCut(0, bel, T.z, 0.95, belH, T.w + 0.4, 'z'), ...await archCut(0, bel, T.z, 0.95, belH, T.w + 0.4, 'x'),
        ...await archCut(0, 3.0, T.z + T.w / 2, 0.36, 1.0, 0.4, 'z')]
    await k.run({op: 'boolean', object: 'ch-tower', with: tc})
    for (const y of [bel - 0.2, T.top]) await k.box('stone-dark', [T.w + 0.16, 0.2, T.w + 0.16], [0, y, T.z], {bevel: 0.03})
    await k.box('stone-dark', [0.08, 0.95, 0.38], [0, 3.48, T.z + T.w / 2 - 0.18], {bevel: 0, rot: [0, PI / 2, 0]})
    // door: timber leaves with a round head, iron-dark straps
    const dz = T.z + T.w / 2 - 0.16
    await k.plate('timber', [[-0.6, 0], [0.6, 0], [0.6, 1.9], ...Array.from({length: 5}, (_, i) => { const a = PI * (i + 1) / 6; return [0.6 * Math.cos(a), 1.9 + 0.6 * Math.sin(a)] }), [-0.6, 1.9]],
        0.12, [0, plinthY, dz], {bevel: 0.02})
    for (const y of [0.6, 1.6]) await k.box('stone-dark', [1.1, 0.08, 0.05], [0, plinthY + y, dz + 0.08], {bevel: 0})
    await k.box('stone-dark', [1.6, 0.16, 0.45], [0, 0.08, T.z + T.w / 2 + 0.45], {bevel: 0.03}) // step
    // team banner over the door
    await k.rod('timber', [-0.62, 4.6, T.z + T.w / 2 + 0.1], [0.62, 4.6, T.z + T.w / 2 + 0.1], 0.045, {segments: 5})
    await k.plate('team', bannerOutline(1.0, 1.55, 0.3), 0.05, [0, 4.6, T.z + T.w / 2 + 0.06])
    // corner pinnacles and the spire with a gold cross
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        await k.box('stone', [0.36, 0.5, 0.36], [sx * (T.w / 2 - 0.1), T.top + 0.35, T.z + sz * (T.w / 2 - 0.1)], {bevel: 0.03})
        await k.lathe('stone-dark', [[0, 0], [0.3, 0], [0, 0.75]], [sx * (T.w / 2 - 0.1), T.top + 0.6, T.z + sz * (T.w / 2 - 0.1)], {segments: 4, rot: [0, PI / 4, 0]})
    }
    const spR = (T.w / 2 - 0.05) * Math.SQRT2, spTop = T.top + 4.0
    await k.lathe('roof-tile', [[0, 0], [spR, 0], [spR - 0.05, 0.15], [0, spTop - T.top - 0.1]], [0, T.top + 0.1, T.z], {segments: 4, rot: [0, PI / 4, 0]})
    await k.lathe('gold', [[0, 0], [0.12, 0], [0.12, 0.05], [0, 0.22]], [0, spTop - 0.05, T.z], {segments: 6})
    await k.box('gold', [0.09, 0.9, 0.09], [0, spTop + 0.55, T.z], {bevel: 0.015})
    await k.box('gold', [0.5, 0.09, 0.09], [0, spTop + 0.72, T.z], {bevel: 0.015})

    // ---- the bell (moving part), hung from a timber headstock on a beam across the belfry ---------------------
    k.label = 'bell'
    const axleY = bel + belH - 0.3
    await k.box('timber', [T.w - 0.1, 0.2, 0.2], [0, axleY + 0.05, T.z], {bevel: 0.02})
    const parts = [
        await k.lathe('gold', [[0, 0], [0.42, 0], [0.4, 0.07], [0.3, 0.22], [0.25, 0.55], [0.18, 0.68], [0, 0.7]], [0, axleY - 0.95, T.z], {segments: 12}),
        await k.box('timber', [0.5, 0.2, 0.24], [0, axleY - 0.18, T.z], {bevel: 0.02}),
        await k.lathe('gold', [[0, 0], [0.07, 0], [0.07, 0.3], [0, 0.3]], [0, axleY - 1.05, T.z], {segments: 6}),
    ]
    await k.group('chapel-bell', parts, [0, axleY, T.z])

    // ---- a stone cross in front --------------------------------------------------------------
    k.label = 'yard'
    const X = {x: 1.95, z: 2.9}
    await k.box('stone-dark', [0.7, 0.3, 0.7], [X.x, 0.15, X.z], {bevel: 0.04})
    await k.box('stone', [0.28, 1.6, 0.22], [X.x, 0.3 + 0.8, X.z], {bevel: 0.04})
    await k.box('stone', [0.8, 0.24, 0.22], [X.x, 1.45, X.z], {bevel: 0.04})
    await k.run({op: 'lathe', name: 'ch-ring', profile: [[0.24, 0], [0.32, 0], [0.32, 0.12], [0.24, 0.12]], segments: 10, position: [X.x, 1.45, X.z - 0.06], rotation: [PI / 2, 0, 0]})
    k.tag('ch-ring', 'stone')

    await k.checkSolids()
    await k.paintAll()
    await k.deliver('chapel', ['chapel-bell'])
    await finish(s)
}
