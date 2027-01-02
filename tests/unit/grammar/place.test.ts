import {describe, expect, test} from 'vitest'
import * as threepipe from 'threepipe'
import {explainRules, grammarInterpreter, modelParts, parseGrammarText, parseOps, scopeNew, type Vec3} from '../../../generators/src/lib/grammar/index.js'
import {generate, generator, grammarModule} from '../../../generators/src/model-grammar.js'

/** The pieces of a text on a box: `id x,y,z sx,sy,sz` */
const pieces = (text: string, size: Vec3 = [1, 1, 1], seed = 0) => {
    const g = parseGrammarText(text), i = grammarInterpreter(g)
    i.seed = seed
    const r = (v: readonly number[]) => v.map(x => +x.toFixed(4)).join()
    return i.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], size), g.root!).terminals.map(t => `${t.mesh_id} ${r(t.scope.position)} ${r(t.scope.size)}`)
}
const err = (f: () => unknown) => { try { f() } catch (e) { return (e as Error).message } return 'no error' }

describe('[ … ]: several parts from one box', () => {
    test('each group gets the whole box, and so does what comes after', () => {
        expect(pieces('Start --> [ Size(1, 0.4, 1) Leg ] [ Translate(0, 0.4, 0) Size(1, 0.1, 1) Seat ] Back')).toEqual(
            ['Leg 0,0,0 1,0.4,1', 'Seat 0,0.4,0 1,0.1,1', 'Back 0,0,0 1,1,1'])
    })
    test('a group starts from the box as it is there, material and all, and changes nothing after it', () => {
        expect(pieces('Start --> Extrude(3) [ [ Size(1, 1, 1) A ] B ] C', [2, 0, 2])).toEqual(['A 0,0,0 1,1,1', 'B 0,0,0 2,3,2', 'C 0,0,0 2,3,2'])
        const i = grammarInterpreter(parseGrammarText('Start --> Mat("Wood") [ A ] [ Mat("Steel") B ] C'))
        expect(i.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]), 'Start').terminals.map(t => t.material?.id)).toEqual(['Wood', 'Steel', 'Wood'])
    })
    test('Center is in the box the group got', () => {
        expect(pieces('Start --> Extrude(3) [ Size(0.5, 1, 0.5) Center(XYZ) A ] B', [2, 0, 2])[0]).toBe('A 0.75,1,0.75 0.5,1,0.5')
    })
    test('a group can divide its box, and be a variant', () => {
        expect(pieces('Start --> [ Split(X) { ~1: A | ~1: B } ] [ when2 ]\nwhen2 --> when(scope.x > 5): NIL | else: [ C ] [ D ]').map(p => p.split(' ')[0])).toEqual(['A', 'B', 'C', 'D'])
    })
    test('every part has dice of its own, a roof too', () => {
        const at = (text: string) => pieces(text, [4, 0, 4], 3)
        const [a, b] = at('Start --> [ Thing ] [ Thing ]\nThing --> Size(rand(1, 2), 1, 1) I("Box")')
        expect(a).not.toBe(b)
        const roofs = at('Start --> [ Extrude(1) Roof(Gable, 30) { Slope: Cover } ] [ Extrude(1) Roof(Gable, 30) { Slope: Cover } ]\nCover --> Size(rand(0, 1), 1, 1) I("Tile")')
        expect(roofs).toHaveLength(4)
        expect(new Set(roofs.map(r => r.split(' ')[2])).size).toBe(4)
        // the same seed, the same thing
        expect(at('Start --> [ Thing ] [ Thing ]\nThing --> Size(rand(1, 2), 1, 1) I("Box")')).toEqual([a, b])
    })
    test('over lines, also with a bracket first', () => {
        expect(pieces('Start -->\n[ A ]\n[\n  B\n]').map(p => p[0])).toEqual(['A', 'B'])
    })
    test('mistakes say what to do', () => {
        const of = (rule: string) => err(() => parseGrammarText(rule))
        expect(of('Start --> Leg Seat')).toBe('grammar:1: Start: nothing can come after the name of a rule (Leg). For both from the same box: [ Leg ] [ Seat ]')
        expect(of('Start --> [ A')).toBe('grammar:1: Start: a [ is not closed with ]')
        expect(of('Start --> A ]')).toBe('grammar:1: Start: a ] too many')
        for (const r of ['[ ] A', '[ Size(1, 1, 1) ] A']) expect(of('Start --> ' + r)).toContain('a [ … ] makes nothing: end it with the name of a rule or I("…")')
        expect(() => parseOps('['.repeat(40) + 'A' + ']'.repeat(40))).toThrow()
    })
    test('in words, and in the list of parts', () => {
        const text = 'Start --> [ Size(1, 0.4, 1) Legs ] [ Translate(0, 0.4, 0) Seat ]\nLegs --> Split(X) { ~1: Leg | ~1: Leg }'
        expect(explainRules(text, [{rule: 'Start', branch: 0}])[0].says).toEqual(['Make from the same box: Legs, Seat'])
        const g = parseGrammarText(text), i = grammarInterpreter(g)
        i.traces = []
        const model = i.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]), 'Start')
        expect(modelParts(model, i.traces).parts.map(p => p.name).sort()).toEqual(['Legs', 'Seat'])
    })
})

