/**
 * `@threepipe/plugin-gaussian-splatting`: KHR_gaussian_splatting glTF import and export, and the conversion between
 * Spark's splat storage (PackedSplats, ExtSplats) and float arrays. No WebGL: GLTFWriter2 writes the glb, three.js
 * GLTFLoader reads it with the plugin's import.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'

const timeout = 60_000

let tp: typeof import('threepipe')
// Spark through the plugin's `spark` export: the package is a dependency of the plugin (its node_modules), not of the root
let spark: typeof import('../../plugins/gaussian-splatting/src')['spark']
let gs: typeof import('../../plugins/gaussian-splatting/src')

beforeAll(async() => {
    tp = await import('threepipe')
    gs = await import('../../plugins/gaussian-splatting/src')
    spark = gs.spark
}, timeout)

const KHR = 'KHR_gaussian_splatting'
const A = KHR + ':'

// deterministic pseudo random numbers
function rng(seed: number) {
    return () => {
        seed = (seed * 1664525 + 1013904223) >>> 0
        return seed / 4294967296
    }
}

/**
 * A splat mesh with n splats and spherical harmonics up to shDegree, made with createSplatMesh (as the import does).
 */
function makeSplats(n: number, shDegree: number, ext = false, seed = 1) {
    const r = rng(seed)
    const q = new tp.Quaternion()
    return gs.createSplatMesh({
        count: n,
        shDegree,
        get(i, v) {
            v.center.set(r() * 4 - 2, r() * 4 - 2, r() * 4 - 2)
            v.scales.set(Math.exp(r() * 6 - 7), Math.exp(r() * 6 - 7), Math.exp(r() * 6 - 7))
            v.quaternion.copy(q.set(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize())
            v.opacity = r()
            v.color.r = r()
            v.color.g = r()
            v.color.b = r()
            for (const sh of v.sh) for (let k = 0; k < sh.length; k++) sh[k] = r() * 1.6 - 0.8
        },
    }, ext)
}

/** Largest absolute difference */
function maxDiff(a: ArrayLike<number>, b: ArrayLike<number>) {
    expect(a.length).toBe(b.length)
    let m = 0
    for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]))
    return m
}

/** Largest angle between two quaternions per splat, in degrees (q and -q are the same rotation) */
function maxAngle(a: Float32Array, b: Float32Array) {
    let m = 0
    for (let i = 0; i < a.length; i += 4) {
        const dot = Math.abs(a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3])
        m = Math.max(m, 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI)
    }
    return m
}

/** mode null: as the hook of a removed plugin */
async function exportGlb(input: any, mode: any = 'auto', warnings: string[] = []): Promise<Uint8Array> {
    const writer = new tp.GLTFWriter2()
    writer.setPlugins([new gs.GLTFGaussianSplattingExport(writer, () => mode ?? undefined, m => warnings.push(m)) as any])
    return new Promise((resolve) => {
        writer.writeAsync(input, (glb: any) => resolve(new Uint8Array(glb as ArrayBuffer)), {binary: true, onlyVisible: false, exporterOptions: {}} as any)
    })
}

function glbJson(glb: Uint8Array) {
    const length = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true)
    return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length)))
}

/** A glb from a json and a binary chunk */
function makeGlb(json: any, bin: Uint8Array) {
    const enc = new TextEncoder()
    let jsonBytes = enc.encode(JSON.stringify(json))
    const pad = (b: Uint8Array, v: number) => {
        if (b.length % 4 === 0) return b
        const p = new Uint8Array(Math.ceil(b.length / 4) * 4).fill(v)
        p.set(b)
        return p
    }
    jsonBytes = pad(jsonBytes, 0x20)
    const binBytes = pad(bin, 0)
    const total = 12 + 8 + jsonBytes.length + 8 + binBytes.length
    const out = new Uint8Array(total)
    const dv = new DataView(out.buffer)
    dv.setUint32(0, 0x46546C67, true)
    dv.setUint32(4, 2, true)
    dv.setUint32(8, total, true)
    dv.setUint32(12, jsonBytes.length, true)
    dv.setUint32(16, 0x4E4F534A, true)
    out.set(jsonBytes, 20)
    dv.setUint32(20 + jsonBytes.length, binBytes.length, true)
    dv.setUint32(24 + jsonBytes.length, 0x004E4942, true)
    out.set(binBytes, 28 + jsonBytes.length)
    return out
}

