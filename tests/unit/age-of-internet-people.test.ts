import {describe, expect, it} from 'vitest'
import {briefly, count, createGame, DAY, freeIn, Game, garageOf, BASES, HOMES, hourOf, isHome, NPCS, officesOf, RoleId, seats, SIZES, stockOf, STUFF, team, TICKS, TIME, total, whyNot, within} from '../../examples/_age-of-internet/sim'
import {play} from '../../examples/_age-of-internet/rival'

const until = (g: Game, ok: () => boolean, days = 1) => {
    for (let i = 0; i < DAY * days && !ok(); i++) play(g)
    expect(ok()).toBe(true)
}
/** Only these work, as this, and have begun */
const only = (g: Game, role: RoleId, n = 1) => {
    g.workers.forEach((w, i) => play(g, [{type: 'role', who: w.id, role: i < n ? role : undefined}]))
    play(g, [{type: 'role'}])
    return g.workers.slice(0, n)
}

describe('Age of Internet: people who come, and people who are stuck', () => {
    it('who begins alone has one building: a home with a garage, and that is the headquarters. It can get bigger', () => {
        const g = createGame(1, 'alone', 'Me', 'garage'), {garage} = BASES[0]
        expect([isHome(g), g.offices[0].level, garageOf(BASES[0]).x]).toEqual([true, 0, garage.x + garage.w])
        // it is smaller than the home, and for one person: whoever wants to hire somebody needs more room first
        const {office} = officesOf(g)[0]
        expect([office.w < garage.w, office.h < garage.h, office.x === garage.x + garage.w, seats(g)]).toEqual([true, true, true, 1])
        expect(isHome(createGame(1, 'alone'))).toBe(false)
        g.you.has.cash = 1000
        expect([whyNot(g, 'worker').includes('the one in the garage is yours'), whyNot(g, 'office', 0)]).toEqual([true, ''])
        play(g, [{type: 'buy', what: 'office', at: 0}])
        expect([isHome(g), seats(g)]).toEqual([true, SIZES.office[1].tables])
        // and one works in it: through its gate, out and in
        play(g, [{type: 'role', role: 'collector'}])
        const had = total(g, 'metal')
        until(g, () => g.today.got > 2)
        expect(total(g, 'metal')).toBeGreaterThanOrEqual(had - 1)
    })

    it('the founder does all of it alone: gets chips, builds, puts up a stand with the first computers in their hands, sells, and then there is enough for more room', () => {
        const g = createGame(2, 'alone', 'Me', 'garage'), be = (role: RoleId) => play(g, [{type: 'role', role}])
        expect([...STUFF.map(k => stockOf(g, k)), g.you.has.cash]).toEqual([6, 3, 0, 100])
        be('collector')
        until(g, () => stockOf(g, 'chips') > 2)
        be('builder')
        until(g, () => count(g.places.done) > 1)
        g.seen.fill(true)
        play(g, [{type: 'buy', what: 'stand', x: 79000, y: 27000}])
        be('seller')
        // not with empty hands, and so there is something to sell as soon as it stands
        until(g, () => !!g.stands[0].work)
        expect(g.you.holds?.what).toBe('computer')
        until(g, () => g.deals > 1, 2)
        be('collector')
        until(g, () => STUFF.every(k => stockOf(g, k) > 2), 2)
        be('builder')
        until(g, () => count(g.places.done) > 1, 2)
        be('seller')
        until(g, () => !whyNot(g, 'office', 0), 2)
        be('collector')
        until(g, () => stockOf(g, 'metal') > 2, 2)
        play(g, [{type: 'buy', what: 'office', at: 0}])
        expect(seats(g)).toBe(SIZES.office[1].tables)
        // all of it fits in there, too
        until(g, () => g.today.got > 2, 2)
    })

    it('who is hired comes after a fixed time, out of a house, as what one asked for', () => {
        const g = createGame(1, 'alone')
        g.you.has.cash = 1000
        const n = g.workers.length
        until(g, () => hourOf(g) > 9)
        play(g, [{type: 'buy', what: 'worker', role: 'collector'}, {type: 'buy', what: 'worker', role: 'seller'}])
        expect([g.workers.length, g.hires.length]).toEqual([n, 2])
        for (let i = 0; i < TIME.hire - 2; i++) play(g)
        expect(g.workers.length).toBe(n)
        for (let i = 0; i < 4; i++) play(g)
        const w = g.workers[n]
        expect([g.workers.length, w.role, g.hires.length]).toEqual([n + 1, 'collector', 1])
        // near a house: nobody is there out of nothing
        const near = Math.min(...HOMES.map(({house: h}) => Math.hypot(h.x + h.w / 2 - w.x, h.y + h.h / 2 - w.y)))
        expect(near).toBeLessThan(7000)
        for (let i = 0; i < TIME.hire; i++) play(g)
        expect([g.workers[n + 1].role, g.hires.length]).toEqual(['seller', 0])
        // who is on the way has a table already
        g.you.has.cash = 9000
        const free = seats(g) - 1 - g.workers.length
        play(g, Array.from({length: free + 3}, () => ({type: 'buy' as const, what: 'worker' as const})))
        expect([g.hires.length, whyNot(g, 'worker').includes('table'), briefly(g, 'worker')]).toEqual([free, true, 'no free table'])
    })

    it('at night nobody comes, and in the morning they do', () => {
        const g = createGame(1, 'alone')
        g.you.has.cash = 1000
        until(g, () => hourOf(g) > 19)
        const n = g.workers.length
        play(g, [{type: 'buy', what: 'worker', role: 'builder'}])
        until(g, () => hourOf(g) < 7)
        expect(g.workers.length).toBe(n)
        until(g, () => g.workers.length > n)
        expect(hourOf(g)).toBeGreaterThanOrEqual(8)
        expect(NPCS.length + 5).toBeGreaterThan(g.workers[n].id)
    })

    it('when all is full a collector still brings something, and stands before the office with it until there is room', () => {
        const g = createGame(1, 'alone'), [w] = only(g, 'collector')
        for (const k of STUFF) g.places[k].fill(k, 0, 12)
        until(g, () => !!w.stuck && !!w.holds && !w.path.length)
        const {office} = officesOf(g)[0]
        expect([w.stuck!.why, within(w, office), within(w, office, 4000), STUFF.map(k => freeIn(g, k).length)]).toEqual(['room', false, true, [0, 0, 0]])
        const what = w.holds!.what as typeof STUFF[number]
        g.places[what][0] = undefined
        until(g, () => stockOf(g, what) === 12)
        // and what nobody has room for goes back when something else is needed
        until(g, () => !!w.stuck && !!w.holds && !w.path.length)
        const other = STUFF.find(k => k !== w.holds!.what)!, all = STUFF.map(k => total(g, k))
        for (let i = 0; i < 6; i++) g.places[other][i] = undefined
        until(g, () => stockOf(g, other) > 8)
        expect(STUFF.map(k => total(g, k)).map((n, i) => n - all[i])).toEqual(STUFF.map(k => k === other ? -6 : 0))
    })

    it('a builder stands where something is missing, and a seller where the computers should be', () => {
        const g = createGame(1, 'alone'), [b] = only(g, 'builder')
        g.places.chips.fill(undefined)
        until(g, () => !!b.stuck && !b.path.length)
        for (let i = 0; i < 2 * TICKS; i++) play(g)
        const {office, chips} = officesOf(g)[0]
        expect([b.stuck, within(b, office), chips.some(p => Math.hypot(p.x - b.x, p.y - b.y) < 2500)]).toEqual([{why: 'parts', what: 'chips', at: 0}, true, true])
        // as soon as it goes on they work
        g.places.chips.fill('chips', 0, 3)
        g.places.metal.fill('metal', 0, 3)
        g.places.wires.fill('wires', 0, 3)
        until(g, () => b.job === 'build')
        const [s] = only(g, 'seller')
        until(g, () => !!s.stuck && !s.path.length)
        expect([s.stuck!.why, within(s, office, 4000)]).toEqual(['stand', true])
        expect(team(g).filter(u => u.job === 'stuck').length).toBe(1)
    })
})
