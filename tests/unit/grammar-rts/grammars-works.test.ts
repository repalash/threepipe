/**
 * Gablecrown's works grammars (generators/grammars/rts-lumber, -quarry, -smithy, -tower, -wall, -gate, -monument):
 * every slider's range derives on three seeds (as tests/unit/grammar/grammar-modules.test.ts does for the others);
 * Age, Level and Wear change each model as intended; the wall's links make its arms; the gate's passage stays open;
 * each building keeps the game's budget (examples/grammar-rts/GRAMMARS.md: triangles, meshes, a warm build).
 */
import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {grammarModule} from '../../../generators/src/model-grammar.js'
import {grammarInterpreter, parseGrammarText, quatMulVec3, scopeNew, type ShapeModel, type Terminal} from '../../../generators/src/lib/grammar/index.js'
import {PIECE_GENERATORS} from '../../../generators/src/lib/grammar/pieces-gen.js'
import {canon} from '../grammar/canon.js'

const dir = join(import.meta.dirname, '../../../generators/grammars/')
const NAMES = ['rts-lumber', 'rts-quarry', 'rts-smithy', 'rts-tower', 'rts-wall', 'rts-gate', 'rts-monument'] as const
const files = new Map<string, {text: string, registry: any}>()
const read = (name: string) => {
    if (!files.has(name)) files.set(name, {text: readFileSync(dir + name + '.cga', 'utf8'), registry: JSON.parse(readFileSync(dir + name + '.json', 'utf8'))})
    return files.get(name)!
}

/** The budget of each (GRAMMARS.md): triangles and meshes at the default lot, at any age */
const BUDGET: Record<string, {tris: number, meshes: number}> = {
    'rts-lumber': {tris: 100_000, meshes: 90}, 'rts-quarry': {tris: 100_000, meshes: 90}, 'rts-smithy': {tris: 100_000, meshes: 90},
    'rts-tower': {tris: 50_000, meshes: 90}, 'rts-wall': {tris: 12_000, meshes: 30}, 'rts-gate': {tris: 100_000, meshes: 90},
    'rts-monument': {tris: 180_000, meshes: 90},
}

/** A grammar's model at attr values (the declared ones, then `attrs`) on its lot (or `lot`), as the module derives it */
const parsed = new Map<string, ReturnType<typeof parseGrammarText>>()
function modelOf(name: string, attrs: Record<string, number> = {}, seed = 1, lot?: [number, number]): ShapeModel {
    if (!parsed.has(name)) parsed.set(name, parseGrammarText(read(name).text))
    const grammar = parsed.get(name)!
    const interp = grammarInterpreter(grammar)
    for (const a of grammar.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
    interp.seed = seed
    const [w, d] = lot ?? grammar.lot!
    return interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [w, 0, d]), grammar.root ?? 'Lot')
}
const count = (m: ShapeModel, f: (t: Terminal) => boolean) => m.terminals.filter(f).length
const mat = (...ids: string[]) => (t: Terminal) => ids.includes(t.material?.id ?? '')
const mesh = (...ids: string[]) => (t: Terminal) => ids.includes(t.mesh_id)

/** A terminal's box in the lot (its scope's eight corners, rotated; a face's piece standing out by its depth) */
function boxOf(name: string, t: Terminal): {min: number[], max: number[]} {
    const piece = read(name).registry.pieces?.[t.mesh_id]
    const depth = piece?.gen ? piece.depth ?? (PIECE_GENERATORS as any)[piece.gen].depth : 0
    const size = t.scope.size.map(v => Math.abs(v) < 1e-9 ? depth : v)
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const c of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const p = quatMulVec3(t.scope.rotation, [size[0] * (c & 1), size[1] * (c >> 1 & 1), size[2] * (c >> 2 & 1)])
        for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], t.scope.position[k] + p[k])
            max[k] = Math.max(max[k], t.scope.position[k] + p[k])
        }
    }
    return {min, max}
}
/** The highest point of a model */
const top = (name: string, m: ShapeModel) => Math.max(...m.terminals.map(t => boxOf(name, t).max[1]))
/** The banners: the two largest sides of each */
const banners = (m: ShapeModel) => m.terminals.filter(mat('Banner')).map(t => [...t.scope.size].sort((a, b) => b - a).slice(0, 2))

/** A module built in Node as the game builds it (catalog materials stand in: Node loads no images): `build(params)`
 * builds it twice (cold, then warm: its piece meshes kept) and gives the stats of the warm build */
