/**
 * GBufferPlugin material variants: which objects the G-buffer pass draws with a per-material GBufferMaterial variant,
 * that the variants are reused and kept stable (no program rebuild per draw), and that the objects get their own
 * material back after the pass. No WebGL: the pass's per-object hooks and the material's onBeforeRender are called
 * directly, with the parts of a renderer they use.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import type {WebGLProgramParametersWithUniforms, WebGLRenderer} from 'three'
import type {GBufferMaterial} from './GBufferMaterial'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    // through the package entry: importing the plugin module alone runs into an import cycle
    tp = await import('../../index')
}, timeout)

/** The plugin with the parts of a viewer that `_createPass` and `createMaterial` use. */
function plugin() {
    const p = new tp.GBufferPlugin()
    const viewer = {dirty: 0, setDirty() { this.dirty++ }, console, addEventListener: () => undefined, removeEventListener: () => undefined, getPlugin: () => undefined, renderManager: {isWebGL2: true, createTarget: () => new tp.WebGLRenderTarget(1, 1), disposeTarget: () => undefined, screenPass: {material: {registerMaterialExtensions: () => undefined, unregisterMaterialExtensions: () => undefined}}}}
    p._viewer = viewer
    return {p, pass: p._createPass()}
}

/** A mesh upgraded as threepipe does for the objects of a scene (its `material` follows `forcedOverrideMaterial`). */
const mesh = (material: any) => {
    const o = new tp.Mesh(new tp.BoxGeometry(1, 1, 1), material)
    tp.iObjectCommons.upgradeObject3D.call(o)
    return o
}
const opaque = (params: any = {}, userData: any = {}) => Object.assign(new tp.PhysicalMaterial(params), {userData: {...userData}})

/** Draws the object with the material the pass gave it, as three.js does (onBeforeRender, then onAfterRender). */
function draw(object: any) {
    const m = object.material
    const renderer = {materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined, getRenderTarget: () => null}
    const camera = new tp.PerspectiveCamera2()
    m.onBeforeRender(renderer, new tp.Scene(), camera, object.geometry, object, null)
    m.onAfterRender(renderer, new tp.Scene(), camera, object.geometry, object, null)
    return m
}

