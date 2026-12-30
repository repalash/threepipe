/** The parts of a grammar's building (lib/grammar/parts.ts): names, the tree's sums, one part built on its own. */
import {beforeAll, describe, expect, test} from 'vitest'
import {grammarModule} from '../../../generators/src/model-grammar.js'
import {explainRules, plainName, ruleName, ruleTexts} from '../../../generators/src/lib/grammar/index.js'
// @ts-expect-error a script without types
import {grammarNames, readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
beforeAll(async() => { tp = await import('threepipe') }, 60_000)
const viewer = {import: async(u: string) => u.endsWith('.pmat') ? new tp.PhysicalMaterial() : /png|jpg/.test(u) ? new tp.Texture() : new tp.Group().add(new tp.Mesh(new tp.BoxGeometry(2, 3, 2), new tp.PhysicalMaterial()))}

function moduleOf(name: string) {
    const {text, registry} = readGrammar(name)
    return grammarModule(text, registry, {name})
}
async function build(name: string, params: Record<string, unknown>) {
    const mod = moduleOf(name), all = Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]) => [k, p.default]))
    return mod.generate({params: {...all, ...params}, seed: 3, viewer, provided: {threepipe: tp}} as any)
}
const drawn = (o: import('threepipe').Object3D) => { const n: number[] = []; o.traverse(c => n.push(...c.userData.terminals ?? [])); return n }

describe('parts', () => {
    test('a rule\'s name for people', () => {
        expect(ruleName('CChimneyBody_2')).toBe('Chimney')
        expect(ruleName('Canopy')).toBe('Canopy')
        expect(ruleName('CDoorBay')).toBe('Door bay')
        expect(ruleName('CCoverOf')).toBe('Roof cover')
    })
    test('nothing about parts unless asked', async() => {
        expect((await build('rts-house', {})).extras.part).toBeUndefined()
        await expect(build('rts-house', {part: '/nowhere'})).rejects.toThrow(/no part/)
    })
    test('a building\'s parts hold each of its terminals once, at every level; each builds on its own', async() => {
        for (const name of grammarNames().filter((n: string) => n.startsWith('rts-'))) {
            const whole = (await build(name, {part: '/'})).extras.part
            const held = whole.parts.flatMap((p: any) => [...p.terminals, ...p.others.flat()])
            expect(new Set(held).size, name).toBe(held.length)
            expect(held.length, name).toBe(whole.of)
            const p = whole.parts.find((x: any) => x.inner) ?? whole.parts[0], one = await build(name, {part: p.path})
            expect(one.extras.part.name, name).toBe(p.name)
            expect(new Set(drawn(one.object)).size, name + p.path).toBeLessThanOrEqual(p.terminals.length)
            for (const i of drawn(one.object)) expect(p.terminals, name + p.path).toContain(i)
        }
    }, 60_000)
    test('down to a single shape and its material', async() => {
        let at = '/roof', info = (await build('rts-house', {part: at})).extras.part
        for (let n = 0; info.parts.length && n < 8; n++) info = (await build('rts-house', {part: at = info.parts[0].path})).extras.part
        expect(info.parts).toHaveLength(0)
        expect(info.mesh).toBeTruthy()
        expect(info.material).toBeTruthy()
    })
    test('the rules of a part: those that ran, by the variant they took, with their text', async() => {
        const {rules} = (await build('rts-house', {part: '/long-wall'})).extras.part, of = (n: string) => rules.find((r: any) => r.name === n)
        expect(of('Tiers').says).toEqual(['Split bottom to top: 16 cm Beam, the rest Tier low, 16 cm Beam'])
        expect(of('Tiers').choices).toBe(2)
        expect(of('Tiers').text).toMatch(/^CTiers.*-->[^]*\n\s+\| else:/)
        expect(rules.some((r: any) => r.name === 'Roof base')).toBe(false)
        // another age takes another cover
        const cover = async(Age: number) => (await build('rts-smithy', {Age, part: '/ground'})).extras.part.rules.at(-1).says[0]
        expect(await cover(1)).toContain('in earth')
        expect(await cover(3)).toContain('in paving')
    })
    test('every part of every building says how it is made', async() => {
        for (const name of grammarNames().filter((n: string) => n.startsWith('rts-'))) for (const p of (await build(name, {part: '/'})).extras.part.parts) {
            const {rules} = (await build(name, {part: p.path})).extras.part
            expect(rules.length, name + p.path).toBeGreaterThan(0)
            for (const r of rules) { expect(r.says.length, name + p.path + ' ' + r.rule).toBeGreaterThan(0); expect(r.says.join(), r.rule).not.toMatch(/undefined|NaN/) }
        }
    }, 60_000)
    test('rules in words', () => {
        const text = 'const W = 0.2\nA --> Split(X) { W: Post | ~1: NIL | 1.5: Door }\nB(t) --> when(t > 1): Roof(Gable, 30) { Slope: Tiles | GableEnd: C }\n     | else: Mat("Oak") I("Beam")\n// a note\nD --> 60% A | 40% B(1)\n'
        expect([...ruleTexts(text).keys()]).toEqual(['A', 'B', 'D'])
        const say = (rule: string, branch: number) => explainRules(text, [{rule, branch}])[0].says
        expect(say('A', 0)).toEqual(['Split side to side: 20 cm Post, a gap, 1.5 m Door'])
        expect(say('B', 1)).toEqual(['Draw beam in oak'])
        expect(say('B', -1)).toEqual(['If t > 1: put a gable roof on it, slope: Tiles, gable end: C', 'Otherwise: draw beam in oak'])
        expect(say('D', -1)).toEqual(['60% of the time: make A', '40% of the time: make B'])
        expect(plainName('CChimneyBody_2')).toBe('Chimney body')
    })
})
