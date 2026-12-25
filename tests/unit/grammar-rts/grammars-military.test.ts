/**
 * Gablecrown's military buildings (generators/grammars/rts-barracks, rts-range, rts-stable, rts-workshop): every
 * slider's range derives (as tests/unit/grammar/grammar-modules.test.ts derives the others), Age, Level and Wear change
 * the model as their grammars say, the contract's names (Banner, Glass, SmokeCap) are there, and each stays within the
 * game's budget (examples/grammar-rts/GRAMMARS.md: ≤ 100k triangles, ≤ 90 meshes, a warm build ≤ 60 ms, measured in
 * Node with grammarModule as tests/unit/grammar-rts/probe.test.ts does).
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {grammarModule} from '../../../generators/src/model-grammar.js'
import {grammarInterpreter, type GrammarText, parseGrammarText, scopeNew, type ShapeModel} from '../../../generators/src/lib/grammar/index.js'

const NAMES = ['rts-barracks', 'rts-range', 'rts-stable', 'rts-workshop']
const dir = join(import.meta.dirname, '../../../generators/grammars/')
const read = (name: string) => ({text: readFileSync(dir + name + '.cga', 'utf8'), registry: JSON.parse(readFileSync(dir + name + '.json', 'utf8'))})
const grammars = Object.fromEntries(NAMES.map(n => [n, parseGrammarText(read(n).text)])) as Record<string, GrammarText>

/** A grammar's model at attr values (the declared ones, then `attrs`) on its lot (or `lot`), as the module derives it */
function modelOf(name: string, attrs: Record<string, number>, seed = 1, lot?: [number, number]): ShapeModel {
    const g = grammars[name]
    const interp = grammarInterpreter(g)
    for (const a of g.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
    interp.seed = seed
    return interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [lot?.[0] ?? g.lot![0], 0, lot?.[1] ?? g.lot![1]]), g.root ?? 'Lot')
}
const count = (m: ShapeModel, id: string, mat?: string) => m.terminals.filter(t => t.mesh_id === id && (!mat || t.material?.id === mat)).length
const countMat = (m: ShapeModel, mat: string) => m.terminals.filter(t => t.material?.id === mat).length
/** The highest point of the model's terminals' scopes (their boxes' corners after rotation, approximately: the origin and the origin plus the rotated size) */
function top(m: ShapeModel): number {
    let y = 0
    for (const t of m.terminals) {
        const [x, yy, z, w] = t.scope.rotation, [sx, sy, sz] = t.scope.size
        // the rotated size vector's y: (q · v · q⁻¹).y for v = (sx, sy, sz)
        const ry = 2 * (x * yy + w * z) * sx + (1 - 2 * (x * x + z * z)) * sy + 2 * (yy * z - w * x) * sz
        y = Math.max(y, t.scope.position[1], t.scope.position[1] + ry)
    }
    return y
}

describe('every slider\'s range derives', () => {
    // each module at each parameter's min and max (the others at their defaults); the lot's four corners alone and with
    // each other parameter at its min and its max, and with all of them at their mins and at their maxes; on three seeds
    test.each(NAMES)('%s', name => {
        const {text, registry} = read(name)
        const {generator} = grammarModule(text, registry, {name})
        const grammar = grammars[name]
        const params = generator.params
        const defaults = Object.fromEntries(Object.entries(params).map(([k, p]) => [k, p.default as number]))
        const others = Object.keys(params).filter(k => k !== 'width' && k !== 'depth')
        const corners = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => ({
            width: a ? params.width.max! : params.width.min!, depth: b ? params.depth.max! : params.depth.min!,
        }))
        const runs: Record<string, number>[] = [
            ...Object.entries(params).flatMap(([k, p]) => [{...defaults, [k]: p.min!}, {...defaults, [k]: p.max!}]),
            ...corners.flatMap(c => [
                {...defaults, ...c},
                ...others.flatMap(k => [{...defaults, ...c, [k]: params[k].min!}, {...defaults, ...c, [k]: params[k].max!}]),
                {...defaults, ...Object.fromEntries(others.map(k => [k, params[k].min!])), ...c},
                {...defaults, ...Object.fromEntries(others.map(k => [k, params[k].max!])), ...c},
            ]),
            // and every age at each level, at either end of Wear (the ages' and levels' own layouts)
            ...[0, 1, 2, 3].flatMap(Age => [0, 1, 2].flatMap(Level => [0, 1].map(Wear => ({...defaults, Age, Level, Wear})))),
        ]
        const failed: string[] = []
        for (const ps of runs) {
            for (const seed of [generator.seed, generator.seed + 1, generator.seed + 2]) {
                const interp = grammarInterpreter(grammar)
                for (const a of grammar.attrs) interp.setAttr(a.name, ps[a.name])
                interp.seed = seed
                try {
                    interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [ps.width, 0, ps.depth]), grammar.root ?? 'Lot')
                } catch (e) {
                    failed.push(`${JSON.stringify(ps)} seed ${seed}: ${(e as Error).message}`)
                }
            }
        }
        expect(failed.slice(0, 5)).toEqual([])
    }, 180_000)
})

