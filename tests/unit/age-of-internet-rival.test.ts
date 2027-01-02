import {describe, expect, it} from 'vitest'
import {amount, BASES, canPlace, count, createGame, DAY, Game, HOMES, isFound, isOnline, lineOf, NETS, NPCS, online, LIST, rankOf, sizeOf, sizeOfFirm, yearOf, YEARS, ResourceId, RESOURCES, ROUTE_OF, sides, step, TICKS, total, within, STAGES} from '../../examples/_age-of-internet/sim'
import {play, think} from '../../examples/_age-of-internet/rival'

describe('Age of Internet: companies', () => {
    const live = (g: Game, days: number) => {
        for (let i = 0; i < days * DAY; i++) play(g)
        return g
    }

    it('both begin the same: a garage, an office, a house for workers, a scrap heap, four workers and the same things', () => {
        const g = createGame(), [a, b] = sides(g)
        expect(sides(g).length).toBe(2)
        for (const k of ['garage', 'office', 'lot'] as const) expect([BASES[1][k].w, BASES[1][k].h]).toEqual([BASES[0][k].w, BASES[0][k].h])
        expect(b.you.has).toEqual(a.you.has)
        expect([a.workers.length, b.workers.length]).toEqual([STAGES.team.workers.length, STAGES.team.workers.length])
        expect(new Set([...a.workers, ...b.workers].map(w => w.id)).size).toBe(2 * STAGES.team.workers.length)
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
        step(g, a.workers.map(w => ({type: 'role', who: w.id})), [{type: 'role', who: b.workers[0].id, role: 'builder'}])
        expect([a.workers.some(w => w.role), b.workers[0].role]).toEqual([false, 'builder'])
        for (let i = 0; i < 40 * TICKS; i++) step(g)
        expect([count(a.places.done, 'computers'), count(b.places.done, 'computers') > had]).toEqual([had, true])
        expect(b.places.heap).toBe(a.places.heap)
        expect(b.tick).toBe(g.tick)
        // not on the land of the other
        expect(canPlace(a, BASES[1].lot.x + 9000, BASES[1].lot.y + 9000)).toBe(false)
    })

    it('the other one plays by itself with the orders that you have too: buys a stand and sells, and nothing is made up', () => {
        const start = createGame(3, 'hard'), g = live(createGame(3, 'hard'), 3), [, b] = sides(g)
        expect([b.stands[0]?.done, b.deals > 1, b.earned > 60]).toEqual([true, true, true])
        for (const k of Object.keys(RESOURCES) as ResourceId[]) expect(Math.abs(total(g, k) - total(start, k) - amount(g.net, k)), k).toBeLessThan(1e-6)
        expect(total(g, 'cash') - g.net.cash!).toBe(total(start, 'cash'))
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
        expect(g.npcs.filter(n => n.doing === 'works').length).toBe(STAGES.team.workers.length)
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

    it('the first at the top of the list has won, and then nobody else can', () => {
        const g = createGame(), [a, b] = sides(g)
        a.age = b.age = 2
        b.since.fill(1)
        b.earned = LIST.needs - 5 * LIST.online
        for (const n of g.npcs) if (n.doing !== 'works') n.has.desktop = 1
        for (let i = 0; i < 2 * TICKS; i++) step(g)
        expect([rankOf(sizeOf(b))! <= LIST.top, b.won, a.won]).toEqual([true, true, undefined])
        a.earned = LIST.needs
        for (let i = 0; i < 2 * TICKS; i++) step(g)
        expect([rankOf(sizeOf(a))! <= LIST.top, a.won]).toEqual([true, undefined])
    })

    it('one list for everybody: cash earned and desktops online count, and those in the city are on it too', () => {
        const at = (size: number) => rankOf(size)
        expect([at(0), at(LIST.from - 1), at(LIST.from), at(LIST.needs - 1)! > LIST.top, at(LIST.needs), at(1e12)]).toEqual([undefined, undefined, LIST.long, true, LIST.top, 1])
        for (let size = LIST.from; size < 3 * LIST.needs; size += 40) expect(at(size + 40)!).toBeLessThanOrEqual(at(size)!)
        const g = createGame(), n = g.npcs.find(o => NPCS[o.id].firm !== undefined)!, was = sizeOfFirm(g, n)
        g.earned = 500
        expect(sizeOf(g)).toBe(500)
        // a desktop makes both of them bigger: who has it, and who it is online with
        n.has.desktop = 1
        g.since[ROUTE_OF[n.id]] = 1
        expect([sizeOf(g), sizeOfFirm(g, n) - was]).toEqual([500 + LIST.online, LIST.desktops])
        // nobody in the city is out of reach
        for (const o of g.npcs) if (NPCS[o.id].firm !== undefined) {
            o.has.desktop = NPCS[o.id].wants
            expect(sizeOfFirm(g, o), o.name).toBeLessThan(LIST.needs)
        }
    })

    it('the years go on with the days', () => {
        const g = createGame()
        expect(yearOf(g)).toBe(YEARS.first)
        g.tick += DAY
        expect(yearOf(g)).toBe(YEARS.first + YEARS.each)
    })
})
