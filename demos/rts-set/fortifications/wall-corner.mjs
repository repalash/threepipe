/**
 * wall-corner: a square corner turret on one 2 m tile. Wall runs join it at x = -1 (a run along x) and z = -1 (a run
 * along z, i.e. wall-straight turned +90 degrees about y); the outer faces are +x and +z. The turret rises above the
 * walkway with an overhanging battlement on corbels, cross slits on the outer faces, walkway doors on the joining
 * faces and a team flag.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, W, crownRect, plinthRect, slitCutters, accentStones, flag, roofPyramid, tris} from './fort.mjs'

export const T = {half: 0.94, crown: 1.1, top: 6.3}

export async function build(k) {
    await plinthRect(k, {x0: -1, x1: 1, z0: -1, z1: 1, inset: 1 - T.half})
    const body = await k.box(null, 'stone', [-T.half, W.batter, -T.half], [T.half, T.top, T.half], {bevel: 0.04})
    // cross slits on the outer faces, walkway doors (recessed, round-headed) on the joining faces
    const cutters = [
        ...await slitCutters(k, 'x+', T.half, 0, 2.9), ...await slitCutters(k, 'z+', T.half, 0, 2.9),
    ]
    for (const [ax, s] of [['x', -1], ['z', -1]]) {
        const u = -0.25 // the walkway's centre (z or x) of a joining run
        const a = ax === 'x' ? [-T.half - 0.1, W.walk, u - 0.45] : [u - 0.45, W.walk, -T.half - 0.1]
        const b = ax === 'x' ? [-T.half + 0.35, W.walk + 1.6, u + 0.45] : [u + 0.45, W.walk + 1.6, -T.half + 0.35]
        cutters.push(await k.box(null, null, a, b))
        const c = await k.cyl(null, null, ax === 'x' ? [-T.half - 0.1, W.walk + 1.6, u] : [u, W.walk + 1.6, -T.half - 0.1], 0.45, 0.45, {axis: ax, seg: 10})
        cutters.push(c)
    }
    await k.cut(body, cutters)
    k.forget(cutters)
    // a timber door at the back of each walkway opening
    await k.box(null, 'timber', [-T.half + 0.3, W.walk, -0.7], [-T.half + 0.36, W.walk + 1.9, 0.2])
    await k.box(null, 'timber', [-0.7, W.walk, -T.half + 0.3], [0.2, W.walk + 1.9, -T.half + 0.36])
    const {mt} = await crownRect(k, {x0: -T.crown, x1: T.crown, z0: -T.crown, z1: T.crown, y: T.top, t: 0.42, inset: T.crown - T.half, pitch: 0.75, mw: 0.55})
    // a pyramid roof on the merlons, on four timber posts
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) await k.box(null, 'timber', [x * 0.62 - 0.1, T.top, z * 0.62 - 0.1], [x * 0.62 + 0.1, mt + 0.4, z * 0.62 + 0.1])
    const apex = await roofPyramid(k, 0, 0, 1.25, mt + 0.4, 2.1, {finial: null})
    await accentStones(k, -T.half, T.half, 11, [[-0.3, 0.3]], {out: T.half, inn: -9, nOut: 4, nIn: 0, y1: T.top - 0.8})
    await flag(k, 0, apex - 0.3, 0, {h: 1.4, fw: 0.9, fh: 0.55})
}

export default async s => {
    const k = new Kit(s, 'wc-')
    k.remap = {gold: 'iron'}
    await build(k)
    await k.paintAll()
    await deliver(s, 'wall-corner')
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
