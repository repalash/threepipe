import {describe, expect, it} from 'vitest'
import {amount, canPlace, count, createGame, DATA, DAY, FLOWS, Game, GOODS, hourOf, LIST, MEADOWS, online, ROUTE_OF, NETS, serversOf, sides, SIZES, sizeOf, stockOf, total, usersOf, waitsFor, whyNot, renewed, team, goodsOf} from '../../examples/_age-of-internet/sim'
import {play} from '../../examples/_age-of-internet/rival'

/** A company in the Search Age, with cash and material, and everybody in the area online with it */
function later(level: 'alone' | 'normal' = 'alone'): Game {
    const g = createGame(3, level)
    g.seen.fill(true)
    for (const c of sides(g)) {
        c.age = 3
        c.you.has.cash = 9000
        c.places.metal.fill('metal', 0, 12)
        c.places.chips.fill('chips', 0, 12)
    }
    g.wires.fill(true)
    NETS[0].routes.forEach((_, i) => g.since[i] = 0)
    for (const n of g.npcs) if (ROUTE_OF[n.id] >= 0 && n.doing !== 'works') n.has.desktop = 1
    return g
}
const hallAt = (g: Game) => MEADOWS.find(p => canPlace(g, p.x, p.y, 'hall'))!
const until = (g: Game, ok: () => boolean, days = 1) => {
    for (let i = 0; i < DAY * days && !ok(); i++) play(g)
    expect(ok()).toBe(true)
}

