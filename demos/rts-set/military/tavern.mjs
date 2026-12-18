/**
 * tavern (military set, README spec): 3x3 tiles (6 x 6 m). A two-storey inn: stone ground floor with an arched door
 * and a shuttered window, a jettied timber-framed plaster upper floor on joist ends, a steep tiled roof with a tall
 * stone chimney; team-painted shutters, a big hanging sign with a tankard on a signpost in the yard, barrels, a keg
 * on its cradle, a bench and a table outside. Moving part: the sign `tavern-sign` (pivot at its hooks).
 */
import {finish} from '../lib.mjs'
import {Kit, gableProfile, roofFit} from './kit.mjs'

const PI = Math.PI

export default async s => {
    const k = new Kit(s, 'tv')
    await k.begin()

    // ---- ground floor: stone ---------------------------------------------------------------------------------
    k.label = 'ground'
    const G = {x0: -2.3, x1: 2.3, z0: -2.3, z1: 0.9}
    const gx = 0, gz = (G.z0 + G.z1) / 2, gw = G.x1 - G.x0, gd = G.z1 - G.z0
    const plinthY = 0.3, floor1 = 2.7
    await k.box('stone', [gw + 0.4, plinthY, gd + 0.4], [gx, plinthY / 2, gz], {bevel: 0.05})
    await k.box('stone', [gw, floor1 - plinthY, gd], [gx, (plinthY + floor1) / 2, gz], {bevel: 0.05, name: 'tv-ground'})
    const doorX = -0.9, doorW = 1.1, doorH = 2.2
    await k.run({op: 'primitive', type: 'cube', name: 'cut-door', width: doorW, height: doorH - doorW / 2 + 0.01, depth: 0.5,
        position: [doorX, plinthY + (doorH - doorW / 2) / 2, G.z1]})
    await k.run({op: 'primitive', type: 'cylinder', name: 'cut-arch', radius: doorW / 2, depth: 0.5, axis: 'z', segments: 10,
        position: [doorX, plinthY + doorH - doorW / 2, G.z1]})
    await k.run({op: 'primitive', type: 'cube', name: 'cut-win', width: 1.3, height: 0.95, depth: 0.4, position: [1.05, 1.55, G.z1]})
    await k.run({op: 'boolean', object: 'tv-ground', with: ['cut-door', 'cut-arch', 'cut-win']})
    const dz = G.z1 - 0.15
    await k.plate('timber', [[-doorW / 2, 0], [doorW / 2, 0], [doorW / 2, doorH - doorW / 2],
        ...Array.from({length: 5}, (_, i) => { const a = PI * (i + 1) / 6; return [doorW / 2 * Math.cos(a), doorH - doorW / 2 + doorW / 2 * Math.sin(a)] }),
        [-doorW / 2, doorH - doorW / 2]], 0.1, [doorX, plinthY, dz], {bevel: 0.02})
    for (const y of [0.5, 1.5]) await k.box('timber-light', [doorW - 0.15, 0.1, 0.05], [doorX, plinthY + y, dz + 0.07], {bevel: 0})
    await k.box('stone', [doorW + 0.6, 0.16, 0.5], [doorX, 0.08, G.z1 + 0.4], {bevel: 0.03})
    // shop window: dark pane, mullion, sill, two shutters standing open
    await k.box('timber', [1.3, 0.95, 0.06], [1.05, 1.55, G.z1 - 0.17], {bevel: 0})
    await k.box('timber-light', [0.08, 0.95, 0.08], [1.05, 1.55, G.z1 - 0.12], {bevel: 0})
    await k.box('timber-light', [1.6, 0.12, 0.3], [1.05, 1.02, G.z1 + 0.06], {bevel: 0.02})
    await k.box('timber-light', [1.5, 0.14, 0.14], [1.05, 2.1, G.z1 + 0.03], {bevel: 0.02})
    for (const sx of [-1, 1]) await k.box('timber-light', [0.62, 0.95, 0.06], [1.05 + sx * 0.99, 1.55, G.z1 + 0.05], {bevel: 0.015})

    // ---- upper floor: jettied plaster box with timber framing --------------------------------------------------
    k.label = 'upper'
    const U = {x0: -2.6, x1: 2.6, z0: -2.45, z1: 1.3}
    const ux = 0, uz = (U.z0 + U.z1) / 2, uw = U.x1 - U.x0, ud = U.z1 - U.z0
    const floor2 = floor1 + 0.25, top = floor2 + 2.3
    // joist ends under the jetty, a floor beam
    await k.box('timber', [uw + 0.1, 0.25, ud + 0.1], [ux, floor1 + 0.125, uz], {bevel: 0.04})
    for (let i = 0; i < 7; i++) await k.box('timber', [0.16, 0.16, 0.3], [U.x0 + 0.4 + i * (uw - 0.8) / 6, floor1 - 0.06, U.z1 - 0.1], {bevel: 0})
    await k.box('plaster', [uw, top - floor2, ud], [ux, (floor2 + top) / 2, uz], {bevel: 0.04})
    const f = U.z1 + 0.03 // framing sits proud of the front plaster
    const postX = [U.x0 + 0.1, -1.3, 0, 1.3, U.x1 - 0.1]
    for (const x of postX) await k.box('timber', [0.2, top - floor2, 0.1], [x, (floor2 + top) / 2, f], {bevel: 0})
    for (const y of [floor2 + 0.1, top - 0.1]) await k.box('timber', [uw + 0.04, 0.2, 0.1], [ux, y, f], {bevel: 0})
    for (const [x0, x1] of [[U.x0 + 0.1, -1.3], [1.3, U.x1 - 0.1]]) {
        await k.beam('timber', [x0, floor2 + 0.2, f], [x1, top - 0.2, f], 0.1, {h: 0.16, bevel: 0, roll: PI / 2})
    }
    // two front windows between the middle posts
    for (const x of [-0.65, 0.65]) {
        await k.box('timber', [0.75, 0.85, 0.1], [x, floor2 + 1.2, f + 0.02], {bevel: 0.02})
        await k.box('timber-light', [0.62, 0.72, 0.08], [x, floor2 + 1.2, f + 0.05], {bevel: 0})
        await k.box('timber', [0.06, 0.72, 0.06], [x, floor2 + 1.2, f + 0.1], {bevel: 0})
        await k.box('timber', [0.62, 0.06, 0.06], [x, floor2 + 1.2, f + 0.1], {bevel: 0})
        await k.box('timber', [0.9, 0.1, 0.2], [x, floor2 + 0.73, f + 0.08], {bevel: 0})
        for (const sx of [-1, 1]) await k.box('team', [0.36, 0.8, 0.06], [x + sx * 0.58, floor2 + 1.2, f + 0.07], {bevel: 0.015})
    }
    // east side framing (the camera sees it)
    const e = U.x1 + 0.03
    for (const z of [U.z0 + 0.1, uz, U.z1 - 0.1]) await k.box('timber', [0.1, top - floor2, 0.2], [e, (floor2 + top) / 2, z], {bevel: 0})
    for (const y of [floor2 + 0.1, top - 0.1]) await k.box('timber', [0.1, 0.2, ud + 0.04], [e, y, uz], {bevel: 0})
    await k.beam('timber', [e, floor2 + 0.2, U.z0 + 0.15], [e, top - 0.2, uz - 0.1], 0.1, {h: 0.16, bevel: 0})
    await k.box('timber', [0.1, 0.8, 0.7], [e + 0.02, floor2 + 1.2, (uz + U.z1) / 2], {bevel: 0.02})
    await k.box('timber-light', [0.08, 0.66, 0.56], [e + 0.05, floor2 + 1.2, (uz + U.z1) / 2], {bevel: 0})

    // ---- roof and chimney -------------------------------------------------------------------------------------
    k.label = 'roof'
    const Rf = roofFit(ud / 2, 0.45, top + 0.05, {t: 0.24, pitch: 50, plateOut: 0.03})
    const rx0 = U.x0 - 0.3, rx1 = U.x1 + 0.3
    await k.prism('roof-tile', gableProfile(Rf.half, Rf.eaveY, Rf.ridgeY, Rf.t, {courses: 5, step: 0.07}).map(([z, y]) => [z + uz, y]), rx0, rx1)
    await k.box('timber', [rx1 - rx0 + 0.12, 0.22, 0.3], [ux, Rf.ridgeY + 0.02, uz], {bevel: 0.05})
    for (const x of [rx0 - 0.02, rx1 + 0.02]) for (const sz of [-1, 1]) {
        await k.beam('timber', [x, Rf.eaveY - 0.1, uz + sz * Rf.half], [x, Rf.ridgeY - 0.06, uz], 0.12, {h: 0.22})
    }
    for (const x of [U.x0, U.x1 - 0.2]) {
        await k.prism('plaster', [[uz - ud / 2, top - 0.05], [uz + ud / 2, top - 0.05], [uz + ud / 2, Rf.under(ud / 2) - 0.03], [uz, Rf.under(0) - 0.03],
            [uz - ud / 2, Rf.under(ud / 2) - 0.03]], x, x + 0.2)
    }
    // east gable framing: tie beam, king post, struts
    await k.box('timber', [0.1, Rf.under(0) - top - 0.25, 0.2], [U.x1 + 0.03, (top + Rf.under(0) - 0.05) / 2, uz], {bevel: 0})
    for (const d of [-1, 1]) await k.beam('timber', [U.x1 + 0.03, top + 0.05, uz + d * 0.15], [U.x1 + 0.03, Rf.under(1.0) - 0.08, uz + d * 1.0], 0.1, {h: 0.14, bevel: 0})
    // chimney up the west end
    const Cx = U.x0 + 0.5, Cz = uz - 0.6
    await k.box('stone', [0.9, Rf.ridgeY + 1.3 - plinthY, 0.9], [Cx - 0.3, (plinthY + Rf.ridgeY + 1.3) / 2, Cz], {bevel: 0.05})
    await k.box('stone', [1.1, 0.25, 1.1], [Cx - 0.3, Rf.ridgeY + 1.3, Cz], {bevel: 0.04})
    await k.box('stone', [0.5, 0.3, 0.5], [Cx - 0.3, Rf.ridgeY + 1.55, Cz], {bevel: 0.03})

    // ---- signpost in the yard (the sign is the moving part): post, arm, brace, a team board with a tankard ------
    k.label = 'sign'
    const P = {x: 2.55, z: 2.45}
    await k.box('stone', [0.5, 0.25, 0.5], [P.x, 0.125, P.z], {bevel: 0.04})
    await k.box('timber', [0.22, 3.4, 0.22], [P.x, 0.25 + 1.7, P.z], {bevel: 0.03})
    await k.lathe('timber', [[0, 0], [0.17, 0], [0.17, 0.05], [0, 0.25]], [P.x, 3.65, P.z], {segments: 4, rot: [0, PI / 4, 0]})
    await k.beam('timber', [P.x + 0.15, 3.3, P.z], [P.x - 1.6, 3.3, P.z], 0.12, {h: 0.16, bevel: 0.02})
    await k.beam('timber', [P.x, 2.6, P.z], [P.x - 0.7, 3.25, P.z], 0.1, {h: 0.1, bevel: 0})
    const pivot = [P.x - 1.0, 3.22, P.z]
    const sign = []
    for (const dx of [-0.4, 0.4]) sign.push(await k.rod('timber', [pivot[0] + dx, pivot[1], P.z], [pivot[0] + dx, pivot[1] - 0.25, P.z], 0.025, {segments: 4}))
    sign.push(await k.box('timber', [1.25, 0.12, 0.12], [pivot[0], pivot[1] - 0.26, P.z], {bevel: 0.02}))
    sign.push(await k.box('team', [1.15, 0.95, 0.08], [pivot[0], pivot[1] - 0.8, P.z], {bevel: 0.03}))
    const mug = [[-0.25, 0.3], [0.18, 0.3], [0.18, -0.27], [-0.25, -0.27]]
    const handle = [[0.18, 0.18], [0.36, 0.18], [0.36, -0.15], [0.18, -0.15], [0.18, -0.05], [0.27, -0.05], [0.27, 0.08], [0.18, 0.08]]
    const foam = [[-0.27, 0.3], [0.2, 0.3], [0.2, 0.4], [0.06, 0.46], [-0.14, 0.44], [-0.27, 0.38]]
    for (const sz of [-1, 1]) {
        const at = [pivot[0] - 0.06, pivot[1] - 0.8, P.z + sz * 0.06]
        sign.push(await k.plate('timber-light', mug, 0.05, at, {bevel: 0}))
        sign.push(await k.plate('timber-light', handle, 0.05, at, {bevel: 0}))
        sign.push(await k.plate('plaster', foam, 0.05, [at[0], at[1], P.z + sz * 0.065], {bevel: 0}))
    }
    await k.group('tavern-sign', sign, pivot)

    // ---- outside: barrels, a keg on a cradle, bench and table --------------------------------------------------
    k.label = 'props'
    const barrel = async(x, y, z, rot) => {
        await k.lathe('timber-light', [[0, 0], [0.28, 0], [0.33, 0.2], [0.33, 0.5], [0.28, 0.7], [0, 0.7]], [x, y, z], {segments: 10, ...(rot ? {rot} : {})})
    }
    await barrel(-2.0, 0, 1.65)
    await barrel(-1.35, 0, 1.85)
    await barrel(-1.68, 0.7, 1.75)
    for (const [x, z] of [[-2.0, 1.65], [-1.35, 1.85]]) for (const y of [0.12, 0.5]) await k.lathe('timber', [[0, 0], [0.32, 0], [0.335, 0.05], [0, 0.07]], [x, y, z], {segments: 10})
    // keg on a cradle with a tap, by the window
    for (const dz of [-0.3, 0.3]) await k.box('timber', [0.7, 0.35, 0.1], [2.62, 0.17, -0.6 + dz], {bevel: 0})
    await barrel(2.62, 0.62, -0.95, [PI / 2, 0, 0])
    for (const dz of [0.12, 0.5]) await k.lathe('timber', [[0, 0], [0.32, 0], [0.335, 0.05], [0, 0.07]], [2.62, 0.62, -0.95 + dz], {segments: 10, rot: [PI / 2, 0, 0]})
    // table and bench under the window
    await k.box('timber-light', [1.3, 0.1, 0.7], [0.55, 0.78, 2.3], {bevel: 0.025})
    for (const dx of [-0.5, 0.5]) await k.box('timber', [0.1, 0.73, 0.5], [0.55 + dx, 0.365, 2.3], {bevel: 0})
    await k.box('timber-light', [1.3, 0.08, 0.32], [0.55, 0.45, 1.65], {bevel: 0.02})
    for (const dx of [-0.5, 0.5]) await k.box('timber', [0.08, 0.41, 0.26], [0.55 + dx, 0.205, 1.65], {bevel: 0})
    for (const dx of [-0.3, 0.25]) await k.lathe('timber-light', [[0, 0], [0.07, 0], [0.08, 0.16], [0, 0.16]], [0.55 + dx, 0.83, 2.35], {segments: 6})

    await k.checkSolids()
    await k.paintAll()
    await k.deliver('tavern', ['tavern-sign'])
    await finish(s)
}
