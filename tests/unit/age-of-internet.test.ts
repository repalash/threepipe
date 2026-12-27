import {describe, expect, it} from 'vitest'
import {
    amount, asking, canMake, canMove, canPlace, clock, count, createGame as newGame, DAY, DOOR, energyOf, fedOf, findPath, FLOWS, Game, GameEvent, GARAGE, GARDENS, HOMES, HOUR, hourOf, isBuilt, isConvinced, isInside, isLow, isOpen, isOut, isTired, Job, lifeOf, Make, NPCS, onGrass, onPath, onStand,
    Order, owns, packOf, packs, Person, PLACES, priceOf, progress, questionOf, ResourceId, RESOURCES, RoutineId, ROUTINES, SIZE, step, stepOf, things, TICKS, TIME, timeLeft, total, TV_SPOTS, VISITORS, WALL, waresOf, YARD, yours,
} from '../../examples/_age-of-internet/sim'

/** A game in which you do nothing by yourself, but for these routines */
const createGame = (seed?: number, ...routines: RoutineId[]) => {
    const g = newGame(seed)
    g.you.routines = Object.fromEntries(routines.map(k => [k, {on: true, was: false}]))
    g.you.known = Object.keys(ROUTINES) as RoutineId[]
    return g
}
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
        events.push(...g.events.filter(e => !['visitor', 'trade', 'ate'].includes(e)))
        if (stop(g)) return events
    }
    throw new Error('It never happened: ' + JSON.stringify(g))
}
const make: Order[] = [{type: 'build'}], scrap: Order[] = [{type: 'fetch'}], tend: Order[] = [{type: 'tend'}], stock: Order[] = [{type: 'stock'}], fillUp: Order[] = [{type: 'stock', again: true}], someoneAsks = (g: Game) => asking(g).length > 0
/** Your answer to the first who asks: the good one, or a poor one */
const answer = (g: Game, good = true): Order[] => asking(g).slice(0, 1).map(n => ({type: 'answer', to: n.id, choice: good ? questionOf(n)!.good : (questionOf(n)!.good + 1) % 3}))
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
const mealOf = (g: Game): Order[] | undefined => food(g.you) && fedOf(g.you) < 50 ? [{type: 'eat'}] : energyOf(g.you) < 15 ? [{type: 'sleep'}] : food(g.you) < 2 && cash(g.you) >= 5 && g.npcs[1].doing === 'home' ? [{type: 'buy'}] : undefined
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
        run(g, o => !!o.bench.work, make)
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
        // he may have gone out when you get there
        for (let i = 0; i < 2 * DAY && !n('canBuy'); i++) step(g, g.you.job === 'buy' || g.npcs[1].doing !== 'home' ? [] : [{type: 'buy'}])
        expect(skills()).toEqual(['canBuild', 'canStand', 'canStock', 'canFetch', 'canTend', 'canAnswer', 'canBuy'])
        give(g.you, 'fed', 10)
        run(g, o => !o.you.job, [{type: 'eat'}])
        run(g, o => !o.you.job, [{type: 'sleep'}], 600)
        expect([n('canEat'), n('canSleep')]).toEqual([1, 1])
        // they belong to you: nobody can buy them, and nobody else has them
        expect(g.npcs.some(o => things('skills').some(k => amount(o.has, k)))).toBe(false)
    })

    it('nothing of yours happens by itself', () => {
        const g = createGame(), mine = () => JSON.stringify([{...g.you, has: [food(g.you), cash(g.you)]}, g.places, g.bench, g.stand]), before = mine()
        for (let i = 0; i < 200 * TICKS; i++) step(g)
        expect(mine()).toBe(before)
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
        openStand(g, {x: 11500, y: 36000})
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
        expect(step(g, [{type: 'buy'}]).events).toContain('empty')
        expect([g.you.job, cash(g.you)]).toEqual([undefined, had])
        // and not when he goes out while you are on the way
        run(g, o => hourOf(o) >= 12.95 && hourOf(o) < 13 && o.npcs[1].doing === 'home', [], 300)
        run(g, o => o.npcs[1].doing === 'home' && isOut(lifeOf(o.npcs[1]), hourOf(o) + 0.02), [], 300)
        expect(run(g, o => !o.you.job, [{type: 'buy'}])).toEqual(['away'])
        expect(cash(g.you)).toBe(had)
    })

    it('a computer on the grass is not for sale: nobody comes for it', () => {
        const g = createGame()
        run(g, o => computers(o) === 1, make)
        for (let i = 0; i < 300 * TICKS; i++) if (step(g).npcs.some(n => ['comes', 'looks', 'asks'].includes(n.doing))) throw new Error('after ' + i)
    })

    it('one order is one job: at its end you wait, and nothing goes on by itself', () => {
        const g = createGame(), still = () => {
            const was = JSON.stringify([g.places, g.bench, g.stand])
            for (let i = 0; i < 2 * HOUR; i++) step(g)
            expect([g.you.job, g.you.holds, g.you.path.length, JSON.stringify([g.places, g.bench, g.stand]) === was, isOpen(g)]).toEqual([undefined, undefined, 0, true, false])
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

    it('what is yours is counted wherever it is: a computer is one computer on the bench, in your hands, on the grass and on the stand', () => {
        const g = createGame(), at = new Set<string>()
        expect((['cash', 'apples', 'computer', 'tv', 'wood'] as const).map(k => yours(g, k))).toEqual([0, 4, 0, 3, 1])
        const go = (order: Order[]) => {
            step(g, order)
            while (g.you.job) {
                step(g)
                const n = yours(g, 'computer'), ready = !!g.bench.ready || g.you.holds?.what === 'computer' || onGrass(g) + onStand(g) > 0
                if (n !== (ready ? 1 : 0)) throw new Error(`${n} computers, tick ${g.tick}`)
                if (g.bench.ready) at.add('bench')
                if (g.you.holds?.what === 'computer') at.add('hands')
                if (onGrass(g)) at.add('grass')
                if (onStand(g)) at.add('stand')
            }
        }
        go(make)
        go(stand)
        go(stock)
        expect([...at].sort()).toEqual(['bench', 'grass', 'hands', 'stand'])
        expect([yours(g, 'tv'), yours(g, 'wood')]).toEqual([2, 0])
        // not what lies on the scrap heap
        expect(count(g.places.heap)).toBe(SCRAP)
    })

    it('one can see which step of a job you are at: each job goes through all of its steps, in order', () => {
        const g = createGame(), seen = (job: Job, most = 3 * DAY) => {
            const at: number[] = []
            step(g, [{type: job, ...job === 'stand' ? HERE : {}} as Order])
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
        expect(seen('eat')).toEqual([0, 1])
        for (const n of g.npcs) give(n, 'cash', 80)
        const sells = seen('tend')
        expect(sells.slice(0, 2)).toEqual([0, 1])
        expect([...new Set(sells)].sort()).toEqual([0, 1, 2, 3])
        expect(seen('sleep')).toEqual([0, 1])
    })

    it('with again you go on until something stops you; another order ends it, and without it you finish the one you are at', () => {
        const again: Order[] = [{type: 'build', again: true}]
        // until the grass is full
        const g = createGame(), all = run(g, o => !o.you.job, again, 200)
        expect([onGrass(g), all.filter(e => e === 'made').length, all.filter(e => e === 'stopped').length, g.you.again]).toEqual([3, 3, 1, false])
        // until all the old televisions are used up
        const few = createGame()
        few.places.garage[0] = undefined
        run(few, o => !o.you.job, again, 200)
        expect([onGrass(few), tvs(few)]).toEqual([2, 0])
        // until you are too tired
        const o = createGame()
        give(o.you, 'energy', 19)
        run(o, a => !a.you.job, again, 200)
        expect([onGrass(o), isTired(o.you), o.you.again]).toEqual([1, true, false])
        // turned off on the way: this one, and no more
        const off = createGame()
        run(off, a => !!a.bench.work, again)
        step(off, make)
        expect([off.you.job, off.you.again]).toEqual(['build', false])
        expect(run(off, a => !a.you.job)).not.toContain('stopped')
        expect(onGrass(off)).toBe(1)
        // something else in between: that is done, and then you wait
        const eats = createGame()
        run(eats, a => !!a.bench.work, again)
        run(eats, a => !a.you.job, [{type: 'eat'}])
        for (let i = 0; i < HOUR; i++) step(eats)
        expect([eats.you.job, eats.you.again, onGrass(eats)]).toEqual([undefined, false, 0])
        // not everything can be repeated
        step(eats, [{type: 'sleep', again: true}])
        expect([eats.you.job, eats.you.again]).toEqual(['sleep', false])
    })

    it('with no room left on the grass you cannot build another computer, until some are on the stand', () => {
        const g = createGame()
        for (let i = 1; i <= g.places.grass.length; i++) run(g, o => !o.you.job, make)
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
            expect([who.doing, who.spot, cash(who) >= had, onStand(o), cash(o.you)], doing).toEqual(['strolls', -1, true, 1, 0])
        }
    })

    it('you can stand at the stand wherever it fits', () => {
        const no: string[] = []
        let fits = 0
        for (let x = 1500; x < SIZE * 1000; x += 3500) for (let y = 1500; y < SIZE * 1000; y += 3500) {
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

    it('who walks past looks, and asks you something; with the routine for it you say any of the answers after two hours', () => {
        const said = new Set<number>(), ends = new Set<string>()
        for (let seed = 1; seed <= 12; seed++) {
            const g = opened(seed, 'answer'), events = run(g, someoneAsks, [], 1200)
            expect(events).toContain('sees')
            expect(events[events.length - 1]).toBe('asks')
            const [n] = asking(g), q = questionOf(n)!
            expect([q.answers.length, q.good >= 0, owns(n, 'computers'), onStand(g), cash(g.you), timeLeft(g, n)]).toEqual([3, true, false, 1, 0, 1])
            for (let i = 0; i < 2 * HOUR; i++) step(g)
            expect([n.doing, n.heard]).toEqual(['asks', undefined])
            expect(timeLeft(g, n)).toBeCloseTo(0, 1)
            expect(step(g).events).toContain('blurted')
            const at = q.answers.indexOf(n.heard!.words)
            expect([at >= 0, n.heard!.chosen]).toEqual([true, false])
            said.add(at)
            ends.add(at === q.good ? 'good' : 'poor')
            expect(n.doing).toBe(at !== q.good ? 'thinks' : isConvinced(n) ? cash(n) >= PRICE ? 'pays' : 'thinks' : 'asks')
        }
        // any of them, good or poor
        expect([said.size > 1, ends.size]).toEqual([true, 2])
    })

    it('without that routine they wait four hours for what you say, and go on', () => {
        const g = opened()
        run(g, someoneAsks, [], 1200)
        const [n] = asking(g)
        for (let i = 1; i < TIME.waits; i++) step(g)
        expect([n.doing, n.heard]).toEqual(['asks', undefined])
        step(g)
        expect([n.doing, n.spot, onStand(g)]).toEqual(['strolls', -1, 1])
    })

    it('good answers sell it: their cash becomes yours, and the computer goes home with them', () => {
        const g = opened()
        run(g, someoneAsks, [], 1200)
        const [n] = asking(g), had = cash(n)
        for (let i = 0; i < 9 && n.doing === 'asks'; i++) step(g, answer(g))
        expect([n.doing, isConvinced(n), cash(g.you)]).toEqual(['pays', true, 0])
        expect(run(g, () => owns(n, 'computers')).filter(e => !['sees', 'asks'].includes(e))).toEqual(['sold', 'home'])
        // all is sold: you do not stand there for nothing
        expect([cash(g.you), cash(n), computers(g), g.you.job]).toEqual([PRICE, had - PRICE, 0, undefined])
    })

    it('a poor answer sells nothing that day, and on another day they ask again', () => {
        const g = opened()
        run(g, someoneAsks, [], 1200)
        const [n] = asking(g), day = clock(g) / DAY | 0
        expect(step(g, answer(g, false)).events).toContain('poor')
        expect([n.doing, isConvinced(n)]).toEqual(['thinks', false])
        for (let i = 0; i < 6 * DAY && n.doing !== 'asks'; i++) {
            g.you.has.energy = g.you.has.fed = 100
            // the others are not convinced either
            step(g, asking(g)[0] === n ? [] : answer(g, false))
        }
        expect([n.doing, onStand(g), cash(g.you)]).toEqual(['asks', 1, 0])
        expect(clock(g) / DAY | 0).toBeGreaterThan(day)
    })

    it('who has too little cash is convinced all the same, saves up, and does not ask twice', () => {
        const g = opened(), omar = g.npcs.find(o => o.name === 'Omar')!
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
        for (const n of g.npcs) for (const q of NPCS[n.id].asks ?? []) expect(q.answers.length, q.asks).toBe(3)
    })

    it('everything sells within some minutes, for any walks and any place; nothing is made from nothing or lost, nobody walks through a wall', () => {
        const solid = [GARAGE, ...HOMES.flatMap(h => [h.house, h.table])], times: number[] = []
        for (let seed = 1; seed <= 12; seed++) {
            const g = createGame(seed), start = createGame(seed)
            const at = seed % 3 ? HERE : {x: 11500, y: 36000}
            while (g.npcs.filter(n => owns(n, 'computers')).length < 3 && g.tick < 1500 * TICKS) {
                step(g, plays(g, at))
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
        expect(run(g, o => !o.you.job, scrap)).toEqual(['took', 'put'])
        expect(run(g, o => !o.you.job, [{type: 'fetch', again: true}])).toEqual(['took', 'put', 'took', 'put', 'stopped'])
        expect([tvs(g), count(g.places.heap)]).toEqual([TV_SPOTS.length, SCRAP - TV_SPOTS.length])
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
            step(g, [{type: 'fetch', again: true}])
            run(g, o => !o.you.job)
            expect([lost(g, createGame()), tvs(g)], `after ${after}, ${half}, ${other[0].type}`).toEqual([[], TV_SPOTS.length])
        }
    }, 30000)

    it('with the scrap everybody gets a computer, Omar too, from the apples he sells', () => {
        const times: number[] = []
        for (let seed = 1; seed <= 8; seed++) {
            const g = createGame(seed)
            while (g.npcs.some(n => !owns(n, 'computers')) && g.tick < 1800 * TICKS) {
                step(g, plays(g))
            }
            times.push(Math.round(g.tick / TICKS))
            expect(g.npcs.map(n => owns(n, 'computers')), `day ${seed}`).toEqual([true, true, true, true])
            expect(cash(g.you)).toBeGreaterThan(3 * PRICE)
        }
        expect(Math.max(...times), times.join()).toBeLessThan(1500)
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
        expect(mine()).toEqual(['night', 'hungry', 'shopping', 'tired'])
        for (const o of Object.values(ROUTINES)) if (o.does !== 'answer') expect(FLOWS[o.does], o.does).toBeTruthy()
        run(g, o => onGrass(o) === 1, make)
        run(g, isBuilt, stand)
        run(g, o => !o.you.job, stock)
        expect(mine()).not.toContain('morning')
        const events = run(g, isOpen, tend)
        step(g)
        expect([mine().includes('morning'), mine().includes('answer'), [...events, ...g.events].includes('added')]).toEqual([true, false, true])
        // the first question is up to you
        while (!someoneAsks(g)) {
            fine(g)
            step(g)
        }
        step(g, answer(g, false))
        step(g)
        expect(mine()).toContain('answer')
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
        const g = opened(1, 'shopping'), omar = g.npcs[1]
        g.you.has = {...g.you.has, apples: 0}
        for (let i = 0; i < 20; i++) step(g)
        expect(g.you.job).toBe('tend')
        // out for a walk: later
        run(g, () => omar.doing === 'strolls', [], 300)
        give(g.you, 'cash', 12)
        for (let i = 0; i < 20; i++) step(g)
        expect(g.you.job).toBe('tend')
        for (let i = 0; i < DAY && g.you.job !== 'buy'; i++) {
            fine(g)
            step(g)
        }
        expect([g.you.job, g.you.routine]).toEqual(['buy', 'shopping'])
        run(g, isOpen, [], 60)
        expect([food(g.you), cash(g.you)]).toEqual([MEALS, 12 - priceOf('apples')])
    })

    it('at ten in the evening you stop what you are doing and go to sleep; at seven you open the stand', () => {
        const g = opened(1, 'night', 'morning')
        until(g, 20.5)
        fine(g)
        run(g, o => !!o.bench.work, make)
        until(g, 22)
        expect([g.you.job, g.you.routine, !!g.bench.work]).toEqual(['sleep', 'night', true])
        run(g, o => o.you.asleep)
        const part = progress(g.bench.work)
        until(g, 7)
        expect([g.you.job, g.you.routine, g.you.asleep]).toEqual(['tend', 'morning', false])
        run(g, isOpen)
        // what was half done is still there
        expect([progress(g.bench.work), onStand(g)]).toEqual([part, 1])
        // and nobody makes you build again
        expect(g.you.back).toBeUndefined()
    })

    it('with nothing to sell the stand stays closed in the morning, and the game says so once', () => {
        const g = createGame(1, 'morning'), events: GameEvent[] = []
        for (let i = 0; i < 2 * DAY; i++) events.push(...step(g).events)
        expect(events.filter(e => e === 'skipped').length).toBe(2)
        expect([g.you.job, g.you.skipped]).toEqual([undefined, 'morning'])
    })

    it('with a food level of 0 you eat, and go on with what you were doing', () => {
        const g = createGame(1, 'hungry')
        run(g, o => o.bench.work?.step === 1, [{type: 'build', again: true}])
        give(g.you, 'fed', 0.01)
        run(g, o => o.you.job === 'eat')
        expect(g.you.routine).toBe('hungry')
        run(g, o => o.you.job !== 'eat')
        expect([food(g.you), fedOf(g.you) > 45, g.you.job, g.you.again, g.you.routine]).toEqual([3, true, 'build', true, undefined])
        // also when you were on a walk
        const w = createGame(1, 'hungry'), to = {x: 45000, y: 40000}
        step(w, [{type: 'go', ...to}])
        give(w.you, 'fed', 0)
        run(w, o => o.you.job === 'eat')
        run(w, o => !o.you.job && !o.you.path.length)
        expect(Math.hypot(w.you.x - to.x, w.you.y - to.y)).toBeLessThan(1000)
    })

    it('nobody gets up at night to eat, and nobody at the stand is left standing', () => {
        const g = createGame(1, 'hungry')
        until(g, 22)
        run(g, o => o.you.asleep, [{type: 'sleep'}])
        give(g.you, 'fed', 0)
        for (let i = 0; i < 6 * HOUR; i++) if (!step(g).you.asleep) throw new Error('up at ' + hourOf(g))
        run(g, o => o.you.job === 'eat', [], 60)
        const o = opened(1, 'hungry')
        run(o, someoneAsks, [], 1200)
        give(o.you, 'fed', 0)
        for (let i = 0; i < HOUR; i++) step(o)
        expect([o.you.job, asking(o).length]).toEqual(['tend', 1])
        run(o, a => a.you.job === 'eat', answer(o, false))
        run(o, isOpen)
    })

    it('with no food at 0 you go on; as soon as there is some you eat', () => {
        const g = createGame(1, 'hungry')
        g.you.has = {energy: 90}
        for (let i = 0; i < HOUR; i++) step(g)
        expect(g.you.job).toBeUndefined()
        give(g.you, 'apples', 1)
        step(g)
        expect(g.you.job).toBe('eat')
    })

    it('with an energy of 0 you sleep, also in the middle of work', () => {
        const g = createGame(1, 'tired')
        run(g, o => o.bench.work?.step === 1, make)
        give(g.you, 'energy', 0.5)
        run(g, o => o.you.job === 'sleep')
        expect([g.you.routine, !!g.bench.work]).toEqual(['tired', true])
        run(g, o => o.you.asleep)
        run(g, o => !o.you.asleep, [], 300)
        expect(energyOf(g.you)).toBeGreaterThan(95)
    })

    it('what you tap comes first: a routine does not begin a second time', () => {
        const g = createGame(1, 'night', 'tired')
        until(g, 22)
        expect(g.you.job).toBe('sleep')
        step(g, make)
        expect([g.you.job, g.you.routine]).toEqual(['build', undefined])
        run(g, o => !o.you.job)
        expect(onGrass(g)).toBe(1)
        give(g.you, 'energy', 0.01)
        step(g, [{type: 'go', x: 45000, y: 40000}])
        run(g, o => o.you.job === 'sleep')
        expect(g.you.routine).toBe('tired')
        run(g, o => !o.you.path.length, [{type: 'go', x: 26300, y: 30000}])
        expect([g.you.job, g.you.asleep]).toEqual([undefined, false])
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
        for (let seed = 1; seed <= 6; seed++) {
            const g = newGame(seed)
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
            expect(awake, `map ${seed}`).toBe(0)
            expect(bought, `map ${seed}`).toBeGreaterThan(0)
            expect(cash(g.you)).toBe(sold[sold.length - 1] * PRICE - bought * priceOf('apples'))
        }
        expect(Math.min(...sold), sold.join()).toBeGreaterThan(0)
    })
})
