/**
 * stable (military set, README spec): 4x3 tiles (8 x 6 m). A long low plank shed under a fat thatch roof whose whole
 * front is a row of four stalls: lower half doors shut, upper leaves swung open against the wall, two grey horse heads
 * looking out. A hay loft door and a hoist beam in the east gable over a hay pile; water trough, hitching rail with a
 * team saddle blanket, hay bales, a bucket. Moving parts: the four upper door leaves `stable-door-1..4` (pivot at the
 * hinge).
 */
import {finish} from '../lib.mjs'
import {Kit, gableProfile, bannerOutline, roofFit} from './kit.mjs'

const PI = Math.PI

export default async s => {
    const k = new Kit(s, 'st')
    await k.begin()

    // ---- shed body ---------------------------------------------------------------------------------------------
    k.label = 'shed'
    const W = {x0: -3.2, x1: 3.2, z0: -2.45, z1: 0.35}
    const wx = (W.x0 + W.x1) / 2, wz = (W.z0 + W.z1) / 2, ww = W.x1 - W.x0, wd = W.z1 - W.z0
    const plinthY = 0.3, wallTop = 2.7
    await k.box('stone', [ww + 0.4, plinthY, wd + 0.4], [wx, plinthY / 2, wz], {bevel: 0.05})
    await k.box('stone', [ww + 0.4, 0.12, 0.9], [wx, 0.06, W.z1 + 0.55], {bevel: 0.04}) // cobbled apron in front of the stalls
    await k.box('timber-light', [ww, wallTop - plinthY, wd], [wx, (plinthY + wallTop) / 2, wz], {bevel: 0.04, name: 'st-body'})
    const stalls = [-2.4, -0.8, 0.8, 2.4], doorW = 1.1, doorTop = plinthY + 2.15
    for (const [i, x] of stalls.entries()) {
        await k.run({op: 'primitive', type: 'cube', name: `cut-stall-${i}`, width: doorW, height: doorTop - plinthY, depth: 0.7,
            position: [x, (plinthY + doorTop) / 2 + 0.005, W.z1]})
    }
    await k.run({op: 'boolean', object: 'st-body', with: stalls.map((_, i) => `cut-stall-${i}`)})
    // dark stall interiors at the back of each opening
    for (const x of stalls) await k.box('timber', [doorW, doorTop - plinthY, 0.06], [x, (plinthY + doorTop) / 2, W.z1 - 0.33], {bevel: 0})
    // frame: corner posts, posts between stalls, sill and top plate (dark timber on light planks)
    for (const x of [W.x0, -1.6, 0, 1.6, W.x1]) await k.box('timber', [0.26, wallTop - plinthY + 0.05, 0.26], [x, (plinthY + wallTop) / 2, W.z1], {bevel: 0.04})
    for (const x of [W.x0, W.x1]) await k.box('timber', [0.26, wallTop - plinthY + 0.05, 0.26], [x, (plinthY + wallTop) / 2, W.z0], {bevel: 0.04})
    await k.box('timber', [ww + 0.16, 0.24, wd + 0.16], [wx, wallTop + 0.1, wz], {bevel: 0.04})
    await k.box('timber', [ww + 0.1, 0.18, 0.2], [wx, plinthY + 0.09, W.z1 + 0.03], {bevel: 0.03})
    for (const x of stalls) await k.box('timber', [doorW + 0.3, 0.18, 0.18], [x, doorTop + 0.09, W.z1 + 0.03], {bevel: 0.03})
    // lower half doors: plank leaf, frame and a Z brace
    for (const x of stalls) {
        const y0 = plinthY + 0.05, h = 1.05, z = W.z1 - 0.06
        await k.box('timber-light', [doorW - 0.04, h, 0.1], [x, y0 + h / 2, z], {bevel: 0.02})
        for (const y of [y0 + 0.12, y0 + h - 0.1]) await k.box('timber', [doorW - 0.04, 0.14, 0.06], [x, y, z + 0.07], {bevel: 0})
        await k.beam('timber', [x - doorW / 2 + 0.1, y0 + 0.18, z + 0.07], [x + doorW / 2 - 0.1, y0 + h - 0.16, z + 0.07], 0.06, {h: 0.12, bevel: 0, roll: PI / 2})
    }
    // upper leaves (moving): swung open out of the wall, hinged on the left jamb
    for (const [i, x] of stalls.entries()) {
        const hinge = [x - doorW / 2, 0, W.z1 + 0.05]
        const y0 = plinthY + 1.15, h = doorTop - y0 - 0.03
        const parts = [
            await k.box('timber-light', [doorW - 0.04, h, 0.1], [x, y0 + h / 2, W.z1 - 0.06], {bevel: 0.02}),
            await k.box('timber', [doorW - 0.04, 0.12, 0.06], [x, y0 + h / 2, W.z1 + 0.01], {bevel: 0}),
            await k.box('timber', [0.12, h - 0.1, 0.06], [x - doorW / 2 + 0.12, y0 + h / 2, W.z1 + 0.01], {bevel: 0}),
        ]
        const name = `stable-door-${i + 1}`
        await k.group(name, parts, hinge)
        await k.run({op: 'transform', object: name, rotate: [0, -100 * PI / 180, 0], pivot: hinge})
    }

    // ---- horses looking out over two of the half doors ---------------------------------------------------------
    k.label = 'horses'
    for (const [x, turn] of [[-0.8, 0.2], [2.4, -0.15]]) {
        const z = W.z1 - 0.15, y = plinthY + 1.2
        await k.beam('stone', [x, y - 0.1, z - 0.3], [x + turn * 0.25, y + 0.55, z + 0.2], 0.34, {h: 0.42, bevel: 0.07}) // neck
        await k.beam('stone', [x + turn * 0.25, y + 0.68, z + 0.05], [x + turn * 0.55, y + 0.28, z + 0.85], 0.3, {h: 0.34, bevel: 0.08}) // head
        await k.beam('timber', [x + turn * 0.52, y + 0.32, z + 0.66], [x + turn * 0.56, y + 0.24, z + 0.86], 0.32, {h: 0.3, bevel: 0.05}) // dark muzzle
        for (const dx of [-0.1, 0.1]) await k.lathe('stone', [[0, 0], [0.06, 0], [0, 0.2]], [x + turn * 0.25 + dx, y + 0.78, z + 0.02], {segments: 4})
        await k.beam('timber', [x, y - 0.05, z - 0.38], [x + turn * 0.25, y + 0.78, z - 0.02], 0.08, {h: 0.14, bevel: 0}) // mane
    }
    // team horse blankets over two of the lower doors
    for (const x of [0.8, -2.4]) {
        const top = plinthY + 1.12, z = W.z1 - 0.06
        await k.prism('team', [[z - 0.12, top + 0.06], [z + 0.12, top + 0.06], [z + 0.12, top - 0.55], [z + 0.07, top - 0.55], [z + 0.07, top], [z - 0.07, top], [z - 0.07, top - 0.3], [z - 0.12, top - 0.3]],
            x - 0.42, x + 0.42, {bevel: 0.012})
    }

    // ---- roof: thatch gable along x, ridge roll, gables with a hay loft ----------------------------------------
    k.label = 'roof'
    const Rf = roofFit(wd / 2, 0.5, wallTop + 0.22, {t: 0.36, pitch: 40})
    await k.prism('thatch', gableProfile(Rf.half, Rf.eaveY, Rf.ridgeY, Rf.t, {courses: 3, step: 0.12}).map(([z, y]) => [z + wz, y]), W.x0 - 0.55, W.x1 + 0.55, {bevel: 0.09})
    await k.post('thatch', 0.2, ww + 1.2, [W.x0 - 0.6, Rf.ridgeY - 0.06, wz], {segments: 8, rot: [0, 0, -PI / 2], chamfer: 0.08})
    for (const x of [W.x0, W.x1 - 0.25]) {
        await k.prism('timber-light', [[wz - wd / 2, wallTop], [wz + wd / 2, wallTop], [wz + wd / 2, Rf.under(wd / 2) - 0.03], [wz, Rf.under(0) - 0.03],
            [wz - wd / 2, Rf.under(wd / 2) - 0.03]], x, x + 0.25)
    }
    // hay loft door in the east gable, its leaf standing open, a hoist beam with a pulley over it
    const gx = W.x1 + 0.02
    await k.box('timber', [0.06, 1.0, 0.9], [gx, wallTop + 0.7, wz], {bevel: 0})
    for (const dz of [-0.52, 0.52]) await k.box('timber', [0.14, 1.15, 0.14], [gx + 0.03, wallTop + 0.7, wz + dz], {bevel: 0})
    await k.box('timber', [0.14, 0.14, 1.2], [gx + 0.03, wallTop + 0.2, wz], {bevel: 0})
    await k.box('timber-light', [0.72, 0.95, 0.08], [gx + 0.38, wallTop + 0.7, wz + 0.55], {bevel: 0.02})
    await k.beam('timber', [W.x1 - 0.5, Rf.under(0) - 0.25, wz], [W.x1 + 0.7, Rf.under(0) - 0.25, wz], 0.16, {h: 0.2, bevel: 0.03})
    await k.post('timber', 0.17, 0.1, [W.x1 + 0.55, Rf.under(0) - 0.53, wz - 0.05], {segments: 8, rot: [PI / 2, 0, 0], chamfer: 0.03})
    // ventilation cupola on the ridge: louvred timber box, small tiled-look thatch cap, team pennant
    const cx = 0.8, cy = Rf.ridgeY - 0.15
    await k.box('timber-light', [0.9, 0.75, 0.9], [cx, cy + 0.375, wz], {bevel: 0.04})
    for (const dy of [0.2, 0.42]) await k.box('timber', [0.96, 0.1, 0.96], [cx, cy + dy, wz], {bevel: 0})
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) await k.box('timber', [0.14, 0.8, 0.14], [cx + dx * 0.44, cy + 0.4, wz + dz * 0.44], {bevel: 0})
    await k.lathe('thatch', [[0, 0], [0.88, 0], [0.88, 0.1], [0, 0.7]], [cx, cy + 0.75, wz], {segments: 4, rot: [0, PI / 4, 0]})
    await k.rod('timber', [cx, cy + 1.3, wz], [cx, cy + 2.3, wz], 0.04, {segments: 5})
    await k.plate('team', [[0, 0], [0.95, -0.2], [0.78, -0.32], [0.95, -0.44], [0, -0.6]], 0.05, [cx + 0.03, cy + 2.25, wz])

    // ---- props ---------------------------------------------------------------------------------------------------
    k.label = 'props'
    // hay pile under the hoist and stacked bales
    await k.lathe('thatch', [[0, 0], [0.7, 0], [0.62, 0.22], [0.36, 0.48], [0, 0.56]], [3.05, 0, 2.15], {segments: 7})
    await k.box('thatch', [1.0, 0.5, 0.6], [W.x1 + 0.38, 0.25, W.z0 + 0.4], {bevel: 0.08, rot: [0, PI / 2, 0]})
    await k.box('thatch', [1.0, 0.5, 0.6], [W.x1 + 0.38, 0.75, W.z0 + 0.5], {bevel: 0.08, rot: [0, PI / 2 + 0.12, 0]})
    // water trough (stone, water in it)
    const Tg = {x: -2.6, z: 1.75}
    await k.box('stone', [1.7, 0.6, 0.7], [Tg.x, 0.3, Tg.z], {bevel: 0.05, name: 'st-trough'})
    await k.run({op: 'primitive', type: 'cube', name: 'cut-trough', width: 1.45, height: 0.6, depth: 0.45, position: [Tg.x, 0.68, Tg.z]})
    await k.run({op: 'boolean', object: 'st-trough', with: 'cut-trough'})
    await k.box('water', [1.46, 0.08, 0.46], [Tg.x, 0.46, Tg.z], {bevel: 0})
    await k.lathe('timber-light', [[0, 0], [0.17, 0], [0.2, 0.32], [0, 0.32]], [Tg.x + 1.15, 0, Tg.z + 0.1], {segments: 8})
    // hitching rail with a team saddle blanket thrown over it
    const Hr = {x0: -0.2, x1: 2.0, z: 1.95}
    for (const x of [Hr.x0, Hr.x1]) await k.lathe('timber', [[0, 0], [0.11, 0], [0.11, 1.05], [0, 1.15]], [x, 0, Hr.z], {segments: 4, rot: [0, PI / 4, 0]})
    await k.beam('timber', [Hr.x0, 1.0, Hr.z], [Hr.x1, 1.0, Hr.z], 0.12, {h: 0.12, extend: 0.12, bevel: 0.02})
    const bx = 0.9
    await k.prism('team', [[-0.42, 0.55], [-0.1, 1.1], [0.1, 1.1], [0.42, 0.55], [0.36, 0.55], [0.04, 1.04], [-0.04, 1.04], [-0.36, 0.55]].map(([z, y]) => [z + Hr.z, y]),
        bx - 0.4, bx + 0.4, {bevel: 0.015})
    await k.box('timber-light', [0.6, 0.12, 0.5], [bx, 1.16, Hr.z], {bevel: 0.04})

    // paddock rails round the two front corners
    const rails = async(pts) => {
        for (const [x, z] of pts) await k.lathe('timber', [[0, 0], [0.1, 0], [0.1, 1.0], [0, 1.12]], [x, 0, z], {segments: 4, rot: [0, PI / 4, 0]})
        for (let i = 0; i < pts.length - 1; i++) for (const y of [0.45, 0.9]) {
            await k.beam('timber', [pts[i][0], y, pts[i][1]], [pts[i + 1][0], y, pts[i + 1][1]], 0.08, {h: 0.12, extend: 0.08, bevel: 0})
        }
    }
    await rails([[-3.8, 0.9], [-3.8, 2.8], [-2.6, 2.8], [-1.4, 2.8]])
    await rails([[3.8, 0.9], [3.8, 2.8], [2.6, 2.8], [1.4, 2.8]])

    await k.checkSolids()
    await k.paintAll()
    await k.deliver('stable', ['stable-door-*'])
    await finish(s)
}
