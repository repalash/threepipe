// farm: a 3x3-tile field plot (6 x 6 m). A raised earth bed with ridged wheat rows (left two thirds) and cabbage rows
// (right third), a low post-and-rail fence with a gate gap at the front, a scarecrow in a team tunic, a haystack and
// grain sacks by the gate. Front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    const H = 5.9 / 2, B = 0.16 // bed half size and height

    // the earth bed
    await k.box('dirt', [2 * H, B, 2 * H], [0, 0, 0], {bevel: 0.06})

    // wheat: rows along z, each in clumps of slightly different height; furrows of earth between them
    const rowsX = [-2.2, -1.55, -0.9, -0.25, 0.4]
    let seed = 7
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
    for (const x of rowsX) {
        for (let i = 0; i < 6; i++) {
            const z0 = -2.45 + i * 0.79, z1 = z0 + 0.72
            const h = 0.72 + rnd() * 0.3, wd = 0.25
            // a sheaf-like clump: flared, with a notched crown
            await k.prism('thatch', 'z', [[x - wd * 0.75, B], [x + wd * 0.75, B], [x + wd, B + h * 0.7], [x + wd * 0.55, B + h], [x + wd * 0.15, B + h * 0.86],
                [x - wd * 0.2, B + h * 1.04], [x - wd * 0.55, B + h * 0.9], [x - wd, B + h * 0.72]], z0, z1, {bevel: 0})
        }
    }
    // cabbages on earth ridges
    for (const x of [1.35, 2.05]) {
        await k.prism('dirt', 'z', [[x - 0.3, B - 0.02], [x + 0.3, B - 0.02], [x + 0.14, B + 0.14], [x - 0.14, B + 0.14]], -2.5, 2.5, {bevel: 0})
        for (let i = 0; i < 6; i++) {
            const z = -2.15 + i * 0.86 + (x > 1.5 ? 0.25 : 0)
            const r = 0.25 + rnd() * 0.06
            await k.lathe(i % 2 ? 'foliage' : 'foliage', [[0, 0], [r * 0.75, 0], [r, r * 0.55], [r * 0.6, r * 1.1], [0, r * 1.2]], [x, B + 0.1, z], {seg: 6, rot: [0, rnd(), 0]})
        }
    }

    // fence: posts round the edge, two rails, a gap for the gate at the front middle
    const F = 2.85, PH = 1.05
    const posts = []
    for (let i = 0; i <= 4; i++) { const t = -F + i * (2 * F / 4); posts.push([t, -F], [F, t], [t, F], [-F, t]) }
    const seen = new Set()
    for (const [x, z] of posts) {
        const key = `${x.toFixed(2)},${z.toFixed(2)}`
        if (seen.has(key)) continue
        seen.add(key)
        await k.box('timber', [0.16, PH, 0.16], [x, 0, z], {bevel: 0})
        await k.prism('timber', 'x', [[z - 0.08, PH], [z, PH + 0.1], [z + 0.08, PH]], x - 0.08, x + 0.08, {bevel: 0})
    }
    const rail = async(a, b) => { for (const y of [0.42, 0.82]) await k.beam('timber', [a[0], y, a[1]], [b[0], y, b[1]], 0.09, {h: 0.14, bevel: 0}) }
    await rail([-F, -F], [F, -F])
    await rail([F, -F], [F, F])
    await rail([-F, -F], [-F, F])
    await rail([-F, F], [-0.7, F])
    await rail([0.7, F], [F, F])
    // the gate leaf, swung open inward
    await k.box('timber', [0.12, 0.95, 0.12], [-0.7 + 0.06, 0, F - 0.1], {bevel: 0})
    for (const y of [0.3, 0.75]) await k.beam('timber', [-0.64, y, F - 0.2], [-1.75, y, F - 0.2], 0.08, {h: 0.13, bevel: 0})
    await k.beam('timber', [-0.64, 0.3, F - 0.2], [-1.75, 0.8, F - 0.2], 0.07, {bevel: 0})
    await k.box('timber', [0.12, 0.95, 0.1], [-1.75, 0, F - 0.2], {bevel: 0})

    // the scarecrow among the wheat: a post, arms, a team tunic, a sack head and a straw hat
    const sx = -0.6, sz = -0.4
    await k.box('timber', [0.12, 2.0, 0.12], [sx, B, sz], {bevel: 0.02})
    await k.beam('timber', [sx - 0.85, 1.65, sz], [sx + 0.85, 1.65, sz], 0.1, {bevel: 0})
    await k.prism('team', 'z', [[sx - 0.32, 0.95], [sx + 0.32, 0.95], [sx + 0.26, 1.78], [sx - 0.26, 1.78]], sz - 0.16, sz + 0.16, {bevel: 0.03})
    for (const sg of [-1, 1]) await k.beam('team', [sx + sg * 0.25, 1.65, sz], [sx + sg * 0.62, 1.62, sz], 0.2, {bevel: 0.02})
    for (const sg of [-1, 1]) await k.lathe('thatch', [[0, 0], [0.09, 0.02], [0.05, 0.16], [0, 0.18]], [sx + sg * 0.85, 1.65, sz], {seg: 5, rot: [0, 0, sg * Math.PI / 2]})
    await k.lump('cloth', [0.2, 0.22, 0.2], [sx, 1.98, sz])
    await k.lathe('thatch', [[0, 0], [0.42, 0], [0.42, 0.06], [0.2, 0.08], [0.17, 0.25], [0, 0.28]], [sx, 2.1, sz], {seg: 8, rot: [0.12, 0, 0.1]})

    // haystack in the back right corner, sacks by the gate (outside the bed)
    await k.lathe('thatch', [[0, 0], [0.75, 0], [0.82, 0.35], [0.7, 0.85], [0.35, 1.25], [0, 1.35]], [2.05, B, -2.15], {seg: 9})
    await k.sack('cloth', [0.95, B, 2.55], {r: 0.22, h: 0.5, rotY: 0.4})
    await k.sack('cloth', [0.42, B, 2.58], {r: 0.22, h: 0.48, rotY: 1.2, tilt: 0.12})

    await k.done('farm')
}
