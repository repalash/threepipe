/**
 * wall-run: a sheet case, not an asset. The kit placed on the 2 m grid as a player would: two straight runs left of
 * the gate, one right of it, the corner turret, and a run turned +90 degrees about y going back along -z. Each piece is
 * built by its own script's `build` and moved; nothing is adjusted, so any gap or overlap at a joint shows here.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, tris} from './fort.mjs'
import * as straight from './wall-straight.mjs'
import * as corner from './wall-corner.mjs'
import * as gate from './wall-gate.mjs'
import * as end from './wall-end.mjs'
import * as tower from './stone-tower.mjs'
import * as pstraight from './palisade-straight.mjs'
import * as pcorner from './palisade-corner.mjs'
import * as pgate from './palisade-gate.mjs'
import * as castle from './castle.mjs'

const names = async s => (await s.run({op: 'inspect'})).data.names

async function place(s, make, at, angle = 0) {
    const before = new Set(await names(s))
    await make()
    const mine = (await names(s)).filter(n => !before.has(n))
    if (angle) await s.run({op: 'transform', object: mine, angle, axis: 'y', pivot: [0, 0, 0]})
    await s.run({op: 'transform', object: mine, move: at})
    return mine
}

export default async s => {
    let i = 0
    const piece = async(mod, at, angle, opts) => place(s, async() => {
        const k = new Kit(s, `p${++i}-`)
        if (mod === castle) { k.remap = castle.REMAP; await castle.build(s, k) } else if (mod === pgate) { k.remap = pgate.PG_REMAP; await pgate.build(s, k) } else if (mod === gate) { k.remap = gate.GATE_REMAP; await gate.build(s, k) } else if (mod === tower) { k.remap = {gold: 'iron'}; await mod.build(k); await k.paintAll() } else if (mod === corner) { k.remap = {gold: 'iron'}; await mod.build(k); await k.paintAll() } else { await mod.build(k, opts); await k.paintAll() }
    }, at, angle)
    if (process.env.LAYOUT === 'open') {
        // every gate with its leaves swung open about their own pivots (inwards, -z): the hinges must stay on the jambs
        await piece(gate, [-11, 0, 0]); await piece(pgate, [-2, 0, 0]); await piece(castle, [8, 0, 0])
        for (const [n, a] of [['wall-gate-leaf-l', 1.7], ['wall-gate-leaf-r', -1.7], ['palisade-gate-leaf-l', 1.6], ['palisade-gate-leaf-r', -1.6], ['castle-gate-leaf-l', 1.5], ['castle-gate-leaf-r', -1.5]]) {
            // explicit pivot: transform's default pivot is the world origin, not the object origin (tool bug, see README)
            const pivot = (await s.run({op: 'inspect', object: n})).data.position
            await s.run({op: 'transform', object: n, angle: a, axis: 'y', pivot})
        }
    } else if (process.env.LAYOUT === 'palisade') {
        await piece(pgate, [0, 0, 0])
        await piece(pstraight, [-5, 0, 0], 0, {seed: 2}); await piece(pstraight, [5, 0, 0], 0, {seed: 3, shielded: false})
        await piece(pcorner, [8, 0, 0])
        await piece(pstraight, [8, 0, -3], Math.PI / 2, {seed: 4, shielded: false})
    } else if (process.env.LAYOUT === 'tower') {
        // a stone tower set into a run: straight, tower (2 x 2 tiles), straight
        await piece(straight, [-4, 0, 0], 0, {bannered: false}); await piece(tower, [0, 0, 0]); await piece(straight, [4, 0, 0])
    } else {
        await piece(gate, [0, 0, 0])
        await piece(straight, [-6, 0, 0]); await piece(straight, [-10, 0, 0], 0, {bannered: false}); await piece(straight, [6, 0, 0], 0, {bannered: false})
        await piece(corner, [9, 0, 0])
        await piece(straight, [9, 0, -3], Math.PI / 2); await piece(straight, [9, 0, -7], Math.PI / 2, {bannered: false})
        await piece(end, [9, 0, -10], Math.PI / 2)
    }
    await deliver(s, process.env.LAYOUT ? `${process.env.LAYOUT}-run` : 'wall-run', {keep: ['wall-gate-leaf-*', 'palisade-gate-leaf-*', 'castle-gate-leaf-*']})
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
