/**
 * Unit tests for the MaterialX document layer of @threepipe/plugin-materialx (Node): the XML parser, the node library,
 * the 1.38 → 1.39 upgrade and the graph resolution, on files from ambientCG, Poly Haven and the MaterialX examples.
 */
import {describe, expect, it} from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {parseXml, writeXml} from '../../plugins/materialx/src/xml'
import {MxDocument} from '../../plugins/materialx/src/MxDocument'
import {MxGraph, type MxSource} from '../../plugins/materialx/src/MxGraph'
import {MxLibrary} from '../../plugins/materialx/src/library/MxLibrary'

const fixtures = path.resolve(import.meta.dirname, 'fixtures/materialx')
const read = (name: string) => fs.readFileSync(path.join(fixtures, name), 'utf8')

describe('parseXml', () => {
    it('reads elements, attributes, entities, comments and CDATA', () => {
        const root = parseXml(`<?xml version="1.0"?>
<!DOCTYPE x>
<!-- a comment with <tags> -->
<materialx version="1.39" a='single'>
  <nodedef name="ND_x" sourcecode="{{in1}} &lt; {{in2}} &amp;&amp; &#65;&#x42;"/>
  <![CDATA[ <ignored/> ]]>
  <nodegraph name="g">text<input name="i" type="float" value="1" /></nodegraph>
</materialx>`)
        expect(root.tag).toBe('materialx')
        expect(root.attrs).toEqual({version: '1.39', a: 'single'})
        expect(root.children.map(c => c.tag)).toEqual(['nodedef', 'nodegraph'])
        expect(root.children[0].attrs.sourcecode).toBe('{{in1}} < {{in2}} && AB')
        expect(root.children[1].children[0].attrs).toEqual({name: 'i', type: 'float', value: '1'})
    })
    it('throws on malformed markup', () => {
        expect(() => parseXml('<a><b></a>')).toThrow(/does not match/)
        expect(() => parseXml('<a x=1/>')).toThrow(/quoted/)
        expect(() => parseXml('<a>')).toThrow(/unclosed/)
        expect(() => parseXml('')).toThrow(/no root/)
    })
    it('writes what it reads', () => {
        const xml = parseXml(read('standard_surface_marble_solid.mtlx'))
        expect(parseXml(writeXml(xml))).toEqual(xml)
    })
})

describe('MxLibrary', () => {
    const lib = MxLibrary.Default
    it('has the stdlib, the surface nodedefs and the genglsl implementations', () => {
        expect(lib.release).toMatch(/^1\.39\./)
        expect(lib.nodedefs.get('ND_image_color3')).toBeDefined()
        expect(lib.nodedefs.get('ND_standard_surface_surfaceshader')).toBeDefined()
        expect(lib.nodedefs.get('ND_open_pbr_surface_surfaceshader')).toBeDefined()
        expect(lib.nodedefs.get('ND_gltf_pbr_surfaceshader')).toBeDefined()
        expect(lib.nodedefs.get('ND_UsdPreviewSurface_surfaceshader')).toBeDefined()
        expect(lib.nodegraphImpls.get('ND_tiledimage_color3')?.tag).toBe('nodegraph')
        expect(lib.glslImpls.get('ND_add_float')?.attrs.sourcecode).toBe('{{in1}} + {{in2}}')
        const image = lib.glslImpls.get('ND_image_color3')!
        expect(lib.glsl[image.attrs.file]).toContain('void mx_image_color3(')
        expect(lib.glsl['stdlib/genglsl/lib/mx_noise.glsl']).toContain('mx_perlin_noise_float')
        expect(lib.geompropdefs.get('UV0')?.attrs.geomprop).toBe('texcoord')
        // the surface nodegraphs (pbrlib BSDF graphs) are not in the library
        expect(lib.nodegraphImpls.get('ND_standard_surface_surfaceshader')).toBeUndefined()
    })
})

function describeSource(s: MxSource | undefined): string {
    if (!s) return 'none'
    switch (s.kind) {
    case 'value': return `value ${s.type} ${s.value}${s.colorspace ? ' ' + s.colorspace : ''}`
    case 'filename': return `file ${s.uri}${s.colorspace ? ' ' + s.colorspace : ''}`
    case 'node': return `node ${s.node.category} ${s.node.id}${s.output !== 'out' ? '.' + s.output : ''}`
    case 'geomprop': return `geomprop ${s.geomprop.name}`
    }
}