describe('GBufferPlugin.materialVariants', {timeout}, () => {
    test('an opaque mesh is drawn with a variant, reused for the same kind of material', () => {
        const {p, pass} = plugin()
        const a = mesh(opaque()), b = mesh(opaque({color: 0xff0000})), c = mesh(opaque({normalMap: new tp.Texture()}))
        const va = pass.preprocessObject(a), vb = pass.preprocessObject(b), vc = pass.preprocessObject(c)
        expect(va.isGBufferMaterial).toBe(true)
        expect(va.stableSource).toBe(true)
        expect(va.allowOverride).toBe(false)
        expect(va.transparent).toBe(false)
        expect(a.forcedOverrideMaterial).toBe(va)
        // the colour is no input of the G-buffer program: the same variant
        expect(vb).toBe(va)
        // a normal map is: another one
        expect(vc).not.toBe(va)
        expect(vc.flagUpdaters).toBe(p.material.flagUpdaters)
    })

    test('the object gets its own material back after the pass', () => {
        const {pass} = plugin()
        const m = opaque(), o = mesh(m)
        pass.preprocessObject(o)
        expect(o.material).not.toBe(m)
        pass.postprocessObject(o)
        expect(o.forcedOverrideMaterial).toBeUndefined()
        expect(o.material).toBe(m)
    })

    test('the shared material for what a variant cannot draw', () => {
        const {pass} = plugin()
        const cases = [
            mesh(opaque({transparent: true, opacity: 0.5})),
            mesh(opaque({transmission: 1})),
            mesh(opaque({}, {pluginsDisabled: true})),
            mesh(opaque({}, {renderToGBuffer: false})),
            mesh(opaque({}, {renderToDepth: false})),
            // an array with a transparent material: the shared material for all of it
            mesh([opaque(), opaque({transparent: true, opacity: 0.5})]),
            // not upgraded: a plain three.js mesh does not draw a forced material
            new tp.Mesh(new tp.BoxGeometry(1, 1, 1), opaque()),
        ]
        for (const o of cases) {
            const m = o.material
            expect(pass.preprocessObject(o)).toBe(m)
            expect(o.forcedOverrideMaterial).toBeUndefined()
        }
        // an object whose material is forced by something else keeps it
        const forced = mesh(opaque()), other = opaque()
        forced.forcedOverrideMaterial = other
        expect(pass.preprocessObject(forced)).toBe(other)
        expect(forced.forcedOverrideMaterial).toBe(other)
    })

    test('a material array gets an array of variants, the same array every frame', () => {
        const {pass} = plugin()
        const plain = opaque(), mapped = opaque({normalMap: new tp.Texture()})
        const o = mesh([plain, mapped])
        o.geometry.addGroup(0, 18, 0); o.geometry.addGroup(18, 18, 1)
        const vs = pass.preprocessObject(o)
        expect(Array.isArray(vs)).toBe(true)
        expect(vs.length).toBe(2)
        expect(vs[0].stableSource && vs[1].stableSource).toBe(true)
        expect(vs[0]).not.toBe(vs[1])
        expect(o.forcedOverrideMaterial).toBe(vs)
        pass.postprocessObject(o)
        expect(o.material).toEqual([plain, mapped])
        // next frame: the same array
        expect(pass.preprocessObject(o)).toBe(vs)
        pass.postprocessObject(o)
        // a group draw reads its own source material
        pass.preprocessObject(o)
        const renderer = {materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined, getRenderTarget: () => null}
        vs[1].onBeforeRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, o.geometry.groups[1])
        expect(vs[1].uniforms.normalMap.value).toBe(mapped.normalMap)
        pass.postprocessObject(o)
        // a material changed without changing its variant (version only): the same array
        mapped.needsUpdate = true
        expect(pass.preprocessObject(o)).toBe(vs)
        pass.postprocessObject(o)
        // a change that needs another variant (a bump map): a new array
        plain.bumpMap = new tp.Texture()
        plain.needsUpdate = true
        const vs3 = pass.preprocessObject(o)
        expect(vs3).not.toBe(vs)
        expect(vs3[0]).not.toBe(vs[0])
        pass.postprocessObject(o)
    })

    test('a hidden material (visible false) keeps the shared path: three.js skips it, a forced variant would be drawn', () => {
        const {pass} = plugin()
        const hidden = opaque()
        hidden.visible = false
        const o = mesh(hidden)
        // three.js checks the visibility of the object's material: the source's, not the variant's
        expect(pass.preprocessObject(o)).toBe(hidden)
        expect(o.forcedOverrideMaterial).toBeUndefined()
        const shown = opaque()
        const a = mesh([shown, hidden])
        a.geometry.addGroup(0, 18, 0); a.geometry.addGroup(18, 18, 1)
        expect(pass.preprocessObject(a)).toEqual([shown, hidden])
        expect(a.forcedOverrideMaterial).toBeUndefined()
    })

    test('a material array changed in place (other materials, same versions) gets the variants of its new materials', () => {
        const {pass} = plugin()
        const plain = opaque(), plain2 = opaque(), mapped = opaque({normalMap: new tp.Texture()})
        // the same version counters, so only the identity tells them apart
        mapped.version = plain.version
        const list = [plain, plain2]
        const o = mesh(list)
        o.geometry.addGroup(0, 18, 0); o.geometry.addGroup(18, 18, 1)
        const vs = pass.preprocessObject(o)
        pass.postprocessObject(o)
        // the mesh's own array (the upgraded object keeps its materials in currentMaterial), changed in place
        const own = o.material
        expect(Array.isArray(own)).toBe(true)
        own[1] = mapped
        const vs2 = pass.preprocessObject(o)
        pass.postprocessObject(o)
        expect(vs2[1]).not.toBe(vs[1])
        expect(vs2[1]).toBe(pass.preprocessObject(mesh(mapped)))
    })

    test('a source material losing or swapping an extension gets another variant, also with no version change, alone or in an array', () => {
        const {pass} = plugin()
        const extA = {uuid: 'ext-a', isCompatible: () => true}, extB = {uuid: 'ext-b', isCompatible: () => true}
        const plain = opaque(), extended = opaque()
        extended.registerMaterialExtensions([extA])
        const o = mesh([plain, extended])
        o.geometry.addGroup(0, 18, 0); o.geometry.addGroup(18, 18, 1)
        const vs = pass.preprocessObject(o)
        pass.postprocessObject(o)
        const version = extended.version
        extended.materialExtensions = [] // set directly: no version change
        expect(extended.version).toBe(version)
        const vs2 = pass.preprocessObject(o)
        pass.postprocessObject(o)
        expect(vs2[1]).not.toBe(vs[1])
        expect(vs2[1]).toBe(vs2[0])
        // one material: an extension swapped for another (the same count)
        const single = opaque()
        single.registerMaterialExtensions([extA])
        const s = mesh(single)
        const va = pass.preprocessObject(s)
        pass.postprocessObject(s)
        single.unregisterMaterialExtensions([extA])
        single.registerMaterialExtensions([extB])
        expect(pass.preprocessObject(s)).not.toBe(va)
        pass.postprocessObject(s)
    })

    test('the key of a material is cached until its version changes', () => {
        const {p} = plugin()
        const m = opaque()
        const k1 = p._variantKey(m)
        expect(p._variantKey(m)).toBe(k1)
        m.normalMap = new tp.Texture(); m.needsUpdate = true
        expect(p._variantKey(m)).not.toBe(k1)
    })

    test('off: every object uses the shared material, as before', () => {
        const {p, pass} = plugin()
        p.materialVariants = false
        const o = mesh(opaque())
        expect(pass.preprocessObject(o)).toBe(o.material)
        expect(o.forcedOverrideMaterial).toBeUndefined()
    })

    test('a variant keeps its version over many draws; the shared material bumps it on every draw', () => {
        const {p, pass} = plugin()
        const objects = [mesh(opaque()), mesh(opaque({color: 0x00ff00})), mesh(opaque({roughness: 0.2}))]
        const v = pass.preprocessObject(objects[0])
        for (const o of objects.slice(1)) pass.preprocessObject(o)
        draw(objects[0])
        const version = v.version
        for (let i = 0; i < 10; i++) for (const o of objects) draw(o)
        expect(v.version).toBe(version)
        for (const o of objects) pass.postprocessObject(o)

        // the shared material, set on the object as the pass's override would draw it
        p.materialVariants = false
        const shared = p.material, o = mesh(opaque())
        const before = shared.version
        for (let i = 0; i < 5; i++) {
            shared.onBeforeRender({materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined}, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
            shared.onAfterRender({}, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
        }
        expect(shared.version - before).toBeGreaterThanOrEqual(5)
    })

    test('a variant draws the source material in full (normal map, side, alpha test)', () => {
        const {pass} = plugin()
        const normalMap = new tp.Texture()
        const o = mesh(opaque({normalMap, side: tp.FrontSide, alphaTest: 0.5}))
        const v = pass.preprocessObject(o)
        const renderer = {materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined, getRenderTarget: () => null}
        v.onBeforeRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
        expect(v.uniforms.normalMap.value).toBe(normalMap)
        expect(v.side).toBe(tp.FrontSide)
        expect(v.uniforms.alphaTest.value).toBe(0.5)
    })

    test('the alpha cut takes the opacity of the source material, as the render', () => {
        const {pass} = plugin()
        const o = mesh(opaque({opacity: 0.5, alphaTest: 0.4}))
        const v = pass.preprocessObject(o)
        const renderer = {materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined, getRenderTarget: () => null}
        v.onBeforeRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
        expect(v.uniforms.opacity.value).toBe(0.5)
        expect(v.fragmentShader.replace(/\s+/g, '')).toContain('vec4diffuseColor=vec4(1.,1.,1.,opacity);')
        v.reset()
        expect(v.uniforms.opacity.value).toBe(1)
    })

    test('the alpha hash of the source material is in the shader, with its vPosition (three\'s begin_vertex sets it)', () => {
        const {p} = plugin()
        const frag = p.material.fragmentShader.replace(/\s+/g, ''), vert = p.material.vertexShader.replace(/\s+/g, '')
        expect(frag).toContain('#include<alphahash_pars_fragment>')
        expect(frag).toContain('#include<alphahash_fragment>')
        expect(frag).toContain('#ifdefUSE_ALPHAHASHvaryingvec3vPosition;')
        expect(vert).toContain('#ifdefUSE_ALPHAHASHvaryingvec3vPosition;')
    })

    test('a new extension on the shared material drops the variants; removing the plugin disposes them', () => {
        const {p, pass} = plugin()
        const o = mesh(opaque())
        const v1 = pass.preprocessObject(o)
        pass.postprocessObject(o)
        let disposed = 0
        v1.addEventListener('dispose', () => disposed++)
        p.material.registerMaterialExtensions([{uuid: 'test-ext', isCompatible: () => true}])
        const v2 = pass.preprocessObject(o)
        expect(v2).not.toBe(v1)
        expect(disposed).toBe(1)
        expect(v2.materialExtensions.some((e: any) => e.uuid === 'test-ext')).toBe(true)
        pass.postprocessObject(o)
        let disposed2 = 0
        v2.addEventListener('dispose', () => disposed2++)
        p.onRemove(p._viewer)
        expect(disposed2).toBe(1)
    })
})

describe('GBufferMaterial of fat lines', {timeout}, () => {
    // createLineGBufferMaterial copies the declarations after `#glMarker importsEnd` into the line's own shader, which
    // already has `uniform float opacity`: a second one does not compile (redefinition)
    test('the merged fragment shader declares opacity once', async() => {
        const {createLineGBufferMaterial} = await import('../../utils/line-material')
        const line = new tp.LineSegments2(new tp.LineSegmentsGeometry(), new tp.LineMaterial2())
        const m = createLineGBufferMaterial(line) as GBufferMaterial
        const shader = {vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, uniforms: {...m.uniforms}, defines: {...m.defines}}
        // the parts of the program parameters that the merge reads and writes
        m.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, {} as WebGLRenderer)
        expect(shader.fragmentShader).toContain('IS_DEPTH_MATERIAL') // merged
        expect(shader.fragmentShader.match(/uniform\s+float\s+opacity\s*;/g)).toHaveLength(1)
    })
    // the line's <common> declares vPosition with USE_ALPHAHASH: the G-buffer shader's own declaration is not merged
    test('the merged shaders take vPosition from the line\'s common, not a second declaration', async() => {
        const {createLineGBufferMaterial} = await import('../../utils/line-material')
        const line = new tp.LineSegments2(new tp.LineSegmentsGeometry(), new tp.LineMaterial2())
        const m = createLineGBufferMaterial(line) as GBufferMaterial
        const shader = {vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, uniforms: {...m.uniforms}, defines: {...m.defines}}
        m.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, {} as WebGLRenderer)
        for (const source of [shader.vertexShader, shader.fragmentShader]) {
            expect(source).toContain('IS_DEPTH_MATERIAL') // merged
            expect(source).toContain('#include <common>')
            expect(source).not.toMatch(/varying\s+vec3\s+vPosition\s*;/)
        }
        // the G-buffer shader of meshes, which does not include common, still declares it
        expect(m.vertexShader).toMatch(/varying\s+vec3\s+vPosition\s*;/)
        expect(m.fragmentShader).toMatch(/varying\s+vec3\s+vPosition\s*;/)
    })
})

