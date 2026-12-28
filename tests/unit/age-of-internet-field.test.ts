import {describe, expect, it} from 'vitest'
import {
    amount, AT_BED, atTable, blocked, BUILDINGS, count, counter, craftOf, createGame, DAY, doorOf, EACH, eyes, FIELD, findPath, GARAGE, GARDENS, HAS_TABLE, HEAPS, HOMES, HOUR, isA, isFound, isLow, knowsHeap, knowsPeople, LOT, MID, NETS, newStand, NPCS, OFFICE, PLACES, RESOURCES, ResourceId, sees, step, TABLES, total, waresOf, WORKERS,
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
        const g = createGame(), all = [...HOMES.flatMap((h, i) => HAS_TABLE[i] ? [doorOf(h), counter(h), h.seat] : [doorOf(h), h.seat]), ...GARDENS.flatMap(o => o.benches), AT_BED, ...TABLES.map((_, i) => atTable(i))]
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
        for (let i = 0; i < 4 * DAY; i++) {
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
        const g = createGame(1, 'alone')
        expect(g.workers.map(w => [w.table, w.x, w.y, w.role])).toEqual(WORKERS.start.map((k, i) => [i + 1, atTable(i + 1).x, atTable(i + 1).y, k]))
        expect([count(g.places.parts, 'tv'), count(g.places.done, 'computer'), amount(g.you.has, 'cash')]).toEqual([8, 4, 200])
        // with one stand it runs by itself: in the first morning something is brought, made and sold
        step(g, [{type: 'buy', what: 'stand', x: 74120, y: 27776}])
        for (let i = 0; i < 5 * HOUR; i++) step(g)
        expect([g.stands[0].done, g.today.got > 4, (g.today.made.computer ?? 0) > 4, g.today.deals > 1]).toEqual([true, true, true, true])
    })

    it('you say where they work: at which scrap heap, at which home first, and at which stand', () => {
        const g = createGame(1, 'alone'), [, w, , seller] = g.workers, n = (k: number) => count(g.places.heap.slice(k * EACH, (k + 1) * EACH)), home = HEAPS.length - 1, other = 0
        g.seen.fill(true)
        g.places.parts.fill(undefined)
        g.workers.forEach(o => o.role = undefined)
        // not the nearest one
        step(g, [{type: 'role', role: 'collector', who: w.id, at: other}])
        while (count(g.places.parts) < 1 && g.tick < DAY) step(g)
        expect([n(other) < EACH, n(home)]).toEqual([true, EACH])
        // when it is empty they go on at the nearest
        g.places.heap.fill(undefined, other * EACH, (other + 1) * EACH)
        for (let i = 0; i < 2 * HOUR; i++) step(g)
        expect(n(home)).toBeLessThan(EACH)
        // the longest way of all, and not the shortest
        const {routes} = NETS[0], far_ = routes.reduce((a, o, i) => o.wires.length > routes[a].wires.length ? i : a, 0)
        g.age = 2
        g.places.cables.fill('cable')
        step(g, [{type: 'role', role: 'layer', who: w.id, at: far_}])
        for (let i = 0; i < DAY && g.wires.filter(Boolean).length < 6; i++) step(g)
        expect(g.wires.flatMap((is, i) => is ? [i] : []).every(i => routes[far_].wires.includes(i))).toBe(true)
        // a stand has one seller: who had it before looks for another one
        g.stands = [{...newStand(74120, 27776), done: true}, {...newStand(115000, 63000), done: true}]
        step(g, [{type: 'role', role: 'seller', who: seller.id}])
        expect(seller.at).toBe(0)
        step(g, [{type: 'role', role: 'seller', who: w.id, at: 0}])
        expect([w.at, seller.at]).toEqual([0, 1])
        step(g, [{type: 'role', role: 'seller', who: w.id, at: 1}])
        expect([w.at, seller.at]).toEqual([1, 0])
    })

    it('a family shares its food: who has nothing takes from the others at home', () => {
        const g = createGame(5), all = g.npcs.filter(n => NPCS[n.id].family === NPCS.find(o => o.building === 'house')!.family)
        for (const n of all) n.has.apples = 0
        all[0].has.apples = 12
        const others = all.slice(1)
        for (let i = 0; i < DAY; i++) {
            for (const n of all) n.has.cash = 0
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

    it('at the start you see your own land and your first neighbours, and nobody but those who work for you is on it', () => {
        const g = createGame(), found = [...new Set(HOMES.filter((h, i) => NPCS[i].building !== 'quarters' && isFound(g, h.house)).map(h => h.house))]
        expect([isFound(g, GARAGE), isFound(g, OFFICE), knowsPeople(g), new Set(found.map(o => [o.x, o.y].join())).size]).toEqual([true, true, true, 1])
        expect(g.seen.filter(Boolean).length / g.seen.length).toBeLessThan(0.25)
        // one heap is yours, and you do not get anything from the others
        g.places.heap.fill(undefined, (HEAPS.length - 1) * EACH)
        expect([isFound(g, HEAPS[HEAPS.length - 1]), HEAPS.slice(0, -1).some(o => isFound(g, o)), knowsHeap(g)]).toEqual([true, false, false])
        // and nobody comes to your land by chance on the first day, but for its edge
        for (let i = 0; i < DAY / 2; i++) {
            step(g)
            if (g.npcs.some(n => n.doing !== 'works' && n.x < LOT.x + LOT.w - 2000 && n.x > LOT.x + 2000 && n.y > LOT.y + 2000 && n.y < LOT.y + LOT.h - 2000)) throw new Error('somebody after ' + i)
        }
    })

    it('you find what is out there by going there: it stays, but who is there one sees only while somebody of yours is near', () => {
        const g = createGame(), house = HOMES.filter((h, i) => NPCS[i].building === 'block' && !isFound(g, h.house)).sort((a, b) => far(a.house, MID) - far(b.house, MID))[0].house, [w] = g.workers
        w.role = undefined
        step(g, [{type: 'go', x: house.x - 3000, y: house.y + 14000, who: w.id}])
        while (w.path.length) step(g)
        for (let i = 0; i < 10; i++) step(g)
        expect([isFound(g, house), sees(eyes(g), house)]).toEqual([true, true])
        step(g, [{type: 'go', x: GARAGE.x, y: GARAGE.y + 12000, who: w.id}])
        while (w.path.length) step(g)
        expect([isFound(g, house), sees(eyes(g), house)]).toEqual([true, false])
    })
})
