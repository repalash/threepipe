/**
 * AdvancedGroundPlugin's options for a see-through ground that keeps its reflections: edgeFade (a radial alpha fade),
 * reflectionDistortion (the planar reflection bent by the normal map, as three.js Water) and the baker's shadowCatcher.
 * The shaders are checked as their extensions write them (no WebGL in Node).
 */
import {beforeAll, describe, expect, it} from 'vitest'

let tp: typeof import('threepipe')
let webgi: typeof import('../../plugins/webgi-plugins/src/index')
let ShadowMapBaker: typeof import('../../plugins/webgi-plugins/src/utils/ShadowMapBaker').ShadowMapBaker
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index') as any
    webgi = await import('../../plugins/webgi-plugins/src/index')
    ShadowMapBaker = (await import('../../plugins/webgi-plugins/src/utils/ShadowMapBaker')).ShadowMapBaker
}, 60_000)

/** The glsl imports are minified: compare without white space */
const flat = (s: string) => s.replace(/\s+/g, '')

/** A stand-in viewer: every property is a no-op function that returns another stand-in */
function stub(): any {
    const fn = () => stub()
    return new Proxy(fn, {get: (_, key) => key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : stub()})
}

function physicalShader() {
    const lib = tp.ShaderLib.physical
    return {fragmentShader: lib.fragmentShader, vertexShader: lib.vertexShader, defines: {} as Record<string, string>, uniforms: {}}
}

describe('AdvancedGroundPlugin edgeFade', () => {
    it('is off by default and leaves the shader as it is', () => {
        const ground = new webgi.AdvancedGroundPlugin()
        expect(ground.edgeFade).toBe(false)
        const shader = physicalShader()
        ground.edgeFadeExtension.shaderExtender!(shader as any, {} as any, {} as any)
        expect(shader.fragmentShader).toBe(tp.ShaderLib.physical.fragmentShader)
        expect(shader.defines.USE_UV).toBeUndefined()
        expect(ground.edgeFadeExtension.computeCacheKey).toBeTypeOf('function')
    })

    it('multiplies the alpha after opaque_fragment, with uv, and follows the range', () => {
        const ground = new webgi.AdvancedGroundPlugin()
        const keyOff = (ground.edgeFadeExtension.computeCacheKey as () => string)()
        ground.edgeFade = true
        ground.edgeFadeStart = 0.26
        ground.edgeFadeEnd = 0.76
        expect((ground.edgeFadeExtension.computeCacheKey as () => string)()).not.toBe(keyOff)
        const shader = physicalShader()
        ground.edgeFadeExtension.shaderExtender!(shader as any, {} as any, {} as any)
        expect(shader.defines.USE_UV).toBe('')
        const fragment = shader.fragmentShader
        const fade = fragment.indexOf('gl_FragColor.a *= 1.0 - smoothstep(groundEdgeFade.x, groundEdgeFade.y, 2.0 * length(vUv - 0.5))')
        expect(fade).toBeGreaterThan(fragment.indexOf('#include <opaque_fragment>'))
        expect(fade).toBeLessThan(fragment.indexOf('#include <tonemapping_fragment>'))
        expect((ground.edgeFadeExtension.parsFragmentSnippet as () => string)()).toContain('uniform vec2 groundEdgeFade')
        const range = (ground.edgeFadeExtension.extraUniforms as any).groundEdgeFade.value
        expect([range.x, range.y]).toEqual([0.26, 0.76])
    })

    it('serializes its options with the plugin', () => {
        const ground = new webgi.AdvancedGroundPlugin()
        ground.edgeFade = true
        ground.edgeFadeStart = 0.3
        ground.edgeFadeEnd = 0.9
        ground.reflectionDistortion = 1.5
        const json = tp.ThreeSerialization.Serialize(ground)
        expect(json).toMatchObject({edgeFade: true, edgeFadeStart: 0.3, edgeFadeEnd: 0.9, reflectionDistortion: 1.5})
        const other = new webgi.AdvancedGroundPlugin()
        tp.ThreeSerialization.Deserialize(json, other)
        expect([other.edgeFade, other.edgeFadeStart, other.edgeFadeEnd, other.reflectionDistortion]).toEqual([true, 0.3, 0.9, 1.5])
        const range = (other.edgeFadeExtension.extraUniforms as any).groundEdgeFade.value
        expect([range.x, range.y]).toEqual([0.3, 0.9])
    })
})

