import {describe, expect, it} from 'vitest'
import {
    APPLES, canMake, computers, createGame, DOOR, findPath, Game, GameEvent, GARAGE, HOMES, isInside, Order, PIECES, PRICE, progress, SIZE, step, TICKS, TV_SPOTS,
    waiting, WALL, YARD,
} from '../../examples/_age-of-internet/sim'

/** Runs until `stop` says so, and gives all that happened */
function run(g: Game, stop: (g: Game) => boolean, orders: Order[] = [], most = 120) {
    const events: GameEvent[] = []
    for (let i = 0; i < most * TICKS; i++) {
        step(g, i ? [] : orders)
        events.push(...g.events)
        if (stop(g)) return events
    }
    throw new Error('It never happened: ' + JSON.stringify(g))
}
const make: Order[] = [{type: 'make'}], sell = (to: number): Order[] => [{type: 'sell', to}], someoneWaits = (g: Game) => waiting(g).length > 0

describe('Age of Internet: you and a garage', () => {
    it('nothing happens by itself', () => {
        const g = createGame(), before = JSON.stringify({...g, tick: 0})
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect(JSON.stringify({...g, tick: 0})).toBe(before)
    })

    it('one television becomes one computer, by your hands, and stands outside', () => {
        const g = createGame(), events = run(g, o => computers(o) === 1, make)
        expect(events).toEqual(['took', 'laid', 'apart', ...PIECES.map(() => 'piece'), 'on', 'took', 'made'])
        expect([g.tvs, g.bench.has, g.you.carries, g.you.job]).toEqual([TV_SPOTS.length - 1, 'nothing', undefined, undefined])
        expect(isInside(g.you)).toBe(false)
        // long enough to watch, short enough not to wait
        expect(g.tick / TICKS).toBeGreaterThan(12)
        expect(g.tick / TICKS).toBeLessThan(35)
    })

    it('one tap makes one computer', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect(computers(g)).toBe(1)
    })

    it('the televisions run out, and then there is nothing to make', () => {
        const g = createGame()
        for (let i = 1; i <= TV_SPOTS.length; i++) run(g, o => computers(o) === i, make)
        expect(canMake(g)).toBe(false)
        expect(step(g, make).events).toEqual(['empty'])
        expect(g.you.job).toBeUndefined()
    })

    it('you can walk away at any moment, and go on later with nothing lost', () => {
        // away once after every half second of the work
        for (let after = 5; after < 26 * TICKS; after += 10) {
            const g = createGame()
            step(g, make)
            for (let i = 0; i < after && !computers(g); i++) step(g)
            const part = progress(g.bench), things = g.tvs + computers(g) + (g.bench.has === 'nothing' ? 0 : 1) + (g.you.carries ? 1 : 0)
            expect(things, `after ${after}`).toBe(TV_SPOTS.length)
            run(g, o => !o.you.path.length, [{type: 'go', x: 40000, y: 40000}])
            for (let i = 0; i < 40; i++) step(g)
            expect(progress(g.bench), `after ${after}`).toBe(part)
            if (!computers(g)) run(g, o => computers(o) === 1, make)
            expect(g.tvs).toBe(TV_SPOTS.length - 1)
        }
    })

    it('you go through the door, never through a wall', () => {
        const g = createGame()
        for (let n = 1; n <= TV_SPOTS.length; n++) {
            step(g, make)
            while (computers(g) < n) {
                const {x, y} = step(g).you
                const inWall = isInside(g.you) && (x < GARAGE.x + WALL || x > GARAGE.x + GARAGE.w - WALL || y < GARAGE.y + WALL || y > GARAGE.y + GARAGE.h - WALL)
                // nor squeezed in behind the computers that stand outside
                if (n > 1 && !isInside(g.you) && x < YARD[0].x) expect(y, `at ${x}, ${y}`).toBeGreaterThan(YARD[0].y)
                if (inWall) expect(x > DOOR.x && x < DOOR.x + DOOR.w && y > GARAGE.y + GARAGE.h / 2, `at ${x}, ${y}`).toBe(true)
            }
        }
    })

    it('you can be sent anywhere: into a wall, or off the field, means the nearest place there is', () => {
        const g = createGame()
        for (let y = -4; y <= SIZE + 4; y += 4) for (let x = -4; x <= SIZE + 4; x += 4) {
            const way = findPath(g, g.you, {x: x * 1000, y: y * 1000}), end = way[way.length - 1]
            expect(end.x > 0 && end.y > 0 && end.x < SIZE * 1000 && end.y < SIZE * 1000, `${x}, ${y}`).toBe(true)
        }
    })

    it('people stay at home until a computer stands outside, then the first comes over and waits for you', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        expect(g.neighbours.map(n => [n.doing, n.x, n.y])).toEqual(HOMES.map(h => ['home', h.seat.x, h.seat.y]))
        expect(run(g, someoneWaits)).toEqual(['asks'])
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect(g.neighbours.map(n => n.doing)).toEqual(['waits', 'home', 'home', 'home'])
        expect([g.neighbours[0].cash, g.you.cash, computers(g)]).toEqual([60, 0, 1])
    })

    it('you sell it: their cash becomes yours, and the computer goes home with them', () => {
        const g = createGame(), [rosa] = g.neighbours
        run(g, someoneWaits, make)
        expect(run(g, () => rosa.has, sell(0))).toEqual(['sold', 'home'])
        expect([g.you.cash, rosa.cash, computers(g)]).toEqual([PRICE, 60 - PRICE, 0])
        run(g, o => computers(o) === 1, make)
        // the next one is not for her
        for (let i = 0; i < 40 * TICKS; i++) expect(step(g).neighbours[0].spot).toBe(-1)
    })

    it('Omar has not enough: he looks, goes home, and leaves the computer to the next', () => {
        const g = createGame(), [rosa, omar, kenji] = g.neighbours
        run(g, someoneWaits, make)
        run(g, () => rosa.has, sell(0))
        run(g, () => omar.doing === 'looks', make)
        expect(step(g, sell(1)).you.job).toBeUndefined()
        run(g, () => kenji.doing === 'waits')
        expect([omar.doing, omar.looked, omar.cash >= PRICE, computers(g)]).toEqual([omar.doing, true, false, 1])
        expect(omar.spot).toBe(-1)
    })

    it('the others buy apples from Omar with what they have left, until he can pay too', () => {
        const g = createGame(), [rosa, omar, kenji, ada] = g.neighbours
        for (const n of [rosa, kenji, ada]) {
            run(g, o => computers(o) === 1, make)
            run(g, () => n.doing === 'waits' || omar.doing === 'waits')
            const who = g.neighbours.findIndex(o => o.doing === 'waits')
            run(g, () => g.neighbours[who].has, sell(who))
        }
        expect(g.you.cash).toBe(3 * PRICE)
        expect(g.neighbours.filter(n => n.has).length).toBe(3)
        // three televisions, four people: somebody is left who has the cash and gets none
        const left = g.neighbours.find(n => !n.has)!
        run(g, () => left.cash >= PRICE, [], 400)
        for (let i = 0; i < 400 * TICKS; i++) step(g)
        expect(canMake(g)).toBe(false)
        expect(g.neighbours.every(n => n.doing === 'home')).toBe(true)
        expect(g.apples).toBeLessThan(APPLES)
    })

    it('cash only goes from hand to hand: there is never more or less of it', () => {
        const g = createGame(), all = () => g.you.cash + g.neighbours.reduce((a, n) => a + n.cash, 0), start = all()
        for (let i = 0; i < 500 * TICKS; i++) {
            const who = g.neighbours.findIndex(n => n.doing === 'waits')
            step(g, i % 20 || g.you.job ? [] : who >= 0 ? sell(who) : make)
            if (all() !== start) throw new Error('after ' + i)
            if (g.neighbours.some(n => n.cash < 0)) throw new Error('a debt after ' + i)
        }
        expect(g.you.cash).toBe(3 * PRICE)
    })

    it('three computers outside: two buyers wait at once, each before their own, and you choose', () => {
        const g = createGame(), [rosa, , kenji, ada] = g.neighbours
        for (let n = 1; n <= 3; n++) run(g, o => computers(o) === n, make)
        run(g, o => waiting(o).length === 3)
        expect(new Set(waiting(g).map(n => n.spot)).size).toBe(3)
        run(g, () => ada.has, sell(3))
        expect([rosa.doing, kenji.doing, ada.cash, g.you.cash]).toEqual(['waits', 'waits', 70 - PRICE, PRICE])
        // on the way to one, you may turn to the other
        step(g, sell(0))
        run(g, () => kenji.has, sell(2))
        run(g, () => rosa.has, sell(0))
        expect([computers(g), g.you.cash]).toEqual([0, 3 * PRICE])
    })

    it('there is nothing to sell before somebody asks, and changing your mind on the way costs nothing', () => {
        const g = createGame()
        step(g, sell(0))
        expect(g.you.job).toBeUndefined()
        run(g, someoneWaits, make)
        run(g, o => !o.you.path.length, [{type: 'go', x: 45000, y: 40000}])
        step(g, sell(0))
        for (let i = 0; i < 10; i++) step(g)
        run(g, o => !o.you.path.length, [{type: 'go', x: 45000, y: 38000}])
        expect([g.neighbours[0].doing, g.you.cash]).toEqual(['waits', 0])
        run(g, o => o.neighbours[0].has, sell(0))
        expect(g.you.cash).toBe(PRICE)
    })

    it('you can sell in the middle of building the next one, whatever you hold, and lose nothing', () => {
        for (let after = 5; after < 26 * TICKS; after += 25) {
            const g = createGame()
            run(g, someoneWaits, make)
            step(g, make)
            for (let i = 0; i < after; i++) step(g)
            run(g, o => o.neighbours[0].has, sell(0))
            if (computers(g) < 1) run(g, o => computers(o) === 1, make)
            expect([g.you.cash, g.tvs, computers(g)], `after ${after}`).toEqual([PRICE, TV_SPOTS.length - 2, 1])
        }
    })

    it('nobody walks through a house or the garage', () => {
        const g = createGame(), solid = [GARAGE, ...HOMES.flatMap(h => [h.house, h.table])]
        for (let i = 0; i < 300 * TICKS; i++) {
            const who = g.neighbours.findIndex(n => n.doing === 'waits')
            step(g, i % 20 || g.you.job ? [] : who >= 0 ? sell(who) : make)
            for (const {x, y, name} of g.neighbours) if (solid.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)) throw new Error(`${name} at ${x}, ${y}`)
        }
    })
})