async function moduleOf(name: string) {
    const tp = await import('three')
    const threepipe = await import('threepipe')
    const {text, registry} = read(name)
    const mod = grammarModule(text, registry, {name})
    const viewer = {import: async(u: string) => {
        if (u.endsWith('.pmat')) return new tp.MeshPhysicalMaterial()
        return new tp.Group().add(new tp.Mesh(new tp.BoxGeometry(2, 3, 2), new tp.MeshPhysicalMaterial()))
    }}
    const defaults: Record<string, number> = Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]) => [k, p.default as number]))
    const run = async(params: Record<string, number>, seed: number) => {
        const t0 = performance.now()
        const {object} = await mod.generate({params: {...defaults, ...params}, seed, viewer, provided: {threepipe}} as any)
        return {object, ms: performance.now() - t0}
    }
    // (warm: the fastest of three builds after the first: a garbage collection in one is not the build's)
    return async(params: Record<string, number> = {}, seed = 1) => {
        const cold = await run(params, seed)
        let warm = await run(params, seed)
        for (let i = 0; i < 2; i++) {
            const again = await run(params, seed)
            if (again.ms < warm.ms) warm = again
        }
        let meshes = 0, tris = 0, instances = 0
        warm.object.traverse((o: any) => {
            if (!o.isMesh) return
            meshes++
            const n = o.isInstancedMesh ? o.count : 1
            instances += n
            const g = o.geometry
            tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * n
        })
        return {cold: Math.round(cold.ms), warm: Math.round(warm.ms), meshes, instances, tris}
    }
}

describe('every slider\'s range derives', () => {
    // as tests/unit/grammar/grammar-modules.test.ts: each parameter at its min and max (the others at their defaults);
    // the lot's four corners, alone and with each other parameter at its min and its max, and with all at their mins
    // and at their maxes; on three seeds: no error, each derivation in reasonable time
    test.each(NAMES)('%s', name => {
        const {text, registry} = read(name)
        const {generator} = grammarModule(text, registry, {name})
        const grammar = parseGrammarText(text)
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
            // every age at each level and at the wear's ends (the game's own combinations)
            ...[0, 1, 2, 3].flatMap(Age => [0, 1, 2].flatMap(Level => [0, 0.5, 1].map(Wear => ({...defaults, Age, Level, Wear})))),
        ]
        const failed: string[] = []
        let slowest = 0
        for (const ps of runs) {
            for (const seed of [generator.seed, generator.seed + 1, generator.seed + 2]) {
                const interp = grammarInterpreter(grammar)
                for (const a of grammar.attrs) interp.setAttr(a.name, ps[a.name])
                interp.seed = seed
                const t = performance.now()
                try {
                    const m = interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [ps.width, 0, ps.depth]), grammar.root ?? 'Lot')
                    // (and every terminal a piece of the registry or a plain box: no rule left undefined)
                    const odd = m.terminals.filter(x => !(x.mesh_id in registry.pieces) && !x.mesh_id.startsWith('Box'))
                    if (odd.length) failed.push(`${JSON.stringify(ps)} seed ${seed}: no piece ${odd[0].mesh_id}`)
                } catch (e) {
                    failed.push(`${JSON.stringify(ps)} seed ${seed}: ${(e as Error).message}`)
                }
                slowest = Math.max(slowest, performance.now() - t)
            }
        }
        expect(failed.slice(0, 5)).toEqual([])
        expect(slowest).toBeLessThan(2000)
    }, 120_000)
})

const AGES = [0, 1, 2, 3]
const SEEDS = [1, 2, 3]