const COMPONENT_TYPES: Record<string, number> = {Int8Array: 5120, Uint8Array: 5121, Int16Array: 5122, Uint16Array: 5123, Uint32Array: 5125, Float32Array: 5126}
const TYPES: Record<number, string> = {1: 'SCALAR', 3: 'VEC3', 4: 'VEC4'}

/**
 * A glb with one node and one mesh with the given primitives. Each attribute is `[typed array, itemSize, normalized]`.
 */
function splatGlb(primitives: {attributes: Record<string, [ArrayLike<number> & {buffer: ArrayBufferLike, byteLength: number, constructor: any}, number, boolean?]>, mode?: number, extension?: any}[],
    {extensionsRequired, nodes}: {extensionsRequired?: string[], nodes?: any[]} = {}) {
    const chunks: Uint8Array[] = []
    let offset = 0
    const json: any = {asset: {version: '2.0'}, accessors: [], bufferViews: [], buffers: [{byteLength: 0}], meshes: [{primitives: []}],
        nodes: nodes ?? [{mesh: 0}], scenes: [{nodes: (nodes ?? [{}]).map((_, i) => i)}], scene: 0, extensionsUsed: [KHR]}
    if (extensionsRequired) json.extensionsRequired = extensionsRequired
    for (const p of primitives) {
        const attributes: Record<string, number> = {}
        for (const [name, [array, itemSize, normalized]] of Object.entries(p.attributes)) {
            const bytes = new Uint8Array(array.buffer, (array as any).byteOffset ?? 0, array.byteLength)
            const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4)
            padded.set(bytes)
            json.bufferViews.push({buffer: 0, byteOffset: offset, byteLength: bytes.length})
            chunks.push(padded)
            offset += padded.length
            const acc: any = {bufferView: json.bufferViews.length - 1, componentType: COMPONENT_TYPES[array.constructor.name], count: array.length / itemSize, type: TYPES[itemSize]}
            if (normalized) acc.normalized = true
            if (name === 'POSITION') {
                acc.min = [0, 1, 2].map(c => Math.min(...Array.from({length: acc.count}, (_, i) => array[i * 3 + c])))
                acc.max = [0, 1, 2].map(c => Math.max(...Array.from({length: acc.count}, (_, i) => array[i * 3 + c])))
            }
            attributes[name] = json.accessors.push(acc) - 1
        }
        json.meshes[0].primitives.push({attributes, mode: p.mode ?? 0, extensions: p.extension === null ? undefined : {[KHR]: p.extension ?? {kernel: 'ellipse', colorSpace: 'srgb_rec709_display'}}})
    }
    const bin = new Uint8Array(offset)
    let o = 0
    for (const c of chunks) {
        bin.set(c, o)
        o += c.length
    }
    json.buffers[0].byteLength = bin.length
    return makeGlb(json, bin)
}

async function importGlb(glb: Uint8Array, warnings: string[] = [], importOptions?: any): Promise<any> {
    const loader = new GLTFLoader()
    loader.register((p: any) => {
        p.importOptions = importOptions
        return new gs.GLTFGaussianSplattingImport(p, () => true, m => warnings.push(m)) as any
    })
    const buffer = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength)
    const gltf = await loader.parseAsync(buffer as ArrayBuffer, '')
    return gltf.scene
}

function splatsOf(root: any) {
    const res: any[] = []
    root.traverse((o: any) => gs.isSplatMesh(o) && res.push(o))
    return res
}

