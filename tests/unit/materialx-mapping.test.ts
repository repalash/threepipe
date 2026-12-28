/**
 * Unit tests for the Stage 1 mapping of @threepipe/plugin-materialx (Node): MaterialX graphs lifted to expressions,
 * surface shaders mapped to material targets, and the targets planned as material properties and maps.
 */
import {beforeAll, describe, expect, it, vi} from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {MxDocument} from '../../plugins/materialx/src/MxDocument'
import {MxGraph, type MxNode} from '../../plugins/materialx/src/MxGraph'
import {mxConst, MxLifter, mxExprToString, mxOp} from '../../plugins/materialx/src/MxExpr'
import {mapSurface} from '../../plugins/materialx/src/surfaces'
import {evalLin, planMaterial} from '../../plugins/materialx/src/MxBinder'
import {mxCompileNode} from '../../plugins/materialx/src/glsl/mxCompile'

const fixtures = path.resolve(import.meta.dirname, 'fixtures/materialx')
const read = (name: string) => fs.readFileSync(path.join(fixtures, name), 'utf8')

function load(text: string) {
    const doc = MxDocument.Parse(text)
    const graph = new MxGraph(doc)
    const lifter = new MxLifter(graph)
    const mat = graph.getMaterialNodes()[0]
    const s = mat.input('surfaceshader') as {node: MxNode}
    const d = mat.input('displacementshader') as {node: MxNode} | undefined
    const mapping = mapSurface(lifter, s.node, d?.node)!
    const plan = planMaterial(mapping)
    const maps = Object.fromEntries(plan.maps.map(m => [m.slot, m.tex.file]))
    return {doc, graph, lifter, mapping, plan, maps}
}
const loadFixture = (name: string) => load(read(name))
const round = (a: number[]) => a.map(x => +x.toFixed(6) + 0)