describe('Age of Internet: the Search Age', () => {
    it('a hall is bought once and in its age only, and a builder who works for it makes servers from chips, metal and data', () => {
        const g = later(), at = hallAt(g), was = {chips: total(g, 'chips'), metal: total(g, 'metal'), cash: total(g, 'cash')}
        g.age = 2
        expect(goodsOf(g)).not.toContain('hall')
        g.age = 3
        play(g, [{type: 'buy', what: 'hall', ...at}])
        expect([g.halls.length, goodsOf(g).includes('hall'), g.halls[0].racks.length]).toEqual([1, false, SIZES.hall[0].racks])
        // the cash goes to the people around, and the material is used up
        expect([total(g, 'cash'), was.chips - total(g, 'chips'), was.metal - total(g, 'metal')]).toEqual([was.cash, GOODS.hall.takes!.chips, GOODS.hall.takes!.metal])
        // without data they make desktops in the meantime, and leave enough for the next server
        g.places.metal.fill('metal', 0, 12)
        g.places.chips.fill('chips', 0, 12)
        g.places.wires.fill('wires', 0, 12)
        const [, w] = g.workers
        for (const o of g.workers) if (o !== w) play(g, [{type: 'role', who: o.id}])
        play(g, [{type: 'role', role: 'builder', who: w.id, at: 0}])
        g.data = 0
        until(g, () => w.job === 'desktop')
        for (let i = 0; i < 1500; i++) {
            g.data = 0
            play(g)
            expect(total(g, 'chips') && stockOf(g, 'chips')).toBeGreaterThanOrEqual(FLOWS.server.takes.chips!)
        }
        expect(waitsFor(g, w)).toContain('data')
        // with it a server, and it is used up when the work begins
        g.data = DATA.server + 5
        until(g, () => g.tables[w.table].work?.flow === 'server')
        expect(g.data % DATA.server).toBeLessThan(DATA.server)
        until(g, () => serversOf(g) === 1)
        expect(count(g.halls[0].racks, 'server')).toBe(1)
        expect(w.holds).toBeUndefined()
    })

    it('who has no hall to work for makes no servers, and a full hall takes no more', () => {
        const g = later(), at = hallAt(g), [, a] = g.workers
        g.data = 9999
        play(g, [{type: 'buy', what: 'hall', ...at}])
        play(g, [{type: 'role', role: 'builder', who: a.id}])
        for (let i = 0; i < DAY / 4; i++) play(g)
        expect(serversOf(g)).toBe(0)
        g.halls[0].racks.fill('server')
        play(g, [{type: 'role', role: 'builder', who: a.id, at: 0}])
        for (let i = 0; i < DAY / 8; i++) {
            play(g)
            expect(team(g).some(u => u.job === 'server')).toBe(false)
        }
        // made bigger there is room again, and what is there stays
        expect(whyNot(g, 'hall', 0)).toBe('')
        g.places.metal.fill('metal', 0, 12)
        play(g, [{type: 'buy', what: 'hall', at: 0}])
        expect([g.halls[0].level, g.halls[0].racks.length, serversOf(g)]).toEqual([1, SIZES.hall[1].racks, SIZES.hall[0].racks])
        expect(waitsFor(g, a)).toBeTypeOf('string')
    })

    it('who is online leaves data, people search where there are servers, and every morning somebody pays for it', () => {
        const g = later(), at = hallAt(g)
        play(g, [{type: 'buy', what: 'hall', ...at}])
        const before = online(g)
        expect([before > 20, usersOf(g)]).toEqual([true, 0])
        until(g, () => g.data > 0)
        expect(g.data).toBe(online(g))
        g.halls[0].racks.fill('server', 0, 4)
        until(g, () => hourOf(g) > 18.5)
        // a day later all of them have looked at it
        until(g, () => hourOf(g) < 8)
        until(g, () => hourOf(g) > 18.5)
        expect(usersOf(g)).toBeGreaterThan(before * 0.7)
        expect(sizeOf(g)).toBe(g.earned + LIST.online * online(g) + LIST.users * usersOf(g))
        const cash = () => amount(g.you.has, 'money')
        until(g, () => hourOf(g) < 8)
        let had = 0, users = 0
        while (hourOf(g) !== 8) {
            had = cash()
            users = usersOf(g)
            play(g)
        }
        expect(g.ads).toBe(DATA.ads * users)
        expect(cash() - had).toBeGreaterThanOrEqual(g.ads!)
    }, 30000)

    it('the better search machine gets more of them, also those with the cable of the other one. Old servers break', () => {
        const g = later('normal'), [mine, other] = sides(g)
        for (const c of [mine, other]) c.halls = [{x: 0, y: 0, level: 0, racks: Array.from({length: 6}, () => undefined)}]
        mine.halls[0].racks.fill('server', 0, 2)
        other.halls[0].racks.fill('server', 0, 4)
        const chips = total(g, 'chips')
        until(g, () => hourOf(g) > 17.9)
        // all of the cables are mine, and most search with the other one
        expect(usersOf(other)).toBeGreaterThan(usersOf(mine))
        expect(usersOf(mine)).toBeGreaterThan(0)
        g.halls[0].racks = Array.from({length: 12}, () => 'server')
        g.workers.forEach(w => w.role = undefined)
        until(g, () => hourOf(g) < 7)
        until(g, () => hourOf(g) > 8.2)
        // one of so many each night, and its chips are on a heap
        expect(serversOf(g)).toBe(12 - 12 / DATA.breaks)
        expect(total(g, 'chips')).toBeGreaterThan(chips - 400)
        until(g, () => hourOf(g) > 17.9)
        expect(usersOf(mine)).toBeGreaterThan(usersOf(other))
    }, 30000)

    it('the chips for the next server are not used up for desktops, whoever works there', () => {
        const g = later(), at = hallAt(g), [a, b, c] = g.workers
        play(g, [{type: 'buy', what: 'hall', ...at}])
        for (const w of g.workers) play(g, [{type: 'role', who: w.id}])
        // whoever still carries something brings it first
        until(g, () => team(g).every(u => !u.holds && !u.job))
        g.places.chips.fill(undefined)
        g.places.metal.fill('metal', 0, 12)
        g.places.wires.fill('wires', 0, 12)
        g.data = 500
        // a server and a desktop together take five: with four only the server is made
        g.places.chips.fill('chips', 0, 4)
        play(g, [{type: 'role', role: 'builder', who: a.id, at: 0}, {type: 'role', role: 'builder', who: b.id}])
        until(g, () => serversOf(g) === 1)
        expect([stockOf(g, 'chips'), total(g, 'chips') > 0, c.role]).toEqual([1, true, undefined])
        expect(g.tables.every(t => t.work?.flow !== 'desktop')).toBe(true)
    })

    it('who waits does not stand where somebody else stands', () => {
        const g = later(), at = hallAt(g)
        play(g, [{type: 'buy', what: 'hall', ...at}])
        for (const w of g.workers) play(g, [{type: 'role', role: 'builder', who: w.id, at: 0}])
        g.places.chips.fill(undefined)
        g.places.metal.fill('metal', 0, 12)
        g.data = 500
        // enough for two servers: then all of them wait for more chips
        g.places.chips.fill('chips', 0, 6)
        const since = new Map<string, number>()
        let longest = 0
        for (let i = 0; i < DAY * 0.4; i++) {
            play(g)
            const all = team(g)
            for (let k = 0; k < all.length; k++) for (let n = k + 1; n < all.length; n++) {
                const a = all[k], b = all[n], id = k + ' ' + n, isSame = !a.away && !b.away && !a.path.length && !b.path.length && Math.hypot(a.x - b.x, a.y - b.y) < 450
                since.set(id, isSame ? (since.get(id) ?? 0) + 1 : 0)
                longest = Math.max(longest, since.get(id)!)
            }
        }
        expect(serversOf(g)).toBeGreaterThan(1)
        // one moment at the same pile, to pick something up
        expect(longest).toBeLessThan(20)
    }, 30000)

    it('a saved game with a hall that has free places goes on making servers', () => {
        const g = later(), at = hallAt(g)
        play(g, [{type: 'buy', what: 'hall', ...at}])
        for (const w of g.workers) play(g, [{type: 'role', role: 'builder', who: w.id, at: 0}])
        g.places.chips.fill('chips', 0, 12)
        g.data = 500
        until(g, () => serversOf(g) === 1)
        // as it is saved in the browser, and read again
        const back = renewed(JSON.parse(JSON.stringify(g)))
        expect([back.halls[0].racks.includes(undefined), (back.halls[0].racks as unknown[]).includes(null), back.places.metal.length]).toEqual([true, false, g.places.metal.length])
        until(back, () => serversOf(back) >= 3)
    }, 20000)

    it('a game from before has no hall, and goes on', () => {
        const old: any = structuredClone({...createGame(3)})
        for (const c of [old, ...old.others]) {
            delete c.halls
            delete c.data
        }
        const g = renewed(old)
        for (let i = 0; i < 200; i++) play(g)
        expect([g.halls, g.data]).toEqual([[], 0])
        expect(FLOWS.server.takes.chips).toBe(3)
        expect(stockOf(g, 'chips')).toBeGreaterThanOrEqual(0)
    })
})
