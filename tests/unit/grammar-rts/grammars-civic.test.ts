/**
 * Gablecrown's civic buildings (generators/grammars/rts-house, rts-hall, rts-farm, rts-granary, rts-market) and the
 * contract of examples/grammar-rts/GRAMMARS.md: every slider's range derives on three seeds (as
 * tests/unit/grammar/grammar-modules.test.ts derives the other modules); Age, Level, Wear (and the field's Growth)
 * change each model as its grammar means them to (read from the terminals' labels, materials and heights, over many
 * seeds); the owner's Banner, Glass and SmokeCap; nothing outside the lot but overhangs; the budget (triangles,
 * meshes, a warm build) at every age.
 * `PROBE=1` (or a list of names) prints each grammar's stats at each age (`PROBE_PARAMS` a JSON of parameters,
 * `PROBE_DETAIL=1` meshes per mesh id, `tris` triangles per mesh id).
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {grammarModule} from '../../../generators/src/model-grammar.js'
import {
    grammarInterpreter, parseGrammarText, quatMulVec3, scopeNew, type ShapeModel, type Terminal,
} from '../../../generators/src/lib/grammar/index.js'
// @ts-expect-error a script without types
import {readGrammar} from '../../../generators/build-grammars.mjs'

const NAMES = ['rts-house', 'rts-hall', 'rts-farm', 'rts-granary', 'rts-market']
/** The budget (GRAMMARS.md): triangles and meshes (InstancedMeshes and Meshes) at the default lot, any age */
const BUDGET: Record<string, {tris: number, meshes: number}> = {
    'rts-house': {tris: 100_000, meshes: 90},
    // (the hall's cased windows, sills and surrounds: a few meshes more at its richest)
    'rts-hall': {tris: 180_000, meshes: 100},
    'rts-farm': {tris: 40_000, meshes: 90},
    'rts-granary': {tris: 100_000, meshes: 90},
    'rts-market': {tris: 100_000, meshes: 90},
}
const SEEDS = Array.from({length: 24}, (_, i) => i)

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

/** A viewer's `import` with stand-ins: a catalog material without images, a model as a box */
const viewer = {
    import: async(u: string) => {
        if (u.endsWith('.pmat')) return new tp.PhysicalMaterial({map: new tp.Texture(), normalMap: new tp.Texture()})
        const m = new tp.Mesh(new tp.BoxGeometry(2, 3, 2), new tp.PhysicalMaterial())
        m.position.y = 1.5
        return new tp.Group().add(m)
    },
}

interface Stats {ms: number, meshes: number, tris: number, instances: number, byId: Record<string, number>}

/** Builds a module (its pieces made the first time: warm after), then measures the fastest of three warm builds */
async function measure(mod: ReturnType<typeof grammarModule>, params: Record<string, number>, seed: number): Promise<Stats> {
    const all: Record<string, number> = Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]) => [k, p.default as number]))
    Object.assign(all, params)
    const ctx = {params: all, seed, viewer, provided: {threepipe: tp}} as any
    await mod.generate(ctx)
    let ms = Infinity, object: any
    for (let i = 0; i < 3; i++) {
        const t0 = performance.now()
        object = (await mod.generate(ctx)).object
        ms = Math.min(ms, performance.now() - t0)
    }
    let meshes = 0, tris = 0, instances = 0
    const byId: Record<string, number> = {}
    object.traverse((o: any) => {
        if (!o.isMesh) return
        meshes++
        const n = o.isInstancedMesh ? o.count : 1
        instances += n
        const g = o.geometry
        const t = (g.index ? g.index.count : g.attributes.position.count) / 3 * n
        tris += t
        const id = (o.userData.meshIds?.[0] ?? '?') + '/' + (o.material?.name || '')
        byId[id] = (byId[id] ?? 0) + (process.env.PROBE_DETAIL === 'tris' ? t : 1)
    })
    return {ms, meshes, tris, instances, byId}
}

const grammars: Record<string, ReturnType<typeof parseGrammarText>> = {}
const grammarOf = (name: string) => grammars[name] ??= parseGrammarText(readGrammar(name).text)

