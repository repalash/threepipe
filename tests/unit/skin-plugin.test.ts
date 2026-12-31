import {describe, expect, it} from 'vitest'
import {BoxGeometry, BufferGeometry, DirectionalLight, Float32BufferAttribute, Mesh, MeshPhysicalMaterial, PlaneGeometry, Scene, SphereGeometry, Texture} from 'three'
import {lightState, meshState} from '../../plugins/human/src/skin/SkinLightPass'
import {analyzeUvs} from '../../plugins/human/src/skin/uvLayout'
import {diffusionCdf, fitDiffusion, gaussianCdf, MEASURED_SKIN, scatterDistance, SKIN_BLUR_SIGMAS} from '../../plugins/human/src/skin/diffusion'
import {SKIN_DEFAULTS, skinGLTFExtension, SkinPlugin} from '../../plugins/human/src'

describe('skin diffusion profile', () => {
    it('has a cumulative share that matches the numerically integrated profile', () => {
        const d = 0.8
        // R(r) = (e^(-r/d) + e^(-r/3d)) / (8 pi d r), over 2 pi r dr
        const R = (r: number) => (Math.exp(-r / d) + Math.exp(-r / (3 * d))) / (4 * d)
        let sum = 0
        const dr = 0.001
        for (let r = dr / 2; r < 3; r += dr) sum += R(r) * dr
        expect(diffusionCdf(3, d)).toBeCloseTo(sum, 4)
        expect(diffusionCdf(1000, d)).toBeCloseTo(1, 6)
    })

    it.each([0.07, 0.14, 0.28, 0.44, 0.8, 1.2])('fits the blurs to the profile for d = %f mm', d => {
        const w = fitDiffusion(d)
        expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6)
        expect(Math.min(...w)).toBeGreaterThanOrEqual(0)
        for (let r = 0.3; r < 20; r *= 1.2) {
            const fit = w[0] + SKIN_BLUR_SIGMAS.reduce((t, s, i) => t + w[i + 1] * gaussianCdf(r, s), 0)
            expect(Math.abs(fit - diffusionCdf(r, d))).toBeLessThan(0.055)
        }
    })

    it('does not blur without a scatter distance, and blurs more for a longer one', () => {
        expect(fitDiffusion(0)).toEqual([1, 0, 0, 0])
        const near = fitDiffusion(0.2), far = fitDiffusion(1)
        expect(far[0]).toBeLessThan(near[0])
        expect(far[3]).toBeGreaterThan(near[3])
    })

    it('spreads red the farthest in measured skin', () => {
        const [r, g, b] = SKIN_DEFAULTS.scatterDistance
        expect(r).toBeCloseTo(scatterDistance(MEASURED_SKIN.meanFreePath[0], MEASURED_SKIN.reflectance[0]), 3)
        expect(r).toBeGreaterThan(g)
        expect(g).toBeGreaterThan(b)
    })
})

describe('analyzeUvs', () => {
    it('finds no overlap in a plane and a sphere, and all of the UV square used', () => {
        for (const g of [new PlaneGeometry(1, 1, 7, 5), new SphereGeometry(1, 24, 16)]) {
            const l = analyzeUvs(g)!
            expect(l.overlap).toBe(0)
            expect(l.coverage).toBeGreaterThan(0.85) // the poles of the sphere leave gaps
        }
        expect(analyzeUvs(new PlaneGeometry(1, 1, 7, 5))).toEqual({scale: [1, 1], offset: [0, 0], overlap: 0, coverage: 1})
    })

    it('finds the overlap of a box, whose six sides share the UV square', () => {
        expect(analyzeUvs(new BoxGeometry(1, 1, 1))!.overlap).toBeGreaterThan(0.95)
    })

    it('fits UVs outside 0 to 1 into it', () => {
        const g = new PlaneGeometry(1, 1)
        const uv = g.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3 - 1, uv.getY(i) * 2)
        const l = analyzeUvs(g)!
        for (let i = 0; i < uv.count; i++) {
            expect(uv.getX(i) * l.scale[0] + l.offset[0]).toBeGreaterThan(0)
            expect(uv.getX(i) * l.scale[0] + l.offset[0]).toBeLessThan(1)
            expect(uv.getY(i) * l.scale[1] + l.offset[1]).toBeGreaterThan(0)
            expect(uv.getY(i) * l.scale[1] + l.offset[1]).toBeLessThan(1)
        }
        expect(l.overlap).toBe(0)
    })

    it('takes mirrored triangles that have their own place, and geometry without an index', () => {
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(new Array(18).fill(0), 3))
        g.setAttribute('uv', new Float32BufferAttribute([0, 0, 0.4, 0, 0, 1, 1, 0, 0.6, 0, 1, 1], 2))
        expect(analyzeUvs(g)!.overlap).toBe(0)
    })

    it('gives null without UVs, or with all of them at one point', () => {
        const g = new PlaneGeometry(1, 1)
        expect(analyzeUvs(g, 'uv1')).toBeNull()
        for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, 0.5, 0.5)
        expect(analyzeUvs(g)).toBeNull()
    })
})

