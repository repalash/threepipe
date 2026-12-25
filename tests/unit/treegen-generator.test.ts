/**
 * The tree generators of generators/treegen (TreeGen Studio's presets as RuntimeGeneratorPlugin modules, built by
 * `npm run build:generators:treegen`): every preset's module has documented parameters that start at its own values;
 * a module builds its tree on threepipe's three (given as the app gives it), with threepipe materials, the same for the
 * same parameters and seed, and a parameter changes it.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const dist = join(__dirname, '../../generators/treegen/dist')
// the library's own rules (the source the build bundles), to check each module's parameters against
const librarySrc = join(__dirname, '../../generators/treegen/node_modules/threejs-tree-gen/src')
const built = existsSync(join(dist, 'index.json'))

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
    ;(globalThis as any).__threepipeGenerators = {...(globalThis as any).__threepipeGenerators, threepipe: tp}
}, 60_000)

const load = async(name: string) => import(/* @vite-ignore */ pathToFileURL(join(dist, name + '.js')).href) as Promise<any>
const defaults = (mod: any) => Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]: any) => [k, p.default]))
const run = (mod: any, params: any, seed = 1) => mod.generate({params, seed, viewer: undefined, provided: {threepipe: tp}}).object
/** The meshes of a tree, and a hash of their positions */
function shape(o: any) {
    const meshes: any[] = []
    o.traverse((c: any) => c.isMesh && meshes.push(c))
    let h = 0, n = 0
    for (const m of meshes) {
        const a = m.geometry.attributes.position.array
        n += a.length
        for (let i = 0; i < a.length; i += 97) h = (h * 31 + Math.round(a[i] * 1000)) | 0
    }
    return {meshes, h, n}
}

