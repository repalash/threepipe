/**
 * palisade-straight: 4 m of log palisade (2 x 1 tiles), outer face +z. Twelve sharpened logs on the line z = 0.2 at a
 * third of a metre (rows tile across joints), two binding rails behind them, a plank walkway at 1.95 m on posts at
 * x = -1 and 1, an earth berm along the foot and a team shield hung outside.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, P, logRow, berm, shield, post, tris, tagTris} from './fort.mjs'

/** The walkway behind a palisade line along x from x0 to x1: rails, posts at `posts`, deck boards, joists. */
export async function walkway(k, x0, x1, posts, {deck = P.deck} = {}) {
    const zr = P.line - P.r - 0.07
    for (const y of [0.75, deck + 0.75]) await k.box(null, 'timber', [x0, y, zr - 0.07], [x1, y + 0.16, zr + 0.07])
    for (const x of posts) {
        await post(k, 'timber', [x, 0, -0.75], [x, deck, -0.75], 0.08)
        await k.box(null, 'timber', [x - 0.07, deck - 0.2, -0.85], [x + 0.07, deck, zr - 0.07]) // joist
        await k.beam(null, 'timber', [x, 0.5, -0.75], [x, deck - 0.2, zr - 0.07], 0.05, {seg: 4}) // brace
    }
    for (const [i, z] of [-0.85, -0.57, -0.29].entries()) await k.box(null, i % 2 ? 'timber-light' : 'timber', [x0, deck, z], [x1, deck + 0.07, z + 0.27])
}

export async function build(k, {seed = 1, shielded = true} = {}) {
    k.tag = 'berm'; await berm(k, -2, 2)
    k.tag = 'logs'; await logRow(k, -2, 2, P.line, seed)
    k.tag = 'walk'; await walkway(k, -2, 2, [-1, 1])
    k.tag = 'team'; if (shielded) await shield(k, 0.15, 2.3, P.line + P.r - 0.02)
}

export default async s => {
    const k = new Kit(s, 'ps-')
    await build(k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await k.paintAll()
    await deliver(s, 'palisade-straight')
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