describe('every building', () => {
    test.each(NAMES)('%s: the same seed gives the same model; the ground covers the lot; nothing stands outside it but eaves; a banner at every age', name => {
        const lot = parseGrammarText(read(name).text).lot!
        for (const Age of AGES) {
            for (const seed of SEEDS) {
                const m = modelOf(name, {Age}, seed)
                expect(canon(modelOf(name, {Age}, seed))).toBe(canon(m))
                // every terminal a piece of the registry (or a plain box, Box…) in a material of it: no rule left
                // undefined (it would be a terminal of its name)
                const {registry} = read(name)
                for (const t of m.terminals) {
                    expect(t.mesh_id in registry.pieces || t.mesh_id.startsWith('Box'), t.mesh_id).toBe(true)
                    expect(t.material && t.material.id in registry.materials, `${t.mesh_id}: ${t.material?.id}`).toBe(true)
                }
                // the ground slabs' area: the lot's
                const ground = m.terminals.filter(mesh('Ground')).reduce((a, t) => a + t.scope.size[0] * t.scope.size[2], 0)
                expect(ground).toBeCloseTo(lot[0] * lot[1], 3)
                // within the lot (roofs: their eaves and cover at most 0.55 m out)
                for (const t of m.terminals) {
                    const b = boxOf(name, t), out = Math.max(-b.min[0], -b.min[2], b.max[0] - lot[0], b.max[2] - lot[1])
                    expect(out, `${name} Age ${Age} seed ${seed}: ${t.mesh_id} (${t.material?.id}) ${out.toFixed(2)} m out`).toBeLessThan(0.55)
                }
                // a banner of at least 1 by 0.6 m (a wall's palisade post: a pennant of 0.6 by 0.45)
                const [w, h] = name === 'rts-wall' && Age === 0 ? [0.6, 0.45] : [1, 0.6]
                expect(banners(m).some(([a, b]) => a >= w - 1e-9 && b >= h - 1e-9), `${name} Age ${Age}: ${JSON.stringify(banners(m))}`).toBe(true)
            }
        }
    })

    test.each(NAMES)('%s: each age its own model, taller or as tall as the one before (the wonder: by Level)', name => {
        for (const seed of SEEDS) {
            const models = AGES.map(Age => modelOf(name, {Age}, seed))
            for (let i = 1; i < 4; i++) expect(canon(models[i])).not.toBe(canon(models[i - 1]))
            const tops = models.map(m => top(name, m))
            if (name === 'rts-monument') {
                const levels = [0, 1, 2].map(Level => top(name, modelOf(name, {Age: 3, Level}, seed)))
                expect(levels[1]).toBeGreaterThan(levels[0] + 2)
                expect(levels[2]).toBeGreaterThan(levels[1] + 0.5)
                // 25 to 35 m to the lantern's finial, and its flag
                expect(levels[0]).toBeGreaterThan(25)
                expect(levels[2]).toBeLessThan(40)
            } else for (let i = 1; i < 4; i++) expect(tops[i], `${name} seed ${seed}: ${tops}`).toBeGreaterThanOrEqual(tops[i - 1] - 0.5)
            if (['rts-tower', 'rts-gate', 'rts-wall'].includes(name)) expect(tops[3]).toBeGreaterThan(tops[0] + 1)
        }
    })

    test.each(NAMES)('%s: worn, it is damaged (charred timber, scorched stone, bare rafters, rubble, missing parts); new, it is not', name => {
        const damage = mat('Charred', 'Scorched')
        for (const Age of AGES) {
            for (const seed of SEEDS) {
                const fresh = modelOf(name, {Age, Wear: 0}, seed), worn = modelOf(name, {Age, Wear: 0.9}, seed)
                expect(count(fresh, damage) + count(fresh, mesh('Rubble', 'Rafters'))).toBe(0)
                expect(count(worn, damage) + count(worn, mesh('Rubble'))).toBeGreaterThan(0)
            }
        }
    })
})

describe('the other knobs', () => {
    test.each(NAMES.filter(n => n !== 'rts-monument'))('%s: where stone is about, the Hearth age builds stone footings or walls', name => {
        const stone = mat('Stone', 'WallStone', 'WarmStone')
        for (const seed of SEEDS) {
            expect(count(modelOf(name, {Age: 0, Stone: 1}, seed), stone)).toBeGreaterThan(count(modelOf(name, {Age: 0, Stone: 0}, seed), stone))
        }
    })

    // the choices and parts each building names (a terminal's label), over the ages, levels and seeds
    const LABELS: Record<string, string[]> = {
        'rts-lumber': ['gantry', 'lean-to', 'log-stacks', 'saw-horse', 'saw-house', 'saw-pit', 'shed', 'yard-cart', 'yard-stumps', 'yard-woodpile'],
        'rts-quarry': ['crane', 'derrick', 'door-centre', 'door-east', 'door-west', 'lodge-cut', 'lodge-hut', 'lodge-stone', 'lodge-upper', 'sluice', 'track', 'winch-house'],
        'rts-smithy': ['anvil', 'canopy', 'coal', 'forge-brick', 'forge-guild', 'forge-upper', 'forge-wattle', 'hearth', 'rack', 'trough'],
        'rts-tower': ['roof-gable', 'roof-pyramid', 'round-tower', 'stone-base', 'stone-tower', 'timber-tower'],
    }
    test.each(Object.keys(LABELS))('%s: its labels name its parts and choices', name => {
        const seen = new Set<string>()
        for (const Age of AGES) {
            for (const Level of [0, 1, 2]) {
                for (let seed = 1; seed <= 8; seed++) for (const t of modelOf(name, {Age, Level}, seed).terminals) if (t.label) seen.add(t.label)
            }
        }
        expect([...seen].sort()).toEqual(LABELS[name])
    })
})