/** A document with one standard_surface whose base_color is the given node (named `n`) */
function surfaceDoc(nodes: string): string {
    return `<?xml version="1.0"?>
<materialx version="1.39">
  ${nodes}
  <standard_surface name="ss" type="surfaceshader">
    <input name="base_color" type="color3" nodename="n" />
  </standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
}

describe('MxExpr', () => {
    it('folds constants and simplifies identities', () => {
        const a = mxConst('color3', [0.2, 0.4, 0.6])
        expect(mxExprToString(mxOp('multiply', 'color3', [a, mxConst('float', 2)]))).toBe('(0.4, 0.8, 1.2)')
        expect(mxExprToString(mxOp('extract', 'float', [a], 2))).toBe('0.6')
        expect(mxExprToString(mxOp('combine', 'vector2', [mxConst('float', 1), mxConst('float', 2)]))).toBe('(1, 2)')
        const tex = loadFixture('PavingStones151_1K-JPG.mtlx').mapping.targets.color!
        expect(mxOp('multiply', 'color3', [tex, mxConst('float', 1)])).toBe(tex)
        expect(mxOp('add', 'color3', [mxConst('color3', 0), tex])).toBe(tex)
        expect(mxOp('mix', 'color3', [tex, a, mxConst('float', 0)])).toBe(tex)
    })

    it('converts colour constants of a document whose root has a colour space (once, not again in the transform)', () => {
        const {mapping, doc} = load(surfaceDoc('<constant name="n" type="color3"><input name="value" type="color3" value="0.5, 0.5, 0.5" /></constant>')
            .replace('<materialx version="1.39">', '<materialx version="1.39" colorspace="srgb_texture">'))
        expect(round((mapping.targets.color as {v: number[]}).v)).toEqual([0.214041, 0.214041, 0.214041])
        expect(doc.messages).toEqual([])
    })

    it('folds a switch with a constant selector as NG_switch: in1 below 1, 0 from 10', () => {
        const sw = (which: number) => {
            const ins = Array.from({length: 10}, (_, i) => `<input name="in${i + 1}" type="color3" value="${(i + 1) / 10}, 0, 0" />`).join('')
            return (load(surfaceDoc(`<switch name="n" type="color3"><input name="which" type="float" value="${which}" />${ins}</switch>`)).mapping.targets.color as {v: number[]}).v[0]
        }
        expect(sw(-2)).toBeCloseTo(0.1)
        expect(sw(0.5)).toBeCloseTo(0.1)
        expect(sw(1)).toBeCloseTo(0.2)
        expect(sw(9.5)).toBeCloseTo(1)
        expect(sw(10)).toBe(0)
        expect(sw(12)).toBe(0)
    })

    it('folds the extract of a constant matrix to its column, as ND_extract_matrix33/44 (`in[index]` in GLSL)', () => {
        const col = (type: 'matrix33' | 'matrix44', value: string, index: number) => {
            const out = type === 'matrix33' ? 'vector3' : 'vector4'
            const r = load(surfaceDoc(`<constant name="c" type="${type}"><input name="value" type="${type}" value="${value}" /></constant>
  <extract name="e" type="${out}"><input name="in" type="${type}" nodename="c" /><input name="index" type="integer" value="${index}" /></extract>
  <convert name="n" type="color3"><input name="in" type="${out}" nodename="e" /></convert>`))
            expect(r.doc.messages).toEqual([])
            return (r.mapping.targets.color as {v: number[]}).v
        }
        expect(col('matrix33', '1,0,0, 0,1,0, 0,0,1', 1)).toEqual([0, 1, 0]) // green, not black
        expect(col('matrix33', '1,2,3, 4,5,6, 7,8,9', 2)).toEqual([7, 8, 9])
        expect(col('matrix44', '1,2,3,4, 5,6,7,8, 9,10,11,12, 13,14,15,16', 1)).toEqual([5, 6, 7]) // vector4 to color3
    })

    it('converts colour constants to the working colour space with the cmlib graphs', () => {
        const {mapping} = load(surfaceDoc('<constant name="n" type="color3"><input name="value" type="color3" value="0.5, 0.5, 0.5" colorspace="srgb_texture" /></constant>'))
        // sRGB 0.5 is linear 0.214041
        expect(round((mapping.targets.color as {v: number[]}).v)).toEqual([0.214041, 0.214041, 0.214041])
    })
})

describe('surface mappings and material plans', () => {
    it('ambientCG (open_pbr_surface, tiledimage, normalmap, displacement)', () => {
        const {plan, maps, mapping} = loadFixture('PavingStones151_1K-JPG.mtlx')
        expect(maps).toEqual({
            map: './PavingStones151_1K-JPG_Color.jpg',
            roughnessMap: './PavingStones151_1K-JPG_Roughness.jpg',
            normalMap: './PavingStones151_1K-JPG_NormalGL.jpg',
            displacementMap: './PavingStones151_1K-JPG_Displacement.jpg',
        })
        expect(plan.params).toEqual({color: [1, 1, 1], roughness: 1, normalScale: [1, 1], displacementScale: 1, displacementBias: 0})
        expect(plan.generated).toEqual({})
        expect(plan.maps.find(m => m.slot === 'map')!.tex.colorspace).toBe('srgb_texture')
        expect(plan.maps.find(m => m.slot === 'roughnessMap')!.tex.uv).toEqual({channel: 0, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1]})
        expect(mapping.ignored).toEqual([])
    })

    it('Poly Haven (1.38 standard_surface, image, float exr roughness, displacement scale)', () => {
        const {plan, maps, mapping} = loadFixture('brick_wall_001_1k.mtlx')
        expect(maps).toEqual({
            map: 'textures/brick_wall_001_diff_1k.jpg',
            roughnessMap: 'textures/brick_wall_001_rough_1k.exr',
            normalMap: 'textures/brick_wall_001_nor_gl_1k.exr',
            displacementMap: 'textures/brick_wall_001_disp_1k.png',
        })
        expect(plan.params).toMatchObject({roughness: 1, displacementScale: 0.01, displacementBias: 0})
        expect(plan.generated).toEqual({})
        expect(mapping.ignored).toEqual([]) // every input is authored, the ones with no property at their defaults
    })

    it('glTF packed occlusion/roughness/metallic channels', () => {
        const {plan, maps} = loadFixture('gltf_pbr_boombox.mtlx')
        expect(maps.roughnessMap).toBe('boombox/BoomBox_occlusionRoughnessMetallic.png')
        expect(maps.metalnessMap).toBe(maps.roughnessMap)
        expect(maps.aoMap).toBe(maps.roughnessMap)
        expect(maps.emissiveMap).toBe('boombox/BoomBox_emissive.png')
        expect(plan.params).toMatchObject({roughness: 1, metalness: 1, aoMapIntensity: 1, emissive: [1, 1, 1], emissiveIntensity: 1})
        expect(plan.generated).toEqual({})
    })

    it('constant surfaces (glass, carpaint, velvet)', () => {
        expect(loadFixture('standard_surface_glass.mtlx').plan.params).toEqual({color: [1, 1, 1], roughness: 0.01, ior: 1.52, transmission: 1, attenuationColor: [1, 1, 1], thickness: 1})
        expect(loadFixture('gltf_pbr_glass.mtlx').plan.params).toEqual({color: [1, 1, 1], roughness: 0.01, metalness: 0, ior: 1.52, transmission: 1, thickness: 1})
        // coat F0 of ior 1.6 is above 0.04: the clearcoat clamps to 1
        expect(loadFixture('open_pbr_carpaint.mtlx').plan.params).toEqual({color: [0.1, 0.6, 0.9], roughness: 0.3, ior: 1.6, clearcoat: 1, clearcoatRoughness: 0.02})
        const velvet = loadFixture('open_pbr_velvet.mtlx').plan.params
        expect(velvet.sheen).toBe(1)
        expect(velvet.sheenColor).toEqual([0.4, 0.4, 0.4])
        expect(velvet.sheenRoughness).toBeCloseTo(Math.pow(0.5, 1.5)) // fuzz_roughness^1.5
        expect(loadFixture('standard_surface_carpaint.mtlx').plan.params).toMatchObject({anisotropy: 0.5, clearcoat: 1})
    })

    it('tiledimage repeats, and the same roughness texture in two slots', () => {
        const wood = loadFixture('standard_surface_wood_tiled.mtlx')
        expect(wood.plan.maps.find(m => m.slot === 'map')!.tex.uv.matrix).toEqual([4, 0, 0, 0, 4, 0, 0, 0, 1])
        expect(wood.mapping.ignored).toEqual(['coat_anisotropy'])
        const brass = loadFixture('standard_surface_brass_tiled.mtlx')
        expect(brass.maps).toEqual({map: '../../../Images/brass_color.jpg', roughnessMap: '../../../Images/brass_roughness.jpg', clearcoatRoughnessMap: '../../../Images/brass_roughness.jpg'})
        const usd = loadFixture('usd_preview_surface_brass_tiled.mtlx')
        expect(usd.maps).toEqual({map: '../../../Images/brass_color.jpg', roughnessMap: '../../../Images/brass_roughness.jpg'})
        expect(usd.plan.params).toEqual({color: [1, 1, 1], roughness: 1, metalness: 1})
    })

    it('UsdPreviewSurface: the specular workflow specularColor is F0 (three.js multiplies it by 0.04 at ior 1.5), a constant normal along -z is backward', () => {
        const usd = (inputs: string, nodes = '') => load(`<?xml version="1.0"?>
<materialx version="1.39">
  ${nodes}
  <UsdPreviewSurface name="ss" type="surfaceshader">${inputs}</UsdPreviewSurface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`)
        const spec = usd('<input name="useSpecularWorkflow" type="integer" value="1" /><input name="specularColor" type="color3" value="0.04, 0.02, 1" /><input name="ior" type="float" value="1.3" />')
        expect(spec.doc.messages).toEqual([])
        // three.js: F0 = ((1.5 - 1) / (1.5 + 1))^2 * specularColor = the authored 0.04, 0.02, 1; F90 = specularIntensity = 1
        expect(round(spec.plan.params.specularColor as number[])).toEqual([1, 0.5, 25])
        expect(spec.plan.params.metalness).toBe(0)
        expect(spec.plan.params.ior).toBeUndefined() // only the refraction of the transmission in this workflow
        expect(spec.plan.params.specularIntensity).toBeUndefined()
        // a specular texture: the map with the factor
        const tex = usd('<input name="useSpecularWorkflow" type="integer" value="1" /><input name="specularColor" type="color3" nodename="i" />',
            '<image name="i" type="color3"><input name="file" type="filename" value="s.png" /></image>')
        expect(tex.maps).toEqual({specularColorMap: 's.png'})
        expect(round(tex.plan.params.specularColor as number[])).toEqual([25, 25, 25])
        // the metallic workflow keeps the ior (F0 of the dielectric)
        const metal = usd('<input name="metallic" type="float" value="0.5" /><input name="ior" type="float" value="1.3" />')
        expect(metal.plan.params.ior).toBeCloseTo(1.3)
        expect(metal.plan.params.specularColor).toBeUndefined()

        // a constant normal along +z is the surface normal (no target), along -z the backward normal
        expect(usd('<input name="normal" type="vector3" value="0, 0, 1" />').mapping.targets.normal).toBeUndefined()
        expect(usd('<input name="normal" type="vector3" value="0, 0, 0.5" />').mapping.targets.normal).toBeUndefined()
        const back = usd('<input name="normal" type="vector3" value="0, 0, -1" />')
        expect(back.mapping.targets.normal?.op).toBe('normalmap')
        expect(back.plan.generated.normal).toBeDefined()
    })

    it('tiledimage offsets and real world sizes, place2d rotation about a pivot', () => {
        const tiled = load(surfaceDoc(`<tiledimage name="n" type="color3">
    <input name="file" type="filename" value="a.png" />
    <input name="uvtiling" type="vector2" value="2, 3" />
    <input name="uvoffset" type="vector2" value="0.1, 0.2" />
    <input name="realworldtilesize" type="vector2" value="2, 2" />
  </tiledimage>`))
        // ((uv * tiling - offset) / realworldimagesize) * realworldtilesize
        expect(round(tiled.plan.maps[0].tex.uv.matrix)).toEqual([4, 0, -0.2, 0, 6, -0.4, 0, 0, 1])

        // the texcoord of place2d defaults to (0, 0), not UV0 (stdlib_defs.mtlx)
        const placed = load(surfaceDoc(`<texcoord name="t" type="vector2" />
  <place2d name="p" type="vector2">
    <input name="texcoord" type="vector2" nodename="t" />
    <input name="pivot" type="vector2" value="0.5, 0.5" />
    <input name="scale" type="vector2" value="2, 2" />
    <input name="rotate" type="float" value="90" />
  </place2d>
  <image name="n" type="color3">
    <input name="file" type="filename" value="a.png" />
    <input name="texcoord" type="vector2" nodename="p" />
  </image>`))
        // ((uv - pivot) / scale) rotated by 90 degrees (x, y) -> (y, -x), plus pivot
        expect(round(placed.plan.maps[0].tex.uv.matrix)).toEqual([0, 0.5, 0.25, -0.5, 0, 0.75, 0, 0, 1])
    })

    it('a second uv set', () => {
        const {plan} = load(surfaceDoc(`<texcoord name="t" type="vector2"><input name="index" type="integer" value="1" /></texcoord>
  <image name="n" type="color3"><input name="file" type="filename" value="a.png" /><input name="texcoord" type="vector2" nodename="t" /></image>`))
        expect(plan.maps[0].tex.uv.channel).toBe(1)
    })

    it('procedural values are left for generated GLSL', () => {
        const marble = loadFixture('standard_surface_marble_solid.mtlx')
        expect(Object.keys(marble.plan.generated)).toEqual(['color'])
        expect(marble.plan.params).toEqual({roughness: 0.1})
        const brick = loadFixture('standard_surface_brick_procedural.mtlx')
        expect(Object.keys(brick.plan.generated).sort()).toEqual(['color', 'roughness'])
        // the normal map is a plain texture with a repeat
        expect(brick.plan.maps.map(m => [m.slot, m.tex.uv.matrix])).toEqual([['normalMap', [3, 0, 0, 0, 3, 0, 0, 0, 1]]])
        const onyx = loadFixture('standard_surface_onyx_hextiled.mtlx')
        expect(Object.keys(onyx.plan.generated).sort()).toEqual(['color', 'roughness'])
    })

    it('marks maps that read a float image at another channel as greyscale, not alpha', () => {
        const img = '<image name="n" type="float"><input name="file" type="filename" value="r.exr" /></image>'
        const doc = (input: string, extra = '') => `<?xml version="1.0"?>
<materialx version="1.39">
  ${img}
  <standard_surface name="ss" type="surfaceshader"><input name="${input}" type="float" nodename="n" />${extra}</standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        // three.js reads roughness from .g, MaterialX reads .r of a float image
        expect(load(doc('specular_roughness')).plan.maps).toMatchObject([{slot: 'roughnessMap', grey: true}])
        // the coat weight is read from .r
        expect(load(doc('coat')).plan.maps[0].grey).toBeUndefined()
        // sheen roughness is read from .a: 1 in a greyscale image, generated
        const sheen = load(doc('sheen_roughness', '<input name="sheen" type="float" value="1" />')).plan
        expect(sheen.maps).toEqual([])
        expect(Object.keys(sheen.generated)).toEqual(['sheenRoughness'])
    })

    it('keeps the thin film IOR: a property when constant, generated when procedural', () => {
        const doc = (ior: string, nodes = '') => `<?xml version="1.0"?>
<materialx version="1.39">
  ${nodes}
  <open_pbr_surface name="s" type="surfaceshader">
    <input name="thin_film_weight" type="float" value="1" />
    <input name="thin_film_thickness" type="float" value="0.4" />
    ${ior}
  </open_pbr_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="s" /></surfacematerial>
</materialx>`
        const c = load(doc('<input name="thin_film_ior" type="float" value="1.8" />')).plan
        expect(c.params).toMatchObject({iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [400, 400]})
        // the default of open_pbr_surface is 1.4, not the 1.3 of three.js
        expect(load(doc('')).plan.params.iridescenceIOR).toBeCloseTo(1.4)
        const p = load(doc('<input name="thin_film_ior" type="float" nodename="t" />', '<time name="tm" type="float" /><add name="t" type="float"><input name="in1" type="float" nodename="tm" /><input name="in2" type="float" value="1" /></add>')).plan
        expect(Object.keys(p.generated)).toEqual(['iridescenceIOR'])
        // standard_surface clamps it to the range of three.js
        const ss = load(`<?xml version="1.0"?>
<materialx version="1.39">
  <standard_surface name="s" type="surfaceshader"><input name="thin_film_thickness" type="float" value="300" /><input name="thin_film_IOR" type="float" value="3" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="s" /></surfacematerial>
</materialx>`).plan
        expect(ss.params.iridescenceIOR).toBe(2.333)
    })

    it('blends a surface_unlit with opacity as premultiplied: its colour carries the opacity', () => {
        const doc = (inputs: string) => `<?xml version="1.0"?>
<materialx version="1.39">
  <surface_unlit name="s" type="surfaceshader">${inputs}</surface_unlit>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="s" /></surfacematerial>
</materialx>`
        const half = load(doc('<input name="opacity" type="float" value="0.5" />')).plan
        expect(half.premultipliedAlpha).toBe(true)
        expect(half.params).toMatchObject({transparent: true, color: [0.5, 0.5, 0.5], opacity: 0.5})
        expect(load(doc('<input name="emission_color" type="color3" value="1, 0, 0" />')).plan.premultipliedAlpha).toBeUndefined()
    })

    it('marks a map whose clamp was dropped: it relies on the texture being in [0, 1]', () => {
        const clamped = load(surfaceDoc(`<image name="i" type="color3"><input name="file" type="filename" value="e.exr" /></image>
  <clamp name="n" type="color3"><input name="in" type="color3" nodename="i" /><input name="low" type="float" value="0" /><input name="high" type="float" value="1" /></clamp>`)).plan
        expect(clamped.maps).toMatchObject([{slot: 'map', unit: true}])
        const plain = load(surfaceDoc('<image name="n" type="color3"><input name="file" type="filename" value="e.exr" /></image>')).plan
        expect(plain.maps[0].unit).toBeUndefined()
    })

    it('a texture in a colour space the GPU cannot decode is generated', () => {
        const {plan} = load(surfaceDoc('<image name="n" type="color3"><input name="file" type="filename" value="a.exr" colorspace="acescg" /></image>'))
        expect(plan.maps).toEqual([])
        expect(Object.keys(plan.generated)).toEqual(['color'])
    })

    it('every fixture maps without messages', () => {
        for (const f of fs.readdirSync(fixtures).filter(n => n.endsWith('.mtlx'))) {
            const {doc, mapping} = loadFixture(f)
            expect(mapping, f).toBeDefined()
            expect(doc.messages, f).toEqual([])
        }
    })
})

