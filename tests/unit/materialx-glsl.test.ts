/**
 * Unit tests for the Stage 2 GLSL generation of @threepipe/plugin-materialx (Node): procedural targets of a material
 * generated from the genglsl implementations of the MaterialX standard library.
 * Shader compilation itself is checked in the browser by the materialx-load example.
 */
import {beforeAll, describe, expect, it} from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {MxDocument} from '../../plugins/materialx/src/MxDocument'
import {MxGraph} from '../../plugins/materialx/src/MxGraph'
import {MxLifter} from '../../plugins/materialx/src/MxExpr'
import {cast, mxGlslValue} from '../../plugins/materialx/src/glsl/MxGlslGenerator'
import {mxCompileMaterial, mxCompileNode, mxSamplerKey} from '../../plugins/materialx/src/glsl/mxCompile'

const fixtures = path.resolve(import.meta.dirname, 'fixtures/materialx')
const read = (name: string) => fs.readFileSync(path.join(fixtures, name), 'utf8')

function compile(text: string) {
    const doc = MxDocument.Parse(text)
    const graph = new MxGraph(doc)
    const lifter = new MxLifter(graph)
    const res = mxCompileNode(lifter, graph.getMaterialNodes()[0])!
    return {doc, res, program: res.program!}
}

/** A document with one standard_surface whose base_color is the output of the given nodes (the node `n`) */
function surfaceDoc(nodes: string, input = 'base_color', type = 'color3'): string {
    return `<?xml version="1.0"?>
<materialx version="1.39">
  ${nodes}
  <standard_surface name="ss" type="surfaceshader">
    <input name="${input}" type="${type}" nodename="n" />
  </standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
}

describe('GLSL helpers', () => {
    it('writes values and casts', () => {
        expect(mxGlslValue('float', [1])).toBe('1.0')
        expect(mxGlslValue('color3', [0.5, 1, 0])).toBe('vec3(0.5, 1.0, 0.0)')
        expect(cast('x', 'float', 'color3')).toBe('vec3(x)')
        expect(cast('x', 'color3', 'float')).toBe('x.x')
        // convert vector3 -> vector4 of MaterialX sets w to 1
        expect(cast('x', 'vector3', 'vector4')).toBe('vec4(x, 1.0)')
        expect(cast('x', 'color3', 'color3')).toBe('x')
    })
})

describe('MxGlslGenerator', () => {
    it('generates the marble fixture from the noise library', () => {
        const {doc, res, program} = compile(read('standard_surface_marble_solid.mtlx'))
        expect(Object.keys(res.plan.generated).sort()).toEqual(['color'])
        expect(program.targets).toEqual({color: 'vec3'})
        expect(program.unsupported).toEqual([])
        expect(program.samplers).toEqual([])
        expect(program.fragmentMain).toMatch(/mx_fractal3d_float\(1\.0, 3, 2\.0, 0\.5, mx\d+, mx\d+\)/)
        expect(program.fragmentMain).toContain('vec3 mx_out_color = ')
        expect(program.fragmentPars).toContain('float mx_fractal3d_noise_float(')
        expect(program.fragmentPars).toContain('void mx_fractal3d_float(')
        // the object space position comes from a varying
        expect(program.vertexPars).toContain('varying vec3 mxv_Pobject;')
        expect(program.fragmentMain).toContain('mx_Pobject')
        expect(doc.messages).toEqual([])
    })

    it('multiplies matrices with their genglsl implementation, not component-wise', () => {
        const mat = (name: string, v: string) => `<constant name="${name}" type="matrix44"><input name="value" type="matrix44" value="${v}" /></constant>`
        const {program} = compile(surfaceDoc(`${mat('t', '1,0,0,0, 0,1,0,0, 0,0,1,0, 0.5,0,0,1')}
  ${mat('i', '1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1')}
  <multiply name="mm" type="matrix44"><input name="in1" type="matrix44" nodename="t" /><input name="in2" type="matrix44" nodename="i" /></multiply>
  <divide name="d" type="matrix44"><input name="in1" type="matrix44" nodename="mm" /><input name="in2" type="matrix44" nodename="i" /></divide>
  <transformmatrix name="x" type="vector3"><input name="in" type="vector3" value="0, 0, 0" /><input name="mat" type="matrix44" nodename="d" /></transformmatrix>
  <convert name="n" type="color3"><input name="in" type="vector3" nodename="x" /></convert>`))
        expect(program.fragmentMain).toContain('mx_matrix_mul(')
        expect(program.fragmentMain).toContain('mx_inverse(')
        expect(program.unsupported).toEqual([])
    })

    it('generates images of the brick fixture with samplers and enum indices', () => {
        const {res, program} = compile(read('standard_surface_brick_procedural.mtlx'))
        expect(program.targets).toEqual({color: 'vec3', roughness: 'float'})
        expect(program.unsupported).toEqual([])
        expect(program.samplers.length).toBe(5)
        for (const [i, s] of program.samplers.entries()) {
            expect(s.name).toBe('mx_tex' + i)
            expect(program.fragmentPars).toContain('uniform sampler2D mx_tex' + i + ';')
        }
        // image: file, layer, default, texcoord, uaddressmode=periodic (2), vaddressmode, filtertype=linear (1),
        // framerange, frameoffset, frameendaction, then uv_scale and uv_offset of HwImageNode
        expect(program.fragmentMain).toMatch(/mx_image_float\(mx_tex\d, 0, 0\.0, mx\d+, 2, 2, 1, 0, 0, 0, vec2\(1\.0, 1\.0\), vec2\(0\.0, 0\.0\), mx\d+\)/)
        // the normal map is a plain texture
        expect(res.plan.maps.map(m => m.slot)).toEqual(['normalMap'])
    })

    it('generates the onyx fixture with hextiling', () => {
        const {program} = compile(read('standard_surface_onyx_hextiled.mtlx'))
        expect(program.unsupported).toEqual([])
        expect(program.fragmentMain).toContain('mx_hextiledimage_color3(')
        expect(program.fragmentPars).toContain('void mx_hextiledimage_color3(')
    })

    it('uses time and frame uniforms', () => {
        const {program} = compile(surfaceDoc(`
  <time name="t" type="float" />
  <frame name="f" type="float" />
  <add name="a" type="float"><input name="in1" type="float" nodename="t" /><input name="in2" type="float" nodename="f" /></add>
  <convert name="n" type="color3"><input name="in" type="float" nodename="a" /></convert>`))
        expect(program.usesTime).toBe(true)
        expect(program.usesFrame).toBe(true)
        expect(program.fragmentPars).toContain('uniform float mx_time;')
        expect(program.fragmentPars).toContain('uniform float mx_frame;')
    })

    it('reads world space geometry from varyings', () => {
        const {program} = compile(surfaceDoc(`
  <normal name="nw" type="vector3"><input name="space" type="string" value="world" /></normal>
  <position name="pw" type="vector3"><input name="space" type="string" value="world" /></position>
  <add name="a" type="vector3"><input name="in1" type="vector3" nodename="nw" /><input name="in2" type="vector3" nodename="pw" /></add>
  <convert name="n" type="color3"><input name="in" type="vector3" nodename="a" /></convert>`))
        expect(program.vertexPars).toContain('varying vec3 mxv_Nworld;')
        expect(program.vertexPars).toContain('varying vec3 mxv_Pworld;')
        expect(program.vertexMain).toContain('mxv_Pworld = ')
        expect(program.fragmentMain).toContain('mx_Nworld')
        // three.js inverseTransformDirection written out: the G-buffer vertex shader has no <common>
        expect(program.vertexMain).toContain('mxv_Nworld = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz );')
        expect(program.vertexMain).not.toContain('inverseTransformDirection')
    })

    it('reads the world space tangent from the tangent of defaultnormal_vertex (instancing, batching, skinning)', () => {
        const {program} = compile(surfaceDoc(`
  <tangent name="tw" type="vector3"><input name="space" type="string" value="world" /></tangent>
  <convert name="n" type="color3"><input name="in" type="vector3" nodename="tw" /></convert>`))
        expect(program.vertexMain).toContain('mxv_Tworld = normalize( ( vec4( transformedTangent, 0.0 ) * viewMatrix ).xyz );')
        expect(program.vertexMain).not.toContain('modelMatrix * vec4( tangent.xyz')
    })

    it('transforms between spaces as HwTransformNode: a matrix only from object to world and back', () => {
        const tf = (category: string, spaces: string) => compile(surfaceDoc(`<position name="p" type="vector3" />
  <${category} name="t" type="vector3"><input name="in" type="vector3" nodename="p" />${spaces}</${category}>
  <convert name="n" type="color3"><input name="in" type="vector3" nodename="t" /></convert>`)).program
        const sp = (from: string, to: string) => `<input name="fromspace" type="string" value="${from}" /><input name="tospace" type="string" value="${to}" />`
        // unset spaces: the empty defaults, a pass-through
        expect(tf('transformpoint', '').fragmentMain).not.toContain('modelMatrix')
        expect(tf('transformpoint', '').usesModelMatrix).toBe(false)
        expect(tf('transformpoint', sp('object', 'world')).fragmentMain).toContain('(modelMatrix * vec4(')
        expect(tf('transformvector', sp('world', 'model')).fragmentMain).toContain('(inverse(modelMatrix) * vec4(')
        expect(tf('transformnormal', sp('object', 'world')).fragmentMain).toContain('normalize((transpose(inverse(modelMatrix)) * vec4(')
        // still normalized with no matrix
        expect(tf('transformnormal', '').fragmentMain).toMatch(/normalize\(\(vec4\(/)
    })

    it('generates scalar targets as floats', () => {
        const {program} = compile(surfaceDoc(`
  <noise2d name="n" type="float"><input name="amplitude" type="float" value="0.5" /></noise2d>`, 'specular_roughness', 'float'))
        expect(program.targets).toEqual({roughness: 'float'})
        expect(program.fragmentMain).toContain('float mx_out_roughness = ')
        expect(program.fragmentMain).toContain('mx_noise2d_float(')
    })

    it('converts a texture in a colour space the GPU does not decode with the cmlib transform', () => {
        const {program, doc} = compile(surfaceDoc('<image name="n" type="color3"><input name="file" type="filename" value="a.exr" colorspace="acescg" /></image>'))
        expect(doc.messages).toEqual([])
        expect(program.samplers).toMatchObject([{file: 'a.exr', colorspace: 'acescg'}])
        // NG_acescg_to_lin_rec709_color3: the sample times the AP1 to rec709 matrix
        const lines = program.fragmentMain.split('\n')
        const image = lines.findIndex(l => l.startsWith('mx_image_color3('))
        expect(image).toBeGreaterThanOrEqual(0)
        expect(program.fragmentMain).toMatch(/1\.70505/) // the first coefficient of the matrix
        // the colour target is not the raw sample
        const raw = lines[image].match(/, (mx\d+)\);$/)![1]
        expect(program.fragmentMain).not.toContain(`vec3 mx_out_color = ${raw};`)
    })

    it('converts the colour space of an image with procedural texture coordinates', () => {
        const {program, doc} = compile(surfaceDoc(`<position name="p" type="vector3" />
  <convert name="uv" type="vector2"><input name="in" type="vector3" nodename="p" /></convert>
  <image name="n" type="color3"><input name="file" type="filename" value="a.exr" colorspace="acescg" /><input name="texcoord" type="vector2" nodename="uv" /></image>`))
        expect(doc.messages).toEqual([])
        expect(program.samplers).toMatchObject([{file: 'a.exr', colorspace: 'acescg'}])
        const lines = program.fragmentMain.split('\n')
        const image = lines.findIndex(l => l.startsWith('mx_image_color3('))
        expect(image).toBeGreaterThanOrEqual(0)
        expect(program.fragmentMain).toMatch(/1\.70505/)
        const raw = lines[image].match(/, (mx\d+)\);$/)![1]
        expect(program.fragmentMain).not.toContain(`vec3 mx_out_color = ${raw};`)
        // an sRGB one is decoded by the GPU: no transform
        const srgb = compile(surfaceDoc(`<position name="p" type="vector3" />
  <convert name="uv" type="vector2"><input name="in" type="vector3" nodename="p" /></convert>
  <image name="n" type="color3"><input name="file" type="filename" value="a.png" colorspace="srgb_texture" /><input name="texcoord" type="vector2" nodename="uv" /></image>`)).program
        expect(srgb.fragmentMain).not.toMatch(/pow\(|1\.70505/)
    })

    it('reads an sRGB texture in generated code as decoded by the GPU', () => {
        const {program} = compile(surfaceDoc(`<image name="i" type="color3"><input name="file" type="filename" value="a.png" colorspace="srgb_texture" /></image>
  <multiply name="n" type="color3"><input name="in1" type="color3" nodename="i" /><input name="in2" type="color3" nodename="i" /></multiply>`))
        expect(program.samplers).toMatchObject([{file: 'a.png', colorspace: 'srgb_texture'}])
        expect(program.fragmentMain).not.toContain('pow(')
    })

    it('caches compilations by document and name', () => {
        const text = read('standard_surface_marble_solid.mtlx')
        const name = new MxGraph(MxDocument.Parse(text)).getMaterialNodes()[0].name
        const a = mxCompileMaterial(text, name)!
        expect(a.key).toMatch(/^[0-9a-f]+_[0-9a-z]+$/)
        expect(mxCompileMaterial(text, name)).toBe(a)
    })
})

describe('MaterialXLoader with generated targets', () => {
    let tp: typeof import('threepipe')
    let mx: typeof import('../../plugins/materialx/src/index')
    beforeAll(async() => {
        tp = await import('threepipe')
        mx = await import('../../plugins/materialx/src/index')
    })

    it('keeps the document and the sampler textures in userData', async() => {
        const loaded: string[] = []
        const loader = new mx.MaterialXLoader()
        loader.importer = {
            resolveURL: (u: string) => u,
            importSingle: async(url: string) => {
                loaded.push(url)
                const t = new tp.Texture()
                t.userData.rootPath = url
                return t
            },
        } as any
        const url = 'https://example.com/m/standard_surface_brick_procedural.mtlx'
        const text = read('standard_surface_brick_procedural.mtlx')
        const [m] = await loader.parseMaterials(text, url) as any[]
        expect(m).toBeInstanceOf(tp.PhysicalMaterial)
        const data = mx.getMaterialXUserData(m)!
        expect(data.document).toBe(text)
        expect(data.url).toBe(url)
        const compiled = mx.mxCompileMaterial(data.document, data.material)!
        expect(compiled.program!.samplers.length).toBe(5)
        for (const s of compiled.program!.samplers) {
            const t = data.textures[mxSamplerKey(s)]
            expect(t, s.file).toBeInstanceOf(tp.Texture)
            // three flips images on upload, mx_transform_uv flips back: the texture keeps the default transform
            expect(t!.repeat.toArray()).toEqual([1, 1])
        }
        expect(m.normalMap).toBeInstanceOf(tp.Texture)
        // the extension adds the generated code to the program
        const ext = new mx.MaterialXMaterialExtension()
        expect(ext.isCompatible(m)).toBe(true)
        expect(ext.computeCacheKey!(m)).toBe(compiled.key + ':flatZeroNormals:texcoords') // the normal map reads 0 as the flat normal
        expect(data.flatZeroNormals).toBe(true)
    })

    it('reads a normal map sample of (0, 0, 0) as the flat normal, as mx_normalmap', async() => {
        const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  <image name="i" type="vector3"><input name="file" type="filename" value="n.png" /></image>
  <normalmap name="nm" type="vector3"><input name="in" type="vector3" nodename="i" /></normalmap>
  <standard_surface name="ss" type="surfaceshader"><input name="normal" type="vector3" nodename="nm" /><input name="coat" type="float" value="1" /><input name="coat_normal" type="vector3" nodename="nm" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        const loader = new mx.MaterialXLoader()
        loader.importer = {resolveURL: (u: string) => u, importSingle: async() => new tp.Texture()} as any
        const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(m.normalMap).toBeInstanceOf(tp.Texture)
        expect(m.clearcoatNormalMap).toBe(m.normalMap)
        expect(m.userData._materialX).toEqual({flatZeroNormals: true, texcoords: true}) // no generated code, only the flag
        expect(mx.getMaterialXUserData(m)).toBeUndefined()

        const ext = new mx.MaterialXMaterialExtension()
        expect(ext.computeCacheKey!(m)).toBe(':flatZeroNormals:texcoords')
        const fragmentShader = 'void main() {\n#include <normal_fragment_maps>\n#include <clearcoat_normal_fragment_maps>\n}'
        const shader = {fragmentShader, vertexShader: '', uniforms: {}} as any
        ext.shaderExtender!(shader, m, undefined as any)
        const out: string = shader.fragmentShader
        expect(out).not.toContain('#include')
        expect(out).not.toContain('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0')
        expect(out).toContain('mapN = dot( mapN, mapN ) == 0.0 ? vec3( 0.0, 0.0, 1.0 ) : mapN * 2.0 - 1.0;')
        expect(out).toContain('clearcoatMapN = dot( clearcoatMapN, clearcoatMapN ) == 0.0 ? vec3( 0.0, 0.0, 1.0 ) : clearcoatMapN * 2.0 - 1.0;')
        expect(out).toContain('mapN.xy *= normalScale;') // the rest of the chunk stays

        // the chunk already in the shader (another extension put it there)
        const expanded = {fragmentShader: (tp.ShaderChunk as any).normal_fragment_maps, vertexShader: '', uniforms: {}} as any
        ext.shaderExtender!(expanded, m, undefined as any)
        expect(expanded.fragmentShader).toContain('mapN = dot( mapN, mapN ) == 0.0')

        // without the flag the shader is not changed
        const plain = new tp.PhysicalMaterial()
        const s2 = {fragmentShader, vertexShader: '', uniforms: {}} as any
        ext.shaderExtender!(s2, plain, undefined as any)
        expect(s2.fragmentShader).toBe(fragmentShader)
        expect(ext.computeCacheKey!(plain)).toBe('')
    })

    it('adds the generated code and the chunk patches together: a colour map with a procedural roughness', async() => {
        const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  <image name="i" type="color3"><input name="file" type="filename" value="c.png" /></image>
  <image name="n" type="vector3"><input name="file" type="filename" value="n.png" /></image>
  <normalmap name="nm" type="vector3"><input name="in" type="vector3" nodename="n" /></normalmap>
  <noise3d name="r" type="float" />
  <standard_surface name="ss" type="surfaceshader"><input name="base_color" type="color3" nodename="i" /><input name="specular_roughness" type="float" nodename="r" /><input name="normal" type="vector3" nodename="nm" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        const loader = new mx.MaterialXLoader()
        loader.importer = {resolveURL: (u: string) => u, importSingle: async() => new tp.Texture()} as any
        const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
        const ud = mx.getMaterialXUserData(m)!
        expect(ud).toBeTruthy()
        expect(mx.getMaterialXFlags(m)).toEqual({flatZeroNormals: true, colorMapRGB: true, texcoords: true, normalFrameUv0: false})
        const program = mx.mxCompileMaterial(ud.document, ud.material)!.program!
        expect(program.targets).toEqual({roughness: 'float'})
        // the fragment shader of MeshPhysicalMaterial, its includes not expanded (as onBeforeCompile gets it)
        const shader = {fragmentShader: tp.ShaderLib.physical.fragmentShader, vertexShader: tp.ShaderLib.physical.vertexShader, uniforms: {}} as any
        const errors: unknown[] = []
        const error = console.error
        console.error = (...a: unknown[]) => errors.push(a)
        try {
            new mx.MaterialXMaterialExtension().shaderExtender!(shader, m, undefined as any)
        } finally {
            console.error = error
        }
        expect(errors).toEqual([])
        const frag: string = shader.fragmentShader
        expect(frag).toContain(program.fragmentMain)
        expect(frag.indexOf(program.fragmentMain)).toBeLessThan(frag.indexOf('vec4 sampledDiffuseColor')) // before the map chunk
        expect(frag).toContain('roughnessFactor = mx_out_roughness;')
        expect(frag).toContain('diffuseColor.rgb *= sampledDiffuseColor.rgb;')
        expect(frag).toContain('mapN = dot( mapN, mapN ) == 0.0')
    })

    it('does not multiply the opacity by the alpha of a colour map, as mx_image_color3 reads rgb', async() => {
        const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  <image name="i" type="color3"><input name="file" type="filename" value="c.png" /></image>
  <standard_surface name="ss" type="surfaceshader"><input name="base_color" type="color3" nodename="i" /><input name="opacity" type="color3" value="0.5, 0.5, 0.5" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        const loader = new mx.MaterialXLoader()
        loader.importer = {resolveURL: (u: string) => u, importSingle: async() => new tp.Texture()} as any
        const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(m.map).toBeInstanceOf(tp.Texture)
        expect(m.opacity).toBeCloseTo(0.5)
        expect(m.userData._materialX).toEqual({colorMapRGB: true, texcoords: true})
        const ext = new mx.MaterialXMaterialExtension()
        expect(ext.computeCacheKey!(m)).toBe(':colorMapRGB:texcoords')
        const shader = {fragmentShader: 'void main() {\n#include <map_fragment>\n}', vertexShader: '', uniforms: {}} as any
        ext.shaderExtender!(shader, m, undefined as any)
        expect(shader.fragmentShader).not.toContain('diffuseColor *= sampledDiffuseColor;')
        expect(shader.fragmentShader).toContain('diffuseColor.rgb *= sampledDiffuseColor.rgb;')
        // an unlit material too
        const unlit = new tp.UnlitMaterial()
        unlit.userData._materialX = {colorMapRGB: true}
        const s2 = {fragmentShader: 'void main() {\n#include <map_fragment>\n}', vertexShader: '', uniforms: {}} as any
        ext.shaderExtender!(s2, unlit, undefined as any)
        expect(s2.fragmentShader).toContain('diffuseColor.rgb *= sampledDiffuseColor.rgb;')
    })

    it('flips the texture coordinates in V on a glTF mesh (uv origin top-left), as MaterialXView flips glTF uvs', async() => {
        const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  <image name="i" type="color3"><input name="file" type="filename" value="c.png" /></image>
  <image name="r" type="float"><input name="file" type="filename" value="r.png" /></image>
  <standard_surface name="ss" type="surfaceshader"><input name="base_color" type="color3" nodename="i" /><input name="specular_roughness" type="float" nodename="r" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        const loader = new mx.MaterialXLoader()
        loader.importer = {resolveURL: (u: string) => u, importSingle: async() => new tp.Texture()} as any
        const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(mx.getMaterialXFlags(m).texcoords).toBe(true)
        const ext = new mx.MaterialXMaterialExtension()

        // the maps: every uv of uv_vertex goes through mx_texcoord, before its transform
        expect(ext.parsVertexSnippet!(undefined as any, m)).toContain('vec2 mx_texcoord( vec2 uv )')
        const shader = {fragmentShader: 'void main() {}', vertexShader: 'void main() {\n#include <uv_vertex>\n}', uniforms: {}} as any
        ext.shaderExtender!(shader, m, undefined as any)
        const vs: string = shader.vertexShader
        const uvs = (tp.ShaderChunk.uv_vertex.match(/vec3\( (uv|[A-Z_]+_UV), 1 \)/g) ?? []).length
        expect(uvs).toBeGreaterThan(20)
        expect(vs).not.toContain('#include <uv_vertex>')
        expect(vs.match(/vec3\( mx_texcoord\( (uv|[A-Z_]+_UV) \), 1 \)/g)?.length).toBe(uvs)
        expect(vs).toContain('vMapUv = ( mapTransform * vec3( mx_texcoord( MAP_UV ), 1 ) ).xy;')
        expect(vs).not.toMatch(/vec3\( (uv|[A-Z_]+_UV), 1 \)/)

        expect(shader.uniforms.mx_uv_top_left).toBe(ext.uvTopLeftUniform)

        // the uniform follows the geometry of each mesh drawn, one material on both
        const gltfMesh = new tp.Mesh2(new tp.BufferGeometry2(), m)
        gltfMesh.geometry.userData.uvOrigin = 'top-left'
        const mesh = new tp.Mesh2(new tp.BufferGeometry2(), m)
        let resets = 0
        const renderer = {resetCurrentMaterial: () => resets++} as any
        const version = m.version
        ext.onObjectRender!(gltfMesh, m, renderer)
        expect(ext.uvTopLeftUniform.value).toBe(1)
        expect(resets).toBe(1) // uploaded again: the material was drawn with 0 before
        ext.onObjectRender!(gltfMesh, m, renderer)
        expect(resets).toBe(1) // same value: no upload
        ext.onObjectRender!(mesh, m, renderer)
        expect(ext.uvTopLeftUniform.value).toBe(0)
        expect(resets).toBe(2)
        expect(m.version).toBe(version) // not recompiled

        // a material with no texture coordinates is not changed
        const plain = new tp.PhysicalMaterial()
        ext.onObjectRender!(gltfMesh, plain, renderer)
        expect(ext.uvTopLeftUniform.value).toBe(0)
        expect(resets).toBe(2)
    })

    it('applies to the GBufferMaterial drawing the material (G-buffer pass): its opacity and normal, read from sourceMaterial', async() => {
        const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  <image name="i" type="color3"><input name="file" type="filename" value="c.png" /></image>
  <image name="ai" type="float"><input name="file" type="filename" value="a.png" /></image>
  <texcoord name="tc" type="vector2" />
  <extract name="v" type="float"><input name="in" type="vector2" nodename="tc" /><input name="index" type="integer" value="1" /></extract>
  <multiply name="a" type="float"><input name="in1" type="float" nodename="ai" /><input name="in2" type="float" nodename="v" /></multiply>
  <normal name="nw" type="vector3"><input name="space" type="string" value="world" /></normal>
  <add name="t" type="vector3"><input name="in1" type="vector3" nodename="nw" /><input name="in2" type="vector3" value="1, 0, 0" /></add>
  <normalize name="n" type="vector3"><input name="in" type="vector3" nodename="t" /></normalize>
  <gltf_pbr name="ss" type="surfaceshader"><input name="base_color" type="color3" nodename="i" /><input name="alpha_mode" type="integer" value="1" /><input name="alpha" type="float" nodename="a" /><input name="normal" type="vector3" nodename="n" /></gltf_pbr>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        const loader = new mx.MaterialXLoader()
        loader.importer = {resolveURL: (u: string) => u, importSingle: async() => new tp.Texture()} as any
        const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(mx.getMaterialXFlags(m)).toEqual({flatZeroNormals: false, colorMapRGB: true, texcoords: true, normalFrameUv0: false})
        const ext = new mx.MaterialXMaterialExtension()
        const gb = new tp.GBufferMaterial()
        expect(ext.isCompatible!(gb)).toBe(true)
        // the materials of DepthBufferPlugin and NormalBufferPlugin: no source material, other shaders
        const depth = new tp.ShaderMaterial2()
        depth.userData.isGBufferMaterial = true
        expect(ext.isCompatible!(depth)).toBe(false)

        gb.sourceMaterial = m
        // the program of the source: GBufferPlugin makes a variant per key
        expect(ext.computeCacheKey!(gb)).toBe(ext.computeCacheKey!(m))
        expect(ext.computeCacheKey!(gb)).toContain(':colorMapRGB')
        const program = mx.mxCompileMaterial(m.userData._materialX.document, 'm')!.program!
        expect(ext.parsVertexSnippet!(undefined as any, gb)).toBe(program.vertexPars)
        expect(ext.parsFragmentSnippet!(undefined as any, gb)).toBe(program.fragmentPars)
        expect(program.targets.opacity && program.targets.normal).toBeTruthy()
        expect(program.samplers.length).toBeGreaterThan(0)

        const shader = {vertexShader: gb.vertexShader, fragmentShader: gb.fragmentShader, uniforms: {}} as any
        const warn = console.warn
        const warnings: string[] = []
        console.warn = (...a: any[]) => { warnings.push(a.join(' ')) }
        try {
            ext.shaderExtender!(shader, gb, undefined as any)
        } finally {
            console.warn = warn
        }
        expect(warnings).toEqual([])
        const vs: string = shader.vertexShader, frag: string = shader.fragmentShader
        // the vertex code at the end (the G-buffer shader has no fog_vertex), the maps' uvs through mx_texcoord
        expect(vs.indexOf(program.vertexMain)).toBeGreaterThan(vs.indexOf('#include <project_vertex>'))
        expect(vs.indexOf(program.vertexMain)).toBeLessThan(vs.indexOf('#glMarker beforeOutput'))
        expect(vs).toContain('vMapUv = ( mapTransform * vec3( mx_texcoord( MAP_UV ), 1 ) ).xy;')
        expect(shader.uniforms.mx_uv_top_left).toBe(ext.uvTopLeftUniform)
        // the opacity before the alpha test, the normal after the normal maps, flipped on back faces; no other target
        expect(frag.indexOf('diffuseColor.a = mx_out_opacity;')).toBeGreaterThan(-1)
        expect(frag.indexOf('diffuseColor.a = mx_out_opacity;')).toBeLessThan(frag.indexOf('#include <alphatest_fragment>'))
        const normal = frag.indexOf('normal = faceDirection * normalize( ( viewMatrix * vec4( mx_out_normal, 0.0 ) ).xyz );')
        expect(normal).toBeGreaterThan(frag.indexOf('#include <normal_fragment_maps>'))
        expect(normal).toBeLessThan(frag.indexOf('#glMarker beforeOutput'))
        expect(frag).not.toContain('= mx_out_color')
        expect(frag).not.toContain('roughnessFactor')
        // the colour map read as rgb: its alpha does not cut the depth
        expect(frag).toContain('diffuseColor.rgb *= sampledDiffuseColor.rgb; // as mx_image_color3')
        // the textures of the generated code are the source's, read at each bind (the draw's source)
        const sampler = shader.uniforms[program.samplers[0].name]
        expect(sampler.value).toBe(m.userData._materialX.textures[mx.mxSamplerKey(program.samplers[0])])
        expect(sampler.value).toBeTruthy()
        gb.sourceMaterial = undefined
        expect(sampler.value).toBe(null)
    })

    it('patches the zero normal map samples in the G-buffer, without the clearcoat chunk it does not have', async() => {
        const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  <image name="i" type="vector3"><input name="file" type="filename" value="n.png" /></image>
  <normalmap name="nm" type="vector3"><input name="in" type="vector3" nodename="i" /></normalmap>
  <standard_surface name="ss" type="surfaceshader"><input name="normal" type="vector3" nodename="nm" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        const loader = new mx.MaterialXLoader()
        loader.importer = {resolveURL: (u: string) => u, importSingle: async() => new tp.Texture()} as any
        const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(mx.getMaterialXFlags(m).flatZeroNormals).toBe(true)
        const ext = new mx.MaterialXMaterialExtension()
        const gb = new tp.GBufferMaterial()
        gb.sourceMaterial = m
        const shader = {vertexShader: gb.vertexShader, fragmentShader: gb.fragmentShader, uniforms: {}} as any
        const warn = console.warn
        const warnings: string[] = []
        console.warn = (...a: any[]) => { warnings.push(a.join(' ')) }
        try {
            ext.shaderExtender!(shader, gb, undefined as any)
        } finally {
            console.warn = warn
        }
        expect(warnings).toEqual([])
        expect(shader.fragmentShader).toContain('mapN = dot( mapN, mapN ) == 0.0 ? vec3( 0.0, 0.0, 1.0 ) : mapN * 2.0 - 1.0; // as mx_normalmap')
        expect(shader.fragmentShader).not.toContain('clearcoatMapN')
    })

    it('takes the frame of a rotated, mirrored or uv1 normal map from uv0, as MaterialX (three.js: the transformed uvs)', async() => {
        const load = async(place: string, texcoord = '<texcoord name="tc" type="vector2" />') => {
            const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  ${texcoord}
  <place2d name="p" type="vector2"><input name="texcoord" type="vector2" nodename="tc" />${place}</place2d>
  <image name="i" type="vector3"><input name="file" type="filename" value="n.png" /><input name="texcoord" type="vector2" nodename="p" /></image>
  <normalmap name="nm" type="vector3"><input name="in" type="vector3" nodename="i" /></normalmap>
  <standard_surface name="ss" type="surfaceshader"><input name="normal" type="vector3" nodename="nm" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
            const loader = new mx.MaterialXLoader()
            loader.importer = {resolveURL: (u: string) => u, importSingle: async() => new tp.Texture()} as any
            const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
            expect(m.normalMap?.isTexture).toBe(true)
            return m
        }
        // uv0 with an offset and a positive scale: the directions of uv0, nothing to change
        expect(mx.getMaterialXFlags(await load('<input name="scale" type="vector2" value="2, 3" /><input name="offset" type="vector2" value="0.2, 0.1" />')).normalFrameUv0).toBe(false)
        expect(mx.getMaterialXFlags(await load('<input name="rotate" type="float" value="30" />')).normalFrameUv0).toBe(true)
        expect(mx.getMaterialXFlags(await load('<input name="scale" type="vector2" value="1, -1" />')).normalFrameUv0).toBe(true)
        const uv1 = await load('', '<texcoord name="tc" type="vector2"><input name="index" type="integer" value="1" /></texcoord>')
        expect(mx.getMaterialXFlags(uv1).normalFrameUv0).toBe(true)

        const m = await load('<input name="rotate" type="float" value="30" />')
        const ext = new mx.MaterialXMaterialExtension()
        expect(ext.computeCacheKey!(m)).toContain(':normalFrameUv0')
        expect(ext.parsVertexSnippet!(undefined as any, m)).toContain('varying vec2 mxv_frameUv;')
        expect(ext.parsFragmentSnippet!(undefined as any, m)).toContain('varying vec2 mxv_frameUv;')
        // the physical shader and the G-buffer's (the object's material as sourceMaterial)
        const gb = new tp.GBufferMaterial()
        gb.sourceMaterial = m
        for (const [material, vertexShader, fragmentShader] of [
            [m, 'void main() {\n#include <uv_vertex>\n}', 'void main() {\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n}'],
            [gb, gb.vertexShader, gb.fragmentShader],
        ] as const) {
            const shader = {vertexShader, fragmentShader, uniforms: {}} as any
            ext.shaderExtender!(shader, material as any, undefined as any)
            const vs: string = shader.vertexShader, frag: string = shader.fragmentShader
            // uv0 as the maps read it (flipped on glTF meshes), after uv_vertex
            expect(vs).toContain('mxv_frameUv = mx_texcoord( uv );')
            expect(vs.indexOf('mxv_frameUv = mx_texcoord( uv );')).toBeGreaterThan(vs.indexOf('vNormalMapUv = '))
            // the derivative frame of three.js reads it, for the normal map and the clearcoat normal map
            expect(frag).toContain('mxv_frameUv // the frame of uv0, as MaterialX')
            expect(frag).toContain('getTangentFrame( - vViewPosition, normal, mxv_frameUv )')
            expect(frag).not.toMatch(/getTangentFrame\( - vViewPosition, normal, vClearcoatNormalMapUv \)/)
        }
    })

    it('reads the texture coordinates of generated code through mx_texcoord', () => {
        const {program: p} = compile(read('standard_surface_brick_procedural.mtlx'))
        expect(p.vertexPars).toContain('vec2 mx_texcoord( vec2 uv )')
        expect(p.vertexPars).toContain('uniform float mx_uv_top_left;')
        expect(p.vertexMain).toContain('mxv_uv0 = mx_texcoord( uv );')
        expect(p.vertexMain).not.toMatch(/mxv_uv\d = uv\d?;/)
    })
})
