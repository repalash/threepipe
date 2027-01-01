/**
 * The house family (generators/grammars/house.cga): its seed picks structure. Every structural option is reachable
 * (many seeds over the cultures and wealth), the structural signatures (plan, storeys, roof, walls, door, chimneys)
 * of 100 seeds are mostly distinct, a seed derives the same house twice, every choice is coherent (one roof kind,
 * one wall kind, one cover a house). The options are read from the terminals' labels, each choice's on the pieces no
 * later choice labels. And the generated pieces clipped to a roof face's outline (pieces-mesh.ts `pieceShape`) stay
 * inside it.
 */
import {describe, expect, test} from 'vitest'
import {
    generatePiece, grammarInterpreter, parseGrammarText, profileOutline, scopeNew, type ShapeModel,
} from '../../../generators/src/lib/grammar/index.js'
import {canon} from './canon.js'
// @ts-expect-error a script without types
import {readGrammar} from '../../../generators/build-grammars.mjs'

const grammar = parseGrammarText(readGrammar('house').text)

function derive(seed: number, attrs: Record<string, number> = {}): ShapeModel {
    const interp = grammarInterpreter(grammar)
    for (const a of grammar.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
    interp.seed = seed
    return interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [attrs.width ?? grammar.lot![0], 0, attrs.depth ?? grammar.lot![1]]), 'Lot')
}

const labelsOf = (m: ShapeModel) => new Set(m.terminals.map(t => t.label).filter((l): l is string => !!l))
const of = (labels: Set<string>, prefix: string) => [...labels].filter(l => l.startsWith(prefix)).sort()

/** Every option of each structural choice, as its label */
const OPTIONS: Record<string, string[]> = {
    plan: ['rect', 'outshut', 'L', 'T', 'annex'],
    storeys: ['1', '1.5', '2', 'jetty'],
    roof: ['gable', 'hip', 'halfhip', 'saltbox'],
    cover: ['thatch', 'oldthatch', 'shingles', 'turf'],
    walls: ['plaster', 'brick', 'stone', 'log'],
    frame: ['braces', 'studs', 'cross'],
    door: ['centre', 'side', 'gable'],
    leaf: ['plank', 'two'],
    chimney: ['hole', 'end', 'central', 'two'],
    yard: ['garden', 'woodshed', 'woodpile', 'haystack', 'pen', 'cart', 'well', 'tree', 'shrub', 'barrels'],
}

describe('the house family', () => {
    test('every option of every choice is reachable (60 seeds in each culture, poor and rich)', () => {
        const seen = new Set<string>()
        for (const Culture of [0, 1, 2]) {
            for (const Wealth of [0.1, 0.9]) {
                for (let seed = 0; seed < 60; seed++) for (const l of labelsOf(derive(seed, {Culture, Wealth}))) seen.add(l)
            }
        }
        for (const [choice, options] of Object.entries(OPTIONS)) {
            for (const o of options) expect(seen.has(`${choice}-${o}`), `${choice}-${o}`).toBe(true)
        }
        expect(seen.has('dormer')).toBe(true)
        expect(seen.has('porch')).toBe(true)
        expect(seen.has('canopy')).toBe(true)
    })

    test('the seed picks structure: of 100 seeds, at least 80 structural signatures (plan, storeys, roof, walls, door, chimneys)', () => {
        const signatures = new Set<string>()
        for (let seed = 0; seed < 100; seed++) {
            const labels = labelsOf(derive(seed))
            signatures.add(['plan-', 'storeys-', 'roof-', 'walls-', 'door-', 'chimney-'].map(p => of(labels, p).join('+')).join(' '))
        }
        // measured: 92 at the defaults (86 to 96 over the cultures, wealth and lot sizes)
        expect(signatures.size).toBeGreaterThanOrEqual(80)
    })

    test('coherent: one plan, roof kind, cover and wall kind a house (each choice a Pick that every part asks)', () => {
        for (let seed = 0; seed < 40; seed++) {
            const labels = labelsOf(derive(seed))
            expect(of(labels, 'plan-').length, `seed ${seed}`).toBe(1)
            expect(of(labels, 'cover-').length, `seed ${seed}`).toBe(1)
            expect(of(labels, 'walls-').length, `seed ${seed}`).toBe(1)
            expect(of(labels, 'door-').length, `seed ${seed}`).toBe(1)
            // the main block's roof (wings and annexes are gables, unlabelled)
            expect(of(labels, 'roof-').length, `seed ${seed}`).toBe(1)
            expect(of(labels, 'chimney-').length, `seed ${seed}`).toBe(1)
        }
    })

    test('a seed derives the same house again; another seed another', () => {
        expect(canon({model: derive(5)})).toBe(canon({model: derive(5)}))
        expect(canon({model: derive(5)})).not.toBe(canon({model: derive(6)}))
    })

    test('Wealth: the richer have more storeys and windows, shingles and porches, fewer smoke holes', () => {
        const count = (Wealth: number, label: string) => {
            let n = 0
            for (let seed = 0; seed < 60; seed++) if (labelsOf(derive(seed, {Wealth})).has(label)) n++
            return n
        }
        for (const [label, richer] of [['storeys-1', false], ['cover-shingles', true], ['chimney-hole', false], ['walls-brick', true], ['porch', true]] as const) {
            const poor = count(0, label), rich = count(1, label)
            expect(richer ? rich > poor : rich < poor, `${label}: poor ${poor}, rich ${rich}`).toBe(true)
        }
        const windows = (Wealth: number) => [0, 1, 2, 3, 4].reduce((n, seed) => n + derive(seed, {Wealth}).terminals.filter(t => t.mesh_id === 'Glass').length, 0)
        expect(windows(1)).toBeGreaterThan(windows(0))
    })
})

