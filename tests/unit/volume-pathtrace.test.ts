import {describe, expect, test} from 'vitest'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {pathtraceGLSL} from '../../plugins/volume/src/shaders/pathtrace'

// whitespace out: the build minifies the shaders
const flat = (s: string) => s.replace(/\s+/g, '')

describe('VolumeMaterial lightModel pathtrace', () => {
    test('its define is on in composite mode with shading, and the march\'s own lighting is off', () => {
        const m = new VolumeMaterial()
        m.shading = 'volume'
        m.shadows = true
        m.ambientOcclusion = true
        m.multipleScattering = 0.5
        expect(m.defines.VOL_PATHTRACE).toBeUndefined()
        expect(m.defines.VOL_SHADOWS).toBe(1)
        m.lightModel = 'pathtrace'
        expect(m.defines.VOL_PATHTRACE).toBe(1)
        expect(m.defines.VOL_SHADOWS).toBeUndefined()
        expect(m.defines.VOL_AO).toBeUndefined()
        expect(m.defines.VOL_MULTIPLE_SCATTERING).toBeUndefined()
        m.mode = 'mip'
        expect(m.defines.VOL_PATHTRACE).toBeUndefined()
        m.mode = 'composite'
        m.shading = 'none'
        expect(m.defines.VOL_PATHTRACE).toBeUndefined()
    })

    test('copy and serialization keep the bounces and the albedo', () => {
        const a = new VolumeMaterial()
        a.lightModel = 'pathtrace'
        a.pathBounces = 12
        a.pathAlbedo = 0.8
        for (const b of [new VolumeMaterial().copy(a), new VolumeMaterial().fromJSON(a.toJSON(undefined, true), undefined, true)!]) {
            expect(b.lightModel).toBe('pathtrace')
            expect(b.pathBounces).toBe(12)
            expect(b.pathAlbedo).toBe(0.8)
        }
    })

    test('the global majorant bounds the medium: the largest opacity of the transfer function, the labels\', or any', () => {
        const m = new VolumeMaterial()
        const data = m.transferFunction.texture.image.data as Uint8Array
        let a = 0
        for (let i = 3; i < data.length; i += 4) a = Math.max(a, data[i] / 255)
        const pad = 1 + 1 / 1024
        expect(m._globalMajorant()).toBeCloseTo(-Math.log(Math.max(1 - a, 1e-6)) * pad, 10)
        // labels lay their opacity over the scan's
        ;(m as any).labelField = {}
        m.labelOpacity = 1
        expect(m._globalMajorant()).toBeCloseTo(-Math.log(1e-6) * pad, 10)
        ;(m as any).labelField = undefined
        // a volClassify hook can return any opacity
        m.registerMaterialExtensions([{extraDefines: {VOL_CUSTOM_CLASSIFY: 1}, parsFragmentSnippet: '', isCompatible: () => true} as any])
        expect(m._globalMajorant()).toBeCloseTo(-Math.log(1e-6) * pad, 10)
    })

    test('the march hands the composite ray to the path tracer', () => {
        const s = flat(new VolumeMaterial().fragmentShader)
        expect(s).toContain('#ifdefVOL_PT_CINEMATICacc=volPathTraceCinematic(vOrigin+vDirection*bounds.x,normalize(vDirection),(bounds.y-bounds.x)*length(vDirection));#elseacc=volPathTrace(vOrigin+vDirection*bounds.x,normalize(vDirection),(bounds.y-bounds.x)*length(vDirection));#endif')
        expect(s).toContain('vec4volPathTrace(vec3pos,vec3dir,floattMax)')
    })
})

