/**
 * SSContactShadowsPlugin gives three.js's getShadow functions a 7th argument, the light direction. Every getShadow call
 * in the patched shader passes it, also the one inside three.js r187's getSunShadow (SunLight cascades): with a
 * 6-argument call left, a physical material with a shadow-casting SunLight did not compile. No WebGL.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any, SSContactShadowsPlugin: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    SSContactShadowsPlugin = (await import('../../plugins/webgi-plugins/src/plugins/postprocessing/SSContactShadowsPlugin')).SSContactShadowsPlugin
}, 60_000)

// the argument count of each getShadow / getSunShadow call (not the definitions)
function callArgCounts(source: string, name: string) {
    const counts: number[] = []
    const re = new RegExp(`(?<!float )\\b${name}\\(`, 'g')
    for (let m = re.exec(source); m; m = re.exec(source)) {
        let depth = 0, args = 1, i = m.index + m[0].length
        for (; i < source.length; i++) {
            const c = source[i]
            if (c === '(' || c === '[') depth++
            else if (c === ')' || c === ']') {
                if (depth === 0) break
                depth--
            } else if (c === ',' && depth === 0) args++
        }
        counts.push(args)
    }
    return counts
}

test('every getShadow call passes the light direction, also in getSunShadow', () => {
    const plugin = new SSContactShadowsPlugin()
    const shader = {
        defines: {SSCS_ENABLED: 1},
        uniforms: {},
        vertexShader: '',
        fragmentShader: '#include <shadowmap_pars_fragment>\nvoid main() {\n#include <lights_fragment_begin>\n}',
    }
    plugin.materialExtension.shaderExtender(shader, new tp.PhysicalMaterial(), {userData: {}})
    const fs = shader.fragmentShader

    const getShadow = callArgCounts(fs, 'getShadow')
    expect(getShadow.length).toBeGreaterThan(0)
    expect(getShadow.every(n => n === 7), `getShadow argument counts: ${getShadow}`).toBe(true)

    if (tp.ShaderChunk.shadowmap_pars_fragment.includes('float getSunShadow(')) { // three.js r187+
        expect(fs).toMatch(/int shadowIndex,\s*vec3 lightDirection\s*\)\s*\{/)
        const getSunShadow = callArgCounts(fs, 'getSunShadow')
        expect(getSunShadow.length).toBeGreaterThan(0)
        expect(getSunShadow.every(n => n === 4), `getSunShadow argument counts: ${getSunShadow}`).toBe(true)
    }
})
