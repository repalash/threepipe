/**
 * ImpostorPlugin: the octahedral mapping the baker and the shader share, the frame basis of the bake cameras, and the
 * shader patch on three.js's own shaders (the physical material, the shadow depth and distance materials) and the
 * G-buffer material. Baking needs WebGL: the e2e test of the showcase example covers it.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {Matrix4, ShaderLib, Vector2, Vector3} from 'three'

let tp: any
const timeout = 60_000

beforeAll(async() => {
    tp = await import('../../src/index')
}, timeout)

const dirs = () => {
    const out: Vector3[] = []
    for (let i = 0; i < 400; i++) {
        // a spread of directions, poles and axes included
        const t = i / 400, phi = t * Math.PI * 2 * 7.3, y = 1 - 2 * ((i * 0.618) % 1)
        const r = Math.sqrt(Math.max(0, 1 - y * y))
        out.push(new Vector3(Math.cos(phi) * r, y, Math.sin(phi) * r))
    }
    out.push(new Vector3(0, 1, 0), new Vector3(0, -1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 0, 1))
    return out
}

describe('octahedral mapping', {timeout}, () => {
    test('full octahedron: a direction goes to the grid and back', () => {
        const g = new Vector2(), back = new Vector3()
        for (const d of dirs()) {
            tp.octDirToGrid(d, false, g)
            expect(g.x).toBeGreaterThanOrEqual(0)
            expect(g.x).toBeLessThanOrEqual(1)
            expect(g.y).toBeGreaterThanOrEqual(0)
            expect(g.y).toBeLessThanOrEqual(1)
            tp.octGridToDir(g, false, back)
            expect(back.distanceTo(d)).toBeLessThan(1e-6)
        }
    })

    test('hemi-octahedron: a direction above the horizon goes to the grid and back; one below is put on the horizon', () => {
        const g = new Vector2(), back = new Vector3()
        // straight down has no azimuth: a hemi grid has no view of it (it is put straight up)
        for (const d of dirs().filter(x => x.y > -1 + 1e-9)) {
            tp.octDirToGrid(d, true, g)
            tp.octGridToDir(g, true, back)
            if (d.y >= 0) expect(back.distanceTo(d)).toBeLessThan(1e-6)
            else {
                expect(Math.abs(back.y)).toBeLessThan(1e-6)
                // the same azimuth
                if (Math.hypot(d.x, d.z) > 1e-6) expect(back.x * d.z - back.z * d.x).toBeCloseTo(0, 6)
            }
        }
        // straight up is the center of the grid
        expect(tp.octDirToGrid(new Vector3(0, 1, 0), true, g).toArray()).toEqual([0.5, 0.5])
    })

    test('the frames of a grid cover the views evenly enough: no two frames of a 12×12 hemi grid closer than 3°', () => {
        const n = 12, d = [] as Vector3[]
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d.push(tp.octGridToDir(new Vector2(i / (n - 1), j / (n - 1)), true))
        let min = Infinity
        for (let a = 0; a < d.length; a++) for (let b = a + 1; b < d.length; b++) {
            // the horizon ring of a hemi grid repeats no direction; the full grid's border does (mirrored)
            min = Math.min(min, d[a].angleTo(d[b]))
        }
        expect(min * 180 / Math.PI).toBeGreaterThan(3)
    })

    test('the frame basis is a right-handed orthonormal frame looking along -dir, as Matrix4.lookAt away from the poles', () => {
        const right = new Vector3(), up = new Vector3(), m = new Matrix4(), look = new Matrix4()
        for (const d of dirs()) {
            tp.octFrameBasis(d, right, up)
            expect(right.length()).toBeCloseTo(1, 6)
            expect(up.length()).toBeCloseTo(1, 6)
            expect(right.dot(up)).toBeCloseTo(0, 6)
            expect(right.dot(d)).toBeCloseTo(0, 6)
            expect(new Vector3().crossVectors(right, up).distanceTo(d)).toBeLessThan(1e-6)
            if (Math.abs(d.y) < 0.99) {
                m.makeBasis(right, up, d)
                look.lookAt(d, new Vector3(), new Vector3(0, 1, 0))
                for (let k = 0; k < 16; k++) expect(m.elements[k]).toBeCloseTo(look.elements[k], 6)
            }
        }
    })
})

describe('impostor shader patch', {timeout}, () => {
    // the .glsl files are minified when bundled: compared without white space
    const flat = (code: string) => code.replace(/\s+/g, '')
    const has = (code: string, snippet: string) => flat(code).includes(flat(snippet))
    const at = (code: string, snippet: string) => flat(code).indexOf(flat(snippet))
    const patched = (vertexShader: string, fragmentShader: string, withPars: boolean) => tp.patchImpostorShader({vertexShader, fragmentShader}, withPars)

    test('three.js physical material: the vertex turns the cutout mesh, the frames replace the map and the normal', () => {
        const s = patched(ShaderLib.physical.vertexShader, ShaderLib.physical.fragmentShader, false)
        expect(s.vertexShader).toContain('#include <begin_vertex>')
        expect(at(s.vertexShader, 'impFrameBasis(impToCam')).toBeGreaterThan(at(s.vertexShader, '#include <begin_vertex>'))
        expect(at(s.vertexShader, 'impFrameBasis(impToCam')).toBeLessThan(at(s.vertexShader, '#include <project_vertex>'))
        expect(s.fragmentShader).not.toContain('#include <map_fragment>')
        expect(s.fragmentShader).not.toContain('#include <normal_fragment_begin>')
        expect(has(s.fragmentShader, 'impSample(impF1')).toBe(true)
        expect(has(s.fragmentShader, 'vec3 normal = normalize(vImpToView * impNormal)')).toBe(true)
    })

    test('the shadow depth and distance materials get the declarations before main and the same code', () => {
        for (const lib of [ShaderLib.depth, ShaderLib.distanceRGBA]) {
            const s = patched(lib.vertexShader, lib.fragmentShader, true)
            for (const code of [s.vertexShader, s.fragmentShader]) {
                expect(at(code, 'uniform vec4 impSphere')).toBeGreaterThan(-1)
                expect(at(code, 'uniform vec4 impSphere')).toBeLessThan(at(code, 'void main('))
                expect(has(code, 'vec3 impGridToDir(vec2 g)')).toBe(true)
            }
            expect(has(s.fragmentShader, 'if (impAlpha < impShade.x) discard;')).toBe(true)
            expect(s.fragmentShader).not.toContain('#include <map_fragment>')
        }
    })

    test('the G-buffer material shader has the chunks the patch replaces', async() => {
        const {default: vert} = await import('../../src/plugins/pipeline/shaders/GBufferPlugin.mat.vert.glsl')
        const {default: frag} = await import('../../src/plugins/pipeline/shaders/GBufferPlugin.mat.frag.glsl')
        const s = patched(vert, frag, false)
        expect(has(s.vertexShader, 'impFrameBasis(impToCam')).toBe(true)
        expect(has(s.fragmentShader, 'impSample(impF1')).toBe(true)
        // the normal is set before the G-buffer packs it
        expect(at(s.fragmentShader, 'vImpToView * impNormal')).toBeGreaterThan(-1)
        expect(at(s.fragmentShader, 'vImpToView * impNormal')).toBeLessThan(at(s.fragmentShader, 'packNormal(normal)'))
    })

    test('the extension and the shadow materials share one set of uniforms, and the parallax setting reaches them', () => {
        const bake = {albedo: null, normalDepth: null, frames: 12, cell: 85, padding: 4, alphaCut: 0.5, hemi: true, sphere: {center: new Vector3(1, 2, 3), radius: 4}}
        const u = tp.impostorUniforms(bake, 0.5)
        expect(u.impParams.value.toArray()).toEqual([12, 77 / 85, 4 / 85, 3])
        expect(u.impSphere.value.toArray()).toEqual([1, 2, 3, 4])
        const ext = tp.makeImpostorExtension(u, true)
        expect(ext.extraUniforms.impShade).toBe(u.impShade)
        expect(tp.impostorUniforms({...bake, normalScale: 0.5}, 0.5).impShade.value.z).toBe(1)
        expect(ext.extraDefines.IMPOSTOR_HEMI).toBe(1)
        const {depth, distance} = tp.makeImpostorShadowMaterials(u, false)
        const shader: any = {uniforms: {}, defines: {}, vertexShader: ShaderLib.depth.vertexShader, fragmentShader: ShaderLib.depth.fragmentShader}
        depth.onBeforeCompile(shader)
        expect(shader.uniforms.impShade).toBe(u.impShade)
        expect(shader.defines.IMPOSTOR_HEMI).toBe(0)
        expect(depth.customProgramCacheKey()).not.toBe(distance.customProgramCacheKey())
    })
})

describe('ImpostorPlugin.addImpostorLevel', {timeout}, () => {
    /** The plugin with the bake stubbed: an impostor of a sphere of radius 1, frames of 100 pixels */
    const plugin = (switchAt: number) => {
        const p = new tp.ImpostorPlugin()
        p._viewer = {}
        p.createImpostor = () => ({bake: {geometry: new tp.BufferGeometry(), sphere: {radius: 1}, cell: 108, padding: 4}, material: new tp.PhysicalMaterial(), depthMaterial: {}, distanceMaterial: {}})
        p.switchDistance = () => switchAt
        return p
    }
    const lod = () => {
        const l = new tp.LOD()
        l.name = 'tree'
        for (const d of [0, 50, 100, 200]) l.addLevel(new tp.Mesh(new tp.BufferGeometry(), new tp.PhysicalMaterial()), d)
        return l
    }

    test('at the switch distance, replacing the levels at or past it; never before the level after the source', () => {
        const a = lod()
        const m = plugin(120).addImpostorLevel(a, {source: 1})
        expect(a.levels.map((l: any) => l.distance)).toEqual([0, 50, 100, 120])
        expect(a.levels[3].object).toBe(m)
        expect(a.children).toContain(m)
        expect(a.children.length).toBe(4)
        // nearer than the level after the source: at it, and it is replaced
        const b = lod()
        plugin(30).addImpostorLevel(b, {source: 1})
        expect(b.levels.map((l: any) => l.distance)).toEqual([0, 50, 100])
        expect(b.levels[2].object.isImpostorMesh).toBe(true)
        // past all the levels: added last
        const c = lod()
        plugin(500).addImpostorLevel(c)
        expect(c.levels.map((l: any) => l.distance)).toEqual([0, 50, 100, 200, 500])
        // a given distance wins over the switch distance
        const d = lod()
        plugin(500).addImpostorLevel(d, {distance: 150})
        expect(d.levels.map((l: any) => l.distance)).toEqual([0, 50, 100, 150])
    })

    test('the switch distance is for the radius times the scale the copies are drawn at', () => {
        const p = plugin(0)
        const radii: number[] = []
        p.switchDistance = (r: number) => {
            radii.push(r)
            return 120
        }
        p.addImpostorLevel(lod())
        p.addImpostorLevel(lod(), {scale: 3})
        expect(radii).toEqual([1, 3])
    })

    test('the impostor mesh keeps its shadow materials when the LOD is cloned, and is left out of exports', () => {
        const a = lod()
        const m = plugin(120).addImpostorLevel(a)
        expect(m.userData.excludeFromExport).toBe(true)
        expect(m.name).toBe('tree impostor')
        const copy = a.clone()
        const im = copy.levels[copy.levels.length - 1].object
        expect(im).not.toBe(m)
        expect(im.isImpostorMesh).toBe(true)
        expect(im.customDepthMaterial).toBe(m.customDepthMaterial)
        expect(im.customDistanceMaterial).toBe(m.customDistanceMaterial)
        expect(im.geometry).toBe(m.geometry)
        expect(im.material).toBe(m.material)
    })
})
