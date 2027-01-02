import {describe, expect, it} from 'vitest'
import {
    amount, AT_BED, atTable, blocked, BRIDGES, BUILDINGS, canPlace, count, counter, craftOf, createGame, DAY, doorOf, EACH, eyes, FIELD, findPath,
    FIRMS, GARAGE, GARDENS, HAS_TABLE, HEAPS, HOMES, HOUR, isA, isFound, isLow, knowsHeap, knowsPeople, LOT, MEADOWS, MID, NETS, newStand, NPCS, OFFICE,
    officesOf, online, PLACES, RESOURCES, ResourceId, RIVERS, ROUTE_OF, sees, SIGHTS, step, TABLES, total, waresOf, wishOf, within, STAGES, baseOf,
    beside, freeIn, Game, officeOf, placesOf, seats, SIZES, tablesOf, team, waitsFor, whyNot, GOODS, PATHS, STUFF, StuffId, TICKS, kindAt, lacksFor,
    stockOf, renewed,
} from '../../examples/_age-of-internet/sim'

/** Hires so many, and waits until they have come */
const hire = (g: Game, n = 1) => {
    for (let i = 0; i < n; i++) step(g, [{type: 'buy', what: 'worker'}])
    while (g.hires.length) step(g)
}

describe('Age of Internet: the field with everybody', () => {
    const far = (a: {x: number, y: number}, b: {x: number, y: number}) => Math.hypot(a.x - b.x, a.y - b.y) / 1000

    it('many people live there, in houses and blocks far from each other, and each trade is there', () => {
        expect(NPCS.length).toBe(77)
        expect(new Set(NPCS.map(n => n.name)).size).toBe(NPCS.length)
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
        const g = createGame(), all = [...HOMES.flatMap((h, i) => HAS_TABLE[i] ? [doorOf(h), counter(h), h.seat] : [doorOf(h), h.seat]), ...GARDENS.flatMap(o => o.benches), AT_BED, ...TABLES.map((_, i) => atTable(g, i))]
        for (const p of all) {
            expect(blocked(g, p), `${p.x}, ${p.y}`).toBe(false)
            expect(p.x > FIELD.x && p.y > FIELD.y && p.x < FIELD.x + FIELD.w && p.y < FIELD.y + FIELD.h).toBe(true)
            const {x, y} = findPath(g, {x: MID.x, y: MID.y + 9000}, p).pop()!
            expect([x, y]).toEqual([p.x, p.y])
        }
    })

    it('for three days they eat, spend time and cash in gardens, cinemas and cafés, and nothing is lost', () => {
        const g = createGame(3), start = createGame(3), bought: Record<string, number> = {}, sat = new Set<string>(), low = NPCS.map(() => 0)
        const solid = HOMES.flatMap((h, i) => HAS_TABLE[i] ? [h.house, h.table] : [h.house])
        for (let i = 0; i < 3 * DAY; i++) {
            for (const o of step(g).sales) bought[waresOf(g.npcs[o.by])] = (bought[waresOf(g.npcs[o.by])] ?? 0) + 1
            for (const n of g.npcs) {
                if (isLow(n, 'fed') && n.doing !== 'sleeps') low[n.id]++
                if (n.goal?.what === 'garden' && !n.path.length) sat.add(GARDENS.find(o => o.benches.some(b => b.x === n.goal!.x && b.y === n.goal!.y))!.what)
            }
            if (i % 50) continue
            for (const k of Object.keys(RESOURCES) as ResourceId[]) if (Math.abs(total(g, k) - total(start, k) - amount(g.net, k)) > 1e-6) throw new Error(`${k} after ${i}`)
            for (const n of g.npcs) if (solid.some(o => n.x > o.x && n.x < o.x + o.w && n.y > o.y && n.y < o.y + o.h)) throw new Error(`${n.name} in a wall after ${i}`)
        }
        // what people get from elsewhere is written down
        expect(total(g, 'cash') - g.net.cash!).toBe(total(start, 'cash'))
        expect([...sat].sort()).toEqual(['cafe', 'cinema', 'flowers', 'pond'])
        for (const k of ['apples', 'ticket', 'cake', 'book', 'puzzles', 'map']) expect(bought[k], k).toBeGreaterThan(3)
        // on the whole they have enough to eat
        expect(low.reduce((a, b) => a + b) / NPCS.length / 3 / HOUR).toBeLessThan(4)
    }, 30000)

    it('you start with four workers who have a role each and are at it, and with some things to go on with', () => {
        const g = createGame(1, 'alone')
        expect(g.workers.map(w => [w.table, w.x, w.y, w.role])).toEqual(STAGES.team.workers.map((k, i) => [i + 1, atTable(g, i + 1).x, atTable(g, i + 1).y, k]))
        expect([STUFF.map(k => stockOf(g, k)), count(g.places.done, 'computer'), amount(g.you.has, 'cash')]).toEqual([[9, 6, 6], 4, 200])
        // with one stand it runs by itself: in the first morning something is brought, made and sold
        step(g, [{type: 'buy', what: 'stand', x: 74120, y: 27776}])
        for (let i = 0; i < 5 * HOUR; i++) step(g)
        expect([g.stands[0].done, g.today.got > 4, (g.today.made.computer ?? 0) > 4, g.today.deals > 1]).toEqual([true, true, true, true])
    })

    /** A company in the Desktop Age with all of the field in sight, enough cash, and an office on another open place */
    const twoOffices = () => {
        const g = createGame(1, 'alone')
        g.seen.fill(true)
        g.age = 1
        g.you.has.cash = 9000
        step(g, [{type: 'buy', what: 'office', ...MEADOWS.find(p => canPlace(g, p.x, p.y, 'office'))!}])
        for (const k of [...STUFF, 'done', 'heap'] as const) g.places[k].fill(undefined)
        return g
    }
    const there = (g: Game, place: StuffId | 'done', k: number) => placesOf(g, place, k).filter(i => g.places[place][i]).length

    /** So many of each kind lie in this office */
    const lie = (g: Game, k: number, metal: number, wires: number, chips: number) => Object.entries({metal, wires, chips}).forEach(([what, n]) => placesOf(g, what as StuffId, k).slice(0, n).forEach(i => g.places[what as StuffId][i] = what as StuffId))
    const stuff = (g: Game, k: number) => STUFF.map(o => there(g, o, k))

    it('another office is on open ground: it has tables for more people and room for more things', () => {
        const g = createGame(1, 'alone'), at = MEADOWS.find(p => canPlace(g, p.x, p.y, 'office'))!
        expect([canPlace(g, OFFICE.x + 5000, OFFICE.y + 5000, 'office'), canPlace(g, HOMES[0].house.x, HOMES[0].house.y, 'office')]).toEqual([false, false])
        g.you.has.cash = 1000
        const all = total(g, 'cash'), {tables} = SIZES.office[1], room = freeIn(g, 'wires').length
        step(g, [{type: 'buy', what: 'office', ...at}])
        expect([g.offices.length, seats(g), freeIn(g, 'wires').length, canPlace(g, at.x, at.y, 'office'), total(g, 'cash')]).toEqual([2, 2 * tables, room + PLACES.wires.room, false, all])
        hire(g, 4)
        expect(officeOf(g.workers[7].table)).toBe(1)
    })

    it('builders go to the office with enough scrap, and carry none from one to the other', () => {
        const g = twoOffices(), {walls} = officesOf(g)[1]
        for (const w of g.workers) w.role = 'builder'
        // a chip is missing here, and there is enough for two
        lie(g, 0, 5, 5, 1)
        lie(g, 1, 2, 2, 4)
        for (let i = 0; i < DAY / 3; i++) {
            step(g)
            for (const w of g.workers) {
                expect(walls.some(o => within(w, o))).toBe(false)
                if (w.holds && isA(w.holds.what, 'scrap')) expect(within(w, officesOf(g)[1].office, 500)).toBe(true)
            }
        }
        expect([stuff(g, 0), stuff(g, 1), there(g, 'done', 1), g.today.made.desktop]).toEqual([[5, 5, 1], [0, 0, 0], 2, 2])
        // nobody stands there with half of what it takes, and each has a table of their own
        expect(team(g).filter(u => u.holds).length).toBe(0)
        expect(new Set(team(g).map(u => u.table)).size).toBe(team(g).length)
    }, 20000)

    it('what somebody makes stays in the office where they made it: nobody carries it to another one, also when it is full there', () => {
        const g = twoOffices()
        hire(g, 6 - g.workers.length)
        for (const w of g.workers) w.role = 'builder'
        lie(g, 0, 12, 12, 12)
        const spots = placesOf(g, 'done', 0)
        spots.slice(3).forEach(i => g.places.done[i] = 'desktop')
        for (let i = 0; i < DAY / 3; i++) {
            step(g)
            expect(there(g, 'done', 1)).toBe(0)
        }
        // three more fit, and nobody holds a fourth one
        expect([there(g, 'done', 0), g.today.made.desktop, team(g).filter(u => u.holds).length]).toEqual([spots.length, 3, 0])
        expect(waitsFor(g, g.workers[0])).toContain('full of computers')
    }, 20000)

    it('each office gets some of each: collectors bring what there is little of, to where it is missing', () => {
        const g = twoOffices()
        g.places.heap.forEach((_, i) => g.places.heap[i] = kindAt(i))
        hire(g, 4 - g.workers.length)
        for (const w of g.workers) w.role = 'collector'
        for (let i = 0; i < DAY / 3; i++) step(g)
        const all = [...stuff(g, 0), ...stuff(g, 1)]
        expect(Math.min(...all), all.join()).toBeGreaterThan(2)
    }, 20000)

    it('more builders than metal, wires and chips: as many as can work do, the others say what is missing', () => {
        const g = twoOffices()
        hire(g, 9 - g.workers.length)
        for (const w of g.workers) w.role = 'builder'
        lie(g, 0, 9, 9, 7)
        for (let i = 0; i < DAY / 3; i++) step(g)
        expect([g.today.made.desktop, stuff(g, 0), team(g).filter(u => u.holds).length]).toEqual([3, [6, 6, 1], 0])
        expect(waitsFor(g, g.workers[0])).toContain('not enough chips')
    }, 20000)

    it('what is missing for something that you buy is set aside, and it is there as soon as there is enough', () => {
        const g = twoOffices(), cash = g.you.has.cash!, {price, takes} = GOODS.stand
        for (const w of g.workers) w.role = 'builder'
        lie(g, 0, 2, 9, 9)
        // not enough for the stand: nothing is paid yet, and builders leave the metal
        step(g, [{type: 'buy', what: 'stand', x: 74120, y: 27776}])
        expect([g.saving?.what, lacksFor(g, 'stand'), g.stands.length, g.you.has.cash]).toEqual(['stand', {metal: takes!.metal! - 2}, 0, cash])
        for (let i = 0; i < 2 * HOUR; i++) step(g)
        expect([stockOf(g, 'metal'), g.today.made.desktop]).toEqual([2, undefined])
        expect(waitsFor(g, g.workers[0])).toContain('set aside')
        lie(g, 1, 3, 0, 0)
        for (let i = 0; i < 2 * TICKS; i++) step(g)
        expect([g.saving, g.stands.length, g.you.has.cash]).toEqual([undefined, 1, cash - price])
        // what is left they use again
        for (let i = 0; i < 3 * HOUR; i++) step(g)
        expect(g.today.made.desktop).toBeGreaterThan(0)
        // and one can change one's mind
        g.places.metal.fill(undefined)
        step(g, [{type: 'buy', what: 'office', at: 0}])
        expect(g.saving?.what).toBe('office')
        step(g, [{type: 'drop'}])
        expect(g.saving).toBeUndefined()
    }, 20000)

    it('a saved game from before there were three kinds goes on: some of each for its scrap, and whoever was online still is', () => {
        const g: any = createGame(1, 'alone'), {routes} = NETS[0], [a, b] = routes[3].wires
        // as it was then: one place for all scrap, and other pieces of cable
        g.places.parts = Array.from({length: 32}, (_, i) => i < 7 ? 'scrap' : undefined)
        for (const k of STUFF) delete g.places[k]
        for (const c of g.others) c.places.parts = Array.from({length: 32}, () => undefined)
        g.places.heap.fill('scrap')
        g.wires = [true, false]
        g.since[3] = 100
        g.workers[0].holds = {what: 'scrap', n: 1, from: 'heap'}
        renewed(g)
        expect([STUFF.map(k => stockOf(g, k)), g.places.parts, g.wires.length, g.wires[a], g.wires[b], g.workers[0].holds]).toEqual([[7, 7, 7], undefined, NETS[0].wires.length, true, true, undefined])
        expect(count(g.places.heap, 'metal')).toBeGreaterThan(0)
        for (let i = 0; i < 4 * HOUR; i++) step(g)
        expect(g.today.made.computer).toBeGreaterThan(0)
    }, 20000)

    it('each heap has a path, and what is on it says its kind. A collector who is sent to one brings that', () => {
        const g = createGame(1, 'alone'), w = g.workers[0], chips = HEAPS.findIndex(o => o.what === 'chips')
        for (const o of HEAPS) expect(Math.min(...PATHS.flatMap(l => l.map(([x, y]) => Math.hypot(x - o.x - o.w / 2, y - o.y - o.h / 2)))), o.what).toBeLessThan(12000)
        for (const k of STUFF) expect(HEAPS.filter(o => o.what === k).length, k).toBe(2)
        g.seen.fill(true)
        g.workers.forEach(o => o.role = undefined)
        step(g, [{type: 'role', role: 'collector', who: w.id, at: chips}])
        const had = stockOf(g, 'chips')
        for (let i = 0; i < DAY / 3 && stockOf(g, 'chips') === had; i++) step(g)
        expect([w.gets, stockOf(g, 'chips') > had]).toEqual(['chips', true])
    }, 20000)

    it('a stand and an office get bigger: they hold more, nothing in them moves, and at last it goes no further', () => {
        const g = twoOffices(), was = team(g).map(u => u.table)
        g.stands.push({...newStand(74120, 27776), done: true})
        g.stands[0].shelf[1] = 'desktop'
        for (const [what, steps] of [['stand', SIZES.stand.slice(1)], ['office', SIZES.office.slice(2)]] as const) for (const {price, takes} of steps) {
            const before = g.you.has.cash!
            lie(g, 0, takes.metal!, 0, 0)
            expect(whyNot(g, what, 0)).toBe('')
            step(g, [{type: 'buy', what, at: 0}])
            expect([before - g.you.has.cash!, stockOf(g, 'metal')]).toEqual([price, 0])
        }
        expect([g.stands.length, g.stands[0].shelf.length, g.stands[0].shelf[1], g.offices.length]).toEqual([1, SIZES.stand[2].shelves, 'desktop', 2])
        expect([seats(g), freeIn(g, 'metal').length, team(g).map(u => u.table)]).toEqual([SIZES.office[3].tables + SIZES.office[1].tables, PLACES.metal.room * 3, was])
        for (const what of ['stand', 'office'] as const) expect(whyNot(g, what, 0)).toContain('not get any bigger')
        // with everything full one still gets to each table, and to each thing
        for (const k of [...STUFF, 'done'] as const) placesOf(g, k, 0).forEach(i => g.places[k][i] = k === 'done' ? 'desktop' : k)
        for (const p of [...tablesOf(g, 0).map(i => atTable(g, i)), ...([...STUFF, 'done', 'cables'] as const).flatMap(k => placesOf(g, k, 0).map(i => beside(g, k, i)))]) {
            const way = findPath(g, baseOf(g).bed, p), end = way[way.length - 1]
            expect(Math.hypot(end.x - p.x, end.y - p.y), `${p.x}, ${p.y}`).toBeLessThan(700)
        }
    })

    it('the city lies between two rivers, and one gets there only over a bridge', () => {
        const g = createGame(), from = {x: MID.x, y: MID.y + 9000}, firms = NPCS.flatMap((n, i) => n.firm === undefined ? [] : [i])
        expect([RIVERS.length, BRIDGES.length, firms.length, new Set(firms.map(i => NPCS[i].firm)).size]).toEqual([2, 4, FIRMS.length, FIRMS.length])
        for (const i of firms) {
            const way = [from, ...findPath(g, from, counter(HOMES[i]))]
            // every step in the water is on a bridge
            way.slice(1).forEach((b, k) => Array.from({length: 40}, (_, n) => ({x: way[k].x + (b.x - way[k].x) * n / 40, y: way[k].y + (b.y - way[k].y) * n / 40})).forEach(p => {
                if (RIVERS.some(o => within(p, o)) && !BRIDGES.some(o => within(p, o))) throw new Error(`in the water at ${p.x}, ${p.y}`)
            }))
        }
        for (const o of SIGHTS) expect(blocked(g, {x: o.x + o.w / 2, y: o.y + o.h / 2}), o.what).toBe(true)
    })

    it('a company wants several computers, and is online with each of them', () => {
        const g = createGame(1, 'alone'), n = g.npcs.find(o => NPCS[o.id].firm !== undefined)!, {wants} = FIRMS[NPCS[n.id].firm!]
        expect(wishOf(g, n)!.what).toBe('computers')
        n.has.computer = wants - 1
        expect(wishOf(g, n)!.what).toBe('computers')
        n.has.computer = wants
        expect(wishOf(g, n)).toBeUndefined()
        g.age = 2
        n.has.desktop = 3
        g.since[ROUTE_OF[n.id]] = 1
        expect([wishOf(g, n)!.what, online(g)]).toEqual(['desktops', 3])
    })

    it('you say where they work: at which scrap heap, at which home first, and at which stand', () => {
        const g = createGame(1, 'alone'), [, w, , seller] = g.workers, n = (k: number) => count(g.places.heap.slice(k * EACH, (k + 1) * EACH)), home = HEAPS.length - 1, other = 0
        g.seen.fill(true)
        for (const k of STUFF) g.places[k].fill(undefined)
        g.workers.forEach(o => o.role = undefined)
        // not the nearest one
        step(g, [{type: 'role', role: 'collector', who: w.id, at: other}])
        while (stockOf(g, 'scrap') < 1 && g.tick < DAY) step(g)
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
        g.stands = [{...newStand(74120, 27776), done: true}, {...newStand(96000, 27776), done: true}]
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
        expect(amount(all[0].has, 'apples')).toBeLessThan(12)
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
