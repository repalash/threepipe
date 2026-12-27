import {describe, expect, it} from 'vitest'
import {
    canMake, canPlace, createGame, DOOR, findPath, Game, GameEvent, GARAGE, HOMES, isInside, isOpen, onGrass, onStand, Order, PIECES, PRICE, progress, SIZE, step,
    SCRAP, TICKS, TV_SPOTS, VISITORS, waiting, WALL, YARD,
} from '../../examples/_age-of-internet/sim'

const computers = (g: Game) => onGrass(g) + onStand(g)
/** Runs until `stop` says so, and gives all that happened */
function run(g: Game, stop: (g: Game) => boolean, orders: Order[] = [], most = 120) {
    const events: GameEvent[] = []
    for (let i = 0; i < most * TICKS; i++) {
        step(g, i ? [] : orders)
        // what the others do among themselves goes on all the time
        events.push(...g.events.filter(e => e !== 'visitor' && e !== 'trade'))
        if (stop(g)) return events
    }
    throw new Error('It never happened: ' + JSON.stringify(g))
}
const make: Order[] = [{type: 'make'}], sell = (to: number): Order[] => [{type: 'sell', to}], scrap: Order[] = [{type: 'scrap'}], someoneWaits = (g: Game) => waiting(g).length > 0
const HERE = {x: 28000, y: 29500}, stand: Order[] = [{type: 'stand', ...HERE}]
/** With a stand, and a computer on it */
const opened = (seed = 1) => {
    const g = createGame(seed)
    run(g, o => onGrass(o) === 1, make)
    run(g, o => onStand(o) === 1, stand)
    return g
}

