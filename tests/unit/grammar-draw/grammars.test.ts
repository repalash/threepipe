/**
 * The drawn things' grammars (generators/grammars/draw-*.cga): each derives over its range, a wall module has its
 * posts where asked, a carriage has wheels every ~1.6 m and windows between its pillars, a field its rows.
 */
import {describe, expect, test} from 'vitest'
import {grammarInterpreter, parseGrammarText, scopeFromFootprint, scopeNew, type ShapeModel} from '../../../generators/src/lib/grammar/index.js'
import {readGrammar} from '../../../generators/build-grammars.mjs'

function derive(name: string, attrs: Record<string, number>, w: number, d: number, seed = 1, footprint?: [number, number][]): ShapeModel {
    const g = parseGrammarText(readGrammar(name).text)
    const interp = grammarInterpreter(g)
    for (const a of g.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
    interp.seed = seed
    return interp.derive(footprint ? scopeFromFootprint(footprint) : scopeNew([0, 0, 0], [0, 0, 0, 1], [w, 0, d]), g.root ?? 'Lot')
}
/** An L with a 45° cut (a drawn island's corners) */
const L: [number, number][] = [[0, 0], [14, 0], [14, 5], [10, 9], [6, 9], [6, 14], [0, 14]]
const count = (m: ShapeModel, id: string) => m.terminals.filter(t => t.mesh_id === id).length

describe('the drawn grammars', () => {
    test('a wall module: posts at the ends asked for, none otherwise; any length from 0.5 to 8 m', () => {
        expect(count(derive('draw-wall', {PostA: 0, PostB: 0}, 2, 0.7), 'Pier')).toBe(0)
        expect(count(derive('draw-wall', {PostA: 1, PostB: 0}, 2, 0.7), 'Pier')).toBe(1)
        expect(count(derive('draw-wall', {PostA: 1, PostB: 1}, 2, 0.7), 'Pier')).toBe(2)
        for (const len of [0.5, 1, 2.3, 8]) expect(derive('draw-wall', {PostA: 1, PostB: 1}, len, 0.7).terminals.length).toBeGreaterThan(2)
    })
    test('a carriage: wheels every ~1.6 m (two a pair), windows between pillars, a coupling at each end', () => {
        for (const len of [3, 5, 8]) {
            const m = derive('draw-cart', {}, len, 2.4)
            const pairs = Math.max(2, Math.round((len - 0.5) / 1.6))
            expect(count(m, 'Wheel')).toBe(pairs * 2)
            expect(count(m, 'Coupling')).toBe(2)
            expect(count(m, 'Pane')).toBeGreaterThanOrEqual(2 * Math.max(1, Math.round((len - 0.24 - 0.36) / 1.1)))
        }
    })
    test('a field: ridges every 1.2 m with crops when grown, bare when not', () => {
        const ripe = derive('draw-field', {Growth: 0.8}, 12, 9.6)
        // (9.6 m less the headland: 8.4 m, 7 rows)
        expect(count(ripe, 'RidgeSoil')).toBe(7)
        expect(count(ripe, 'Tuft')).toBeGreaterThan(50)
        expect(count(derive('draw-field', {Growth: 0}, 12, 9.6), 'Tuft')).toBe(0)
    })
    test('a field on a drawn L: a headland ring, ridges clipped to the outline (none outside it)', () => {
        const m = derive('draw-field', {Growth: 0.8}, 0, 0, 1, L)
        expect(count(m, 'Headland')).toBe(L.length)
        expect(count(m, 'RidgeSoil')).toBeGreaterThan(8)
        for (const t of m.terminals) expect(t.scope.position[0]).toBeGreaterThan(-0.01)
    })
    test('a house on a drawn L: a wall for every edge, one door, windows, a roof over all of it; on any seed', () => {
        for (const seed of [1, 2, 3, 4, 5, 6]) {
            const m = derive('draw-house', {Storeys: 1, Yard: 1}, 0, 0, seed, L)
            expect(count(m, 'PlinthFace')).toBe(L.length)
            expect(count(m, 'Door')).toBe(1)
            expect(count(m, 'WinFrame')).toBeGreaterThan(6)
            expect(count(m, 'Roof')).toBeGreaterThanOrEqual(L.length - 2)
            expect(count(m, 'Yard')).toBe(L.length)
        }
        // two storeys: twice the windows, the same door
        const one = count(derive('draw-house', {Storeys: 1}, 0, 0, 1, L), 'WinFrame'), two = count(derive('draw-house', {Storeys: 2}, 0, 0, 1, L), 'WinFrame')
        expect(two).toBeGreaterThan(one * 1.6)
        // and on a plain rectangle lot
        expect(count(derive('draw-house', {}, 12, 9), 'PlinthFace')).toBe(4)
    })
    test('a house\'s wing (an arm of a drawn house): three quarters of a storey, no yard, walls and a roof; lower than the house', () => {
        const arm: [number, number][] = [[0, 0], [8, 0], [8, 3.2], [0, 3.2]]
        const wing = derive('draw-house', {Storeys: 0.75, Yard: 0}, 0, 0, 1, arm), house = derive('draw-house', {Storeys: 1, Yard: 0}, 0, 0, 1, arm)
        expect(count(wing, 'PlinthFace')).toBe(4)
        expect(count(wing, 'Yard')).toBe(0)
        expect(count(wing, 'Roof')).toBeGreaterThanOrEqual(2)
        const top = (m: ShapeModel, id: string) => Math.max(...m.terminals.filter(t => t.mesh_id === id).map(t => t.scope.position[1]))
        expect(top(wing, 'Roof')).toBeLessThan(top(house, 'Roof') - 0.5)
    })
    test('a road: kerbs and verges each side of the way', () => {
        const m = derive('draw-road', {}, 2, 4)
        expect(count(m, 'Kerb')).toBe(2)
        expect(count(m, 'Verge')).toBe(2)
        expect(count(m, 'Way')).toBe(1)
    })
})