describe('Spark storage <-> float arrays', {timeout}, () => {
    const cases = [false, true].flatMap(ext => [0, 1, 2, 3].map(degree => ({ext, degree, storage: ext ? 'ExtSplats' : 'PackedSplats'})))
    test.each(cases)('$storage, spherical harmonics of degree $degree: read, written, read again unchanged', ({ext, degree}) => {
        const m = makeSplats(1000, degree, ext)
        expect(!!m.extSplats).toBe(ext)
        expect(m.numSplats).toBe(1000)
        const d = gs.readSplatData(m)!
        expect(d.count).toBe(1000)
        expect(d.sh.map(s => s.length)).toEqual([3, 5, 7].slice(0, degree))
        // the values are Spark's quantized ones: written again, they read the same
        const m2 = gs.createSplatMesh({
            count: d.count, shDegree: d.sh.length,
            get(i, v) {
                v.center.fromArray(d.positions, i * 3)
                v.scales.fromArray(d.scales, i * 3)
                v.quaternion.fromArray(d.rotations, i * 4)
                v.opacity = d.opacities[i]
                v.color.r = d.colors[i * 3]
                v.color.g = d.colors[i * 3 + 1]
                v.color.b = d.colors[i * 3 + 2]
                d.sh.forEach((coefs, l) => coefs.forEach((c, k) => {
                    for (let j = 0; j < 3; j++) v.sh[l][k * 3 + j] = c[i * 3 + j]
                }))
            },
        }, ext)
        const d2 = gs.readSplatData(m2)!
        expect(maxDiff(d2.positions, d.positions)).toBe(0)
        expect(maxDiff(d2.colors, d.colors)).toBe(0)
        expect(maxDiff(d2.opacities, d.opacities)).toBe(0)
        expect(maxDiff(d2.scales, d.scales)).toBeLessThan(1e-6)
        // Spark's quaternion encodings are not exactly idempotent (1 step of the 8 or 10 bit axis)
        expect(maxAngle(d2.rotations, d.rotations)).toBeLessThan(ext ? 0.5 : 2)
        d.sh.forEach((coefs, l) => coefs.forEach((c, k) => expect(maxDiff(d2.sh[l][k], c)).toBe(0)))

    })
    test('the values are the ones written, within Spark\'s quantization', () => {
        const r = rng(1)
        const m = makeSplats(500, 3)
        const d = gs.readSplatData(m)!
        // same sequence as makeSplats
        let maxPos = 0, maxSh1 = 0, maxSh2 = 0, maxSh3 = 0, maxColor = 0, maxOpacity = 0, maxLogScale = 0
        const q = new tp.Quaternion()
        let maxRot = 0
        for (let i = 0; i < 500; i++) {
            const c = [r() * 4 - 2, r() * 4 - 2, r() * 4 - 2]
            const s = [r() * 6 - 7, r() * 6 - 7, r() * 6 - 7]
            q.set(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize()
            const o = r(), col = [r(), r(), r()]
            const sh = [9, 15, 21].map(n => Array.from({length: n}, () => r() * 1.6 - 0.8))
            for (let j = 0; j < 3; j++) {
                maxPos = Math.max(maxPos, Math.abs(d.positions[i * 3 + j] - c[j]))
                maxLogScale = Math.max(maxLogScale, Math.abs(Math.log(d.scales[i * 3 + j]) - s[j]))
                maxColor = Math.max(maxColor, Math.abs(d.colors[i * 3 + j] - col[j]))
            }
            maxOpacity = Math.max(maxOpacity, Math.abs(d.opacities[i] - o))
            const dot = Math.abs(q.x * d.rotations[i * 4] + q.y * d.rotations[i * 4 + 1] + q.z * d.rotations[i * 4 + 2] + q.w * d.rotations[i * 4 + 3])
            maxRot = Math.max(maxRot, 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI)
            const err = (l: number) => {
                let e = 0
                for (let k = 0; k < sh[l].length; k++) e = Math.max(e, Math.abs(d.sh[l][(k / 3) | 0][i * 3 + k % 3] - sh[l][k]))
                return e
            }
            maxSh1 = Math.max(maxSh1, err(0))
            maxSh2 = Math.max(maxSh2, err(1))
            maxSh3 = Math.max(maxSh3, err(2))
        }
        // half float centers (2 ** -10 relative below 2), 8 bit colors, opacities and log scales (21 / 254 per step)
        expect(maxPos).toBeLessThanOrEqual(2 ** -10)
        expect(maxColor).toBeLessThanOrEqual(0.5 / 255 + 1e-6)
        expect(maxOpacity).toBeLessThanOrEqual(0.5 / 255 + 1e-6)
        expect(maxLogScale).toBeLessThanOrEqual(21 / 254 / 2 + 1e-6)
        expect(maxRot).toBeLessThan(2)
        // 7, 8 and 6 bit spherical harmonics in [-1, 1]
        expect(maxSh1).toBeLessThanOrEqual(0.5 / 63 + 1e-6)
        expect(maxSh2).toBeLessThanOrEqual(0.5 / 127 + 1e-6)
        expect(maxSh3).toBeLessThanOrEqual(0.5 / 31 + 1e-6)
    })
    test('a splat mesh made in code (pushSplat), and one without splats', () => {
        const m = new spark.SplatMesh()
        m.pushSplat(new tp.Vector3(1, 2, 3), new tp.Vector3(0.1, 0.2, 0.3), new tp.Quaternion(), 0.5, new tp.Color(1, 0, 0))
        m.numSplats = 1
        const d = gs.readSplatData(m)!
        expect(Array.from(d.positions)).toEqual([1, 2, 3])
        expect(d.colors[0]).toBe(1)
        expect(d.opacities[0]).toBeCloseTo(0.5, 2)
        expect(d.sh).toEqual([])
        expect(gs.canReadSplats(m)).toBe(true)
        const empty = new spark.SplatMesh()
        expect(gs.readSplatData(empty)).toBeUndefined()
        expect(gs.canReadSplats(empty)).toBe(false)
    })
})

describe('KHR_gaussian_splatting export', {timeout}, () => {
    test('a node with one POINTS primitive, float accessors, the extension in extensionsUsed only', async() => {
        const m = gs.setupSplatObject(makeSplats(100, 3))
        m.name = 'splats'
        m.position.set(1, 2, 3)
        const warnings: string[] = []
        const json = glbJson(await exportGlb(m, 'auto', warnings))
        expect(warnings).toEqual([])
        expect(json.extensionsUsed).toEqual([KHR])
        expect(json.extensionsRequired).toBeUndefined()
        expect(json.nodes).toHaveLength(1)
        const node = json.nodes[0]
        expect(node.name).toBe('splats')
        expect(node.matrix.slice(12, 15)).toEqual([1, 2, 3])
        // saved with the splats: not loaded again from a URL
        expect(node.extras?.rootPathRefresh).toBeUndefined()
        const prim = json.meshes[node.mesh].primitives[0]
        expect(prim.mode).toBe(0)
        expect(prim.material).toBeUndefined()
        expect(prim.extensions[KHR]).toEqual({kernel: 'ellipse', colorSpace: 'srgb_rec709_display'})
        const names = Object.keys(prim.attributes)
        expect(names.sort()).toEqual(['COLOR_0', 'POSITION', A + 'OPACITY', A + 'ROTATION', A + 'SCALE', A + 'SH_DEGREE_0_COEF_0',
            ...[0, 1, 2].map(k => A + 'SH_DEGREE_1_COEF_' + k), ...[0, 1, 2, 3, 4].map(k => A + 'SH_DEGREE_2_COEF_' + k),
            ...[0, 1, 2, 3, 4, 5, 6].map(k => A + 'SH_DEGREE_3_COEF_' + k)].sort())
        const types: Record<string, string> = {POSITION: 'VEC3', COLOR_0: 'VEC4', [A + 'ROTATION']: 'VEC4', [A + 'SCALE']: 'VEC3', [A + 'OPACITY']: 'SCALAR'}
        for (const [name, index] of Object.entries(prim.attributes) as [string, number][]) {
            const acc = json.accessors[index]
            expect(acc.componentType).toBe(5126)
            expect(acc.count).toBe(100)
            expect(acc.type).toBe(types[name] ?? 'VEC3')
            expect(acc.normalized).toBeUndefined()
            const bv = json.bufferViews[acc.bufferView]
            expect(bv.byteOffset % 4).toBe(0)
            expect(bv.byteLength).toBe(100 * 4 * {SCALAR: 1, VEC3: 3, VEC4: 4}[acc.type as 'VEC3']!)
        }
        const pos = json.accessors[prim.attributes.POSITION]
        const d = gs.readSplatData(m)!
        for (let c = 0; c < 3; c++) {
            const values = Array.from({length: 100}, (_, i) => d.positions[i * 3 + c])
            expect(pos.min[c]).toBe(Math.min(...values))
            expect(pos.max[c]).toBe(Math.max(...values))
        }
        // 72 bytes per splat without spherical harmonics, 180 more for degree 3
        expect(json.buffers[0].byteLength).toBe(100 * (72 + 180))
    })
    test('auto, always and url; a splat loaded from a URL', async() => {
        const fromUrl = gs.setupSplatObject(makeSplats(10, 0))
        fromUrl.userData.rootPath = 'https://example.com/a.spz'
        for (const [mode, written] of [['auto', false], ['always', true], ['url', false], [null, false]] as const) {
            const json = glbJson(await exportGlb(fromUrl, mode))
            const node = json.nodes[0]
            expect(node.mesh !== undefined).toBe(written)
            expect(node.extras.rootPath).toBe('https://example.com/a.spz')
            // written with its splats: not loaded again from the URL; else as before (loaded from it)
            expect(node.extras.rootPathRefresh).toBe(written ? undefined : true)
            expect(json.extensionsUsed?.includes(KHR) ?? false).toBe(written)
        }
        const inCode = gs.setupSplatObject(makeSplats(10, 0))
        for (const [mode, written] of [['auto', true], ['always', true], ['url', false], [null, false]] as const) {
            const json = glbJson(await exportGlb(inCode, mode))
            expect(json.nodes[0].mesh !== undefined).toBe(written)
            expect(json.extensionsUsed?.includes(KHR) ?? false).toBe(written)
        }
        // no splats to write (a splat loaded with level of detail): nothing written
        const json = glbJson(await exportGlb(gs.setupSplatObject(new spark.SplatMesh()), 'always'))
        expect(json.nodes[0].mesh).toBeUndefined()
        expect(json.extensionsUsed).toBeUndefined()
    })
    test('colors: SH0 from Spark\'s color, COLOR_0 linear with the opacity', async() => {
        const m = gs.setupSplatObject(new spark.SplatMesh())
        // Spark's 8 bit colors: 0, 0.5, 1 and 0.2 (51 / 255)
        m.pushSplat(new tp.Vector3(), new tp.Vector3(1, 1, 1), new tp.Quaternion(), 1, new tp.Color(0, 0.5, 1))
        m.pushSplat(new tp.Vector3(1, 0, 0), new tp.Vector3(1, 1, 1), new tp.Quaternion(), 0.2, new tp.Color(51 / 255, 51 / 255, 51 / 255))
        m.numSplats = 2
        const glb = await exportGlb(m)
        const json = glbJson(glb)
        const prim = json.meshes[0].primitives[0]
        const binStart = 20 + new DataView(glb.buffer).getUint32(12, true) + 8
        const read = (name: string) => {
            const acc = json.accessors[prim.attributes[name]]
            const bv = json.bufferViews[acc.bufferView]
            return Array.from(new Float32Array(glb.buffer.slice(binStart + bv.byteOffset, binStart + bv.byteOffset + bv.byteLength)))
        }
        const C0 = 0.2820947917738781
        const sh0 = read(A + 'SH_DEGREE_0_COEF_0')
        const expectedSh0 = [0, 0.5, 1, 0.2, 0.2, 0.2].map(c => (Math.round(c * 255) / 255 - 0.5) / C0)
        expect(maxDiff(sh0, expectedSh0)).toBeLessThan(1e-6)
        const col = read('COLOR_0')
        const lin = (c: number) => c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
        expect(maxDiff(col, [0, lin(128 / 255), 1, 1, lin(0.2), lin(0.2), lin(0.2), 51 / 255])).toBeLessThan(1e-6)
        expect(read(A + 'OPACITY')[1]).toBeCloseTo(51 / 255, 6)
    })
})

describe('KHR_gaussian_splatting import', {timeout}, () => {
    test.each([{ext: false, storage: 'PackedSplats'}, {ext: true, storage: 'ExtSplats'}])('round trip, spherical harmonics of degree 3, a node transform, $storage', async({ext}) => {
        const m = gs.setupSplatObject(makeSplats(2000, 3, ext))
        m.name = 'splats'
        m.position.set(1, 2, 3)
        m.quaternion.set(1, 0, 0, 0)
        m.scale.set(2, 2, 2)
        const warnings: string[] = []
        const root = await importGlb(await exportGlb(m), warnings, {splat: {extSplats: ext}})
        expect(warnings).toEqual([])
        const [s] = splatsOf(root)
        expect(s).toBeDefined()
        expect(s.isGaussianSplatObject).toBe(true)
        expect(!!s.extSplats).toBe(ext)
        expect(s.name).toBe('splats')
        expect(s.position.toArray()).toEqual([1, 2, 3])
        expect(s.quaternion.toArray()).toEqual([1, 0, 0, 0])
        expect(s.scale.toArray()).toEqual([2, 2, 2])
        // set up as a splat object loaded now: not loaded again from a URL
        expect(s._rootPathRefreshed).toBe(true)
        const a = gs.readSplatData(m)!, b = gs.readSplatData(s)!
        expect(b.count).toBe(2000)
        expect(maxDiff(b.positions, a.positions)).toBe(0)
        expect(maxDiff(b.colors, a.colors)).toBeLessThan(ext ? 1e-3 : 1e-6)
        expect(maxDiff(b.opacities, a.opacities)).toBeLessThan(ext ? 1e-3 : 1e-6)
        expect(maxDiff(b.scales, a.scales)).toBeLessThan(1e-5)
        expect(maxAngle(b.rotations, a.rotations)).toBeLessThan(ext ? 0.5 : 2)
        expect(b.sh.length).toBe(3)
        a.sh.forEach((coefs, l) => coefs.forEach((c, k) => expect(maxDiff(b.sh[l][k], c)).toBeLessThan(1e-6)))

    })
    test('normalized integer accessors are dequantized', async() => {
        // snorm16 rotation (90 degrees about z), unorm8 scale, unorm16 opacity
        const s = Math.round(Math.SQRT1_2 * 32767)
        const glb = splatGlb([{attributes: {
            'POSITION': [new Float32Array([0, 0, 0, 1, 1, 1]), 3],
            [A + 'ROTATION']: [new Int16Array([0, 0, s, s, 0, 0, 0, 32767]), 4, true],
            [A + 'SCALE']: [new Uint8Array([255, 128, 64, 0, 0, 0, 1, 1, 1, 0, 0, 0]).subarray(0, 6), 3, true],
            [A + 'OPACITY']: [new Uint16Array([65535, 32768]), 1, true],
            [A + 'SH_DEGREE_0_COEF_0']: [new Float32Array([0, 0, 0, 1, -1, 0]), 3],
        }}])
        const warnings: string[] = []
        const [splat] = splatsOf(await importGlb(glb, warnings))
        expect(warnings).toEqual([])
        const d = gs.readSplatData(splat)!
        expect(d.count).toBe(2)
        expect(maxAngle(d.rotations.subarray(0, 4), new Float32Array([0, 0, Math.SQRT1_2, Math.SQRT1_2]))).toBeLessThan(2)
        expect(maxAngle(d.rotations.subarray(4), new Float32Array([0, 0, 0, 1]))).toBeLessThan(1e-3)
        // 8 bit log scales: within 4.2 % (half a step of 21 / 254 in ln)
        const scale = [1, 128 / 255, 64 / 255]
        for (let c = 0; c < 3; c++) expect(Math.abs(Math.log(d.scales[c] / scale[c]))).toBeLessThan(0.042)
        expect(d.scales[3]).toBe(0)
        expect(d.opacities[0]).toBeCloseTo(1, 2)
        expect(d.opacities[1]).toBeCloseTo(0.5, 2)
        const C0 = 0.2820947917738781
        expect(maxDiff(d.colors.subarray(0, 3), [0.5, 0.5, 0.5])).toBeLessThan(1 / 255)
        expect(maxDiff(d.colors.subarray(3), [0.5 + C0, 0.5 - C0, 0.5])).toBeLessThan(1 / 255)
    })
    test('lin_rec709_display: the colors are encoded to sRGB (Spark\'s colors), the SH scaled by its slope', async() => {
        const C0 = 0.2820947917738781
        const lin = [0.2, 0.5, 0.8]
        const glb = splatGlb([{attributes: {
            'POSITION': [new Float32Array([0, 0, 0]), 3],
            [A + 'ROTATION']: [new Float32Array([0, 0, 0, 1]), 4],
            [A + 'SCALE']: [new Float32Array([1, 1, 1]), 3],
            [A + 'OPACITY']: [new Float32Array([1]), 1],
            [A + 'SH_DEGREE_0_COEF_0']: [new Float32Array(lin.map(c => (c - 0.5) / C0)), 3],
            [A + 'SH_DEGREE_1_COEF_0']: [new Float32Array([0.1, 0.1, 0.1]), 3],
            [A + 'SH_DEGREE_1_COEF_1']: [new Float32Array([0, 0, 0]), 3],
            [A + 'SH_DEGREE_1_COEF_2']: [new Float32Array([0, 0, 0]), 3],
        }, extension: {kernel: 'ellipse', colorSpace: 'lin_rec709_display'}}])
        const [splat] = splatsOf(await importGlb(glb, [], {splat: {extSplats: true}}))
        const d = gs.readSplatData(splat)!
        const toSrgb = (c: number) => c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
        expect(maxDiff(d.colors, lin.map(toSrgb))).toBeLessThan(2e-3)
        const slope = lin.map(c => 1.055 / 2.4 * Math.pow(c, 1 / 2.4 - 1))
        expect(maxDiff(d.sh[0][0], slope.map(s => 0.1 * s))).toBeLessThan(2e-3)
    })
    test('not splats: not POINTS, a missing attribute, a required nested extension; unknown kernel: an ellipse', async() => {
        const attributes = (): any => ({
            'POSITION': [new Float32Array([0, 0, 0]), 3],
            [A + 'ROTATION']: [new Float32Array([0, 0, 0, 1]), 4],
            [A + 'SCALE']: [new Float32Array([1, 1, 1]), 3],
            [A + 'OPACITY']: [new Float32Array([1]), 1],
            [A + 'SH_DEGREE_0_COEF_0']: [new Float32Array([0, 0, 0]), 3],
        })
        const load = async(p: any, opts?: any) => {
            const warnings: string[] = []
            const root = await importGlb(splatGlb([p], opts), warnings)
            const objects: any[] = []
            root.traverse((o: any) => o !== root && objects.push(o))
            return {warnings, objects}
        }
        let r = await load({attributes: attributes(), mode: 4})
        expect(r.objects[0].isMesh).toBe(true)
        expect(r.warnings[0]).toMatch(/not POINTS/)

        const noOpacity = attributes()
        delete noOpacity[A + 'OPACITY']
        r = await load({attributes: noOpacity})
        expect(r.objects[0].isPoints).toBe(true)
        expect(r.warnings[0]).toMatch(/no KHR_gaussian_splatting:OPACITY/)

        r = await load({attributes: attributes(), extension: {kernel: 'ellipse', colorSpace: 'srgb_rec709_display', extensions: {EXT_compressed: {bufferView: 0}}}}, {extensionsRequired: [KHR, 'EXT_compressed']})
        expect(r.objects[0].isPoints).toBe(true)
        expect(r.warnings[0]).toMatch(/required extension EXT_compressed/)
        // not required: the base attributes are used
        r = await load({attributes: attributes(), extension: {kernel: 'ellipse', colorSpace: 'srgb_rec709_display', extensions: {EXT_other: {}}}})
        expect(gs.isSplatMesh(r.objects[0])).toBe(true)
        expect(r.warnings).toEqual([])

        r = await load({attributes: attributes(), extension: {kernel: 'customShape', colorSpace: 'srgb_rec709_display', projection: 'orthographic'}})
        expect(gs.isSplatMesh(r.objects[0])).toBe(true)
        expect(r.warnings.join('\n')).toMatch(/unknown kernel "customShape"/)
        expect(r.warnings.join('\n')).toMatch(/projection "orthographic"/)

        // degree 2 not complete: degree 1 only
        const partial = attributes()
        for (let k = 0; k < 3; k++) partial[A + 'SH_DEGREE_1_COEF_' + k] = [new Float32Array([0.1, 0.2, 0.3]), 3]
        partial[A + 'SH_DEGREE_2_COEF_0'] = [new Float32Array([0.1, 0.2, 0.3]), 3]
        r = await load({attributes: partial})
        expect(r.objects[0].packedSplats.getNumSh()).toBe(1)
        expect(r.warnings[0]).toMatch(/degree 2 are not complete/)

        // different counts: points, with a warning
        const counts = attributes()
        counts[A + 'OPACITY'] = [new Float32Array([1, 1]), 1]
        r = await load({attributes: counts})
        expect(r.objects[0].isPoints).toBe(true)
        expect(r.warnings[0]).toMatch(/different counts/)
    })
    test('a splat node with a nonuniform scale (Spark draws the average scale): a warning', async() => {
        const attributes: any = {
            'POSITION': [new Float32Array([0, 0, 0, 1, 1, 1]), 3],
            [A + 'ROTATION']: [new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]), 4],
            [A + 'SCALE']: [new Float32Array(6).fill(0.1), 3],
            [A + 'OPACITY']: [new Float32Array([1, 1]), 1],
            [A + 'SH_DEGREE_0_COEF_0']: [new Float32Array(6), 3],
        }
        const warnings: string[] = []
        await importGlb(splatGlb([{attributes}], {nodes: [{mesh: 0, name: 'stretched', scale: [2, 1, 1]}]}), warnings)
        expect(warnings.filter(w => /nonuniform scale/.test(w))).toHaveLength(1)
        expect(warnings.join()).toMatch(/"stretched" has a nonuniform scale \(2, 1, 1\)/)
        const uniform: string[] = []
        await importGlb(splatGlb([{attributes}], {nodes: [{mesh: 0, name: 'even', scale: [2, 2, 2]}]}), uniform)
        expect(uniform.filter(w => /nonuniform/.test(w))).toHaveLength(0)
    })
    test('a mesh used by two nodes: a splat object each; a mesh with a splat and a triangle primitive: a group', async() => {
        const attributes: any = {
            'POSITION': [new Float32Array([0, 0, 0, 1, 1, 1, 0, 1, 0]), 3],
            [A + 'ROTATION']: [new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), 4],
            [A + 'SCALE']: [new Float32Array(9).fill(0.1), 3],
            [A + 'OPACITY']: [new Float32Array([1, 1, 1]), 1],
            [A + 'SH_DEGREE_0_COEF_0']: [new Float32Array(9), 3],
        }
        let root = await importGlb(splatGlb([{attributes}], {nodes: [{mesh: 0, name: 'a'}, {mesh: 0, name: 'b', translation: [5, 0, 0]}]}))
        const splats = splatsOf(root)
        expect(splats.map(s => s.name)).toEqual(['a', 'b'])
        expect(splats[0]).not.toBe(splats[1])
        expect(splats[0].packedSplats).not.toBe(splats[1].packedSplats)
        expect(splats.map(s => s.numSplats)).toEqual([3, 3])
        expect(splats[1].position.x).toBe(5)

        root = await importGlb(splatGlb([{attributes}, {attributes: {POSITION: attributes.POSITION}, mode: 4, extension: null}]))
        const group = root.children[0]
        expect(group.isGroup).toBe(true)
        expect(gs.isSplatMesh(group.children[0])).toBe(true)
        expect(group.children[1].isMesh).toBe(true)
    })
})
