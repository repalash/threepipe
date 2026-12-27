import {describe, expect, it} from 'vitest'
import {checksum, createFight, defaultStats, Draft, Fight, HALF_H, HALF_W, Kind, Order, ROUND_TICKS, Side, step, usersOf} from '../../examples/_age-of-internet-fight/sim'
import {draft, Level, random, Rival} from '../../examples/_age-of-internet-fight/ai'

const only = (kind: Kind, n = 12): Draft => ({sales: 0, ads: 0, open: 0, [kind]: n})
const ids = (f: Fight, side: Side) => f.units.filter(u => u.side === side).map(u => u.id)
/** Both armies fight their way to the middle, with no other order */
function clash(a: Draft, b: Draft) {
    const f = createFight([a, b])
    step(f, [0, 1].map(side => ({type: 'go', side, ids: ids(f, side as Side), x: 0, y: 0, fight: true}) as Order))
    while (f.winner === -1) step(f)
    return f
}
function play(a: Draft, b: Draft, levels: [Level, Level]) {
    const f = createFight([a, b]), rivals = [new Rival(0, levels[0], random(1)), new Rival(1, levels[1], random(2))]
    while (f.winner === -1) step(f, rivals.flatMap(r => r.think(f)))
    return f
}
const ARMIES: Draft[] = [[4, 4, 4], [6, 4, 2], [2, 6, 4], [3, 3, 6], [7, 0, 5], [5, 6, 1], [2, 2, 8]].map(([sales, ads, open]) => ({sales, ads, open}))

describe('Age of Internet: the fight', () => {
    it('sales reps beat ads, ads beat open source, open source beats sales reps, from either side', () => {
        for (const [winner, loser] of [['sales', 'ads'], ['ads', 'open'], ['open', 'sales']] as [Kind, Kind][]) {
            const left = clash(only(winner), only(loser)), right = clash(only(loser), only(winner))
            expect(left.winner, `${winner} on the left`).toBe(0)
            expect(right.winner, `${winner} on the right`).toBe(1)
            expect(left.units.length).toBeGreaterThanOrEqual(4)
        }
    })

    it('the same orders give the same fight', () => {
        const run = () => {
            const f = createFight([ARMIES[1], ARMIES[2]]), rivals = [new Rival(0, 'hard', random(5)), new Rival(1, 'normal', random(6))], sums: number[] = []
            while (f.winner === -1) {
                step(f, rivals.flatMap(r => r.think(f)))
                sums.push(checksum(f))
            }
            return sums
        }
        expect(run()).toEqual(run())
    })

    it('whole numbers only, inside the map, and a round always ends', () => {
        const f = createFight([ARMIES[0], ARMIES[3]]), r = new Rival(1, 'hard', random(3))
        while (f.winner === -1) {
            step(f, r.think(f))
            for (const u of f.units) {
                expect(Number.isInteger(u.x) && Number.isInteger(u.y) && Number.isInteger(u.health)).toBe(true)
                expect(Math.abs(u.x) <= HALF_W && Math.abs(u.y) <= HALF_H).toBe(true)
            }
        }
        expect(f.tick).toBeLessThanOrEqual(ROUND_TICKS)
    })

    it('neither side of the map is better', () => {
        const wins = [0, 0, 0]
        for (const a of ARMIES) for (const b of ARMIES) wins[play(a, b, ['normal', 'normal']).winner]++
        const games = ARMIES.length ** 2
        expect(Math.abs(wins[0] - wins[1])).toBeLessThan(games * 0.3)
    })

    it('better hands win with the same army, and easy is easy', () => {
        const rate = (level: Level, against: Level) => {
            let won = 0
            for (const a of ARMIES) for (const side of [0, 1] as Side[]) won += play(a, a, side ? [against, level] : [level, against]).winner === side ? 1 : 0
            return won / ARMIES.length / 2
        }
        expect(rate('hard', 'normal')).toBeGreaterThan(0.6)
        expect(rate('normal', 'easy')).toBeGreaterThan(0.7)
    })

    it('an open sourcer that stands still stops a charge and hits back', () => {
        const f = createFight([only('sales', 1), only('open', 1)])
        const [rep, spear] = f.units
        step(f, [{type: 'attack', side: 0, ids: [rep.id], target: spear.id}])
        const at = {x: spear.x, y: spear.y}, first = []
        while (!first.length && f.winner === -1) {
            step(f)
            if (f.events.some(e => e.type === 'brace')) first.push(...f.events)
        }
        expect({x: spear.x, y: spear.y}).toEqual(at)
        expect(first.find(e => e.type === 'hit' && e.from === 'sales')).toMatchObject({damage: defaultStats().sales.damage, charge: false})
        expect(first.find(e => e.type === 'hit' && e.from === 'open')).toMatchObject({to: rep.id, strong: true})
    })

    it('a charge on a unit that is walking hits harder and pushes it back', () => {
        const f = createFight([only('sales', 1), only('open', 1)])
        const [rep, spear] = f.units, s = defaultStats()
        step(f, [{type: 'attack', side: 0, ids: [rep.id], target: spear.id}, {type: 'go', side: 1, ids: [spear.id], x: 0, y: 0}])
        const hits = []
        while (!hits.length && f.winner === -1) hits.push(...step(f).events.filter(e => e.type === 'hit' && e.from === 'sales'))
        expect(hits[0]).toMatchObject({charge: true, damage: s.sales.damage + s.sales.charge})
        expect(spear.pushX).toBeGreaterThan(0)
    })

    it('a crowd comes round to who stands in it, and sends new hires of the kind asked for', () => {
        const f = createFight([only('ads', 2), only('open', 2)])
        step(f, [{type: 'go', side: 0, ids: ids(f, 0), x: 0, y: 9000}, {type: 'hire', side: 0, kind: 'sales'}])
        while (!f.events.some(e => e.type === 'hire') && f.winner === -1) step(f)
        expect(f.crowds[2].owner).toBe(0)
        expect(usersOf(f)).toEqual([10, 0])
        expect(f.units[f.units.length - 1]).toMatchObject({side: 0, kind: 'sales'})
    })

    it('an order moves only the units of the side that gives it', () => {
        const f = createFight([only('open', 1), only('open', 1)])
        step(f, [{type: 'go', side: 0, ids: f.units.map(u => u.id), x: 0, y: 0}])
        expect(f.units.map(u => u.order)).toEqual(['move', 'idle'])
    })

    it('a draft has twelve units, whatever it leans against', () => {
        const r = random(8)
        for (const level of ['easy', 'normal', 'hard'] as Level[]) for (let i = 0; i < 40; i++) {
            const d = draft(level, r, ARMIES[i % ARMIES.length])
            expect(d.sales + d.ads + d.open).toBe(12)
        }
    })
})
