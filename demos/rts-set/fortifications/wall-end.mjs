/**
 * wall-end: the end of a wall run on one 2 m tile. A run joins at x = -1; the wall stops at x = 0.85 under a
 * battlement that turns the corner and closes the walkway, over a battered plinth that wraps round the end. An iron-
 * runged ladder on the inner face (-z) climbs to the walkway, a team banner hangs on the end face (+x).
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, W, battlement, plinthRect, accentStones, banner, group, tris} from './fort.mjs'

export async function build(k) {
    const E = 0.85 // end face
    await plinthRect(k, {x0: -1, x1: 1, z0: -W.foot, z1: W.foot, inset: W.foot - W.half, sides: 'nes'})
    await k.box(null, 'stone', [-1, W.batter, -W.half], [E, W.walk, W.half], {bevel: 0.03, keepEnds: 'x'})
    // front battlement to the corner, then a return along the end closing the walkway
    await battlement(k, -1, 1, {at: [-0.5, 0.69], keepEnds: 'x'})
    await k.box(null, 'stone', [0.4, W.walk, -W.half], [1, W.parTop, W.parIn], {bevel: 0.05, top: true})
    await k.box(null, 'stone', [0.4, W.parTop, -0.8], [1, W.merTop, -0.18], {bevel: 0.06, top: true})
    for (const z of [-0.5, 0.15]) await k.prismZ(null, 'stone-dark', [[E - 0.01, W.walk - 0.55], [E - 0.01, W.walk], [1, W.walk], [1, W.walk - 0.24]], z - 0.17, z + 0.17)
    await k.box(null, 'stone-dark', [-1, W.walk, -W.half], [0.4, W.walk + 0.22, -W.half + 0.22], {bevel: 0.03, keepEnds: 'x'}) // inner kerb
    // the string course runs on from the straight and turns round the end face
    await k.box(null, 'stone-dark', [-1, 2.5, W.half - 0.02], [E + 0.07, 2.68, W.half + 0.07], {bevel: 0.03, top: true, keepEnds: 'x'})
    await k.box(null, 'stone-dark', [E - 0.02, 2.5, -W.half - 0.07], [E + 0.07, 2.68, W.half - 0.02])
    await accentStones(k, -1, 0.85, 5, [[-0.5, 0.2]], {nOut: 4, nIn: 0, bands: [[2.5, 2.68]]})
    // ladder on the inner face: two rails and rungs, standing on the plinth course
    const lx = -0.35, z0 = -W.half - 0.145, z1 = -W.half - 0.045
    for (const x of [lx - 0.25, lx + 0.25]) await k.box(null, 'timber', [x - 0.05, 0.35, z0], [x + 0.05, W.walk + 0.3, z1])
    for (let y = 0.7; y < W.walk + 0.3; y += 0.42) await k.cyl(null, 'iron', [lx - 0.2, y, (z0 + z1) / 2], 0.025, 0.4, {axis: 'x', seg: 4})
    // end face: banner and torch, made facing +z and turned to face +x
    const g = await group(k, async() => {
        await banner(k, 0, 3.95, W.half, {w: 0.7, h: 1.15, tail: 0.22, trim: null})
    })
    await k.rotY(g, Math.PI / 2)
}

export default async s => {
    const k = new Kit(s, 'we-')
    await build(k)
    await k.paintAll()
    await deliver(s, 'wall-end')
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
