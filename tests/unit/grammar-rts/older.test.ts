/** What the older game brings into the table (examples/grammar-rts/items/older.ts): its numbers are the older game's, and a setting that is on changes the building. */
import {readFileSync} from 'node:fs'
import {describe, expect, test, vi} from 'vitest'
import {grammarInterpreter, parseGrammarText, scopeNew} from '../../../generators/src/lib/grammar/index.js'
// @ts-expect-error a script without types
import {readGrammar} from '../../../generators/build-grammars.mjs'
import {NUMBERS} from '../../../examples/grammar-rts/sim/defs.js'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'

vi.stubGlobal('window', globalThis)
const {AGES, GRAMMAR_OF, olderIdle, PEOPLES, WEALTH_SHOWS} = await import('../../../examples/grammar-rts/items/older.js')
const {SOUND_IDS} = await import('../../../examples/grammar-rts/items/sounds.js')
const fresh = () => new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]})
const t = fresh(), plans = Object.keys(GRAMMAR_OF).filter(p => p !== 'town-hall')

describe('the older game in the table', () => {
    test('each of its buildings, units, technologies, ages and peoples has an item', () => {
        const older = [...t.items.values()].filter(i => i.from === 'older' || i.from === 'later'), of = (k: string) => [...t.items.values()].filter(i => i.kind === k).length
        expect(new Set(Object.values(GRAMMAR_OF))).toEqual(new Set(Object.values(NUMBERS.BUILDINGS).map(b => b.grammar.replace('rts-', ''))))
        expect(plans.every(p => t.get(p).of === 'town-building')).toBe(true)
        expect([of('age'), of('people'), of('technology')]).toEqual([NUMBERS.AGES.length, Object.keys(NUMBERS.FOLK).length, Object.keys(NUMBERS.TECHS).filter(k => !k.startsWith('age')).length])
        // the villager and the scout were there before
        expect(t.variants('soldier').length + t.variants('siege-engine').length).toBe(Object.keys(NUMBERS.UNITS).length - 2)
        expect([...t.items.values()].filter(i => i.kind === 'sound').map(i => i.id).sort()).toEqual([...SOUND_IDS].sort())
        for (const i of older) expect(i.stage, i.id).toBeUndefined()
    })
    test('its numbers are those the older game is played by', () => {
        for (const d of Object.values(NUMBERS.BUILDINGS)) {
            const id = plans.find(p => 'rts-' + GRAMMAR_OF[p] === d.grammar)
            if (!id) continue
            for (const r of ['food', 'wood', 'stone', 'ore'] as const) expect(t.number(id, r), id + ' ' + r).toBe(d.cost[r] ?? 0)
            expect([t.number(id, 'time'), t.number(id, 'health'), t.number(id, 'room'), t.number(id, 'sight'), t.choice(id, 'from-age')], id).toEqual([d.build, d.hp, d.pop ?? 0, d.sight, AGES[d.age]])
        }
        for (const [id, u] of [['axe-fighter', 'hewer'], ['spear-fighter', 'pikeward'], ['archer', 'yewbow'], ['rider', 'outrider'], ['battering-ram', 'gatebreaker'], ['stone-thrower', 'stonecaster']] as const) {
            const d = NUMBERS.UNITS[u], n = (k: string) => t.number(id, k)
            expect([n('health'), n('attack'), n('every'), n('reach'), n('armour'), n('shield'), n('speed'), n('sight'), n('time'), t.choice(id, 'from-age')], id).toEqual([d.hp, d.attack, d.rate, d.range, ...d.armour, d.speed, d.sight, d.time, AGES[d.age]])
        }
    })
    test('what does nothing yet says from when it does', () => {
        const drawn = ['plan', 'age', 'people', 'level', 'wear', 'wealth', 'seed', 'growth', 'arms', 'shown', 'antlers']
        for (const i of t.items.values()) if (i.from === 'older' || i.from === 'later' || i.kind === 'technology') for (const [k, s] of Object.entries(i.settings ?? {})) expect(!!s.waits || s.in === 'game', `${i.id}.${k}`).toBe(!drawn.includes(k))
    })
    test('a setting of a building changes it, or is off and says why', () => {
        const wrong: string[] = []
        for (const plan of plans) {
            const u = fresh(), of = u.get('town-building').settings!, name = GRAMMAR_OF[plan], g = parseGrammarText(readGrammar('rts-' + name).text)
            const model = (o: Record<string, number>) => { const it = grammarInterpreter(g); for (const a of g.attrs) it.setAttr(a.name, o[a.name] ?? a.value); it.seed = 5; return JSON.stringify(it.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [g.lot![0], 0, g.lot![1]]), g.root ?? 'Lot').terminals) }
            of.plan.value = plan
            for (const [Age, age] of AGES.entries()) for (const [Culture, people] of PEOPLES.entries()) {
                of.age.value = age
                of.people.value = people
                const base = {Age, Culture, Level: 0, Wear: 0.05, Wealth: 0.4, Stone: 0.4, Grass: 0}, changes = (k: string, vs: number[]) => new Set(vs.map(v => model({...base, [k]: v}))).size > 1
                for (const [key, k, vs] of [['level', 'Level', [0, 1, 2]], ['wear', 'Wear', [0, 0.25, 0.5, 0.75, 1]], ['wealth', 'Wealth', [0, 0.25, 0.5, 0.75, 1]], ['people', 'Culture', [0, 1, 2]]] as const) {
                    if (changes(k, [...vs]) === !!olderIdle(u, 'town-building', key)) wrong.push(`${plan} ${age} ${people} ${key}`)
                }
            }
        }
        expect(wrong).toEqual([])
        expect(Object.keys(WEALTH_SHOWS).every(p => plans.includes(p))).toBe(true)
    }, 60_000)
})
