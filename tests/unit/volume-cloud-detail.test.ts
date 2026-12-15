import {describe, expect, test} from 'vitest'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {EmptySpaceMap} from '../../plugins/volume/src/derived/EmptySpaceMap'
import {MinMaxBlocks} from '../../plugins/volume/src/derived/MinMaxBlocks'
import {VolumeData} from '../../plugins/volume/src/VolumeData'
import {CLOUD_NOISE_SIZE, cloudForms, CloudFormName, cloudNoiseTile} from '../../plugins/volume/src/clouds/cloudLab'
import {CloudDetailExtension} from '../../plugins/volume/src/clouds/CloudDetailExtension'

// a JavaScript reference of the detail's GLSL (CloudDetailExtension.ts), reading the noise tile as the GPU does:
// trilinear, repeat wrapping, texel centres at (i + 0.5) / N
const tile = cloudNoiseTile()
const N = CLOUD_NOISE_SIZE
function noise3(p: number[], offset: number[]): number[] {
    const c = p.map((x, i) => (x + offset[i]) * N - 0.5)
    const i0 = c.map(Math.floor), f = c.map((x, i) => x - i0[i])
    const at = (x: number, y: number, z: number, ch: number) => {
        const w = (v: number) => ((v % N) + N) % N
        return tile[(w(x) + N * (w(y) + N * w(z))) * 4 + ch] / 255
    }
    return [0, 1, 2, 3].map(ch => {
        let s = 0
        for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
            const wgt = (dx ? f[0] : 1 - f[0]) * (dy ? f[1] : 1 - f[1]) * (dz ? f[2] : 1 - f[2])
            s += wgt * at(i0[0] + dx, i0[1] + dy, i0[2] + dz, ch)
        }
        return s
    })
}
const cell = (a: number[]) => a[1] * 0.64 + a[2] * 0.265 + a[3] * 0.095 - 0.485
const smoothstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
}
function strengthOf(kind: number) {
    return kind === 3 ? 0.132 : kind === 2 ? 0.55 : kind === 4 ? 0.305 : 1
}
// cloudAdvect, in Cloud Lab's km
function advect(p: number[], ext: CloudDetailExtension) {
    const f = cloudForms[ext.form], kind = f.kind
    const coord = (q: number[]) => q.map((x, i) => (x - [0, f.center, 0][i]) / f.span[i] + 0.5)
    const h = coord(p)[1]
    const seconds = ext.time * ext.wind
    const t = seconds * 0.018
    const q = [...p]
    const drift = Math.sin(t) * 0.84
    q[0] -= ext.shear * drift * (0.1 + h * h)
    let spin = ext.swirl * (kind === 6 ? 0.74 : 0.23) * Math.sin(t * 0.86) * (0.4 + 0.7 * h)
    if (kind === 6) spin += 0.074 * Math.sin(0.007 * seconds + p[1] * 0.25)
    const [x, z] = [q[0], q[2]]
    // GLSL mat2(c, -s, s, c) * v: columns (c, -s) and (s, c)
    q[0] = Math.cos(spin) * x + Math.sin(spin) * z
    q[2] = -Math.sin(spin) * x + Math.cos(spin) * z
    const w = noise3(q.map((v, i) => v * 0.126 + seconds * [-0.0011, -0.00053, 0.00034][i]), ext.offset)
    const billow = Math.sin(t * 1.27 + 0.54 * q[0] + 0.75 * q[2]) - Math.sin(0.54 * q[0] + 0.75 * q[2])
    const layer = kind === 3 ? 0.33 : kind === 4 ? -0.52 : 1
    q[1] -= layer * ext.lift * (0.22 * Math.sin(t * 1.67) * (0.5 + w[0]) + 0.142 * billow) * smoothstep(0.05, 0.52, h)
    const k = strengthOf(kind) * (0.174 + 0.21 * ext.swirl * Math.sin(0.68 * t))
    for (let i = 0; i < 3; i++) q[i] += k * (w[i] - 0.5)
    q[0] += 0.09 * Math.sin(0.017 * seconds + 0.8 * p[1])
    const edge = coord(p).map(c => Math.abs(c - 0.5))
    const wall = Math.max(...edge)
    const m = smoothstep(0.396, 0.499, wall)
    return q.map((v, i) => v + (p[i] - v) * m)
}
// the change of the field by cloudBoundary (fine)
function ripple(p: number[], ext: CloudDetailExtension) {
    const s = ext.time * ext.wind
    const scroll = [-0.0031, -0.0018, 0.00048].map(v => v * s)
    const a = noise3(p.map((v, i) => v * 1.48 + scroll[i]), ext.offset)
    const b = noise3(p.map((v, i) => v * 3.84 + 0.047 * ([a[2], a[0], a[1]][i] - 0.5) + scroll[i] * 1.72), ext.offset)
    const c = noise3(p.map((v, i) => v * 9.5 + 0.052 * ([b[0], b[3], b[2]][i] - 0.5) + scroll[i] * 2.96), ext.offset)
    const r = 0.207 * cell(a) + 0.101 * (a[0] - 0.5) + 0.096 * cell(b) + 0.052 * cell(c) + 0.029 * (c[0] - 0.5)
    return ext.erosion * r * strengthOf(cloudForms[ext.form].kind)
}

