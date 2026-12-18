/**
 * palisade-corner: the outer corner of a palisade on one 2 m tile. Runs join at x = -1 (along x) and z = -1 (along z,
 * palisade-straight turned +90 degrees); outer faces +x and +z. A thick corner post with a team pennant, logs on the
 * same third-of-a-metre pitch as the straight, a square fighting platform in the inner corner, the berm wrapping round.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, P, log, post, flag, shield, frustum, tris, tagTris} from './fort.mjs'

export async function build(k) {
    k.tag = 'berm'
    // an L of berm in the straight's section (z -0.55 .. 0.85, 0.3 high), wrapping the corner
    await frustum(k, 'dirt', [-1, 0, -0.55], [0.85, 0.3, 0.85], {zp: 0.35, zn: 0.3, xp: 0.35})
    await frustum(k, 'dirt', [-0.55, 0, -1], [0.85, 0.3, -0.55], {xp: 0.35, xn: 0.3})
    k.tag = 'logs'
    const hs = [3.45, 3.62, 3.38]
    for (const [i, u] of [-0.833, -0.5, -0.167].entries()) {
        await log(k, u, P.line, hs[i], {lean: [0.01 * (i - 1), 0.008]})
        await log(k, P.line, u, hs[2 - i] + 0.05, {lean: [0.008, -0.01 * (i - 1)]})
    }
    await log(k, P.line, P.line, 4.3, {r: 0.25, tip: 0.6, seg: 8})
    k.tag = 'walk'
    const zr = P.line - P.r - 0.07, D = P.deck
    for (const y of [0.75, D + 0.75]) {
        await k.box(null, 'timber', [-1, y, zr - 0.07], [zr + 0.07, y + 0.16, zr + 0.07])
        await k.box(null, 'timber', [zr - 0.07, y, -1], [zr + 0.07, y + 0.16, zr - 0.07])
    }
    await post(k, 'timber', [-0.6, 0, -0.6], [-0.6, D, -0.6], 0.09)
    await k.box(null, 'timber', [-1, D - 0.2, -0.67], [zr - 0.07, D, -0.53])
    await k.box(null, 'timber', [-0.67, D - 0.2, -1], [-0.53, D, zr - 0.07])
    await k.beam(null, 'timber', [-0.6, 0.5, -0.6], [zr - 0.1, D - 0.2, zr - 0.1], 0.05, {seg: 4})
    for (const [i, z] of [-1, -0.71, -0.42, -0.13].entries()) await k.box(null, i % 2 ? 'timber-light' : 'timber', [-1, D, z], [zr - 0.07, D + 0.07, Math.min(z + 0.27, zr - 0.07)])
    k.tag = 'team'
    await flag(k, P.line, 4.6, P.line, {h: 1.3, fw: 0.9, fh: 0.55})
    await shield(k, -0.5, 2.2, P.line + P.r - 0.02)
}

export default async s => {
    const k = new Kit(s, 'pc-')
    k.remap = {gold: 'iron'}
    await build(k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await k.paintAll()
    await deliver(s, 'palisade-corner')
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
