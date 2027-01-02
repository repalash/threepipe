import {describe, expect, it, vi} from 'vitest'

// a small field: the big one is in age-of-internet-field.test.ts
vi.mock('../../examples/_age-of-internet/data', async(load) => (await import('./age-of-internet-small')).small(await load()))
import {
    AGES, amount, STUFF, BETTER, LIST, canPlace, costOf, count, craftOf, createGame, DAY, Doer, energyOf, fedOf, FIELD, findPath, FLOWS, Game, GameEvent, GARAGE, GARDENS, goodsOf, GOODS, HOMES, HOUR, hourOf, inStock, isLow, isOpen, isOutdated, NPCS, OFFICE, online, ONLINE, onPath, onStands, Order, OUT, owns, packs, Person, PLACES,
    priceOf, ResourceId, RESOURCES, RoleId, ROUTE_OF, ROUTES, step, TABLE, TABLES, team, TICKS, tieOf, total, UP, waitsFor, waresOf, whyNot, WIRES, wishOf, within, Worker, SIZES, workSpeed,
} from '../../examples/_age-of-internet/sim'

const PRICE = priceOf('computers'), HERE = {x: 28000, y: 29500}, THERE = {x: 48000, y: 50000}
/** So much of each kind is in the office */
const stock = (g: Game) => STUFF.map(k => count(g.places[k], k))
const cash = (p: Person) => amount(p.has, 'money'), food = (p: Person) => amount(p.has, 'food'), give = (p: Person, what: ResourceId, n: number) => p.has[what] = n
/** Cash from nowhere, that is counted */
const earn = (g: Game, n: number) => {
    give(g.you, 'cash', cash(g.you) + n)
    g.net.cash = amount(g.net, 'cash') + n
}
/** Of every resource there is what there was, and what was made or brought, less what was used up or taken away */
const lost = (g: Game, start: Game) => (Object.keys(RESOURCES) as ResourceId[]).filter(k => Math.abs(total(g, k) - total(start, k) - amount(g.net, k)) > 1e-6 || total(g, k) < 0)
/** Runs until `stop` says so, and gives all that happened */
function run(g: Game, stop: (g: Game) => boolean, orders: Order[] = [], days = 6) {
    const events: GameEvent[] = []
    for (let i = 0; i < days * DAY; i++) {
        step(g, i ? [] : orders)
        events.push(...g.events)
        if (stop(g)) return events
    }
    throw new Error('It never happened: ' + JSON.stringify({...g, seen: 0}))
}
const live = (g: Game, hours: number, orders: Order[] = []) => {
    const events: GameEvent[] = []
    for (let i = 0; i < hours * HOUR; i++) events.push(...step(g, i ? [] : orders).events)
    return events
}
const be = (role?: RoleId, who?: Doer): Order => ({type: 'role', role, ...who && 'id' in who ? {who: (who as Worker).id} : {}})
/** With so many workers, all there and with these roles */
function withWorkers(roles: RoleId[], more = 0): Game {
    const g = createGame()
    // nobody spends what the first stand costs on people
    earn(g, roles.length * GOODS.worker.price + more + GOODS.stand.price)
    for (const role of roles) step(g, [{type: 'buy', what: 'worker', role}])
    earn(g, -GOODS.stand.price)
    run(g, o => !o.hires.length)
    // a seller without a stand waits before it
    run(g, o => o.workers.every(w => within(w, OFFICE, 3000)))
    return g
}
/** An open stand of yours, with so many computers on it */
function opened(n = 1): Game {
    const g = createGame()
    g.places.done.fill('computer', 0, n)
    g.net.computer = n
    earn(g, GOODS.stand.price)
    run(g, o => isOpen(o, 0), [{type: 'buy', what: 'stand', ...HERE}, be('seller')])
    return g
}

/** Hires so many, and waits until they have come */
const hire = (g: Game, n = 1) => {
    for (let i = 0; i < n; i++) step(g, [{type: 'buy', what: 'worker'}])
    while (g.hires.length) step(g)
}

