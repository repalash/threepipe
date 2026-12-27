/**
 * Sketch and block views of a grammar (lib/grammar/sketch.ts): what `final` says, what `show` draws, that a sketch loads
 * nothing, keeps the building's main size and has one material, and that a box's lines are its twelve edges only.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {grammarModule} from '../../../generators/src/model-grammar.js'
import {isFinal, parseGrammarRegistry, resolveShow, sketchGeometry} from '../../../generators/src/lib/grammar/index.js'
// @ts-expect-error a script without types
import {grammarNames, readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

let imports = 0
const viewer = {import: async(u: string) => {
    imports++
    return u.endsWith('.pmat') ? new tp.PhysicalMaterial() : new tp.Group().add(new tp.Mesh(new tp.BoxGeometry(2, 3, 2), new tp.PhysicalMaterial()))
}}

async function build(name: string, params: Record<string, unknown>, final?: unknown) {
    const {text, registry: own} = readGrammar(name), registry = final ? {...own, final} : own
    const mod = grammarModule(text, registry, {name})
    const all = Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]) => [k, p.default]))
    return mod.generate({params: {...all, ...params}, seed: 7, viewer, provided: {threepipe: tp}} as any)
}
const meshes = (o: import('threepipe').Object3D) => {
    const out: any[] = []
    o.traverse((c: any) => { if (c.isMesh) out.push(c) })
    return out
}

describe('what is final', () => {
    test('nothing by default, all with true, the attr ranges otherwise', () => {
        expect(isFinal(undefined, {})).toBe(false)
        expect(isFinal(true, {})).toBe(true)
        expect(isFinal({Age: [0, 1]}, {Age: 1})).toBe(true)
        expect(isFinal({Age: [0, 1]}, {Age: 2})).toBe(false)
        expect(isFinal({Age: [0, 1]}, {})).toBe(false)
    })
    test('auto draws the final ones as made and the others as sketches', () => {
        expect(resolveShow('auto', true, {})).toBe('full')
        expect(resolveShow('auto', undefined, {})).toBe('sketch')
        expect(resolveShow(undefined, undefined, {})).toBe('full')
        expect(() => resolveShow('lines', true, {})).toThrow(/show is one of/)
    })
    test('a registry\'s final is checked', () => {
        expect(() => parseGrammarRegistry({final: {Age: [0]}})).toThrow(/registry\.final\.Age/)
        expect(() => parseGrammarRegistry({final: 'yes'})).toThrow()
    })
})

const top = (o: any) => new tp.Box3().setFromObject(o, true).max.y

describe('the sketch', () => {
    test('a box shows its twelve edges and not its faces\' diagonals', () => {
        const g = sketchGeometry(tp as any, new tp.BoxGeometry(1, 1, 1) as any), e = g.attributes.edge
        // a side is drawn where its opposite corner's coordinate is 0 at both its ends
        let drawn = 0
        for (let t = 0; t < e.count; t += 3) for (let c = 0; c < 3; c++) if (Math.min(e.getComponent(t, c), e.getComponent(t + 1, c), e.getComponent(t + 2, c)) === 0) drawn++
        expect(e.count).toBe(36)
        expect(drawn).toBe(24) // each of the 12 edges by the two faces it is between
    })
    test('auto: the house is as made in its final ages, a sketch after them', async() => {
        const early = {Age: [0, 1]}
        expect((await build('rts-house', {show: 'auto', Age: 0}, early)).extras.show).toBe('full')
        expect((await build('rts-house', {show: 'auto', Age: 2}, early)).extras.show).toBe('sketch')
        // none of the game's own is marked final now
        for (const name of grammarNames().filter((n: string) => n.startsWith('rts-'))) expect(readGrammar(name).registry.final, name).toBeUndefined()
    })
    test('every grammar has a sketch and a block: one material, nothing loaded, its height kept', async() => {
        for (const name of grammarNames()) {
            imports = 0
            const s = await build(name, {show: 'sketch'}), b = await build(name, {show: 'block'})
            expect(imports, name).toBe(0)
            const ms = [...meshes(s.object), ...meshes(b.object)]
            expect(meshes(s.object).length, name).toBeGreaterThan(0)
            expect(new Set(ms.map(m => m.material)).size, name).toBe(1)
            for (const m of ms) expect(m.geometry.attributes.edge, name).toBeTruthy()
            expect(meshes(b.object).length, name).toBeLessThanOrEqual(2)
            if (process.env.PROBE) console.log(name.padEnd(20), 'terminals', s.extras.terminals, 'drawn', s.extras.drawn, 'meshes', meshes(s.object).length, 'height', top(s.object).toFixed(1), top(b.object).toFixed(1))
            if (meshes(b.object).length === 2) expect(Math.abs(top(s.object) - top(b.object)), name).toBeLessThan(0.7)
        }
    }, 60_000)
})
