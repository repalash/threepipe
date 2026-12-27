import {describe, expect, it} from 'vitest'
import {
    affords, BUILDINGS, canPlace, COMPUTER, createGame, ERA_USERS, Game, homePeople, idle, INVESTOR_CASH, isSeen, jobless, Order, people, placeOf,
    PLACES, room, SHOP_PRICE, step, TECHS, TICKS, UNITS, users, WAGE,
} from '../../examples/_age-of-internet/sim'
import {heap, interns, known, place, play} from './age-of-internet-player'

const run = (g: Game, seconds: number, orders: Order[] = []) => {
    step(g, orders)
    for (let i = 1; i < seconds * TICKS; i++) step(g)
    return g
}
/** All the cash there is, with everybody */
const allCash = (g: Game) => g.stock.cash + g.units.reduce((a, u) => a + u.cash, 0) + g.places.reduce((a, p) => a + p.cash, 0) + g.citizens.reduce((a, c) => a + c.cash, 0)

describe('Age of Internet: the start', () => {
    it('what one needs first is in sight on every map: scrap, a shop, pizza, homes, people without a job', () => {
        for (let seed = 1; seed <= 200; seed++) {
            const g = createGame(seed)
            expect(g.units.map(u => u.kind)).toEqual(['intern', 'intern', 'intern', 'courier'])
            expect([people(g), room(g)]).toEqual([4, 5])
            expect(heap(g), `scrap on map ${seed}`).toBeDefined()
            for (const kind of ['shop', 'pizzeria', 'house']) expect(known(g, kind), `${kind} on map ${seed}`).toBeDefined()
            expect(jobless(g).length, `map ${seed}`).toBeGreaterThanOrEqual(2)
            for (const kind of ['school', 'news', 'bank']) expect(g.places.filter(p => p.kind === kind).length).toBe(1)
            expect(canPlace(g, 'office', place(g, 'office').x, place(g, 'office').y)).toBe(true)
        }
    })

    it('scrap becomes a computer, and the computer cash', () => {
        const g = createGame(3), shop = known(g, 'shop'), cash = g.stock.cash, courier = g.units[3]
        run(g, 60, [{type: 'work', ids: interns(g).map(u => u.id), target: heap(g).id}, {type: 'work', ids: [courier.id], target: shop.id}])
        expect(shop.customer).toBe(true)
        expect(g.stock.cash).toBeGreaterThanOrEqual(cash + PLACES.shop.price)
        // the shop paid out of its own pocket
        expect(shop.computers).toBeGreaterThan(0)
    })

    it('a bench takes parts, one computer at a time', () => {
        const g = createGame(1)
        expect(g.stock.parts).toBe(COMPUTER.parts)
        step(g)
        expect(g.stock.parts).toBe(0)
        run(g, 30)
        expect(g.computers).toBe(1)
    })

    it('a company buys only what it wants and can pay', () => {
        const g = createGame(2), shop = known(g, 'shop')
        g.computers = 10
        shop.cash = PLACES.shop.price + 5
        run(g, 40, [{type: 'work', ids: [interns(g)[0].id], target: shop.id}])
        expect(shop.computers).toBe(1)
        expect(shop.cash).toBeLessThan(PLACES.shop.price)
        expect(affords(shop)).toBe(0)
    })

    it('cash is not made from nothing: what one pays, another has', () => {
        // the trade of the companies with the rest of the world is the only cash that comes in
        const g = createGame(4), before = allCash(g), trade = g.places.reduce((a, p) => a + PLACES[p.kind].trade, 0)
        g.computers = 6
        run(g, 100, [{type: 'work', ids: [g.units[3].id], target: known(g, 'shop').id}, {type: 'work', ids: [interns(g)[0].id], target: known(g, 'pizzeria').id}])
        expect(allCash(g)).toBe(before + trade * 10)
    })

    it('people work, bring wages home, save, and buy a computer from the shop', () => {
        const g = createGame(5), shop = known(g, 'shop'), worker = g.citizens.find(c => c.work)!, home = placeOf(g, worker.home)!, start = home.cash
        run(g, 60)
        expect(home.cash).toBeGreaterThanOrEqual(start + WAGE)
        home.cash = SHOP_PRICE
        shop.computers = 1
        const others = g.places.filter(p => p.kind === 'house' && p !== home)
        others.forEach(p => p.cash = 0)
        run(g, 90)
        expect(home.computers).toBe(1)
        expect(users(g)).toBe(homePeople(g, home).length)
    })

    it('who is hired comes out of a house and is no longer without a job', () => {
        const g = createGame(1)
        g.seen.fill(1)
        const free = jobless(g).length, all = g.citizens.length
        step(g, [{type: 'train', at: g.buildings[0].id, what: 'intern'}, {type: 'train', at: g.buildings[0].id, what: 'intern'}])
        expect(g.stock.pizza).toBe(10 - UNITS.intern.cost.pizza!)
        expect(g.events).toContainEqual({type: 'refused', why: 'No room for more people. Build an office'})
        run(g, 4)
        expect(interns(g).length).toBe(4)
        expect([jobless(g).length, g.citizens.length]).toEqual([free - 1, all - 1])
    })

    it('an intern builds an office, and nobody ends up in its walls', () => {
        const g = createGame(6), at = place(g, 'office')
        g.stock.cash = 100
        // somebody stands right there
        Object.assign(interns(g)[1], {x: (at.x + 2) * 1000 + 500, y: (at.y + 2) * 1000 + 500})
        run(g, 40, [{type: 'build', ids: [interns(g)[0].id], kind: 'office', ...at}])
        expect(g.stock.cash).toBe(100 - BUILDINGS.office.cost.cash!)
        expect(room(g)).toBe(10)
        for (const u of g.units) {
            const x = Math.floor(u.x / 1000), y = Math.floor(u.y / 1000)
            expect(x >= at.x && x < at.x + 5 && y >= at.y && y < at.y + 4).toBe(false)
        }
    })

    it('nothing is built on a street or before a door', () => {
        const g = createGame(7)
        g.seen.fill(1)
        const garage = g.buildings[0], house = known(g, 'house')
        expect(canPlace(g, 'office', garage.x, garage.y - 5)).toBe(false)
        expect(canPlace(g, 'office', house.x, house.y + house.h)).toBe(false)
    })

    it('an investor pays who finds them, once', () => {
        const g = createGame(2), i = g.investors[0], cash = g.stock.cash
        run(g, 40, [{type: 'go', ids: [g.units[3].id], x: (i.x + 1) * 1000, y: (i.y + 1) * 1000}])
        expect(i.found).toBe(true)
        expect(g.stock.cash).toBe(cash + INVESTOR_CASH)
    })

    it('the PC era asks for people who use your computers', () => {
        const g = createGame(1)
        g.stock.cash = 1000
        step(g, [{type: 'train', at: g.buildings[0].id, what: 'era'}])
        expect(g.events[0]).toMatchObject({type: 'refused'})
        expect(g.stock.cash).toBe(1000)
    })

    it('a plain player reaches the PC era in every city', () => {
        for (const seed of [1, 2, 3, 7, 11, 23]) {
            const {g} = play(seed, 15), minutes = g.tick / TICKS / 60
            expect(g.era, `map ${seed}`).toBe(2)
            expect(minutes, `map ${seed}`).toBeGreaterThan(2.5)
            expect(minutes, `map ${seed}`).toBeLessThan(10)
            expect(users(g)).toBeGreaterThanOrEqual(ERA_USERS)
            expect(g.stock.cash).toBeLessThan(TECHS.era.cost.cash! * 4)
            expect(idle(g).length).toBeLessThanOrEqual(3)
            // families have bought some of them
            expect(g.places.filter(p => p.kind === 'house' && p.computers && isSeen(g, p)).length, `map ${seed}`).toBeGreaterThan(2)
        }
    })

    it('the same orders give the same game', () => {
        expect(play(9, 5).sums).toEqual(play(9, 5).sums)
    })
})
