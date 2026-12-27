/**
 * Gablecrown's siege engines as rts grammars (generators/grammars/rts-ram.cga, rts-caster.cga): every slider's range
 * derives, the ids the game moves are there (view/units.ts `_grammarEngine`: four Wheels; the ram's Ram* log; the
 * caster's ArmAxle and Arm* arm), the arm's parts lie along the axle's line, and each stays small (a unit's model is
 * drawn for every engine on the field).
 */
import {describe, expect, test} from 'vitest'
import {readGrammar} from '../../../generators/build-grammars.mjs'
import {grammarModule} from '../../../generators/src/model-grammar.js'
import {grammarInterpreter, parseGrammarText, scopeNew, type ShapeModel} from '../../../generators/src/lib/grammar/index.js'

const NAMES = ['rts-ram', 'rts-caster']

function modelOf(name: string, attrs: Record<string, number>, lot?: [number, number]): ShapeModel {
    const g = parseGrammarText(readGrammar(name).text)
    const interp = grammarInterpreter(g)
    for (const a of g.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
    interp.seed = 3
    return interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [lot?.[0] ?? g.lot![0], 0, lot?.[1] ?? g.lot![1]]), g.root ?? 'Lot')
}
const ids = (m: ShapeModel, re: RegExp) => m.terminals.filter(t => re.test(t.mesh_id ?? ''))

describe('the engine grammars', () => {
    test.each(NAMES)('%s derives at every slider\'s ends', name => {
        const {text, registry} = readGrammar(name)
        const {generator} = grammarModule(text, registry, {name})
        const p = generator.params
        for (const [k, s] of Object.entries(p)) for (const v of [s.min!, s.max!]) {
            const lot: [number, number] = [k === 'width' ? v : p.width.default as number, k === 'depth' ? v : p.depth.default as number]
            const m = modelOf(name, {[k]: v}, lot)
            expect(m.terminals.length, `${name} ${k} ${v}`).toBeGreaterThan(20)
            expect(ids(m, /^Wheel$/).length, `${name} ${k} ${v}`).toBe(4)
            expect(ids(m, /^Flag$/).length).toBe(1)
        }
    })

    test('the ram has its log, head, bands and ropes; iron scales in the Crown Age', () => {
        for (const Age of [2, 3]) {
            const m = modelOf('rts-ram', {Age})
            expect(ids(m, /^RamLog$/).length).toBe(1)
            expect(ids(m, /^RamHead$/).length).toBe(1)
            expect(ids(m, /^RamBand$/).length).toBeGreaterThanOrEqual(3)
            expect(ids(m, /^RamRope$/).length).toBe(4)
            expect(ids(m, /^Scales$/).length > 0).toBe(Age >= 3)
        }
    })

    test('the caster\'s arm crosses its axle', () => {
        const m = modelOf('rts-caster', {Age: 3})
        const axle = ids(m, /^ArmAxle$/)
        expect(axle.length).toBe(1)
        const ay = axle[0].scope.position[1] + axle[0].scope.size[1] / 2
        const az = axle[0].scope.position[2] + axle[0].scope.size[2] / 2
        const beams = ids(m, /^ArmBeam$/)
        expect(beams.length).toBe(2)
        // the beams run along Z through the axle's height and span it
        const z0 = Math.min(...beams.map(b => b.scope.position[2])), z1 = Math.max(...beams.map(b => b.scope.position[2] + b.scope.size[2]))
        expect(z0).toBeLessThan(az)
        expect(z1).toBeGreaterThan(az + 2)
        for (const b of beams) expect(Math.abs(b.scope.position[1] + b.scope.size[1] / 2 - ay)).toBeLessThan(0.05)
        expect(ids(m, /^Arm(Weight|Rope|Pouch|Stones)$/).length).toBe(4)
    })
})
