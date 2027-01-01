/**
 * Post stages of grammar modules (generators/src/stages): a registry's `post` checked (names, options), the details
 * stage on the cottage (its fittings there, finite, the path's slab replaced by pavers, its geometries shared by two
 * builds, its materials the registry's or its defaults), and the cottage within the study's checks (an eave above
 * 1.45 m on its presets and edge cases).
 * `PROBE=1` prints the cottage's triangles and meshes on each preset.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {grammarModule, grammarStages} from '../../../generators/src/model-grammar.js'
import {grammarInterpreter, parseGrammarRegistry, parseGrammarText, scopeNew, type ShapeObjectData} from '../../../generators/src/lib/grammar/index.js'
// @ts-expect-error a script without types
import {readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

/** A viewer's `import` with stand-ins: a catalog material without images, a model as a box */
const viewer = {
    import: async(u: string) => {
        if (u.endsWith('.pmat')) return new tp.PhysicalMaterial({map: new tp.Texture()})
        const m = new tp.Mesh(new tp.BoxGeometry(2, 3, 2), new tp.PhysicalMaterial())
        m.position.y = 1.5
        return new tp.Group().add(m)
    },
}

async function build(name: string, params: Record<string, number>, registry?: object, seed = 7) {
    const g = readGrammar(name)
    const mod = grammarModule(g.text, registry ?? g.registry, {name})
    const all: Record<string, number> = Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]) => [k, p.default as number]))
    return (await mod.generate({params: {...all, ...params}, seed, viewer, provided: {threepipe: tp}} as any)) as {object: import('threepipe').Object3D, extras: any}
}

/** The lowest eave (the thatch's lowest point), the triangles and the meshes of a built cottage */
function measure(object: import('threepipe').Object3D) {
    let low = Infinity, tris = 0, meshes = 0
    object.traverse((o: any) => {
        if (!o.isMesh) return
        meshes++
        const g = o.geometry
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.count ?? 1)
        if (o.material?.name === 'Thatch' || o.material?.name === 'ThatchOld') low = Math.min(low, new tp.Box3().setFromObject(o, true).min.y)
    })
    return {low, tris, meshes}
}

describe('a registry\'s post stages', () => {
    test('names and options are checked', () => {
        expect(grammarStages(parseGrammarRegistry({post: ['details']}))).toHaveLength(1)
        expect(grammarStages(parseGrammarRegistry({post: [{stage: 'details', ids: {Thatch: 'CThatch'}, materials: {Rope: 'Hemp'}}]}))[0].options)
            .toEqual({ids: {Thatch: 'CThatch'}, materials: {Rope: 'Hemp'}})
        expect(() => grammarStages(parseGrammarRegistry({post: ['nothing']}))).toThrow(/no stage "nothing"/)
        expect(() => grammarStages(parseGrammarRegistry({post: [{stage: 'details', colour: 1}]}))).toThrow(/takes no colour/)
        expect(() => parseGrammarRegistry({post: 'details'})).toThrow(/not an array/)
        expect(() => parseGrammarRegistry({post: [{ids: {}}]})).toThrow(/registry\.post\.0/)
        expect(() => grammarModule('Lot --> I("Box")', {post: ['nothing']}, {name: 'x'})).toThrow(/no stage/)
    })
})

