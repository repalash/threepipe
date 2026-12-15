import {describe, expect, test, vi} from 'vitest'
import {ACESFilmicToneMapping, LinearToneMapping, MeshBasicMaterial} from 'three'
import {SnapObjectResources, TonemapPlugin} from 'threepipe'

const curve = {
    name: 'Test curve',
    functionName: 'TestCurve',
    glsl: 'vec3 TestCurve(vec3 c) { return c * toneMappingExposure / (1.0 + c); }',
}

const snippet = (p: TonemapPlugin) => (p.parsFragmentSnippet as () => string)()
const cacheKey = (p: TonemapPlugin) => (p.computeCacheKey as (m: any) => string)(new MeshBasicMaterial())

describe('TonemapPlugin registered tone curves', () => {
    test('an id under 1000 is refused (three.js uses the small numbers)', () => {
        expect(() => TonemapPlugin.RegisterToneMapping(7, curve)).toThrow()
    })

    test('a registered curve is called by the screen pass, with three.js on Linear for the exposure uniform', () => {
        TonemapPlugin.RegisterToneMapping(1900, curve)
        expect(TonemapPlugin.RegisteredToneMappings.get(1900)).toBe(curve)
        const p = new TonemapPlugin()
        p.toneMapping = 1900 as any
        p.exposure = 1.5
        const s = snippet(p)
        expect(s).toContain(curve.glsl)
        expect(s).toContain('#define TONEMAP_CURVE TestCurve')
        const renderer: any = {toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1}
        p.onObjectRender({} as any, new MeshBasicMaterial() as any, renderer)
        expect(renderer.toneMapping).toBe(LinearToneMapping)
        expect(renderer.toneMappingExposure).toBe(1.5)
        p.onAfterRender({} as any, {} as any, renderer)
        expect(renderer.toneMapping).toBe(ACESFilmicToneMapping)
    })

    test('a built-in mode keeps three.js tone mapping and no curve', () => {
        const p = new TonemapPlugin()
        p.toneMapping = ACESFilmicToneMapping
        expect(snippet(p)).not.toContain('TONEMAP_CURVE ')
        const renderer: any = {toneMapping: LinearToneMapping, toneMappingExposure: 1}
        p.onObjectRender({} as any, new MeshBasicMaterial() as any, renderer)
        expect(renderer.toneMapping).toBe(ACESFilmicToneMapping)
    })

    test('each curve compiles its own program: the cache key names it', () => {
        TonemapPlugin.RegisterToneMapping(1901, {...curve, name: 'Other', functionName: 'OtherCurve', glsl: 'vec3 OtherCurve(vec3 c) { return c; }'})
        const p = new TonemapPlugin()
        const builtIn = cacheKey(p)
        p.toneMapping = 1900 as any
        const a = cacheKey(p)
        p.toneMapping = 1901 as any
        const b = cacheKey(p)
        expect(new Set([builtIn, a, b]).size).toBe(3)
    })

    test('an id not registered draws Linear, with one warning, and no curve', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const p = new TonemapPlugin()
        p.toneMapping = 1999 as any
        expect(snippet(p)).not.toContain('TONEMAP_CURVE ')
        snippet(p)
        expect(warn.mock.calls.filter(c => c.join(' ').includes('not registered')).length).toBe(1)
        const renderer: any = {toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1}
        p.onObjectRender({} as any, new MeshBasicMaterial() as any, renderer)
        expect(renderer.toneMapping).toBe(LinearToneMapping)
        warn.mockRestore()
    })

    test('the Mode dropdown lists the registered curves', () => {
        const p = new TonemapPlugin()
        const mode = (p.uiConfig.children as any[]).find(c => (typeof c.label === 'function' ? c.label() : c.label) === 'Mode')
        const options = typeof mode.children === 'function' ? mode.children() : mode.children
        expect(options.map((o: any) => o.label)).toContain('Test curve')
        expect(options.find((o: any) => o.label === 'Test curve').value).toBe(1900)
    })

    test('material previews (snapObject) draw a registered curve too, Linear for one not registered', () => {
        TonemapPlugin.RegisterToneMapping(1900, curve)
        const r = new SnapObjectResources()
        r.setOutput({toneMapping: 1900, exposure: 2})
        expect(r.material.defines.SNAP_TONE_MAPPING).toBe('TestCurve')
        expect(r.material.fragmentShader).toContain(curve.glsl)
        expect(r.material.uniforms.toneMappingExposure.value).toBe(2)
        r.setOutput({toneMapping: 1998})
        expect(r.material.defines.SNAP_TONE_MAPPING).toBe('LinearToneMapping')
        expect(r.material.fragmentShader).not.toContain(curve.glsl)
        r.setOutput({toneMapping: ACESFilmicToneMapping})
        expect(r.material.defines.SNAP_TONE_MAPPING).toBe('ACESFilmicToneMapping')
        r.dispose()
    })
})
