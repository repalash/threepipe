/**
 * palisade-gate: a log gate on 3 x 1 tiles (6 x 2 m). Two thick gate posts carry a log lintel at 3.9 m with a team
 * banner; four logs each side on the palisade pitch (runs join at x = -3 and 3), walkways behind them, the berm along
 * the foot. Moving parts: `palisade-gate-leaf-l` and `-r`, each four sharpened logs on two battens and a brace, with
 * their pivots on the hinge lines (x = -1.22 and 1.22, z = 0.2); they swing inwards (-z).
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, P, log, logRow, berm, banner, post, tris, tagTris} from './fort.mjs'
import {walkway} from './palisade-straight.mjs'

const HINGE = 1.22
// six materials: dirt, bark, timber-light, timber, rope, team
export const PG_REMAP = {iron: 'timber', gold: 'timber'}

async function leaf(s, side) {
    const sx = side === 'l' ? -1 : 1, k = new Kit(s, `pl${side}-`), hinge = [sx * HINGE, 0, P.line]
    const lx = u => -sx * u
    const names = []
    const add = async fn => { const before = new Set((await k.run({op: 'inspect'})).data.names); await fn(); names.push(...(await k.run({op: 'inspect'})).data.names.filter(n => !before.has(n))) }
    // the first object made sets the joined leaf's origin: a batten placed with its centre on the hinge line
    await add(async() => {
        const n = k.nm()
        await k.run({op: 'primitive', type: 'cube', name: n, width: 1.16, height: 0.18, depth: 0.1, position: hinge})
        await k.run({op: 'transform', object: n, verts: [0, 1, 2, 3, 4, 5, 6, 7], move: [lx(0.6), 0.6, -P.r - 0.05]})
        k.rec(n, 'timber')
    })
    await add(() => k.box(null, 'timber', [Math.min(lx(0.04), lx(1.18)) + hinge[0], 2.1, hinge[2] - P.r - 0.1], [Math.max(lx(0.04), lx(1.18)) + hinge[0], 2.28, hinge[2] - P.r]))
    await add(() => k.beam(null, 'timber', [hinge[0] + lx(0.1), 0.7, hinge[2] - P.r - 0.05], [hinge[0] + lx(1.1), 2.15, hinge[2] - P.r - 0.05], 0.05, {seg: 4}))
    for (const [i, u] of [0.15, 0.45, 0.75, 1.05].entries()) await add(() => log(k, hinge[0] + lx(u), hinge[2], 2.85 + [0.05, -0.08, 0.1, -0.02][i], {r: 0.15}))
    await k.paintAll()
    const name = `palisade-gate-leaf-${side}`
    await k.run({op: 'join', object: names, name})
    return name
}

export async function build(s, k, {leaves = true} = {}) {
    k.tag = 'berm'
    await berm(k, -3, -1.24); await berm(k, 1.24, 3)
    await k.box(null, 'dirt', [-1.24, 0, -0.55], [1.24, 0.04, 0.85]) // the trodden way through
    k.tag = 'logs'
    await logRow(k, -3, -1.667, P.line, 5); await logRow(k, 1.667, 3, P.line, 6)
    for (const sx of [-1, 1]) await log(k, sx * 1.5, P.line, 4.4, {r: 0.26, tip: 0.5, seg: 8})
    await k.cyl(null, 'bark', [-1.95, 3.95, P.line], 0.19, 3.9, {axis: 'x', seg: 8})
    for (const sx of [-1, 1]) await k.cyl(null, 'rope', [sx * 1.5 - 0.3, 3.95, P.line], 0.21, 0.12, {axis: 'x', seg: 8})
    k.tag = 'walk'
    await walkway(k, -3, -1.74, [-2.4]); await walkway(k, 1.74, 3, [2.4])
    k.tag = 'team'
    await banner(k, 0, 3.8, P.line + 0.19, {w: 0.9, h: 1.3, tail: 0.3, trim: null})
    await k.paintAll()
    const keep = []
    if (leaves) keep.push(await leaf(s, 'l'), await leaf(s, 'r'))
    return keep
}

export default async s => {
    const k = new Kit(s, 'pg-')
    k.remap = PG_REMAP
    const keep = await build(s, k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await deliver(s, 'palisade-gate', {keep})
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
