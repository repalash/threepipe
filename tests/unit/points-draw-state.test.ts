/**
 * Points drawn by materials that weren't made for them keep their size and shape: the override materials (depth and
 * normal buffers, ViewOverridesPlugin) and the shadow materials of a Points object (PointsDrawState). No WebGL: a fake
 * renderer with a pixel ratio and a viewport.
 */
import {beforeAll, describe, expect, it} from 'vitest'

let tp: any
let pm: typeof import('../../src/utils/points-material')
let vo: any
beforeAll(async() => {
    tp = await import('threepipe')
    pm = await import('../../src/utils/points-material')
    vo = await import('../../src/plugins/rendering/ViewOverrideMaterials')
}, 60_000)

const renderer = (pixelRatio = 2, height = 600, glHeight = height) => ({
    getPixelRatio: () => pixelRatio,
    getCurrentViewport: (v: any) => v.set(0, 0, 800, height),
    // the viewport in the GL state: the shadow pass sets a point light's faces there, not in the renderer
    getContext: () => ({VIEWPORT: 0x0BA2, getParameter: () => new Int32Array([0, 0, 800, glHeight])}),
}) as any
const shader = () => ({
    vertexShader: 'uniform float x;\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: 'void main () {\n#include <normal_fragment_maps>\ngl_FragColor = vec4(1.);\n}',
    uniforms: {} as Record<string, any>,
    defines: {} as Record<string, any>,
})
const points = (material: any, normals = false) => {
    const g = new tp.BufferGeometry()
    g.setAttribute('position', new tp.Float32BufferAttribute([0, 0, 0], 3))
    if (normals) g.setAttribute('normal', new tp.Float32BufferAttribute([0, 1, 0], 3))
    return new tp.Points(g, material)
}

describe('PointsDrawState', () => {
    it('a Points object gets the defines and uniforms of its material; another object none', () => {
        const state = new pm.PointsDrawState()
        const cloud = points(new tp.PointsMaterial2({size: 3, sizeMode: 'pixels', shape: 'square', maxPixelSize: 40}))
        expect(state.update(cloud, renderer())).toBe(true)
        expect(state.key).toContain('"POINTS_SIZE_MODE":0')
        expect(state.uniforms.size.value).toBe(6) // times the pixel ratio, as three.js does
        expect(state.uniforms.pointsHalfHeight.value).toBe(300)
        expect(state.uniforms.pointsMaxPixelSize.value).toBe(40)
        expect(state.update(cloud, renderer())).toBe(false) // same program
        expect(state.update(new tp.Mesh(new tp.BoxGeometry(), new tp.MeshBasicMaterial()), renderer())).toBe(true)
        expect(state.key).toBe('')
    })

    it('patches a shader for points only: size after project_vertex, the shape at the start of main()', () => {
        const state = new pm.PointsDrawState(true)
        const s0 = shader()
        state.update(new tp.Mesh(new tp.BoxGeometry(), new tp.MeshBasicMaterial()), renderer())
        state.patch(s0)
        expect(s0.vertexShader).not.toContain('gl_PointSize')
        const s = shader()
        state.update(points(new tp.PointsMaterial2()), renderer())
        state.patch(s)
        expect(s.vertexShader).toMatch(/#include <project_vertex>[\s\S]*gl_PointSize/)
        expect(s.fragmentShader).toMatch(/void main \(\) \{\s*#if POINTS_SHAPE == 1/) // three.js' distance shader has a space
        expect(s.fragmentShader).toContain('normal = vec3( 0.0, 0.0, 1.0 )')
        expect(s.defines.POINTS_FACING_NORMAL).toBe(1) // no normal attribute
        expect(s.uniforms.pointsHalfHeight).toBe(state.uniforms.pointsHalfHeight)
        state.update(points(new tp.PointsMaterial2(), true), renderer())
        expect(state.key).toContain('"POINTS_FACING_NORMAL":0')
    })
})

describe('override materials and points', () => {
    it('the depth, normal and view override materials put the points key in their program key', () => {
        const cloud = points(new tp.PointsMaterial2())
        const scene = new tp.Scene(), camera = new tp.PerspectiveCamera(), group = null
        const materials = [
            new tp.MeshDepthMaterialOverride({}), new tp.MeshNormalMaterialOverride({}),
            new vo.UnlitOverrideMaterial(), new vo.MaterialIdOverrideMaterial(), new vo.UvOverrideMaterial(),
            new vo.NormalOverrideMaterial(), new vo.NormalWorldOverrideMaterial(), new vo.LinearDepthOverrideMaterial(),
        ]
        const r = Object.assign(renderer(), {resetCurrentMaterial: () => undefined})
        for (const m of materials) {
            const meshKey = m.customProgramCacheKey()
            m.onBeforeRender(r, scene, camera, cloud.geometry, cloud, group)
            expect(m.customProgramCacheKey(), m.constructor.name).toBe(meshKey + m.pointsState.key)
            expect(m.pointsState.key, m.constructor.name).not.toBe('')
            const s = shader()
            s.vertexShader = s.vertexShader.replace('void main() {', 'uniform float opacity;\nvoid main() {')
            m.onBeforeCompile(s, r)
            expect(s.vertexShader, m.constructor.name).toContain('gl_PointSize')
            m.onAfterRender?.(r, scene, camera, cloud.geometry, cloud, group)
        }
    })
})

describe('shadow materials of a Points object', () => {
    it('customDepthMaterial and customDistanceMaterial draw its points, updated in onBeforeShadow', () => {
        const cloud = points(new tp.PointsMaterial2({size: 0.1}))
        tp.iObjectCommons.upgradeObject3D.call(cloud)
        const depth = cloud.customDepthMaterial
        expect(depth.isMeshDepthMaterial).toBe(true)
        expect(depth.depthPacking).toBe(tp.RGBADepthPacking)
        expect(cloud.customDistanceMaterial.isMeshDistanceMaterial).toBe(true)
        expect(cloud.customDepthMaterial).toBe(depth) // made once
        const version = depth.version
        // a face of a point light's atlas (two faces tall): the GL viewport, not the renderer's
        cloud.onBeforeShadow(renderer(1, 2048, 1024), cloud, null, null, cloud.geometry, depth, null)
        expect(depth.pointsState.key).toContain('"POINTS_SIZE_MODE":1')
        expect(depth.pointsState.uniforms.pointsHalfHeight.value).toBe(512)
        // pixel sizes in shadow map pixels: no pixel ratio of the canvas
        cloud.onBeforeShadow(renderer(2, 2048, 1024), cloud, null, null, cloud.geometry, depth, null)
        expect(depth.pointsState.uniforms.pointsPixelRatio.value).toBe(1)
        expect(depth.pointsState.uniforms.size.value).toBeCloseTo(0.1)
        expect(depth.version).toBe(version + 1) // needsUpdate: a new program with the points code
    })

    it('one set before the upgrade is kept and not disposed; one the object made is disposed with it', () => {
        const cloud = points(new tp.PointsMaterial2())
        const mine = new tp.MeshDepthMaterial()
        ;(cloud as any).customDepthMaterial = mine
        tp.iObjectCommons.upgradeObject3D.call(cloud)
        expect(cloud.customDepthMaterial).toBe(mine)
        const made = cloud.customDistanceMaterial
        let mineDisposed = 0, madeDisposed = 0
        mine.addEventListener('dispose', () => mineDisposed++)
        made.addEventListener('dispose', () => madeDisposed++)
        cloud.dispose()
        expect([mineDisposed, madeDisposed]).toEqual([0, 1])
    })

    it('the depth pass of DepthBufferPlugin draws points with its override material, not their shadow material', () => {
        const cloud = points(new tp.PointsMaterial2())
        tp.iObjectCommons.upgradeObject3D.call(cloud)
        const pass = new tp.GBufferRenderPass('depth', () => undefined, new tp.MeshDepthMaterialOverride({}), new tp.Color(), 1)
        expect(pass.preprocessObject(cloud)).toBe(cloud.material)
        expect(cloud.forcedOverrideMaterial).toBeUndefined()
    })
})
