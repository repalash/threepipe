/**
 * A balance run (skipped unless MIN is set): two computer players for MIN minutes, a line of their state every three.
 * MIN=45 AIA=hard AIB=easy SEED=5 SIZE=112 OUTLAWS=0 STATES=1 npm run test:unit -- tests/unit/grammar-rts/balance.test.ts
 */
import {test, vi} from 'vitest'
vi.mock('../../../examples/grammar-rts/sim/defs.js', () => import('../../../examples/grammar-rts/sim/defs.ts'))
vi.mock('../../../examples/grammar-rts/sim/rng.js', () => import('../../../examples/grammar-rts/sim/rng.ts'))
vi.mock('../../../examples/grammar-rts/sim/map.js', () => import('../../../examples/grammar-rts/sim/map.ts'))
vi.mock('../../../examples/grammar-rts/sim/path.js', () => import('../../../examples/grammar-rts/sim/path.ts'))
vi.mock('../../../examples/grammar-rts/sim/world.js', () => import('../../../examples/grammar-rts/sim/world.ts'))
vi.mock('../../../examples/grammar-rts/sim/ai.js', () => import('../../../examples/grammar-rts/sim/ai.ts'))
import {World} from '../../../examples/grammar-rts/sim/world.js'
import {createAi} from '../../../examples/grammar-rts/sim/ai.js'

test.skipIf(!process.env.MIN)('balance: AI vs AI', () => {
    const w = new World({seed: Number(process.env.SEED ?? 3), size: Number(process.env.SIZE ?? 96), kind: (process.env.KIND as any) ?? 'vale', outlaws: process.env.OUTLAWS !== '0', players: [
        {name: 'A', folk: (process.env.FOLKA as any) ?? 'meadow', ai: (process.env.AIA as any) ?? 'normal'}, {name: 'B', folk: (process.env.FOLKB as any) ?? 'fell', ai: (process.env.AIB as any) ?? 'normal'}]})
    for (const p of w.players) if (p.ai) createAi(w, p.id, p.ai)
    const t0 = performance.now()
    for (let min = 1; min <= Number(process.env.MIN ?? 30) && w.winner === null; min++) {
        w.run(60)
        if (process.env.STATES && min % 6 === 0) for (const p of w.players) {
            const st: Record<string, number> = {}
            let dist = 0, n = 0
            for (const u of w.units.values()) if (u.owner === p.id && u.type === 'folk') {
                const k = (u.order?.kind ?? 'idle') + ':' + (u.gatherType ?? '') + ':' + u.anim; st[k] = (st[k] ?? 0) + 1
                if (u.gatherType === 'tree') { const d = w.nearestDrop(p.id, 'wood', u.x, u.z); if (d) { dist += Math.hypot(d.x - u.x, d.z - u.z); n++ } }
            }
            for (const u of w.units.values()) if (process.env.DETAIL && u.owner === p.id && u.type === 'folk' && u.order?.kind === 'gather' && u.anim === 'idle') {
                const t = w.entities.get(u.order.target!)
                console.log('    IDLE', u.id, u.gatherType, 'target', t ? t.kind + ':' + (t as any).type : 'none', 'path', u.path ? `${u.pathI}/${u.path.length / 2}` : 'null', 'pass', w.grid.passable(Math.floor(u.x / 2), Math.floor(u.z / 2), u.owner), 'stuck', u.stuckN, 'inside', u.inside, 'slot', u.slot, 'gap', t ? w.gap(u, t).toFixed(1) : '-', 'cool', u.cooldown.toFixed(1))
                break
            }
            console.log('  STATES', p.name, 'wood dist', (dist / Math.max(1, n)).toFixed(0), JSON.stringify(st))
        }
        if (min % 3 === 0) console.log(`min ${min}`, w.players.map(p => {
            let vil = 0, mil = 0
            for (const u of w.units.values()) if (u.owner === p.id) u.type === 'folk' ? vil++ : mil++
            const bs: Record<string, number> = {}
            for (const b of w.buildings.values()) if (b.owner === p.id) bs[b.type] = (bs[b.type] ?? 0) + 1
            return `${p.name}: age ${p.age} pop ${p.pop}/${p.popCap} vil ${vil} mil ${mil} res ${Object.values(p.res).map(Math.round).join('/')} ${JSON.stringify(bs)} k${p.stats.killed} l${p.stats.lost}`
        }).join('\n  '), `${Math.round(performance.now() - t0)} ms`)
    }
    for (const p of w.players) {
        const folk = [...w.units.values()].filter(u => u.owner === p.id && u.type === 'folk')
        const st: Record<string, number> = {}
        for (const u of folk) { const k = (u.order?.kind ?? 'idle') + ':' + (u.gatherType ?? '') + ':' + u.anim; st[k] = (st[k] ?? 0) + 1 }
        console.log(p.name, 'gathered', JSON.stringify(Object.fromEntries(Object.entries(p.stats.gathered).map(([k, v]) => [k, Math.round(v)]))), 'folk states', JSON.stringify(st))
    }
    console.log('winner', w.winner, 'time', (w.time / 60).toFixed(1), 'min', Math.round(performance.now() - t0), 'ms')
}, 600000)
