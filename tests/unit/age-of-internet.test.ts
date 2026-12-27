import {describe, expect, it} from 'vitest'
import {
    amount, canMake, canPlace, count, createGame, DAY, DOOR, energyOf, fedOf, findPath, FLOWS, Game, GameEvent, GARAGE, GARDENS, HOMES, HOUR, hourOf, isInside, isLow, isOpen, isTired, Make, NPCS, onGrass, onPath, onStand,
    Order, owns, packOf, packs, Person, PLACES, priceOf, progress, ResourceId, RESOURCES, SIZE, step, things, TICKS, total, TV_SPOTS, VISITORS, waiting, WALL, waresOf, YARD,
} from '../../examples/_age-of-internet/sim'

const PRICE = priceOf('computers'), MEALS = packOf('food'), SCRAP = PLACES.heap.room
const computers = (g: Game) => onGrass(g) + onStand(g), tvs = (g: Game) => count(g.places.garage, 'tv')
const cash = (p: Person) => amount(p.has, 'money'), food = (p: Person) => amount(p.has, 'food'), give = (p: Person, what: ResourceId, n: number) => p.has[what] = n
/** Of every resource there is what there was, and what was made or brought, less what was used up or taken away */
const lost = (g: Game, start: Game) => (Object.keys(RESOURCES) as ResourceId[]).filter(k => Math.abs(total(g, k) - total(start, k) - amount(g.net, k)) > 1e-6 || total(g, k) < 0)
/** Runs until `stop` says so, and gives all that happened */
function run(g: Game, stop: (g: Game) => boolean, orders: Order[] = [], most = 120) {
    const events: GameEvent[] = []
    for (let i = 0; i < most * TICKS; i++) {
        step(g, i ? [] : orders)
        // what the others do among themselves goes on all the time
        events.push(...g.events.filter(e => !['visitor', 'trade', 'ate', 'left'].includes(e)))
        if (stop(g)) return events
    }
    throw new Error('It never happened: ' + JSON.stringify(g))
}
const make: Order[] = [{type: 'build'}], sell = (to: number): Order[] => [{type: 'sell', to}], scrap: Order[] = [{type: 'fetch'}], someoneWaits = (g: Game) => waiting(g).length > 0
const HERE = {x: 28000, y: 29500}, stand: Order[] = [{type: 'stand', ...HERE}]
/** With a stand, and a computer on it */
const opened = (seed = 1) => {
    const g = createGame(seed)
    run(g, o => onGrass(o) === 1, make)
    run(g, o => onStand(o) === 1, stand)
    return g
}

/** What a sensible player does about food: eats when there is room for a meal, and buys when little is left */
const mealOf = (g: Game): Order[] | undefined => food(g.you) && fedOf(g.you) < 50 ? [{type: 'eat'}] : energyOf(g.you) < 15 ? [{type: 'sleep'}] : food(g.you) < 2 && cash(g.you) >= 5 && g.npcs[1].doing === 'home' ? [{type: 'buy'}] : undefined

