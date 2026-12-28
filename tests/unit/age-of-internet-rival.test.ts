import {describe, expect, it} from 'vitest'
import {amount, BASES, BETTER, betterNow, can, count, createGame, DAY, Game, HOMES, hired, isFound, isOnline, lineOf, NETS, NPCS, online, ONLINE, ResourceId, RESOURCES, ROUTE_OF, sides, step, TICKS, total, within, WORKERS} from '../../examples/_age-of-internet/sim'
import {play, think} from '../../examples/_age-of-internet/rival'

describe('Age of Internet: companies', () => {
    const live = (g: Game, days: number) => {
        for (let i = 0; i < days * DAY; i++) {
            g.net.fed = amount(g.net, 'fed') + 80 - amount(g.you.has, 'fed')
            g.you.has.fed = 80
            play(g)
        }
        return g
    }

    it('both begin the same: a garage, an office, a house for workers, a scrap heap, four workers and the same things', () => {
        const g = createGame(), [a, b] = sides(g)
        expect(sides(g).length).toBe(2)
        for (const k of ['garage', 'office', 'lot'] as const) expect([BASES[1][k].w, BASES[1][k].h]).toEqual([BASES[0][k].w, BASES[0][k].h])
        expect(b.you.has).toEqual(a.you.has)
        expect([hired(a).length, hired(b).length]).toEqual([WORKERS.start.length, WORKERS.start.length])
        expect(new Set([...a.workers, ...b.workers].map(w => w.id)).size).toBe(2 * WORKERS.start.length)
        // nobody else lives on their land, and they do not see each other
        HOMES.forEach((h, i) => NPCS[i].building !== 'quarters' && BASES.forEach(o => expect(within(h.house, o.lot)).toBe(false)))
        expect([isFound(a, BASES[1].garage), isFound(b, BASES[0].garage)]).toEqual([false, false])
        // the way for cables is not much longer for one of them
        const long = NETS.map(n => n.routes.reduce((s, o) => s + o.wires.length, 0))
        expect(Math.max(...long) / Math.min(...long)).toBeLessThan(1.35)
    })

    it('what one does is only theirs, and what is on the field is for both', () => {
        const g = createGame(), [a, b] = sides(g)
        // yours do nothing, and one of theirs builds
        const had = count(a.places.done, 'computers')
        step(g, a.workers.map(w => ({type: 'task', who: w.id})), [{type: 'task', who: b.workers[0].id, job: 'build'}])
        expect([a.workers.some(w => w.task), b.workers[0].task?.job]).toEqual([false, 'build'])
        for (let i = 0; i < 40 * TICKS; i++) step(g)
        expect([count(a.places.done, 'computers'), count(b.places.done, 'computers') > had]).toEqual([had, true])
        expect(b.places.heap).toBe(a.places.heap)
        expect(b.tick).toBe(g.tick)
        // not on the land of the other
        expect(can(a, {type: 'stand', x: BASES[1].lot.x + 9000, y: BASES[1].lot.y + 9000})).toBe(false)
    })

    it('the other one plays by itself with the orders that you have too: finds people, builds a stand and sells, and nothing is made up', () => {
        const start = createGame(3, 'hard'), g = live(createGame(3, 'hard'), 3), [, b] = sides(g)
        expect([b.stand?.open, b.deals > 1, b.earned > 60]).toEqual([true, true, true])
        for (const k of Object.keys(RESOURCES) as ResourceId[]) if (k !== 'fed') expect(Math.abs(total(g, k) - total(start, k) - amount(g.net, k)), k).toBeLessThan(1e-6)
        expect(total(g, 'cash')).toBe(total(start, 'cash'))
    }, 40000)

    it('a saved game goes on in the same way: it remembers nothing outside of the game', () => {
        const g = live(createGame(5, 'normal'), 0.4), copy: Game = structuredClone({...g})
        for (let i = 0; i < 0.4 * DAY; i++) {
            play(g)
            play(copy)
        }
        const [, a] = sides(g), [, b] = sides(copy)
        expect([copy.seed, b.you.x, b.you.y, b.earned]).toEqual([g.seed, a.you.x, a.you.y, a.earned])
        expect(b.places).toEqual(a.places)
    }, 40000)

    it('without another company its garage is empty, and those who worked there look for something else', () => {
        const g = createGame(1, 'alone')
        for (let i = 0; i < TICKS; i++) play(g)
        const [, b] = sides(g)
        expect([b.over, b.workers.length, think(b)]).toEqual([true, 0, []])
        expect(g.npcs.filter(n => n.doing === 'works').length).toBe(WORKERS.start.length)
    })

    it('improvements are for all who work there, cost cash that goes to the people, and can be had once', () => {
        const g = createGame(), cash = total(g, 'cash')
        g.you.has.cash = 200
        const [w] = hired(g)
        const walk = () => {
            Object.assign(w, {x: 40000, y: 36000, path: [{x: 70000, y: 36000}], job: undefined, todo: [], task: undefined})
            step(g)
            return w.x - 40000
        }
        const slow = walk()
        expect(betterNow(g)).toEqual(BETTER.filter(k => !RESOURCES[k].from))
        step(g, [{type: 'improve', what: 'shoes'}])
        for (let i = 0; i < 20 * TICKS && !g.you.has.shoes; i++) step(g)
        expect([g.you.has.shoes, g.you.has.cash, betterNow(g).includes('shoes'), can(g, {type: 'improve', what: 'shoes'})]).toEqual([1, 200 - RESOURCES.shoes.price!, false, false])
        expect(total(g, 'cash')).toBe(cash)
        expect(walk()).toBeCloseTo(slow * 1.25, -1)
        // not before its age
        expect(can(g, {type: 'improve', what: 'bikes'})).toBe(false)
    })

    it('with two cables in a house people take who was first, or whose cable is better', () => {
        const g = createGame(), [a, b] = sides(g), n = g.npcs.find(o => ROUTE_OF[o.id] >= 0)!, route = ROUTE_OF[n.id]
        n.has.desktop = 1
        expect(lineOf(g, route)).toBe(-1)
        b.since[route] = 10
        a.since[route] = 20
        expect([lineOf(g, route), isOnline(a, n), isOnline(b, n)]).toEqual([1, false, true])
        a.you.has.fastCable = 1
        expect([lineOf(g, route), online(a), online(b)]).toEqual([0, 1, 0])
    })

    it('the first with enough people online has won, and then nobody else can', () => {
        const g = createGame(), [a, b] = sides(g)
        a.age = b.age = 2
        b.since.fill(1)
        for (const n of g.npcs) if (n.doing !== 'works') n.has.desktop = 1
        for (let i = 0; i < 2 * TICKS; i++) step(g)
        expect([online(b) >= ONLINE.wins, b.won, a.won]).toEqual([true, true, undefined])
        a.since.fill(0)
        for (let i = 0; i < 2 * TICKS; i++) step(g)
        expect([online(a) >= ONLINE.wins, a.won]).toEqual([true, undefined])
    })
})