/** A grammar's model at attr values (the declared ones, then `attrs`) on its lot (or `width`, `depth`) */
function derive(name: string, attrs: Record<string, number>, seed: number): ShapeModel {
    const grammar = grammarOf(name)
    const interp = grammarInterpreter(grammar)
    for (const a of grammar.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
    interp.seed = seed
    return interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [attrs.width ?? grammar.lot![0], 0, attrs.depth ?? grammar.lot![1]]), grammar.root ?? 'Lot')
}
const labels = (m: ShapeModel) => new Set(m.terminals.map(t => t.label).filter((l): l is string => !!l))
const has = (m: ShapeModel, label: string) => m.terminals.some(t => t.label === label)
const count = (m: ShapeModel, label: string) => m.terminals.filter(t => t.label === label).length
const countId = (m: ShapeModel, id: string) => m.terminals.filter(t => t.mesh_id === id).length
const damage = (m: ShapeModel) => [...labels(m)].filter(l => l.startsWith('wear-'))
/** The share of the seeds' models that pass */
const share = (name: string, attrs: Record<string, number>, pass: (m: ShapeModel) => boolean, seeds = SEEDS) =>
    seeds.filter(s => pass(derive(name, attrs, s))).length / seeds.length
/** The corners of a terminal's box in the lot's frame */
function corners(t: Terminal): number[][] {
    const out: number[][] = []
    const [sx, sy, sz] = t.scope.size
    for (const cx of [0, 1]) for (const cy of [0, 1]) for (const cz of [0, 1]) {
        const v = quatMulVec3(t.scope.rotation, [cx * sx, cy * sy, cz * sz])
        out.push([t.scope.position[0] + v[0], t.scope.position[1] + v[1], t.scope.position[2] + v[2]])
    }
    return out
}
const topOf = (ts: Terminal[]) => Math.max(...ts.flatMap(t => corners(t).map(c => c[1])))
const top = (m: ShapeModel) => topOf(m.terminals)
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

