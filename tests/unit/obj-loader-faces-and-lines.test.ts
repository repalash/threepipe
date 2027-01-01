/**
 * OBJLoader2: an object with faces and l (or p) statements keeps its faces as a Mesh, with its lines as LineSegments
 * (Points) next to it. three.js's OBJLoader made the whole object a Line, so its faces drew as lines: a Blender OBJ with
 * one loose edge (Quaternius's furniture) showed nothing.
 */
import {describe, expect, it} from 'vitest'
import {BufferGeometry, LineSegments, LoadingManager, Mesh, MeshPhongMaterial, Points, PointsMaterial} from 'three'
import {OBJLoader2} from '../../src/assetmanager/import/OBJLoader2'

const parse = (text: string) => new OBJLoader2(new LoadingManager()).parse(text)
const count = (g: BufferGeometry) => g.getAttribute('position').count
const quad = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\n'

describe('OBJLoader2 faces and lines in one object', () => {
    it('faces, then a loose edge (Blender writes them last): a Mesh and LineSegments', async() => {
        const group = await parse(`o Chair\n${quad}f 1 2 3 4\nl 1 3\n`)
        const mesh = group.children.find(c => c instanceof Mesh) as Mesh
        const line = group.children.find(c => c instanceof LineSegments) as LineSegments
        expect(mesh).toBeDefined()
        expect(count(mesh.geometry)).toBe(6) // two triangles
        expect(line).toBeDefined()
        expect(count(line.geometry)).toBe(2)
        expect(mesh.name).toBe('Chair')
        expect(line.name).toBe('Chair')
    })

    it('lines, then faces: the same', async() => {
        const group = await parse(`o Chair\n${quad}l 1 3\nf 1 2 3 4\n`)
        expect(count((group.children.find(c => c instanceof Mesh) as Mesh).geometry)).toBe(6)
        expect(count((group.children.find(c => c instanceof LineSegments) as LineSegments).geometry)).toBe(2)
    })

    it('faces and points: a Mesh and Points', async() => {
        const group = await parse(`${quad}f 1 2 3\np 4\n`)
        expect(count((group.children.find(c => c instanceof Mesh) as Mesh).geometry)).toBe(3)
        expect(count((group.children.find(c => c instanceof Points) as Points).geometry)).toBe(1)
    })

    it('an object of only lines stays one LineSegments, as in three.js', async() => {
        const group = await parse(`${quad}l 1 2 3\n`)
        expect(group.children.length).toBe(1)
        expect(group.children[0]).toBeInstanceOf(LineSegments)
        expect(count((group.children[0] as LineSegments).geometry)).toBe(4)
    })

    it('two materials and a loose edge: the faces keep their material groups', async() => {
        const group = await parse(`${quad}usemtl A\nf 1 2 3\nusemtl B\nf 1 3 4\nl 2 4\n`)
        const mesh = group.children.find(c => c instanceof Mesh) as Mesh
        expect(count(mesh.geometry)).toBe(6)
        expect(mesh.geometry.groups.map(g => [g.start, g.count, g.materialIndex])).toEqual([[0, 3, 0], [3, 3, 1]])
        expect(count((group.children.find(c => c instanceof LineSegments) as LineSegments).geometry)).toBe(2)
    })

    it('the side lines keep the material\'s opacity (d < 1)', async() => {
        const material = new MeshPhongMaterial({opacity: 0, transparent: true, name: 'Hidden'})
        const creator = {create: async() => material, preload: async() => undefined, materialsInfo: {Hidden: {}}}
        const loader = new OBJLoader2(new LoadingManager())
        loader.setMaterials(creator as any)
        const group = await loader.parse(`${quad}usemtl Hidden\nf 1 2 3\nl 2 4\n`)
        const line = group.children.find(c => c instanceof LineSegments) as LineSegments
        expect((line.material as any).opacity).toBe(0)
        expect((line.material as any).transparent).toBe(true)
        expect((group.children.find(c => c instanceof Mesh) as Mesh).material).toBe(material)
    })

    // two materials by name, A red and B blue
    const withMaterials = () => {
        const made: Record<string, MeshPhongMaterial> = {A: new MeshPhongMaterial({color: 0xff0000, name: 'A'}), B: new MeshPhongMaterial({color: 0x0000ff, name: 'B'})}
        const loader = new OBJLoader2(new LoadingManager())
        loader.setMaterials({create: async(name: string) => made[name], preload: async() => undefined, materialsInfo: {A: {}, B: {}}} as any)
        return loader
    }
    const hex = (o: any) => (o.material as any).color.getHex()

    it('lines, then faces of another material (Codex): the edge keeps its own usemtl', async() => {
        const group = await withMaterials().parse(`${quad}usemtl A\nl 1 2\nusemtl B\nf 1 2 3\n`)
        expect(hex(group.children.find(c => c instanceof LineSegments))).toBe(0xff0000)
        expect(hex(group.children.find(c => c instanceof Mesh))).toBe(0x0000ff)
    })

    it('faces, then an edge under another usemtl: the edge has that material', async() => {
        const group = await withMaterials().parse(`${quad}usemtl A\nf 1 2 3\nusemtl B\nl 2 4\n`)
        expect(hex(group.children.find(c => c instanceof Mesh))).toBe(0xff0000)
        expect(hex(group.children.find(c => c instanceof LineSegments))).toBe(0x0000ff)
    })

    it('points next to faces get the same material as a points object: size 10 from an MTL material (Codex)', async() => {
        const group = await withMaterials().parse(`${quad}usemtl A\nf 1 2 3\np 4\n`)
        const pts = group.children.find(c => c instanceof Points) as Points
        const only = (await withMaterials().parse(`${quad}usemtl A\np 4\n`)).children[0] as Points
        expect((pts.material as any).size).toBe(10)
        expect((pts.material as any).size).toBe((only.material as any).size)
        expect((pts.material as any).color.getHex()).toBe(0xff0000)
    })

    it('a PointsMaterial from the material library is kept as it is', async() => {
        const given = new PointsMaterial({size: 4, color: 0x00ff00})
        const loader = new OBJLoader2(new LoadingManager())
        loader.setMaterials({create: async() => given, preload: async() => undefined, materialsInfo: {P: {}}} as any)
        const group = await loader.parse(`${quad}usemtl P\nf 1 2 3\np 4\n`)
        expect((group.children.find(c => c instanceof Points) as Points).material).toBe(given)
    })
})