describe('Age of Internet: you and a garage', () => {
    it('nothing of yours happens by itself', () => {
        const g = createGame(), yours = () => JSON.stringify([g.you, g.tvs, g.bench, g.yard, g.stand]), before = yours()
        for (let i = 0; i < 200 * TICKS; i++) step(g)
        expect(yours()).toBe(before)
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

    it('the televisions in the garage run out, and then there is nothing to make', () => {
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

    it('people work, stroll about and go home again, each at their own time', () => {
        const g = createGame(), out = g.neighbours.map(() => 0), far = g.neighbours.map(() => 0), most = 300 * TICKS
        for (let i = 0; i < most; i++) step(g).neighbours.forEach((n, k) => {
            if (n.doing !== 'home') out[k]++
            far[k] = Math.max(far[k], Math.hypot(n.x - HOMES[k].seat.x, n.y - HOMES[k].seat.y))
        })
        out.forEach((n, k) => {
            expect(n / most, HOMES[k].name).toBeGreaterThan(0.25)
            expect(n / most, HOMES[k].name).toBeLessThan(0.85)
            expect(far[k], HOMES[k].name).toBeGreaterThan(10000)
        })
    })

    it('a computer on the grass is not for sale: nobody comes for it', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        for (let i = 0; i < 300 * TICKS; i++) if (step(g).neighbours.some(n => !['home', 'strolls', 'back'].includes(n.doing))) throw new Error('after ' + i)
    })

    it('you build the stand from the wood beside the garage, and put the computer on it', () => {
        const g = createGame()
        run(g, o => onGrass(o) === 1, make)
        expect(run(g, o => onStand(o) === 1, stand)).toEqual(['wood', 'laid', 'stand', 'took', 'shelf'])
        run(g, o => !o.you.job && !o.you.path.length)
        expect([onGrass(g), g.you.carries]).toEqual([0, undefined])
        // beside it, not before what is for sale
        expect(g.you.x).toBeGreaterThan(HERE.x + 2150)
        // the next one goes there at once
        expect(run(g, o => computers(o) === 2, make).slice(-2)).toEqual(['took', 'shelf'])
        expect(onGrass(g)).toBe(0)
    })

    it('the stand may stand anywhere but on or before something', () => {
        expect(canPlace(HERE.x, HERE.y)).toBe(true)
        const g = createGame()
        for (const p of [GARAGE, ...HOMES.map(h => h.house), ...HOMES.map(h => h.table)]) expect(canPlace(p.x + 400, p.y + 400)).toBe(false)
        for (const p of [YARD[0], {x: DOOR.x, y: GARAGE.y + GARAGE.h + 1500}, {x: -5000, y: 100}]) expect(canPlace(p.x, p.y)).toBe(false)
        step(g, [{type: 'stand', x: YARD[0].x, y: YARD[0].y}])
        expect([g.stand, g.you.job]).toEqual([undefined, undefined])
    })

    it('you can leave the stand half done, whatever you do instead, and go on later', () => {
        for (let after = 3; after < 30 * TICKS; after += 25) for (const other of [make, [{type: 'go', x: 45000, y: 40000}]] as Order[][]) {
            const g = createGame()
            run(g, o => onGrass(o) === 1, make)
            step(g, stand)
            for (let i = 0; i < after; i++) step(g)
            step(g, other)
            run(g, o => !o.you.job && !o.you.path.length)
            const n = computers(g) + (g.you.carries === 'computer' ? 1 : 0)
            step(g, isOpen(g) ? [{type: 'stock'}] : [{type: 'stand'}])
            run(g, o => !o.you.job)
            expect([isOpen(g), onGrass(g), onStand(g)], `after ${after}`).toEqual([true, 0, n])
        }
    })

    it('who walks past sees it, and looks before deciding', () => {
        const g = opened(), events = run(g, someoneWaits, [], 400)
        expect(events).toContain('sees')
        expect(events[events.length - 1]).toBe('asks')
        const [n] = waiting(g)
        expect([n.cash >= PRICE, n.has, onStand(g), g.you.cash]).toEqual([true, false, 1, 0])
        // and waits for you
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect(n.doing).toBe('waits')
    })

    it('one says no without enough cash, another has to think about it first', () => {
        for (const [name, visits] of [['Omar', Infinity], ['Kenji', 2], ['Ada', 2], ['Rosa', 1]] as const) {
            const g = opened(), n = g.neighbours.find(o => o.name === name)!
            // only this one is ever free
            for (const o of g.neighbours) if (o !== n) Object.assign(o, {wait: -1e9, doing: 'home', path: [], spot: -1})
            for (let i = 0; i < 900 * TICKS && n.doing !== 'waits'; i++) {
                // nobody buys apples
                g.neighbours[1].goods = 0
                step(g)
            }
            if (visits === Infinity) {
                expect(n.visits).toBeGreaterThan(1)
                expect(n.doing).not.toBe('waits')
            } else expect([name, n.doing, n.visits]).toEqual([name, 'waits', visits])
        }
    })

    it('you sell it: their cash becomes yours, and the computer goes home with them', () => {
        const g = opened()
        run(g, someoneWaits, [], 400)
        const who = g.neighbours.findIndex(n => n.doing === 'waits'), n = g.neighbours[who], had = n.cash
        const events = run(g, () => n.has, sell(who)).filter(e => e !== 'sees')
        expect(events).toEqual(['sold', 'home'])
        expect([g.you.cash, n.cash, computers(g)]).toEqual([PRICE, had - PRICE, 0])
    })

    it('there is nothing to sell before somebody asks, and changing your mind on the way costs nothing', () => {
        const g = opened()
        step(g, sell(0))
        expect(g.you.job).toBeUndefined()
        run(g, someoneWaits, [], 400)
        const who = g.neighbours.findIndex(n => n.doing === 'waits')
        run(g, o => !o.you.path.length, [{type: 'go', x: 45000, y: 40000}])
        step(g, sell(who))
        for (let i = 0; i < 10; i++) step(g)
        run(g, o => !o.you.path.length, [{type: 'go', x: 45000, y: 38000}])
        expect([g.neighbours[who].doing, g.you.cash]).toEqual(['waits', 0])
        run(g, o => o.neighbours[who].has, sell(who))
        expect(g.you.cash).toBe(PRICE)
    })

    it('everything sells within some minutes, for any walks and any place; no cash is made or lost, nobody walks through a wall', () => {
        const solid = [GARAGE, ...HOMES.flatMap(h => [h.house, h.table])], times: number[] = []
        for (let seed = 1; seed <= 12; seed++) {
            const g = createGame(seed), all = () => g.you.cash + g.neighbours.reduce((a, n) => a + n.cash, 0) - g.fromTown, start = all()
            const at = seed % 3 ? HERE : {x: 36000, y: 20000}
            while (g.you.cash < 3 * PRICE && g.tick < 1500 * TICKS) {
                const who = g.neighbours.findIndex(n => n.doing === 'waits')
                step(g, g.tick % 20 || g.you.job ? [] : who >= 0 ? sell(who) : onGrass(g) && !g.stand ? [{type: 'stand', ...at}] : make)
                if (all() !== start || g.neighbours.some(n => n.cash < 0)) throw new Error(`cash, map ${seed}, tick ${g.tick}`)
                for (const {x, y} of [...g.neighbours, ...g.visitors]) if (solid.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)) throw new Error(`somebody at ${x}, ${y}, map ${seed}`)
            }
            times.push(Math.round(g.tick / TICKS))
            expect(g.you.cash, `map ${seed}`).toBe(3 * PRICE)
        }
        expect(Math.max(...times), times.join()).toBeLessThan(900)
        expect(times.reduce((a, b) => a + b) / times.length, times.join()).toBeLessThan(420)
    })

    it('people make things, and visitors from the town pay for them: everybody earns, each more with a computer', () => {
        const earned = (has: boolean) => {
            const g = createGame(3), start = g.neighbours.map(n => n.cash), sold = [0, 0, 0, 0]
            for (const n of g.neighbours) n.has = has
            let most = 0
            for (let i = 0; i < 900 * TICKS; i++) {
                for (const {by, cash} of step(g).sales) sold[by] += cash
                most = Math.max(most, g.visitors.length)
                if (g.neighbours.some((n, k) => n.goods < 0 || n.goods > HOMES[k].craft.most || n.cash < 0)) throw new Error('after ' + i)
            }
            expect(most).toBeGreaterThan(0)
            expect(most).toBeLessThanOrEqual(VISITORS)
            expect(g.neighbours.reduce((a, n) => a + n.cash, 0) - start.reduce((a, b) => a + b)).toBe(g.fromTown)
            return sold
        }
        const hand = earned(false), computer = earned(true)
        hand.forEach((cash, i) => {
            expect(cash, HOMES[i].name).toBeGreaterThan(20)
            expect(computer[i], `${HOMES[i].name}: ${hand.join()} by hand, ${computer.join()} with a computer`).toBeGreaterThan(cash * 1.25)
        })
    })

    it('who has a computer buys from the neighbours too, and carries it home', () => {
        const g = createGame(3), carried = new Set<string>()
        for (const n of g.neighbours) n.has = true
        for (let i = 0; i < 600 * TICKS; i++) for (const n of step(g).neighbours) if (n.carries) carried.add(n.carries)
        expect(carried.size).toBeGreaterThan(1)
    })

    it('you bring old televisions from the scrap heap, one by one, until the garage is full', () => {
        const g = createGame()
        // no room yet
        expect(step(g, scrap).you.job).toBeUndefined()
        for (let i = 1; i <= TV_SPOTS.length; i++) run(g, o => computers(o) === i, make)
        expect(run(g, o => !o.you.job, scrap)).toEqual(['took', 'stored', 'took', 'stored', 'took', 'stored'])
        expect([g.tvs, g.scrap]).toEqual([TV_SPOTS.length, SCRAP - TV_SPOTS.length])
        expect(canMake(g)).toBe(true)
    })

    it('no television gets lost or doubled, whatever you do on the way from the heap', () => {
        const total = TV_SPOTS.length + SCRAP, things = (g: Game) => g.tvs + g.scrap + computers(g) + (g.bench.has === 'nothing' ? 0 : 1) + (g.you.carries === 'tv' || g.you.carries === 'computer' ? 1 : 0)
        for (let after = 10; after < 40 * TICKS; after += 30) for (const half of [0, 200]) for (const other of [make, stand, [{type: 'go', x: 45000, y: 40000}]] as Order[][]) {
            const g = createGame()
            run(g, o => computers(o) === 1, make)
            // with and without something half done on the bench
            step(g, make)
            for (let i = 0; i < half; i++) step(g)
            step(g, scrap)
            for (let i = 0; i < after; i++) step(g)
            step(g, other)
            run(g, o => !o.you.job && !o.you.path.length)
            expect(things(g), `after ${after}, ${half}, ${other[0].type}`).toBe(total)
            step(g, scrap)
            run(g, o => !o.you.job)
            expect([things(g), g.tvs], `after ${after}, ${half}, ${other[0].type}`).toEqual([total, TV_SPOTS.length])
        }
    })

    it('with the scrap everybody gets a computer, Omar too, from the apples he sells', () => {
        const times: number[] = []
        for (let seed = 1; seed <= 8; seed++) {
            const g = createGame(seed)
            while (g.neighbours.some(n => !n.has) && g.tick < 1800 * TICKS) {
                const who = g.neighbours.findIndex(n => n.doing === 'waits')
                step(g, g.tick % 20 || g.you.job ? [] : who >= 0 ? sell(who) : onGrass(g) && !g.stand ? stand : canMake(g) && computers(g) < 3 ? make : g.tvs ? [] : scrap)
            }
            times.push(Math.round(g.tick / TICKS))
            expect(g.neighbours.map(n => n.has), `day ${seed}`).toEqual([true, true, true, true])
            expect(g.you.cash).toBe(4 * PRICE)
        }
        expect(Math.max(...times), times.join()).toBeLessThan(1200)
    })
})
