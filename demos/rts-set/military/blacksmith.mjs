/**
 * blacksmith (military set, README spec): 3x3 tiles (6 x 6 m). A stone workshop under a tiled gable, open at the
 * front on posts; at its front-left corner a huge stone chimney stack rises from an open forge: a glowing fireplace in
 * the stack's foot and a hearth table of coals in front of it, bellows beside it, a team banner high on the stack.
 * In the yard: anvil on a stump with a glowing blade, quench barrel, grindstone, iron bars; a weapon rack on the east
 * side and a hanging team sign. No moving parts.
 */
import {finish} from '../lib.mjs'
import {Kit, gableProfile, bannerOutline, heaterOutline, roofFit} from './kit.mjs'

const PI = Math.PI

export default async s => {
    const k = new Kit(s, 'bs')
    await k.begin()

    // ---- workshop: plinth, stone back and west walls, open front on posts, tiled gable -------------------------
    k.label = 'shell'
    const W = {x0: -2.6, x1: 2.3, z0: -2.5, z1: 0.6}
    const wx = (W.x0 + W.x1) / 2, wz = (W.z0 + W.z1) / 2, ww = W.x1 - W.x0, wd = W.z1 - W.z0
    const plinthY = 0.3, wallTop = 2.7
    await k.box('stone', [ww + 0.4, plinthY, wd + 0.4], [wx, plinthY / 2, wz], {bevel: 0.05})
    await k.box('stone', [ww, wallTop - plinthY, 0.45], [wx, (plinthY + wallTop) / 2, W.z0 + 0.225], {bevel: 0.05})
    await k.box('stone', [0.45, wallTop - plinthY, wd], [W.x0 + 0.225, (plinthY + wallTop) / 2, wz], {bevel: 0.05})
    await k.box('stone', [0.45, wallTop - plinthY, wd * 0.55], [W.x1 - 0.225, (plinthY + wallTop) / 2, W.z0 + wd * 0.275], {bevel: 0.05})
    for (const x of [-0.2, W.x1 - 0.13]) await k.box('timber', [0.26, wallTop - plinthY, 0.26], [x, (plinthY + wallTop) / 2, W.z1 - 0.13], {bevel: 0.04})
    for (const [x, d] of [[-0.2, -1], [-0.2, 1], [W.x1 - 0.13, -1]]) {
        await k.beam('timber', [x, wallTop - 0.55, W.z1 - 0.13], [x + d * 0.55, wallTop, W.z1 - 0.13], 0.13, {h: 0.13, bevel: 0})
    }
    await k.box('timber', [ww + 0.16, 0.24, wd + 0.16], [wx, wallTop + 0.1, wz], {bevel: 0.04})
    // workbench and a tool board inside the open front
    await k.box('timber', [1.6, 0.12, 0.6], [1.0, 1.0, W.z0 + 0.8], {bevel: 0.02})
    for (const x of [0.35, 1.65]) await k.box('timber', [0.12, 0.7, 0.5], [x, 0.65, W.z0 + 0.8], {bevel: 0})
    for (const [i, x] of [0.5, 0.85, 1.2, 1.55].entries()) await k.box('iron', [0.08, 0.45 + (i % 2) * 0.15, 0.05], [x, 1.85, W.z0 + 0.48], {bevel: 0})

    k.label = 'roof'
    const Rf = roofFit(wd / 2, 0.42, wallTop + 0.22, {t: 0.24, pitch: 40})
    const rx0 = W.x0 - 0.3, rx1 = W.x1 + 0.3
    await k.prism('roof-tile', gableProfile(Rf.half, Rf.eaveY, Rf.ridgeY, Rf.t, {courses: 4, step: 0.07}).map(([z, y]) => [z + wz, y]), rx0, rx1)
    await k.box('timber', [rx1 - rx0 + 0.12, 0.2, 0.28], [wx, Rf.ridgeY + 0.02, wz], {bevel: 0.05})
    for (const x of [rx0 - 0.02, rx1 + 0.02]) for (const sz of [-1, 1]) {
        await k.beam('timber', [x, Rf.eaveY - 0.1, wz + sz * Rf.half], [x, Rf.ridgeY - 0.06, wz], 0.12, {h: 0.22})
    }
    for (const x of [W.x0, W.x1 - 0.3]) {
        await k.prism('stone', [[wz - wd / 2, wallTop], [wz + wd / 2, wallTop], [wz + wd / 2, Rf.under(wd / 2) - 0.03], [wz, Rf.under(0) - 0.03],
            [wz - wd / 2, Rf.under(wd / 2) - 0.03]], x, x + 0.3)
    }

    // ---- forge: the stack with a fireplace in its foot, a hearth table of coals, bellows, banner --------------
    k.label = 'forge'
    const C = {x: -1.55, z: 0.75, w: 1.3, top: 7.0}
    await k.box('stone', [C.w + 0.3, 0.9, C.w + 0.3], [C.x, 0.45, C.z], {bevel: 0.06, name: 'bs-stack-foot'})
    await k.box('stone', [C.w, C.top - 0.9, C.w], [C.x, (0.9 + C.top) / 2, C.z], {bevel: 0.06, name: 'bs-stack'})
    // fireplace: an arched mouth cut into the front of the stack above the hearth table
    await k.run({op: 'primitive', type: 'cube', name: 'cut-mouth', width: 0.85, height: 0.75, depth: 0.9, position: [C.x, 0.9 + 0.375, C.z + C.w / 2]})
    await k.run({op: 'primitive', type: 'cylinder', name: 'cut-mouth-arch', radius: 0.425, depth: 0.9, axis: 'z', segments: 10, position: [C.x, 1.65, C.z + C.w / 2]})
    await k.run({op: 'boolean', object: 'bs-stack', with: ['cut-mouth', 'cut-mouth-arch']})
    await k.box('fire', [0.86, 0.9, 0.1], [C.x, 1.4, C.z + C.w / 2 - 0.42], {bevel: 0})
    for (const [dx, h] of [[-0.18, 0.45], [0.05, 0.6], [0.22, 0.4]]) await k.lathe('fire', [[0, 0], [0.16, 0], [0, h]], [C.x + dx, 0.9, C.z + 0.35], {segments: 5})
    // hearth table in front of the mouth, its top a bed of glowing coals in a stone rim
    const Hz = C.z + C.w / 2 + 0.45
    await k.box('stone', [1.6, 0.9, 0.95], [C.x, 0.45, Hz], {bevel: 0.05, name: 'bs-hearth'})
    await k.run({op: 'primitive', type: 'cube', name: 'cut-bed', width: 1.25, height: 0.4, depth: 0.65, position: [C.x, 0.95, Hz]})
    await k.run({op: 'boolean', object: 'bs-hearth', with: 'cut-bed'})
    await k.box('fire', [1.26, 0.1, 0.66], [C.x, 0.78, Hz], {bevel: 0.02})
    for (const [dx, dz] of [[-0.35, 0.1], [0.1, -0.12], [0.38, 0.15]]) await k.lathe('fire', [[0, 0], [0.14, 0], [0, 0.18]], [C.x + dx, 0.82, Hz + dz], {segments: 5})
    // stack bands, corbelled crown with a glow in its mouth, a team banner
    for (const y of [3.6, 5.4]) await k.box('stone', [C.w + 0.12, 0.16, C.w + 0.12], [C.x, y, C.z], {bevel: 0.03})
    await k.box('stone', [C.w + 0.36, 0.3, C.w + 0.36], [C.x, C.top + 0.1, C.z], {bevel: 0.05})
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) await k.box('stone', [0.36, 0.3, 0.36], [C.x + dx * 0.55, C.top + 0.4, C.z + dz * 0.55], {bevel: 0.04})
    await k.box('fire', [C.w - 0.3, 0.06, C.w - 0.3], [C.x, C.top + 0.27, C.z], {bevel: 0})
    await k.rod('iron', [C.x - 0.5, 5.2, C.z + C.w / 2 + 0.12], [C.x + 0.5, 5.2, C.z + C.w / 2 + 0.12], 0.04, {segments: 5})
    await k.plate('team', bannerOutline(0.8, 1.45, 0.3), 0.05, [C.x, 5.2, C.z + C.w / 2 + 0.08])
    // bellows on the hearth's west side: two boards and a pleated leather body (timber here), a nozzle
    const Bx = C.x - 1.05
    await k.prism('timber', [[-0.32, 0], [0.32, 0], [0.24, 0.3], [-0.24, 0.3]].map(([z, y]) => [z + Hz, y + 0.55]), Bx - 0.3, Bx + 0.4, {bevel: 0.02})
    await k.rod('iron', [Bx + 0.4, 0.7, Hz], [C.x - 0.75, 0.82, Hz], 0.05, {segments: 5})
    for (const dz of [-0.25, 0.25]) await k.box('timber', [0.12, 0.55, 0.12], [Bx, 0.27, Hz + dz], {bevel: 0})

    // ---- yard: anvil on a stump with a glowing blade, quench barrel, grindstone, bars -------------------------
    k.label = 'yard'
    const A = {x: 0.15, z: 2.05}
    await k.post('timber', 0.36, 0.55, [A.x, 0, A.z], {segments: 8, r2: 0.32})
    await k.box('iron', [0.62, 0.14, 0.38], [A.x, 0.62, A.z], {bevel: 0.03}) // foot
    await k.box('iron', [0.32, 0.22, 0.24], [A.x, 0.8, A.z], {bevel: 0}) // waist
    await k.box('iron', [0.72, 0.18, 0.3], [A.x - 0.04, 0.99, A.z], {bevel: 0.03}) // face
    await k.lathe('iron', [[0, 0], [0.14, 0], [0.1, 0.18], [0, 0.42]], [A.x + 0.3, 0.99, A.z], {segments: 6, rot: [0, 0, -PI / 2]}) // horn
    await k.box('fire', [0.55, 0.05, 0.08], [A.x - 0.05, 1.105, A.z + 0.04], {bevel: 0, rot: [0, 0.2, 0]})
    await k.box('timber', [0.06, 0.06, 0.38], [A.x - 0.25, 1.11, A.z - 0.05], {bevel: 0, rot: [0, 0.5, 0]})
    await k.box('iron', [0.16, 0.1, 0.1], [A.x - 0.33, 1.13, A.z - 0.2], {bevel: 0, rot: [0, 0.5, 0]}) // hammer head
    const Q = {x: 1.05, z: 2.35}
    await k.lathe('timber', [[0, 0], [0.33, 0], [0.38, 0.35], [0.33, 0.72], [0.28, 0.72], [0.28, 0.66], [0, 0.66]], [Q.x, 0, Q.z], {segments: 10})
    for (const y of [0.12, 0.55]) await k.lathe('iron', [[0, 0], [0.37, 0], [0.38, 0.05], [0, 0.05]], [Q.x, y, Q.z], {segments: 10})
    await k.rod('iron', [Q.x - 0.1, 0.65, Q.z], [Q.x - 0.35, 1.05, Q.z + 0.15], 0.025, {segments: 4}) // tongs
    const G = {x: 1.9, z: 1.35}
    for (const dx of [-0.25, 0.25]) for (const dz of [-0.3, 0.3]) await k.beam('timber', [G.x + dx * 1.3, 0, G.z + dz], [G.x + dx * 0.4, 0.7, G.z + dz * 0.4], 0.09, {h: 0.09, bevel: 0})
    await k.box('timber', [0.95, 0.12, 0.42], [G.x, 0.7, G.z], {bevel: 0.02})
    await k.lathe('stone', [[0, 0], [0.34, 0], [0.38, 0.05], [0.38, 0.13], [0.34, 0.18], [0, 0.18]], [G.x - 0.09, 1.08, G.z], {segments: 12, rot: [0, 0, -PI / 2]})
    await k.rod('timber', [G.x - 0.3, 1.08, G.z], [G.x + 0.35, 1.08, G.z], 0.04, {segments: 5})
    for (const [i, y] of [0.04, 0.04, 0.04, 0.12, 0.12].entries()) {
        const dz = i < 3 ? (i - 1) * 0.12 : (i - 3.5) * 0.12
        await k.box('iron', [0.9, 0.08, 0.1], [-0.45, y, 2.55 + dz], {bevel: 0, rot: [0, 0.3, 0]})
    }

    // ---- weapon rack on the east side, a hanging team sign ----------------------------------------------------
    k.label = 'rack'
    const R = {x: W.x1 + 0.35, z0: -2.0, z1: -0.2}
    for (const z of [R.z0, R.z1]) await k.box('timber', [0.14, 1.7, 0.14], [R.x, 0.85, z], {bevel: 0.02})
    for (const y of [0.45, 1.55]) await k.box('timber', [0.12, 0.12, R.z1 - R.z0 + 0.2], [R.x, y, (R.z0 + R.z1) / 2], {bevel: 0})
    for (let i = 0; i < 3; i++) {
        const z = R.z0 + 0.35 + i * 0.55
        await k.box('iron', [0.04, 1.0, 0.1], [R.x + 0.1, 0.95, z], {bevel: 0})
        await k.box('iron', [0.08, 0.06, 0.32], [R.x + 0.1, 1.45, z], {bevel: 0})
        await k.box('timber', [0.06, 0.24, 0.06], [R.x + 0.1, 1.6, z], {bevel: 0})
    }
    for (const z of [R.z0 + 0.15, R.z1 - 0.15]) {
        await k.rod('timber', [R.x + 0.12, 0.2, z], [R.x + 0.12, 1.5, z + 0.05], 0.03, {segments: 4})
        await k.box('iron', [0.05, 0.26, 0.28], [R.x + 0.12, 1.38, z + 0.17], {bevel: 0})
    }
    const sx = W.x1 - 0.13, sz = W.z1 - 0.13
    await k.beam('iron', [sx, 2.35, sz], [sx + 0.8, 2.35, sz], 0.06, {h: 0.08, bevel: 0})
    await k.beam('iron', [sx, 1.85, sz], [sx + 0.5, 2.33, sz], 0.05, {h: 0.06, bevel: 0})
    await k.plate('team', heaterOutline(0.62, 0.78), 0.08, [sx + 0.48, 2.22, sz], {bevel: 0.02})
    const anvil = [[-0.2, 0], [0.24, 0], [0.13, -0.08], [0.07, -0.08], [0.1, -0.2], [-0.1, -0.2], [-0.07, -0.08], [-0.2, -0.05]]
    for (const dz of [0.06, -0.06]) await k.plate('iron', anvil, 0.05, [sx + 0.48, 1.95, sz + dz], {bevel: 0})

    await k.checkSolids()
    await k.paintAll()
    await k.deliver('blacksmith')
    await finish(s)
}