describe('MxDocument and MxGraph', () => {
    it('resolves an ambientCG material (1.39, open_pbr_surface)', () => {
        const doc = MxDocument.Parse(read('PavingStones151_1K-JPG.mtlx'))
        const g = new MxGraph(doc)
        const [mat] = g.getMaterialNodes()
        expect(mat.category).toBe('surfacematerial')
        const surface = mat.input('surfaceshader')
        expect(surface?.kind).toBe('node')
        const ss = (surface as {node: any}).node
        expect(ss.category).toBe('open_pbr_surface')
        expect(ss.nodedef?.name).toBe('ND_open_pbr_surface_surfaceshader')
        expect(describeSource(ss.input('base_color'))).toBe('node tiledimage PavingStones151_1K_JPG_Color')
        const color = (ss.input('base_color') as {node: any}).node
        expect(describeSource(color.input('file'))).toBe('file ./PavingStones151_1K-JPG_Color.jpg srgb_texture')
        expect(describeSource(color.input('texcoord'))).toBe('geomprop UV0')
        expect(describeSource(ss.input('base_weight'))).toBe('value float 1.0') // nodedef default
        expect(describeSource(ss.input('geometry_normal'))).toBe('node normalmap NormalMap')
        expect(describeSource(mat.input('displacementshader'))).toBe('node displacement displacement')
        expect(doc.messages).toEqual([])
    })

    it('upgrades and resolves a Poly Haven material (1.38, standard_surface in a nodegraph)', () => {
        const doc = MxDocument.Parse(read('brick_wall_001_1k.mtlx'))
        expect(doc.sourceVersion).toBe('1.38')
        expect(doc.root.attrs.version).toBe('1.39')
        // the 1.38 normalmap lost its space input
        const ng = doc.root.getChild('NG_brick_wall_001')!
        expect(ng.getChild('Normalmap')!.getInput('space')).toBeUndefined()
        const g = new MxGraph(doc)
        const ss = (g.getMaterialNodes()[0].input('surfaceshader') as {node: any}).node
        expect(ss.category).toBe('standard_surface')
        expect(describeSource(ss.input('base_color'))).toBe('node image NG_brick_wall_001/diff')
        const diff = (ss.input('base_color') as {node: any}).node
        expect(describeSource(diff.input('file'))).toBe('file textures/brick_wall_001_diff_1k.jpg srgb_texture')
        expect(describeSource(diff.input('texcoord'))).toBe('node texcoord NG_brick_wall_001/Texcoord')
        expect(describeSource(ss.input('specular_roughness'))).toBe('node image NG_brick_wall_001/rough')
        expect(describeSource(ss.input('normal'))).toBe('node normalmap NG_brick_wall_001/Normalmap')
        expect(doc.messages).toEqual([])
    })

    it('resolves interfacename bindings of a document nodegraph', () => {
        const doc = MxDocument.Parse(read('standard_surface_marble_solid.mtlx'))
        const g = new MxGraph(doc)
        const ss = (g.getMaterialNodes()[0].input('surfaceshader') as {node: any}).node
        const mix = (ss.input('base_color') as {node: any}).node
        expect(mix.id).toBe('NG_marble1/color_mix')
        expect(describeSource(mix.input('bg'))).toBe('value color3 0.8, 0.8, 0.8 lin_rec709') // the document colour space
        // power ← bias ← scale ← sin ← sum ← scale_noise ← noise
        const noise = mix.input('mix').node.input('in1').node.input('in1').node.input('in1').node.input('in').node.input('in2').node.input('in1').node
        expect(noise.category).toBe('fractal3d')
        expect(describeSource(noise.input('octaves'))).toBe('value integer 3')
        expect(describeSource(noise.input('lacunarity'))).toBe('value float 2.0') // nodedef default
        // the nodegraph implementation of fractal3d (stdlib_ng) is not needed: it has a genglsl implementation
        expect(doc.getGlslImpl(noise.nodedef)?.attrs.function).toBe('mx_fractal3d_float')
    })

    it('resolves the nodegraph implementation of a node (tiledimage)', () => {
        const doc = MxDocument.Parse(read('PavingStones151_1K-JPG.mtlx'))
        const g = new MxGraph(doc)
        const ss = (g.getMaterialNodes()[0].input('surfaceshader') as {node: any}).node
        const tiled = (ss.input('base_color') as {node: any}).node
        const out = g.getImplementationOutput(tiled)!
        expect(out.kind).toBe('node')
        const image = (out as {node: any}).node
        expect(image.category).toBe('image')
        expect(image.id).toBe('PavingStones151_1K_JPG_Color/N_img_color3')
        // the interface of the implementation reads the instance
        expect(describeSource(image.input('file'))).toBe('file ./PavingStones151_1K-JPG_Color.jpg srgb_texture')
    })

    it('reads every MaterialX example without errors', () => {
        for (const f of fs.readdirSync(fixtures).filter(n => n.endsWith('.mtlx'))) {
            const doc = MxDocument.Parse(read(f))
            const g = new MxGraph(doc)
            const mats = g.getMaterialNodes()
            expect(mats.length, f).toBeGreaterThan(0)
            for (const m of mats) {
                const s = m.input('surfaceshader')
                expect(s?.kind, f).toBe('node')
                const ss = (s as {node: any}).node
                expect(ss.nodedef, f + ' ' + ss.category).toBeDefined()
                // resolve every input of the surface, recursively
                const seen = new Set<string>()
                const walk = (src: MxSource | undefined) => {
                    if (src?.kind !== 'node' || seen.has(src.node.id)) return
                    seen.add(src.node.id)
                    expect(src.node.nodedef, `${f}: nodedef of ${src.node.id} (${src.node.category})`).toBeDefined()
                    for (const n of src.node.inputNames) walk(src.node.input(n))
                }
                for (const n of ss.inputNames) walk(ss.input(n))
            }
            expect(doc.messages.filter(m => m.level === 'error'), f).toEqual([])
            expect(doc.messages, f).toEqual([])
        }
    })
})