describe('pieces clipped to a face\'s outline', () => {
    const profiles = [
        {Triangle: {peak_offset: 0.5}}, {Triangle: {peak_offset: 0.3}}, {Trapezoid: {top_width: 0.4, offset_x: 0.3}},
        {Polygon: [[0, 0], [1, 0], [1, 0.5], [0.8, 1], [0.2, 1], [0, 0.5]] as [number, number][]},
    ]
    test.each(['thatch', 'tiles', 'stones'] as const)('%s: every vertex inside the outline (its bounds still the box)', gen => {
        const size = [4, 2.5, 0.3]
        for (const profile of profiles) {
            const m = generatePiece({gen}, size, 3, profile)
            const outline = profileOutline(profile)!
            // the outline's left and right at a height, as fractions of the box
            const edges = (t: number) => {
                let lo = Infinity, hi = -Infinity
                for (let i = 0; i < outline.length; i++) {
                    const a = outline[i], b = outline[(i + 1) % outline.length]
                    if (t < Math.min(a[1], b[1]) - 1e-9 || t > Math.max(a[1], b[1]) + 1e-9) continue
                    const xs = Math.abs(b[1] - a[1]) < 1e-12 ? [a[0], b[0]] : [a[0] + (b[0] - a[0]) * (t - a[1]) / (b[1] - a[1])]
                    for (const x of xs) {
                        lo = Math.min(lo, x)
                        hi = Math.max(hi, x)
                    }
                }
                return [lo, hi]
            }
            for (let i = 0; i < m.positions.length; i += 3) {
                const t = (m.positions[i + 1] + size[1] / 2) / size[1], x = (m.positions[i] + size[0] / 2) / size[0]
                const [lo, hi] = edges(Math.min(Math.max(t, 0), 1))
                expect(x, `${JSON.stringify(profile)} vertex ${i / 3}`).toBeGreaterThanOrEqual(lo - 1e-4)
                expect(x, `${JSON.stringify(profile)} vertex ${i / 3}`).toBeLessThanOrEqual(hi + 1e-4)
            }
        }
    })

    test('a rectangle (or no profile) is not clipped: the same mesh', () => {
        const a = generatePiece({gen: 'thatch'}, [3, 2, 0.4], 1), b = generatePiece({gen: 'thatch'}, [3, 2, 0.4], 1, 'Rectangle')
        expect(Array.from(b.positions)).toEqual(Array.from(a.positions))
    })
})