describe('the age and the level change each building', () => {
    const roofs = (m: ShapeModel) => ({
        thatch: count(m, mat('Thatch', 'ThatchOld', 'Turf')), tile: count(m, mat('Tile', 'Shingle')), slate: count(m, mat('Slate')),
    })
    test.each(['rts-lumber', 'rts-quarry', 'rts-smithy'])('%s: thatch or turf, then tile or shingles, then slate (the south: tile); glass from the Guild age', name => {
        for (const Culture of [0, 1, 2]) {
            const r = AGES.map(Age => roofs(modelOf(name, {Age, Culture, Wealth: 0.4})))
            expect(r[0].thatch).toBeGreaterThan(0)
            expect(r[0].tile + r[0].slate).toBe(0)
            expect(r[1].tile).toBeGreaterThan(0)
            expect(r[1].thatch).toBe(0)
            if (Culture === 2) expect(r[3].slate).toBe(0)
            else expect(r[3].slate).toBeGreaterThan(0)
            const glass = AGES.map(Age => count(modelOf(name, {Age, Culture}), mat('Glass')))
            expect(glass[3]).toBeGreaterThan(0)
            if (name !== 'rts-lumber') expect(glass[2]).toBeGreaterThan(0)
        }
    })

    test('the sawpit: a saw horse, a saw pit, a gantry over it, a saw house; more log stacks with the level, a lean-to at 2', () => {
        for (const seed of SEEDS) {
            const logs = (m: ShapeModel) => count(m, mesh('Logs', 'LogsX'))
            const l = [0, 1, 2].map(Level => modelOf('rts-lumber', {Level, Wealth: 0.4}, seed))
            expect(logs(l[1])).toBeGreaterThanOrEqual(logs(l[0]))
            expect(count(l[1], mesh('Logs'))).toBeGreaterThan(count(l[0], mesh('Logs')) - 1)
            // the lean-to's roof (shingles over the log yard: the Hearth's other roofs are thatch)
            expect(count(l[2], mat('Shingle', 'Thatch', 'Turf'))).toBeGreaterThan(count(l[0], mat('Shingle', 'Thatch', 'Turf')))
            const ages = AGES.map(Age => modelOf('rts-lumber', {Age}, seed))
            expect(count(ages[0], mat('Pit'))).toBe(0)
            expect(count(ages[1], mat('Pit'))).toBe(1)
            expect(top('rts-lumber', ages[2])).toBeGreaterThan(4.6)
            expect(count(ages[3], mesh('CutStones', 'RoughStones'))).toBeGreaterThan(0)
        }
    })

    test('the quarry: a derrick, then a crane with a jib and a cart track, then a winch house; more blocks with the level, a sluice at 2', () => {
        for (const seed of SEEDS) {
            const l = [0, 1, 2].map(Level => modelOf('rts-quarry', {Age: 1, Level, Wealth: 0.2}, seed))
            expect(count(l[1], mesh('Block'))).toBeGreaterThan(count(l[0], mesh('Block')))
            expect(count(l[2], mat('Water'))).toBeGreaterThan(0)
            expect(count(l[0], mat('Water'))).toBe(0)
            const ages = AGES.map(Age => modelOf('rts-quarry', {Age}, seed))
            expect(count(ages[1], mat('Iron'))).toBe(0)
            expect(count(ages[2], mat('Iron'))).toBeGreaterThan(4)
            expect(top('rts-quarry', ages[2])).toBeGreaterThan(top('rts-quarry', ages[1]) + 1)
            expect(count(ages[0], mesh('SmokeCap'))).toBe(0)
            expect(count(ages[1], mesh('SmokeCap'))).toBe(1)
        }
    })

    test('the quarry lodge: its door in the middle or toward an end (labelled), the awning over it from the Guild age', () => {
        const seen = new Set<string>()
        for (let seed = 1; seed <= 16; seed++) {
            const m = modelOf('rts-quarry', {Age: 2}, seed)
            const door = m.terminals.filter(mesh('Door')).map(t => boxOf('rts-quarry', t))
            const awning = m.terminals.filter(t => mat('Banner')(t) && t.scope.size[1] < 0.1 && t.scope.size[2] > 0.5).map(t => boxOf('rts-quarry', t))
            expect(door.length).toBe(1)
            expect(awning.length).toBe(1)
            expect((awning[0].min[0] + awning[0].max[0]) / 2).toBeCloseTo((door[0].min[0] + door[0].max[0]) / 2, 0)
            for (const t of m.terminals) if (t.label?.startsWith('door-')) seen.add(t.label)
        }
        expect([...seen].sort()).toEqual(['door-centre', 'door-east', 'door-west'])
    })

    test('the forge: a chimney and its smoke cap, two from the Guild age, three with Level 2; more racks with the level', () => {
        for (const seed of SEEDS) {
            const caps = (a: Record<string, number>) => count(modelOf('rts-smithy', a, seed), mesh('SmokeCap'))
            expect(AGES.map(Age => caps({Age}))).toEqual([1, 1, 2, 2])
            expect(AGES.map(Age => caps({Age, Level: 2}))).toEqual([2, 2, 3, 3])
            const spears = [0, 1, 2].map(Level => count(modelOf('rts-smithy', {Level}, seed), mesh('Spike')))
            expect(spears[1]).toBeGreaterThan(spears[0])
            expect(spears[2]).toBeGreaterThan(spears[1])
        }
    })

    test('the watchtower: timber on posts, a stone base, a stone tower with merlons and a hoarding, a round tower with a cone; Level 1 hoardings, 2 arrow slits', () => {
        for (const seed of SEEDS) {
            const ages = AGES.map(Age => modelOf('rts-tower', {Age}, seed))
            expect(count(ages[0], mesh('WallRough', 'WallCut', 'Drum'))).toBe(0)
            expect(count(ages[1], mesh('WallRough'))).toBeGreaterThan(0)
            expect(count(ages[2], mesh('Merlon'))).toBeGreaterThan(8)
            expect(count(ages[3], mesh('Cone'))).toBe(1)
            const tops = ages.map(m => top('rts-tower', m))
            expect(tops[3]).toBeGreaterThan(18)
            for (const Age of AGES) {
                const l = [0, 1, 2].map(Level => modelOf('rts-tower', {Age, Level}, seed))
                expect(count(l[1], mat('Planks')), `Age ${Age}`).toBeGreaterThan(count(l[0], mat('Planks')))
                if (Age >= 1) expect(count(l[2], mat('Soot')), `Age ${Age}`).toBeGreaterThan(count(l[1], mat('Soot')))
                else expect(count(l[2], mesh('Shield'))).toBeGreaterThan(0)
            }
        }
    })

    test('the spire: glass in its lantern at every age; gold for the rich in the Crown age, none for the poor', () => {
        for (const Age of AGES) expect(count(modelOf('rts-monument', {Age}), mat('Glass'))).toBeGreaterThanOrEqual(8)
        expect(count(modelOf('rts-monument', {Age: 3, Wealth: 1}), mat('Gold'))).toBeGreaterThan(count(modelOf('rts-monument', {Age: 3, Wealth: 0.4}), mat('Gold')))
        expect(count(modelOf('rts-monument', {Age: 3, Wealth: 0}), mat('Gold'))).toBe(0)
        expect(count(modelOf('rts-monument', {Age: 2, Wealth: 1}), mat('Gold'))).toBe(0)
    })
})