describe('where it starts', () => {
    const ctx = (params: object) => ({params, seed: 0, viewer: undefined, provided: {threepipe}}) as any
    const sizeOf = async(made: Promise<{object: any}>) => new threepipe.Box3().setFromObject((await made).object).getSize(new threepipe.Vector3()).toArray().map(v => +v.toFixed(3))
    const defaults = (g: {params?: Record<string, any>}) => Object.fromEntries(Object.entries(g.params!).map(([k, p]) => [k, p.default]))

    test('the rule Start, or Lot; @root names another', () => {
        expect(parseGrammarText('Start --> A').root).toBe('Start')
        expect(parseGrammarText('Lot --> A').root).toBe('Lot')
        // (a grammar of before, with a rule Start of its own, starts where it did)
        expect(parseGrammarText('Lot --> Start\nStart --> A').root).toBe('Lot')
        expect(parseGrammarText('// @root Car\nCar --> A').root).toBe('Car')
        expect(parseGrammarText('Car --> A').root).toBeUndefined()
    })
    test('@size is @lot, and can have a height', () => {
        expect(parseGrammarText('// @size 3 x 2\nStart --> A')).toMatchObject({lot: [3, 2], height: undefined})
        expect(parseGrammarText('// @size 4.5 x 1.8 x 1.5\n// @param height 1..2\nStart --> A')).toMatchObject({lot: [4.5, 1.8], height: 1.5})
        expect(err(() => parseGrammarText('// @size 4 x 2 x 0\nStart --> A'))).toContain('the width, depth and height are > 0')
        expect(err(() => parseGrammarText('// @size 4 x 2\n// @param height 1..2\nStart --> A'))).toBe('grammar: @param height: there is no attr height')
    })
    test('a module starts from the box of its @size, with a slider for its height', async() => {
        const car = grammarModule('// @size 4 x 2 x 1.5\nStart --> Split(Y) { ~1: Body | ~1: Cabin }', '{}', {name: 'car'})
        expect(car.generator.params!.height.default).toBe(1.5)
        expect(await sizeOf(car.generate(ctx(defaults(car.generator))))).toEqual([4, 1.5, 2])
        expect(await sizeOf(car.generate(ctx({...defaults(car.generator), height: 3})))).toEqual([4, 3, 2])
    })
    test('a grammar with an attr of its own called height keeps it', async() => {
        const post = grammarModule('// @lot 1 x 1\nattr height = 2\nLot --> Extrude(height) I("Post")', '{}', {name: 'post'})
        expect(await sizeOf(post.generate(ctx({...defaults(post.generator), height: 5})))).toEqual([1, 5, 1])
        expect(() => grammarModule('// @size 1 x 1 x 1\nattr height = 2\nStart --> A', '{}', {name: 'post'})).toThrow('height')
    })
    test('the module for any grammar finds the rule, and takes a height; a saved one with its root still builds', async() => {
        const of = (params: object) => sizeOf(generate(ctx({...defaults(generator), width: 1, depth: 1, ...params})))
        expect(await of({grammar: 'Start --> I("Box")', height: 2})).toEqual([1, 2, 1])
        expect(await of({grammar: 'Lot --> Extrude(3) I("Box")', root: 'Lot', height: undefined})).toEqual([1, 3, 1])
    })
})