describe('the contract', () => {
    test.each(NAMES)('%s: the common attrs with the contract\'s ranges, the 14 m lot, the culture presets', name => {
        const {text, registry} = read(name)
        const {generator} = grammarModule(text, registry, {name})
        const p = generator.params
        expect(Object.keys(p)).toEqual(['Age', 'Level', 'Wear', 'Wealth', 'Culture', 'Stone', 'Grass', 'width', 'depth'])
        expect(p.Age).toMatchObject({default: 0, min: 0, max: 3, step: 1})
        expect(p.Level).toMatchObject({default: 0, min: 0, max: 2, step: 1})
        expect(p.Wear).toMatchObject({default: 0.2, min: 0, max: 1, step: 0.05})
        expect(p.Wealth).toMatchObject({default: 0.4, min: 0, max: 1, step: 0.05})
        expect(p.Culture).toMatchObject({default: 0, min: 0, max: 2, step: 1})
        expect(p.Stone).toMatchObject({default: 0.3, min: 0, max: 1, step: 0.05})
        expect(p.Grass).toMatchObject({default: 0.5, min: 0, max: 2, step: 0.1})
        expect(p.width).toMatchObject({default: 14, min: 10.5, max: 28})
        expect(p.depth).toMatchObject({default: 14, min: 10.5, max: 28})
        // (a preset is the values of every attr: the declared ones, then the style's)
        expect(Object.keys(generator.presets!)).toEqual(['Lowland', 'Northern', 'Southern'])
        expect(Object.values(generator.presets!).map(v => v.Culture)).toEqual([0, 1, 2])
        expect(registry.materials.Banner).toEqual({color: '#b8322a', roughness: 0.85})
        expect(registry.materials.Glass.color).toBeDefined()
        expect(registry.pieces.SmokeCap.gen).toBe('bevel')
    })

    test.each(NAMES)('%s: a banner of at least 1 × 0.6 m at every age, more with the ages; glass from Age 2; inside the lot', name => {
        for (const seed of [1, 2, 3]) {
            const banners = [0, 1, 2, 3].map(Age => {
                const m = modelOf(name, {Age}, seed)
                const big = m.terminals.filter(t => t.material?.id === 'Banner' && t.scope.size[0] >= 1 && Math.max(t.scope.size[1], t.scope.size[2]) >= 0.6)
                expect(big.length, `Age ${Age} seed ${seed}`).toBeGreaterThan(0)
                if (Age >= 2) expect(countMat(m, 'Glass'), `Age ${Age}`).toBeGreaterThan(0)
                // nothing beyond the lot (14 m, centred at 7) but overhangs: every scope's origin within 0.6 m of it
                for (const t of m.terminals) {
                    expect(t.scope.position[0]).toBeGreaterThan(-0.6)
                    expect(t.scope.position[0]).toBeLessThan(14.6)
                    expect(t.scope.position[2]).toBeGreaterThan(-0.6)
                    expect(t.scope.position[2]).toBeLessThan(14.6)
                }
                return countMat(m, 'Banner')
            })
            expect(banners[3], `seed ${seed}: ${banners}`).toBeGreaterThan(banners[0])
        }
    })

    test('a SmokeCap on a chimney or a smoke hole: the barracks at every age, the others from Age 2', () => {
        for (const Age of [0, 1, 2, 3]) {
            expect(count(modelOf('rts-barracks', {Age}), 'SmokeCap'), `Age ${Age}`).toBeGreaterThan(0)
            for (const name of ['rts-range', 'rts-stable', 'rts-workshop']) {
                if (Age >= 2) expect(count(modelOf(name, {Age}), 'SmokeCap'), `${name} Age ${Age}`).toBeGreaterThan(0)
            }
        }
    })
})