describe('the path tracer\'s material', () => {
    test('a collision is a surface with the real-time hybrid\'s probability, shaded as the real-time surface', () => {
        const g = flat(pathtraceGLSL)
        expect(g).toContain('floatw=1.0-exp(-uGradientFactor*length(g/uVolumeSize));')
        expect(g).toContain('return(s.albedo/PT_PI+volSpecularGGX(wi,wo,s.n,vec3(0.04*uSpecular),uRoughness))*nl;')
        // the mixture's pdf: half cosine, half GGX half vectors reflected
        expect(g).toContain('pdf=0.5*nl/PT_PI+0.5*ptGGXD(nh)*nh/(4.0*max(dot(wo,h),1e-6));')
        // the scene's lights by next event estimation
        expect(g).toContain('L+=throughput*ptSceneLights(sc,pos,wo,seed);')
    })

    test('the GGX half vectors follow D(h) cos(theta_h)', () => {
        // the sampling of ptSampleScatter: cos theta = sqrt((1 - u) / (1 + (a2 - 1) u)); its density over cos theta is
        // 2 pi D cos theta (per solid angle D cos theta)
        const a2 = 0.4 ** 4
        const D = (c: number) => a2 / (Math.PI * (c * c * (a2 - 1) + 1) ** 2)
        const N = 400000, bins = new Float64Array(20)
        let s = 3
        for (let i = 0; i < N; i++) {
            const u = (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
            const c = Math.sqrt((1 - u) / (1 + (a2 - 1) * u))
            bins[Math.min(19, Math.floor(c * 20))]++
        }
        for (let b = 10; b < 20; b++) {
            // the expected count: the integral of 2 pi D(c) c over the bin
            let e = 0
            for (let k = 0; k < 200; k++) { const c = (b + (k + 0.5) / 200) / 20; e += 2 * Math.PI * D(c) * c / 200 / 20 }
            expect(Math.abs(bins[b] / N - e)).toBeLessThan(5 * Math.sqrt(e / N) + 1e-4)
        }
    })
})

describe('the path tracer\'s sampling of the environment', () => {
    // the importance pyramid of a map: each level the mean of its children (PathEnvironment)
    function pyramid(level0: number[][]) {
        const levels = [level0]
        while (levels[levels.length - 1].length > 1) {
            const p = levels[levels.length - 1], n = p.length / 2
            levels.push(Array.from({length: n}, (_y, y) => Array.from({length: n}, (_x, x) =>
                (p[2 * y][2 * x] + p[2 * y][2 * x + 1] + p[2 * y + 1][2 * x] + p[2 * y + 1][2 * x + 1]) / 4)))
        }
        return levels
    }
    // ptSampleEnvironment and ptPdfEnvironment in JavaScript (the map is indexed [y][x])
    function warp(levels: number[][][], r: [number, number]) {
        const base = levels.length - 1
        let pos = [0, 0], prob = 1
        const p = [...r]
        for (let mip = base - 1; mip >= 0; mip--) {
            pos = [pos[0] * 2, pos[1] * 2]
            const L = levels[mip]
            const w0 = L[pos[1]][pos[0]], w1 = L[pos[1]][pos[0] + 1], w2 = L[pos[1] + 1][pos[0]], w3 = L[pos[1] + 1][pos[0] + 1]
            const d = (w0 + w2) / Math.max(1e-30, w0 + w1 + w2 + w3)
            let e
            if (p[0] < d) { p[0] /= d; prob *= d; e = w0 / Math.max(1e-30, w0 + w2) } else { pos[0] += 1; p[0] = (p[0] - d) / (1 - d); prob *= 1 - d; e = w1 / Math.max(1e-30, w1 + w3) }
            if (p[1] < e) { p[1] /= e; prob *= e } else { pos[1] += 1; p[1] = (p[1] - e) / (1 - e); prob *= 1 - e }
        }
        return {pos, prob}
    }
    function pdfAt(levels: number[][][], target: [number, number]) {
        const base = levels.length - 1
        let prob = 1
        for (let mip = base - 1; mip >= 0; mip--) {
            const c = [target[0] >> mip, target[1] >> mip], b = [c[0] & ~1, c[1] & ~1]
            const L = levels[mip]
            const w0 = L[b[1]][b[0]], w1 = L[b[1]][b[0] + 1], w2 = L[b[1] + 1][b[0]], w3 = L[b[1] + 1][b[0] + 1]
            const d = (w0 + w2) / Math.max(1e-30, w0 + w1 + w2 + w3)
            const right = (c[0] & 1) === 1, up = (c[1] & 1) === 1
            const e = right ? w1 / Math.max(1e-30, w1 + w3) : w0 / Math.max(1e-30, w0 + w2)
            prob *= (right ? 1 - d : d) * (up ? 1 - e : e)
        }
        return prob
    }

    // a seeded map with a bright spot and dark texels, rounded as half floats would round it
    const n = 16
    let s = 7
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
    const half = (x: number) => { const e = Math.floor(Math.log2(x)); return Math.round(x / 2 ** (e - 10)) * 2 ** (e - 10) }
    const map = Array.from({length: n}, (_y, y) => Array.from({length: n}, (_x, x) => x === 11 && y === 4 ? 500 : (x + y) % 5 === 0 ? 0 : half(0.1 + rnd())))
    const levels = pyramid(map)

    test('a texel\'s probability is its importance over the sum, and the pdf of a direction is the sampling\'s', () => {
        const sum = map.flat().reduce((a, b) => a + b, 0)
        let total = 0
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const p = pdfAt(levels, [x, y])
            total += p
            expect(p).toBeCloseTo(map[y][x] / sum, 12)
        }
        expect(total).toBeCloseTo(1, 12)
        // the warp lands on texels with the probability it reports
        for (let i = 0; i < 2000; i++) {
            const {pos, prob} = warp(levels, [rnd(), rnd()])
            expect(map[pos[1]][pos[0]]).toBeGreaterThan(0)
            expect(prob).toBeCloseTo(pdfAt(levels, pos as [number, number]), 12)
        }
    })

    test('the counts of the warp\'s texels follow their probabilities', () => {
        const N = 200000
        const counts = new Map<string, number>()
        for (let i = 0; i < N; i++) {
            const {pos} = warp(levels, [rnd(), rnd()])
            const k = pos.join(',')
            counts.set(k, (counts.get(k) ?? 0) + 1)
        }
        for (const [x, y] of [[11, 4], [0, 1], [7, 7], [15, 14]]) {
            const p = pdfAt(levels, [x, y])
            const c = counts.get(x + ',' + y) ?? 0
            // within 5 standard deviations of the binomial count
            expect(Math.abs(c - N * p)).toBeLessThan(5 * Math.sqrt(N * p * (1 - p)) + 1)
        }
    })

    test('the shader takes the pdf from the warp\'s choices and PBRT\'s Jacobian', () => {
        const g = flat(pathtraceGLSL)
        expect(g).toContain('returnvec4(Le,ptMapPdfToDirection(prob*uPtImpSize*uPtImpSize,(uv.y-0.5)*PT_PI));')
        expect(g).toContain('returnsinT>1e-6?mapPdf/(2.0*PT_PI*PT_PI*sinT):0.0;')
    })
})