describe('every slider\'s range derives', () => {
    // each module at each parameter's min and max (the others at their defaults); the lot's four corners, alone and
    // with each other parameter at its min and its max, and with all of them at their mins and at their maxes; on
    // three seeds (grammar-modules.test.ts's runs)
    test.each(NAMES)('%s', name => {
        const {text, registry} = readGrammar(name)
        const {generator} = grammarModule(text, registry, {name})
        const grammar = grammarOf(name)
        const params = generator.params
        const defaults = Object.fromEntries(Object.entries(params).map(([k, p]) => [k, p.default as number]))
        const others = Object.keys(params).filter(k => k !== 'width' && k !== 'depth')
        const lotCorners = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => ({
            width: a ? params.width.max! : params.width.min!, depth: b ? params.depth.max! : params.depth.min!,
        }))
        const runs: Record<string, number>[] = [
            ...Object.entries(params).flatMap(([k, p]) => [{...defaults, [k]: p.min!}, {...defaults, [k]: p.max!}]),
            ...lotCorners.flatMap(c => [
                {...defaults, ...c},
                ...others.flatMap(k => [{...defaults, ...c, [k]: params[k].min!}, {...defaults, ...c, [k]: params[k].max!}]),
                {...defaults, ...Object.fromEntries(others.map(k => [k, params[k].min!])), ...c},
                {...defaults, ...Object.fromEntries(others.map(k => [k, params[k].max!])), ...c},
            ]),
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
        expect(failed).toEqual([])
    }, 120_000)

    test.each(NAMES)('%s: the contract\'s parameters, ranges, styles, Banner and Glass', name => {
        const {text, registry} = readGrammar(name)
        const {generator} = grammarModule(text, registry, {name})
        const p = generator.params
        expect(p.Age).toMatchObject({min: 0, max: 3, step: 1, default: 0})
        expect(p.Level).toMatchObject({min: 0, max: 2, step: 1, default: 0})
        expect(p.Wear).toMatchObject({min: 0, max: 1, step: 0.05, default: 0.2})
        expect(p.Wealth).toMatchObject({min: 0, max: 1, step: 0.05, default: 0.4})
        expect(p.Culture).toMatchObject({min: 0, max: 2, step: 1, default: 0})
        expect(p.Stone).toMatchObject({min: 0, max: 1, step: 0.05, default: 0.3})
        expect(p.Grass).toMatchObject({min: 0, max: 2, step: 0.1, default: 0.5})
        if (name === 'rts-farm') expect(p.Growth).toMatchObject({min: 0, max: 1, default: 0.5})
        expect(generator.presets).toMatchObject({Lowland: {Culture: 0}, Northern: {Culture: 1}, Southern: {Culture: 2}})
        // the lot slider's range takes it from 0.75× to 2×
        const lot = grammarOf(name).lot!
        expect(p.width).toMatchObject({default: lot[0], min: lot[0] * 0.75, max: lot[0] * 2})
        expect(p.depth).toMatchObject({default: lot[1], min: lot[1] * 0.75, max: lot[1] * 2})
        // the owner's colour and the night's windows: plain registry materials named so
        expect(registry.materials.Banner).toEqual({color: '#b8322a', roughness: 0.85})
        if (name !== 'rts-farm') expect(registry.materials.Glass).toMatchObject({color: expect.stringMatching(/^#[0-9a-f]{6}$/)})
    })
})

describe('the contract on the model', () => {
    // (a house shows its owner's colour on its shutters and door, not a flag in the yard: the key art's direction)
    test.each(NAMES)('%s: a banner of the owner\'s colour (≥ 1 × 0.6 m; a house: the colour somewhere) at every age; nothing outside the lot but ≤ 0.5 m of overhang', name => {
        const lot = grammarOf(name).lot!
        for (const Age of [0, 1, 2, 3]) {
            for (const attrs of [{Age}, {Age, Level: 2, Wear: 0.9}]) {
                for (const seed of [0, 1, 2, 3, 4, 5]) {
                    const m = derive(name, attrs, seed)
                    const big = m.terminals.some(t => {
                        if (t.material?.id !== 'Banner') return false
                        if (name === 'rts-house') return true
                        const s = [...t.scope.size].sort((a, b) => b - a)
                        return s[0] >= 0.99 && s[1] >= 0.59
                    })
                    const at = `${name} ${JSON.stringify(attrs)} seed ${seed}`
                    // (a house near ruin may have lost its door)
                    expect(big || (name === 'rts-house' && (attrs as {Wear?: number}).Wear! >= 0.85), at).toBe(true)
                    const xs = m.terminals.flatMap(t => corners(t).map(c => c[0])), zs = m.terminals.flatMap(t => corners(t).map(c => c[2]))
                    expect(Math.min(...xs), at).toBeGreaterThan(-0.5)
                    expect(Math.max(...xs), at).toBeLessThan(lot[0] + 0.5)
                    expect(Math.min(...zs), at).toBeGreaterThan(-0.5)
                    expect(Math.max(...zs), at).toBeLessThan(lot[1] + 0.5)
                }
            }
        }
    })

    test.each(NAMES)('%s: one ground covers the whole lot', name => {
        const lot = grammarOf(name).lot!
        for (const Age of [0, 1, 2, 3]) {
            const ground = derive(name, {Age}, 1).terminals.find(t => t.mesh_id === 'Ground' && t.scope.position[1] === 0)!
            expect(ground.scope.size[0]).toBeCloseTo(lot[0], 5)
            expect(ground.scope.size[2]).toBeCloseTo(lot[1], 5)
        }
    })

    test('SmokeCap where smoke rises: on every Homestead\'s chimney or smoke hole, on the Hearthhall\'s and its fire pit', () => {
        for (const Age of [0, 1, 2, 3]) {
            expect(share('rts-house', {Age}, m => countId(m, 'SmokeCap') >= 1)).toBe(1)
            expect(share('rts-hall', {Age}, m => countId(m, 'SmokeCap') >= 1, [0, 1, 2, 3])).toBe(1)
        }
        expect(share('rts-hall', {Age: 0}, m => has(m, 'firepit'), [0, 1, 2, 3])).toBe(1)
    })
})

describe('the Homestead', () => {
    const covers = (m: ShapeModel) => [...labels(m)].filter(l => l.startsWith('cover-'))

    test('Age: the Hearth Age\'s thatch, turf and shingles; tiles for most from the Kiln Age; slate for most in the Crown Age', () => {
        for (const Culture of [0, 1, 2]) {
            expect(share('rts-house', {Age: 0, Culture}, m => covers(m).every(c => ['cover-thatch', 'cover-oldthatch', 'cover-shingles', 'cover-turf'].includes(c)))).toBe(1)
        }
        for (const Culture of [0, 2]) expect(share('rts-house', {Age: 1, Culture}, m => covers(m).includes('cover-tile'))).toBeGreaterThan(0.6)
        for (const Culture of [0, 1]) expect(share('rts-house', {Age: 3, Culture}, m => covers(m).includes('cover-slate'))).toBeGreaterThan(0.7)
    })

    test('Age: the cottage in the Hearth and Kiln Ages (a stone chimney, then brick; a taller plinth from the Kiln Age); taller, glazed, with window boxes and painted doors from the Guild Age; a walled garden and finials in the Crown Age', () => {
        // the cottage's chimney through its ridge on every house of the first two ages (no smoke holes now)
        for (const Age of [0, 1, 2, 3]) expect(share('rts-house', {Age}, m => has(m, 'chimney-hole'))).toBe(0)
        for (const Culture of [0, 1, 2]) {
            expect(share('rts-house', {Age: 0, Culture}, m => has(m, 'chimney-end') && countId(m, 'ChimneyStones') > 0 && countId(m, 'CThatch') + countId(m, 'Turf') + countId(m, 'Shingles') > 0)).toBe(1)
            expect(share('rts-house', {Age: 1, Culture}, m => has(m, 'chimney-end') && countId(m, 'ChimneyBrick') > 0)).toBe(1)
        }
        const plinth = (Age: number) => Math.max(...derive('rts-house', {Age}, 1).terminals.filter(t => t.mesh_id === 'Plinth' || t.mesh_id === 'CPlinth').map(t => t.scope.size[1]))
        expect(plinth(1)).toBeGreaterThan(plinth(0) + 0.3)
        // the house's own height (its walls, roof and chimneys; not the flag poles)
        const height = (Age: number) => mean(SEEDS.map(s => topOf(derive('rts-house', {Age}, s).terminals.filter(t => !t.label?.startsWith('flag-')))))
        expect(height(1)).toBeGreaterThan(height(0))
        expect(height(2)).toBeGreaterThan(height(0) + 1)
        expect(height(3)).toBeGreaterThan(height(0) + 1)
        expect(share('rts-house', {Age: 1}, m => countId(m, 'WinLights') > 0)).toBe(0)
        expect(share('rts-house', {Age: 2}, m => countId(m, 'WinLights') > 0)).toBe(1)
        expect(share('rts-house', {Age: 2}, m => has(m, 'winbox'))).toBeGreaterThan(0.6)
        expect(share('rts-house', {Age: 2}, m => m.terminals.some(t => t.mesh_id === 'Door' && t.material?.id === 'Banner'))).toBeGreaterThan(0.9)
        expect(share('rts-house', {Age: 3}, m => has(m, 'fence-wall'))).toBe(1)
        expect(share('rts-house', {Age: 3}, m => has(m, 'finial'))).toBeGreaterThan(0.7)
        // the cottage's post and rail round its yard
        for (const Culture of [0, 1, 2]) expect(share('rts-house', {Age: 0, Culture}, m => has(m, 'fence-rails'))).toBe(1)
    })

    test('Level: a bigger plan (wings and annexes only at Level 2 on the Homestead\'s lot, from the Guild Age; the cottage a loft), more storeys, a busier yard', () => {
        const area = (m: ShapeModel) => {
            const walls = m.terminals.filter(t => t.label?.startsWith('storeys-'))
            const xs = walls.flatMap(t => corners(t).map(c => c[0])), zs = walls.flatMap(t => corners(t).map(c => c[2]))
            return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs))
        }
        const areas = [0, 1, 2].map(Level => mean(SEEDS.map(s => area(derive('rts-house', {Level}, s)))))
        expect(areas[1]).toBeGreaterThan(areas[0])
        expect(areas[2]).toBeGreaterThan(areas[1])
        const wings = (m: ShapeModel) => has(m, 'plan-L') || has(m, 'plan-T') || has(m, 'plan-annex')
        expect(share('rts-house', {Level: 0, Age: 2}, wings)).toBe(0)
        expect(share('rts-house', {Level: 2, Age: 2}, wings)).toBeGreaterThan(0.2)
        // the cottage (the Hearth and Kiln Ages): no wings; a loft (a second tier of its frame) at Level 2
        for (const Age of [0, 1]) {
            expect(share('rts-house', {Level: 2, Age}, wings)).toBe(0)
            expect(share('rts-house', {Level: 2, Age}, m => has(m, 'storeys-loft'))).toBe(1)
            expect(share('rts-house', {Level: 1, Age}, m => has(m, 'storeys-loft'))).toBe(0)
        }
        expect(share('rts-house', {Level: 2, Age: 0}, m => has(m, 'storeys-1'))).toBeLessThan(share('rts-house', {Level: 0, Age: 0}, m => has(m, 'storeys-1')))
        const yard = (Level: number) => mean(SEEDS.map(s => [...labels(derive('rts-house', {Level}, s))].filter(l => l.startsWith('yard-')).length))
        expect(yard(2)).toBeGreaterThan(yard(0))
    })

    test('a cross gable (the Meadow river port\'s "cross" roof) on some Guild Age houses with a storey and a half, none on the cottages of the Hearth and Kiln Ages', () => {
        const cross = (m: ShapeModel) => has(m, 'cross-gable')
        for (const Age of [0, 1]) expect(share('rts-house', {Age, Level: 2, Wealth: 1}, cross)).toBe(0)
        const guild = share('rts-house', {Age: 2, Wealth: 0}, cross, Array.from({length: 60}, (_, i) => i))
        expect(guild).toBeGreaterThan(0)
        expect(guild).toBeLessThan(0.6)
    })

    test('Wear: none of its damage when new; holes or rubble when battered; soot and more when badly damaged', () => {
        expect(share('rts-house', {Wear: 0}, m => damage(m).length === 0)).toBe(1)
        expect(share('rts-house', {Wear: 0.5}, m => has(m, 'wear-hole') || has(m, 'wear-rubble'))).toBeGreaterThan(0.6)
        const bad = SEEDS.map(s => derive('rts-house', {Wear: 0.9}, s))
        expect(mean(bad.map(m => damage(m).length))).toBeGreaterThan(3)
        expect(bad.filter(m => has(m, 'wear-burnt') || has(m, 'wear-hole') || has(m, 'wear-charred')).length / bad.length).toBeGreaterThan(0.7)
        expect(bad.filter(m => has(m, 'wear-scorch')).length / bad.length).toBeGreaterThan(0.6)
    })
})

describe('the Hearthhall', () => {
    test('Age: horns, a smoke hole, a fire pit, a palisade; a porch, a bell post, a stone footing; a turret, banners, a wall, cobbles; the tower with its clock, a fountain, a plaza, slate', () => {
        const at = (Age: number, ls: string[], Culture = 0) =>
            expect(share('rts-hall', {Age, Culture}, m => ls.every(l => has(m, l)), [0, 1, 2, 3]), `Age ${Age} Culture ${Culture}: ${ls}`).toBe(1)
        at(0, ['horns', 'smokehole', 'firepit', 'enc-palisade', 'flag-banner', 'walls-frame'])
        at(0, ['horns', 'walls-log'], 1)
        at(0, ['walls-stone'], 2)
        at(1, ['porch', 'bellpost', 'enc-palisade-stone', 'chimney', 'cover-tile'])
        at(1, ['walls-render'], 2)
        // the south's hip: no gable end as wide as the hall's depth (the porch's is narrow)
        expect(share('rts-hall', {Age: 1, Culture: 2}, m => m.terminals.every(t => t.mesh_id !== 'Gable' || t.scope.size[0] < 4), [0, 1, 2, 3])).toBe(1)
        expect(share('rts-hall', {Age: 1, Culture: 0}, m => m.terminals.some(t => t.mesh_id === 'Gable' && t.scope.size[0] > 5), [0, 1, 2, 3])).toBe(1)
        at(2, ['turret', 'banner-front', 'enc-wall', 'cobbles', 'chimney', 'cover-tile'])
        at(3, ['tower', 'clock', 'fountain', 'plaza', 'cover-slate', 'finial', 'walls-ashlar'])
        expect(share('rts-hall', {Age: 0}, m => has(m, 'cover-thatch') || has(m, 'cover-oldthatch'), [0, 1, 2, 3])).toBe(1)
        expect(share('rts-hall', {Age: 1}, m => has(m, 'horns'), [0, 1, 2, 3])).toBe(0)
        const height = (Age: number) => top(derive('rts-hall', {Age}, 1))
        expect(height(1)).toBeGreaterThan(height(0))
        expect(height(2)).toBeGreaterThan(height(1) + 2)
        expect(height(3)).toBeGreaterThan(20)
    })

    test('Level: wings behind the hall (one, then two)', () => {
        const wings = (m: ShapeModel) => new Set(m.terminals.filter(t => t.label === 'wing').map(t => Math.round(t.scope.position[0] / 4))).size
        for (const Age of [0, 1, 2, 3]) {
            expect(count(derive('rts-hall', {Age, Level: 0}, 1), 'wing')).toBe(0)
            expect(count(derive('rts-hall', {Age, Level: 1}, 1), 'wing')).toBeGreaterThan(0)
            expect(wings(derive('rts-hall', {Age, Level: 2}, 1))).toBeGreaterThan(wings(derive('rts-hall', {Age, Level: 1}, 1)))
        }
    })

    test('Wear: none when new; holes, rubble or gaps when battered; soot and holes, the tower\'s spire fallen when badly damaged', () => {
        expect(share('rts-hall', {Wear: 0}, m => damage(m).length === 0, [0, 1, 2, 3])).toBe(1)
        expect(share('rts-hall', {Wear: 0.5}, m => has(m, 'wear-hole') || has(m, 'wear-rubble') || has(m, 'wear-gap'))).toBeGreaterThan(0.6)
        expect(share('rts-hall', {Wear: 0.9}, m => has(m, 'wear-scorch') && (has(m, 'wear-hole') || has(m, 'wear-burnt')))).toBeGreaterThan(0.6)
        expect(countId(derive('rts-hall', {Age: 3, Wear: 0}, 1), 'SpireFace')).toBeGreaterThan(0)
        expect(countId(derive('rts-hall', {Age: 3, Wear: 0.9}, 1), 'SpireFace')).toBe(0)
    })
})

describe('the Field', () => {
    test('Growth: bare tilled earth, green rows, a tall golden crop with a hay rick (and stooks from Level 1)', () => {
        for (const Age of [0, 1, 2, 3]) {
            const bare = derive('rts-farm', {Age, Growth: 0}, 1), green = derive('rts-farm', {Age, Growth: 0.5}, 1), ripe = derive('rts-farm', {Age, Growth: 1}, 1)
            expect(countId(bare, 'CropRow')).toBe(0)
            expect(countId(bare, 'Furrow')).toBeGreaterThan(5)
            expect(has(green, 'crop-green')).toBe(true)
            expect(has(ripe, 'crop-ripe') && has(ripe, 'hayrick')).toBe(true)
            expect(has(green, 'hayrick')).toBe(false)
            const crop = (m: ShapeModel) => topOf(m.terminals.filter(t => t.mesh_id === 'CropRow' || t.mesh_id === 'Ear'))
            expect(crop(ripe)).toBeGreaterThan(crop(green) + 0.3)
        }
        expect(has(derive('rts-farm', {Growth: 1, Level: 1}, 1), 'stooks')).toBe(true)
        expect(has(derive('rts-farm', {Growth: 1, Level: 0}, 1), 'stooks')).toBe(false)
    })

    test('Age: wattle (rails in the north), then post and rail and a shed, a dry-stone wall and a ditch, a coped wall and a trough; the scarecrow\'s rag every age', () => {
        expect(has(derive('rts-farm', {Age: 0}, 1), 'fence-wattle')).toBe(true)
        expect(has(derive('rts-farm', {Age: 0, Culture: 1}, 1), 'fence-rails')).toBe(true)
        expect(has(derive('rts-farm', {Age: 1}, 1), 'fence-rails') && has(derive('rts-farm', {Age: 1}, 1), 'shed')).toBe(true)
        expect(has(derive('rts-farm', {Age: 1, Culture: 2}, 1), 'fence-wall')).toBe(true)
        for (const Age of [2, 3]) expect(has(derive('rts-farm', {Age}, 1), 'fence-wall') && has(derive('rts-farm', {Age}, 1), 'ditch')).toBe(true)
        expect(countId(derive('rts-farm', {Age: 3}, 1), 'Coping')).toBeGreaterThan(0)
        expect(has(derive('rts-farm', {Age: 3}, 1), 'trough')).toBe(true)
        for (const Age of [0, 1, 2, 3]) expect(has(derive('rts-farm', {Age}, 1), 'scarecrow')).toBe(true)
    })

    test('Level: denser rows; Wear: none when new, trampled patches when battered, burnt ones when badly damaged', () => {
        const rows = [0, 1, 2].map(Level => countId(derive('rts-farm', {Level}, 1), 'Furrow'))
        expect(rows[1]).toBeGreaterThan(rows[0])
        expect(rows[2]).toBeGreaterThan(rows[1])
        expect(share('rts-farm', {Wear: 0}, m => damage(m).length === 0)).toBe(1)
        expect(share('rts-farm', {Wear: 0.5}, m => has(m, 'wear-trampled'))).toBeGreaterThan(0.8)
        expect(share('rts-farm', {Wear: 0.9}, m => has(m, 'wear-burnt'))).toBeGreaterThan(0.8)
    })
})

describe('the Granary', () => {
    test('Age: on staddle stones, of stone, beside a windmill, the brick mill house with its hoist loft and the windmill\'s gallery', () => {
        for (const seed of [0, 1, 2, 3]) {
            const zero = derive('rts-granary', {Age: 0}, seed), one = derive('rts-granary', {Age: 1}, seed)
            const two = derive('rts-granary', {Age: 2}, seed), three = derive('rts-granary', {Age: 3}, seed)
            expect(has(zero, 'granary-staddles') && count(zero, 'staddle') >= 9).toBe(true)
            expect(has(one, 'granary-stone') && !has(one, 'windmill')).toBe(true)
            expect(has(two, 'windmill') && countId(two, 'Stock') === 4).toBe(true)
            expect(has(three, 'millhouse') && has(three, 'lucam') && has(three, 'gallery')).toBe(true)
            expect(top(two)).toBeGreaterThan(top(one) + 3)
            expect(top(three)).toBeGreaterThan(top(two))
        }
    })

    test('Level: a cart (Level 1), a storage shed (Level 2); Wear: sails broken off, the cap lost', () => {
        expect(has(derive('rts-granary', {Level: 0}, 1), 'cart')).toBe(false)
        expect(has(derive('rts-granary', {Level: 1}, 1), 'cart')).toBe(true)
        expect(has(derive('rts-granary', {Level: 2}, 1), 'storeshed')).toBe(true)
        expect(share('rts-granary', {Age: 2, Wear: 0}, m => countId(m, 'Stock') === 4)).toBe(1)
        expect(share('rts-granary', {Age: 2, Wear: 0.9}, m => countId(m, 'Stock') < 4)).toBeGreaterThan(0.8)
        expect(countId(derive('rts-granary', {Age: 2, Wear: 0.9}, 1), 'MillCap')).toBe(0)
        expect(share('rts-granary', {Wear: 0}, m => damage(m).length === 0)).toBe(1)
    })
})

describe('the Market', () => {
    // the stalls: their counters (one a stall)
    const stalls = (attrs: Record<string, number>) => countId(derive('rts-market', {Wear: 0, ...attrs}, 1), 'Counter')

    test('Age and Level: more stalls (plain awnings, then striped), the covered market hall, the arcade hall with its cupola and the market cross', () => {
        expect(stalls({Age: 0})).toBe(4)
        expect(stalls({Age: 1})).toBe(6)
        expect(stalls({Age: 2})).toBe(8)
        expect(stalls({Age: 0, Level: 1})).toBe(6)
        expect(stalls({Age: 2, Level: 2})).toBe(12)
        expect(has(derive('rts-market', {Age: 0}, 1), 'awning')).toBe(true)
        expect(has(derive('rts-market', {Age: 1}, 1), 'awning-striped')).toBe(true)
        expect(has(derive('rts-market', {Age: 1}, 1), 'well')).toBe(true)
        expect(has(derive('rts-market', {Age: 2}, 1), 'market-hall')).toBe(true)
        const three = derive('rts-market', {Age: 3}, 1)
        expect(['arcade-hall', 'cupola', 'cross', 'banner-front', 'paving'].every(l => has(three, l))).toBe(true)
        expect(top(three)).toBeGreaterThan(top(derive('rts-market', {Age: 2}, 1)) + 2)
    })

    test('Wear: none when new; torn awnings when battered; collapsed stalls and rubble, the cross broken when badly damaged', () => {
        expect(share('rts-market', {Wear: 0}, m => damage(m).length === 0)).toBe(1)
        expect(share('rts-market', {Wear: 0.5}, m => has(m, 'wear-torn'))).toBeGreaterThan(0.8)
        expect(share('rts-market', {Wear: 0.9, Level: 2}, m => has(m, 'wear-collapsed') && has(m, 'wear-rubble'))).toBeGreaterThan(0.8)
        expect(countId(derive('rts-market', {Age: 3, Wear: 0}, 1), 'Finial')).toBeGreaterThan(0)
        expect(share('rts-market', {Age: 3, Wear: 0.9}, m => !has(m, 'cupola'))).toBe(1)
    })
})

describe('the budget', () => {
    // at the default lot, every age, on three seeds: as built, badly damaged and rich at Level 2, grassy at Level 2 (the
    // field ripe too): the triangles and meshes of GRAMMARS.md; a warm build (its pieces cached) the fastest of three,
    // under 60 ms on a quiet machine (asserted with room for a busy one: a blow-up, not a measurement)
    test.each(NAMES)('%s', async name => {
        const {text, registry} = readGrammar(name)
        const mod = grammarModule(text, registry, {name})
        const over: string[] = []
        let slowest = 0
        const extras: Record<string, number>[] = [{}, {Level: 2, Wear: 0.9, Wealth: 1}, {Level: 2, Grass: 2}]
        if (name === 'rts-farm') extras.push({Growth: 1, Level: 2, Wealth: 1}, {Growth: 1, Grass: 2})
        for (const Age of [0, 1, 2, 3]) {
            for (const extra of extras) {
                for (const seed of [mod.generator.seed, mod.generator.seed + 1, mod.generator.seed + 2]) {
                    const s = await measure(mod, {Age, ...extra}, seed)
                    if (s.tris > BUDGET[name].tris || s.meshes > BUDGET[name].meshes) over.push(`Age ${Age} ${JSON.stringify(extra)} seed ${seed}: ${s.tris} tris, ${s.meshes} meshes`)
                    slowest = Math.max(slowest, s.ms)
                }
            }
        }
        expect(over).toEqual([])
        expect(slowest).toBeLessThan(150)
    }, 300_000)
})

describe('probe', () => {
    test.skipIf(!process.env.PROBE)('stats', async() => {
        const only = process.env.PROBE === '1' ? NAMES : process.env.PROBE!.split(',')
        const extra = process.env.PROBE_PARAMS ? JSON.parse(process.env.PROBE_PARAMS) : {}
        for (const name of only) {
            const {text, registry} = readGrammar(name)
            const mod = grammarModule(text, registry, {name})
            for (const Age of [0, 1, 2, 3]) {
                const s = await measure(mod, {Age, ...extra}, mod.generator.seed)
                console.log(name, 'Age', Age, JSON.stringify(extra), {ms: Math.round(s.ms * 10) / 10, meshes: s.meshes, tris: s.tris, instances: s.instances})
                if (process.env.PROBE_DETAIL) console.log(Object.entries(s.byId).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', '))
            }
        }
    }, 300_000)
})
