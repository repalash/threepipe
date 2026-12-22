/**
 * SSContactShadowsPlugin gives three's getShadow one more argument (the light's direction), so it rewrites the calls in
 * lights_fragment_begin. CascadedShadowsPlugin adds its own copies of the calls to that chunk (for the cascades), before
 * three's: every call has to be rewritten, else a material lit by a shadowed light without cascades compiles no shader
 * (`'getShadow' : no matching overloaded function found`) in an app with both plugins.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any, SSContactShadowsPlugin: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    SSContactShadowsPlugin = (await import('../../plugins/webgi-plugins/src/plugins/postprocessing/SSContactShadowsPlugin')).SSContactShadowsPlugin
}, 60_000)

/** The fragment shader SSContactShadowsPlugin makes of three's shadow and light chunks */
function extended() {
    const shader = {defines: {SSCS_ENABLED: 1}, fragmentShader: '#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>\n', vertexShader: '', uniforms: {}}
    new SSContactShadowsPlugin().materialExtension.shaderExtender(shader, new tp.PhysicalMaterial(), undefined)
    return shader.fragmentShader as string
}
/** The getShadow calls of the directional and spot lights, and how many take the light's direction */
function calls(frag: string) {
    const all = [...frag.matchAll(/getShadow\( (directional|spot)ShadowMap\[ i \][^;]*;/g)].map(m => m[0])
    return {all: all.length, withDirection: all.filter(c => c.includes('directLight.direction')).length}
}

test('every directional and spot light call takes the direction, with CascadedShadowsPlugin\'s calls in the chunk', () => {
    // its constructor adds the cascades' calls to three's lights_fragment_begin (for every material of the page)
    new tp.CascadedShadowsPlugin(false)
    expect(tp.ShaderChunk.lights_fragment_begin).toContain('defined( USE_CSM ) && defined( CSM_CASCADES )')
    const frag = extended()
    expect(frag).toContain('vec4 shadowCoord, vec3 lightDirection )')
    const {all, withDirection} = calls(frag)
    expect(all).toBeGreaterThan(2) // the cascades' calls and three's own
    expect(withDirection).toBe(all)
})
