// mining-camp: a rock mound across the back with a big timbered mine mouth under a little plank hood, rails running out
// of the dark mouth to an ore cart heaped with ore, a heap of ore with gold in it and a pickaxe, an open timbered shed
// with a team valance over a stack of pit props, a lantern post, a team banner over the mouth.
// 3x3 tiles (6 x 6 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    let seed = 11
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
    const MX = 0.55 // the mouth and rails' x

    // ---- ground of trodden spoil, and the mound: faceted stone lumps, darker ones between, cut at the ground
    await k.box('stone-dark', [5.85, 0.1, 5.85], [0, 0, 0], {bevel: 0.04})
    const rocks = [
        ['stone', [1.4, 2.2, 1.2], [-1.55, 0.5, -1.55], 1], ['stone-dark', [1.2, 2.5, 1.15], [1.85, 0.6, -1.55], 1],
        ['stone', [1.5, 1.6, 0.95], [MX, 2.55, -1.95], 1], ['stone', [0.9, 1.2, 0.8], [2.4, 1.0, -0.9], 1], ['stone-dark', [1.1, 1.3, 1.0], [-0.3, 1.0, -1.35], 1],
        ['stone-dark', [0.9, 1.1, 0.85], [-2.0, 0.2, -0.4], 1], ['stone', [0.75, 0.75, 0.65], [2.1, 0.2, -0.1], 1],
        ['stone-dark', [0.9, 1.0, 0.75], [-0.7, 3.0, -2.1], 1], ['stone-dark', [0.8, 0.9, 0.75], [1.65, 3.05, -1.85], 1],
        ['stone', [0.8, 0.7, 0.65], [-2.1, 1.65, -2.1], 1],
    ]
    for (const [m, r, p, sub] of rocks) await k.lump(m, r, p, {sub, rot: [rnd() * 0.5, rnd() * 3, rnd() * 0.3], clip: 0.05})

    // ---- the mouth: a dark opening in a heavy timber portal with braces, a plank hood with a team banner under it
    const MZ = -0.45, MW = 1.7, MH = 2.35
    await k.box('iron', [MW + 0.1, MH, 1.2], [MX, 0.1, MZ - 0.6], {bevel: 0})
    for (const sg of [-1, 1]) {
        await k.box('timber', [0.36, MH + 0.05, 0.36], [MX + sg * (MW / 2 + 0.18), 0.1, MZ], {bevel: 0.045})
        await k.beam('timber', [MX + sg * (MW / 2 + 0.02), MH - 0.6, MZ + 0.14], [MX + sg * (MW / 2 - 0.5), MH + 0.05, MZ + 0.14], 0.17, {bevel: 0})
        await k.box('stone', [0.55, 0.3, 0.55], [MX + sg * (MW / 2 + 0.18), 0.1, MZ], {bevel: 0.04})
    }
    await k.box('timber', [MW + 1.0, 0.4, 0.42], [MX, MH + 0.12, MZ], {bevel: 0.05})
    await k.prism('timber', 'z', [[MX - 1.55, MH + 0.55], [MX + 1.55, MH + 0.55], [MX, MH + 1.55]], MZ - 0.6, MZ + 0.85, {bevel: 0})
    for (const sg of [-1, 1]) await k.beam('timber', [MX + sg * 1.62, MH + 0.48, MZ + 0.88], [MX, MH + 1.62, MZ + 0.88], 0.22, {h: 0.12, bevel: 0.02})
    await k.banner('team', {at: [MX, MH + 1.15, MZ + 0.9], w: 0.75, h: 0.82, bar: null, t: 0.05, trim: 'gold'})

    // ---- rails out of the mouth to the front, on sleepers
    const RZ0 = MZ - 0.7, RZ1 = 2.85, G = 0.6
    for (let z = RZ0 + 0.25; z < RZ1; z += 0.46) await k.box('timber', [1.15, 0.1, 0.2], [MX, 0.08, z], {bevel: 0})
    for (const sg of [-1, 1]) await k.beam('iron', [MX + sg * G / 2, 0.22, RZ0], [MX + sg * G / 2, 0.22, RZ1], 0.07, {h: 0.09, bevel: 0})

    // ---- the ore cart: a timber tub banded in iron on four iron wheels, heaped with ore and gold
    const CZ = 1.45, CY = 0.36
    await k.prism('timber', 'z', [[MX - 0.5, CY + 0.12], [MX + 0.5, CY + 0.12], [MX + 0.62, CY + 0.85], [MX - 0.62, CY + 0.85]], CZ - 0.6, CZ + 0.6, {bevel: 0.035})
    for (const dz of [-0.62, 0.62]) await k.prism('iron', 'z', [[MX - 0.52, CY + 0.14], [MX + 0.52, CY + 0.14], [MX + 0.64, CY + 0.86], [MX - 0.64, CY + 0.86]], CZ + dz - 0.03, CZ + dz + 0.03, {bevel: 0})
    await k.prism('iron', 'x', [[CZ - 0.63, CY + 0.72], [CZ + 0.63, CY + 0.72], [CZ + 0.63, CY + 0.8], [CZ - 0.63, CY + 0.8]], MX - 0.66, MX + 0.66, {bevel: 0})
    for (const sg of [-1, 1]) for (const dz of [-0.35, 0.35]) {
        await k.cyl('iron', 0.2, 0.08, [MX + sg * (G / 2 + 0.06), 0.42, CZ + dz], {seg: 10, axis: 'x'})
        await k.cyl('timber', 0.08, 0.12, [MX + sg * (G / 2 + 0.1), 0.42, CZ + dz], {seg: 6, axis: 'x'})
    }
    for (const [x, z, r, m] of [[-0.2, -0.2, 0.34, 'stone-dark'], [0.22, 0.12, 0.32, 'stone-dark'], [-0.12, 0.33, 0.28, 'stone-dark'], [0.05, -0.05, 0.2, 'gold'], [0.3, -0.35, 0.18, 'gold']])
        await k.lump(m, [r, r * 0.8, r], [MX + x, CY + 0.85, CZ + z], {rot: [rnd(), rnd() * 3, rnd()]})

    // ---- the ore heap at the front right, with gold glints, and a pickaxe in it
    const HX = 2.15, HZ = 1.75
    const heap = [[0, 0, 0.7, 0.75], [-0.4, 0.5, 0.45, 0.45], [0.35, -0.45, 0.45, 0.42], [0.4, 0.45, 0.38, 0.36], [-0.3, -0.55, 0.42, 0.38]]
    for (const [x, z, r, h] of heap) await k.lump('stone-dark', [r, h, r * 0.9], [HX + x, 0.1, HZ + z], {rot: [0, rnd() * 3, 0], clip: 0.05})
    for (const [x, y, z] of [[-0.2, 0.62, 0.32], [0.3, 0.5, -0.1], [0.05, 0.82, -0.05], [-0.38, 0.32, -0.38], [0.48, 0.3, 0.52], [-0.5, 0.35, 0.55]])
        await k.lump('gold', [0.13, 0.11, 0.13], [HX + x, y, HZ + z], {rot: [rnd(), rnd() * 3, rnd()]})
    await k.beam('timber', [HX - 0.95, 0.08, HZ + 0.75], [HX - 0.3, 1.05, HZ + 0.35], 0.07, {bevel: 0})
    await k.beam('iron', [HX - 0.48, 1.12, HZ + 0.72], [HX - 0.15, 1.0, HZ + 0.05], 0.08, {bevel: 0})

    // ---- the open shed at the front left: four posts, a mono-pitch plank roof with a team valance, pit props under it
    const S0 = -2.75, S1 = -1.05, T0 = 0.0, T1 = 1.9
    for (const x of [S0, S1]) for (const [z, h] of [[T0, 2.75], [T1, 2.35]]) await k.box('timber', [0.22, h - 0.1, 0.22], [x + (x < -2 ? 0.11 : -0.11), 0.1, z], {bevel: 0.03})
    await k.prism('timber', 'x', [[T0 - 0.35, 2.85], [T1 + 0.4, 2.35], [T1 + 0.4, 2.22], [T0 - 0.35, 2.72]], S0 - 0.15, S1 + 0.25, {bevel: 0.03})
    for (let x = S0 + 0.05; x <= S1 + 0.1; x += 0.42) await k.beam('timber', [x, 2.42, T1 + 0.4], [x, 2.93, T0 - 0.35], 0.26, {h: 0.06, bevel: 0})
    for (let i = 0; i < 3; i++) {
        const x = S0 + 0.15 + i * 0.6
        await k.prism('team', 'z', [[x - 0.3, 2.3], [x + 0.3, 2.3], [x + 0.3, 2.02], [x, 1.88], [x - 0.3, 2.02]], T1 + 0.4, T1 + 0.46, {bevel: 0})
    }
    for (let j = 0; j < 4; j++) await k.log(0.11, 1.6, [S0 + 0.2 + j * 0.24, 0.21, 0.95], {axis: 'z', seg: 6, bark: 'timber', end: 'stone', ends: [1]})
    for (let j = 0; j < 3; j++) await k.log(0.11, 1.6, [S0 + 0.32 + j * 0.24, 0.41, 0.95], {axis: 'z', seg: 6, bark: 'timber', end: 'stone', ends: [1]})
    // a lantern hanging at the shed's front corner
    await k.beam('timber', [S1 - 0.1, 2.05, T1], [S1 + 0.4, 2.05, T1], 0.1, {bevel: 0})
    await k.box('iron', [0.26, 0.36, 0.26], [S1 + 0.36, 1.6, T1], {bevel: 0.03})
    await k.box('gold', [0.16, 0.2, 0.16], [S1 + 0.36, 1.68, T1 + 0.02], {bevel: 0})

    await k.done('mining-camp')
}
