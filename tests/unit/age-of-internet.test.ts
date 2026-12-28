import {describe, expect, it, vi} from 'vitest'

// a small field: the big one is in age-of-internet-field.test.ts
vi.mock('../../examples/_age-of-internet/data', async(load) => (await import('./age-of-internet-small')).small(await load()))
import {
    agePrice, AGES, amount, isConnected, online, ONLINE, ROUTE_OF, ROUTES, WIRES, asking, AT_BED, can, canCode, canMake, canMove, canPlace, clock, count, craftOf, createGame as newGame, DAY, DOOR, energyOf, fedOf, FIELD, findPath, FLOWS, forSale, Game, GameEvent, GARAGE, GARDENS, grower, HAS_TABLE, hired, HOMES, HOUR, hourOf, IN, isBuilt, isConvinced, isLow, isMine, isOpen, isOutdated, isTired, Job, keeper, Make, nextAge, NPCS, onGrass, onPath, onStand, Order, OUT, owns, packOf, packs, Person, PLACES, postsLeft, priceOf, progress, questionOf, ResourceId, RESOURCES, RoutineId, ROUTINES, step, stepOf, stuck, TABLE, TABLES, team, things, TICKS, TIME, timeLeft, total, waresOf, WISHES, wishOf, workSpeed, yours,
} from '../../examples/_age-of-internet/sim'

/** A game in which you do nothing by yourself, but for these routines */
const createGame = (seed?: number, ...routines: RoutineId[]) => {
    const g = newGame(seed)
    g.you.routines = Object.fromEntries(routines.map(k => [k, {on: true}]))
    g.you.known = Object.keys(ROUTINES) as RoutineId[]
    return g
}
/** Who is who */
const WRITER = 0, PUZZLER = 1, GROWER = 3
const PRICE = priceOf('computers'), MEALS = packOf('food'), SCRAP = PLACES.heap.room
const computers = (g: Game) => onGrass(g) + onStand(g), tvs = (g: Game) => count(g.places.parts, 'tv')
const cash = (p: Person) => amount(p.has, 'money'), food = (p: Person) => amount(p.has, 'food'), give = (p: Person, what: ResourceId, n: number) => p.has[what] = n
/** Of every resource there is what there was, and what was made or brought, less what was used up or taken away */
const lost = (g: Game, start: Game) => (Object.keys(RESOURCES) as ResourceId[]).filter(k => Math.abs(total(g, k) - total(start, k) - amount(g.net, k)) > 1e-6 || total(g, k) < 0)
/** Runs until `stop` says so, and gives all that happened */
function run(g: Game, stop: (g: Game) => boolean, orders: Order[] = [], most = 120) {
    const events: GameEvent[] = []
    for (let i = 0; i < most * TICKS; i++) {
        step(g, i ? [] : orders)
        // what the others do among themselves goes on all the time, and skills open when you need them
        events.push(...g.events.filter(e => !['trade', 'ate', 'opened', 'told'].includes(e)))
        if (stop(g)) return events
    }
    throw new Error('It never happened: ' + JSON.stringify(g))
}
/** One of each, and then nothing */
const make: Order[] = [{type: 'build', once: true}], scrap: Order[] = [{type: 'fetch', once: true}], tend: Order[] = [{type: 'tend'}], stock: Order[] = [{type: 'stock', once: true}], fillUp: Order[] = [{type: 'stock'}], someoneAsks = (g: Game) => asking(g).length > 0
/** Your answer to the first who asks: the good one, or a poor one */
const answer = (g: Game, good = true): Order[] => asking(g).slice(0, 1).map(n => ({type: 'answer', to: n.id, choice: good ? questionOf(n)!.good : (questionOf(n)!.good + 1) % 3}))
/** As far from the office as the stand can be */
const THERE = (() => {
    let best = {x: 28000, y: 29500}, d = 0
    for (let x = FIELD.x; x < FIELD.x + FIELD.w; x += 2000) for (let y = FIELD.y; y < FIELD.y + FIELD.h; y += 2000) if (canPlace(x, y) && Math.hypot(x - GARAGE.x, y - GARAGE.y) > d) {
        d = Math.hypot(x - GARAGE.x, y - GARAGE.y)
        best = {x, y}
    }
    return best
})()
const HERE = {x: 28000, y: 29500}, stand: Order[] = [{type: 'stand', ...HERE}]
/** Builds a stand, puts there what is on the grass, and opens it: three jobs */
const openStand = (g: Game, at = HERE) => {
    run(g, isBuilt, [{type: 'stand', ...at}])
    run(g, o => !o.you.job, stock)
    run(g, isOpen, tend)
}
/** With a stand, and a computer on it */
const opened = (seed = 1, ...routines: RoutineId[]) => {
    const g = createGame(seed, ...routines)
    run(g, o => onGrass(o) === 1, make)
    openStand(g)
    return g
}
/** The next person buys one */
const sellOne = (g: Game) => {
    const events: GameEvent[] = []
    for (let i = 0; i < 4 * DAY && !events.includes('sold'); i++) {
        for (const p of [g.you]) p.has.energy = p.has.fed = 100
        events.push(...step(g, g.you.job ? answer(g) : tend).events)
    }
    return events
}

/** What a sensible player does about food and sleep: eats when there is room for a meal, and buys when little is left */
const mealOf = (g: Game): Order[] | undefined => food(g.you) && fedOf(g.you) < 50 ? [{type: 'eat'}] : energyOf(g.you) < 15 ? [{type: 'sleep'}] : food(g.you) < 2 && cash(g.you) >= 5 && can(g, {type: 'buy'}) ? [{type: 'buy'}] : undefined
/** And with the day: answers who asks, stands at the stand while people are out, builds in the morning and in the evening */
const plays = (g: Game, at = HERE): Order[] => {
    if (someoneAsks(g)) return answer(g)
    const {job, asleep} = g.you, hour = hourOf(g), busy = g.npcs.some(n => ['comes', 'looks', 'thinks', 'pays'].includes(n.doing))
    if (g.tick % 20 || asleep || busy && job === 'tend' || job && job !== 'tend') return []
    const other = mealOf(g) ?? (onGrass(g) && !g.stand ? [{type: 'stand', ...at}] : canMove(g, 'stock') && isBuilt(g) ? stock : onStand(g) && hour >= 9 && hour < 18 ? tend : hour >= 23 || hour < 5 ? [{type: 'sleep'}] : canMake(g) && computers(g) < 3 ? make : tvs(g) ? [] : scrap)
    return job === 'tend' && other === tend ? [] : other
}

