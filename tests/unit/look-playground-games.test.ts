import {describe, expect, it} from 'vitest'
import {GAMES} from '../../examples/look-playground/games/index'
import {Paddle} from '../../examples/look-playground/games/paddle'
import {Platformer} from '../../examples/look-playground/games/platformer'
import {Runner} from '../../examples/look-playground/games/runner'
import {Snake} from '../../examples/look-playground/games/snake'
import type {Game, Thing} from '../../examples/look-playground/games/types'

const DT = 1 / 60
const play = (g: Game, seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds / DT && !g.over; i++) { g.step(DT, g.bot()); each?.() }
    return g
}
const none = {held: {}, hit: {}}

describe('look playground games', () => {
    it.each(GAMES.map(G => [new G().name, G] as const))('%s: the same input gives the same game, and every thing has a place', (_, G) => {
        const run = () => {
            const g = new G(), seen: Thing[][] = []
            g.reset(5)
            play(g, 12, () => { const t: Thing[] = []; g.things(t); if (seen.length < 40) seen.push(t) })
            for (const t of seen.flat()) expect([t.x, t.y, t.z].every(Number.isFinite), t.m).toBe(true)
            const last: Thing[] = []
            g.things(last)
            return JSON.stringify([g.score, last])
        }
        expect(run()).toBe(run())
    })
    it('snake: the bot eats; a wall ends the game', () => {
        const g = new Snake()
        g.reset(2)
        play(g, 60)
        expect(g.body.length).toBeGreaterThan(20)
        g.reset(2)
        g.apple = [0, 0]
        for (let i = 0; i < 60 * 5; i++) g.step(DT, none)
        expect(g.over).toBe(true)
    })
    it('paddle: returns are made, and someone wins', () => {
        const g = new Paddle()
        g.reset(3)
        play(g, 600)
        expect(Math.max(...g.points)).toBe(7)
    })
    it('runner: the bot gets far; without a jump it ends at the first hurdle', () => {
        const g = new Runner()
        for (const seed of [1, 2, 3, 4]) { g.reset(seed); play(g, 60); expect(g.x, 'seed ' + seed).toBeGreaterThan(400) }
        g.reset(1)
        for (let i = 0; i < 60 * 10; i++) g.step(DT, none)
        expect(g.over).toBe(true)
        expect(g.x).toBeLessThan(20)
    })
    it('platformer: the bot reaches the flag with coins; standing still ends nothing', () => {
        const g = new Platformer()
        g.reset()
        play(g, 90)
        expect(g.won, `stopped at ${g.x.toFixed(1)}, ${g.y.toFixed(1)} of ${g.flag}`).toBe(true)
        expect(g.coins).toBeGreaterThan(0)
        g.reset()
        for (let i = 0; i < 60; i++) g.step(DT, none)
        expect(g.x).toBeCloseTo(2, 1)
        expect(g.y).toBe(0)
    })
})
