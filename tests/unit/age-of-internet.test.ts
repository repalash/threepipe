import {describe, expect, it} from 'vitest'
import {canMake, createGame, DOOR, findPath, Game, GameEvent, GARAGE, isInside, Order, PIECES, progress, SIZE, step, TICKS, TV_SPOTS, WALL, YARD} from '../../examples/_age-of-internet/sim'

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
const make: Order[] = [{type: 'make'}]

describe('Age of Internet: you and a garage', () => {
    it('nothing happens by itself', () => {
        const g = createGame(), before = JSON.stringify({...g, tick: 0})
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect(JSON.stringify({...g, tick: 0})).toBe(before)
    })

    it('one television becomes one computer, by your hands, and stands outside', () => {
        const g = createGame(), events = run(g, o => o.computers === 1, make)
        expect(events).toEqual(['took', 'laid', 'apart', ...PIECES.map(() => 'piece'), 'on', 'took', 'made'])
        expect([g.tvs, g.bench.has, g.you.carries, g.you.making]).toEqual([TV_SPOTS.length - 1, 'nothing', undefined, false])
        expect(isInside(g.you)).toBe(false)
        // long enough to watch, short enough not to wait
        expect(g.tick / TICKS).toBeGreaterThan(12)
        expect(g.tick / TICKS).toBeLessThan(35)
    })

    it('one tap makes one computer', () => {
        const g = createGame()
        run(g, o => o.computers === 1, make)
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect(g.computers).toBe(1)
    })

    it('the televisions run out, and then there is nothing to make', () => {
        const g = createGame()
        for (let i = 1; i <= TV_SPOTS.length; i++) run(g, o => o.computers === i, make)
        expect(canMake(g)).toBe(false)
        expect(step(g, make).events).toEqual(['empty'])
        expect(g.you.making).toBe(false)
    })

    it('you can walk away at any moment, and go on later with nothing lost', () => {
        // away once after every half second of the work
        for (let after = 5; after < 26 * TICKS; after += 10) {
            const g = createGame()
            step(g, make)
            for (let i = 0; i < after && !g.computers; i++) step(g)
            const part = progress(g.bench), things = g.tvs + g.computers + (g.bench.has === 'nothing' ? 0 : 1) + (g.you.carries ? 1 : 0)
            expect(things, `after ${after}`).toBe(TV_SPOTS.length)
            run(g, o => !o.you.path.length, [{type: 'go', x: 40000, y: 40000}])
            for (let i = 0; i < 40; i++) step(g)
            expect(progress(g.bench), `after ${after}`).toBe(part)
            if (!g.computers) run(g, o => o.computers === 1, make)
            expect(g.tvs).toBe(TV_SPOTS.length - 1)
        }
    })

    it('you go through the door, never through a wall', () => {
        const g = createGame()
        for (let n = 1; n <= TV_SPOTS.length; n++) {
            step(g, make)
            while (g.computers < n) {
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
})
