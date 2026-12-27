/**
 * The texture and material generators of generators/ (RuntimeGeneratorPlugin modules): each makes its output from its
 * parameters and seed, the same for the same ones; the tiling ones continue across their edges; the noise ports give
 * values in their range; a normal map follows OpenGL's convention; a built module (generators/dist) loads through the
 * plugin. The sources are imported directly (vitest compiles them), threepipe given as an app gives it.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

let tp: typeof import('threepipe')
beforeAll(async() => { tp = await import('threepipe') }, 60_000)

const TEXTURES = ['noise', 'checker', 'bricks', 'tiles', 'hexagons', 'stripes', 'dots', 'gradient']
const MATERIALS = ['bricks', 'tiles', 'wood', 'marble', 'terrazzo']
/** the ones that repeat across both edges (hexagons only across, gradient not at all) */
const TILING = ['noise', 'checker', 'bricks', 'tiles', 'stripes', 'dots']

const modules = import.meta.glob('../../generators/src/*.ts')
const load = async(name: string) => (await modules[`../../generators/src/${name}.ts`]()) as any
/** The parameters' defaults, with a smaller size for speed */
const defaults = (mod: any, size = 128) => ({...Object.fromEntries(Object.entries(mod.generator.params).map(([k, p]: any) => [k, p.default])), ...mod.generator.params.size ? {size} : {}})
const run = (mod: any, params: any, seed = 1) => mod.generate({params, seed, viewer: undefined, provided: {threepipe: tp}})
const textureOf = (out: any) => out?.isTexture ? out : out.texture
const materialOf = (out: any) => out?.isMaterial ? out : out.material

describe('texture generators', () => {
    test.each(TEXTURES)('%s: a texture of its size, the same for the same parameters and seed', async name => {
        const mod = await load('texture-' + name)
        expect(mod.generator.output).toBe('texture')
        const params = defaults(mod)
        const a = textureOf(run(mod, params)), b = textureOf(run(mod, params))
        expect(a.isDataTexture).toBe(true)
        expect(a.image.width).toBe(128)
        expect(Buffer.from(a.image.data).equals(Buffer.from(b.image.data))).toBe(true)
    })

    test.each(TILING)('%s: continues across its edges (it tiles)', async name => {
        const mod = await load('texture-' + name)
        const t = textureOf(run(mod, defaults(mod, 128)))
        const {data, width: n} = t.image
        const at = (x: number, y: number) => (y * n + x) * 4
        // the step across the wrap (last column to first, last row to first) against an ordinary step between neighbours
        let wrap = 0, inner = 0
        for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
            wrap += Math.abs(data[at(n - 1, i) + c] - data[at(0, i) + c]) + Math.abs(data[at(i, n - 1) + c] - data[at(i, 0) + c])
            inner += Math.abs(data[at(n / 2 - 1, i) + c] - data[at(n / 2, i) + c]) + Math.abs(data[at(i, n / 2 - 1) + c] - data[at(i, n / 2) + c])
        }
        expect(wrap).toBeLessThanOrEqual(inner * 2 + n * 6)
    })

    test('hexagons: continue across their left and right edges, shades too', async() => {
        const mod = await load('texture-hexagons')
        // strong shades: a hexagon cut by the edge would show two of them
        const t = textureOf(run(mod, {...defaults(mod, 128), variation: 0.5}))
        const {data, width: n} = t.image
        const at = (x: number, y: number) => (y * n + x) * 4
        let wrap = 0, inner = 0
        for (let y = 0; y < n; y++) for (let c = 0; c < 3; c++) {
            wrap += Math.abs(data[at(n - 1, y) + c] - data[at(0, y) + c])
            inner += Math.abs(data[at(n / 2 - 1, y) + c] - data[at(n / 2, y) + c])
        }
        expect(wrap).toBeLessThanOrEqual(inner * 2 + n * 3)
    })

    test('the seed changes a noise texture; the parameters change it', async() => {
        const mod = await load('texture-noise')
        const params = defaults(mod)
        const base = Buffer.from(textureOf(run(mod, params, 1)).image.data)
        expect(base.equals(Buffer.from(textureOf(run(mod, params, 2)).image.data))).toBe(false)
        expect(base.equals(Buffer.from(textureOf(run(mod, {...params, scale: 8}, 1)).image.data))).toBe(false)
    })
})