describe('1.38 upgrade', () => {
    it('converts channels attributes and swizzle nodes like MaterialX', () => {
        const doc = MxDocument.Parse(`<?xml version="1.0"?>
<materialx version="1.38">
  <nodegraph name="g">
    <constant name="c" type="color3"><input name="value" type="color3" value="0.1, 0.2, 0.3" /></constant>
    <multiply name="m" type="float">
      <input name="in1" type="float" nodename="c" channels="g" />
      <input name="in2" type="float" value="2" />
    </multiply>
    <swizzle name="s" type="color3"><input name="in" type="color3" nodename="c" /><input name="channels" type="string" value="bgr" /></swizzle>
    <swizzle name="k" type="vector2"><input name="in" type="float" value="0.5" /><input name="channels" type="string" value="x1" /></swizzle>
    <atan2 name="a" type="float"><input name="in1" type="float" value="1" /><input name="in2" type="float" value="2" /></atan2>
    <output name="out" type="float" nodename="m" />
  </nodegraph>
</materialx>`)
        const g = doc.root.getChild('g')!
        const m = g.getChild('m')!
        const swz = g.getChild(m.getInput('in1')!.attrs.nodename)!
        expect(swz.tag).toBe('extract')
        expect(swz.getInput('index')!.attrs.value).toBe('1')
        expect(swz.getInput('in')!.attrs).toMatchObject({type: 'color3', nodename: 'c'})
        const s = g.getChild('s')!
        expect(s.tag).toBe('combine3')
        const sep = g.getChild(s.getInput('in1')!.attrs.nodename)!
        expect(sep.tag).toBe('separate3')
        expect(s.getInput('in1')!.attrs.output).toBe('outb')
        expect(s.getInput('in3')!.attrs.output).toBe('outr')
        const k = g.getChild('k')!
        expect(k.tag).toBe('constant')
        expect(k.getInput('value')!.attrs.value).toBe('0.5, 1')
        const a = g.getChild('a')!
        expect(a.getInput('iny')!.attrs.value).toBe('1')
        expect(a.getInput('inx')!.attrs.value).toBe('2')
    })
})