describe('Age of Internet: from a piece of scrap to cash', () => {
    it('a collector brings scrap from the scrap heap, a few at a time, until there is enough of each kind', () => {
        const g = createGame(), {room} = PLACES.metal
        for (const k of STUFF) {
            g.places[k].fill(undefined)
            g.net[k] = -3
        }
        run(g, o => stock(o).every(n => n === room), [be('collector')])
        live(g, 1)
        expect([stock(g), g.today.got]).toEqual([[room, room, room], 3 * room])
        expect(waitsFor(g, g.you)).toContain('full of metal, wires and chips')
        expect(lost(g, createGame())).toEqual([])
    })

    it('a builder makes a computer from one of each, step by step, and puts them with the others', () => {
        const g = createGame()
        run(g, o => !!o.tables[0].work, [be('builder')])
        expect([stock(g), g.tables[0].work!.flow]).toEqual([[2, 2, 2], 'build'])
        expect(run(g, o => inStock(o) === 1)).toContain('made')
        run(g, o => inStock(o) === 3)
        // on the same day: nobody keeps the last one in their hands
        expect(g.tick).toBeLessThan(5 * HOUR)
        live(g, 1)
        // no more scrap: then they wait, and one can read why
        expect([stock(g), inStock(g), g.you.job, g.today.made]).toEqual([[0, 0, 0], 3, 'stuck', {computer: 3}])
        expect(lost(g, createGame())).toEqual([])
        g.places.done.fill(undefined)
        g.places.metal[0] = 'metal'
        expect(waitsFor(g, g.you)).toContain('not enough wires and chips')
        g.places.wires[0] = 'wires'
        g.places.chips[0] = 'chips'
        run(g, o => inStock(o) === 1)
    })

    it('a seller puts up the stand, brings all that fits on it at once, and sells there until all is gone', () => {
        const g = createGame()
        g.places.done.fill('computer', 0, 3)
        g.net.computer = 3
        earn(g, GOODS.stand.price)
        expect(cash(step(g, [be('seller'), {type: 'buy', what: 'stand', ...HERE}]).you)).toBe(0)
        const did: string[] = []
        run(g, o => {
            if (o.you.job && did[did.length - 1] !== o.you.job) did.push(o.you.job)
            return isOpen(o, 0)
        })
        expect([did, onStands(g), inStock(g)]).toEqual([['raise', 'stock', 'tend'], 3, 0])
        const events = run(g, o => !onStands(o), [], 12)
        // each of them was bought by somebody who had the cash, and is at their home now
        expect([events.filter(e => e === 'sold').length, cash(g.you), g.deals, g.earned]).toEqual([3, 3 * PRICE, 3, 3 * PRICE])
        run(g, o => o.npcs.filter(n => owns(n, 'computers')).length === 3)
        expect(waitsFor(g, g.you)).toContain('no computers to sell')
        expect(lost(g, createGame())).toEqual([])
    }, 20000)

    it('nobody can buy anything while nobody sells there', () => {
        const g = opened()
        run(g, o => o.npcs.some(n => n.doing === 'comes'), [], 8)
        run(g, () => g.npcs.every(n => !['comes', 'looks', 'pays'].includes(n.doing)), [be()])
        expect([isOpen(g, 0), g.deals]).toEqual([false, 0])
        live(g, 24)
        expect([g.deals, onStands(g)]).toEqual([0, 1])
        run(g, o => o.deals === 1, [be('seller')], 12)
    }, 20000)

    it('another role at any moment: nothing gets lost or doubled, whatever they had in their hands', () => {
        const start = createGame()
        for (let after = 5; after < 14 * TICKS; after += 23) for (const [a, b] of [['collector', 'builder'], ['builder', 'collector'], ['seller', 'builder']] as RoleId[][]) {
            const g = createGame()
            g.places.metal[0] = undefined
            g.net.metal = -1
            g.stands = [{...HERE, done: true, level: 0, shelf: Array.from({length: SIZES.stand[0].shelves}, () => undefined)}]
            g.places.done[0] = 'computer'
            g.net.computer = 1
            step(g, [be(a as RoleId)])
            for (let i = 0; i < after; i++) step(g)
            step(g, [be(b as RoleId)])
            for (let i = 0; i < 40 * TICKS; i++) step(g)
            expect(lost(g, start), `${a}, ${b} after ${after}`).toEqual([])
            if (b === 'builder') expect(g.today.made.computer ?? 0, `${a} after ${after}`).toBeGreaterThan(0)
        }
    }, 20000)

    it('who is sent somewhere goes there and then on with their role; without one they stay', () => {
        const g = createGame()
        step(g, [{type: 'go', ...THERE}])
        run(g, o => !o.you.path.length)
        const {x, y} = g.you
        live(g, 1)
        expect([g.you.x, g.you.y, Math.hypot(x - THERE.x, y - THERE.y) < 3000]).toEqual([x, y, true])
        step(g, [be('builder')])
        live(g, 0.3)
        step(g, [{type: 'go', ...THERE}])
        expect([g.you.job, g.you.role]).toEqual([undefined, 'builder'])
        run(g, o => inStock(o) === 1)
    })

    it('in the evening all go home, whatever they are at, and in the morning they go on', () => {
        const g = withWorkers(['collector', 'builder'])
        step(g, [be('builder')])
        const away = () => team(g).map(u => u.away)
        run(g, () => away().every(Boolean))
        expect(hourOf(g)).toBeGreaterThan(18)
        expect(hourOf(g)).toBeLessThan(20)
        run(g, () => away().every(a => !a))
        expect(hourOf(g)).toBe(UP)
        live(g, 2)
        expect(team(g).every(u => u.role)).toBe(true)
        // nobody gets hungry or tired in a company: that is not what this game is about
        expect(team(g).map(u => [fedOf(u), energyOf(u)])).toEqual(team(g).map(() => [100, 100]))
    })

    it('nobody walks through a wall, and one can be sent anywhere: into a wall, or off the field, means the nearest place there is', () => {
        const g = createGame(), solid = [GARAGE, ...TABLES.slice(0, SIZES.office[1].tables).map(t => ({x: t.x - TABLE.w / 2, y: t.y - TABLE.h / 2, w: TABLE.w, h: TABLE.h}))]
        step(g, [be('builder')])
        for (let i = 0; i < 6 * HOUR; i++) {
            const {x, y} = step(g).you
            if (solid.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)) throw new Error(`at ${x}, ${y}`)
        }
        for (let y = FIELD.y - 4000; y <= FIELD.y + FIELD.h + 4000; y += 5000) for (let x = FIELD.x - 4000; x <= FIELD.x + FIELD.w + 4000; x += 5000) {
            const way = findPath(g, g.you, {x, y}), end = way[way.length - 1]
            expect(end.x > FIELD.x && end.y > FIELD.y && end.x < FIELD.x + FIELD.w && end.y < FIELD.y + FIELD.h, `${x}, ${y}`).toBe(true)
        }
    })
})