describe('the wall: an arm towards each linked side', () => {
    // N −Z, E +X, S +Z, W −X: the pieces wholly beyond the centre on that side (not the ground, the debris, a banner)
    test('every combination of links at every age', () => {
        const centre = [0.56, 1, 1, 1]
        for (const Age of AGES) {
            for (let links = 0; links < 16; links++) {
                const [N, E, S, W] = [links & 1, links >> 1 & 1, links >> 2 & 1, links >> 3 & 1]
                for (const seed of SEEDS) {
                    const m = modelOf('rts-wall', {Age, N, E, S, W, Wear: 0}, seed)
                    const h = centre[Age] / 2 - 0.02
                    const parts = m.terminals.filter(t => !mesh('Ground', 'Rubble', 'Board')(t) && !mat('Banner')(t)).map(t => boxOf('rts-wall', t))
                    const arm = {
                        N: parts.filter(b => b.max[2] < 1 - h).length, S: parts.filter(b => b.min[2] > 1 + h).length,
                        W: parts.filter(b => b.max[0] < 1 - h).length, E: parts.filter(b => b.min[0] > 1 + h).length,
                    }
                    const why = `Age ${Age} links ${[N, E, S, W]} seed ${seed}: ${JSON.stringify(arm)}`
                    expect(arm.N > 0, why).toBe(N === 1)
                    expect(arm.E > 0, why).toBe(E === 1)
                    expect(arm.S > 0, why).toBe(S === 1)
                    expect(arm.W > 0, why).toBe(W === 1)
                    // the centre: a post or a pier, linked or not
                    expect(parts.filter(b => b.min[0] > 1 - h - 0.25 && b.max[0] < 1 + h + 0.25 && b.min[2] > 1 - h - 0.25 && b.max[2] < 1 + h + 0.25).length).toBeGreaterThan(0)
                }
            }
        }
    }, 60_000)
})