describe('a surface that matches no nodedef', () => {
    const surface = (category: string, attrs: string, inputs: string) => `<?xml version="1.0"?>
<materialx version="1.39">
  <${category} name="ss" type="surfaceshader" ${attrs}>${inputs}</${category}>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
    const red = (name: string) => `<input name="${name}" type="color3" value="1, 0, 0" />`

    it('is read with the default nodedef of its category, without the inputs it does not have', () => {
        const {plan, mapping, doc} = load(surface('standard_surface', '', red('base_color') + '<input name="my_custom" type="float" value="1" />'))
        const plain = load(surface('standard_surface', '', red('base_color')))
        expect(plan.params).toEqual(plain.plan.params)
        expect(mapping.ignored).toEqual([])
        expect(plain.doc.messages).toEqual([])
        expect(doc.messages).toHaveLength(1)
        expect(doc.messages[0].message).toContain('my_custom')
    })

    it('leaves an input of another type at its default', () => {
        const {plan, doc} = load(surface('standard_surface', '', '<input name="base_color" type="color4" value="1, 0, 0, 1" /><input name="specular_roughness" type="float" value="0.7" />'))
        expect(plan.params.roughness).toBe(0.7)
        expect(round(plan.params.color as number[])).toEqual([0.8, 0.8, 0.8])
        expect(doc.messages[0].message).toContain('base_color')
    })

    it('is not used for other nodes of a category that also has surface shaders', () => {
        for (const type of ['type="color3"', '']) {
            const {mapping, doc} = load(surfaceDoc(`<dot name="n" ${type}><input name="in" type="color3" value="1, 0, 0" /><input name="unknown" type="float" value="1" /></dot>`))
            expect(round((mapping.targets.color as {v: number[]}).v), type).toEqual([1, 0, 0])
            expect(doc.messages.map(m => m.message).join(' '), type).not.toContain('surface')
        }
    })

    it('reads a value node with an input it does not have with the nodedef of its type, without that input (warned)', () => {
        const cases: [string, string][] = [
            ['ND_dot_color3', '<dot name="n" type="color3"><input name="in" type="color3" value="1, 0, 0" /><input name="unknown" type="float" value="1" /></dot>'],
            ['ND_mix_color3', '<mix name="n" type="color3"><input name="fg" type="color3" value="1, 0, 0" /><input name="bg" type="color3" value="0, 0, 1" /><input name="mix" type="float" value="1" /><input name="unknown" type="float" value="1" /></mix>'],
            ['ND_convert_vector3_color3', '<convert name="n" type="color3"><input name="in" type="vector3" value="1, 0, 0" /><input name="unknown" type="float" value="1" /></convert>'],
        ]
        for (const [nodedef, nodes] of cases) {
            const {mapping, doc, graph} = load(surfaceDoc(nodes))
            expect(round((mapping.targets.color as {v: number[]}).v), nodedef).toEqual([1, 0, 0])
            const ss = (graph.getMaterialNodes()[0].input('surfaceshader') as {node: MxNode}).node
            const n = (ss.input('base_color') as {node: MxNode}).node
            expect(n.nodedef?.name).toBe(nodedef)
            expect([...n.leftOutInputs]).toEqual(['unknown'])
            expect(doc.messages.map(m => m.message)).toEqual([`node "n" (${n.category}) matches no definition, read as ${nodedef}, without the inputs it does not have or has with another type: unknown`])
        }
        // a procedural convert: generated with its nodedef (it was zero, "no nodedef")
        const text = surfaceDoc('<position name="p" type="vector3" /><convert name="n" type="color3"><input name="in" type="vector3" nodename="p" /><input name="unknown" type="float" value="1" /></convert>')
        const {doc, lifter, graph} = load(text)
        const c = mxCompileNode(lifter, graph.getMaterialNodes()[0])!
        expect(c.program?.targets.color).toBeTruthy()
        expect(c.program!.fragmentMain).not.toMatch(/mx_out_color = vec3\(0\.0, 0\.0, 0\.0\)/)
        expect(doc.messages.map(m => m.message).join(' ')).not.toContain('can not be generated')
    })

    it('reads a version that is not in the library', () => {
        for (const [category, color] of [['open_pbr_surface', 'base_color'], ['UsdPreviewSurface', 'diffuseColor'], ['gltf_pbr', 'base_color']]) {
            const {plan, doc} = load(surface(category, 'version="9.9"', red(color)))
            expect(round(plan.params.color as number[]), category).toEqual([1, 0, 0])
            expect(doc.messages[0].message, category).toContain('9.9')
        }
    })
})

describe('evalLin', () => {
    it('reads affine functions of one texture', () => {
        const tex = loadFixture('PavingStones151_1K-JPG.mtlx').mapping.targets.roughness!
        const e = mxOp('add', 'float', [mxOp('multiply', 'float', [tex, mxConst('float', 0.5)]), mxConst('float', 0.25)])
        expect(evalLin(e)).toMatchObject({kind: 'lin', ch: [0], scale: [0.5], bias: [0.25], grey: true})
        const inv = mxOp('subtract', 'float', [mxConst('float', 1), tex])
        expect(evalLin(inv)).toMatchObject({kind: 'lin', scale: [-1], bias: [1]})
        expect(evalLin(mxOp('power', 'float', [tex, mxConst('float', 2)]))).toEqual({kind: 'opaque'})
    })
})

describe('MaterialXLoader', () => {
    let tp: typeof import('threepipe')
    let mx: typeof import('../../plugins/materialx/src/index')
    beforeAll(async() => {
        tp = await import('threepipe')
        mx = await import('../../plugins/materialx/src/index')
    })

    /**
     * A loader with an importer that gives a grey 1x1 texture per url (or `make(url)`), and a set of registered files
     * (a zip)
     */
    function makeLoader(files: string[] = [], make?: (url: string) => any) {
        const loaded: string[] = []
        const loader = new mx.MaterialXLoader()
        loader.importer = {
            resolveURL: (u: string) => files.includes(u) ? 'blob:http://localhost/1#' + u : u,
            importSingle: async(url: string) => {
                loaded.push(url)
                const t = make?.(url) ?? new tp.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1)
                t.userData.rootPath = url
                return t
            },
        } as any
        return {loader, loaded}
    }

    it('resolves file names relative to the document', () => {
        expect(mx.mxResolveFileUrl('../../../Images/a.jpg', 'resources/Materials/Examples/StandardSurface/x.mtlx')).toBe('resources/Images/a.jpg')
        expect(mx.mxResolveFileUrl('./a.jpg', 'x.mtlx')).toBe('a.jpg')
        expect(mx.mxResolveFileUrl('textures/a.jpg', 'https://h.com/m/x.mtlx?v=1')).toBe('https://h.com/m/textures/a.jpg')
        expect(mx.mxResolveFileUrl('https://o.com/a.jpg', 'x.mtlx')).toBe('https://o.com/a.jpg')
        expect(mx.mxResolveFileUrl('/a.jpg', 'm/x.mtlx')).toBe('/a.jpg')
        // a path from the root is on the host of an absolute document url
        expect(mx.mxResolveFileUrl('/textures/a.png', 'https://assets.example/materials/a.mtlx')).toBe('https://assets.example/textures/a.png')
    })

    it('maps Poly Haven files to their CDN folders', () => {
        const doc = 'https://dl.polyhaven.org/file/ph-assets/Textures/mtlx/1k/brick_wall_001/brick_wall_001_1k.mtlx'
        expect(mx.polyhavenMaterialXFileUrl('textures/brick_wall_001_rough_1k.exr', doc)).toBe('https://dl.polyhaven.org/file/ph-assets/Textures/exr/1k/brick_wall_001/brick_wall_001_rough_1k.exr')
        expect(mx.polyhavenMaterialXFileUrl('textures/a.jpg', 'https://example.com/a.mtlx')).toBeUndefined()
    })

    it('loads an ambientCG material from a zip', async() => {
        const names = ['Color.jpg', 'Roughness.jpg', 'NormalGL.jpg', 'Displacement.jpg'].map(n => 'PavingStones151_1K-JPG_' + n)
        const {loader, loaded} = makeLoader(names)
        const [m] = await loader.parseMaterials(read('PavingStones151_1K-JPG.mtlx'), 'PavingStones151_1K-JPG.mtlx') as any[]
        expect(m).toBeInstanceOf(tp.PhysicalMaterial)
        expect(loaded.sort()).toEqual(names.sort())
        expect(m.map.colorSpace).toBe(tp.SRGBColorSpace)
        expect(m.roughnessMap.colorSpace).toBe(tp.NoColorSpace)
        expect(m.normalMap.colorSpace).toBe(tp.NoColorSpace)
        expect(m.map.wrapS).toBe(tp.RepeatWrapping)
        expect(m.map.userData.rootPath).toBeUndefined() // a file of the zip: embedded when saved
        expect(m.color.getHex()).toBe(0xffffff)
        expect(m.roughness).toBe(1)
        expect(m.normalScale.toArray()).toEqual([1, 1])
        expect(m.displacementScale).toBe(1)
    })

    it('loads Poly Haven textures from the CDN and keeps their urls', async() => {
        const {loader, loaded} = makeLoader()
        const url = 'https://dl.polyhaven.org/file/ph-assets/Textures/mtlx/1k/brick_wall_001/brick_wall_001_1k.mtlx'
        const [m] = await loader.parseMaterials(read('brick_wall_001_1k.mtlx'), url, {displacementFactor: 0}) as any[]
        expect(loaded).toContain('https://dl.polyhaven.org/file/ph-assets/Textures/exr/1k/brick_wall_001/brick_wall_001_rough_1k.exr')
        expect(m.roughnessMap.userData.rootPath).toBe('https://dl.polyhaven.org/file/ph-assets/Textures/exr/1k/brick_wall_001/brick_wall_001_rough_1k.exr')
        expect(m.displacementScale).toBe(0)
    })

    it('gives a texture read as greyscale with its red channel in r, g and b', async() => {
        const t = new tp.DataTexture(new Uint16Array([0x3800, 0x3c00]), 2, 1, tp.RedFormat, tp.HalfFloatType)
        t.userData.rootPath = 'https://example.com/r.exr'
        t.wrapS = tp.RepeatWrapping
        const g = (await mx.MaterialXLoader.GreyRGBA(t))!
        expect(g.format).toBe(tp.RGBAFormat)
        expect([...g.image.data]).toEqual([0x3800, 0x3800, 0x3800, 0x3c00, 0x3c00, 0x3c00, 0x3c00, 0x3c00])
        expect(g.wrapS).toBe(tp.RepeatWrapping)
        expect(g.userData.rootPath).toBeUndefined() // saved with its data
        expect(t.format).toBe(tp.RedFormat) // the loaded texture is not changed
        // a greyscale file saved as RGB is used as it is (it keeps its url)
        const grey = new tp.DataTexture(new Uint8Array([7, 7, 7, 255, 9, 9, 9, 128]), 2, 1)
        expect(await mx.MaterialXLoader.GreyRGBA(grey)).toBe(grey)
        // channels that differ (a packed file): red in r, g and b, the alpha kept
        const packed = new tp.DataTexture(new Uint8Array([10, 20, 30, 255, 40, 50, 60, 128]), 2, 1)
        expect([...(await mx.MaterialXLoader.GreyRGBA(packed))!.image.data]).toEqual([10, 10, 10, 255, 40, 40, 40, 128])
        const rg = new tp.DataTexture(new Float32Array([0.25, 0.5]), 1, 1, tp.RGFormat, tp.FloatType)
        expect([...(await mx.MaterialXLoader.GreyRGBA(rg))!.image.data]).toEqual([0.25, 0.25, 0.25, 1])
        // pixels that can't be read
        expect(await mx.MaterialXLoader.GreyRGBA(new tp.CompressedTexture([], 4, 4) as any)).toBeUndefined()
        expect(await mx.MaterialXLoader.GreyRGBA(new tp.Texture() as any)).toBeUndefined()
    })

    it('generates a greyscale read of a texture whose pixels can not be read, and keeps that in the user data', async() => {
        const doc = `<?xml version="1.0"?>
<materialx version="1.39">
  <image name="n" type="float"><input name="file" type="filename" value="r.ktx2" /></image>
  <image name="c" type="color3"><input name="file" type="filename" value="c.ktx2" /></image>
  <standard_surface name="ss" type="surfaceshader"><input name="specular_roughness" type="float" nodename="n" /><input name="base_color" type="color3" nodename="c" /></standard_surface>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="ss" /></surfacematerial>
</materialx>`
        const {loader} = makeLoader([], () => new tp.CompressedTexture([], 4, 4))
        const [m] = await loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(m.roughnessMap).toBeFalsy()
        expect(m.map?.isTexture).toBe(true) // read at rgb: a map
        const ud = m.userData._materialX
        expect(ud.generate).toEqual(['roughness'])
        expect(Object.values(ud.textures).length).toBe(1) // the sampler of the generated roughness
        const c = mx.mxCompileMaterial(ud.document, ud.material, ud.generate)!
        expect(Object.keys(c.plan.generated)).toEqual(['roughness'])
        expect(c.key).toBeTruthy()
        // a readable texture stays a map
        const [r] = await makeLoader().loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(r.roughnessMap.userData.rootPath).toBe('r.ktx2')
        expect(r.userData._materialX).toEqual({colorMapRGB: true, texcoords: true}) // no generated code
    })

    it('shares a texture between slots with the same settings, sets the tiling', async() => {
        const {loader, loaded} = makeLoader()
        const [brass] = await loader.parseMaterials(read('standard_surface_brass_tiled.mtlx'), 'a/b/c/x.mtlx') as any[]
        expect(brass.roughnessMap).toBe(brass.clearcoatRoughnessMap)
        expect(loaded.length).toBe(2)
        const [wood] = await makeLoader().loader.parseMaterials(read('standard_surface_wood_tiled.mtlx'), 'x.mtlx') as any[]
        expect(wood.map.repeat.toArray()).toEqual([4, 4])
        expect(wood.anisotropy).toBe(0.5)
    })

    it('generates a dropped clamp of a float texture, keeps it a map for an 8-bit one', async() => {
        const doc = surfaceDoc(`<image name="i" type="color3"><input name="file" type="filename" value="e.exr" /></image>
  <clamp name="n" type="color3"><input name="in" type="color3" nodename="i" /><input name="low" type="float" value="0" /><input name="high" type="float" value="1" /></clamp>`)
        const float = makeLoader([], () => new tp.DataTexture(new Float32Array([4, 4, 4, 1]), 1, 1, tp.RGBAFormat, tp.FloatType))
        const [f] = await float.loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(f.map).toBeFalsy()
        expect(f.userData._materialX.generate).toEqual(['color'])
        expect(mx.mxCompileMaterial(f.userData._materialX.document, 'm', ['color'])!.program!.fragmentMain).toContain('clamp(')
        const [u] = await makeLoader().loader.parseMaterials(doc, 'x.mtlx') as any[]
        expect(u.map.isTexture).toBe(true)
        expect(u.userData._materialX).toEqual({colorMapRGB: true, texcoords: true}) // no generated code
    })

    it('does not change a texture the importer caches: two documents with one file and different tiling', async() => {
        const cache = new Map<string, any>()
        const {loader} = makeLoader([], url => {
            if (!cache.has(url)) cache.set(url, new tp.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1))
            return cache.get(url) // the same object for a url, as AssetImporter.importPath gives
        })
        const tiled = (n: number) => surfaceDoc(`<tiledimage name="n" type="color3"><input name="file" type="filename" value="a.png" /><input name="uvtiling" type="vector2" value="${n}, ${n}" /></tiledimage>`)
        const [a] = await loader.parseMaterials(tiled(2), 'x.mtlx') as any[]
        const [b] = await loader.parseMaterials(tiled(5), 'x.mtlx') as any[]
        expect(a.map.repeat.toArray()).toEqual([2, 2])
        expect(b.map.repeat.toArray()).toEqual([5, 5])
        expect(a.map.source).toBe(b.map.source) // one image
        expect(cache.get('a.png').repeat.toArray()).toEqual([1, 1]) // the importer's texture is not changed
    })

    it('one file in two colour spaces gives two textures', async() => {
        const {loader, loaded} = makeLoader()
        const [m] = await loader.parseMaterials(surfaceDoc(`<image name="n" type="color3"><input name="file" type="filename" value="a.png" colorspace="srgb_texture" /></image>
  <image name="e" type="color3"><input name="file" type="filename" value="a.png" /></image>`).replace('</standard_surface>', '<input name="emission" type="float" value="1" /><input name="emission_color" type="color3" nodename="e" /></standard_surface>'), 'x.mtlx') as any[]
        expect(loaded).toEqual(['a.png'])
        expect(m.map).not.toBe(m.emissiveMap)
        expect(m.map.source).toBe(m.emissiveMap.source)
        expect(m.map.colorSpace).toBe(tp.SRGBColorSpace)
        expect(m.emissiveMap.colorSpace).toBe(tp.NoColorSpace)
    })

    it('blends a premultiplied surface_unlit with (One, OneMinusSrcAlpha), not the shader premultiplication', async() => {
        const {loader} = makeLoader()
        const doc = (inputs: string) => `<?xml version="1.0"?>
<materialx version="1.39">
  <surface_unlit name="s" type="surfaceshader">${inputs}</surface_unlit>
  <surfacematerial name="m" type="material"><input name="surfaceshader" type="surfaceshader" nodename="s" /></surfacematerial>
</materialx>`
        const [m] = await loader.parseMaterials(doc('<input name="opacity" type="float" value="0.5" />'), 'x.mtlx') as any[]
        expect(m).toBeInstanceOf(tp.UnlitMaterial)
        expect(m.color.toArray()).toEqual([0.5, 0.5, 0.5])
        expect(m.opacity).toBe(0.5)
        expect(m.transparent).toBe(true)
        expect(m.blending).toBe(tp.CustomBlending)
        // over black: 0.5 * 1 + 0 * (1 - 0.5) = 0.5, the colour of MaterialX (emission * opacity)
        expect([m.blendSrc, m.blendDst]).toEqual([tp.OneFactor, tp.OneMinusSrcAlphaFactor])
        expect(m.premultipliedAlpha).toBe(false)
        const [o] = await loader.parseMaterials(doc(''), 'x.mtlx') as any[]
        expect(o.blending).toBe(tp.NormalBlending)
    })

    it('loads the other materials of a document when one can not be read', async() => {
        const {loader} = makeLoader()
        const text = `<?xml version="1.0"?>
<materialx version="1.39">
  <nodegraph name="loop"><output name="out" type="color3" nodegraph="loop" /></nodegraph>
  <standard_surface name="bad" type="surfaceshader"><input name="base_color" type="color3" nodegraph="loop" /></standard_surface>
  <standard_surface name="good" type="surfaceshader"><input name="metalness" type="float" value="1" /></standard_surface>
  <surfacematerial name="Bad" type="material"><input name="surfaceshader" type="surfaceshader" nodename="bad" /></surfacematerial>
  <surfacematerial name="Good" type="material"><input name="surfaceshader" type="surfaceshader" nodename="good" /></surfacematerial>
</materialx>`
        const error = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
            const res = await loader.parseMaterials(text, 'x.mtlx')
            expect(res.map(m => m.name)).toEqual(['Good'])
            expect(error.mock.calls.flat().join(' ')).toContain('material "Bad" can not be read')
        } finally {
            error.mockRestore()
        }
    })

    it('picks a material by name', async() => {
        const {loader} = makeLoader()
        expect((await loader.parseMaterials(read('standard_surface_glass.mtlx'), 'x.mtlx', {material: 'nope'})).length).toBe(0)
        const all = await loader.parseMaterials(read('standard_surface_glass.mtlx'), 'x.mtlx')
        expect(all.length).toBe(1)
        expect(all[0].name).toBe('Glass')
        expect((await loader.parseMaterials(read('standard_surface_glass.mtlx'), 'x.mtlx', {material: 'Glass'})).length).toBe(1)
        expect((all[0] as any).transmission).toBe(1)
    })
})