describe('Age: each age changes the silhouette and the materials', () => {
    test.each(NAMES)('%s: taller with the ages; thatch, then tile, then slate; timber, then stone, then cut stone', name => {
        for (const seed of [1, 2, 3]) {
            const m = [0, 1, 2, 3].map(Age => modelOf(name, {Age, Wear: 0}, seed))
            const h = m.map(top)
            expect(h[3], `seed ${seed}: ${h}`).toBeGreaterThan(h[2])
            expect(h[2], `seed ${seed}: ${h}`).toBeGreaterThan(h[0] + 1)
            // the roofs (lowland): thatch at Age 0, clay tile at 1 and 2, slate at 3
            expect(count(m[0], 'Thatch')).toBeGreaterThan(0)
            expect(count(m[0], 'Tiles') + count(m[0], 'SlateTiles')).toBe(0)
            expect(count(m[1], 'Tiles')).toBeGreaterThan(0)
            expect(count(m[1], 'Thatch')).toBe(0)
            expect(count(m[3], 'SlateTiles', 'Slate')).toBeGreaterThan(0)
            // the walls: no stone at Age 0 (local stone 0.3), a stone plinth from Age 1, cut stone at Age 3
            expect(count(m[0], 'Plinth') + countMat(m[0], 'Ashlar')).toBe(0)
            expect(count(m[1], 'Plinth')).toBeGreaterThan(0)
            expect(countMat(m[2], 'Ashlar')).toBe(0)
            expect(countMat(m[3], 'Ashlar')).toBeGreaterThan(10)
            // the yard's ground: grass, then cobbles (Age 2), then paving (Age 3)
            expect(m.map(x => x.terminals.find(t => t.mesh_id === 'Ground')!.material!.id)).toEqual(['Grass', 'Grass', 'Cobbles', 'Paving'])
            // gilded finials and flags at Age 3
            expect(countMat(m[3], 'Gold')).toBeGreaterThan(countMat(m[0], 'Gold'))
        }
    })

    test('the cultures: northern turf and shingles and steeper roofs, southern hips; logs and ochre plaster', () => {
        for (const name of NAMES) {
            const north = modelOf(name, {Culture: 1, Wear: 0}), south = modelOf(name, {Culture: 2, Wear: 0}), low = modelOf(name, {Wear: 0})
            expect(count(north, 'Turf')).toBeGreaterThan(0)
            expect(count(north, 'LogWall')).toBeGreaterThan(0)
            expect(count(modelOf(name, {Culture: 1, Age: 1}), 'Shingles')).toBeGreaterThan(0)
            expect(countMat(modelOf(name, {Culture: 2, Age: 1}), 'PlasterOchre')).toBeGreaterThan(0)
            // a southern roof is hipped (no gable ends), lower than a lowland one
            expect(count(south, 'Gable')).toBeLessThan(count(low, 'Gable'))
            expect(top(north)).toBeGreaterThan(top(low) - 0.01)
        }
    })

    test('each building its own: the barracks\' corner tower, the range\'s gallery and fletcher\'s house, the stable\'s cupolas, the workshop\'s gantry', () => {
        const at = (name: string, Age: number) => modelOf(name, {Age, Wear: 0})
        // the barracks: a tower over 17 m with a gilded finial at Age 3; battlements on the wall
        expect(top(at('rts-barracks', 3))).toBeGreaterThan(17)
        expect(count(at('rts-barracks', 3), 'Block')).toBeGreaterThan(40)
        expect(count(at('rts-barracks', 2), 'Block')).toBe(0)
        // the barracks' palisade of stakes at Age 0 and 1, gone at 2
        expect(count(at('rts-barracks', 0), 'Stake')).toBeGreaterThan(100)
        expect(count(at('rts-barracks', 2), 'Stake')).toBe(0)
        // the range: two storeys of a house at Age 2 (a door and windows), an arcade of stone piers at Age 3
        expect(count(at('rts-range', 2), 'Door')).toBeGreaterThan(count(at('rts-range', 1), 'Door'))
        expect(count(at('rts-range', 3), 'Slab', 'Ashlar')).toBeGreaterThan(count(at('rts-range', 2), 'Slab', 'Ashlar') + 5)
        // the stable: a stable block of stall doors from Age 2; a clock and a weather-vane cupola at Age 3
        expect(count(at('rts-stable', 2), 'Door')).toBeGreaterThan(count(at('rts-stable', 1), 'Door') + 3)
        expect(countMat(at('rts-stable', 3), 'Gold')).toBeGreaterThan(4)
        // the workshop: an open shed of posts at Age 0, walls from Age 2, the gantry and its hoist from Age 2
        expect(count(at('rts-workshop', 2), 'Rope')).toBeGreaterThan(count(at('rts-workshop', 1), 'Rope'))
        expect(count(at('rts-workshop', 0), 'Wheel')).toBeGreaterThanOrEqual(4)
    })
})

