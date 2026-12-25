/**
 * Unit tests for OCCTLoader of @threepipe/plugins-extra-importers (Node): how the JSON of occt-import-js becomes
 * objects (the assembly tree, names, colours of parts and faces, shared materials, Z up to Y up), and the format of a
 * URL. Reading a file needs the library's worker and runs in the browser, not here.
 */
import {beforeAll, describe, expect, it} from 'vitest'
import {Color, Mesh, SRGBColorSpace} from 'three'

let ei: typeof import('../../plugins/extra-importers/src/index')
beforeAll(async() => {
    await import('threepipe')
    ei = await import('../../plugins/extra-importers/src/index')
})

// a triangle soup of `tris` triangles, the shape of occt-import-js's mesh attributes
const triangles = (tris: number) => {
    const position: number[] = [], index: number[] = []
    for (let t = 0; t < tris; t++) {
        position.push(t, 0, 0, t, 1, 0, t, 0, 1)
        index.push(t * 3, t * 3 + 1, t * 3 + 2)
    }
    return {attributes: {position: {array: position}}, index: {array: index}}
}
const red: [number, number, number] = [1, 0, 0]
const blue: [number, number, number] = [0, 0, 1]

const build = (result: any) => (new ei.OCCTLoader() as any)._build(result)
const meshesOf = (root: any) => {
    const list: Mesh[] = []
    root.traverse((o: any) => o.isMesh && list.push(o))
    return list
}
const hexOf = (rgb: [number, number, number]) => new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace).getHexString()

describe('OCCTLoader', () => {
    it('keeps the assembly tree and its names, and turns Z up to Y up', () => {
        const root = build({
            success: true,
            root: {name: 'as1', meshes: [], children: [
                {name: 'rod-assembly', meshes: [0], children: [{name: 'nut', meshes: [1], children: []}]},
                {name: 'plate', meshes: [1], children: []},
            ]},
            meshes: [{name: 'rod', ...triangles(2), color: red}, {name: 'nut-body', ...triangles(1)}],
        })
        expect(root.name).toBe('as1')
        expect(root.children.map((c: any) => c.name)).toEqual(['rod-assembly', 'plate'])
        expect(root.children[0].children.map((c: any) => c.name)).toEqual(['rod', 'nut'])
        expect(root.children[0].children[1].children[0].name).toBe('nut-body')
        expect(root.rotation.x).toBeCloseTo(-Math.PI / 2)
        // a mesh used by two nodes shares its geometry and material
        const nuts = meshesOf(root).filter(m => m.name === 'nut-body')
        expect(nuts).toHaveLength(2)
        expect(nuts[0].geometry).toBe(nuts[1].geometry)
        expect(nuts[0].material).toBe(nuts[1].material)
    })

    it('colours a part with its colour, or the default colour when it has none', () => {
        const root = build({
            success: true,
            root: {name: '', meshes: [0, 1], children: []},
            meshes: [{name: 'a', ...triangles(1), color: red}, {name: 'b', ...triangles(1)}],
        })
        expect(root.name).toBe('CAD model')
        const [a, b] = meshesOf(root)
        expect((a.material as any).color.getHexString()).toBe(hexOf(red))
        expect((b.material as any).color.getHex()).toBe(new Color(ei.OCCTLoader.DEFAULT_COLOR).getHex())
        expect(a.geometry.groups).toHaveLength(0)
        expect(a.geometry.getAttribute('normal')).toBeTruthy() // computed when the file has none
    })

    it('makes a group of triangles for each run of faces of one colour, with one material for each colour', () => {
        const root = build({
            success: true,
            root: {name: 'part', meshes: [0], children: []},
            meshes: [{
                name: 'faces', ...triangles(6), color: blue,
                brep_faces: [
                    {first: 0, last: 1, color: red},
                    {first: 2, last: 2, color: red}, // next to the faces before, same colour: the same group
                    {first: 3, last: 4, color: null}, // no colour: the part's
                    {first: 5, last: 5, color: red},
                ],
            }],
        })
        const [mesh] = meshesOf(root)
        const materials = mesh.material as any[]
        expect(materials.map(m => m.color.getHexString())).toEqual([hexOf(red), hexOf(blue)])
        expect(mesh.geometry.groups).toEqual([
            {start: 0, count: 9, materialIndex: 0},
            {start: 9, count: 6, materialIndex: 1},
            {start: 15, count: 3, materialIndex: 0},
        ])
    })

    it('shares one material between parts of the same colour', () => {
        const root = build({
            success: true,
            root: {name: 'p', meshes: [0, 1], children: []},
            meshes: [{name: 'a', ...triangles(1), color: red}, {name: 'b', ...triangles(1), color: red}],
        })
        const [a, b] = meshesOf(root)
        expect(a.material).toBe(b.material)
    })

    it('reads the format from a URL, a dropped file\'s blob URL or a query string', () => {
        expect(ei.OCCTLoader.ExtOf('https://example.com/a/part.STEP')).toBe('STEP')
        expect(ei.OCCTLoader.ExtOf('https://example.com/part.stp?v=2')).toBe('stp')
        expect(ei.OCCTLoader.ExtOf('blob:https://example.com/1234#models/cube.igs')).toBe('igs')
    })
})