describe('Age of Internet: you and a garage', () => {
    it('you learn by doing: each thing you finish for the first time is a skill, and counts from then on', () => {
        const g = createGame(), skills = () => things('skills').filter(k => amount(g.you.has, k)), n = (k: ResourceId) => amount(g.you.has, k)
        expect(skills()).toEqual([])
        run(g, o => !!o.tables[0].work, make)
        expect(skills()).toEqual([])
        run(g, o => onGrass(o) === 1)
        expect(skills()).toEqual(['canBuild'])
        run(g, isBuilt, stand)
        expect(skills()).toEqual(['canBuild', 'canStand'])
        run(g, o => !o.you.job, stock)
        expect(skills()).toEqual(['canBuild', 'canStand', 'canStock'])
        run(g, o => !o.you.job, scrap)
        expect([skills(), n('canFetch')]).toEqual([['canBuild', 'canStand', 'canStock', 'canFetch'], 1])
        run(g, o => computers(o) === 2, make)
        expect(n('canBuild')).toBe(2)
        expect(n('canTend')).toBe(0)
        run(g, isOpen, tend)
        expect(n('canTend')).toBe(1)
        sellOne(g)
        // one time at the stand is one time, however long
        expect(n('canTend')).toBe(1)
        // they may have gone out when you get there
        for (let i = 0; i < 2 * DAY && !n('canBuy'); i++) step(g, g.you.job === 'buy' || !can(g, {type: 'buy'}) ? [] : [{type: 'buy'}])
        expect(skills()).toEqual(['canBuild', 'canStand', 'canStock', 'canFetch', 'canTend', 'canAnswer', 'canBuy'])
        give(g.you, 'fed', 10)
        run(g, o => !o.you.job, [{type: 'eat'}])
        run(g, o => !o.you.job, [{type: 'sleep'}], 600)
        expect([n('canEat'), n('canSleep')]).toEqual([1, 1])
        // they belong to you: nobody can buy them, and nobody else has them
        expect(g.npcs.some(o => things('skills').some(k => amount(o.has, k)))).toBe(false)
    })

    it('nothing of yours happens by itself', () => {
        const g = createGame(), mine = () => JSON.stringify([{...g.you, open: 0, has: [food(g.you), cash(g.you)]}, g.places, g.tables[0], g.stand]), before = mine()
        for (let i = 0; i < 200 * TICKS; i++) step(g)
        expect(mine()).toBe(before)
    })

    it('one television becomes one computer, by your hands, and stands with the finished ones', () => {
        const g = createGame(), events = run(g, o => computers(o) === 1, make)
        expect(events).toEqual(['took', 'laid', ...FLOWS.build.steps.slice(1).map(() => 'step'), 'made', 'took', 'put'])
        expect([tvs(g), g.tables[0], g.you.holds, g.you.job]).toEqual([IN.length - 1, {lies: {}}, undefined, undefined])
        // long enough to watch, short enough not to wait
        expect(g.tick / TICKS).toBeGreaterThan(12)
        expect(g.tick / TICKS).toBeLessThan(50)
    })

    it('one tap makes one computer', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        for (let i = 0; i < 60 * TICKS; i++) step(g)
        expect(computers(g)).toBe(1)
    })

    it('the televisions in the office run out, and then there is nothing to make', () => {
        const g = createGame()
        for (let i = 1; i <= IN.length; i++) run(g, o => computers(o) === i, make)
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
            const part = progress(g.tables[0].work)
            expect(lost(g, createGame()), `after ${after}`).toEqual([])
            run(g, o => !o.you.path.length, [{type: 'go', x: 40000, y: 40000}])
            for (let i = 0; i < 40; i++) step(g)
            expect(progress(g.tables[0].work), `after ${after}`).toBe(part)
            if (!computers(g)) run(g, o => computers(o) === 1, make)
            expect(tvs(g)).toBe(IN.length - 1)
        }
    })

    it('you never go through a wall or a table, and to your bed only as far as the door', () => {
        const g = createGame(), solid = [GARAGE, ...TABLES.map(t => ({x: t.x - TABLE.w / 2, y: t.y - TABLE.h / 2, w: TABLE.w, h: TABLE.h}))]
        const watch = (stop: () => boolean) => {
            while (!stop()) {
                const {x, y} = step(g).you
                expect(solid.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h), `at ${x}, ${y}`).toBe(false)
            }
        }
        for (let n = 1; n <= IN.length; n++) {
            step(g, make)
            watch(() => computers(g) === n)
        }
        step(g, [{type: 'sleep'}])
        watch(() => g.you.asleep)
        expect([g.you.x, g.you.y]).toEqual([AT_BED.x, AT_BED.y])
    })

    it('you can be sent anywhere: into a wall, or off the field, means the nearest place there is', () => {
        const g = createGame()
        for (let y = FIELD.y - 4000; y <= FIELD.y + FIELD.h + 4000; y += 5000) for (let x = FIELD.x - 4000; x <= FIELD.x + FIELD.w + 4000; x += 5000) {
            const way = findPath(g, g.you, {x, y}), end = way[way.length - 1]
            expect(end.x > FIELD.x && end.y > FIELD.y && end.x < FIELD.x + FIELD.w && end.y < FIELD.y + FIELD.h, `${x}, ${y}`).toBe(true)
        }
    })

    it('everybody lives by the plan of their day: up, a meal, work, out, a meal, to bed', () => {
        const g = createGame(4), seen = HOMES.map(() => [] as [number, string][])
        while (g.tick < 3 * DAY) {
            const was = g.npcs.map(n => n.doing)
            step(g).npcs.forEach((n, i) => {
                // who has bought a ticket sits down to see the film, however late it is
                if (n.doing !== was[i] && g.tick > DAY && !(was[i] === 'buys' && n.doing === 'strolls')) seen[i].push([hourOf(g), n.doing])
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
            for (const h of meals) expect((h - life.wakes + 24) % 24 < 4 || (h - life.dinner + 24) % 24 < 6, `${name} eats at ${h}`).toBe(true)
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
        expect(paved / all).toBeGreaterThan(0.3)
        for (const o of GARDENS) for (const b of o.benches) expect(findPath(g, g.npcs[0], b).pop(), 'a bench one can get to').toEqual({x: b.x, y: b.y, looks: b.looks})
    })

    it('word gets around: who sees a computer at a neighbour\'s goes to the stand for it, wherever it is', () => {
        const g = createGame(2), rosa = g.npcs[WRITER], ada = g.npcs[PUZZLER]
        run(g, o => onGrass(o) === 1, make)
        openStand(g, THERE)
        give(rosa, 'computer', 1)
        // visits are next, and Rosa is there
        ada.outings = 4
        const {life} = NPCS[WRITER], {out} = life
        life.out = []
        let goes = false
        while (g.tick < 8 * DAY && !goes) {
            // the others are away
            for (const o of g.npcs) if (o !== rosa && o !== ada) Object.assign(o, {doing: 'sleeps', path: [], spot: -1, goal: undefined})
            for (const o of [g.you, rosa, ada]) o.has.energy = o.has.fed = 100
            // buys no books today
            ada.shopped = true
            Object.assign(rosa, {doing: 'home', path: [], goal: undefined, x: HOMES[0].seat.x, y: HOMES[0].seat.y})
            step(g)
            goes = ada.goal?.what === 'stand'
        }
        life.out = out
        expect([goes, ada.ties[0].visits]).toEqual([true, 1])
    })

    it('a meal takes one from the food and fills people up, and food comes from the growers: nobody is hungry for long', () => {
        for (const seed of [1, 2, 3]) {
            const g = createGame(seed), low = HOMES.map(() => 0)
            let meals = 0
            while (g.tick < 10 * DAY) {
                const before = g.npcs.map(n => [food(n), fedOf(n)])
                step(g)
                for (const n of g.npcs) {
                    // not when they give it to their family
                    if (food(n) === before[n.id][0] - 1 && fedOf(n) > before[n.id][1]) {
                        meals++
                        expect(fedOf(n)).toBeCloseTo(Math.min(100, before[n.id][1] + 50), 0)
                    }
                    if (isLow(n, 'fed') && n.doing !== 'sleeps') low[n.id]++
                }
            }
            expect(meals).toBeGreaterThan(10 * 4 * 1.6)
            expect(lost(g, createGame(seed))).toEqual([])
            low.forEach((n, i) => expect(n / 10 / HOUR, NPCS[i].name).toBeLessThan(5))
        }
    }, 30000)

    it('you decide about your own day: nothing makes you eat or sleep; hunger makes work slower, down to half', () => {
        const g = createGame()
        for (let i = 0; i < 2 * DAY; i++) step(g)
        expect([food(g.you), g.you.asleep, fedOf(g.you)]).toEqual([4, false, 0])
        const time = (fed: number) => {
            const o = createGame()
            run(o, a => !!a.tables[0].work, make)
            const from = o.tick
            while (!o.tables[0].ready) {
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
        run(g, o => !!o.tables[0].work, make)
        const before = energyOf(g.you)
        run(g, o => !!o.tables[0].ready)
        // 10 for the work, and what the time took
        expect(before - energyOf(g.you)).toBeGreaterThan(10)
        expect(before - energyOf(g.you)).toBeLessThan(16)

        const o = createGame()
        run(o, a => a.tables[0].work?.step === 2, make)
        give(o.you, 'energy', 1)
        expect(run(o, a => !a.you.job)).toContain('tired')
        const part = progress(o.tables[0].work)
        expect([part > 0.3 && part < 0.7, isTired(o.you), step(o, make).events]).toEqual([true, true, ['empty']])
        run(o, a => energyOf(a.you) > 15)
        expect(progress(o.tables[0].work)).toBe(part)
        run(o, a => computers(a) === 1, make)
    })

    it('awake for two days you are worn out, and walk slowly; a rest helps a little, and a night of sleep fills you up', () => {
        const g = createGame(), here = {x: 26300, y: 27200}, there = {x: 26300, y: 45000}, walk = (o: Game, to: typeof here) => {
            const from = o.tick
            run(o, a => !a.you.path.length, [{type: 'go', ...to}])
            return o.tick - from
        }
        const fresh = createGame()
        walk(fresh, here)
        const quick = walk(fresh, there)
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

    it('with no food, no cash and no energy you can still work, while there is something in you', () => {
        const g = createGame()
        g.you.has = {fed: 60}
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

    it('you buy food from a grower like everybody else, two bags if you have the cash: it is a long way', () => {
        const g = createGame()
        expect(step(g, [{type: 'buy'}]).events).toContain('empty')
        give(g.you, 'cash', 17)
        run(g, o => hourOf(o) >= 8 && hourOf(o) < 9.5 && can(o, {type: 'buy'}), [], 600)
        const had0 = grower(g).id, before = cash(g.npcs[had0])
        expect(run(g, o => !o.you.job, [{type: 'buy'}], 300)).toEqual(['bought'])
        expect([cash(g.you), food(g.you)]).toEqual([7, 4 + 2 * MEALS])
        expect(cash(g.npcs[had0])).toBeGreaterThanOrEqual(before)
        give(g.you, 'cash', 7)
        run(g, o => can(o, {type: 'buy'}), [], 300)
        run(g, o => !o.you.job, [{type: 'buy'}], 300)
        // some is kept: one bag
        expect([cash(g.you), food(g.you)]).toEqual([2, 4 + 3 * MEALS])
        give(g.you, 'cash', 7)
        // not in the middle of the night
        run(g, o => hourOf(o) >= 3 && hourOf(o) < 4, [], 300)
        const had = cash(g.you)
        expect(step(g, [{type: 'buy'}]).events).toContain('empty')
        expect([g.you.job, cash(g.you)]).toEqual([undefined, had])
        // and not when they go out while you are on the way: you stay with the one you have chosen
        run(g, o => can(o, {type: 'buy'}), [], 300)
        step(g, [{type: 'buy'}])
        const n = grower(g)
        expect(g.you.from).toBe(n.id)
        Object.assign(n, {doing: 'strolls', goal: undefined, path: []})
        for (let i = 0; i < 60 * TICKS && g.you.job; i++) {
            Object.assign(n, {doing: 'strolls', goal: undefined, path: []})
            expect(grower(g)).toBe(n)
            step(g)
        }
        expect([g.events.includes('away'), cash(g.you)]).toEqual([true, had])
    })

    it('a computer on the grass is not for sale: nobody comes for it', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        for (let i = 0; i < 300 * TICKS; i++) if (step(g).npcs.some(n => ['comes', 'looks', 'asks'].includes(n.doing))) throw new Error('after ' + i)
    })

    it('one order is one job: at its end you wait, and nothing goes on by itself', () => {
        const g = createGame(), still = () => {
            const was = JSON.stringify([g.places, g.tables[0], g.stand])
            for (let i = 0; i < 2 * HOUR; i++) step(g)
            expect([g.you.job, g.you.holds, g.you.path.length, JSON.stringify([g.places, g.tables[0], g.stand]) === was, isOpen(g)]).toEqual([undefined, undefined, 0, true, false])
        }
        run(g, o => !o.you.job, make)
        still()
        expect([onGrass(g), onStand(g)]).toEqual([1, 0])
        expect(run(g, o => !o.you.job, stand)).toEqual(['took', 'laid', ...FLOWS.stand.steps.slice(1).map(() => 'step'), 'made', 'stand'])
        still()
        expect([isBuilt(g), onGrass(g), onStand(g)]).toEqual([true, 1, 0])
        // the next computer goes to the grass too
        run(g, o => !o.you.job, make)
        still()
        expect([onGrass(g), onStand(g)]).toEqual([2, 0])
        // one of the two, and then the other
        for (let i = 1; i <= 2; i++) {
            expect(run(g, o => !o.you.job, stock)).toEqual(['took', 'put'])
            expect(onStand(g)).toBe(i)
            still()
        }
        still()
        expect([onGrass(g), onStand(g)]).toEqual([0, 2])
        run(g, isOpen, tend)
        // beside it, not before what is for sale
        expect(g.you.x).toBeGreaterThan(HERE.x + 2150)
    })

    it('what is yours is counted wherever it is: a computer is one computer on your table, in your hands, with the finished ones and on the stand', () => {
        const g = createGame(), at = new Set<string>()
        expect((['cash', 'apples', 'computer', 'tv', 'wood'] as const).map(k => yours(g, k))).toEqual([0, 4, 0, 3, 1])
        const go = (order: Order[]) => {
            step(g, order)
            while (g.you.job) {
                step(g)
                const n = yours(g, 'computer'), ready = !!g.tables[0].ready || g.you.holds?.what === 'computer' || onGrass(g) + onStand(g) > 0
                if (n !== (ready ? 1 : 0)) throw new Error(`${n} computers, tick ${g.tick}`)
                if (g.tables[0].ready) at.add('table')
                if (g.you.holds?.what === 'computer') at.add('hands')
                if (onGrass(g)) at.add('done')
                if (onStand(g)) at.add('stand')
            }
        }
        go(make)
        go(stand)
        go(stock)
        expect([...at].sort()).toEqual(['done', 'hands', 'stand', 'table'])
        expect([yours(g, 'tv'), yours(g, 'wood')]).toEqual([2, 0])
        // not what lies on the scrap heap
        expect(count(g.places.heap)).toBe(SCRAP)
    })

    it('one can see which step of a job you are at: each job goes through all of its steps, in order', () => {
        const g = createGame(), seen = (job: Job, most = 3 * DAY) => {
            const at: number[] = []
            step(g, [{type: job, ...job === 'stand' ? HERE : {once: job !== 'tend'}} as Order])
            for (let i = 0; i < most && g.you.job === job && (job !== 'tend' || i < 100 || g.npcs.some(n => n.doing !== 'home') || !at.includes(3)); i++) {
                const now = stepOf(g, job)
                if (at[at.length - 1] !== now) at.push(now)
                step(g, answer(g))
            }
            return at
        }
        expect(seen('build')).toEqual([0, 1, 2, 3, 4, 5])
        expect(seen('stand')).toEqual([0, 1, 2, 3])
        expect(seen('stock')).toEqual([0, 1])
        expect(seen('fetch')).toEqual([0, 1, 2])
        give(g.you, 'fed', 10)
        expect(seen('eat')).toEqual([0])
        for (const n of g.npcs) give(n, 'cash', 80)
        const sells = seen('tend')
        expect(sells.slice(0, 2)).toEqual([0, 1])
        expect([...new Set(sells)].sort()).toEqual([0, 1, 2, 3])
        expect(seen('sleep')).toEqual([0, 1])
    })

    it('a job that lasts is your task: you go on with it, wait while it cannot be done, and go on when it can', () => {
        const build: Order[] = [{type: 'build'}], g = createGame()
        // until the grass is full
        run(g, o => !o.you.job, build, 200)
        expect([onGrass(g), g.you.task]).toEqual([3, {job: 'build'}])
        for (let i = 0; i < HOUR; i++) step(g)
        expect(g.you.job).toBeUndefined()
        // room again, and something to make it from
        g.places.done[0] = undefined
        for (let i = 0; i < HOUR; i++) step(g)
        expect(g.you.job).toBeUndefined()
        give(g.you, 'energy', 100)
        g.places.parts[0] = 'tv'
        run(g, o => onGrass(o) === 3)
        expect(g.you.task).toEqual({job: 'build'})
    })

    it('what is done once comes before your task, and then you go on with that', () => {
        const g = createGame()
        run(g, o => o.tables[0].work?.step === 2, [{type: 'build'}])
        step(g, [{type: 'eat'}])
        expect([g.you.job, g.you.task]).toEqual(['eat', {job: 'build'}])
        run(g, o => o.you.job === 'build')
        expect(food(g.you)).toBe(3)
        run(g, o => onGrass(o) === 1)
        // a stand in between; and what comes in between of that does not make you forget it
        run(g, o => !!o.stand?.work, stand)
        run(g, o => o.you.job === 'eat', [{type: 'eat'}])
        expect(g.you.todo.map(w => w.job)).toEqual(['stand', 'eat'])
        run(g, isBuilt)
        run(g, o => o.you.job === 'build')
        expect(g.you.todo).toEqual([])
    })

    it('another job that lasts is your new task; a second tap ends it, and so does a walk', () => {
        const g = createGame()
        run(g, o => !!o.tables[0].work, [{type: 'build'}])
        step(g, [{type: 'fetch'}])
        expect([g.you.job, g.you.task]).toEqual(['fetch', {job: 'fetch'}])
        step(g, [{type: 'stop', job: 'fetch'}])
        expect([g.you.job, g.you.task]).toEqual([undefined, undefined])
        step(g, [{type: 'build'}])
        // the end of a meal is not the end of the task
        step(g, [{type: 'eat'}])
        step(g, [{type: 'stop', job: 'eat'}])
        expect([g.you.job, g.you.task]).toEqual(['build', {job: 'build'}])
        step(g, [{type: 'go', x: 45000, y: 40000}])
        expect([g.you.job, g.you.task]).toEqual([undefined, undefined])
        run(g, o => !o.you.path.length)
        for (let i = 0; i < HOUR; i++) step(g)
        expect(g.you.job).toBeUndefined()
    })

    it('too tired for your task you rest first, and do not start again after each breath', () => {
        const g = createGame(), at: number[] = []
        give(g.you, 'energy', 6)
        step(g, [{type: 'build'}])
        run(g, o => !o.you.job, [], 200)
        expect([g.you.worn, g.you.task]).toEqual([true, {job: 'build'}])
        run(g, o => o.you.job === 'build', [], 200)
        at.push(energyOf(g.you))
        expect(at[0]).toBeGreaterThanOrEqual(25)
        expect(at[0]).toBeLessThan(26)
    })

    it('with no room left on the grass you cannot build another computer, until some are on the stand', () => {
        const g = createGame()
        for (let i = 1; i <= g.places.done.length; i++) run(g, o => !o.you.job, make)
        run(g, o => !o.you.job, scrap)
        expect([onGrass(g), tvs(g) > 0, canMake(g), step(g, make).events.includes('empty')]).toEqual([3, true, false, true])
        give(g.you, 'energy', 100)
        run(g, o => !o.you.job, stand)
        run(g, o => !o.you.job, fillUp)
        expect([onStand(g), canMake(g)]).toEqual([3, true])
        run(g, o => onGrass(o) === 1, make)
    })

    it('the stand may stand anywhere but on or before something', () => {
        expect(canPlace(HERE.x, HERE.y)).toBe(true)
        const g = createGame()
        for (const p of [GARAGE, ...HOMES.map(h => h.house), ...HOMES.filter((_, i) => HAS_TABLE[i]).map(h => h.table)]) expect(canPlace(p.x + 400, p.y + 400)).toBe(false)
        for (const p of [OUT[0], {x: DOOR.x, y: GARAGE.y + GARAGE.h + 1500}, {x: FIELD.x + 1000, y: 100}]) expect(canPlace(p.x, p.y)).toBe(false)
        step(g, [{type: 'stand', x: OUT[0].x, y: OUT[0].y}])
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
            if (!isBuilt(g)) run(g, isBuilt, [{type: 'stand'}])
            if (onGrass(g) || g.you.holds) run(g, o => !o.you.job, fillUp)
            expect([isBuilt(g), onGrass(g), onStand(g)], `after ${after}`).toEqual([true, 0, n])
        }
    })

    it('the stand is open only while you stand at it: nobody comes to a closed one, and who is there goes on when you leave', () => {
        const g = opened(), go: Order[] = [{type: 'go', x: 45000, y: 40000}]
        step(g, go)
        expect([isBuilt(g), isOpen(g), g.you.job]).toEqual([true, false, undefined])
        for (let i = 0; i < 2 * DAY; i++) if (step(g).npcs.some(n => ['comes', 'looks', 'asks', 'pays'].includes(n.doing))) throw new Error('after ' + i)
        // whatever they are about to do there
        for (const doing of ['comes', 'looks', 'asks', 'pays']) {
            const o = opened(), n = () => o.npcs.find(p => p.doing === doing)
            for (let i = 0; i < 3 * DAY && !n(); i++) step(o, answer(o))
            const who = n()!, had = cash(who)
            step(o, go)
            for (let i = 0; i < 5; i++) step(o)
            expect(['strolls', 'back', 'shops'], doing).toContain(who.doing)
            expect([who.spot, cash(who) >= had, onStand(o), cash(o.you)], doing).toEqual([-1, true, 1, 0])
        }
    })

    it('you can stand at the stand wherever it fits', () => {
        const no: string[] = []
        let fits = 0
        for (let x = FIELD.x + 1500; x < FIELD.x + FIELD.w; x += 7000) for (let y = FIELD.y + 1500; y < FIELD.y + FIELD.h; y += 7000) {
            if (!canPlace(x, y)) continue
            fits++
            const g = createGame()
            run(g, o => onGrass(o) === 1, make)
            try {
                openStand(g, {x, y})
            } catch {
                no.push(`${x}, ${y}`)
            }
        }
        expect(fits).toBeGreaterThan(20)
        expect(no).toEqual([])
    })

    it('who walks past looks, and asks you something; with the routine for it you say the best of the answers at once', () => {
        const said = new Set<number>()
        for (let seed = 1; seed <= 12; seed++) {
            const g = opened(seed, 'answer'), events = run(g, someoneAsks, [], 1200)
            expect(events).toContain('sees')
            expect(events[events.length - 1]).toBe('asks')
            const [n] = asking(g), q = questionOf(n)!
            expect([q.answers.length, q.good >= 0, owns(n, 'computers'), onStand(g), cash(g.you), n.heard]).toEqual([3, true, false, 1, 0, undefined])
            step(g)
            const at = q.answers.indexOf(n.heard!.words)
            expect([at >= 0, n.heard!.asks]).toEqual([true, q.asks])
            said.add(at)
            expect(at).toBe(q.good)
            expect(n.doing).toBe(isConvinced(n) ? cash(n) >= PRICE ? 'pays' : 'thinks' : 'asks')
        }
        // it is not always in the same place
        expect(said.size).toBeGreaterThan(1)
    })

    it('word gets around: who lives near the open stand knows of it, and everybody in a building where one has bought something', () => {
        const near = opened(), by = (n: {x: number, y: number}, m: number) => Math.hypot(n.x - near.stand!.x, n.y - near.stand!.y) < m * 1000
        for (const n of near.npcs) if (by(HOMES[n.id].house, 30)) expect(n.ties[0].visits, n.name).toBe(1)
        expect(near.npcs.some(n => n.ties[0].visits)).toBe(true)
        // far from the stand somebody brings a computer home
        const g = createGame(), n = g.npcs[WRITER], same = g.npcs.filter(o => o !== n && NPCS[o.id].house.col === NPCS[n.id].house.col && NPCS[o.id].house.row === NPCS[n.id].house.row)
        Object.assign(n, {doing: 'brings', holds: {what: 'computer', n: 1}, path: []})
        run(g, () => owns(n, 'computers'))
        expect([same.length > 0, same.every(o => o.ties[0].visits === 1), n.ties[0].visits, g.npcs.some(o => o !== n && !same.includes(o) && o.ties[0].visits)]).toEqual([true, true, 1, false])
    })

    it('you tell those you meet, and those at home where you walk past, about your stand', () => {
        const g = opened(), n = g.npcs[8], {house} = HOMES[8]
        for (const o of g.npcs) o.ties[0].visits = 0
        const stay = (x: number, y: number) => {
            for (let i = 0; i <= TICKS; i++) {
                // they are at home, and you stand there
                Object.assign(n, {...HOMES[8].seat, doing: 'home', path: [], goal: undefined})
                Object.assign(g.you, {x, y, path: [], job: undefined, todo: [], task: undefined})
                step(g)
            }
            return n.ties[0].visits
        }
        expect([stay(house.x + 60000, house.y), stay(house.x + 1000, house.y + house.h + 6000)]).toEqual([0, 1])
    })

    it('without that routine they wait four hours for what you say, and go on', () => {
        const g = opened()
        run(g, someoneAsks, [], 1200)
        const [n] = asking(g)
        expect(timeLeft(n)).toBe(1)
        for (let i = 1; i < TIME.waits; i++) step(g)
        expect([n.doing, n.heard]).toEqual(['asks', undefined])
        expect(timeLeft(n)).toBeCloseTo(0, 1)
        step(g)
        expect([n.doing, n.spot, onStand(g)]).toEqual(['strolls', -1, 1])
    })

    it('good answers sell it: their cash becomes yours, and the computer goes home with them', () => {
        const g = opened()
        run(g, someoneAsks, [], 1200)
        const [n] = asking(g), had = cash(n) + PRICE
        n.has.cash = had
        for (let i = 0; i < 9 && n.doing === 'asks'; i++) step(g, answer(g))
        expect([n.doing, isConvinced(n), cash(g.you)]).toEqual(['pays', true, 0])
        expect(run(g, () => owns(n, 'computers')).filter(e => !['sees', 'asks', 'opened'].includes(e))).toEqual(['sold', 'home'])
        // all is sold: you do not stand there for nothing
        expect([cash(g.you), cash(n), computers(g), g.you.job]).toEqual([PRICE, had - PRICE, 0, undefined])
    })

    it('a poor answer sells nothing that day, and on another day they ask again', () => {
        const g = opened()
        run(g, someoneAsks, [], 1200)
        const [n] = asking(g), day = clock(g) / DAY | 0
        expect(step(g, answer(g, false)).events).toContain('poor')
        expect([n.doing, isConvinced(n)]).toEqual(['thinks', false])
        for (let i = 0; i < 12 * DAY && n.doing !== 'asks'; i++) {
            g.you.has.energy = g.you.has.fed = 100
            // the others are not convinced either
            step(g, asking(g)[0] === n ? [] : answer(g, false))
        }
        expect([n.doing, onStand(g), cash(g.you)]).toEqual(['asks', 1, 0])
        expect(clock(g) / DAY | 0).toBeGreaterThan(day)
    })

    it('who has too little cash is convinced all the same, saves up, and does not ask twice', () => {
        const g = opened(), omar = g.npcs[GROWER]
        // walks past
        Object.assign(omar, {doing: 'strolls', goal: undefined, path: [], x: HERE.x - 4000, y: HERE.y + 3000})
        give(omar, 'cash', 30)
        const alone = (stop: () => boolean) => {
            for (let i = 0; i < 8 * DAY && !stop(); i++) {
                for (const o of g.npcs) if (o !== omar) Object.assign(o, {doing: 'sleeps', path: [], spot: -1})
                for (const p of [g.you, omar]) p.has.energy = p.has.fed = 100
                give(omar, 'apples', 3)
                step(g, answer(g))
            }
        }
        alone(() => omar.doing === 'thinks')
        expect([isConvinced(omar), cash(omar) < PRICE]).toEqual([true, true])
        give(omar, 'cash', PRICE)
        let asked = false
        alone(() => (asked ||= omar.doing === 'asks', owns(omar, 'computers')))
        expect([asked, owns(omar, 'computers')]).toEqual([false, true])
    })

    it('an answer counts only at the open stand, and only to who has asked', () => {
        const g = opened()
        expect(step(g, [{type: 'answer', to: 0, choice: 0}]).events).toContain('empty')
        expect([isOpen(g), g.npcs[0].convinced]).toEqual([true, 0])
        for (const all of [...WISHES.map(w => w.asks), ...NPCS.flatMap(n => Object.values(n.asks ?? {}))]) for (const q of all) expect(q.answers.length, q.asks).toBe(3)
    })

    it('everything sells within some minutes, for any walks and any place; nothing is made from nothing or lost, nobody walks through a wall', () => {
        const solid = [GARAGE, ...HOMES.flatMap((h, i) => HAS_TABLE[i] ? [h.house, h.table] : [h.house])], times: number[] = []
        for (let seed = 1; seed <= 6; seed++) {
            const g = createGame(seed), start = createGame(seed)
            const at = seed % 3 ? HERE : THERE
            while (g.npcs.filter(n => owns(n, 'computers')).length < 2 && g.tick < 12 * DAY) {
                step(g, plays(g, at))
                if (g.tick % 100 === 0 && lost(g, start).length) throw new Error(`${lost(g, start).join()}, map ${seed}, tick ${g.tick}`)
                if ([g.you, ...g.npcs].some(p => Object.values(p.has).some(n => n < 0))) throw new Error('a debt')
                for (const {x, y} of g.npcs) if (solid.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)) throw new Error(`somebody at ${x}, ${y}, map ${seed}`)
            }
            times.push(Math.round(g.tick / TICKS))
            expect(g.npcs.filter(n => owns(n, 'computers')).length, `map ${seed}`).toBeGreaterThan(0)
        }
        // most of them within four days
        expect(times.filter(t => t * TICKS < 6 * DAY).length, times.join()).toBeGreaterThan(3)
    })

    it('people make things and buy them from each other: the cash goes round, and with computers more is made', () => {
        const made = (has: boolean) => {
            const g = createGame(3), all = total(g, 'cash'), sold = g.npcs.map(() => 0)
            if (has) for (const n of g.npcs) give(n, 'computer', 1)
            for (let i = 0; i < 8 * DAY; i++) {
                for (const o of step(g).sales) sold[o.by] += o.cash
                // no more is begun when there is enough, but some is made two at a time
                if (g.npcs.some(n => craftOf(n) && packs(n, waresOf(n)) >= (FLOWS[craftOf(n)!] as Make).most! + Math.max(1, (FLOWS[craftOf(n)!] as Make).gives[waresOf(n)]!))) throw new Error('after ' + i)
            }
            // nobody brings cash from outside
            expect(total(g, 'cash')).toBe(all)
            g.npcs.forEach((n, i) => craftOf(n) ? expect(sold[i], n.name).toBeGreaterThan(0) : expect(sold[i], n.name).toBe(0))
            return sold.reduce((a, b) => a + b)
        }
        expect(made(true)).toBeGreaterThan(made(false))
    })

    it('who has a computer buys from the neighbours too, and carries it home', () => {
        const g = createGame(3), carried = new Set<string>()
        for (const n of g.npcs) give(n, 'computer', 1)
        for (let i = 0; i < 600 * TICKS; i++) for (const n of step(g).npcs) if (n.holds) carried.add(n.holds.what)
        expect(carried.size).toBeGreaterThan(1)
    })

    it('you bring old televisions from the scrap heap, one by one, until the office is full', () => {
        const g = createGame()
        // no room yet
        expect(step(g, scrap).you.job).toBeUndefined()
        for (let i = 1; i <= IN.length; i++) run(g, o => computers(o) === i, make)
        give(g.you, 'energy', 100)
        expect(run(g, o => !o.you.job, scrap)).toEqual(['took', 'put'])
        expect(run(g, o => !o.you.job, [{type: 'fetch'}])).toEqual(['took', 'put', 'took', 'put'])
        expect([tvs(g), count(g.places.heap)]).toEqual([IN.length, SCRAP - IN.length])
        // so much carrying makes tired
        give(g.you, 'energy', 100)
        run(g, o => !o.you.job, stand)
        run(g, o => !o.you.job, stock)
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
            // rested
            g.net.energy = amount(g.net, 'energy') + 100 - energyOf(g.you)
            give(g.you, 'energy', 100)
            step(g, [{type: 'fetch'}])
            run(g, o => !o.you.job)
            expect([lost(g, createGame()), tvs(g)], `after ${after}, ${half}, ${other[0].type}`).toEqual([[], IN.length])
        }
    }, 30000)

    it('one computer after the other goes to somebody, for as long as they can save up for it', () => {
        for (let seed = 1; seed <= 4; seed++) {
            const g = createGame(seed)
            while (g.npcs.filter(n => owns(n, 'computers')).length < 4 && g.tick < 14 * DAY) step(g, plays(g))
            expect(g.npcs.filter(n => owns(n, 'computers')).length, `map ${seed}`).toBeGreaterThanOrEqual(4)
        }
    })
})

describe('Age of Internet: programs', () => {
    const code: Order[] = [{type: 'code', once: true}]
    const written = () => {
        const g = createGame()
        run(g, o => onGrass(o) === 1, make)
        run(g, o => !o.you.job, code)
        return g
    }

    it('you need a computer of your own for it: you put one on your table and keep it, and it is not used up', () => {
        const g = createGame()
        expect(step(g, code).events).toContain('empty')
        run(g, o => onGrass(o) === 1, make)
        const before = energyOf(g.you), events = run(g, o => !o.you.job, code)
        expect(events).toEqual(['took', 'put', ...FLOWS.code.steps.slice(1).map(() => 'step'), 'made', 'put'])
        expect([onGrass(g), count(g.places.desk, 'computers'), count(g.places.disks, 'programs'), yours(g, 'program')]).toEqual([0, 1, 1, 1])
        expect(before - energyOf(g.you)).toBeGreaterThan(10)
        // the next one on the same computer
        run(g, o => !o.you.job, code)
        expect([count(g.places.desk), count(g.places.disks), amount(g.you.has, 'canCode')]).toEqual([1, 2, 2])
        expect(lost(g, createGame())).toEqual([])
    })

    it('there is room for so many disks on the shelf, and for three between the computers on the stand', () => {
        const g = written()
        give(g.you, 'energy', 100)
        run(g, o => !o.you.job, [{type: 'code'}], 300)
        expect([count(g.places.disks), canCode(g), g.you.task]).toEqual([3, false, {job: 'code'}])
        run(g, isBuilt, stand)
        run(g, o => !o.you.job, fillUp)
        expect([count(g.places.disks), count(g.places.rack), forSale(g), canCode(g)]).toEqual([0, 3, 3, true])
        // with programs only the stand can be open too
        run(g, isOpen, tend)
    })

    it('one can leave it half done, and go on where one was', () => {
        const g = createGame()
        run(g, o => onGrass(o) === 1, make)
        run(g, o => o.tables[0].code?.step === 1, code)
        run(g, o => !o.you.path.length, [{type: 'go', x: 26300, y: 30000}])
        const part = progress(g.tables[0].code)
        expect(part).toBeGreaterThan(0.2)
        step(g, code)
        run(g, o => !!o.you.busy)
        expect(progress(g.tables[0].code)).toBeGreaterThanOrEqual(part)
        run(g, o => count(o.places.disks) === 1)
    })

    it('whoever has a computer wants one, and works faster with it; nobody without a computer buys one', () => {
        const g = written(), sold: string[] = []
        run(g, isBuilt, stand)
        run(g, o => !o.you.job, stock)
        const days = (n: number, stop: () => boolean) => {
            for (let i = 0; i < n * DAY && !stop(); i++) {
                for (const p of [g.you, ...g.npcs]) p.has.energy = p.has.fed = 100
                step(g, g.you.job ? answer(g) : tend)
                if (g.events.includes('sold')) sold.push(g.sold!.what)
            }
        }
        days(3, () => false)
        expect(sold).toEqual([])
        // it does not matter who it is
        for (const n of g.npcs) {
            expect(wishOf(n)!.what).toBe('computers')
            give(n, 'computer', 1)
            expect(wishOf(n)).toMatchObject({what: 'programs', runsOn: 'computers'})
        }
        const had = cash(g.you), before = g.npcs.map(workSpeed)
        days(6, () => g.npcs.some(n => owns(n, 'programs')))
        const who = g.npcs.find(n => owns(n, 'programs'))!
        expect([sold, cash(g.you) - had, count(g.places.rack), wishOf(who)]).toEqual([['program'], priceOf('program'), 0, undefined])
        expect(workSpeed(who) / before[who.id]).toBeCloseTo(1.5)
    })
})

describe('Age of Internet: the next age', () => {
    const desktop: Order[] = [{type: 'desktop', once: true}], price = AGES[1].costs.cash!
    /** You have got there, with so many computers and programs */
    const later = (n = 1) => {
        const g = createGame()
        give(g.you, 'cash', price)
        g.net.cash = price
        run(g, o => o.age === 1, [{type: 'advance'}])
        for (let i = 0; i < n; i++) {
            g.places.done[i] = 'computer'
            g.places.disks[i] = 'program'
        }
        Object.assign(g.net, {computer: n, program: n})
        give(g.you, 'energy', 100)
        return g
    }

    it('it costs cash, which goes to the people around you, and some is kept for your workers', () => {
        const g = createGame()
        give(g.you, 'cash', price - 1)
        expect([can(g, {type: 'advance'}), can(g, {type: 'desktop'}), g.age]).toEqual([false, false, 0])
        give(g.you, 'cash', price + 5)
        const had = g.npcs.map(cash)
        expect(run(g, o => o.age === 1, [{type: 'advance'}])).toContain('age')
        expect(cash(g.you)).toBe(5)
        expect(g.npcs.reduce((n, o) => n + cash(o), 0) - had.reduce((a, b) => a + b)).toBe(price)
        expect([amount(g.you.has, 'canAdvance'), g.you.job, nextAge(g) === AGES[2]]).toEqual([1, undefined, true])
        // two days of wages for each worker on top of it
        const o = newGame()
        expect(agePrice(o)).toBe(price)
    })

    it('you can leave the plan half done, and it is paid only once', () => {
        const g = createGame()
        give(g.you, 'cash', price + 50)
        run(g, o => o.plan?.step === 1, [{type: 'advance'}])
        run(g, o => !o.you.path.length, [{type: 'go', x: 26300, y: 30000}])
        expect([cash(g.you), g.plan?.step]).toEqual([50, 1])
        run(g, o => o.age === 1, [{type: 'advance'}])
        expect(cash(g.you)).toBe(50)
    })

    it('a desktop is made from a computer and a program, by whoever has the task; both are used up', () => {
        const g = later(2)
        run(g, o => o.places.done.includes('desktop'), desktop)
        expect([count(g.places.done, 'computer'), count(g.places.done, 'desktop'), count(g.places.disks), amount(g.you.has, 'canDesktop')]).toEqual([1, 1, 1, 1])
        expect([g.net.desktop, g.net.computer, g.net.program]).toEqual([1, 1, 1])
        // half done, and then something else: nothing is lost
        run(g, o => o.tables[0].work?.flow === 'desktop', desktop)
        run(g, o => !o.you.path.length, [{type: 'go', x: 26300, y: 30000}])
        run(g, o => count(o.places.done, 'desktop') === 2, desktop)
        expect([count(g.places.done, 'computer'), count(g.places.disks)]).toEqual([0, 0])
    })

    it('an office full of old computers does not stop you: a desktop takes the place of one', () => {
        const g = later(PLACES.done.room)
        g.places.disks.fill(undefined)
        g.places.disks[0] = 'program'
        g.net.program = 1
        expect([onGrass(g), can(g, desktop[0])]).toEqual([PLACES.done.room, true])
        run(g, o => count(o.places.done, 'desktop') === 1, desktop)
        expect(onGrass(g)).toBe(PLACES.done.room)
    })

    it('a finished desktop goes straight to the stand when the office is full of old computers', () => {
        const g = later(1)
        run(g, isBuilt, stand)
        give(g.you, 'canDesktop', 1)
        g.net.computer! += PLACES.done.room - 1
        run(g, o => !!o.tables[0].ready, desktop)
        g.places.done.fill('computer')
        g.you.has.energy = 100
        run(g, o => o.places.stand.includes('desktop'), desktop)
        expect([g.tables[0].ready, onGrass(g)]).toEqual([undefined, PLACES.done.room])
    })

    it('job posts are the first thing that people without work go for, however far they live', () => {
        const g = createGame()
        g.you.has.cash = g.net.cash = 500
        g.places.posts[0] = 'post'
        g.net.post = 1
        run(g, o => hired(o).length === 1, [], DAY / TICKS)
        expect(count(g.places.posts, 'post')).toBe(0)
    })

    it('from then on people want the desktop: old computers stay in the office, and the old one of who buys it goes to a scrap heap', () => {
        const g = later(1), [n] = g.npcs
        g.places.disks[0] = undefined
        // not before you have made one: until then they buy what they know
        step(g)
        expect([isOutdated(g, 'computer'), wishOf(n)!.what]).toEqual([false, 'computers'])
        give(g.you, 'canDesktop', 1)
        run(g, o => o.npcs.every(p => p.ties[0].age === 1), [], 2 * DAY)
        expect(g.npcs.every(o => o.ties[0].age === 1 && wishOf(o)!.what === 'desktops')).toBe(true)
        // nobody carries an old one to the stand
        run(g, isBuilt, stand)
        expect([isOutdated(g, 'computer'), can(g, {type: 'stock'})]).toEqual([true, false])
        // somebody with an old one brings the new one home
        give(n, 'computer', 1)
        g.places.heap[0] = undefined
        const speed = workSpeed(n)
        Object.assign(n, {doing: 'brings', holds: {what: 'desktop', n: 1}, path: []})
        run(g, () => owns(n, 'desktops'))
        expect([amount(n.has, 'computer'), g.places.heap[0], wishOf(n)?.what]).toEqual([0, 'tv', 'programs'])
        expect(workSpeed(n)).toBeGreaterThan(speed)
    })
})

describe('Age of Internet: your routines', () => {
    const until = (g: Game, hour: number) => run(g, o => hourOf(o) === hour, [], 300)
    /** Neither hungry nor tired */
    const fine = (g: Game) => {
        give(g.you, 'fed', 100)
        give(g.you, 'energy', 100)
    }

    it('some are there at the start; the others come when you have done it yourself for the first time', () => {
        const g = newGame(), mine = () => Object.keys(g.you.routines)
        step(g)
        expect(mine()).toEqual(['night', 'hungry', 'shopping', 'tired', 'answer'])
        for (const o of Object.values(ROUTINES)) if (o.does !== 'answer') expect(FLOWS[o.does], o.does).toBeTruthy()
        run(g, o => onGrass(o) === 1, make)
        run(g, isBuilt, stand)
        run(g, o => !o.you.job, stock)
        expect(mine()).not.toContain('morning')
        const events = run(g, isOpen, tend)
        step(g)
        expect([mine().includes('morning'), [...events, ...g.events].includes('added')]).toEqual([true, true])
        // removed: it does not come back by itself, however often you answer
        step(g, [{type: 'routine', id: 'answer', set: 'remove'}])
        for (let i = 0; i < 3 * DAY; i++) {
            fine(g)
            step(g, answer(g, false))
        }
        expect(amount(g.you.has, 'canAnswer')).toBeGreaterThan(1)
        expect([mine().includes('answer'), g.you.known.includes('answer')]).toEqual([false, true])
    })

    it('with no food left you buy some, when you have the cash and who sells it is there, and go on', () => {
        const g = opened(1, 'shopping'), growers = g.npcs.filter(n => craftOf(n) === 'grow')
        g.you.has = {...g.you.has, apples: 0}
        for (let i = 0; i < 20; i++) step(g)
        expect(g.you.job).toBe('tend')
        // out for a walk, all of them: later
        give(g.you, 'cash', 17)
        for (let i = 0; i < 20; i++) {
            for (const n of growers) Object.assign(n, {doing: 'strolls', goal: undefined, path: []})
            step(g)
        }
        expect(g.you.job).toBe('tend')
        for (let i = 0; i < DAY && g.you.job !== 'buy'; i++) {
            fine(g)
            step(g)
        }
        expect([g.you.job, g.you.routine]).toEqual(['buy', 'shopping'])
        run(g, isOpen, [], 200)
        expect([food(g.you), cash(g.you)]).toEqual([2 * MEALS, 17 - 2 * priceOf('apples')])
    })

    it('at ten in the evening you stop what you are doing and go to sleep; at seven you open the stand', () => {
        const g = opened(1, 'night', 'morning')
        until(g, 20.5)
        fine(g)
        run(g, o => !!o.tables[0].work, make)
        until(g, 22)
        expect([g.you.job, g.you.routine, !!g.tables[0].work]).toEqual(['sleep', 'night', true])
        run(g, o => o.you.asleep)
        const part = progress(g.tables[0].work)
        until(g, 7)
        expect([g.you.job, g.you.routine, g.you.asleep]).toEqual(['tend', 'morning', false])
        run(g, isOpen)
        // what was half done is still there
        expect([progress(g.tables[0].work), onStand(g)]).toEqual([part, 1])
        expect(g.you.task).toEqual({job: 'tend', routine: 'morning'})
    })

    it('with nothing to sell the stand stays closed in the morning, and the game says so once', () => {
        const g = createGame(1, 'morning'), events: GameEvent[] = []
        for (let i = 0; i < 2 * DAY; i++) events.push(...step(g).events)
        expect(events.filter(e => e === 'skipped').length).toBe(2)
        expect([g.you.job, g.you.skipped]).toEqual([undefined, 'morning'])
    })

    it('with a food level of 0 you eat, and go on with your task', () => {
        const g = createGame(1, 'hungry')
        run(g, o => o.tables[0].work?.step === 1, [{type: 'build'}])
        give(g.you, 'fed', 0.01)
        run(g, o => o.you.job === 'eat')
        expect(g.you.routine).toBe('hungry')
        run(g, o => o.you.job !== 'eat')
        expect([food(g.you), fedOf(g.you) > 45, g.you.job, g.you.routine]).toEqual([3, true, 'build', undefined])
    })

    it('a night of sleep does not end your task, unless the morning has another one for you', () => {
        for (const morning of [false, true]) {
            const g = opened(1, 'night', ...morning ? ['morning'] as const : [])
            until(g, 20.5)
            fine(g)
            run(g, o => !!o.tables[0].work, [{type: 'build'}])
            until(g, 22)
            expect([g.you.job, g.you.task?.job]).toEqual(['sleep', 'build'])
            until(g, 7.5)
            expect([g.you.job, g.you.task?.job]).toEqual(morning ? ['tend', 'tend'] : ['build', 'build'])
        }
    })

    it('hungry on the way to bed you eat, and then you do go to bed', () => {
        const g = createGame(1, 'night', 'hungry')
        until(g, 22)
        const had = food(g.you)
        give(g.you, 'fed', 0)
        run(g, o => o.you.job === 'eat')
        run(g, o => o.you.asleep)
        expect([g.you.routine, food(g.you)]).toEqual(['night', had - 1])
    })

    it('nobody gets up at night to eat; at the stand you go at once, but for somebody who pays', () => {
        const g = createGame(1, 'hungry')
        until(g, 22)
        run(g, o => o.you.asleep, [{type: 'sleep'}])
        give(g.you, 'fed', 0)
        for (let i = 0; i < 6 * HOUR; i++) if (!step(g).you.asleep) throw new Error('up at ' + hourOf(g))
        run(g, o => o.you.job === 'eat', [], 60)
        // somebody asks: they have to come back another day. But who pays may finish that
        const o = opened(1, 'hungry')
        run(o, someoneAsks, [], 1200)
        give(o.you, 'fed', 0)
        expect(step(o).you.job).toBe('eat')
        run(o, isOpen)
        const paid = opened(1, 'hungry')
        for (let i = 0; i < 2 * DAY && !paid.npcs.some(n => n.doing === 'pays'); i++) step(paid, answer(paid))
        give(paid.you, 'fed', 0)
        expect(step(paid).you.job).toBe('tend')
        run(paid, a => a.you.job === 'eat')
        expect(cash(paid.you)).toBe(PRICE)
    })

    it('the game is over when your food level is 0 and you have no food left, and only then', () => {
        const g = createGame()
        // food left, or something in you: it goes on
        give(g.you, 'fed', 0)
        for (let i = 0; i < HOUR; i++) step(g)
        g.you.has = {fed: 1, energy: 90, cash: 100}
        expect(step(g).over).toBeUndefined()
        const events = run(g, o => !!o.over)
        expect([events[events.length - 1], fedOf(g.you), food(g.you)]).toEqual(['over', 0, 0])
        // nothing happens any more
        const was = JSON.stringify([g.tick, g.you, g.npcs, g.places])
        for (let i = 0; i < 50; i++) step(g, make)
        expect([JSON.stringify([g.tick, g.you, g.npcs, g.places]) === was, g.events]).toEqual([true, []])
    })

    it('your last meal saves you, and buying in time too', () => {
        const g = createGame(1, 'hungry')
        g.you.has = {fed: 0.05, energy: 90, apples: 1}
        run(g, o => food(o.you) === 0)
        expect([g.over, fedOf(g.you) > 45]).toEqual([undefined, true])
        const o = createGame(1, 'hungry', 'shopping')
        o.you.has.cash = 5
        run(o, a => hourOf(a) >= 12 && can(a, {type: 'buy'}), [], 300)
        o.you.has = {fed: 12, energy: 90, cash: 5}
        run(o, a => a.you.job === 'buy')
        run(o, a => fedOf(a.you) > 45, [], 200)
        expect([o.over, cash(o.you)]).toEqual([undefined, 0])
    })

    it('who does nothing at all starves within some days', () => {
        const g = newGame()
        run(g, o => !!o.over, [], 2000)
        expect(clock(g) / DAY).toBeGreaterThan(2.5)
        expect(clock(g) / DAY).toBeLessThan(5)
    })

    it('with an energy of 0 you sleep, also in the middle of work', () => {
        const g = createGame(1, 'tired')
        run(g, o => o.tables[0].work?.step === 1, make)
        give(g.you, 'energy', 0.5)
        run(g, o => o.you.job === 'sleep')
        expect([g.you.routine, !!g.tables[0].work]).toEqual(['tired', true])
        run(g, o => o.you.asleep)
        run(g, o => !o.you.asleep, [], 300)
        expect(energyOf(g.you)).toBeGreaterThan(95)
    })

    it('a time of day begins it once, and what you tap after that comes first', () => {
        const g = createGame(1, 'night')
        until(g, 22)
        expect(g.you.job).toBe('sleep')
        step(g, make)
        expect([g.you.job, g.you.routine]).toEqual(['build', undefined])
        run(g, o => !o.you.job)
        for (let i = 0; i < 3 * HOUR; i++) step(g)
        expect([onGrass(g), g.you.job]).toEqual([1, undefined])
    })

    it('hungry at the stand you eat, whatever you tap on the way, and then go back to it', () => {
        for (const tapped of [[], tend, [{type: 'fetch'}], [{type: 'go', x: 45000, y: 40000}], [{type: 'stop', job: 'eat'}]] as Order[][]) {
            const g = opened(1, 'hungry')
            give(g.you, 'fed', 0)
            for (let i = 0; i < 15; i++) step(g)
            expect(g.you.job).toBe('eat')
            step(g, tapped)
            run(g, o => food(o.you) === 3, [], 30)
            expect(fedOf(g.you)).toBeGreaterThan(45)
            step(g)
            const then = tapped[0]?.type
            expect(g.you.task?.job, then).toBe(then === 'go' ? undefined : then === 'fetch' ? 'fetch' : 'tend')
        }
        // paused it is up to you
        const g = opened(1, 'hungry')
        step(g, [{type: 'routine', id: 'hungry', set: 'pause'}])
        give(g.you, 'fed', 0)
        for (let i = 0; i < HOUR; i++) step(g)
        expect([g.you.job, food(g.you), stuck(g)]).toEqual(['tend', 4, []])
    })

    it('with no food left and no cash you cannot buy any, and the game knows; with some cash you do, and go back to the stand', () => {
        const g = opened(3, 'hungry', 'shopping')
        g.you.has = {...g.you.has, apples: 0, fed: 90}
        for (let i = 0; i < 20; i++) step(g)
        expect([g.you.job, stuck(g)]).toEqual(['tend', ['shopping']])
        give(g.you, 'cash', 5)
        run(g, o => o.you.job === 'buy', [], 600)
        // also when you tap the stand on the way
        for (let i = 0; i < 15; i++) step(g)
        step(g, tend)
        run(g, isOpen, [], 200)
        expect([food(g.you), cash(g.you), stuck(g)]).toEqual([MEALS, 0, []])
    })

    it('a routine that is paused or removed does nothing, until you turn it on or add it again', () => {
        const g = newGame()
        fine(g)
        step(g)
        step(g, [{type: 'routine', id: 'night', set: 'pause'}, {type: 'routine', id: 'tired', set: 'remove'}])
        expect([g.you.routines.night?.on, g.you.routines.tired]).toEqual([false, undefined])
        until(g, 23)
        expect(g.you.job).toBeUndefined()
        // this does not stop what you are doing
        step(g, make)
        step(g, [{type: 'routine', id: 'night', set: 'on'}, {type: 'routine', id: 'tired', set: 'on'}])
        expect([g.you.job, g.you.routines.night?.on, g.you.routines.tired?.on]).toEqual(['build', true, true])
        run(g, o => o.you.job === 'sleep', [], 300)
        expect(hourOf(g)).toBe(22)
    })

    it('with all of them a day goes by itself: with an open stand you sell some, buy food, eat and sleep, and need no tap but for the first answer', () => {
        const sold: number[] = []
        for (let seed = 1; seed <= 4; seed++) {
            const g = newGame(seed)
            // enough for food, whatever you sell
            give(g.you, 'cash', 60)
            for (let i = 0; i < 2; i++) run(g, o => !o.you.job && onGrass(o) === i + 1, make, 300)
            run(g, isBuilt, stand)
            run(g, o => !o.you.job, fillUp)
            run(g, isOpen, tend)
            let slept = 0, ate = 0, awake = 0, bought = 0
            for (let i = 0; i < 8 * DAY; i++) {
                const {events, you} = step(g, amount(g.you.has, 'canAnswer') ? [] : answer(g))
                if (events.includes('awake')) slept++
                if (events.includes('ate')) ate++
                if (events.includes('bought')) bought++
                if (!you.asleep && (hourOf(g) >= 23 || hourOf(g) < 7)) awake++
            }
            sold.push(2 - computers(g))
            expect(slept, `map ${seed}`).toBeGreaterThanOrEqual(6)
            expect(ate, `map ${seed}`).toBeGreaterThanOrEqual(6)
            // it can be a long way home
            expect(awake / 8 / HOUR, `map ${seed}`).toBeLessThan(0.8)
            expect(bought, `map ${seed}`).toBeGreaterThan(0)
            // one bag or two each time
            const bags = (60 + sold[sold.length - 1] * PRICE - cash(g.you)) / priceOf('apples')
            expect(bags >= bought && bags <= 2 * bought, `map ${seed}: ${bags} bags in ${bought} times`).toBe(true)
        }
        expect(Math.min(...sold), sold.join()).toBeGreaterThan(0)
    }, 30000)
})

describe('Age of Internet: those who work for you', () => {
    const post: Order[] = [{type: 'post'}]
    /** A game with some cash, and so many who work for you, each with a task */
    const withWorkers = (tasks: (Job | undefined)[], seed = 1) => {
        const g = createGame(seed)
        give(g.you, 'cash', 500)
        g.net.cash = 500
        step(g)
        for (const job of tasks) {
            step(g, post)
            const n = hired(g).length
            for (let i = 0; i < 12 * DAY && hired(g).length === n; i++) {
                // somebody walks past, if nobody has for a day
                const o = i === DAY && g.npcs.find(p => !craftOf(p) && p.doing !== 'works')
                if (o) Object.assign(o, {doing: 'strolls', goal: undefined, path: [], ...HERE})
                live(g)
            }
            if (job) step(g, [{type: 'task', who: hired(g)[n].id, job}])
        }
        return g
    }
    /** A tick in which you neither starve nor get tired */
    const live = (g: Game, orders: Order[] = []) => {
        for (const k of ['fed', 'energy'] as const) {
            g.net[k] = amount(g.net, k) + 100 - amount(g.you.has, k)
            give(g.you, k, 100)
        }
        return step(g, orders)
    }
    const until = (g: Game, hour: number) => {
        do live(g)
        while (hourOf(g) !== hour)
    }

    it('hiring opens the first time that you have enough cash for it; each tap is one more post, as long as there is room', () => {
        const g = createGame()
        step(g)
        give(g.you, 'cash', 139)
        expect([step(g).events.includes('opened'), g.you.open.includes('canHire')]).toEqual([false, false])
        give(g.you, 'cash', 140)
        expect([step(g).events.includes('opened'), g.you.open.includes('canHire')]).toEqual([true, true])
        // it stays open when the cash is gone
        g.you.has.cash = 0
        expect([step(g).events.includes('opened'), g.you.open.includes('canHire')]).toEqual([false, true])
        step(g, [...post, ...post, ...post])
        expect([g.you.todo.map(w => w.job), postsLeft(g)]).toEqual([['post', 'post', 'post'], 1])
        const steps: number[] = []
        for (let i = 0; i < 60 * TICKS && g.you.job; i++) {
            const at = stepOf(g, 'post')
            if (steps[steps.length - 1] !== at) steps.push(at)
            step(g)
        }
        expect(steps.slice(0, 3)).toEqual([0, 1, 2])
        expect([count(g.places.posts) + hired(g).length, g.you.todo, amount(g.you.has, 'canHire')]).toEqual([3, [], 3])
        run(g, o => !o.you.job, post)
        expect(step(g, post).events.includes('empty') || postsLeft(g) >= 0).toBe(true)
    })

    it('who has no work and sees a post reads it and takes it, one each; they stay who they are, with all that is theirs', () => {
        const g = createGame()
        give(g.you, 'cash', 500)
        g.net.cash = 500
        const free = g.npcs.filter(n => !craftOf(n)).map(n => n.name)
        expect(free.length).toBe(3)
        for (let i = 0; i < 5 * HOUR; i++) live(g)
        expect(hired(g)).toEqual([])
        live(g, [...post, ...post])
        let read = false
        for (let i = 0; i < 3 * DAY && hired(g).length < 2; i++) {
            live(g)
            read ||= g.npcs.some(n => n.doing === 'reads')
        }
        expect([read, hired(g).length, count(g.places.posts)]).toEqual([true, 2, 0])
        for (const w of hired(g)) {
            expect(free).toContain(w.name)
            expect([g.npcs[w.id].name, g.npcs[w.id].doing]).toEqual([w.name, 'works'])
        }
        expect(lost(g, createGame())).toEqual([])
        // nobody with work of their own ever takes one
        live(g, [...post, ...post])
        for (let i = 0; i < 6 * DAY; i++) live(g)
        expect(hired(g).every(w => free.includes(w.name))).toBe(true)
        expect(hired(g).length + count(g.places.posts)).toBe(4)
    })

    it('a worker has a day of their own: comes at eight, eats, works, gets paid, goes shopping, and sleeps at home', () => {
        const g = withWorkers(['fetch']), [w] = hired(g), did: string[] = []
        until(g, 7)
        const had = cash(g.you)
        for (let i = 0; i < DAY; i++) {
            const was = w.away ? 'away' : w.job ?? 'waits'
            live(g)
            const is = w.away ? 'away' : w.job ?? 'waits'
            if (was !== is) did.push(`${Math.floor(hourOf(g))} ${is}`)
        }
        const all = did.join(', ')
        expect(did[0]).toBe('8 come')
        expect(all).toContain('12 lunch')
        expect(all).toContain('17 shop')
        expect(all).toMatch(/17 shop.*leave.*away$/)
        expect(cash(g.you)).toBe(had - FLOWS.shop.gives.cash!)
        expect([w.away, food(w) > 0, energyOf(w) > 90]).toEqual([true, true, true])
        // who gets up hungry has breakfast before they come
        until(g, 8.5)
        expect([w.away, fedOf(w) > 50]).toEqual([false, true])
    })

    it('you give them a task, and they go on with it each day; another one, or none, whenever you want', () => {
        const g = withWorkers(['fetch']), w = hired(g)[0], tvs_ = tvs(g)
        g.places.parts.fill(undefined)
        g.net.tv = amount(g.net, 'tv') - tvs_
        until(g, 11)
        until(g, 11)
        until(g, 12.5)
        expect([tvs(g), w.task]).toEqual([3, {job: 'fetch'}])
        live(g, [{type: 'task', who: w.id, job: 'build'}])
        until(g, 16)
        expect(onGrass(g)).toBeGreaterThan(0)
        live(g, [{type: 'task', who: w.id}])
        for (let i = 0; i < HOUR / 2; i++) live(g)
        expect([w.task, w.job]).toEqual([undefined, undefined])
        // you are not told to do what they do
        expect([g.you.task, g.you.job]).toEqual([undefined, undefined])
    })

    it('each builds at a table of their own: three are faster than one, and nothing gets lost or doubled', () => {
        const time = (n: number) => {
            const g = withWorkers(Array.from({length: n}, () => undefined))
            until(g, 19)
            until(g, 9)
            const from = g.tick
            live(g, hired(g).map(w => ({type: 'task', who: w.id, job: 'build'})))
            for (let i = 0; i < 3 * DAY && onGrass(g) < 3; i++) live(g)
            expect([onGrass(g), lost(g, createGame())], `${n} at work`).toEqual([3, []])
            expect(new Set(team(g).map(u => u.table)).size).toBe(n + 1)
            return g.tick - from
        }
        const one = time(1), three = time(3)
        expect(three).toBeLessThan(one * 0.75)
    })

    it('nobody is left with something in their hands: all go home, whatever there is no room for', () => {
        for (const tasks of [['build', 'build', 'build'], ['fetch', 'fetch', 'fetch'], ['build', 'fetch', 'stock'], ['build', 'code', 'fetch']] as Job[][]) {
            const g = withWorkers(tasks), start = createGame()
            // from the next day on: some have been hired in the night
            until(g, 12)
            for (let day = 0; day < 4; day++) {
                until(g, 2)
                expect(hired(g).map(w => [w.away, w.holds]), `${tasks.join()}, day ${day}`).toEqual(tasks.map(() => [true, undefined]))
                expect(lost(g, start), tasks.join()).toEqual([])
            }
        }
    }, 30000)

    it('a worker can keep the stand: they answer, and the cash is yours', () => {
        const g = withWorkers([undefined]), w = hired(g)[0]
        run(g, o => onGrass(o) === 1, make)
        run(g, isBuilt, stand)
        run(g, o => !o.you.job, stock)
        const had = cash(g.you)
        live(g, [{type: 'task', who: w.id, job: 'tend'}])
        let sold = 0, days = 0
        for (let i = 0; i < 12 * DAY && !sold; i++) {
            if (hourOf(g) === 17) days++
            live(g)
            if (isOpen(g)) expect([keeper(g) === w, isMine(g)]).toEqual([true, false])
            if (g.events.includes('sold')) sold = g.sold!.cash
        }
        expect(sold).toBe(PRICE)
        expect(cash(g.you)).toBe(had + PRICE - days * FLOWS.shop.gives.cash!)
        // one at a time: you cannot stand there as well
        run(g, o => onGrass(o) === 1 || !o.you.job, make)
        run(g, o => !o.you.job, stock)
        while (!isOpen(g)) live(g)
        expect(can(g, {type: 'tend'})).toBe(false)
    })

    it('without their pay they do not come back, and whom you let go does not either', () => {
        const g = withWorkers(['fetch', 'fetch']), [a, b] = hired(g)
        until(g, 9)
        live(g, [{type: 'dismiss', who: a.id}])
        expect(hired(g)).toEqual([b])
        g.net.cash = amount(g.net, 'cash') - cash(g.you)
        delete g.you.has.cash
        const events: GameEvent[] = [], day = () => {
            events.length = 0
            while (hourOf(g) !== 20) events.push(...live(g).events)
            return events
        }
        // they come once more, and then not again
        expect(day()).toContain('owes')
        expect(g.workers.map(w => [w.id, w.quits])).toEqual([[b.id, false]])
        while (hourOf(g) !== 9) live(g)
        expect(day()).toContain('quit')
        expect(g.workers).toEqual([])
        // they live on as before
        for (const n of [a, b]) expect(g.npcs[n.id].doing).not.toBe('works')
        expect(lost(g, createGame())).toEqual([])
    })

    it('you can send a worker anywhere, and there they stay; what is done once comes before their task', () => {
        const g = withWorkers(['fetch']), [w] = hired(g)
        until(g, 10)
        live(g, [{type: 'go', x: HERE.x, y: HERE.y, who: w.id}])
        for (let i = 0; i < HOUR; i++) live(g)
        expect([w.x, w.y, w.task, g.you.path.length]).toEqual([HERE.x, HERE.y, undefined, 0])
        // they build the stand, and go on
        live(g, [{type: 'task', who: w.id, job: 'fetch'}])
        live(g, [{type: 'task', who: w.id, job: 'stand', x: HERE.x + 2000, y: HERE.y}])
        for (let i = 0; i < DAY && !isBuilt(g); i++) live(g)
        expect([isBuilt(g), w.task]).toEqual([true, {job: 'fetch'}])
    })
})

describe('Age of Internet: the network', () => {
    const network = () => {
        const g = createGame()
        g.age = 2
        for (const n of g.npcs) n.ties[0].age = 2
        return g
    }
    const all = (g: Game) => ROUTES.map((_, i) => i).filter(i => isConnected(g, i))

    it('every home can be connected, the way to each begins at the office, and pieces are shared', () => {
        expect(ROUTES.length).toBeGreaterThan(1)
        for (const {wires} of ROUTES) expect([wires[0], new Set(wires).size]).toEqual([0, wires.length])
        expect(ROUTES.reduce((n, o) => n + o.wires.length, 0)).toBeGreaterThan(WIRES.length)
        // and a piece begins where the one before ends
        for (const {wires} of ROUTES) for (let i = 1; i < wires.length; i++) {
            const ends = [WIRES[wires[i - 1]].line, WIRES[wires[i]].line].map(l => [l[0], l[l.length - 1]].map(q => `${q.x} ${q.y}`))
            expect(ends[0].some(q => ends[1].includes(q)), wires.join()).toBe(true)
        }
    })

    it('cable comes out of an old television, not before that age', () => {
        const g = network()
        g.age = 1
        expect([can(g, {type: 'wire'}), can(g, {type: 'connect'})]).toEqual([false, false])
        g.age = 2
        run(g, o => count(o.places.cables, 'cable') === 1, [{type: 'wire', once: true}])
        expect([count(g.places.cables, 'cable'), amount(g.you.has, 'canWire')]).toEqual([1, 1])
        expect(lost(g, createGame())).toEqual([])
    })

    it('one roll is enough for three pieces, the nearest home comes first, and who has a desktop there pays every morning', () => {
        const g = network()
        for (let i = 0; i < PLACES.cables.room; i++) g.places.cables[i] = 'cable'
        g.net.cable = PLACES.cables.room
        for (let i = 0; i < 6 && !all(g).length; i++) {
            g.you.has.energy = g.you.has.fed = 100
            run(g, o => !!all(o).length || !o.you.job, [{type: 'connect', once: true}], 4000)
        }
        const [first] = all(g), used = g.wires.filter(Boolean).length
        expect(ROUTES[first].wires.length).toBe(Math.min(...ROUTES.map(o => o.wires.length)))
        expect(PLACES.cables.room - count(g.places.cables, 'cable')).toBe(Math.ceil(used / ONLINE.roll))
        // nobody has a desktop yet
        expect(online(g)).toBe(0)
        const who = g.npcs.filter(n => ROUTE_OF[n.id] === first)
        for (const n of who) Object.assign(n.has, {desktop: 1, cash: 50})
        // one somewhere else is not online
        const other = g.npcs.find(n => !who.includes(n))!
        give(other, 'desktop', 1)
        expect(online(g)).toBe(who.length)
        run(g, o => !o.you.job)
        const had = cash(g.you), n = online(g)
        g.you.has.fed = 100
        const events = run(g, o => hourOf(o) === ONLINE.at, [], 400)
        expect([events.includes('bill'), g.bill, cash(g.you) - had]).toEqual([true, n * ONLINE.pays, n * ONLINE.pays])
    })

    it('with enough people online you have won, once, and can go on', () => {
        const g = network(), wins = ONLINE.wins, live = () => Array.from({length: 3 * TICKS}, () => [...step(g).events]).flat()
        ONLINE.wins = 3
        g.since.fill(0)
        for (const n of g.npcs.slice(0, 2)) n.has.desktop = 1
        expect(live()).not.toContain('won')
        for (const n of g.npcs) n.has.desktop = 1
        expect(run(g, o => !!o.won, [], 3)).toContain('won')
        expect(live()).not.toContain('won')
        expect(g.over).toBeFalsy()
        ONLINE.wins = wins
    })

    it('a worker whose cable is missing makes some, and gets the old television for it', () => {
        const g = network()
        Object.assign(g.you.has, {canFetch: 1, canWire: 1, canConnect: 1, cash: 500})
        g.net.cash = 500
        g.places.parts.fill(undefined)
        g.net.tv = -count(createGame().places.parts, 'tv')
        const w = {job: 'connect'} as {job: Job}
        g.you.task = w
        const did = new Set<string>()
        for (let i = 0; i < DAY && !g.wires.some(Boolean); i++) {
            g.you.has.energy = g.you.has.fed = 100
            step(g)
            did.add(g.you.job ?? '')
        }
        expect([...did].filter(o => ['fetch', 'wire', 'connect'].includes(o))).toEqual(['fetch', 'wire', 'connect'])
        expect(g.wires[0]).toBe(true)
    })
})
