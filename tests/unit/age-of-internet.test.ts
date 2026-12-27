import {describe, expect, it} from 'vitest'
import {beds, canPlace, createGame, Game, idle, isSeen, middleOf, NodeKind, Order, people, step, TICKS, TOWN_USERS, UNITS, workersOn} from '../../examples/_age-of-internet/sim'
import {interns, place, play} from './age-of-internet-player'

const run = (g: Game, seconds: number, orders: Order[] = []) => {
    step(g, orders)
    for (let i = 1; i < seconds * TICKS; i++) step(g)
    return g
}
describe('Age of Internet: the start', () => {
    it('begins with a garage, three interns and a courier, and enough near home on every map', () => {
        for (let seed = 1; seed <= 200; seed++) {
            const g = createGame(seed)
            expect(g.units.map(u => u.kind)).toEqual(['intern', 'intern', 'intern', 'courier'])
            expect([people(g), beds(g)]).toEqual([4, 5])
            for (const kind of ['club', 'chips', 'cash'] as NodeKind[]) {
                // to be seen from the first moment, not only near
                expect(g.nodes.filter(o => o.kind === kind && isSeen(g, o)).length, `${kind} on map ${seed}`).toBeGreaterThan(0)
            }
            expect(g.towns.length).toBeGreaterThanOrEqual(6)
        }
    })

    it('interns gather, bring it home and go back', () => {
        const g = createGame(3), club = g.nodes.find(n => n.kind === 'club')!, before = g.stock.users
        run(g, 60, [{type: 'work', ids: interns(g).map(u => u.id), target: club.id}])
        expect(g.stock.users).toBeGreaterThanOrEqual(before + 60)
        expect(club.left).toBeLessThan(250 - 60)
        expect(workersOn(g, club.id)).toBe(3)
    })

    it('hiring takes users, time and a desk', () => {
        const g = createGame(1), garage = g.buildings[0], hire: Order = {type: 'train', at: garage.id, what: 'intern'}
        step(g, [hire, hire])
        expect(g.stock.users).toBe(200 - UNITS.intern.cost.users!)
        expect(g.events).toContainEqual({type: 'refused', why: 'No desk free. Build desks'})
        run(g, 10)
        expect(interns(g).length).toBe(4)
        step(g, [{type: 'train', at: garage.id, what: 'intern'}])
        expect(people(g)).toBe(5)
    })

    it('an intern builds, and desks make room', () => {
        const g = createGame(5), id = interns(g)[0].id
        run(g, 25, [{type: 'build', ids: [id], kind: 'desks', ...place(g, 'desks')}])
        expect(g.stock.silicon).toBe(160 - 30)
        expect(g.buildings[1]).toMatchObject({kind: 'desks', done: true})
        expect(beds(g)).toBe(10)
        // nowhere on something that stands there
        expect(canPlace(g, 'desks', g.buildings[1].x + 1, g.buildings[1].y)).toBe(false)
    })

    it('nobody walks through a house', () => {
        const {g} = play(4, 3)
        for (let i = 0; i < 200; i++) {
            step(g)
            for (const u of g.units) for (const b of g.buildings) {
                if (b.kind === 'list' || u.job?.type === 'build') continue
                const x = u.x / 1000, y = u.y / 1000
                expect(x > b.x + 0.35 && x < b.x + b.w - 0.35 && y > b.y + 0.35 && y < b.y + b.h - 0.35, `${u.id} in ${b.kind}`).toBe(false)
            }
        }
    })

    it('the courier brings a town online', () => {
        const g = createGame(2), courier = g.units.find(u => u.kind === 'courier')!, town = g.towns[0], m = middleOf(town)
        run(g, 40, [{type: 'go', ids: [courier.id], x: m.x, y: m.y}])
        expect(town.online).toBe(true)
        expect(g.stock.users).toBeGreaterThanOrEqual(200 + TOWN_USERS)
        expect(isSeen(g, town)).toBe(true)
    })

    it('the PC era asks for two kinds of buildings first', () => {
        const g = createGame(1)
        Object.assign(g.stock, {users: 1000, cash: 1000})
        step(g, [{type: 'train', at: g.buildings[0].id, what: 'era'}])
        expect(g.events[0]).toMatchObject({type: 'refused'})
        expect(g.stock.users).toBe(1000)
    })

    it('a plain player reaches the PC era on every map, in three to eight minutes', () => {
        for (const seed of [1, 2, 3, 7, 11, 23]) {
            const {g} = play(seed, 12), minutes = g.tick / TICKS / 60
            expect(g.era, `map ${seed}`).toBe(2)
            expect(minutes, `map ${seed}`).toBeGreaterThan(2.5)
            expect(minutes, `map ${seed}`).toBeLessThan(8)
            expect(idle(g).length).toBeLessThanOrEqual(3)
        }
    })

    it('the same orders give the same game', () => {
        expect(play(9, 4).sums).toEqual(play(9, 4).sums)
    })
})