describe('Age of Internet: you and a garage', () => {
    it('you learn by doing: each thing you finish for the first time is a skill, and counts from then on', () => {
        const g = createGame(), skills = () => things('skills').filter(k => amount(g.you.has, k)), n = (k: ResourceId) => amount(g.you.has, k)
        expect(skills()).toEqual([])
        run(g, o => !!o.bench.work, make)
        expect(skills()).toEqual([])
        run(g, o => onGrass(o) === 1)
        expect(skills()).toEqual(['canBuild'])
        run(g, o => onStand(o) === 1, stand)
        expect(skills()).toEqual(['canBuild', 'canStand'])
        run(g, o => !o.you.job, scrap)
        expect([skills(), n('canFetch')]).toEqual([['canBuild', 'canStand', 'canFetch'], 1])
        run(g, o => computers(o) === 2, make)
        expect(n('canBuild')).toBe(2)
        run(g, someoneWaits, [], 1200)
        run(g, o => !o.you.job, sell(g.npcs.findIndex(o => o.doing === 'waits')))
        expect(n('canSell')).toBe(1)
        run(g, o => o.npcs[1].doing === 'home', [], 600)
        run(g, o => !o.you.job, [{type: 'buy'}])
        expect(skills()).toEqual(['canBuild', 'canStand', 'canFetch', 'canSell', 'canBuy'])
        // they belong to you: nobody can buy them, and nobody else has them
        expect(g.npcs.some(o => things('skills').some(k => amount(o.has, k)))).toBe(false)
    })

    it('nothing of yours happens by itself', () => {
        const g = createGame(), yours = () => JSON.stringify([{...g.you, has: [food(g.you), cash(g.you)]}, g.places, g.bench, g.stand]), before = yours()
        for (let i = 0; i < 200 * TICKS; i++) step(g)
        expect(yours()).toBe(before)
    })

    it('one television becomes one computer, by your hands, and stands outside', () => {
        const g = createGame(), events = run(g, o => computers(o) === 1, make)
        expect(events).toEqual(['took', 'laid', ...FLOWS.build.steps.slice(1).map(() => 'step'), 'made', 'took', 'put'])
        expect([tvs(g), g.bench, g.you.holds, g.you.job]).toEqual([TV_SPOTS.length - 1, {lies: {}}, undefined, undefined])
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
            const part = progress(g.bench.work)
            expect(lost(g, createGame()), `after ${after}`).toEqual([])
            run(g, o => !o.you.path.length, [{type: 'go', x: 40000, y: 40000}])
            for (let i = 0; i < 40; i++) step(g)
            expect(progress(g.bench.work), `after ${after}`).toBe(part)
            if (!computers(g)) run(g, o => computers(o) === 1, make)
            expect(tvs(g)).toBe(TV_SPOTS.length - 1)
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

    it('everybody lives by the plan of their day: up, a meal, work, out, a meal, to bed', () => {
        const g = createGame(4), seen = HOMES.map(() => [] as [number, string][])
        while (g.tick < 3 * DAY) {
            const was = g.npcs.map(n => n.doing)
            step(g).npcs.forEach((n, i) => {
                if (n.doing !== was[i] && g.tick > DAY) seen[i].push([hourOf(g), n.doing])
            })
        }
        NPCS.forEach(({name, life}, i) => {
            const at = (what: string) => seen[i].filter(([, d]) => d === what).map(([h]) => h), near = (hours: number[], h: number, late: number) => {
                expect(hours.length, name).toBeGreaterThanOrEqual(2)
                for (const o of hours) expect((o - h + 24) % 24, `${name}, ${h} but ${o}`).toBeLessThan(late)
            }
            near(at('sleeps'), life.sleeps % 24, 3)
            // two meals a day: after getting up, and in the evening
            const meals = at('eats')
            expect(meals.length, name).toBeGreaterThanOrEqual(3)
            expect(meals.length, name).toBeLessThanOrEqual(5)
            for (const h of meals) expect((h - life.wakes + 24) % 24 < 4 || (h - life.dinner + 24) % 24 < 3.5, `${name} eats at ${h}`).toBe(true)
            for (const h of at('strolls')) expect(life.out.some(([a, b]) => h >= a && h < b), `${name} out at ${h}`).toBe(true)
            expect(at('strolls').length, name).toBeGreaterThan(0)
        })
    })

    it('who goes out has a reason: a garden, a neighbour, or now and then just a stroll; and most of the way is on a path', () => {
        const g = createGame(4), why: Record<string, number> = {}, last = HOMES.map(() => '')
        let paved = 0, all = 0
        while (g.tick < 8 * DAY) {
            for (const n of step(g).npcs) if (n.path.length && n.goal && n.goal.what !== 'roam') {
                all++
                if (onPath(n)) paved++
            }
            g.npcs.forEach((n, i) => {
                const now = n.goal ? n.goal.what + n.goal.x : ''
                if (now && now !== last[i]) why[n.goal!.what] = (why[n.goal!.what] ?? 0) + 1
                last[i] = now
                // one bench, one person
                if (n.goal?.what === 'garden' && g.npcs.some(o => o !== n && o.goal?.x === n.goal!.x && o.goal.y === n.goal!.y)) throw new Error('two on a bench')
            })
        }
        expect(why.garden).toBeGreaterThan(why.roam)
        expect(why.visit).toBeGreaterThan(5)
        expect(why.roam).toBeGreaterThan(0)
        expect(paved / all).toBeGreaterThan(0.6)
        for (const o of GARDENS) for (const b of o.benches) expect(findPath(g, g.npcs[0], b).pop(), 'a bench one can get to').toEqual({x: b.x, y: b.y, looks: b.looks})
    })

    it('word gets around: who sees a computer at a neighbour\'s goes to the stand for it, wherever it is', () => {
        const g = createGame(2), [rosa, , , ada] = g.npcs
        run(g, o => onGrass(o) === 1, make)
        run(g, o => onStand(o) === 1, [{type: 'stand', x: 11500, y: 36000}])
        give(rosa, 'computer', 1)
        let goes = false
        while (g.tick < 8 * DAY && !goes) {
            // the two others are away
            for (const o of [g.npcs[1], g.npcs[2]]) Object.assign(o, {doing: 'sleeps', path: [], spot: -1, goal: undefined})
            rosa.has.energy = rosa.has.fed = 100
            Object.assign(rosa, {doing: 'home', path: [], goal: undefined, x: HOMES[0].seat.x, y: HOMES[0].seat.y})
            step(g)
            goes = ada.goal?.what === 'stand'
        }
        expect([goes, ada.visits]).toEqual([true, 1])
    })

    it('a meal takes one from the food and fills people up, and food comes from Omar: nobody is hungry for long', () => {
        for (const seed of [1, 2, 3]) {
            const g = createGame(seed), low = HOMES.map(() => 0)
            let meals = 0
            while (g.tick < 10 * DAY) {
                const before = g.npcs.map(n => [food(n), fedOf(n)])
                step(g)
                for (const n of g.npcs) {
                    if (food(n) === before[n.id][0] - 1) {
                        meals++
                        expect(fedOf(n)).toBeCloseTo(Math.min(100, before[n.id][1] + 50), 0)
                    }
                    if (isLow(n, 'fed') && n.doing !== 'sleeps') low[n.id]++
                }
            }
            expect(meals).toBeGreaterThan(10 * 4 * 1.6)
            expect(lost(g, createGame(seed))).toEqual([])
            low.forEach((n, i) => expect(n / 10 / HOUR, NPCS[i].name).toBeLessThan(2))
        }
    })

    it('you decide about your own day: nothing makes you eat or sleep; hunger makes work slower, down to half', () => {
        const g = createGame()
        for (let i = 0; i < 2 * DAY; i++) step(g)
        expect([food(g.you), g.you.asleep, fedOf(g.you)]).toEqual([4, false, 0])
        const time = (fed: number) => {
            const o = createGame()
            run(o, a => !!a.bench.work, make)
            const from = o.tick
            while (!o.bench.ready) {
                give(o.you, 'fed', fed)
                give(o.you, 'energy', 100)
                step(o)
            }
            return o.tick - from
        }
        expect(time(0) / time(100)).toBeCloseTo(2, 1)
        run(g, o => !o.you.job, [{type: 'eat'}], 60)
        expect(food(g.you)).toBe(3)
        expect(fedOf(g.you)).toBeGreaterThan(49)
    })

    it('work makes tired, bit by bit; with nothing left it stands still, and after a rest you go on where you were', () => {
        const g = createGame()
        run(g, o => !!o.bench.work, make)
        const before = energyOf(g.you)
        run(g, o => !!o.bench.ready)
        // 10 for the work, and what the time took
        expect(before - energyOf(g.you)).toBeGreaterThan(10)
        expect(before - energyOf(g.you)).toBeLessThan(14)

        const o = createGame()
        run(o, a => a.bench.work?.step === 2, make)
        give(o.you, 'energy', 1)
        expect(run(o, a => !a.you.job)).toContain('tired')
        const part = progress(o.bench.work)
        expect([part > 0.3 && part < 0.7, isTired(o.you), step(o, make).events]).toEqual([true, true, ['empty']])
        run(o, a => energyOf(a.you) > 15)
        expect(progress(o.bench.work)).toBe(part)
        run(o, a => computers(a) === 1, make)
    })

    it('awake for two days you are worn out, and walk slowly; a rest helps a little, and a night of sleep fills you up', () => {
        const g = createGame(), here = {x: 26300, y: 27200}, there = {x: 26300, y: 45000}, walk = (o: Game, to: typeof here) => {
            const from = o.tick
            run(o, a => !a.you.path.length, [{type: 'go', ...to}])
            return o.tick - from
        }
        const quick = walk(createGame(), there)
        // on their feet all the time
        for (let i = 0; g.tick < 2 * DAY; i++) if (!g.you.path.length) step(g, [{type: 'go', ...i % 2 ? here : there}])
        else step(g)
        expect(energyOf(g.you)).toBeLessThan(3)
        walk(g, here)
        expect(walk(g, there) / quick).toBeGreaterThan(1.7)
        for (let i = 0; i < 12 * HOUR; i++) step(g)
        expect(energyOf(g.you)).toBeGreaterThan(28)
        expect(energyOf(g.you)).toBeLessThan(32)
        run(g, o => hourOf(o) >= 21.9 && hourOf(o) < 22, [], 400)
        run(g, o => !o.you.job, [{type: 'sleep'}], 300)
        expect(energyOf(g.you)).toBeGreaterThan(95)
    })

    it('with no food, no cash and no energy you are never stuck', () => {
        const g = createGame()
        g.you.has = {}
        run(g, o => energyOf(o.you) > 25, [], 200)
        run(g, o => computers(o) === 1, make)
        expect(food(g.you)).toBe(0)
    })

    it('the others are tired in the evening, not worn out, and fresh in the morning', () => {
        for (const owns_ of [false, true]) {
            const g = createGame(5), bed: number[] = [], up: number[] = []
            if (owns_) for (const n of g.npcs) give(n, 'computer', 1)
            while (g.tick < 8 * DAY) {
                const was = g.npcs.map(n => n.doing)
                step(g)
                for (const n of g.npcs) if (n.doing !== was[n.id] && g.tick > DAY) {
                    if (n.doing === 'sleeps') bed.push(energyOf(n))
                    if (was[n.id] === 'sleeps') up.push(energyOf(n))
                }
            }
            const mean = (a: number[]) => a.reduce((x, y) => x + y) / a.length
            expect(mean(bed), 'to bed').toBeGreaterThan(15)
            expect(mean(bed), 'to bed').toBeLessThan(70)
            expect(Math.min(...up), 'up').toBeGreaterThan(75)
        }
    })

    it('you sleep until seven, or until you want something', () => {
        const g = createGame()
        run(g, o => hourOf(o) >= 22, [], 300)
        run(g, o => o.you.asleep, [{type: 'sleep'}])
        expect(run(g, o => !o.you.asleep, [], 300)).toContain('awake')
        expect(hourOf(g)).toBe(7)
        run(g, o => o.you.asleep, [{type: 'sleep'}])
        step(g, make)
        expect([g.you.asleep, g.you.job]).toEqual([false, 'build'])
    })

    it('you buy food from Omar like everybody else', () => {
        const g = createGame()
        expect(step(g, [{type: 'buy'}]).events).toContain('empty')
        give(g.you, 'cash', 12)
        expect(run(g, o => !o.you.job, [{type: 'buy'}])).toEqual(['bought'])
        expect([cash(g.you), food(g.you), cash(g.npcs[1])]).toEqual([7, 4 + MEALS, 30])
        // not in the middle of the night
        run(g, o => hourOf(o) >= 23, [], 300)
        const had = cash(g.you)
        expect(run(g, o => !o.you.job, [{type: 'buy'}])).toEqual(['away'])
        expect(cash(g.you)).toBe(had)
    })

    it('a computer on the grass is not for sale: nobody comes for it', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        for (let i = 0; i < 300 * TICKS; i++) if (step(g).npcs.some(n => ['comes', 'looks', 'waits'].includes(n.doing))) throw new Error('after ' + i)
    })

    it('you build the stand from the wood beside the garage, and put the computer on it', () => {
        const g = createGame()
        run(g, o => onGrass(o) === 1, make)
        expect(run(g, o => onStand(o) === 1, stand)).toEqual(['took', 'laid', ...FLOWS.stand.steps.slice(1).map(() => 'step'), 'made', 'stand', 'took', 'put'])
        run(g, o => !o.you.job && !o.you.path.length)
        expect([onGrass(g), g.you.holds]).toEqual([0, undefined])
        // beside it, not before what is for sale
        expect(g.you.x).toBeGreaterThan(HERE.x + 2150)
        // the next one goes there at once
        expect(run(g, o => computers(o) === 2, make).slice(-2)).toEqual(['took', 'put'])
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
            const n = computers(g) + (g.you.holds?.what === 'computer' ? 1 : 0)
            step(g, isOpen(g) ? [{type: 'stock'}] : [{type: 'stand'}])
            run(g, o => !o.you.job)
            expect([isOpen(g), onGrass(g), onStand(g)], `after ${after}`).toEqual([true, 0, n])
        }
    })

    it('who walks past sees it, and looks before deciding', () => {
        const g = opened(), events = run(g, someoneWaits, [], 1200)
        expect(events).toContain('sees')
        expect(events[events.length - 1]).toBe('asks')
        const [n] = waiting(g)
        expect([cash(n) >= PRICE, owns(n, 'computers'), onStand(g), cash(g.you)]).toEqual([true, false, 1, 0])
        // waits for you some hours, but not for ever
        for (let i = 0; i < 3 * HOUR; i++) step(g)
        expect(n.doing).toBe('waits')
        for (let i = 0; i < 2 * HOUR; i++) step(g)
        expect([n.doing === 'waits', n.spot, onStand(g)]).toEqual([false, -1, 1])
    })

    it('one says no without enough cash, another has to think about it first', () => {
        for (const [name, visits] of [['Omar', Infinity], ['Kenji', 2], ['Ada', 2], ['Rosa', 1]] as const) {
            const g = opened(), n = g.npcs.find(o => o.name === name)!
            for (let i = 0; i < 6 * DAY && n.doing !== 'waits'; i++) {
                // only this one is ever out, and nobody buys apples
                for (const o of g.npcs) if (o !== n) Object.assign(o, {doing: 'sleeps', path: [], spot: -1})
                give(g.npcs[1], 'apples', 3)
                n.has.energy = n.has.fed = 100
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
        run(g, someoneWaits, [], 1200)
        const who = g.npcs.findIndex(n => n.doing === 'waits'), n = g.npcs[who], had = cash(n)
        const events = run(g, () => owns(n, 'computers'), sell(who)).filter(e => e !== 'sees')
        expect(events).toEqual(['sold', 'home'])
        expect([cash(g.you), cash(n), computers(g)]).toEqual([PRICE, had - PRICE, 0])
    })

    it('there is nothing to sell before somebody asks, and changing your mind on the way costs nothing', () => {
        const g = opened()
        step(g, sell(0))
        expect(g.you.job).toBeUndefined()
        run(g, someoneWaits, [], 1200)
        const who = g.npcs.findIndex(n => n.doing === 'waits')
        run(g, o => !o.you.path.length, [{type: 'go', x: 45000, y: 40000}])
        step(g, sell(who))
        for (let i = 0; i < 10; i++) step(g)
        run(g, o => !o.you.path.length, [{type: 'go', x: 45000, y: 38000}])
        expect([g.npcs[who].doing, cash(g.you)]).toEqual(['waits', 0])
        run(g, o => owns(o.npcs[who], 'computers'), sell(who))
        expect(cash(g.you)).toBe(PRICE)
    })

    it('everything sells within some minutes, for any walks and any place; nothing is made from nothing or lost, nobody walks through a wall', () => {
        const solid = [GARAGE, ...HOMES.flatMap(h => [h.house, h.table])], times: number[] = []
        for (let seed = 1; seed <= 12; seed++) {
            const g = createGame(seed), start = createGame(seed)
            const at = seed % 3 ? HERE : {x: 11500, y: 36000}
            while (g.npcs.filter(n => owns(n, 'computers')).length < 3 && g.tick < 1500 * TICKS) {
                const who = g.npcs.findIndex(n => n.doing === 'waits')
                step(g, g.tick % 20 || g.you.job ? [] : who >= 0 ? sell(who) : mealOf(g) ?? (onGrass(g) && !g.stand ? [{type: 'stand', ...at}] : make))
                if (g.tick % 10 === 0 && lost(g, start).length) throw new Error(`${lost(g, start).join()}, map ${seed}, tick ${g.tick}`)
                if ([g.you, ...g.npcs, ...g.visitors].some(p => Object.values(p.has).some(n => n < 0))) throw new Error('a debt')
                for (const {x, y} of [...g.npcs, ...g.visitors]) if (solid.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)) throw new Error(`somebody at ${x}, ${y}, map ${seed}`)
            }
            times.push(Math.round(g.tick / TICKS))
            expect(g.npcs.filter(n => owns(n, 'computers')).length, `map ${seed}`).toBe(3)
        }
        expect(Math.max(...times), times.join()).toBeLessThan(1400)
        expect(times.reduce((a, b) => a + b) / times.length, times.join()).toBeLessThan(700)
    })

    it('people make things, and visitors from the town pay for them: everybody earns, each more with a computer', () => {
        const earned = (has: boolean) => {
            const g = createGame(3), sold = [0, 0, 0, 0]
            if (has) for (const n of g.npcs) give(n, 'computer', 1)
            let most = 0
            for (let i = 0; i < 8 * DAY; i++) {
                for (const o of step(g).sales) sold[o.by] += o.cash
                most = Math.max(most, g.visitors.length)
                if (g.npcs.some((n, k) => packs(n, waresOf(n)) > (FLOWS[NPCS[k].craft] as Make).most!)) throw new Error('after ' + i)
            }
            expect(most).toBeGreaterThan(0)
            expect(most).toBeLessThanOrEqual(VISITORS.most)
            return sold
        }
        const hand = earned(false), computer = earned(true)
        hand.forEach((by, i) => {
            expect(by, NPCS[i].name).toBeGreaterThan(15)
            expect(computer[i], `${NPCS[i].name}: ${hand.join()} by hand, ${computer.join()} with a computer`).toBeGreaterThan(by * 1.15)
        })
    })

    it('who has a computer buys from the neighbours too, and carries it home', () => {
        const g = createGame(3), carried = new Set<string>()
        for (const n of g.npcs) give(n, 'computer', 1)
        for (let i = 0; i < 600 * TICKS; i++) for (const n of step(g).npcs) if (n.holds) carried.add(n.holds.what)
        expect(carried.size).toBeGreaterThan(1)
    })

    it('you bring old televisions from the scrap heap, one by one, until the garage is full', () => {
        const g = createGame()
        // no room yet
        expect(step(g, scrap).you.job).toBeUndefined()
        for (let i = 1; i <= TV_SPOTS.length; i++) run(g, o => computers(o) === i, make)
        expect(run(g, o => !o.you.job, scrap)).toEqual(['took', 'put', 'took', 'put', 'took', 'put'])
        expect([tvs(g), count(g.places.heap)]).toEqual([TV_SPOTS.length, SCRAP - TV_SPOTS.length])
        expect(canMake(g)).toBe(true)
    })

    it('no television gets lost or doubled, whatever you do on the way from the heap', () => {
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
            expect(lost(g, createGame()), `after ${after}, ${half}, ${other[0].type}`).toEqual([])
            step(g, scrap)
            run(g, o => !o.you.job)
            expect([lost(g, createGame()), tvs(g)], `after ${after}, ${half}, ${other[0].type}`).toEqual([[], TV_SPOTS.length])
        }
    }, 30000)

    it('with the scrap everybody gets a computer, Omar too, from the apples he sells', () => {
        const times: number[] = []
        for (let seed = 1; seed <= 8; seed++) {
            const g = createGame(seed)
            while (g.npcs.some(n => !owns(n, 'computers')) && g.tick < 1800 * TICKS) {
                const who = g.npcs.findIndex(n => n.doing === 'waits')
                step(g, g.tick % 20 || g.you.job ? [] : who >= 0 ? sell(who) : mealOf(g) ?? (onGrass(g) && !g.stand ? stand : canMake(g) && computers(g) < 3 ? make : tvs(g) ? [] : scrap))
            }
            times.push(Math.round(g.tick / TICKS))
            expect(g.npcs.map(n => owns(n, 'computers')), `day ${seed}`).toEqual([true, true, true, true])
            expect(cash(g.you)).toBeGreaterThan(3 * PRICE)
        }
        expect(Math.max(...times), times.join()).toBeLessThan(1500)
    })
})