describe.skipIf(!built)('treegen generator modules (generators/treegen/dist)', () => {
    test('every preset has a module whose parameters are documented and start at its own values', async() => {
        const names: string[] = JSON.parse(readFileSync(join(dist, 'index.json'), 'utf8'))
        expect(names.length).toBeGreaterThan(2000)
        // each module is one line, `import {t as e} from "./chunks/treegen-….js"; … = e(`English Oak`)`: the shared
        // chunk is imported once and called with each module's preset (importing 2,037 files would keep the test
        // runner's module transforms busy for the other test files)
        const entry = (name: string) => {
            const code = readFileSync(join(dist, name + '.js'), 'utf8')
            const m = /import\{(\w+) as (\w+)\}from"(\.\/chunks\/[^"]+)";.*=\2\(`([^`]+)`\)/.exec(code)
            if (!m) throw new Error(`${name}: not a one-line preset module: ${code.slice(0, 200)}`)
            return {exported: m[1], chunk: m[3], preset: m[4]}
        }
        const first = entry(names[0])
        const chunk = await import(/* @vite-ignore */ pathToFileURL(join(dist, first.chunk)).href)
        const treegen = chunk[first.exported]
        expect(typeof treegen).toBe('function')
        const {rules} = await import(/* @vite-ignore */ pathToFileURL(join(librarySrc, 'rules.js')).href)
        for (const name of names) {
            const e = entry(name)
            expect(e.chunk).toBe(first.chunk)
            const {generator} = treegen(e.preset)
            expect(generator.name).toBe('treegen-' + name.slice('model-'.length))
            expect(generator.output).toBe('object')
            expect(generator.extras.credit).toMatch(/MIT/)
            for (const [key, p] of Object.entries<any>(generator.params)) {
                expect(p.label, `${name} ${key}`).toBeTruthy()
                if (p.type === 'number') expect(p.default >= p.min && p.default <= p.max, `${name} ${key} ${p.default} in [${p.min}, ${p.max}]`).toBe(true)
                if (p.options) expect(p.options, `${name} ${key}`).toContain(p.default)
            }
            // the parameters at their defaults are what the library takes back, unchanged: each a field its rules check
            // (a rock's own variant and ranges, not a tree's habit), none clamped
            // (the Growth group isn't a recipe field: it is the library's `growth` input, tested below)
            const given = Object.fromEntries(Object.entries<any>(generator.params).filter(([, p]) => p.group !== 'Growth').map(([k, p]) => [k, p.default]))
            const own = rules({species: e.preset}), back = rules({species: e.preset, ...given})
            for (const key of Object.keys(given)) {
                expect(key in own, `${name} ${key}: a field of its recipe`).toBe(true)
                if (key !== 'detail') expect(back[key], `${name} ${key}`).toEqual(own[key])
            }
        }
    }, 120_000)

    test.each(['model-english-oak', 'model-oxeye-daisy', 'model-granite-boulder'])('%s: a tree of threepipe materials, the same for the same parameters and seed', async name => {
        const mod = await load(name)
        const a = run(mod, defaults(mod)), b = run(mod, defaults(mod))
        const sa = shape(a), sb = shape(b)
        expect(sa.meshes.length).toBeGreaterThan(0)
        expect(sa.n).toBeGreaterThan(1000) // a mesh, not a card (a flower is built at closeup)
        expect(sa.h).toBe(sb.h)
        for (const m of sa.meshes) expect((m.material as any).isPhysicalMaterial, `${name} ${m.name}`).toBe(true)
        expect(shape(run(mod, defaults(mod), 2)).h).not.toBe(sa.h) // another seed, another tree
    }, 60_000)

    test('a tree grows: an age runs the growth simulation (0, the default, is the preset as designed); nothing else has an age', async() => {
        const oak = await load('model-english-oak')
        expect(oak.generator.params.age).toMatchObject({default: 0, min: 0, max: 500, group: 'Growth'})
        // a flower (a plant kind), and a palm and a rock (no plant kind: the library takes a site, but their shape
        // doesn't follow it)
        for (const other of ['model-oxeye-daisy', 'model-banana', 'model-granite-boulder']) expect((await load(other)).generator.params.age, other).toBeUndefined()
        const height = (o: any) => { const b = new tp.Box3().setFromObject(o); return b.max.y - b.min.y }
        const designed = height(run(oak, defaults(oak))), young = height(run(oak, {...defaults(oak), age: 8}))
        expect(young).toBeLessThan(designed * 0.5)
        expect(height(run(oak, {...defaults(oak), age: 8}))).toBe(young) // the same for the same age and seed
    }, 60_000)

    test('a rock has its own variants and shape: a fractured, wider boulder', async() => {
        const mod = await load('model-granite-boulder')
        const p = mod.generator.params
        expect(p.habit).toBeUndefined()
        expect(p.variant.options).toEqual(['natural', 'fractured', 'worn', 'polished'])
        for (const key of ['width', 'depth', 'roundness', 'fractures', 'grain', 'relief']) expect(p[key]?.type, key).toBe('number')
        const box = (o: any) => new tp.Box3().setFromObject(o)
        const base = run(mod, defaults(mod))
        expect(shape(run(mod, {...defaults(mod), variant: 'fractured'})).h).not.toBe(shape(base).h)
        const wide = box(run(mod, {...defaults(mod), width: Math.min(p.width.max, p.width.default * 2)})), w0 = box(base)
        expect(wide.max.x - wide.min.x).toBeGreaterThan((w0.max.x - w0.min.x) * 1.3)
    }, 60_000)

    test('see-through leaves keep the library\'s render state: no depth writes', async() => {
        const mod = await load('model-english-oak')
        expect(mod.generator.params.leafOpacity?.type).toBe('number')
        const tree = run(mod, {...defaults(mod), leafOpacity: 0.5})
        const blended = shape(tree).meshes.map(m => m.material as any).filter(m => m.transparent)
        expect(blended.length).toBeGreaterThan(0)
        for (const m of blended) expect([m.isPhysicalMaterial, m.depthWrite, m.opacity]).toEqual([true, false, 0.5])
    }, 60_000)

    test('a parameter changes the tree: a taller oak', async() => {
        const mod = await load('model-english-oak')
        const p = mod.generator.params.height
        const box = (o: any) => new tp.Box3().setFromObject(o)
        const low = box(run(mod, {...defaults(mod), height: p.default})), high = box(run(mod, {...defaults(mod), height: Math.min(p.max, p.default * 1.5)}))
        expect(high.max.y - high.min.y).toBeGreaterThan((low.max.y - low.min.y) * 1.2)
    }, 60_000)
})
