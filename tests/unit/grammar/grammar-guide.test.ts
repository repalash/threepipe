/** The guide (website/guide/grammars.md): every grammar in it derives, and makes what the text beside it says. */
import {readFileSync} from 'node:fs'
import {expect, test} from 'vitest'
import {grammarInterpreter, parseGrammarRegistry, parseGrammarText, scopeNew} from '../../../generators/src/lib/grammar/index.js'

const page = readFileSync(new URL('../../../website/guide/grammars.md', import.meta.url), 'utf8')
const blocks = [...page.matchAll(/```cga\n([^]*?)```/g)].map(m => m[1])
const make = (text: string, w: number, d: number, attrs: Record<string, number> = {}) => {
    const g = parseGrammarText(text), i = grammarInterpreter(g)
    for (const [k, v] of Object.entries(attrs)) i.setAttr(k, v)
    const out: Record<string, number> = {}
    for (const t of i.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [w, g.height ?? 0, d]), g.root!).terminals) out[t.mesh_id] = (out[t.mesh_id] ?? 0) + 1
    return out
}

test('the stool, the chair, the back, the sliders, the car, the variants, the ruined row, the ring', () => {
    expect(blocks).toHaveLength(8)
    const [stool, chair, back, sliders, car, variants, row, ring] = blocks
    expect(make(stool, 0.4, 0.4)).toEqual({Leg: 4, Seat: 1})
    expect(make(chair, 0.4, 0.4)).toEqual({Leg: 4, Seat: 1, Back: 1})
    expect(make(car, 4.4, 1.8)).toEqual({Body: 1, Cabin: 1})
    expect(make(back, 0.4, 0.4)).toEqual({Slat: 5, Rail: 1})
    expect(make(back, 0.8, 0.4).Slat).toBe(10)
    expect(make(sliders, 0.4, 0.4, {Seat: 0.7})).toEqual({Leg: 4, SeatBoard: 1})
    expect(parseGrammarText(sliders)).toMatchObject({lot: [0.4, 0.4], styles: ['BarStool'], params: {Seat: {min: 0.3, max: 0.8}}})
    const {Straight = 0, Curved = 0} = make(variants, 20, 1)
    expect(Straight + Curved).toBe(200)
    expect(Straight).toBeGreaterThan(Curved)
    expect(make(variants, 1, 1, {Back: 0})).toEqual({})
    expect(make(row, 8, 1)).toEqual({Stone: 8})
    expect(make(ring, 6, 6)).toEqual({Stone: 12})
})

test('the ring closes', () => {
    const g = parseGrammarText(blocks[7]), l = grammarInterpreter(g).derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [6, 0, 6]), g.root!).terminals.map(t => t.scope.position)
    for (const [i, p] of l.entries()) { const q = l[(i + 1) % l.length]; expect(Math.hypot(p[0] - q[0], p[2] - q[2])).toBeCloseTo(1.07, 1) }
})

test('the registry is a valid one, and every generator it names exists', () => {
    const json = /```json\n([^]*?)```/.exec(page)![1]
    expect(() => parseGrammarRegistry(json)).not.toThrow()
    for (const gen of ['bevel', 'post', 'turned', 'hewn', 'stones', 'planks', 'tiles', 'thatch', 'frame', 'logs', 'tuft']) expect(() => parseGrammarRegistry({pieces: {A: {gen}}}), gen).not.toThrow()
})