let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

describe('render-time cloud detail (C3)', () => {
    test('the skip bounds hold: the erosion and the motion stay within them, at any time', () => {
        for (const form of ['cumulus', 'cumulonimbus', 'mammatus', 'supercell', 'lenticular', 'cirrus'] as CloudFormName[]) {
            const ext = new CloudDetailExtension({form, offset: [0.398, 0.603, 0.526], erosion: 1.9})
            Object.assign(ext, {shear: 1.6, lift: 1.85, swirl: 1.85, wind: 3})
            const f = cloudForms[form]
            for (const time of [0, 7, 40, 133, 600]) {
                ext.time = time
                const b = ext.skipBounds()!
                for (let n = 0; n < 300; n++) {
                    const uvw = [rnd(), rnd(), rnd()]
                    const p = uvw.map((u, i) => (u - 0.5) * f.span[i] + [0, f.center, 0][i])
                    expect(Math.abs(ripple(p, ext))).toBeLessThanOrEqual(b.value + 1e-9)
                    const q = advect(p, ext)
                    for (let i = 0; i < 3; i++) expect(Math.abs(q[i] - p[i]) / f.span[i]).toBeLessThanOrEqual(b.offset[i] + 1e-9)
                }
            }
        }
        // a deck drifts without end: no bound, so no skipping
        expect(new CloudDetailExtension({form: 'sea'}).skipBounds()).toBeUndefined()
    })

    test('the bound of the motion follows the time: small at the start, growing with the wind', () => {
        const ext = new CloudDetailExtension({form: 'cumulus'})
        ext.time = 0
        const start = Math.max(...ext.skipBounds()!.offset)
        ext.time = 80
        const later = Math.max(...ext.skipBounds()!.offset)
        expect(start).toBeLessThan(later)
        // at the start only the static warp and the sway: about 0.18 km of 11.6
        expect(start).toBeLessThan(0.02)
    })

    test('the lighting fields build from the stored cloud (lightingKernels base), skipping stays on with bounds', () => {
        const m = new VolumeMaterial()
        m.shading = 'volume'
        m.lightModel = 'cloud'
        const ext = new CloudDetailExtension({form: 'cumulus'})
        m.registerMaterialExtensions([ext])
        // not null: the light cache is built (and no warning); the kernels do not get the hooks
        expect(m._derived._kernelExtensions()).toBeUndefined()
        const b = m._derived._skipBounds()!
        expect(b.hooks).toBe(true)
        expect(b.value).toBeCloseTo(ext.skipBounds()!.value, 12)
        m._derived._syncSkipDefine()
        expect(m.defines.VOL_SKIP_BOUNDED).toBe(1)
        // a hook without bounds turns skipping off
        const loose = {uuid: 'loose-warp', extraDefines: {VOL_CUSTOM_WARP: 1}, parsFragmentSnippet: '', isCompatible: () => true, computeCacheKey: 'l'}
        m.registerMaterialExtensions([loose as any])
        expect(m._derived._skipBounds()).toBeNull()
        m._derived._syncSkipDefine()
        expect(m.defines.VOL_SKIP_BOUNDED).toBeUndefined()
        m.unregisterMaterialExtensions([loose as any, ext])
        expect(m._derived._skipBounds()!.hooks).toBe(false)
        m.dispose()
    })

    test('the march reads the field and its light through volWarp; the empty space map keeps blocks within the margin', () => {
        const m = new VolumeMaterial()
        expect(m.fragmentShader).toMatch(/vec3\s+q\s*=\s*volWarp\(\s*uvw\s*\)\s*;\s*vec4\s+s\s*=\s*volClassify\(\s*volValue\(\s*q\s*\)\s*,\s*q\s*\)/)
        expect(m.fragmentShader).toMatch(/volShade\(\s*s\.rgb\s*,\s*q\s*,/)
        expect(m.fragmentShader).toMatch(/-\s*uSkipDilation/)
        m.dispose()
        // the margin is in the key of the map: a new margin builds it again
        const d = new VolumeData({data: new Uint8Array(512), size: [8, 8, 8]})
        const map = new EmptySpaceMap(MinMaxBlocks.of(d, 4, 1))
        const params = {mode: 'transfer' as const, valueMap: [1, 0] as [number, number], iso: 0.5, transferTexture: new VolumeMaterial().transferFunction.texture}
        map.setParams(params)
        ;(map as any)._built = true
        map.setParams({...params, margin: 0})
        expect((map as any)._built).toBe(true)
        map.setParams({...params, margin: 0.3})
        expect((map as any)._built).toBe(false)
        map.dispose()
    })
})

describe('Cloud Lab flights (C3)', () => {
    // Cloud Lab's own examples/camera.mjs flight() and experiences.mjs panView() (ca81df1), run in Node: position, yaw,
    // pitch, fov
    const flights: Record<string, number[]> = {
        'cumulus@0@1.778': [0.17, 1.615616238, -9.264322705, 0, 0.035, 40.5],
        'cumulus@13.7@1.778': [0.377937339, 1.966947929, -1.176662497, 0.509167517, 0.083384391, 65.212433471],
        'supercell@31.2@1.200': [2.000252255, 7.072123754, 13.367030881, -2.965392593, -0.282702222, 49.125925926],
        'mammatus@50@2.000': [-2.317208039, 2.107702895, -7.6483642, -5.896143788, 0.407872702, 44.135802469],
        'sea@7@1.500': [0.267542939, 2.94607152, -4.074592105, 0.180150892, -0.126927298, 51.827160494],
    }
    const pans: Record<string, number[]> = {
        'thermal@5': [-3.76867309, 3.976284948, -19.874287608, 0.170347783, 0.059619066, 40],
        'vortex@20': [5.111622912, 1.855035005, -15.054947385, -0.327318139, 0.124824539, 42],
    }

    test('the flights and pans are Cloud Lab\'s', async() => {
        const {cloudLabFlight, cloudLabExperienceView} = await import('../../plugins/volume/src/clouds/cloudLab')
        for (const [k, want] of Object.entries(flights)) {
            const [form, t, a] = k.split('@')
            const v = cloudLabFlight(form as CloudFormName, +t, +a)
            ;[...v.position, v.yaw, v.pitch, v.fov].forEach((x, i) => expect(x, k).toBeCloseTo(want[i], 7))
        }
        for (const [k, want] of Object.entries(pans)) {
            const [id, t] = k.split('@')
            const v = cloudLabExperienceView(id, +t, 16 / 9)
            ;[...v.position, v.yaw, v.pitch, v.fov].forEach((x, i) => expect(x, k).toBeCloseTo(want[i], 7))
        }
    })
})
