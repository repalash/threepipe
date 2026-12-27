import {describe, expect, it} from 'vitest'
import {
    amount, blocked, counter, craftOf, createGame, DAY, doorOf, FIELD, findPath, GARDENS, HEAPS, HOMES, HOUR, isA, isLow, MID, NPCS, PLACES, RESOURCES, ResourceId, step, total, waresOf,
} from '../../examples/_age-of-internet/sim'

describe('Age of Internet: the field with everybody', () => {
    const far = (a: {x: number, y: number}, b: {x: number, y: number}) => Math.hypot(a.x - b.x, a.y - b.y) / 1000

    it('forty people live there, far from each other, and each trade is there', () => {
        expect(NPCS.length).toBe(40)
        expect(new Set(NPCS.map(n => n.name)).size).toBe(40)
        expect(NPCS.filter(n => !n.craft).length).toBe(8)
        for (const what of ['food', 'treats', 'crafts'] as const) expect(NPCS.some(n => n.craft && isA(waresOf({id: NPCS.indexOf(n)} as any), what)), what).toBe(true)
        HOMES.forEach((a, i) => HOMES.forEach((b, j) => i < j && expect(far(a.house, b.house), `${NPCS[i].name} and ${NPCS[j].name}`).toBeGreaterThan(12)))
        // every cinema and café has somebody who runs it
        for (const o of GARDENS) if (o.what === 'cinema' || o.what === 'cafe') expect(craftOf(createGame().npcs[o.host!])).toBe(o.what === 'cafe' ? 'bake' : 'film')
        expect(PLACES.heap.room % HEAPS.length).toBe(0)
    })

    it('one gets to every door, table, seat and heap', () => {
        const g = createGame(), all = [...HOMES.flatMap(h => [doorOf(h), counter(h), h.seat]), ...GARDENS.flatMap(o => o.benches)]
        for (const p of all) {
            expect(blocked(g, p), `${p.x}, ${p.y}`).toBe(false)
            expect(p.x > FIELD.x && p.y > FIELD.y && p.x < FIELD.x + FIELD.w && p.y < FIELD.y + FIELD.h).toBe(true)
            const {x, y} = findPath(g, MID, p).pop()!
            expect([x, y]).toEqual([p.x, p.y])
        }
    })

    it('for six days they eat, spend time and cash in gardens, cinemas and cafés, and nothing is lost', () => {
        const g = createGame(3), start = createGame(3), bought: Record<string, number> = {}, sat = new Set<string>(), low = NPCS.map(() => 0)
        const solid = HOMES.flatMap(h => [h.house, h.table])
        g.you.routines = {}
        for (let i = 0; i < 6 * DAY; i++) {
            // you live on
            g.net.fed = amount(g.net, 'fed') + 100 - amount(g.you.has, 'fed')
            g.you.has.fed = 100
            for (const o of step(g).sales) bought[waresOf(g.npcs[o.by])] = (bought[waresOf(g.npcs[o.by])] ?? 0) + 1
            for (const n of g.npcs) {
                if (isLow(n, 'fed') && n.doing !== 'sleeps') low[n.id]++
                if (n.goal?.what === 'garden' && !n.path.length) sat.add(GARDENS.find(o => o.benches.some(b => b.x === n.goal!.x && b.y === n.goal!.y))!.what)
            }
            if (i % 50) continue
            for (const k of Object.keys(RESOURCES) as ResourceId[]) if (Math.abs(total(g, k) - total(start, k) - amount(g.net, k)) > 1e-6) throw new Error(`${k} after ${i}`)
            for (const n of g.npcs) if (solid.some(o => n.x > o.x && n.x < o.x + o.w && n.y > o.y && n.y < o.y + o.h)) throw new Error(`${n.name} in a wall after ${i}`)
        }
        expect(total(g, 'cash')).toBe(total(start, 'cash'))
        expect([...sat].sort()).toEqual(['cafe', 'cinema', 'flowers', 'pond'])
        for (const k of ['apples', 'ticket', 'cake', 'book', 'puzzles', 'map']) expect(bought[k], k).toBeGreaterThan(3)
        // on the whole they have enough to eat
        expect(low.reduce((a, b) => a + b) / NPCS.length / 6 / HOUR).toBeLessThan(4)
    }, 30000)

    it('the same start gives the same game', () => {
        const a = createGame(7), b = createGame(7)
        for (let i = 0; i < DAY; i++) {
            step(a)
            step(b)
        }
        expect(a).toEqual(b)
    }, 20000)
})