describe('Level and Wear', () => {
    test('Level adds: racks and dummies and a wing; targets; stalls, troughs and racks; engines and stacks', () => {
        for (const seed of [1, 2, 3]) {
            const lv = (name: string, Level: number, Age = 0) => modelOf(name, {Level, Age, Wear: 0}, seed)
            // the barracks: more racks and dummies and the armoury (Level 1), the second hall wing (Level 2)
            expect(count(lv('rts-barracks', 1), 'Spear')).toBeGreaterThan(count(lv('rts-barracks', 0), 'Spear'))
            expect(count(lv('rts-barracks', 1), 'DummyHay')).toBeGreaterThan(count(lv('rts-barracks', 0), 'DummyHay'))
            expect(count(lv('rts-barracks', 1), 'Shield')).toBeGreaterThan(count(lv('rts-barracks', 0), 'Shield'))
            for (const Age of [0, 1, 2, 3]) expect(count(lv('rts-barracks', 2, Age), 'Door'), `Age ${Age}`).toBeGreaterThan(count(lv('rts-barracks', 1, Age), 'Door'))
            expect(count(lv('rts-range', 1), 'Boss')).toBeGreaterThan(count(lv('rts-range', 0), 'Boss'))
            expect(count(lv('rts-range', 2), 'Boss')).toBeGreaterThan(count(lv('rts-range', 1), 'Boss'))
            expect(count(lv('rts-stable', 1), 'Partition')).toBeGreaterThan(count(lv('rts-stable', 0), 'Partition'))
            expect(count(lv('rts-stable', 2), 'Partition')).toBeGreaterThan(count(lv('rts-stable', 1), 'Partition'))
            expect(count(lv('rts-stable', 2, 2), 'Door')).toBeGreaterThan(count(lv('rts-stable', 0, 2), 'Door'))
            expect(count(lv('rts-stable', 2), 'HayBale')).toBeGreaterThan(count(lv('rts-stable', 0), 'HayBale'))
            expect(count(lv('rts-workshop', 1), 'Wheel')).toBeGreaterThan(count(lv('rts-workshop', 0), 'Wheel'))
            expect(count(lv('rts-workshop', 2), 'Wheel')).toBeGreaterThan(count(lv('rts-workshop', 1), 'Wheel'))
            expect(count(lv('rts-workshop', 1), 'StackBeam')).toBeGreaterThan(count(lv('rts-workshop', 0), 'StackBeam'))
        }
    })

    test('Wear damages: holes in the roofs and charred timbers at 0.5, more at 0.9; rubble; nothing of it when new', () => {
        for (const name of NAMES) {
            for (const Age of [0, 1, 2, 3]) {
                for (const seed of [1, 2]) {
                    const w = [0, 0.5, 0.9].map(Wear => modelOf(name, {Age, Wear}, seed))
                    const holes = w.map(m => count(m, 'Block', 'Soot'))
                    const rubble = w.map(m => count(m, 'Rubble'))
                    const charred = w.map(m => countMat(m, 'Charred'))
                    const tag = `${name} Age ${Age} seed ${seed}`
                    expect(holes[0], tag).toBe(0)
                    expect(rubble[0], tag).toBe(0)
                    expect(holes[2], `${tag}: ${holes}`).toBeGreaterThan(holes[1])
                    expect(holes[1], `${tag}: ${holes}`).toBeGreaterThan(0)
                    expect(rubble[1], tag).toBeGreaterThan(0)
                    expect(charred[2], `${tag}: ${charred}`).toBeGreaterThan(charred[0] + 10)
                }
            }
        }
    })
})