describe('the details stage on the cottage', () => {
    test('its pieces keep their numbers in the whole derivation, though the stage leaves some of them out', async() => {
        const {object, extras} = await build('cottage', {}), g = parseGrammarText(readGrammar('cottage').text), interp = grammarInterpreter(g)
        interp.seed = 7
        const {terminals} = interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [g.lot![0], 0, g.lot![1]]), g.root ?? 'Lot'), seen = new Set<number>()
        object.traverse(o => {
            const {terminals: of, meshIds} = o.userData as Partial<ShapeObjectData>
            of?.forEach((t, k) => { seen.add(t); expect(terminals[t].mesh_id).toBe(meshIds![k]) })
        })
        expect(extras.dropped).toBeGreaterThan(0)
        expect(seen.size).toBe(terminals.length - extras.dropped)
    })

    test('its fittings: ridge saddles and liggers, reed ends, verge and eave boards, ironwork, leaded lights, a windlass, the chimney cap, pavers', async() => {
        const {object} = await build('cottage', {})
        const names = new Set<string>()
        object.traverse((o: any) => {
            if (!o.isMesh) return
            names.add(o.name)
            const g = o.geometry
            for (const a of [g.attributes.position, g.attributes.normal, g.attributes.uv, o.instanceMatrix]) if (a) expect(Array.from(a.array as ArrayLike<number>).every(Number.isFinite), o.name).toBe(true)
        })
        for (const n of ['rod Rope', 'rod Oak', 'eave ReedEnds', 'vergeL ReedEnds', 'vergeR ReedEnds', 'board Frame', 'board Iron', 'rod Lead', 'ring Iron', 'board Lead', 'board Slate', 'paver Paver']) expect(names, n).toContain(n)
    })

    test('the path\'s cobbled slab is left out (its pavers stand for it); the stage reads it still', async() => {
        const {object} = await build('cottage', {})
        const mats: string[] = []
        object.traverse((o: any) => { if (o.isMesh) mats.push(o.material.name) })
        expect(mats).not.toContain('Cobbles')
        const without = await build('cottage', {}, {...readGrammar('cottage').registry, post: []})
        const before: string[] = []
        without.object.traverse((o: any) => { if (o.isMesh) before.push(o.material.name) })
        expect(before).toContain('Cobbles')
    })

    test('its geometries and materials are shared by builds (a host pooling by geometry draws them together)', async() => {
        const geo = async(params: Record<string, number>) => {
            const m = new Map<string, any>()
            ;(await build('cottage', params)).object.traverse((o: any) => { if (o.isMesh && / (ReedEnds|Rope|Iron|Paver)$/.test(o.name)) m.set(o.name, o) })
            return m
        }
        const a = await geo({}), b = await geo({width: 10, depth: 9, Wear: 0.7})
        expect(a.size).toBeGreaterThan(3)
        const both = [...a].filter(([n]) => b.has(n))
        expect(both.length).toBeGreaterThan(3)
        for (const [n, o] of both) {
            // in the generated pieces' layout (a host batches them with the pieces of their material)
            expect(Object.keys(o.geometry.attributes).sort(), n).toEqual(['normal', 'position', 'tangent', 'uv', 'weather'])
            expect(o.geometry.index.array, n).toBeInstanceOf(Uint32Array)
            expect(b.get(n)?.geometry, n).toBe(o.geometry)
            expect(b.get(n)?.material, n).toBe(o.material)
        }
    })

    test('a role the registry has no material for gets the stage\'s default colour; a mapped one the registry\'s', async() => {
        const reg = readGrammar('cottage').registry
        const materials = Object.fromEntries(Object.entries(reg.materials as Record<string, unknown>).filter(([id]) => id !== 'Rope'))
        const {object} = await build('cottage', {}, {...reg, materials: {...materials, Hemp: {color: '#ff0000'}}, post: [{stage: 'details', materials: {Iron: 'Hemp'}}]})
        const byName = new Map<string, any>()
        object.traverse((o: any) => { if (o.isMesh) byName.set(o.name, o.material) })
        expect('#' + byName.get('rod Rope').color.getHexString(tp.SRGBColorSpace)).toBe('#bc9565')
        expect('#' + byName.get('board Iron').color.getHexString(tp.SRGBColorSpace)).toBe('#ff0000')
    })

    test('the study\'s checks: the eave stays above 1.45 m on its presets and edge cases; finite everywhere', async() => {
        const presets = [
            {width: 14, depth: 12, WallH: 2.6, RoofH: 3.3, Wear: 0.3, Grass: 1.5},
            {width: 7, depth: 7, WallH: 2.3, RoofH: 2.1, Wear: 0.1, Grass: 0.6},
            {width: 10, depth: 18, WallH: 3.1, RoofH: 4.5, Wear: 0.75, Grass: 3.5},
            {width: 15, depth: 13, WallH: 5.2, RoofH: 3.6, Wear: 0.2, Grass: 2.6},
            {width: 28, depth: 11, WallH: 2.8, RoofH: 2.6, Wear: 0.65, Grass: 1.8},
            ...[[6, 6, 1.8, 8], [48, 36, 6, 1.2], [6, 36, 3.7, 8], [48, 6, 3.6, 1.2], [13, 14, 3.7, 5], [13, 14.5, 3.6, 5]]
                .map(([width, depth, WallH, RoofH]) => ({width, depth, WallH, RoofH, Wear: 1, Grass: 0})),
        ]
        for (const params of presets) {
            const {object} = await build('cottage', params)
            object.updateMatrixWorld(true)
            const {low, tris, meshes} = measure(object)
            if (process.env.PROBE) console.log(JSON.stringify(params), Math.round(tris), 'triangles', meshes, 'meshes', low.toFixed(2), 'lowest eave')
            expect(low, JSON.stringify(params)).toBeGreaterThan(1.45)
            expect(Number.isFinite(low)).toBe(true)
        }
    }, 120_000)
})