describe('Age of Internet: what you can buy', () => {
    it('a worker is somebody without work: they come to a table of their own, and wait for a role', () => {
        const g = createGame(), {price} = GOODS.worker
        expect([whyNot(g, 'worker').includes('cash'), step(g, [{type: 'buy', what: 'worker'}]).events]).toEqual([true, ['empty']])
        // what the first stand costs is never spent on anything else: without one no cash comes in
        const first = GOODS.stand.price
        earn(g, price)
        expect([whyNot(g, 'worker').includes('stand first'), step(g, [{type: 'buy', what: 'worker'}]).events]).toEqual([true, ['empty']])
        earn(g, first + price)
        const all = total(g, 'cash')
        expect(step(g, [{type: 'buy', what: 'worker'}]).events).toContain('hires')
        while (!g.workers.length) step(g)
        const [w] = g.workers
        expect([g.workers.length, craftOf(g.npcs[w.id]), g.npcs[w.id].doing, cash(g.you), w.role]).toEqual([1, undefined, 'works', first + price, undefined])
        // what you pay goes to the people around you
        expect(total(g, 'cash')).toBe(all)
        run(g, () => within(w, OFFICE) && !w.job)
        live(g, 1)
        expect(w.job).toBeUndefined()
        step(g, [be('builder', w)])
        run(g, o => inStock(o) === 1)
        hire(g)
        expect(g.workers[1].table).not.toBe(w.table)
    })

    it('there are as many workers as tables: neighbours without work first, then people who move there for it', () => {
        const g = createGame(), jobless = NPCS.filter(n => !n.craft).length, {tables} = SIZES.office[1]
        earn(g, 2000)
        hire(g, 9)
        expect([g.workers.length, g.workers.filter(w => w.id < NPCS.length).length]).toEqual([tables - 1, jobless])
        expect(new Set(g.workers.map(w => w.name)).size).toBe(tables - 1)
        expect(whyNot(g, 'worker')).toContain('needs a table')
        // a bigger office has more of them
        step(g, [{type: 'buy', what: 'office', at: 0}])
        hire(g, 9)
        expect(g.workers.length).toBe(SIZES.office[2].tables - 1)
        expect(lost(g, createGame())).toEqual([])
        expect(new Set(g.workers.map(w => w.table)).size).toBe(g.workers.length)
    })

    it('several at work are faster than one, and nothing gets lost or doubled', () => {
        const made = (roles: RoleId[], you?: RoleId) => {
            const g = withWorkers(roles)
            step(g, [be(you)])
            g.today.made = {}
            g.places.done.fill(undefined)
            g.net.computer = -total(createGame(), 'computer')
            for (let i = 0; i < 5 * HOUR; i++) {
                step(g)
                // somebody takes them away
                g.places.done.forEach((k, n) => {
                    if (!k) return
                    g.places.done[n] = undefined
                    g.net.computer!--
                })
            }
            expect(lost(g, createGame())).toEqual([])
            return g.today.made.computer!
        }
        const [one, two] = [made(['collector', 'builder']), made(['collector', 'collector', 'builder'], 'builder')]
        expect(two).toBeGreaterThan(one * 1.4)
    })

    it('a stand can be anywhere but on or before something, and there can be several, each with a seller of its own', () => {
        const g = withWorkers(['seller', 'seller', 'seller'], 3 * GOODS.stand.price)
        for (const p of [GARAGE, ...HOMES.map(h => h.house)]) expect(canPlace(g, p.x + 400, p.y + 400)).toBe(false)
        for (const p of [OUT[0], {x: FIELD.x + 1000, y: 100}]) expect(canPlace(g, p.x, p.y)).toBe(false)
        expect(step(g, [{type: 'buy', what: 'stand', ...OUT[0]}]).events).toContain('empty')
        expect(waitsFor(g, g.workers[0])).toContain('Buy one')
        step(g, [{type: 'buy', what: 'stand', ...HERE}])
        // not on the first one
        expect([canPlace(g, HERE.x + 1000, HERE.y), g.stands.length]).toEqual([false, 1])
        const spots = Array.from({length: 1600}, (_, i) => ({x: FIELD.x + i % 40 * 2000, y: FIELD.y + Math.floor(i / 40) * 2000})).filter(p => canPlace(g, p.x, p.y))
        step(g, [{type: 'buy', what: 'stand', ...spots[0]}])
        run(g, o => o.stands.every(s => s.done))
        const at = g.workers.map(w => w.at)
        expect([g.stands.length, at.filter(i => i !== undefined).sort(), at.filter(i => i === undefined).length]).toEqual([2, [0, 1], 1])
        expect(waitsFor(g, g.workers[at.indexOf(undefined)])).toContain('another stand')
        // who becomes something else leaves the stand to the other
        step(g, [be('builder', g.workers[0])])
        live(g, 0.1)
        expect(g.workers.slice(1).map(w => w.at).sort()).toEqual([0, 1])
        g.places.done.fill('computer')
        run(g, o => o.stands.every((_, i) => isOpen(o, i)))
    })

    it('improvements help everybody there, are there at once, and can be had once', () => {
        const g = createGame()
        earn(g, 1000)
        const all = total(g, 'cash'), speed = () => {
            Object.assign(g.you, {x: 24000, y: 47000, path: [{x: 60000, y: 47000}], job: undefined})
            step(g)
            return g.you.x - 24000
        }
        const slow = speed()
        expect(step(g, [{type: 'buy', what: 'shoes'}]).events).toContain('better')
        expect([owns(g.you, 'shoes'), cash(g.you), goodsOf(g).includes('shoes'), whyNot(g, 'shoes') !== '']).toEqual([true, 1000 - RESOURCES.shoes.price!, false, true])
        expect(speed()).toBeCloseTo(slow * 1.25, -1)
        // some come with an age
        expect(goodsOf(g).filter(k => (BETTER as string[]).includes(k))).toEqual(BETTER.filter(k => !RESOURCES[k].from && k !== 'shoes'))
        expect(step(g, [{type: 'buy', what: 'bikes'}]).events).toContain('empty')
        expect(total(g, 'cash')).toBe(all)
    })

    it('in the next age builders make desktops with two chips, and what nobody wants any more is taken apart: its chips are used again', () => {
        const g = createGame(), [n] = g.npcs
        expect(wishOf(g, n)!.what).toBe('computers')
        g.places.done[0] = 'computer'
        g.net.computer = 1
        earn(g, AGES[1].costs.cash! + GOODS.stand.price)
        g.places.chips.fill(undefined, 1)
        g.net.chips = -2
        expect(step(g, [{type: 'buy', what: 'age'}, be('builder')]).events).toContain('age')
        expect([g.age, cash(g.you), costOf(g, 'age'), wishOf(g, n)!.what, isOutdated(g, 'computer')]).toEqual([1, GOODS.stand.price, AGES[2].costs.cash, 'desktops', true])
        run(g, o => count(o.places.done, 'desktop') === 1)
        expect([count(g.places.done, 'computer'), stock(g), g.today.made]).toEqual([0, [2, 2, 0], {desktop: 1}])
        expect(lost(g, createGame())).toEqual([])
        // whoever has an old one wants the new one, and is faster with it
        give(n, 'computer', 1)
        const speed = workSpeed(n)
        give(n, 'desktop', 1)
        expect([wishOf(g, n), workSpeed(n) > speed]).toEqual([undefined, true])
    })
})

