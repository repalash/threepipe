import {describe, expect, it} from 'vitest'
import {
    canMake, canSell, computers, createGame, DOOR, findPath, Game, GameEvent, GARAGE, HOUSE, isInside, Order, PIECES, PRICE, progress, SAVINGS, SEAT, SIZE, step, TICKS,
    TV_SPOTS, WALL, YARD,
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
const make: Order[] = [{type: 'make'}], sell: Order[] = [{type: 'sell'}]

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

    it('Rosa stays at her table until a computer stands outside, then comes over and waits for you', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        expect([g.rosa.doing, g.rosa.x, g.rosa.y]).toEqual(['types', SEAT.x, SEAT.y])
        expect(run(g, canSell)).toEqual(['asks'])
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect([g.rosa.doing, g.rosa.cash, g.you.cash, computers(g)]).toEqual(['waits', SAVINGS, 0, 1])
    })

    it('you sell it to her: her cash becomes yours, and the computer goes home with her', () => {
        const g = createGame()
        run(g, canSell, make)
        expect(run(g, o => o.rosa.doing === 'uses', sell)).toEqual(['sold', 'home'])
        expect([g.you.cash, g.rosa.cash, computers(g)]).toEqual([PRICE, SAVINGS - PRICE, 0])
        // she needs one, not two
        run(g, o => computers(o) === 1, make)
        for (let i = 0; i < 30 * TICKS; i++) step(g)
        expect([g.rosa.doing, computers(g), g.you.cash]).toEqual(['uses', 1, PRICE])
    })

    it('there is nothing to sell before she asks, and changing your mind on the way costs nothing', () => {
        const g = createGame()
        step(g, sell)
        expect(g.you.job).toBeUndefined()
        run(g, canSell, make)
        run(g, o => !o.you.path.length, [{type: 'go', x: 40000, y: 40000}])
        step(g, sell)
        for (let i = 0; i < 10; i++) step(g)
        run(g, o => !o.you.path.length, [{type: 'go', x: 40000, y: 38000}])
        expect([g.rosa.doing, g.you.cash]).toEqual(['waits', 0])
        run(g, o => o.rosa.doing === 'uses', sell)
        expect(g.you.cash).toBe(PRICE)
    })

    it('you can sell in the middle of building the next one, whatever you hold, and lose nothing', () => {
        for (let after = 5; after < 26 * TICKS; after += 25) {
            const g = createGame()
            run(g, canSell, make)
            step(g, make)
            for (let i = 0; i < after; i++) step(g)
            run(g, o => o.rosa.doing === 'uses', sell)
            if (computers(g) < 1) run(g, o => computers(o) === 1, make)
            expect([g.you.cash, g.tvs, computers(g)], `after ${after}`).toEqual([PRICE, TV_SPOTS.length - 2, 1])
        }
    })

    it('Rosa walks around her house, the garage and what stands in the yard', () => {
        const g = createGame()
        for (let n = 1; n <= 3; n++) run(g, o => computers(o) === n, make)
        run(g, canSell)
        step(g, sell)
        while (g.rosa.doing !== 'uses') {
            const {x, y} = step(g).rosa
            for (const o of [HOUSE, GARAGE]) expect(x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h).toBe(false)
        }
    })
})
