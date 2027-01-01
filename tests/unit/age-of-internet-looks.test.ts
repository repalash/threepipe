import {describe, expect, it} from 'vitest'
import {BASES, createGame, GARDENS, HEAPS, hourOf, NPCS, sides, SIGHTS} from '../../examples/_age-of-internet/sim'
import {play} from '../../examples/_age-of-internet/rival'
import {seenOf, told} from '../../examples/_age-of-internet/looks'

describe('Age of Internet: what one can look at', () => {
    it('everything that stands on the field has a name and a sentence, once you have found it', () => {
        const g = createGame(3)
        const first = seenOf(g)
        // nothing of the other company before it is found
        expect(first.filter(o => o.side)).toEqual([])
        expect(first.length).toBeLessThan(12)
        while (!sides(g)[1].stands.length || hourOf(g) < 12) play(g)
        g.seen.fill(true)
        const all = seenOf(g), count = (what: string) => all.filter(o => o.what === what).length
        expect([count('heap'), count('sight'), count('garden'), count('garage')]).toEqual([HEAPS.length, SIGHTS.length, GARDENS.length, BASES.length])
        expect(all.some(o => o.what === 'stand' && o.side)).toBe(true)
        for (const o of all) {
            const t = told(g, o)
            expect(t?.name.trim(), JSON.stringify(o)).toBeTruthy()
            expect(t!.says.length, t!.name).toBeGreaterThan(10)
            expect(JSON.stringify(t), t!.name).not.toMatch(/undefined|NaN|null/)
        }
        // a company says how many it wants, and the workers of the other one say whose they are
        const firm = all.find(o => o.what === 'home' && NPCS[o.at].building === 'firm')!
        expect(told(g, firm)!.has[0][1]).toMatch(/^\d+ of \d+$/)
        const c = sides(g)[1]
        for (const at of [-1, ...c.workers.map(w => w.id)]) expect(told(g, {what: 'other', at, side: 1})!.says).toContain(g.names[1])
        // what is gone says nothing
        expect(told(g, {what: 'stand', at: 9, side: 1})).toBeUndefined()
    }, 30000)
})