describe('the gate: its passage stays open', () => {
    // nothing (but the ground) in the 2 m passage along Z through the middle, from the ground to 2.5 m, on any lot
    test('at every age, level and wear, on three seeds and three widths', () => {
        for (const width of [5, 6, 12]) {
            for (const Age of AGES) {
                for (const Level of [0, 1, 2]) {
                    for (const Wear of [0, 0.5, 0.9, 1]) {
                        for (const seed of SEEDS) {
                            const m = modelOf('rts-gate', {Age, Level, Wear}, seed, [width, 2])
                            const x0 = width / 2 - 1 + 0.01, x1 = width / 2 + 1 - 0.01
                            const inside = m.terminals.filter(t => t.mesh_id !== 'Ground').filter(t => {
                                const b = boxOf('rts-gate', t)
                                return b.max[0] > x0 && b.min[0] < x1 && b.min[1] < 2.5 && b.max[1] > 0.04
                            })
                            expect(inside.map(t => `${t.mesh_id} ${t.material?.id}`), `width ${width} Age ${Age} Level ${Level} Wear ${Wear} seed ${seed}`).toEqual([])
                        }
                    }
                }
            }
        }
    }, 60_000)
})

describe('the budget', () => {
    // at the default lot: every age and level, worn and not, each culture, poor and rich (the wall: every combination
    // of links too): triangles and meshes within the game's budget; a warm build within its 60 ms (the slowest of the
    // warm builds)
    test.each(NAMES)('%s', async name => {
        const build = await moduleOf(name)
        const worst = {tris: 0, meshes: 0, warm: 0}
        for (const Age of [0, 1, 2, 3]) {
            const row: string[] = []
            for (const Level of [0, 1, 2]) {
                for (const Wear of [0.2, 0.9]) {
                    for (const Culture of [0, 1, 2]) {
                        for (const Wealth of [0, 1]) {
                            const s = await build({Age, Level, Wear, Culture, Wealth})
                            worst.tris = Math.max(worst.tris, s.tris)
                            worst.meshes = Math.max(worst.meshes, s.meshes)
                            worst.warm = Math.max(worst.warm, s.warm)
                        }
                    }
                }
            }
            // the wall: every combination of links too
            if (name === 'rts-wall') {
                for (let links = 0; links < 16; links++) {
                    for (const Wear of [0.2, 0.9]) {
                        const s = await build({Age, Wear, N: links & 1, E: links >> 1 & 1, S: links >> 2 & 1, W: links >> 3 & 1})
                        worst.tris = Math.max(worst.tris, s.tris)
                        worst.meshes = Math.max(worst.meshes, s.meshes)
                        worst.warm = Math.max(worst.warm, s.warm)
                    }
                }
            }
            const d = await build({Age})
            row.push(`${(d.tris / 1000).toFixed(1)}k tris, ${d.meshes} meshes, ${d.warm} ms warm`)
            console.log(name, 'Age', Age, 'defaults:', row.join(' '))
        }
        console.log(name, 'worst:', JSON.stringify(worst))
        expect(worst.tris).toBeLessThanOrEqual(BUDGET[name].tris)
        expect(worst.meshes).toBeLessThanOrEqual(BUDGET[name].meshes)
        expect(worst.warm).toBeLessThan(60)
    }, 300_000)
})
