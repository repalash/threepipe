/** The new game's rules (examples/grammar-rts/play/play.ts), by the table's own numbers. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {Play, type RuleId, type Source} from '../../../examples/grammar-rts/play/play.js'

const NUM: Record<string, number> = {
    'villager.speed': 2, 'scout.speed': 3.4, 'wandering-rule.stands': 2, 'wandering-rule.strolls': 0.5, 'wandering-rule.wide': 8, 'patrol-rule.rests': 0.3, 'sending-rule.apart': 1, 'sending-rule.stay': 20,
    'gathering-rule.carry': 5, 'gathering-rule.wood': 0.5, 'gathering-rule.food': 0.5, 'gathering-rule.stone': 1, 'gathering-rule.looks': 20, 'training-rule.villager': 50, 'training-rule.scout': 80, 'training-rule.villagerTime': 3, 'training-rule.scoutTime': 5, 'training-rule.queue': 2,
    'housing-rule.room': 6, 'starting-stock-rule.food': 200, 'starting-stock-rule.wood': 100, 'starting-stock-rule.stone': 0,
}
const num = (a: string, b: string) => { const v = NUM[a + '.' + b]; if (v === undefined) throw new Error(`no number ${a}.${b}`); return v }
const tree = (x: number, z: number, left = 12): Omit<Source, 'id'> => ({item: 'small-tree', index: 0, part: 0, x, z, what: 'wood', left, wide: 1})
const town = {x: 0, z: 10, wide: 10, deep: 8, turn: 0}
const game = (off: RuleId[] = [], villagers = 2, sources = [tree(8, -4), tree(11, -4)]) => {
    const p = new Play(num, r => !off.includes(r), {yard: {x: 0, z: 0}, round: [[-20, -20], [20, -20], [20, 30]]}, 128)
    p.restart({villagers, scouts: 1, sources, town})
    p.close([{x: 0, z: 10, wide: 10, deep: 8}, ...sources.map(s => ({x: s.x, z: s.z, wide: 1, deep: 1}))])
    return p
}
const run = (p: Play, seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 0.05) { p.step(0.05); each?.() } }

describe('the rules', () => {
    test('wandering: they stand, stroll and act out work, and say which step it is; without the rule they stand', () => {
        const p = game(), seen = new Set<string>()
        run(p, 60, () => p.state.people.forEach(q => seen.add(q.why)))
        for (const w of ['wandering-rule.1', 'wandering-rule.2', 'wandering-rule.3', 'patrol-rule.1']) expect([...seen]).toContain(w)
        const still = game(['wandering-rule', 'patrol-rule']), at = still.state.people.map(q => [q.x, q.z])
        run(still, 20)
        expect(still.state.people.map(q => [q.x, q.z])).toEqual(at)
    })
    test('sent: they go there round the town centre, never through it, each to a spot of their own, and stay', () => {
        const p = game(), v = p.state.people.filter(q => q.kind === 'villager')
        p.pick(v.map(q => q.id))
        p.send(0, 20)
        run(p, 25, () => { for (const q of v) expect(Math.abs(q.x) < 4.8 && Math.abs(q.z - 10) < 3.8, `in the wall at ${q.x}, ${q.z}`).toBe(false) })
        for (const q of v) expect(Math.hypot(q.x, q.z - 20)).toBeLessThan(2)
        expect(Math.hypot(v[0].x - v[1].x, v[0].z - v[1].z)).toBeGreaterThan(0.6)
        expect(v[0].why).toBe('sending-rule.2')
    })
    test('gathering: the wood of a tree ends up in the stock, then of the next tree; nothing is made or lost', () => {
        const p = game(), v = p.state.people.find(q => q.kind === 'villager')!, all = () => p.state.stock.wood + p.state.sources.reduce((s, o) => s + o.left, 0) + p.state.people.reduce((s, q) => s + (q.carrying?.amount ?? 0), 0)
        p.pick([v.id])
        p.gather(0)
        run(p, 120, () => expect(all()).toBe(124))
        expect(p.state.sources[0].left).toBe(0)
        expect(p.state.stock.wood).toBe(124)
        expect(p.state.said).toMatch(/no more wood/)
    })
    test('a rule in scratch does nothing, and says so', () => {
        const p = game(['gathering-rule']), v = p.state.people.find(q => q.kind === 'villager')!
        p.pick([v.id])
        p.gather(0)
        expect(p.state.said).toMatch(/Gathering rule is in scratch/)
        const q = game(['delivery-rule'])
        q.pick([1])
        q.gather(0)
        run(q, 40)
        expect(q.state.stock.wood).toBe(100)
        expect(q.state.people[0].carrying).toEqual({what: 'wood', amount: 5})
        expect(q.state.said).toMatch(/Delivery rule is in scratch/)
    })
    test('training: paid, waited for, out at the door; not without food, nor room', () => {
        const p = game()
        p.train('villager')
        p.train('villager')
        expect(p.state.stock.food).toBe(100)
        expect(p.cannot('villager')).toMatch(/waiting/)
        run(p, 3.2)
        expect(p.state.people.length).toBe(4)
        run(p, 3.2)
        expect(p.state.people.length).toBe(5)
        p.train('scout')
        expect(p.state.stock.food).toBe(20)
        expect(p.cannot('villager')).toMatch(/food/)
        p.state.stock.food = 500
        expect(p.cannot('villager')).toMatch(/No room/)
    })
    test('the steps in words are those that run', () => {
        const items = JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')).items as {id: string, steps?: string[]}[], code = readFileSync(new URL('../../../examples/grammar-rts/play/play.ts', import.meta.url), 'utf8')
        for (const [, id, n] of code.matchAll(/'([a-z-]+-rule)\.(\d)'/g)) expect(items.find(i => i.id === id)?.steps?.[Number(n) - 1], `${id} step ${n}`).toBeTruthy()
    })
})
