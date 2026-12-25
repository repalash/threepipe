/**
 * Whole matches of Gablecrown, headless: computer players against each other (examples/grammar-rts/sim). A strong AI
 * beats a weak one within a match's length; four play for a while without errors; a lantern game is won by the spire.
 */
import {describe, expect, test, vi} from 'vitest'

// the simulation's sources, not a stale build (see sim.test.ts)
vi.mock('../../../examples/grammar-rts/sim/defs.js', () => import('../../../examples/grammar-rts/sim/defs.ts'))
vi.mock('../../../examples/grammar-rts/sim/rng.js', () => import('../../../examples/grammar-rts/sim/rng.ts'))
vi.mock('../../../examples/grammar-rts/sim/map.js', () => import('../../../examples/grammar-rts/sim/map.ts'))
vi.mock('../../../examples/grammar-rts/sim/path.js', () => import('../../../examples/grammar-rts/sim/path.ts'))
vi.mock('../../../examples/grammar-rts/sim/world.js', () => import('../../../examples/grammar-rts/sim/world.ts'))
vi.mock('../../../examples/grammar-rts/sim/ai.js', () => import('../../../examples/grammar-rts/sim/ai.ts'))

import {createAi} from '../../../examples/grammar-rts/sim/ai.js'
import {type AiLevel, type GameOptions, World} from '../../../examples/grammar-rts/sim/world.js'

function match(options: GameOptions, minutes: number) {
    const w = new World(options)
    options.players.forEach((p, i) => createAi(w, i, p.ai as AiLevel))
    const t0 = performance.now()
    for (let m = 0; m < minutes && w.winner === null; m++) w.run(60)
    return {w, ms: performance.now() - t0}
}

describe('matches', () => {
    test.each([[5, 'vale'], [8, 'highlands']] as const)('seed %s (%s): Hard beats Easy within 45 minutes', (seed, kind) => {
        const {w} = match({seed, size: 112, kind, players: [{name: 'Hard', folk: 'meadow', ai: 'hard'}, {name: 'Easy', folk: 'fell', ai: 'easy'}]}, 45)
        expect(w.winner).toBe(0)
        expect(w.time / 60).toBeGreaterThan(12)
        expect(w.players[1].alive).toBe(false)
        expect(w.players[0].age).toBeGreaterThanOrEqual(2)
    }, 120_000)

    test('four Normal players for 20 minutes: no errors, everyone grows and fights', () => {
        const {w, ms} = match({seed: 3, size: 160, players: [
            {name: 'A', folk: 'meadow', ai: 'normal'}, {name: 'B', folk: 'fell', ai: 'normal'}, {name: 'C', folk: 'sun', ai: 'normal'}, {name: 'D', folk: 'meadow', ai: 'normal'}]}, 20)
        for (const p of w.players) {
            if (!p.alive || p.neutral) continue
            expect(p.stats.gathered.food + p.stats.gathered.wood).toBeGreaterThan(3000)
            expect(p.age).toBeGreaterThanOrEqual(1)
        }
        expect(w.players.reduce((s, p) => s + p.stats.killed, 0)).toBeGreaterThan(10)
        // fast enough to fast-forward: 20 minutes of four towns well under the time it covers
        expect(ms).toBeLessThan(60_000)
    }, 120_000)

    test('a lantern game: a lit spire standing long enough wins', () => {
        const w = new World({seed: 2, size: 96, victory: 'lantern', lanternTime: 60, players: [{name: 'A', folk: 'sun'}, {name: 'B', folk: 'meadow'}]})
        const hall = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')!
        w.players[0].age = 3
        let spire
        for (let r = 6; r < 30 && !spire; r++) for (const [dx, dz] of [[r, 0], [-r - 9, 0], [0, r], [0, -r - 9]]) if (!spire) spire = w.placeBuilding(0, 'monument', hall.tx + dx, hall.tz + dz, 0, true) ?? undefined
        expect(spire?.litAt).toBeDefined()
        w.run(65)
        expect(w.winner).toBe(0)
        expect(w.events.some(e => e.e === 'victory' && e.how === 'lantern')).toBe(true)
    })
})