describe('SkinPlugin settings', () => {
    it('adds the defaults and keeps what is set', () => {
        const m = {userData: {} as any}
        expect(SkinPlugin.EnableSkin(m, {scatter: 0.5})).toBe(true)
        expect(m.userData._skin).toEqual({...SKIN_DEFAULTS, scatter: 0.5, enable: true})
        SkinPlugin.EnableSkin(m, {wideShare: 0.1})
        expect(m.userData._skin.scatter).toBe(0.5)
        // the defaults are not shared between materials
        m.userData._skin.scatterDistance[0] = 9
        expect(SKIN_DEFAULTS.scatterDistance[0]).not.toBe(9)
    })

    it('reads the size of a mesh: metres, a setting, or a head at another scale', () => {
        expect(SkinPlugin.RealSize(0.3)).toBeCloseTo(300)
        expect(SkinPlugin.RealSize(8)).toBe(300)
        expect(SkinPlugin.RealSize(8, 370)).toBe(370)
    })

    it('is saved in glTF and read back, and not saved when turned off', async() => {
        const m = {userData: {} as any}
        SkinPlugin.EnableSkin(m, {scatterDistance: [1, 0.5, 0.25], realSize: 240, uvChannel: 1})
        const writer = {extensionsUsed: {} as Record<string, boolean>}
        const def: any = {}
        skinGLTFExtension.export(writer as any).writeMaterial(m, def)
        expect(writer.extensionsUsed).toEqual({['WEBGI_materials_skin']: true})
        const params: any = {}
        await skinGLTFExtension.import({json: JSON.parse(JSON.stringify({materials: [def]}))} as any).extendMaterialParams(0, params)
        expect(params.userData._skin).toEqual(m.userData._skin)

        m.userData._skin.enable = false
        const off: any = {}
        skinGLTFExtension.export(writer as any).writeMaterial(m, off)
        expect(off.extensions).toBeUndefined()
    })
})

describe('when the light on the skin is drawn again', () => {
    const setup = () => {
        const scene = new Scene(), light = new DirectionalLight(0xffffff, 2), material = new MeshPhysicalMaterial({normalMap: new Texture(), vertexColors: true})
        const mesh = new Mesh(new PlaneGeometry(1, 1), material)
        mesh.geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(12).fill(1), 3))
        light.position.set(1, 2, 3)
        scene.add(light, mesh)
        const state = () => {
            scene.updateMatrixWorld()
            return [...lightState(scene as any), ...meshState({mesh, material, size: 512, uvName: 'uv', mmPerUnit: 1, layout: null} as any)]
        }
        return {scene, light, material, mesh, state}
    }

    it('is not for another object or nothing at all', () => {
        const {scene, state} = setup()
        const a = state()
        const other = new Mesh(new PlaneGeometry(1, 1), new MeshPhysicalMaterial())
        scene.add(other)
        expect(state()).toEqual(a)
    })

    it.each<[string, (s: ReturnType<typeof setup>) => void]>([
        ['the light moves', s => s.light.position.setX(5)],
        ['the positions are other ones, with the same version', s => s.mesh.geometry.setAttribute('position', s.mesh.geometry.attributes.position.clone())],
        ['the vertex colours change', s => {s.mesh.geometry.attributes.color.needsUpdate = true}],
        ['the light changes colour', s => s.light.color.set(0xff0000)],
        ['the light goes to another layer', s => s.light.layers.set(2)],
        ['the light is hidden', s => {s.light.visible = false}],
        ['the environment is dimmed', s => {s.scene.environmentIntensity = 0.5}],
        ['the head moves', s => s.mesh.position.setY(1)],
        ['the shape changes', s => {s.mesh.geometry.attributes.position.needsUpdate = true}],
        ['the UVs change', s => {s.mesh.geometry.attributes.uv.needsUpdate = true}],
        ['the environment map of the material turns', s => {s.material.envMapRotation.y = 1}],
        ['an expression changes', s => {s.mesh.morphTargetInfluences = [0.5]}],
        ['the colour of the skin changes', s => s.material.color.set(0x884422)],
        ['the normal map changes', s => {s.material.normalMap = new Texture()}],
        ['the normal map is moved', s => s.material.normalMap!.offset.setX(0.2)],
        ['the normal map is repeated', s => s.material.normalMap!.repeat.set(2, 2)],
        ['the normal map is turned', s => {s.material.normalMap!.rotation = 1}],
        ['the normal map is drawn again', s => {s.material.normalMap!.version++}],
    ])('is when %s', (_, change) => {
        const s = setup(), a = s.state()
        change(s)
        const b = s.state()
        expect(b.length !== a.length || b.some((v, i) => v !== a[i])).toBe(true)
    })
})

it('the skin asks for frames until the light that goes from skin to skin has settled', async() => {
    const {SkinLightPass} = await import('../../plugins/human/src/skin/SkinLightPass')
    const material = new MeshPhysicalMaterial(), mesh = new Mesh(new PlaneGeometry(1, 1), material)
    const pass = new SkinLightPass({} as any, () => []) as any
    expect(pass.dirty()).toBe(false)
    pass._requests = [{mesh, material}]
    expect(pass.dirty()).toBe(true)
    pass._bounces.set(mesh, {frame: 14})
    expect(pass.dirty()).toBe(false)
    pass._bounces.set(mesh, {frame: 3})
    expect(pass.dirty()).toBe(true)
    material.userData._skin = {bounce: 0}
    expect(pass.dirty()).toBe(false)
    material.userData._skin = {bounce: 1}
    pass.enabled = false
    expect(pass.dirty()).toBe(false)
})