describe('the path tracer\'s walk over the blocks', () => {
    // ptBlockSides and ptWalkStep in 32 bit floats, as the GPU runs them
    const f = Math.fround
    function walk(tp: number[], td: number[], t0: number, t1: number, size: number[], B: number, grid: number[]) {
        const blockOf = (q: number[]) => q.map((v, i) => Math.min(Math.max(Math.floor(f((f(v * size[i]) - 0.5) / B)), 0), grid[i] - 1))
        const sides = (blk: number[]) => blk.map((b, i) => {
            const up = td[i] >= 0, side = b + (up ? 1 : 0)
            if (up ? side >= grid[i] : side <= 0) return 1e30
            if (td[i] === 0) return 1e30
            return f(f(f(f(side * B) + 0.5) / size[i]) - tp[i]) / td[i]
        })
        let blk = blockOf(tp.map((v, i) => f(v + f(td[i] * t0))))
        let sd = sides(blk), t = t0, steps = 0
        const segments: {blk: number[], a: number, b: number}[] = []
        while (steps++ < 1000) {
            const tExit = Math.min(...sd)
            segments.push({blk: [...blk], a: t, b: Math.min(tExit, t1)})
            if (tExit >= t1) return {segments, steps}
            t = Math.max(t, tExit)
            const ax = sd[0] <= sd[1] && sd[0] <= sd[2] ? 0 : sd[1] <= sd[2] ? 1 : 2
            blk = [...blk]
            blk[ax] += td[ax] >= 0 ? 1 : -1
            sd = sides(blk)
        }
        return {segments, steps}
    }

    test('a ray running nearly along a side of the blocks walks on (the stall of the row seen on the GPU)', () => {
        // the ray of the CT head showcase whose position moved less than its float precision at each step, from the
        // material's uniforms (256 x 256 x 295 voxels, blocks of 8)
        const size = [256, 256, 295], B = 8, grid = [32, 32, 37]
        const tp = [1.119627192805554, -0.6064771300099177, 0.7077926542459305].map(f)
        const td = [-2.6711845450853953, 2.4285049840417705, -0.00405285896791228].map(f)
        const t0 = 0.2497327096280261, t1 = 0.35925155173989504
        const {segments, steps} = walk(tp, td, t0, t1, size, B, grid)
        expect(steps).toBeLessThan(grid[0] + grid[1] + grid[2])
        expect(segments[segments.length - 1].b).toBe(t1)
        // the segments follow each other, and each lies in its block (in exact arithmetic, at its middle)
        for (let i = 0; i < segments.length; i++) {
            const sg = segments[i]
            if (i > 0) expect(sg.a).toBeCloseTo(segments[i - 1].b, 6)
            if (sg.b - sg.a < 1e-5) continue
            const mid = (sg.a + sg.b) / 2
            for (let k = 0; k < 3; k++) {
                const c = ((tp[k] + td[k] * mid) * size[k] - 0.5) / B
                expect(Math.min(Math.max(Math.floor(c), 0), grid[k] - 1)).toBe(sg.blk[k])
            }
        }
    })

    test('the shader keeps the block\'s index and has no fixed nudge past a side', () => {
        const g = flat(pathtraceGLSL)
        expect(g).toContain('voidptWalkStep(inoutPtWalkw)')
        expect(g).not.toContain('t+=dt+1e-6')
    })
})