describe('Reflector2 distortion', () => {
    function reflector() {
        const ground = new webgi.AdvancedGroundPlugin()
        return (ground as any)._mesh as InstanceType<typeof webgi.Reflector2>
    }

    it('offsets the central sample and the blur taps by the shading normal, as three.js Water', () => {
        const mesh = reflector()
        expect(mesh.distortion).toBe(0)
        mesh.distortion = 2
        expect(mesh.materialExtension.extraUniforms.refDistortion.value).toBe(2)
        const shader = physicalShader()
        shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n#glMarker beforeModulation')
        mesh.materialExtension.shaderExtender(shader as any, {} as any, {} as any)
        expect(shader.fragmentShader).toContain('(normal - nonPerturbedNormal).xy * (0.001 + 1.0 / length(vViewPosition)) * refDistortion')
        expect(shader.fragmentShader).toContain('getReflectionColor(material.roughness, material.roughness * d, refOffset)')
        const pars = flat((mesh.materialExtension.parsFragmentSnippet as () => string)())
        expect(pars).toContain(flat('uniform float refDistortion;'))
        expect(pars).toContain(flat('vec2 refUv = vRefUv.xy + vRefUv.w * offset;'))
        expect(pars).toContain(flat('texture2D(tRefDiffuse, refUv/vRefUv.w, mip)'))
        expect(pars).toContain(flat('ofs = refUv + vRefUv.w * blurDist * ofs / tRefDiffuseSize.xy;'))
        expect(pars).not.toContain('vRefUv.xy/vRefUv.w') // no sample left without the offset
    })

    it('reflects the environment around the objects only with the option, in physical mode', () => {
        const ground = new webgi.AdvancedGroundPlugin()
        ;(ground as any)._viewer = stub()
        const mesh = (ground as any)._mesh
        expect(mesh.environment).toBe(false)
        const pars = flat((mesh.materialExtension.parsFragmentSnippet as any)())
        expect(pars).toContain(flat('mix(1.0, saturate((weightSum - 0.001) / 17.0), refEnvironment)').replace(/1\.0/g, '1.0'))
        ground.physicalReflections = true
        ground.reflectionEnvironment = true
        expect(mesh.environment).toBe(true)
        expect(mesh.materialExtension.extraUniforms.refEnvironment.value).toBe(1)
        ground.physicalReflections = false
        expect(mesh.environment).toBe(false)
    })
    it('takes AdvancedGroundPlugin.reflectionDistortion on refresh', () => {
        const ground = new webgi.AdvancedGroundPlugin()
        const mesh = (ground as any)._mesh
        ground.bakedShadows = false
        ;(ground as any)._viewer = stub()
        ground.reflectionDistortion = 0.75
        expect(mesh.distortion).toBe(0.75)
    })
})

describe('ShadowMapBaker shadowCatcher', () => {
    function baker() {
        const viewer = {scene: {addObject() {/* */}}, setDirty() {/* */}} as any
        return new ShadowMapBaker(viewer)
    }
    function extend(b: InstanceType<typeof ShadowMapBaker>) {
        const shader = physicalShader()
        b.materialExtension.shaderExtender!(shader as any, {} as any, {capabilities: {isWebGL2: true}} as any)
        return shader.fragmentShader
    }

    it('makes unshadowed parts of a transparent ground transparent by default', () => {
        const b = baker()
        expect(b.shadowCatcher).toBe(true)
        expect(extend(b)).toContain('float alphaMod')
    })

    it('keeps the material opacity when off, and recompiles for it', () => {
        const b = baker()
        const key = (b.materialExtension.computeCacheKey as () => string)()
        b.shadowCatcher = false
        expect((b.materialExtension.computeCacheKey as () => string)()).not.toBe(key)
        const fragment = extend(b)
        expect(fragment).not.toContain('float alphaMod')
        expect(fragment).toContain('weight = pow(weight, 1.5)') // the alpha vignette is its own option
        b.alphaVignette = false
        expect(extend(b)).not.toContain('weight = pow(weight, 1.5)')
    })

    it('in map mode the shadow darkens the colour, and only the catcher makes the rest transparent', () => {
        const b = baker()
        ;(b as any).groundMapMode = 'map'
        const on = extend(b)
        expect(on).toContain('diffuseColor.rgb *= groundShadow;')
        expect(on).toContain('diffuseColor.a *= max(0., 1.-groundShadow) * transitionOpacity;')
        b.shadowCatcher = false
        const off = extend(b)
        expect(off).toContain('diffuseColor.rgb *= groundShadow;')
        expect(off).not.toContain('diffuseColor.a *=')
    })
})
