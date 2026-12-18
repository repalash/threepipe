/**
 * outpost: a small timber lookout on 2 x 2 tiles (4 x 4 m), the cheap early-game scouting post. Four bark log legs with
 * cross braces carry a plank platform at 3 m with a log railing, a team-cloth canopy on two poles and a ladder up the
 * front; at its foot a campfire ringed with stones, a log bench, a crate and a team pennant on a spear.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, post, ladder, crate, tris, tagTris} from './fort.mjs'

const D = 3.0, L = 1.0 // platform height, leg offset from the centre

export async function build(k) {
    const ox = -0.55, oz = -0.55 // the platform stands to the back left, the camp in front
    k.tag = 'frame'
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    // the back legs run up to carry the canopy's low edge
    for (const [sx, sz] of C) await k.cyl(null, 'bark', [ox + sx * L, 0, oz + sz * L], 0.13, sz < 0 ? D + 1.7 : D + 1.15, {seg: 6})
    for (let i = 0; i < 4; i++) {
        const [a, b] = [C[i], C[(i + 1) % 4]]
        await k.beam(null, 'timber', [ox + a[0] * L, 0.35, oz + a[1] * L], [ox + b[0] * L, D - 0.2, oz + b[1] * L], 0.06, {seg: 4})
        await k.beam(null, 'timber', [ox + a[0] * L, D - 0.15, oz + a[1] * L], [ox + b[0] * L, D - 0.15, oz + b[1] * L], 0.08, {seg: 4})
    }
    k.tag = 'platform'
    for (const [i, x] of [-1.3, -0.82, -0.34, 0.14, 0.62, 1.1].entries()) {
        await k.box(null, i % 2 ? 'timber-light' : 'timber', [ox + x, D, oz - 1.3], [ox + x + 0.46, D + 0.08, oz + 1.3], {bevel: 0.015})
    }
    // log railing on three sides; the front (+z) is open at the ladder
    const yr = D + 1.0
    await k.cyl(null, 'bark', [ox - 1.1, yr, oz - 1.0], 0.07, 2.2, {axis: 'x', seg: 6})
    for (const sx of [-1, 1]) await k.cyl(null, 'bark', [ox + sx * 1.0, yr, oz - 1.1], 0.07, 2.2, {axis: 'z', seg: 6})
    await k.cyl(null, 'bark', [ox - 1.1, yr, oz + 1.0], 0.07, 0.7, {axis: 'x', seg: 6})
    await k.cyl(null, 'bark', [ox + 0.4, yr, oz + 1.0], 0.07, 0.7, {axis: 'x', seg: 6})
    k.tag = 'canopy'
    // a team cloth canopy, sloping to the back, on the back legs and two front poles
    for (const sx of [-1, 1]) await k.cyl(null, 'timber', [ox + sx * 1.05, D, oz + 1.05], 0.05, 2.05, {seg: 5})
    await k.prismX(null, 'team', [[oz - 1.35, D + 1.65], [oz + 1.3, D + 2.1], [oz + 1.3, D + 2.16], [oz - 1.35, D + 1.71]], ox - 1.3, ox + 1.3)
    for (const x of [-1.3, 0, 1.25]) await k.prismX(null, 'team-dark', [[oz + 1.3, D + 2.1], [oz + 1.38, D + 1.82], [oz + 1.38, D + 2.13]].map(p => p), ox + x - 0.001, ox + x + 0.05)
    k.tag = 'ladder'
    await ladder(k, [ox + 0.1, 0, oz + 1.75], [ox + 0.1, D + 0.6, oz + 1.25], {w: 0.48, step: 0.38})
    k.tag = 'camp'
    const fx = 1.15, fz = 1.2
    for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2
        await k.box(null, 'stone', [fx + Math.cos(a) * 0.42 - 0.1, 0, fz + Math.sin(a) * 0.42 - 0.08], [fx + Math.cos(a) * 0.42 + 0.1, 0.14, fz + Math.sin(a) * 0.42 + 0.08], {bevel: 0.03})
    }
    for (const a of [0.3, 1.9, 3.6]) await k.beam(null, 'timber', [fx + Math.cos(a) * 0.3, 0.04, fz + Math.sin(a) * 0.3], [fx - Math.cos(a) * 0.12, 0.22, fz - Math.sin(a) * 0.12], 0.05, {seg: 4})
    await k.cyl(null, 'fire', [fx, 0.05, fz], 0.22, 0.55, {seg: 5, rTop: 0})
    await k.cyl(null, 'fire', [fx + 0.1, 0.05, fz - 0.08], 0.12, 0.38, {seg: 4, rTop: 0})
    await k.cyl(null, 'bark', [fx - 0.75, 0.16, fz + 0.45], 0.16, 1.2, {axis: 'x', seg: 6}) // log bench
    await crate(k, 1.35, 0, -0.5, 0.55, {rot: 0.4})
    // a team pennant on a spear stuck in the ground
    await k.beam(null, 'timber', [1.25, 0, 0.35], [1.3, 2.4, 0.3], 0.03, {seg: 4})
    await k.cyl(null, 'stone', [1.3, 2.4, 0.3], 0.05, 0.25, {seg: 4, rTop: 0})
    await k.prismZ(null, 'team', [[1.3, 2.3], [1.93, 2.15], [1.3, 1.95]], 0.27, 0.33)
}

export default async s => {
    const k = new Kit(s, 'op-')
    k.remap = {'team-dark': 'team', iron: 'stone'}
    await build(k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await k.paintAll()
    await deliver(s, 'outpost')
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