describe('the budget', () => {
    let tp: typeof import('threepipe')
    beforeAll(async() => {
        tp = await import('threepipe')
    }, 60_000)
    /** A Node stand-in for the viewer's import: catalog materials as plain ones */
    const viewer = {import: async(u: string) => {
        if (u.endsWith('.pmat')) return new tp.PhysicalMaterial()
        return new tp.Group().add(new tp.Mesh(new tp.BoxGeometry(1, 1, 1), new tp.PhysicalMaterial()))
    }}
    /** The module's object at params: its meshes, triangles and (the median of three warm builds) build time */
    async function measure(mod: ReturnType<typeof grammarModule>, params: Record<string, number>) {
        const all: any = {...Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]) => [k, p.default])), ...params}
        const times: number[] = []
        let out: any
        for (let k = 0; k < 4; k++) {
            const t0 = performance.now()
            out = await mod.generate({params: all, seed: 1, viewer, provided: {threepipe: tp}} as any)
            if (k > 0) times.push(performance.now() - t0)
        }
        let meshes = 0, tris = 0
        const per: Record<string, number> = {}
        out.object.traverse((o: any) => {
            if (!o.isMesh) return
            meshes++
            const n = o.isInstancedMesh ? o.count : 1, g = o.geometry
            const t = (g.index ? g.index.count : g.attributes.position.count) / 3 * n
            tris += t
            const id = `${o.userData?.meshIds?.[0]}:${o.material?.name}`
            per[id] = (per[id] ?? 0) + t
        })
        const ms = times.sort((a, b) => a - b)[1]
        const box = new tp.Box3().setFromObject(out.object)
        return {meshes, tris: Math.round(tris), ms: Math.round(ms), terminals: out.extras.terminals as number, per, box}
    }

    test.each(NAMES)('%s: ≤ 100k triangles and ≤ 90 meshes at every age, level, culture and wear; a warm build ≤ 60 ms', async name => {
        const {text, registry} = read(name)
        const mod = grammarModule(text, registry, {name})
        const report: string[] = []
        for (const Age of [0, 1, 2, 3]) {
            const base = await measure(mod, {Age})
            report.push(`Age ${Age}: ${base.tris} triangles, ${base.meshes} meshes, ${base.ms} ms warm, ${base.terminals} terminals`)
            if (process.env.MIL_STATS) {
                console.log(name, report.at(-1), Object.entries(base.per).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}=${Math.round(v)}`).join(' '))
            }
            expect(base.tris, report.at(-1)).toBeLessThanOrEqual(100_000)
            expect(base.meshes, report.at(-1)).toBeLessThanOrEqual(90)
            expect(base.ms, report.at(-1)).toBeLessThanOrEqual(60)
            // nothing outside the lot (14 m, centred on the origin) but overhangs of at most 0.5 m
            expect(Math.max(-base.box.min.x, base.box.max.x, -base.box.min.z, base.box.max.z), report.at(-1)).toBeLessThanOrEqual(7.5)
            for (const extra of [{Level: 2, Wear: 0.9, Wealth: 1}, {Level: 2, Wear: 0.5, Wealth: 1, Culture: 1, Stone: 1}, {Level: 2, Wealth: 1, Culture: 2}, {Level: 1, Wear: 0.7, Culture: 1, Grass: 2}]) {
                const m = await measure(mod, {Age, ...extra})
                const tag = `${name} Age ${Age} ${JSON.stringify(extra)}: ${m.tris} triangles, ${m.meshes} meshes, ${m.ms} ms`
                if (process.env.MIL_STATS) console.log(tag)
                expect(m.tris, tag).toBeLessThanOrEqual(100_000)
                expect(m.meshes, tag).toBeLessThanOrEqual(90)
                expect(Math.max(-m.box.min.x, m.box.max.x, -m.box.min.z, m.box.max.z), tag).toBeLessThanOrEqual(7.5)
                // (a generous bound off the default lot: a blow-up, not a measurement)
                expect(m.ms, tag).toBeLessThanOrEqual(120)
            }
        }
        console.log(name + '\n  ' + report.join('\n  '))
    }, 120_000)
})