describe('the cottage and the house adapt to their lots', () => {
    const cottage = parseGrammarText(readGrammar('cottage').text)
    const deriveOf = (g: typeof grammar, seed: number, attrs: Record<string, number>) => {
        const interp = grammarInterpreter(g)
        for (const a of g.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
        interp.seed = seed
        return interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [attrs.width ?? g.lot![0], 0, attrs.depth ?? g.lot![1]]), 'Lot')
    }
    // the building's own pieces (not the yard's: those are inside by their splits)
    const BUILDING = new Set(['Plinth', 'Infill', 'Timber', 'WallStones', 'LogWall', 'Thatch', 'Shingles', 'Turf', 'Ridge', 'ChimneyStones'])

    test.each([['cottage', 6, 6], ['cottage', 6, 36], ['cottage', 48, 6], ['house', 8, 8], ['house', 8, 48], ['house', 60, 8]] as const)(
        '%s on %d × %d m: the building stays inside the lot (its eaves inside the fence)', (name, width, depth) => {
            const g = name === 'cottage' ? cottage : grammar
            for (let seed = 0; seed < 6; seed++) {
                for (const t of deriveOf(g, seed, {width, depth}).terminals) {
                    if (!BUILDING.has(t.mesh_id)) continue
                    // the scope's corners (its rotation applied) inside the lot, give or take the fence's depth
                    const [qx, qy, qz, qw] = t.scope.rotation
                    for (const c of [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]]) {
                        const v = [c[0] * t.scope.size[0], c[1] * t.scope.size[1], c[2] * t.scope.size[2]]
                        // q · v (a unit quaternion)
                        const ix = qw * v[0] + qy * v[2] - qz * v[1], iy = qw * v[1] + qz * v[0] - qx * v[2], iz = qw * v[2] + qx * v[1] - qy * v[0], iw = -qx * v[0] - qy * v[1] - qz * v[2]
                        const x = t.scope.position[0] + ix * qw + iw * -qx + iy * -qz - iz * -qy
                        const z = t.scope.position[2] + iz * qw + iw * -qz + ix * -qy - iy * -qx
                        expect(x, `${t.mesh_id} seed ${seed}`).toBeGreaterThan(-0.15)
                        expect(x, `${t.mesh_id} seed ${seed}`).toBeLessThan(width + 0.15)
                        expect(z, `${t.mesh_id} seed ${seed}`).toBeGreaterThan(-0.15)
                        expect(z, `${t.mesh_id} seed ${seed}`).toBeLessThan(depth + 0.15)
                    }
                }
            }
        })

    test('a small lot gets the simple plan; a big one every plan, and a yard that fills it', () => {
        for (let seed = 0; seed < 20; seed++) expect(labelsOf(deriveOf(grammar, seed, {width: 8, depth: 8})).has('plan-rect'), `seed ${seed}`).toBe(true)
        const plans = new Set<string>()
        for (let seed = 0; seed < 40; seed++) for (const l of labelsOf(deriveOf(grammar, seed, {width: 40, depth: 32}))) if (l.startsWith('plan-')) plans.add(l)
        expect([...plans].sort()).toEqual(['plan-L', 'plan-T', 'plan-annex', 'plan-outshut', 'plan-rect'])
        // the yard's pieces grow with the lot: trees, gardens, pens, haystacks (fields of cells)
        const yard = (g: typeof grammar, attrs: Record<string, number>) => deriveOf(g, 1, attrs).terminals.filter(t => ['Tree', 'Shrub', 'Haystack', 'Soil'].includes(t.mesh_id)).length
        expect(yard(grammar, {width: 60, depth: 48})).toBeGreaterThan(4 * yard(grammar, {width: 19, depth: 16}))
        expect(yard(cottage, {width: 48, depth: 36})).toBeGreaterThan(4 * Math.max(1, yard(cottage, {width: 14, depth: 12})))
    })

    test('a cottage\'s tall wall is two tiers with a loft beam; a deep narrow cottage turns its ridge back', () => {
        const beams = (attrs: Record<string, number>) => deriveOf(cottage, 7, attrs).terminals.filter(t => t.mesh_id === 'Timber' && t.scope.size[0] > 2).length
        // a sill and a plate on each of the four walls; a tall one adds the loft's beam on each
        expect(beams({WallH: 6}) - beams({WallH: 2.6})).toBe(4)
        // the ridge's roll along Z on a lot deeper than wide
        const ridge = deriveOf(cottage, 7, {width: 6, depth: 36}).terminals.filter(t => t.mesh_id === 'Ridge')
        expect(ridge.length).toBeGreaterThan(0)
        for (const r of ridge) expect(r.scope.size[2]).toBeGreaterThan(r.scope.size[0])
    })
})
