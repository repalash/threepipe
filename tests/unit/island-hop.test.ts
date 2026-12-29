import {describe, expect, it} from 'vitest'
import {Game, type Input, STEP} from '../../examples/island-hop/game.js'

const keys = (k: string): Input => ({left: 'lL'.includes(k), right: 'RJ'.includes(k), jump: 'JuL'.includes(k)})
/** `R12` is twelve tenths of a second to the right, `J` that with a jump, `.` nothing, `u` a jump only, `l` and `L` the same to the left */
function play(game: Game, line: string, each?: () => void) {
    for (const [, k, n] of line.matchAll(/([RJ.ulL])(\d+)/g)) for (let i = 0; i < Number(n) * 12; i++) { game.step(keys(k)); each?.() }
    return game.events.splice(0).map(e => e.type)
}
const at = (x: number, y: number) => { const g = new Game(); g.x = x; g.y = y; play(g, '.3'); return g }

/** a way through the level, found by a search */
const THROUGH = 'R1J1R1J2R2J1R3J4L1J1R1J1R1J1R1J1.1R1J1R1J2R1J2R1J1R1J2R1J2R1J3L1J1R2l1J3R2J1u1J1u1J3u1R1J1R4J1R1J1R4J4R1J1R1J4R1J3R1J5R1J2R2J6R2J10R2J1R1J2R1J1R1J1R1J1R1J3R3J1R1J1R1J1.1J1R1J1R2J4R1J3R1J1R2J1R1J2R1J1R3J4R1J1R1J8R2J1R3J1R3J1R1J1R1J2'

describe('Island Hop', () => {
    it('can be finished without a scratch', () => {
        const g = new Game(), seen = play(g, THROUGH)
        expect(g.state).toBe('won')
        expect(g.health).toBe(3)
        expect(seen).toContain('win')
        expect(seen).toContain('checkpoint')
        expect(g.coins.size).toBeGreaterThan(20)
        // a second time goes the same way
        g.restart()
        play(g, THROUGH)
        expect(g.state).toBe('won')
    })
    it('jumps higher the longer the key is held', () => {
        const high = (line: string) => { const g = at(2.5, 0); let top = 0; play(g, line, () => { top = Math.max(top, g.y) }); return top }
        expect(high('u8')).toBeCloseTo(2.52, 1)
        const g = at(2.5, 0)
        let tap = 0
        for (let i = 0; i < 100; i++) { g.step(keys(i < 5 ? 'u' : '.')); tap = Math.max(tap, g.y) }
        expect(tap).toBeGreaterThan(0.9)
        expect(tap).toBeLessThan(1.5)
    })
    it('takes a jump just after the edge, and one pressed just before the ground', () => {
        const run = (late: number) => { const g = at(12.5, 0); while (g.ground || g.x < 14) g.step(keys('R')); for (let i = 0; i < late / STEP; i++) g.step(keys('R')); g.step(keys('J')); return g.vy > 5 }
        expect(run(0.06)).toBe(true)
        expect(run(0.2)).toBe(false)
        const g = at(2.5, 0)
        g.step(keys('u'))
        let again = false
        while (!g.ground) { const soon = g.vy < 0 && g.y < 0.7; g.step(keys(soon ? 'u' : '.')) }
        for (let i = 0; i < 4; i++) { g.step(keys('u')); again ||= g.vy > 5 }
        expect(again).toBe(true)
    })
    it('squashes a hog from above, and is hurt by it from the side', () => {
        const g = at(17.5, 0), hog = g.walkers[0]
        Object.assign(g, {x: hog.x, y: 1.6, vy: -3, ground: undefined, safe: 0})
        expect(play(g, '.3')).toContain('stomp')
        expect(hog.flat).toBeGreaterThan(0)
        expect(g.health).toBe(3)
        const o = at(17.5, 0)
        o.safe = 0
        o.x = o.walkers[0].x - 0.9
        expect(play(o, 'R2')).toContain('hurt')
        expect(o.health).toBe(2)
        // for a moment after that nothing hurts
        play(o, '.2')
        expect(o.health).toBe(2)
    })
    it('comes back at the last flag after a fall, with full health', () => {
        const g = at(69.2, 4)
        expect(g.checkpoint).toBe(0)
        g.health = 1
        g.x = 79
        const seen = play(g, '.30')
        expect(seen).toEqual(expect.arrayContaining(['die', 'respawn']))
        expect(g.state).toBe('play')
        expect(g.health).toBe(3)
        expect(g.x).toBeCloseTo(70.1, 1)
        expect(g.ground).toBeDefined()
    })
    it('gives one coin for a crate, however often it is hit', () => {
        const g = at(20.5, 0)
        g.walkers.length = 0
        expect(play(g, 'u4').filter(e => e === 'coin' || e === 'bump')).toEqual(['bump', 'coin'])
        play(g, '.4')
        expect(play(g, 'u4').filter(e => e === 'coin' || e === 'bump')).toEqual(['bump'])
        expect(g.crates.size).toBe(1)
    })
    it('is carried by what moves, and dropped by a plank, which comes back', () => {
        const g = at(54.6, 1.05), from = g.x - (g.solids.find(s => s.kind === 'mover')!.x0)
        play(g, '.15')
        expect(g.ground?.kind).toBe('mover')
        expect(g.x - g.ground!.x0).toBeCloseTo(from, 1)
        const p = at(79.9, 4.05)
        expect(p.ground?.kind).toBe('plank')
        play(p, '.5')
        expect(p.y).toBeLessThan(3.5)
        p.state = 'won' // (stays as it is, the world goes on)
        play(p, '.30')
        expect(p.solids.filter(s => s.kind === 'plank' && s.off)).toHaveLength(0)
    })
    it('has nothing standing inside another thing', () => {
        const {level, solids} = new Game(), inside = ([x, y]: number[], r: number) => solids.some(s => x + r > s.x0 && x - r < s.x1 && y + r > s.y0 && y - r < s.y1 - 0.001 && s.kind !== 'mover')
        for (const c of [...level.coins, ...level.stars, ...level.hearts]) expect(inside(c, 0.2), String(c)).toBe(false)
        for (const [x, y] of [...level.springs, ...level.spikes, ...level.checkpoints, ...level.walkers]) expect(solids.some(s => s.kind === 'ground' && x > s.x0 && x < s.x1 && s.y1 === y), `${x}, ${y}`).toBe(true)
        // each hog has its own ground to walk on
        for (const [, y, a, b] of level.walkers) for (const x of [a, b]) expect(solids.some(s => s.kind === 'ground' && x >= s.x0 && x <= s.x1 && s.y1 === y), `hog to ${x}`).toBe(true)
    })
})