describe('material generators', () => {
    test.each(MATERIALS)('%s: a physical material with colour, roughness and normal maps; dispose frees them', async name => {
        const mod = await load('material-' + name)
        expect(mod.generator.output).toBe('material')
        const out = run(mod, defaults(mod, 256))
        const m = materialOf(out)
        expect(m.isMeshPhysicalMaterial).toBe(true)
        for (const map of [m.map, m.roughnessMap, m.normalMap]) expect(map?.isDataTexture).toBe(true)
        expect(m.map.colorSpace).toBe(tp.SRGBColorSpace)
        expect(m.normalMap.colorSpace).not.toBe(tp.SRGBColorSpace)
        const disposed = new Set()
        const onDispose = (e: any) => disposed.add(e.target)
        for (const map of [m.map, m.roughnessMap, m.normalMap]) map.addEventListener('dispose', onDispose)
        out.dispose()
        expect(disposed.size).toBe(3)
    })
})

describe('noise and pixels', () => {
    test('the noise ports stay in their ranges, and the periodic ones repeat', async() => {
        const n = await import('../../generators/src/lib/noise')
        const perm = n.permutation(3)
        let min = Infinity, max = -Infinity
        for (let i = 0; i < 2000; i++) {
            const x = i * 0.137, y = i * 0.071
            for (const v of [n.perlin2(perm, x, y), n.simplex2(perm, x, y)]) { min = Math.min(min, v); max = Math.max(max, v) }
            const c = n.cellular2(x, y)
            expect(c[0]).toBeLessThanOrEqual(c[1])
        }
        expect(min).toBeGreaterThanOrEqual(-1.05)
        expect(max).toBeLessThanOrEqual(1.05)
        // period 4: the same value 4 cells over
        expect(n.perlin2(perm, 1.3, 2.7, 4, 4)).toBeCloseTo(n.perlin2(perm, 5.3, 6.7, 4, 4), 6)
        expect(n.value2(perm, 0.4, 0.9, 4, 4)).toBeCloseTo(n.value2(perm, 4.4, 4.9, 4, 4), 6)
        expect(n.cellular2(0.2, 0.8, 1, 4, 4)[0]).toBeCloseTo(n.cellular2(4.2, 4.8, 1, 4, 4)[0], 6)
    })

    test('a normal map is in OpenGL\'s convention: a height rising up the texture (v) tilts the normal down (green under half)', async() => {
        const {normalImage} = await import('../../generators/src/lib/pixels')
        const size = 8, height = new Float32Array(size * size)
        // row y is v (a DataTexture is not flipped): the height rises with v
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = y / size
        const img = normalImage(size, height, 4)
        const i = (4 * size + 4) * 4
        expect(img[i + 1]).toBeLessThan(128) // -dh/dv < 0
        expect(Math.abs(img[i] - 128)).toBeLessThanOrEqual(1) // flat along u
    })
})

describe('built modules', () => {
    const dist = join(import.meta.dirname, '../../generators/dist')
    test.skipIf(!existsSync(join(dist, 'texture-noise.js')))('a module of generators/dist loads through RuntimeGeneratorPlugin', async() => {
        const plugin = new tp.RuntimeGeneratorPlugin()
        plugin.trustedUrls.push(pathToFileURL(dist).href + '/')
        const module = await plugin.module(pathToFileURL(join(dist, 'material-marble.js')).href)
        expect(module.generator.output).toBe('material')
        const out = await module.generate({params: {...defaults(module, 256)}, seed: 1, viewer: undefined as any, provided: {threepipe: tp}})
        expect(materialOf(out).map.isDataTexture).toBe(true)
    })
})
