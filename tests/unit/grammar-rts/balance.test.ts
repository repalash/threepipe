/**
 * A balance run (skipped unless MIN is set): two computer players for MIN minutes, a line of their state every three.
 * MIN=45 AIA=hard AIB=easy SEED=5 SIZE=112 OUTLAWS=0 STATES=1 npm run test:unit -- tests/unit/grammar-rts/balance.test.ts
 * SWAP=1 swaps the two starts (a seat's advantage from the code's order, not the land, shows as the same seat winning).
 * WAVES=1 logs each wave (its size at the start, what is left at the end, the enemy hall's hp) and, at the end, what
 * killed each side's units and where (at home, in the field, at the enemy).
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
        {name: 'A', folk: (process.env.FOLKA as any) ?? 'meadow', ai: (process.env.AIA as any) ?? 'normal'}, {name: 'B', folk: (process.env.FOLKB as any) ?? 'fell', ai: (process.env.AIB as any) ?? 'normal'}]}, true)
    if (process.env.SWAP) w.map.starts.reverse()
    ;(w as any)._setup()
    const ais = w.players.filter(p => p.ai).map(p => createAi(w, p.id, p.ai!))
    const t0 = performance.now()
    const waves = !!process.env.WAVES
    const lastHit = new Map<number, string>()
    const killedBy: Record<string, number>[] = w.players.map(() => ({}))
    const where: Record<string, number>[] = w.players.map(() => ({}))
    const was = ais.map(() => false)
    const hallOf = (p: number) => [...w.buildings.values()].find(b => b.owner === p && b.type === 'hall')
    const step = (sec: number) => {
        if (!waves) { w.run(sec); return }
        for (let k = 0; k < sec; k++) {
            w.run(1)
            for (const e of w.events.splice(0)) {
                if (e.e === 'hit') { const a = w.entities.get(e.by) as any; if (a) lastHit.set(e.id, a.kind === 'unit' ? a.type : 'B:' + a.type) }
                if (e.e === 'death' && killedBy[e.owner] && !w.players[e.owner].neutral) {
                    const by = lastHit.get(e.id) ?? '?'
                    killedBy[e.owner][by] = (killedBy[e.owner][by] ?? 0) + 1
                    const own = hallOf(e.owner), foe = hallOf(1 - e.owner)
                    const zone = own && Math.hypot(own.x - e.x, own.z - e.z) < 35 ? 'home' : foe && Math.hypot(foe.x - e.x, foe.z - e.z) < 35 ? 'atEnemy' : 'field'
                    const key = (e.type === 'folk' ? 'folk' : 'mil') + '@' + zone
                    where[e.owner][key] = (where[e.owner][key] ?? 0) + 1
                }
            }
            ais.forEach((ai, i) => {
                const st = ai.state
                if (st.attacking === was[i]) return
                was[i] = st.attacking
                const h = hallOf(1 - ai.player)
                const mix: Record<string, number> = {}
                for (const id of st.waveIds) { const u = w.units.get(id); if (u) mix[u.type] = (mix[u.type] ?? 0) + 1 }
                console.log('WAVE', (w.time / 60).toFixed(1), w.players[ai.player].name, st.attacking ? 'start' : 'end', 'size', st.waveIds.length, 'alive', st.waveIds.filter(id => w.units.has(id)).length,
                    'foe hall', h ? `${Math.round(h.hp)}/${Math.round(h.maxHp)}` : 'none', st.attacking ? JSON.stringify(mix) : '')
            })
        }
    }
    for (let min = 1; min <= Number(process.env.MIN ?? 30) && w.winner === null; min++) {
        step(60)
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
    if (waves) w.players.forEach((p, i) => console.log('LOSS', p.name, JSON.stringify(killedBy[i]), JSON.stringify(where[i])))
    console.log('winner', w.winner, 'time', (w.time / 60).toFixed(1), 'min', Math.round(performance.now() - t0), 'ms')
}, 600000)
