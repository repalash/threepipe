import {describe, expect, it} from 'vitest'
import {
    amount, AT_BED, AT_DISKS, atTable, blocked, BUILDINGS, can, canMove, counter, craftOf, createGame, DAY, doorOf, EACH, eyes, FIELD, findPath, GARAGE, GARDENS, HAS_TABLE, HEAPS, hired, HOMES, HOUR, isA, isFound, isLow, knowsFood, knowsPeople, LOT, MID, NPCS, OFFICE, PLACES, RESOURCES, ResourceId, sees, TICKS, step, TABLES, total, waresOf, roleOf, count,
} from '../../examples/_age-of-internet/sim'

describe('Age of Internet: the field with everybody', () => {
    const far = (a: {x: number, y: number}, b: {x: number, y: number}) => Math.hypot(a.x - b.x, a.y - b.y) / 1000

    it('many people live there, in houses and blocks far from each other, and each trade is there', () => {
        expect(NPCS.length).toBe(45)
        expect(new Set(NPCS.map(n => n.name)).size).toBe(45)
        expect(NPCS.filter(n => !n.craft).length).toBeGreaterThan(6)
        const families = Object.values(Object.groupBy(NPCS, n => n.family)) as typeof NPCS[]
        for (const all of families) expect([all.length, new Set(all.map(n => [n.house.col, n.house.row, n.floor].join())).size]).toEqual([BUILDINGS[all[0].building].family, 1])
        expect(new Set(NPCS.filter(n => n.building === 'block').map(n => n.floor)).size).toBe(BUILDINGS.block.floors)
        for (const what of ['food', 'treats', 'crafts'] as const) expect(NPCS.some(n => n.craft && isA(waresOf({id: NPCS.indexOf(n)} as any), what)), what).toBe(true)
        HOMES.forEach((a, i) => HOMES.forEach((b, j) => i < j && a.house.x !== b.house.x && expect(far(a.house, b.house), `${NPCS[i].name} and ${NPCS[j].name}`).toBeGreaterThan(15)))
        // every cinema and café has somebody who runs it
        for (const o of GARDENS) if (o.what === 'cinema' || o.what === 'cafe') expect(craftOf(createGame().npcs[o.host!])).toBe(o.what === 'cafe' ? 'bake' : 'film')
        expect(PLACES.heap.room % HEAPS.length).toBe(0)
    })

    it('one gets to every door, table, seat and heap', () => {
        const g = createGame(), all = [...HOMES.flatMap((h, i) => HAS_TABLE[i] ? [doorOf(h), counter(h), h.seat] : [doorOf(h), h.seat]), ...GARDENS.flatMap(o => o.benches), AT_BED, AT_DISKS, ...TABLES.map((_, i) => atTable(i))]
        for (const p of all) {
            expect(blocked(g, p), `${p.x}, ${p.y}`).toBe(false)
            expect(p.x > FIELD.x && p.y > FIELD.y && p.x < FIELD.x + FIELD.w && p.y < FIELD.y + FIELD.h).toBe(true)
            const {x, y} = findPath(g, {x: MID.x, y: MID.y + 9000}, p).pop()!
            expect([x, y]).toEqual([p.x, p.y])
        }
    })

    it('for four days they eat, spend time and cash in gardens, cinemas and cafés, and nothing is lost', () => {
        const g = createGame(3), start = createGame(3), bought: Record<string, number> = {}, sat = new Set<string>(), low = NPCS.map(() => 0)
        const solid = HOMES.flatMap((h, i) => HAS_TABLE[i] ? [h.house, h.table] : [h.house])
        g.you.routines = {}
        for (let i = 0; i < 4 * DAY; i++) {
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
        expect(low.reduce((a, b) => a + b) / NPCS.length / 4 / HOUR).toBeLessThan(4)
    }, 30000)

    it('you start with four workers who have a role each and are at it, and with some things to go on with', () => {
        const g = createGame(1, 'alone'), start = {tv: count(g.places.parts, 'tv'), program: count(g.places.disks, 'program'), computer: count(g.places.done, 'computer')}
        expect(hired(g).map(w => [w.table, w.x, w.y, roleOf(w)])).toEqual(['collector', 'programmer', 'builder', 'seller'].map((k, i) => [i + 1, atTable(i + 1).x, atTable(i + 1).y, k]))
        expect(start).toEqual({tv: 8, program: 6, computer: 4})
        for (let i = 0; i < 3 * HOUR; i++) step(g)
        // in the first minutes all of them have done something, but the seller: there is no stand yet
        expect([g.today.got > 2, (g.today.made.program ?? 0) > 3, (g.today.made.computer ?? 0) > 2, hired(g)[3].job]).toEqual([true, true, true, undefined])
        // each computer took an old television and a program
        const made = g.today.made.computer!
        expect(count(g.places.done, 'computer')).toBeGreaterThanOrEqual(start.computer + made - 1)
        expect([amount(g.net, 'tv') <= -made, amount(g.net, 'program') <= g.today.made.program! - made]).toEqual([true, true])
    })

    it('a role is all of the work that belongs to it, and another one can be had at any time', () => {
        const g = createGame(), [, , builder, seller] = hired(g)
        g.stand = {x: 74120, y: 27776, open: true}
        const did = new Set<string>()
        for (let i = 0; i < 3 * HOUR; i++) {
            step(g)
            did.add(seller.job ?? '')
        }
        // brings them there, and then stands there
        expect([did.has('stock'), did.has('tend')]).toEqual([true, true])
        // a builder does not write programs: there has to be a programmer
        step(g, [{type: 'task', who: hired(g)[1].id, job: 'fetch'}])
        g.places.disks.fill(undefined)
        for (let i = 0; i < 2 * HOUR; i++) step(g)
        expect([builder.job, roleOf(builder), roleOf(hired(g)[1])]).toEqual([undefined, 'builder', 'collector'])
        step(g, [{type: 'task', who: builder.id, job: 'code'}])
        for (let i = 0; i < 2 * HOUR; i++) step(g)
        expect([roleOf(builder), count(g.places.disks, 'program') > 2]).toEqual(['programmer', true])
    })

    it('a family shares its food: who has nothing takes from the others at home', () => {
        const g = createGame(5), all = g.npcs.filter(n => NPCS[n.id].family === NPCS.find(o => o.building === 'house')!.family)
        for (const n of all) n.has.apples = 0
        all[0].has.apples = 12
        const others = all.slice(1)
        for (let i = 0; i < DAY; i++) {
            for (const n of all) n.has.cash = 0
            g.you.has.fed = 100
            step(g)
        }
        for (const n of others) expect(amount(n.has, 'fed'), n.name).toBeGreaterThan(0)
        expect(amount(all[0].has, 'apples')).toBeLessThan(9)
    })

    it('the same start gives the same game', () => {
        const a = createGame(7), b = createGame(7)
        for (let i = 0; i < DAY; i++) {
            step(a)
            step(b)
        }
        expect(a).toEqual(b)
    }, 20000)

    it('at the start you see your own land, and nobody but those who work for you is near it', () => {
        const g = createGame(), look = eyes(g)
        expect([isFound(g, GARAGE), isFound(g, OFFICE), knowsPeople(g), knowsFood(g)]).toEqual([true, true, false, false])
        expect(g.seen.filter(Boolean).length / g.seen.length).toBeLessThan(0.2)
        g.npcs.forEach((n, i) => NPCS[i].building === 'quarters' ? expect(n.doing).toBe('works') : expect([sees(look, n), isFound(g, HOMES[i].house)], n.name).toEqual([false, false]))
        // one heap is yours, and you do not get anything from the others
        g.places.heap.fill(undefined, (HEAPS.length - 1) * EACH)
        expect([isFound(g, HEAPS[HEAPS.length - 1]), HEAPS.slice(0, -1).some(o => isFound(g, o)), canMove(g, 'fetch')]).toEqual([true, false, false])
        // and nobody comes to your land by chance on the first day, but for its edge
        for (let i = 0; i < DAY / 2; i++) {
            step(g)
            if (g.npcs.some(n => n.doing !== 'works' && n.x < LOT.x + LOT.w - 2000 && n.x > LOT.x + 2000 && n.y > LOT.y + 2000 && n.y < LOT.y + LOT.h - 2000)) throw new Error('somebody after ' + i)
        }
    })

    it('you find what is out there by going there: it stays, and only then you can buy food', () => {
        const g = createGame(), first = HOMES[NPCS.findIndex(n => n.house.col === 4 && n.house.row === 2)], buy = () => can(g, {type: 'buy'}), seen = g.seen.filter(Boolean).length
        g.you.routines = {}
        for (let i = 0; i < 5 * HOUR; i++) step(g)
        expect([buy(), g.you.open.includes('canBuy')]).toEqual([false, false])
        step(g, [{type: 'go', x: first.house.x - 3000, y: first.house.y + 14000}])
        while (g.you.path.length) step(g)
        for (let i = 0; i < 10; i++) step(g)
        expect([knowsPeople(g), knowsFood(g), g.you.open.includes('canBuy'), g.seen.filter(Boolean).length > seen]).toEqual([true, true, true, true])
        step(g, [{type: 'go', x: GARAGE.x, y: GARAGE.y + 12000}])
        while (g.you.path.length) step(g)
        // still known, but who is there you do not see from here
        expect([isFound(g, first.house), sees(eyes(g), first.house)]).toEqual([true, false])
        // a worker finds things too
        const [w] = hired(g), before = g.seen.filter(Boolean).length
        step(g, [{type: 'go', x: first.house.x, y: first.house.y + 40000, who: w.id}])
        for (let i = 0; i < 40 * TICKS; i++) step(g)
        expect(g.seen.filter(Boolean).length).toBeGreaterThan(before)
    })
})
