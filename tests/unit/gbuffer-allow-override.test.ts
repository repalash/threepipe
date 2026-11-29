/**
 * `allowOverride: false` in the GBuffer, depth and normal passes: such a material is not drawn with the override material
 * of the pass but with its own shader (three.js skips `scene.overrideMaterial` for it), so its colour would land in the
 * depth and normal targets. Spark's splat renderer is one. The pass leaves it out unless the material asks to be drawn,
 * or the pass forced it on the object (customDepthMaterial, customGBufferMaterial). No WebGL: only the material
 * preprocessing, which decides what the opaque-only render of the pass draws.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

/** A pass like GBufferPlugin's or DepthBufferPlugin's: an override material, an opaque-only render */
const pass = (override?: any) => new tp.GBufferRenderPass('gbuffer', undefined, override ?? new tp.MeshNormalMaterial(), new tp.Color(1, 1, 1), 1)

/** A raw ShaderMaterial like Spark's: transparent, opacity 1, no map */
const ownShader = (params: any = {}, userData: any = {}) =>
    Object.assign(new tp.ShaderMaterial({transparent: true, depthWrite: false, allowOverride: false, ...params}), {userData: {...userData}})

/** Whether the opaque-only render of the pass draws the material, after preprocessing */
function drawn(p: any, material: any) {
    p.preprocessMaterial(material)
    return !material.transparent
}

describe('GBufferRenderPass: materials with allowOverride false', {timeout}, () => {
    test('left out: transparent, opacity 1 and no map (it used to be drawn as opaque with its own shader)', () => {
        expect(drawn(pass(), ownShader())).toBe(false)
    })
    test('left out when opaque too', () => {
        expect(drawn(pass(), ownShader({transparent: false}))).toBe(false)
    })
    test('drawn when the material asks for it: userData.renderToGBuffer or renderToDepth true', () => {
        expect(drawn(pass(), ownShader({}, {renderToGBuffer: true}))).toBe(true)
        expect(drawn(pass(), ownShader({}, {renderToDepth: true}))).toBe(true)
    })
    test('a blanket true from the pass caller does not draw it (NormalBufferPlugin.renderTransparent)', () => {
        const p = pass()
        const m = ownShader()
        p.preprocessMaterial(m, true)
        expect(m.transparent).toBe(true)
    })
    test('drawn when the pass forced it on the object (customDepthMaterial, customGBufferMaterial)', () => {
        const p = pass()
        const forced = ownShader({transparent: false})
        p.forceObjectMaterial(new tp.Mesh(), forced)
        expect(drawn(p, forced)).toBe(true)
    })
    test('unchanged for materials that take the override (allowOverride true, the default)', () => {
        const m = Object.assign(new tp.MeshBasicMaterial({transparent: true}), {userData: {}})
        expect(drawn(pass(), m)).toBe(true)
        const withMap = Object.assign(new tp.MeshBasicMaterial({transparent: true, map: new tp.Texture()}), {userData: {}})
        expect(drawn(pass(), withMap)).toBe(false)
    })
    test('without an override material the pass draws every material itself, so nothing is left out', () => {
        const p = pass()
        p.overrideMaterial = null
        expect(drawn(p, ownShader())).toBe(true)
    })
    test('the same in a depth pass', () => {
        expect(drawn(pass(new tp.MeshDepthMaterial()), ownShader())).toBe(false)
    })
})