describe('Age of Internet: the neighbours', () => {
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
    }, 30000)

    it('people make things and buy them from each other: the cash goes round, and with computers more is made', () => {
        const made = (has: boolean) => {
            const g = createGame(3), all = total(g, 'cash'), sold = g.npcs.map(() => 0)
            if (has) for (const n of g.npcs) give(n, 'computer', 1)
            for (let i = 0; i < 8 * DAY; i++) {
                for (const o of step(g).sales) sold[o.by] += o.cash
                // no more is begun when there is enough, but some is made two at a time
                if (g.npcs.some(n => craftOf(n) && packs(n, waresOf(n)) >= FLOWS[craftOf(n)!].most! + Math.max(1, FLOWS[craftOf(n)!].gives[waresOf(n)]!))) throw new Error('after ' + i)
            }
            // what people get from elsewhere is written down
            expect(total(g, 'cash') - amount(g.net, 'cash')).toBe(all)
            // who makes nothing sells nothing, and of the others at most one finds no buyer
            g.npcs.forEach((n, i) => craftOf(n) || expect(sold[i], n.name).toBe(0))
            expect(g.npcs.filter((n, i) => craftOf(n) && !sold[i]).length).toBeLessThan(2)
            return sold.reduce((a, b) => a + b)
        }
        expect(made(true)).toBeGreaterThan(made(false))
    }, 30000)

    it('who has a computer buys from the neighbours too, and carries it home', () => {
        const g = createGame(3), carried = new Set<string>()
        for (const n of g.npcs) give(n, 'computer', 1)
        for (let i = 0; i < 600 * TICKS; i++) for (const n of step(g).npcs) if (n.holds) carried.add(n.holds.what)
        expect(carried.size).toBeGreaterThan(1)
    })

    it('who has too little cash says so, and comes back when they have it', () => {
        const g = opened(3), {npcs} = g
        for (const n of npcs) {
            g.net.cash! -= cash(n)
            delete n.has.cash
        }
        run(g, o => o.npcs.some(n => n.doing === 'thinks'), [], 8)
        const n = npcs.find(o => o.doing === 'thinks')!
        expect(tieOf(g, n).knows).toBe(true)
        run(g, () => n.doing !== 'thinks')
        give(n, 'cash', 200)
        run(g, () => owns(n, 'computers'), [], 6)
    }, 30000)

    it('word gets around: who lives near an open stand knows of it, your people tell who they meet, and a building hears of what is bought there', () => {
        const g = opened(3), knows = () => g.npcs.filter(n => tieOf(g, n).knows)
        expect(knows().length).toBeGreaterThan(0)
        run(g, o => o.npcs.some(n => owns(n, 'computers')), [], 12)
        const n = g.npcs.find(o => owns(o, 'computers'))!, same = g.npcs.filter(o => NPCS[o.id].house.col === NPCS[n.id].house.col && NPCS[o.id].house.row === NPCS[n.id].house.row && !owns(o, 'computers'))
        expect(same.every(o => tieOf(g, o).knows)).toBe(true)
        // you walk past somebody
        const o = createGame(), who = o.npcs.find(p => p.doing === 'home')!
        o.stands = [{...THERE, done: true, level: 0, shelf: []}]
        expect(tieOf(o, who).knows).toBe(false)
        step(o, [{type: 'go', x: HOMES[who.id].house.x, y: HOMES[who.id].house.y + HOMES[who.id].house.h + 3000}])
        run(o, () => tieOf(o, who).knows, [], 1)
    }, 30000)

    it('a company with several desktops: one breaks after the other, not all of them at once', () => {
        const g = opened(), n = g.npcs.find(o => !NPCS[o.id].craft)!, days = RESOURCES.desktop.days!
        g.age = 1
        n.has.desktop = 5
        g.net.desktop = 5
        n.since = g.tick
        const left = Array.from({length: 4}, () => {
            live(g, 24)
            return n.has.desktop ?? 0
        })
        // about one a day of five that last five days
        expect(days).toBe(5)
        expect(left.every((k, i) => k <= 5 && k >= 5 - (i + 1) && (!i || k >= left[i - 1] - 1)), left.join()).toBe(true)
        expect(left[3]).toBeLessThan(4)
    }, 30000)

    it('a computer is broken after some days: it goes to the scrap heap, and they want a new one', () => {
        const g = opened(), days = RESOURCES.computer.days!
        run(g, o => o.npcs.some(n => owns(n, 'computers')), [], 12)
        g.places.heap.fill(undefined, 0, 9)
        const n = g.npcs.find(o => owns(o, 'computers'))!, was = count(g.places.heap)
        step(g, [be()])
        live(g, (days - 1) * 24)
        expect([owns(n, 'computers'), count(g.places.heap), wishOf(g, n)]).toEqual([true, was, undefined])
        live(g, 3 * 24)
        expect([owns(n, 'computers'), count(g.places.heap), wishOf(g, n)?.what]).toEqual([false, was + 1, 'computers'])
    }, 30000)
})