describe('GBufferPlugin.requestBackfaces', {timeout}, () => {
    test('a variant draws the other side of its source material while backfaces is set', () => {
        const {pass} = plugin()
        const sideOf = (side: number, backfaces: boolean) => {
            const o = mesh(opaque({side}))
            const v = pass.preprocessObject(o)
            v.backfaces = backfaces
            const renderer = {materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined, getRenderTarget: () => null}
            v.onBeforeRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
            const s = v.side
            v.onAfterRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
            v.backfaces = false
            return s
        }
        expect(sideOf(tp.FrontSide, false)).toBe(tp.FrontSide)
        expect(sideOf(tp.FrontSide, true)).toBe(tp.BackSide)
        expect(sideOf(tp.DoubleSide, true)).toBe(tp.BackSide)
        expect(sideOf(tp.BackSide, true)).toBe(tp.FrontSide)
    })

    test('a GBufferMaterial of several objects draws the other side of each, in every back-face draw', () => {
        const {p, pass} = plugin()
        const shared = new tp.GBufferMaterial(true)
        const a = mesh(opaque({side: tp.FrontSide})), b = mesh(opaque({side: tp.FrontSide}))
        a.customGBufferMaterial = shared
        b.customGBufferMaterial = shared
        p._drawingBackfaces = true
        pass.preprocessObject(a)
        pass.preprocessObject(b)
        const renderer = {materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined, getRenderTarget: () => null}
        const sides: number[] = []
        for (const o of [a, b, a, b]) {
            shared.onBeforeRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
            sides.push(shared.side)
            shared.onAfterRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
        }
        expect(sides).toEqual([tp.BackSide, tp.BackSide, tp.BackSide, tp.BackSide])
        p._drawingBackfaces = false
    })

    test('with the depth of the front faces, a back-face draw compiles the test against it', () => {
        const {pass} = plugin()
        const o = mesh(opaque())
        const v = pass.preprocessObject(o)
        const renderer = {materials: {refreshTransformUniform: () => undefined}, resetCurrentMaterial: () => undefined, getRenderTarget: () => null}
        const front = new tp.Texture({width: 640, height: 480})
        v.backfaces = true
        v.frontDepth = front
        v.onBeforeRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
        expect(v.defines.GBUFFER_BACKFACES).toBe(1)
        expect(v.uniforms.tFrontDepth.value).toBe(front)
        expect(v.uniforms.frontDepthSize.value.toArray()).toEqual([640, 480])
        expect(v.fragmentShader.replace(/\s+/g, '')).toContain('if(backZ<frontSqrt*frontSqrt*(1.0-2e-3)-frontSqrt*1.25e-4)discard;')
        v.backfaces = false
        v.onBeforeRender(renderer, new tp.Scene(), new tp.PerspectiveCamera2(), o.geometry, o, null)
        expect(v.defines.GBUFFER_BACKFACES).toBeUndefined()
        expect(v.uniforms.tFrontDepth.value).toBe(null)
    })

    test('while a user asks, the pass renders again into the back-face target with the materials flipped; freed when nobody asks', () => {
        // the renders of the pass, with the target and the state of the materials at the time
        const renders: {target: any, shared: boolean, variant: boolean, newVariant: boolean, front: boolean, custom: boolean}[] = []
        let p: any, pass: any
        const o = mesh(opaque())
        // an object with its own GBufferMaterial: drawn with it in both renders
        const c = mesh(opaque())
        c.customGBufferMaterial = new tp.GBufferMaterial(true)
        const spy = vi.spyOn(tp.GBufferRenderPass.prototype, 'render').mockImplementation(function(this: any) {
            const v = pass.preprocessObject(o)
            const cm = pass.preprocessObject(c)
            // a kind of material first seen in this render gets a variant made now
            const fresh = pass.preprocessObject(mesh(opaque({normalMap: new tp.Texture(), side: renders.length ? tp.BackSide : tp.FrontSide})))
            renders.push({target: typeof this.target === 'function' ? this.target() : this.target, shared: p.material.backfaces, variant: v.backfaces, newVariant: fresh.backfaces,
                // only the back faces behind the front ones: the materials get the depth of the first render
                front: !!p.normalDepthTexture && v.frontDepth === p.normalDepthTexture && fresh.frontDepth === p.normalDepthTexture,
                custom: cm === c.customGBufferMaterial && cm.backfaces && cm.frontDepth === p.normalDepthTexture})
            pass.postprocessObject(o)
            pass.postprocessObject(c)
        })
        try {
            ({p, pass} = plugin())
            pass.render({})
            expect(renders.length).toBe(1)
            expect(p.backfaceTarget).toBeUndefined()

            p.requestBackfaces('a')
            p.requestBackfaces('b')
            renders.length = 0
            pass.render({})
            expect(renders.length).toBe(2)
            expect(renders[0]).toEqual({target: p.target, shared: false, variant: false, newVariant: false, front: false, custom: false})
            expect(renders[1].target).toBe(p.backfaceTarget)
            expect(renders[1]).toMatchObject({shared: true, variant: true, newVariant: true, front: true, custom: true})
            // the back faces have their own variants, which keep backfaces on (a stable program); the ones of the first
            // render are never switched
            expect(p._backVariants.size).toBe(p._variants.size)
            for (const v of p._backVariants.values()) expect(v.backfaces).toBe(true)
            for (const v of p._backVariants.values()) expect([...p._variants.values()]).not.toContain(v)
            expect(p.backfaceTexture).toBe(p.backfaceTarget.texture)
            // not in the unpack extension that every G-buffer user registers: a shader that reads it declares its own sampler
            expect(Object.keys(p.unpackExtension.extraUniforms)).toEqual(['tNormalDepth', 'tGBufferFlags', 'tGBufferDepthTexture'])
            expect(Object.keys(p.unpackExtension.extraDefines).some((k: string) => /BACKFACE/.test(k))).toBe(false)
            // the pass and its materials are back as they were
            expect(pass.target()).toBe(p.target)
            expect(p.material.backfaces).toBe(false)
            for (const v of p._variants.values()) expect([v.backfaces, v.frontDepth]).toEqual([false, undefined])

            // one user stops: still drawn; both stop: freed, one render again
            p.requestBackfaces('a', false)
            expect(p.rendersBackfaces).toBe(true)
            p.requestBackfaces('b', false)
            expect(p.rendersBackfaces).toBe(false)
            expect(p.backfaceTarget).toBeUndefined()
            expect(p._backVariants.size).toBe(0)
            renders.length = 0
            pass.render({})
            expect(renders.length).toBe(1)
        } finally {
            spy.mockRestore()
        }
    })
})
