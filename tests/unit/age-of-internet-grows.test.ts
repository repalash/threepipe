import {describe, expect, it} from 'vitest'
import {amount, builtOn, createGame, DAY, dayOf, FIRMS, floorsOf, Game, grownToday, GROWS, HOMES, isGrowing, NPCS, sizeOfFirm, wantsOf, wishOf, yearOf} from '../../examples/_age-of-internet/sim'
import {play} from '../../examples/_age-of-internet/rival'

const DAYS = Array.from({length: 20}, (_, i) => i), all = FIRMS.map((_, i) => i)
const shopper = (g: Game, firm: number) => g.npcs.find(n => NPCS[n.id].firm === firm)!

describe('Age of Internet: the area grows', () => {
    it('companies get higher one after the other, never lower, and only so high. Who is a building of its own stays as it is', () => {
        for (const i of all) {
            expect(floorsOf(i, 0)).toBe(FIRMS[i].floors)
            for (const d of DAYS) expect(floorsOf(i, d + 1) - floorsOf(i, d)).toBe(isGrowing(i, d) ? 1 : 0)
            expect(floorsOf(i, 99)).toBe(FIRMS[i].model ? FIRMS[i].floors : GROWS.most)
            expect([builtOn(i, 0), DAYS.every(d => builtOn(i, d) <= d && (builtOn(i, d) === 0 || isGrowing(i, builtOn(i, d) - 1)))]).toEqual([0, true])
        }
        // each day somebody, and never all of them
        for (const d of DAYS.slice(0, 9)) {
            const n = all.filter(i => isGrowing(i, d)).length
            expect(n > 0 && n < 5).toBe(true)
        }
    })

    it('who has grown wants more, is bigger on the list, and who knows them hears of it in the morning', () => {
        const g = createGame(1, 'alone'), firm = all.find(i => isGrowing(i, 0))!, n = shopper(g, firm), {wants} = FIRMS[firm]
        g.age = 1
        n.has.desktop = wants
        expect([dayOf(g), wantsOf(g, n.id), wishOf(g, n), grownToday(g)]).toEqual([0, wants, undefined, []])
        const size = sizeOfFirm(g, n), heard: number[] = []
        g.seen.fill(true)
        // until the first morning after it
        for (let i = 0; i < DAY && dayOf(g) < 1; i++) play(g)
        for (let i = 0; i < DAY && !heard.length; i++) {
            play(g)
            if (g.events.includes('grown')) heard.push(...grownToday(g).map(o => NPCS[o.id].firm!))
        }
        expect([yearOf(g), wantsOf(g, n.id), heard.includes(firm)]).toEqual([1979, wants + GROWS.wants, true])
        if (amount(n.has, 'desktops') === wants) expect([!!wishOf(g, n), sizeOfFirm(g, n) > size]).toEqual([true, true])
        // who has not found them hears nothing
        g.seen.fill(false)
        expect(grownToday(g)).toEqual([])
        expect(HOMES[n.id].house.w).toBeGreaterThan(0)
    })
})