describe('Age of Internet: the network', () => {
    const network = () => {
        const g = createGame()
        g.age = 2
        return g
    }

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

    it('a cable layer makes cable from wires and connects one home after the other, the nearest first', () => {
        const g = network(), all = () => ROUTES.flatMap((_, i) => g.since[i] === undefined ? [] : [i])
        // not before that age
        g.age = 1
        step(g, [be('layer')])
        expect(g.you.role).toBeUndefined()
        g.age = 2
        step(g, [be('layer')])
        for (let i = 0; i < 12 * DAY && !all().length; i++) {
            step(g)
            const free = g.places.wires.slice(0, PLACES.wires.room).indexOf(undefined)
            if (free < 0) continue
            g.places.wires[free] = 'wires'
            g.net.wires = amount(g.net, 'wires') + 1
        }
        const [first] = all(), used = g.wires.filter(Boolean).length
        expect(ROUTES[first].wires.length).toBe(Math.min(...ROUTES.map(o => o.wires.length)))
        expect(used).toBeGreaterThanOrEqual(ROUTES[first].wires.length)
        expect(lost(g, createGame())).toEqual([])
        // who has a desktop there is online, and pays every morning
        step(g, [be()])
        expect(online(g)).toBe(0)
        const who = g.npcs.filter(n => ROUTE_OF[n.id] === first)
        for (const n of who) Object.assign(n.has, {desktop: 1, cash: 50})
        const other = g.npcs.find(n => !who.includes(n))!
        give(other, 'desktop', 1)
        expect(online(g)).toBe(who.length)
        const had = cash(g.you), events = run(g, o => hourOf(o) === ONLINE.at)
        expect([events.includes('bill'), g.bill, cash(g.you) - had]).toEqual([true, who.length * ONLINE.pays, who.length * ONLINE.pays])
    }, 30000)

    it('at the top of the list you have won, once, and can go on', () => {
        const g = network(), some = () => Array.from({length: 3 * TICKS}, () => [...step(g).events]).flat()
        g.since.fill(0)
        g.earned = LIST.needs - 3 * LIST.online
        for (const n of g.npcs.slice(0, 2)) n.has.desktop = 1
        expect(some()).not.toContain('won')
        for (const n of g.npcs) n.has.desktop = 1
        expect(some()).toContain('won')
        expect(some()).not.toContain('won')
        expect(g.over).toBeFalsy()
    })
})
