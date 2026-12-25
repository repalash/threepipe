/**
 * hotspotUV: maps flat islands of a geometry to the rectangles of a hotspot texture layout.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {BoxGeometry, BufferGeometry, CylinderGeometry, Float16BufferAttribute, Matrix4, PlaneGeometry, Vector3} from 'three'
import {mergeGeometries, mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

// worldSize 2: A is 1 x 1 m, B is 1 x 0.5 m (2:1), C is 0.5 x 0.5 m
const layout = (): import('threepipe').HotspotLayout => ({
    worldSize: 2,
    rects: [
        {name: 'A', x: 0, y: 0, w: 0.5, h: 0.5},
        {name: 'B', x: 0.5, y: 0, w: 0.5, h: 0.25},
        {name: 'C', x: 0.5, y: 0.25, w: 0.25, h: 0.25},
    ],
})

/** UV of every corner of a triangle, and its position */
function corners(g: BufferGeometry, triangles: number[]) {
    const uv = g.getAttribute('uv'), pos = g.getAttribute('position')
    const res: {u: number, v: number, p: Vector3}[] = []
    for (const t of triangles) for (let k = 0; k < 3; k++) {
        const i = g.index ? g.index.getX(t * 3 + k) : t * 3 + k
        res.push({u: uv.getX(i), v: uv.getY(i), p: new Vector3().fromBufferAttribute(pos, i)})
    }
    return res
}

/** The bounds in UV (flipY true) of a rectangle */
function uvBounds(r: {x: number, y: number, w: number, h: number}) {
    return {uMin: r.x, uMax: r.x + r.w, vMin: 1 - r.y - r.h, vMax: 1 - r.y}
}

function islandWithNormal(islands: import('threepipe').HotspotIsland[], n: Vector3) {
    return islands.find(i => i.normal.distanceTo(n) < 1e-6)!
}

describe('hotspotUV', () => {
    test('a cube: one island per face, every face on the 1 x 1 m rectangle, inside it', () => {
        const {geometry, islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout())
        expect(islands.length).toBe(6)
        const b = uvBounds(layout().rects[0])
        for (const island of islands) {
            expect(island.rect).toBe(0)
            expect(island.width).toBeCloseTo(1)
            expect(island.height).toBeCloseTo(1)
            for (const c of corners(geometry, island.triangles)) {
                expect(c.u).toBeGreaterThanOrEqual(b.uMin - 1e-6)
                expect(c.u).toBeLessThanOrEqual(b.uMax + 1e-6)
                expect(c.v).toBeGreaterThanOrEqual(b.vMin - 1e-6)
                expect(c.v).toBeLessThanOrEqual(b.vMax + 1e-6)
            }
        }
    })

    test('the island fills the rectangle: its corners land on the corners of the rectangle', () => {
        const {geometry, islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout())
        const b = uvBounds(layout().rects[0])
        const front = islandWithNormal(islands, new Vector3(0, 0, 1))
        const us = corners(geometry, front.triangles).map(c => c.u), vs = corners(geometry, front.triangles).map(c => c.v)
        expect(Math.min(...us)).toBeCloseTo(b.uMin)
        expect(Math.max(...us)).toBeCloseTo(b.uMax)
        expect(Math.min(...vs)).toBeCloseTo(b.vMin)
        expect(Math.max(...vs)).toBeCloseTo(b.vMax)
    })

    test('size picks the rectangle: a 0.5 m cube gets the small square', () => {
        const {islands} = tp.hotspotUV(new BoxGeometry(0.5, 0.5, 0.5), layout())
        expect(islands.every(i => i.rect === 2)).toBe(true)
    })

    test('aspect ratio picks the rectangle, a tall face gets the wide one turned', () => {
        const {islands} = tp.hotspotUV(new BoxGeometry(2, 1, 0.5), layout())
        const front = islandWithNormal(islands, new Vector3(0, 0, 1))
        expect(front.rect).toBe(1)
        expect(front.turns).toBe(0)
        const side = islandWithNormal(islands, new Vector3(1, 0, 0)) // 0.5 wide, 1 tall
        expect(side.rect).toBe(1)
        expect(side.turns % 2).toBe(1)
    })

    test('a rectangle that cannot rotate is not turned', () => {
        const l = layout()
        l.rects = [{x: 0, y: 0, w: 0.5, h: 0.25, rotate: false}] // not as wide as the texture: not a tiling row
        const {islands} = tp.hotspotUV(new BoxGeometry(2, 1, 0.5), l)
        expect(islandWithNormal(islands, new Vector3(1, 0, 0)).turns).toBe(0)
    })

    test('world orientation: on walls the texture up is the world up', () => {
        const {geometry, islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout())
        for (const n of [new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(-1, 0, 0)]) {
            const cs = corners(geometry, islandWithNormal(islands, n).triangles)
            const top = cs.filter(c => c.p.y > 0), bottom = cs.filter(c => c.p.y < 0)
            expect(Math.min(...top.map(c => c.v))).toBeGreaterThan(Math.max(...bottom.map(c => c.v)))
        }
    })

    test('of equally good rectangles, one as it is wins over a turned one', () => {
        const l = layout()
        // a 2:1 rectangle, and a 1:2 one of the same size that matches a wide face as well when turned
        l.rects = [{x: 0, y: 0, w: 0.5, h: 0.25}, {x: 0.5, y: 0, w: 0.25, h: 0.5}]
        for (let seed = 1; seed < 20; seed++) {
            const {islands} = tp.hotspotUV(new BoxGeometry(2, 1, 0.1), l, {seed})
            expect(islandWithNormal(islands, new Vector3(0, 0, 1)).rect).toBe(0)
            expect(islandWithNormal(islands, new Vector3(0, 0, 1)).turns).toBe(0)
        }
    })

    test('floors: all get the same orientation, u along the world x', () => {
        const {geometry, islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout())
        const top = corners(geometry, islandWithNormal(islands, new Vector3(0, 1, 0)).triangles)
        expect(Math.min(...top.filter(c => c.p.x > 0).map(c => c.u))).toBeGreaterThan(Math.max(...top.filter(c => c.p.x < 0).map(c => c.u)))
    })

    test('the texture is not mirrored: seen from the front, u goes right', () => {
        const {geometry, islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout())
        // front (+z): right is +x; back (-z): right is -x
        const front = corners(geometry, islandWithNormal(islands, new Vector3(0, 0, 1)).triangles)
        expect(Math.min(...front.filter(c => c.p.x > 0).map(c => c.u))).toBeGreaterThan(Math.max(...front.filter(c => c.p.x < 0).map(c => c.u)))
        const back = corners(geometry, islandWithNormal(islands, new Vector3(0, 0, -1)).triangles)
        expect(Math.min(...back.filter(c => c.p.x < 0).map(c => c.u))).toBeGreaterThan(Math.max(...back.filter(c => c.p.x > 0).map(c => c.u)))
    })

    test('a mirroring matrix does not mirror the texture', () => {
        const matrix = new Matrix4().makeScale(-1, 1, 1)
        const {geometry, islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout(), {matrix})
        // the local +z face is still the world +z face, its right (world +x) is local -x
        const front = corners(geometry, islandWithNormal(islands, new Vector3(0, 0, 1)).triangles)
        expect(Math.min(...front.filter(c => c.p.x < 0).map(c => c.u))).toBeGreaterThan(Math.max(...front.filter(c => c.p.x > 0).map(c => c.u)))
    })

    test('the matrix scale counts for the size', () => {
        const matrix = new Matrix4().makeScale(0.5, 0.5, 0.5)
        const {islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout(), {matrix})
        expect(islands.every(i => i.rect === 2)).toBe(true)
    })

    test('shared vertices are split at the island borders, every triangle keeps its positions', () => {
        const input = new BoxGeometry(1, 1, 1)
        input.deleteAttribute('normal')
        input.deleteAttribute('uv')
        const welded = mergeVertices(input)
        expect(welded.getAttribute('position').count).toBe(8)
        const {geometry, islands} = tp.hotspotUV(welded, layout())
        expect(islands.length).toBe(6)
        expect(geometry.getAttribute('position').count).toBe(24)
        expect(geometry.index!.count).toBe(welded.index!.count)
        const a = new Vector3(), b = new Vector3()
        for (let i = 0; i < welded.index!.count; i++) {
            a.fromBufferAttribute(welded.getAttribute('position'), welded.index!.getX(i))
            b.fromBufferAttribute(geometry.getAttribute('position'), geometry.index!.getX(i))
            expect(b.distanceTo(a)).toBe(0)
        }
    })

    test('far from the origin: the same islands (the weld tolerance follows the size, not the position)', () => {
        const box = new BoxGeometry(1, 1, 1)
        box.translate(1e6, 0, 0)
        expect(tp.hotspotUV(box, layout()).islands.length).toBe(6)
        expect(tp.hotspotUV(new BoxGeometry(1, 1, 1), layout(), {matrix: new Matrix4().makeTranslation(0, 0, -1e6)}).islands.length).toBe(6)
    })

    test('angle 0 still joins coplanar faces (rounding of their normals)', () => {
        const plane = new PlaneGeometry(1, 1, 3, 3)
        plane.rotateX(Math.PI / 4)
        plane.rotateY(Math.PI / 3) // normals like (0.61, 0.71, 0.35): their dot products round below 1
        expect(tp.hotspotUV(plane, layout(), {angle: 0}).islands.length).toBe(1)
    })

    test('a subdivided plane is one island', () => {
        const {islands} = tp.hotspotUV(new PlaneGeometry(1, 1, 4, 4), layout())
        expect(islands.length).toBe(1)
        expect(islands[0].triangles.length).toBe(32)
    })

    test('a cylinder: one island per side facet, and the caps', () => {
        const {islands} = tp.hotspotUV(new CylinderGeometry(1, 1, 1, 16), layout())
        expect(islands.length).toBe(16 + 2)
        const sides = islands.filter(i => Math.abs(i.normal.y) < 0.5)
        expect(sides.length).toBe(16)
        for (const s of sides) expect(s.height).toBeCloseTo(1)
    })

    test('materialIndices: only those groups are mapped, the others keep their UVs', () => {
        const input = new BoxGeometry(1, 1, 1) // groups 0..5, one per face, +x is group 0
        const {geometry, islands} = tp.hotspotUV(input, layout(), {materialIndices: [0]})
        expect(islands.length).toBe(1)
        expect(islands[0].normal.x).toBeCloseTo(1)
        const oldUv = input.getAttribute('uv'), newUv = geometry.getAttribute('uv')
        for (let i = 6; i < input.index!.count; i++) { // the triangles of the other faces
            const o = input.index!.getX(i), n = geometry.index!.getX(i)
            expect(newUv.getX(n)).toBe(oldUv.getX(o))
            expect(newUv.getY(n)).toBe(oldUv.getY(o))
        }
        expect(geometry.groups).toEqual(input.groups)
    })

    test('flipY false: v counts from the top of the image', () => {
        const a = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout()).geometry.getAttribute('uv')
        const b = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout(), {flipY: false}).geometry.getAttribute('uv')
        for (let i = 0; i < a.count; i++) {
            expect(b.getX(i)).toBeCloseTo(a.getX(i))
            expect(b.getY(i)).toBeCloseTo(1 - a.getY(i))
        }
    })

    test('padding insets the rectangles', () => {
        const {geometry} = tp.hotspotUV(new BoxGeometry(1, 1, 1), layout(), {padding: 0.01})
        const uv = geometry.getAttribute('uv')
        const b = uvBounds(layout().rects[0])
        const us = Array.from({length: uv.count}, (_, i) => uv.getX(i)), vs = Array.from({length: uv.count}, (_, i) => uv.getY(i))
        expect(Math.min(...us)).toBeCloseTo(b.uMin + 0.01)
        expect(Math.max(...us)).toBeCloseTo(b.uMax - 0.01)
        expect(Math.min(...vs)).toBeCloseTo(b.vMin + 0.01)
        expect(Math.max(...vs)).toBeCloseTo(b.vMax - 0.01)
    })

    test('equal rectangles are picked at random, the same seed gives the same UVs', () => {
        const l = layout()
        l.rects = [{x: 0, y: 0, w: 0.5, h: 0.5}, {x: 0.5, y: 0, w: 0.5, h: 0.5}, {x: 0, y: 0.5, w: 0.5, h: 0.5}, {x: 0.5, y: 0.5, w: 0.5, h: 0.5}]
        const geometry = new CylinderGeometry(1, 1, 1, 32)
        const picks = (seed: number) => tp.hotspotUV(geometry, l, {seed}).islands.map(i => i.rect)
        expect(picks(7)).toEqual(picks(7))
        expect(new Set(picks(7)).size).toBeGreaterThan(1)
        expect(picks(7)).not.toEqual(picks(8))
    })

    test('a non-indexed geometry stays non-indexed, vertex for vertex', () => {
        const input = new BoxGeometry(1, 1, 1).toNonIndexed()
        const {geometry} = tp.hotspotUV(input, layout())
        expect(geometry.index).toBeNull()
        expect(geometry.getAttribute('position').count).toBe(input.getAttribute('position').count)
        expect(Array.from(geometry.getAttribute('position').array)).toEqual(Array.from(input.getAttribute('position').array))
    })

    test('tangents are computed again for the new UVs', () => {
        const input = new BoxGeometry(1, 1, 1)
        input.computeTangents()
        const {geometry} = tp.hotspotUV(input, layout())
        const tangent = geometry.getAttribute('tangent')
        expect(tangent.count).toBe(geometry.getAttribute('position').count)
        // on the front face, u goes along +x, so the tangent is +x
        const i = geometry.index!.getX(islandWithNormal(tp.hotspotUV(input, layout()).islands, new Vector3(0, 0, 1)).triangles[0] * 3)
        expect(tangent.getX(i)).toBeCloseTo(1)
    })

    test('the input geometry is not changed', () => {
        const input = new BoxGeometry(1, 1, 1)
        const before = Array.from(input.getAttribute('uv').array)
        tp.hotspotUV(input, layout())
        expect(Array.from(input.getAttribute('uv').array)).toEqual(before)
    })

    test('an empty layout or a world size of 0 throws', () => {
        expect(() => tp.hotspotUV(new BoxGeometry(), {rects: []})).toThrow()
        expect(() => tp.hotspotUV(new BoxGeometry(), {...layout(), worldSize: 0})).toThrow()
    })

    test('mapping uv1 keeps the tangents of uv', () => {
        const input = new BoxGeometry(1, 1, 1)
        input.computeTangents()
        input.setAttribute('uv1', input.getAttribute('uv').clone())
        const {geometry} = tp.hotspotUV(input, layout(), {uvAttribute: 'uv1'})
        // vertex by vertex, through the index (the new vertices are numbered in the order the index uses them)
        for (const name of ['uv', 'tangent']) {
            const before = input.getAttribute(name), after = geometry.getAttribute(name)
            for (let i = 0; i < input.index!.count; i++) {
                const o = input.index!.getX(i), n = geometry.index!.getX(i)
                for (let c = 0; c < before.itemSize; c++) expect(after.getComponent(n, c)).toBe(before.getComponent(o, c))
            }
        }
    })

    test('minAreaRectAxis finds the side of a turned rectangle', () => {
        const c = Math.cos(0.3), s = Math.sin(0.3)
        const pts: [number, number][] = [[0, 0], [2, 0], [2, 1], [0, 1], [1, 0.5]].map(([x, y]) => [x * c - y * s, x * s + y * c])
        const [ax, ay] = tp.minAreaRectAxis(pts)
        // parallel to (c, s) or to (-s, c)
        expect(Math.max(Math.abs(ax * c + ay * s), Math.abs(-ax * s + ay * c))).toBeCloseTo(1)
    })
    test('convexHull2D is the 2D hull (convexHull is the 3D one of the physics helpers)', () => {
        const hull = tp.convexHull2D([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2], [1, 0]])
        expect(hull.length).toBe(4)
        expect(tp.convexHull(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]))!.vertices.length / 3).toBe(4)
    })

    test('half float attributes stay half floats (the shape is kept)', () => {
        const box = new BoxGeometry(1, 2, 3)
        const toHalf = (name: string) => {
            const attr = box.getAttribute(name)
            const half = new Float16BufferAttribute(new Uint16Array(attr.array.length), attr.itemSize)
            for (let i = 0; i < attr.count; i++) half.setXYZ(i, attr.getX(i), attr.getY(i), attr.getZ(i))
            box.setAttribute(name, half)
        }
        toHalf('position')
        toHalf('normal')
        const {geometry} = tp.hotspotUV(box, layout())
        const position = geometry.getAttribute('position') as any
        expect(position.isFloat16BufferAttribute).toBe(true)
        expect((geometry.getAttribute('normal') as any).isFloat16BufferAttribute).toBe(true)
        geometry.computeBoundingBox()
        expect(geometry.boundingBox!.max.x).toBeCloseTo(0.5)
        expect(geometry.boundingBox!.max.y).toBeCloseTo(1)
        expect(geometry.boundingBox!.max.z).toBeCloseTo(1.5)
    })
})

describe('HotspotUVPlugin', () => {
    function setup() {
        const plugin = new tp.HotspotUVPlugin()
        const records: {undo: ()=>void, redo: ()=>void}[] = []
        plugin.undoManager = {record: (c: any) => records.push(c)} as any
        return {plugin, records}
    }

    test('a mapped primitive is saved by toJSON as its attributes (its parameters would rebuild it unmapped); undo brings them back', () => {
        const {plugin, records} = setup()
        const material = new tp.PhysicalMaterial()
        plugin.setLayout(material, layout())
        const geometry = new tp.BoxGeometry(1, 2, 3)
        const mesh = new tp.Mesh2(geometry, material)
        expect(plugin.apply(mesh)).toBe(1)
        const json = geometry.toJSON() as any
        expect(json.type).toBe('BufferGeometry')
        expect(json.width).toBeUndefined()
        const uv = geometry.getAttribute('uv')
        expect(json.data.attributes.uv.array.slice(0, 4)).toEqual(Array.from(uv.array as Float32Array).slice(0, 4))
        // loaded back: the mapped UVs, not the box's own
        const loaded = new tp.BufferGeometryLoader().parse(json)
        expect(Array.from(loaded.getAttribute('uv').array)).toEqual(Array.from(uv.array as Float32Array))
        records[0].undo()
        expect(geometry.type).toBe('BoxGeometry')
        expect((geometry.toJSON() as any).width).toBe(1)
    })

    test('maps the meshes whose material has a layout, in place, and undo restores the geometry', () => {
        const {plugin, records} = setup()
        const material = new tp.PhysicalMaterial()
        plugin.setLayout(material, layout())
        expect(material.userData.hotspotLayout.rects.length).toBe(3)
        const geometry = new tp.BoxGeometry(1, 1, 1)
        const mesh = new tp.Mesh2(geometry, material)
        const other = new tp.Mesh2(new tp.BoxGeometry(1, 1, 1), new tp.PhysicalMaterial()) // no layout
        const root = new tp.Object3D2()
        root.add(mesh, other)
        const uvBefore = geometry.getAttribute('uv')
        const otherUv = other.geometry.getAttribute('uv')

        expect(plugin.apply(root)).toBe(1)
        expect(mesh.geometry).toBe(geometry)
        expect(geometry.getAttribute('uv')).not.toBe(uvBefore)
        expect(other.geometry.getAttribute('uv')).toBe(otherUv)
        const uvAfter = geometry.getAttribute('uv')

        expect(records.length).toBe(1)
        records[0].undo()
        expect(geometry.getAttribute('uv')).toBe(uvBefore)
        records[0].redo()
        expect(geometry.getAttribute('uv')).toBe(uvAfter)
    })

    test('uses the world transform of the mesh for the sizes', () => {
        const {plugin} = setup()
        const material = new tp.PhysicalMaterial()
        plugin.setLayout(material, layout())
        const mesh = new tp.Mesh2(new tp.BoxGeometry(1, 1, 1), material)
        mesh.scale.setScalar(0.5) // 0.5 m faces: the small square C, u from 0.5 to 0.75
        plugin.apply(mesh)
        const uv = mesh.geometry.getAttribute('uv')
        for (let i = 0; i < uv.count; i++) expect(uv.getX(i)).toBeGreaterThanOrEqual(0.5 - 1e-6)
    })

    test('with several materials, only the triangles of the ones with a layout', () => {
        const {plugin} = setup()
        const hot = new tp.PhysicalMaterial(), plain = new tp.PhysicalMaterial()
        plugin.setLayout(hot, layout())
        const geometry = new tp.BoxGeometry(1, 1, 1) // groups 0..5
        const materials = [hot, plain, plain, plain, plain, plain]
        const mesh = new tp.Mesh2(geometry, materials)
        const before = geometry.getAttribute('uv')
        const oldIndex = geometry.index!
        plugin.apply(mesh)
        const uv = geometry.getAttribute('uv')
        for (let i = 6; i < oldIndex.count; i++) {
            expect(uv.getX(geometry.index!.getX(i))).toBe(before.getX(oldIndex.getX(i)))
            expect(uv.getY(geometry.index!.getX(i))).toBe(before.getY(oldIndex.getX(i)))
        }
    })

    test('a layout with a tiling row makes the textures repeat along u, undone with the UVs', () => {
        const {plugin, records} = setup()
        const map = new tp.Texture(), normal = new tp.Texture()
        expect(map.wrapS).toBe(tp.ClampToEdgeWrapping)
        const material = new tp.PhysicalMaterial({map, normalMap: normal})
        plugin.setLayout(material, {worldSize: 4, rects: [{x: 0, y: 0.25, w: 0.5, h: 0.5}, {x: 0, y: 0, w: 1, h: 0.0625}]})
        plugin.apply(new tp.Mesh2(new tp.BoxGeometry(4, 0.25, 0.25), material))
        expect(map.wrapS).toBe(tp.RepeatWrapping)
        expect(normal.wrapS).toBe(tp.RepeatWrapping)
        expect(map.wrapT).toBe(tp.ClampToEdgeWrapping)
        records[0].undo()
        expect(map.wrapS).toBe(tp.ClampToEdgeWrapping)
        records[0].redo()
        expect(map.wrapS).toBe(tp.RepeatWrapping)

        const plain = new tp.Texture() // a layout without rows leaves the textures as they are
        const material2 = new tp.PhysicalMaterial({map: plain})
        plugin.setLayout(material2, layout())
        plugin.apply(new tp.Mesh2(new tp.BoxGeometry(1, 1, 1), material2))
        expect(plain.wrapS).toBe(tp.ClampToEdgeWrapping)
    })

    test('a geometry shared with a mesh without a layout is still mapped for the mesh with one', () => {
        const {plugin} = setup()
        const geometry = new tp.BoxGeometry(1, 1, 1)
        const plain = new tp.Mesh2(geometry, new tp.PhysicalMaterial()) // first in the traversal, no layout
        const hot = new tp.PhysicalMaterial()
        plugin.setLayout(hot, layout())
        const mesh = new tp.Mesh2(geometry, hot)
        const root = new tp.Object3D2()
        root.add(plain, mesh)
        expect(plugin.apply(root)).toBe(1)
    })

    test('flipY from the atlas the material has, also without a color map; the options can set it', () => {
        const {plugin} = setup()
        const normal = new tp.Texture()
        normal.flipY = false // a glTF texture
        const material = new tp.PhysicalMaterial({normalMap: normal})
        plugin.setLayout(material, layout())
        const mesh = new tp.Mesh2(new tp.BoxGeometry(1, 1, 1), material)
        plugin.apply(mesh)
        const expected = tp.hotspotUV(new tp.BoxGeometry(1, 1, 1), layout(), {flipY: false, matrix: mesh.matrixWorld}).geometry.getAttribute('uv')
        expect(Array.from(mesh.geometry.getAttribute('uv').array)).toEqual(Array.from(expected.array))
        const mesh2 = new tp.Mesh2(new tp.BoxGeometry(1, 1, 1), material)
        plugin.apply(mesh2, {flipY: true})
        const expected2 = tp.hotspotUV(new tp.BoxGeometry(1, 1, 1), layout(), {flipY: true, matrix: mesh2.matrixWorld}).geometry.getAttribute('uv')
        expect(Array.from(mesh2.geometry.getAttribute('uv').array)).toEqual(Array.from(expected2.array))
    })

    test('a geometry shared by two meshes with different materials: both materials repeat along u', () => {
        const {plugin} = setup()
        const l = {worldSize: 4, rects: [{x: 0, y: 0.25, w: 0.5, h: 0.5}, {x: 0, y: 0, w: 1, h: 0.0625}]}
        const mapA = new tp.Texture(), mapB = new tp.Texture()
        const a = new tp.PhysicalMaterial({map: mapA}), b = new tp.PhysicalMaterial({map: mapB})
        plugin.setLayout(a, l)
        plugin.setLayout(b, l)
        const geometry = new tp.BoxGeometry(4, 0.25, 0.25)
        const root = new tp.Object3D2()
        root.add(new tp.Mesh2(geometry, a), new tp.Mesh2(geometry, b))
        expect(plugin.apply(root)).toBe(1) // the geometry once
        expect(mapA.wrapS).toBe(tp.RepeatWrapping)
        expect(mapB.wrapS).toBe(tp.RepeatWrapping)
    })

    test('a layout in the options maps every mesh, without layouts on the materials', () => {
        const {plugin} = setup()
        const mesh = new tp.Mesh2(new tp.BoxGeometry(1, 1, 1), new tp.PhysicalMaterial())
        expect(plugin.apply(mesh)).toBe(0)
        expect(plugin.apply(mesh, {layout: layout()})).toBe(1)
    })
})

describe('hotspotUV trims', () => {
    // worldSize 4: a 2 x 2 m and a 2 x 1 m panel, and a full-width row 0.25 m high (a trim)
    const trimLayout = (): import('threepipe').HotspotLayout => ({
        worldSize: 4,
        rects: [
            {name: 'A', x: 0, y: 0.25, w: 0.5, h: 0.5},
            {name: 'B', x: 0.5, y: 0.25, w: 0.5, h: 0.25},
            {name: 'T', x: 0, y: 0, w: 1, h: 1 / 16},
        ],
    })
    const islandUVs = (g: BufferGeometry, island: import('threepipe').HotspotIsland) => corners(g, island.triangles)

    test('a long thin face no rectangle fits is laid along the row, tiling: u per metre keeps the texel size', () => {
        const {geometry, islands} = tp.hotspotUV(new PlaneGeometry(4, 0.25), trimLayout())
        const front = islandWithNormal(islands, new Vector3(0, 0, 1))
        expect(front.trim!.chain).toBe(-1)
        expect(front.rect).toBe(2)
        expect(front.trim).toBeDefined()
        expect(front.trim!.uScale).toBeCloseTo(0.25) // 0.25 m row for a 0.25 m face: 1 m is 1/4 of the 4 m texture
        const cs = islandUVs(geometry, front)
        const us = cs.map(c => c.u), vs = cs.map(c => c.v)
        expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(1) // 4 m long
        expect(Math.min(...vs)).toBeCloseTo(1 - 1 / 16) // the row at the top of the image (flipY)
        expect(Math.max(...vs)).toBeCloseTo(1)
        // u along x, v up
        expect(Math.min(...cs.filter(c => c.p.x > 0).map(c => c.u))).toBeGreaterThan(Math.max(...cs.filter(c => c.p.x < 0).map(c => c.u)))
        expect(Math.min(...cs.filter(c => c.p.y > 0).map(c => c.v))).toBeGreaterThan(Math.max(...cs.filter(c => c.p.y < 0).map(c => c.v)))
    })

    test('the four long sides of a slab are one loop along the row, scaled to whole repeats', () => {
        const {islands} = tp.hotspotUV(new BoxGeometry(4, 0.25, 0.25), trimLayout())
        const sides = [new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(-1, 0, 0)].map(n => islandWithNormal(islands, n))
        expect(sides.every(i => i.trim && i.trim.chain === sides[0].trim!.chain && i.trim.chain >= 0)).toBe(true)
        const length = sides.reduce((sum, i) => sum + i.width, 0) // 8.5 m
        expect(length * sides[0].trim!.uScale).toBeCloseTo(Math.round(8.5 * 0.25)) // 2.125 repeats round to 2
    })

    test('with padding, u and v advance at the same rate (the row height inside its padding)', () => {
        const l = {...trimLayout(), padding: 1 / 64} // the 1/16 row keeps 1/32 of the texture for v
        const {geometry, islands} = tp.hotspotUV(new PlaneGeometry(4, 0.25), l)
        const cs = islandUVs(geometry, islands[0])
        const us = cs.map(c => c.u), vs = cs.map(c => c.v)
        const uPerMetre = (Math.max(...us) - Math.min(...us)) / 4 * 4 // u units are worldSize (4 m) wide
        const vPerMetre = (Math.max(...vs) - Math.min(...vs)) / 0.25 * 4
        expect(uPerMetre).toBeCloseTo(vPerMetre)
        expect(Math.max(...vs) - Math.min(...vs)).toBeCloseTo(1 / 32)
    })

    test('a tall thin face is laid along the row by its long side', () => {
        const {geometry, islands} = tp.hotspotUV(new PlaneGeometry(0.25, 4), trimLayout())
        const front = islandWithNormal(islands, new Vector3(0, 0, 1))
        expect(front.trim).toBeDefined()
        expect(front.width).toBeCloseTo(4)
        const cs = islandUVs(geometry, front)
        expect(Math.min(...cs.filter(c => c.p.y > 0).map(c => c.u))).toBeGreaterThan(Math.max(...cs.filter(c => c.p.y < 0).map(c => c.u)))
    })

    test('a cylinder band is one closed chain: u runs on from facet to facet, with a whole number of repeats', () => {
        const {geometry, islands} = tp.hotspotUV(new CylinderGeometry(1, 1, 0.25, 16, 1, true), trimLayout())
        expect(islands.length).toBe(16)
        expect(new Set(islands.map(i => i.trim?.chain)).size).toBe(1)
        expect(islands.every(i => i.trim && i.rect === 2)).toBe(true)
        // the u of each point is the same in the two facets that share it, but at the closing edge (one whole repeat more)
        const us = new Map<string, number[]>()
        for (const island of islands) for (const c of islandUVs(geometry, island)) {
            const key = c.p.toArray().map(x => Math.round(x * 1e4) + 0).join() // + 0: no -0
            us.set(key, [...us.get(key) ?? [], c.u])
        }
        let closing = 0
        for (const list of us.values()) {
            const spread = Math.max(...list) - Math.min(...list)
            if (spread < 1e-5) continue
            closing++
            expect(spread % 1 < 1e-4 || spread % 1 > 1 - 1e-4).toBe(true)
        }
        expect(closing).toBe(2) // the two points of the closing edge
        // world up kept on every facet
        for (const island of islands) {
            const cs = islandUVs(geometry, island)
            expect(Math.min(...cs.filter(c => c.p.y > 0).map(c => c.v))).toBeGreaterThan(Math.max(...cs.filter(c => c.p.y < 0).map(c => c.v)))
        }
    })

    test('a short run that a rectangle fits stays panels', () => {
        // the front of a 2 x 1 m box: 2:1, panel B
        const {islands} = tp.hotspotUV(new BoxGeometry(2, 1, 1), trimLayout())
        expect(islandWithNormal(islands, new Vector3(0, 0, 1)).trim).toBeUndefined()
    })

    test('trims false, or tile false on the row, makes the row a rectangle', () => {
        for (const [l, o] of [[trimLayout(), {trims: false}], [{...trimLayout(), rects: trimLayout().rects.map(r => r.name === 'T' ? {...r, tile: false} : r)}, {}]] as const) {
            const {islands} = tp.hotspotUV(new BoxGeometry(4, 0.25, 0.25), l, o)
            expect(islands.every(i => !i.trim)).toBe(true)
        }
    })

    test('a layout of rows only lays every island along a row', () => {
        const {islands} = tp.hotspotUV(new BoxGeometry(1, 1, 1), {worldSize: 4, rects: [{x: 0, y: 0, w: 1, h: 0.125}, {x: 0, y: 0.125, w: 1, h: 0.25}]})
        expect(islands.every(i => i.trim)).toBe(true)
    })
})

describe('hotspot layouts', () => {
    const cellsOf = (l: import('threepipe').HotspotLayout, grid: number) => l.rects.map(r => [r.x * grid, r.y * grid, r.w * grid, r.h * grid].map(v => Math.round(v * 1e6) / 1e6))

    test('the generated rectangles cover the texture once, on the grid, with power-of-two aspect ratios', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const grid = 16
            const l = tp.generateHotspotLayout({grid, seed, trimRows: [1, 2], stripRows: [1]})
            const covered = new Uint8Array(grid * grid)
            for (const [x, y, w, h] of cellsOf(l, grid)) {
                expect([x, y, w, h].every(Number.isInteger)).toBe(true)
                for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) covered[j * grid + i]++
            }
            expect(Array.from(covered).every(c => c === 1)).toBe(true)
            for (const [, y, w, h] of cellsOf(l, grid)) {
                if (y < 3) continue // the trim rows are as wide as the texture
                const ratio = Math.max(w, h) / Math.min(w, h)
                expect(Math.log2(ratio) % 1).toBe(0)
                expect(ratio).toBeLessThanOrEqual(8)
                expect(Math.max(w, h)).toBeLessThanOrEqual(8)
            }
        }
    })

    test('trim rows on top, strip rows at the bottom', () => {
        const grid = 16
        const cells = cellsOf(tp.generateHotspotLayout({grid, trimRows: [1, 2], stripRows: [1, 2]}), grid)
        expect(cells).toContainEqual([0, 0, 16, 1])
        expect(cells).toContainEqual([0, 1, 16, 2])
        expect(cells.filter(([, y]) => y === 15)).toEqual([[0, 15, 8, 1], [8, 15, 8, 1]]) // 8:1 strips
        expect(cells.filter(([, y, , h]) => y === 13 && h === 2)).toEqual([[0, 13, 16, 2]]) // 8:1 of a 2-cell row
    })

    test('the same seed gives the same layout, names in reading order', () => {
        const a = tp.generateHotspotLayout({seed: 4}), b = tp.generateHotspotLayout({seed: 4})
        expect(a).toEqual(b)
        expect(a).not.toEqual(tp.generateHotspotLayout({seed: 5}))
        expect(a.rects[0]).toMatchObject({name: 'A', x: 0, y: 0})
        const many = tp.generateHotspotLayout({grid: 32, largest: 4, detail: 1}).rects
        expect(many.length).toBeGreaterThan(27)
        expect([many[25].name, many[26].name, many[27].name]).toEqual(['Z', 'AA', 'AB'])
    })

    test('every preset covers the texture and maps a box', () => {
        for (const [name, make] of Object.entries(tp.hotspotLayoutPresets)) {
            const l = make()
            expect(l.rects.reduce((s, r) => s + r.w * r.h, 0), name).toBeCloseTo(1, 9)
            expect(make()).not.toBe(make()) // a new copy each time
            expect(tp.hotspotUV(new BoxGeometry(1, 0.5, 0.25), l).islands.length).toBe(6)
        }
    })

    test('the guide image is an SVG with a rectangle per rect, labels only when asked', () => {
        const l = tp.hotspotLayoutPresets.basic()
        const svg = tp.hotspotGuideSVG(l, {size: 512})
        expect(svg.startsWith('<svg')).toBe(true)
        expect(svg.match(/<rect /g)!.length).toBe(l.rects.length + 2) // the background and the outer border
        expect(svg).not.toContain('<text')
        const labelled = tp.hotspotGuideSVG(l, {labels: true, fill: () => '<red>'})
        expect(labelled.match(/<text /g)!.length).toBe(l.rects.length)
        expect(labelled).toContain('&lt;red&gt;')
    })
})

describe('decals', () => {
    test('projectDecalGeometry: the faces under the box, clipped to it, UVs in the rectangle, back faces left out', () => {
        const mesh = new tp.Mesh2(new tp.BoxGeometry(2, 2, 0.1), new tp.PhysicalMaterial()) // a thin wall facing +z
        mesh.updateMatrixWorld(true)
        const projector = new Matrix4().setPosition(0.5, 0.25, 0.05) // looking at the front face, +z out of it
        const size = new Vector3(0.5, 0.5, 0.5)
        const rect = {x: 0.5, y: 0, w: 0.25, h: 0.25}
        const g = tp.projectDecalGeometry(mesh, projector, size, {rect})
        const pos = g.getAttribute('position'), uv = g.getAttribute('uv'), nor = g.getAttribute('normal')
        expect(pos.count).toBeGreaterThan(0)
        for (let i = 0; i < pos.count; i++) {
            expect(pos.getZ(i)).toBeCloseTo(0.05) // only the front face, not the back of the thin wall
            expect(pos.getX(i)).toBeGreaterThanOrEqual(0.25 - 1e-6)
            expect(pos.getX(i)).toBeLessThanOrEqual(0.75 + 1e-6)
            expect(uv.getX(i)).toBeGreaterThanOrEqual(0.5 - 1e-6)
            expect(uv.getX(i)).toBeLessThanOrEqual(0.75 + 1e-6)
            expect(uv.getY(i)).toBeGreaterThanOrEqual(0.75 - 1e-6) // flipY: the top quarter of the image
            expect(nor.getZ(i)).toBeCloseTo(1)
        }
        // the corners of the box land on the corners of the rectangle: x 0.25 → u 0.5, y 0.5 → top of the rect
        let maxU = -Infinity, minU = Infinity
        for (let i = 0; i < pos.count; i++) { maxU = Math.max(maxU, uv.getX(i)); minU = Math.min(minU, uv.getX(i)) }
        expect(minU).toBeCloseTo(0.5)
        expect(maxU).toBeCloseTo(0.75)
    })

    test('edgeBandGeometry: the band under the top of the walls, around the whole box, moved out', () => {
        const box = new BoxGeometry(2, 3, 2)
        const band = tp.edgeBandGeometry(box, {height: 0.5, offset: 0.01})
        const pos = band.getAttribute('position')
        expect(pos.count).toBeGreaterThan(0)
        let minY = Infinity, maxY = -Infinity
        for (let i = 0; i < pos.count; i++) {
            minY = Math.min(minY, pos.getY(i))
            maxY = Math.max(maxY, pos.getY(i))
            // out of the wall: 0.01 on a face, along the average normal (0.01 / √2 on each side) at a corner
            const out = Math.max(Math.abs(pos.getX(i)), Math.abs(pos.getZ(i)))
            expect(out).toBeGreaterThan(1 + 0.01 / Math.SQRT2 - 1e-5)
            expect(out).toBeLessThan(1.01 + 1e-5)
        }
        expect(maxY).toBeCloseTo(1.5)
        expect(minY).toBeCloseTo(1)
        const bottom = tp.edgeBandGeometry(box, {height: 0.5, edge: 'bottom'}).getAttribute('position')
        for (let i = 0; i < bottom.count; i++) expect(bottom.getY(i)).toBeLessThanOrEqual(-1 + 1e-6)
    })

    test('the band around a post is one loop along the row, upright (a decal row does not turn)', () => {
        const band = tp.edgeBandGeometry(new BoxGeometry(0.6, 3, 0.6), {height: 0.9})
        const {geometry, islands} = tp.hotspotUV(band, {worldSize: 4, rotate: false, rects: [{x: 0, y: 0, w: 1, h: 0.125}]})
        expect(islands.length).toBe(4)
        expect(islands.every(i => i.trim && i.trim.chain === islands[0].trim!.chain && i.trim.chain >= 0)).toBe(true)
        for (const island of islands) { // v up on every side
            const cs = corners(geometry, island.triangles)
            const ys = cs.map(c => c.p.y)
            const mid = (Math.max(...ys) + Math.min(...ys)) / 2
            expect(Math.min(...cs.filter(c => c.p.y > mid).map(c => c.v))).toBeGreaterThan(Math.max(...cs.filter(c => c.p.y < mid).map(c => c.v)))
        }
        // one side alone (tall: 0.6 x 0.9) is not turned onto a row that cannot rotate
        const side = tp.hotspotUV(new PlaneGeometry(0.6, 0.9), {worldSize: 4, rotate: false, rects: [{x: 0, y: 0, w: 1, h: 0.125}]}).islands[0]
        expect(side.width).toBeCloseTo(0.6)
    })

    test('DecalsPlugin: edge decals and placed decals are children of the mesh, with undo', () => {
        const plugin = new tp.DecalsPlugin()
        const records: {undo: () => void, redo: () => void}[] = []
        plugin.undoManager = {record: (c: any) => records.push(c)} as any
        plugin.material = plugin.createMaterial(null, {worldSize: 4, rects: [{name: 'leaks', x: 0, y: 0, w: 1, h: 0.125}, {name: 'stamp', x: 0, y: 0.5, w: 0.25, h: 0.25}]})
        const mesh = new tp.Mesh2(new tp.BoxGeometry(2, 3, 2), new tp.PhysicalMaterial())
        const root = new tp.Object3D2()
        root.add(mesh)

        const added = plugin.addEdgeDecals(root, {height: 0.5})
        expect(added.length).toBe(1)
        expect(added[0].parent).toBe(mesh)
        expect(added[0].userData.decal).toBe('edge')
        const uv = added[0].geometry.getAttribute('uv')
        for (let i = 0; i < uv.count; i++) expect(uv.getY(i)).toBeGreaterThanOrEqual(1 - 0.125 - 1e-6) // on the row
        // a second call does not decal the decals
        expect(plugin.addEdgeDecals(root, {height: 0.5}).length).toBe(1)

        const placed = plugin.placeDecal(mesh, new Vector3(0, 0, 1), new Vector3(0, 0, 1), {rect: 1, size: 0.5})!
        expect(placed.parent).toBe(mesh)
        expect(placed.geometry.getAttribute('position').count).toBeGreaterThan(0)
        expect(records.length).toBe(3)
        records[2].undo()
        expect(placed.parent).toBeNull()
        records[2].redo()
        expect(placed.parent).toBe(mesh)

        expect(plugin.removeDecals(root, false)).toBe(3)
        expect(mesh.children.length).toBe(0)
    })

    test('DecalsPlugin: a click places a decal, a hover does not; the normal is right under a scale that is not uniform', () => {
        const plugin = new tp.DecalsPlugin()
        plugin.material = plugin.createMaterial(null, {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        plugin.placing = true
        const geometry = new PlaneGeometry(1, 1)
        geometry.rotateY(Math.PI / 4) // its normal: (0.71, 0, 0.71)
        const mesh = new tp.Mesh2(geometry, new tp.PhysicalMaterial())
        mesh.scale.set(20, 1, 1) // in the world the face turns toward +z: its normal is about (0.05, 0, 1)
        mesh.updateMatrixWorld(true)
        // the frontmost hit under the pointer (a raycast in the viewer, here the face of the mesh)
        ;(plugin as any)._frontHit = () => ({object: mesh, point: new Vector3(0, 0, 0), face: {normal: new Vector3(Math.SQRT1_2, 0, Math.SQRT1_2)}})
        const hit = (kind: 'select' | 'hover') => {
            const e = {kind, time: 0, intersects: {selectedObject: null, intersect: null, intersects: [], mouse: new tp.Vector2()}} as any // the picker's hit is not used
            ;(plugin as any)._onHit(e)
            return e.intersects.consumed
        }
        expect(hit('hover')).toBeUndefined()
        expect(mesh.children.length).toBe(0)
        expect(hit('select')).toBe(true)
        expect(mesh.children.length).toBe(1)
        expect(mesh.children[0].geometry.getAttribute('position').count).toBeGreaterThan(0)
    })

    test('edgeBandGeometry far from the origin: separate walls stay separate (each gets its own top)', () => {
        // two boxes 0.3 m apart in one geometry, 1 m and 2 m high: a tolerance from the position (about 1 m at x = 1e6)
        // welded them into one group, and the low box got the top of the high one (no band)
        const low = new BoxGeometry(0.5, 1, 0.5).translate(0, 0.5, 0), high = new BoxGeometry(0.5, 2, 0.5).translate(0.8, 1, 0)
        const both = mergeGeometries([low.toNonIndexed(), high.toNonIndexed()])
        both.translate(1e6, 0, 0)
        const pos = tp.edgeBandGeometry(both, {height: 0.25}).getAttribute('position')
        const lowBand: number[] = []
        for (let i = 0; i < pos.count; i++) if (pos.getX(i) < 1e6 + 0.4) lowBand.push(pos.getY(i))
        expect(lowBand.length).toBeGreaterThan(0)
        expect(Math.max(...lowBand)).toBeCloseTo(1)
        expect(Math.min(...lowBand)).toBeCloseTo(0.75)
    })

    test('edgeBandGeometry without normals: the face normals back in geometry space, right under a scale that is not uniform', () => {
        const wall = new PlaneGeometry(1, 2)
        wall.rotateY(Math.PI / 4) // local normal (0.71, 0, 0.71)
        wall.deleteAttribute('normal')
        const band = tp.edgeBandGeometry(wall, {height: 0.5, matrix: new Matrix4().makeScale(2, 1, 1)})
        const n = band.getAttribute('normal')
        expect(n.count).toBeGreaterThan(0)
        for (let i = 0; i < n.count; i++) {
            expect(n.getX(i)).toBeCloseTo(Math.SQRT1_2)
            expect(n.getZ(i)).toBeCloseTo(Math.SQRT1_2)
        }
    })

    test('decals only on the triangles that are drawn (the draw range)', () => {
        // a plane of two triangles, its draw range the first one
        const plane = new tp.Mesh2(new PlaneGeometry(2, 2), new tp.PhysicalMaterial())
        plane.updateMatrixWorld(true)
        const project = () => tp.projectDecalGeometry(plane as any, new Matrix4(), new Vector3(4, 4, 4)).getAttribute('position').count
        const all = project()
        plane.geometry.setDrawRange(0, 3)
        const first = project()
        expect(first).toBeGreaterThan(0)
        expect(first).toBeLessThan(all)
        // a box drawn up to its +x and -x sides: a band on those two walls only
        const box = new BoxGeometry(1, 1, 1)
        const zs = (g: BufferGeometry) => {
            const p = tp.edgeBandGeometry(g, {height: 0.2, offset: 0}).getAttribute('position')
            let maxZWall = 0 // |z| of points on a wall facing z (|x| < 0.5)
            for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.49) maxZWall = Math.max(maxZWall, Math.abs(p.getZ(i)))
            return maxZWall
        }
        expect(zs(box)).toBeCloseTo(0.5)
        box.setDrawRange(0, 12)
        expect(zs(box)).toBe(0)
    })

    test('decals only on the triangles a material draws (groups with a visible material)', () => {
        // a box of six materials (groups +x, -x, +y, -y, +z, -z), its +z material hidden
        const materials = Array.from({length: 6}, () => new tp.PhysicalMaterial())
        const box = new tp.Mesh2(new BoxGeometry(1, 1, 1), materials as any)
        box.updateMatrixWorld(true)
        const front = new Matrix4().setPosition(0, 0, 0.5) // facing +z
        const project = () => tp.projectDecalGeometry(box as any, front, new Vector3(0.5, 0.5, 0.5)).getAttribute('position').count
        expect(project()).toBeGreaterThan(0)
        materials[4].visible = false
        expect(project()).toBe(0)
        expect(tp.drawnRanges(box.geometry, materials).length).toBe(5)
        expect(tp.drawnRanges(box.geometry, materials[0]).length).toBe(1)
        expect(tp.drawnRanges(new PlaneGeometry(), [materials[0]])).toEqual([]) // an array without groups draws nothing
        // edge bands: with the +x and -x materials hidden, a band on the z walls only
        materials[4].visible = true
        materials[0].visible = materials[1].visible = false
        const band = tp.edgeBandGeometry(box.geometry, {height: 0.2, offset: 0, material: materials}).getAttribute('position')
        expect(band.count).toBeGreaterThan(0)
        for (let i = 0; i < band.count; i++) expect(Math.abs(band.getZ(i))).toBeCloseTo(0.5)
    })

    test('frontSurfaceHit passes over faces whose material is hidden (the mesh\'s or the group\'s)', () => {
        const camera = new tp.PerspectiveCamera(50, 1, 0.1, 100)
        camera.position.set(0, 0, 5)
        camera.updateMatrixWorld(true)
        const root = new tp.Object3D2()
        const back = new tp.Mesh2(new PlaneGeometry(4, 4), new tp.PhysicalMaterial())
        back.name = 'back'
        const front = new tp.Mesh2(new PlaneGeometry(4, 4), new tp.PhysicalMaterial())
        front.position.z = 2
        root.add(back, front)
        root.updateMatrixWorld(true)
        const hit = () => tp.frontSurfaceHit(new tp.Raycaster(), camera, root, new tp.Vector2(0, 0))?.object
        expect(hit()).toBe(front)
        ;(front.material as any).visible = false
        expect(hit()).toBe(back)
        // a box in front with its +z group hidden: the ray goes through it (its back faces are not hit) to the plane
        front.removeFromParent()
        const materials = Array.from({length: 6}, () => new tp.PhysicalMaterial())
        const box = new tp.Mesh2(new BoxGeometry(1, 1, 1), materials as any)
        box.position.z = 2
        root.add(box)
        root.updateMatrixWorld(true)
        expect(hit()).toBe(box)
        materials[4].visible = false
        expect(hit()).toBe(back)
    })

    test('the back of a DoubleSide or BackSide face: the decal is on the side seen, turned toward it', () => {
        const plane = new tp.Mesh2(new PlaneGeometry(2, 2), new tp.PhysicalMaterial())
        plane.updateMatrixWorld(true)
        const fromBack = new Matrix4().makeRotationY(Math.PI) // the projector's +z (toward the viewer) is -z
        const fromFront = new Matrix4()
        const project = (projector: Matrix4) => tp.projectDecalGeometry(plane as any, projector, new Vector3(1, 1, 1))
        const material = plane.material as any
        expect(project(fromBack).getAttribute('position').count).toBe(0) // FrontSide: the back is not drawn
        material.side = tp.DoubleSide
        const back = project(fromBack)
        expect(back.getAttribute('position').count).toBeGreaterThan(0)
        const p = back.getAttribute('position'), n = back.getAttribute('normal')
        const e1 = new Vector3().fromBufferAttribute(p, 1).sub(new Vector3().fromBufferAttribute(p, 0))
        const e2 = new Vector3().fromBufferAttribute(p, 2).sub(new Vector3().fromBufferAttribute(p, 0))
        expect(e1.cross(e2).normalize().z).toBeCloseTo(-1) // wound toward the back
        expect(n.getZ(0)).toBeCloseTo(-1)
        expect(project(fromFront).getAttribute('normal').getZ(0)).toBeCloseTo(1) // the front stays as it was
        material.side = tp.BackSide
        expect(project(fromFront).getAttribute('position').count).toBe(0)
        expect(project(fromBack).getAttribute('position').count).toBeGreaterThan(0)
    })

    test('an edge band on a BackSide wall is on its back: wound, lit and moved out that way', () => {
        const wall = new PlaneGeometry(2, 2) // a wall facing +z
        const band = (side?: number) => tp.edgeBandGeometry(wall, {height: 0.5, offset: 0.01, material: Object.assign(new tp.PhysicalMaterial(), side === undefined ? {} : {side})})
        const check = (g: BufferGeometry, z: number) => {
            const p = g.getAttribute('position'), n = g.getAttribute('normal')
            expect(p.count).toBeGreaterThan(0)
            const e1 = new Vector3().fromBufferAttribute(p, 1).sub(new Vector3().fromBufferAttribute(p, 0))
            const e2 = new Vector3().fromBufferAttribute(p, 2).sub(new Vector3().fromBufferAttribute(p, 0))
            expect(e1.cross(e2).normalize().z).toBeCloseTo(z) // wound toward that side
            for (let i = 0; i < p.count; i++) {
                expect(n.getZ(i)).toBeCloseTo(z)
                expect(p.getZ(i)).toBeCloseTo(0.01 * z) // moved out that side
            }
        }
        check(band(), 1)
        check(band(tp.DoubleSide), 1)
        check(band(tp.BackSide), -1)
    })

    test('hitNormal turns the face normal toward the ray (the side clicked)', () => {
        const mesh = new tp.Mesh2(new PlaneGeometry(1, 1), new tp.PhysicalMaterial())
        mesh.updateMatrixWorld(true)
        const hit: any = {object: mesh, point: new Vector3(), face: {normal: new Vector3(0, 0, 1)}}
        expect(tp.hitNormal(hit, new Vector3(0, 0, -1)).z).toBeCloseTo(1) // seen from the front
        expect(tp.hitNormal(hit, new Vector3(0, 0, 1)).z).toBeCloseTo(-1) // from the back
        // a click on the back of a DoubleSide face: the projector faces the back
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        plugin.placing = true
        const added: Vector3[] = []
        plugin.addProjector = ((_p: Vector3, normal: Vector3) => added.push(normal.clone())) as any
        ;(plugin as any)._frontHit = () => hit
        ;(plugin as any)._raycaster.ray.direction.set(0, 0, 1)
        ;(plugin as any)._onHit({kind: 'select', time: 0, intersects: {selectedObject: null, intersect: null, intersects: [], mouse: new tp.Vector2()}})
        expect(added[0].z).toBeCloseTo(-1)
    })

    test('DecalsPlugin on an InstancedMesh: a decal on the instance clicked, its normal; no edge decals', () => {
        const plugin = new tp.DecalsPlugin()
        plugin.material = plugin.createMaterial(null, {rects: [{name: 'leaks', x: 0, y: 0, w: 1, h: 0.125}, {x: 0, y: 0.5, w: 0.5, h: 0.5}]})
        const instanced = new tp.InstancedMesh(new tp.BoxGeometry(1, 1, 1), new tp.PhysicalMaterial(), 2)
        instanced.setMatrixAt(0, new Matrix4())
        instanced.setMatrixAt(1, new Matrix4().makeRotationY(Math.PI / 2).setPosition(5, 0, 0)) // turned: its local +z faces world +x
        instanced.updateMatrixWorld(true)
        // a decal on the front of instance 1 (world x = 5.5, facing +x)
        const decal = plugin.placeDecal(instanced as any, new Vector3(5.5, 0, 0), new Vector3(1, 0, 0), {rect: 1, size: 0.5, instanceId: 1, trackUndo: false})!
        expect(decal).toBeDefined()
        const pos = decal.geometry.getAttribute('position')
        for (let i = 0; i < pos.count; i++) expect(pos.getX(i)).toBeCloseTo(5.5 + plugin.offset, 4)
        expect(decal.userData.decalInstanceId).toBe(1)
        // a click on that face: the normal of the instance (local +z, world +x)
        const calls: Vector3[] = []
        plugin.placeDecal = ((_t: any, _p: Vector3, n: Vector3) => calls.push(n)) as any
        plugin.placing = true
        ;(plugin as any)._frontHit = () => ({object: instanced, instanceId: 1, point: new Vector3(5.5, 0, 0), face: {normal: new Vector3(0, 0, 1)}})
        ;(plugin as any)._onHit({kind: 'select', time: 0, intersects: {selectedObject: null, intersect: null, intersects: [], mouse: new tp.Vector2()}})
        expect(calls[0].x).toBeCloseTo(1)
        // edge decals: none on an InstancedMesh (one band cannot fit instances turned differently)
        expect(plugin.addEdgeDecals(instanced as any).length).toBe(0)
    })

    test('DecalsPlugin: edge decals need a row as wide as the texture', () => {
        const plugin = new tp.DecalsPlugin()
        plugin.material = plugin.createMaterial(null, {rects: [{x: 0, y: 0, w: 0.5, h: 0.5}]})
        expect(() => plugin.addEdgeDecals(new tp.Mesh2(new tp.BoxGeometry(), new tp.PhysicalMaterial()))).toThrow(/row/)
    })
})

describe('ProjectedDecalsPlugin', () => {
    test('packProjectedDecal: rows map a world point into the box, uv offset and scale per flipY, settings', () => {
        const m = new Matrix4().compose(new Vector3(1, 2, 3), new tp.Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2), new Vector3(2, 1, 0.5))
        const out = {rows: [new tp.Vector4(), new tp.Vector4(), new tp.Vector4()], uv: new tp.Vector4(), params: new tp.Vector4()}
        tp.packProjectedDecal(m, {x: 0.5, y: 0.25, w: 0.25, h: 0.125}, true, {opacity: 0.5, maxAngle: 60}, out)
        // a point at the box's local (0.25, -0.5, 0.5) corner region: world = m * local
        const local = new Vector3(0.25, -0.5, 0.5), world = local.clone().applyMatrix4(m)
        const w4 = new tp.Vector4(world.x, world.y, world.z, 1)
        expect(out.rows[0].dot(w4)).toBeCloseTo(0.25)
        expect(out.rows[1].dot(w4)).toBeCloseTo(-0.5)
        expect(out.rows[2].dot(w4)).toBeCloseTo(0.5)
        // the third row is along the box's +z (here world +x after the turn)
        const dir = new Vector3(out.rows[2].x, out.rows[2].y, out.rows[2].z).normalize()
        expect(dir.x).toBeCloseTo(1)
        // flipY: v of the bottom of the rectangle (t = 0) is 1 - y - h, up to 1 - y
        expect(out.uv.toArray()).toEqual([0.5, 1 - 0.25 - 0.125, 0.25, 0.125])
        tp.packProjectedDecal(m, {x: 0.5, y: 0.25, w: 0.25, h: 0.125}, false, {}, out)
        expect(out.uv.toArray()).toEqual([0.5, 0.375, 0.25, -0.125])
        expect(out.params.x).toBe(1)
        expect(out.params.y).toBeCloseTo(Math.cos(70 * Math.PI / 180))
        expect(out.params.z).toBe(-1)
    })

    test('addProjector: the box faces along the normal, as wide as the size, as high as the rectangle', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 0.5, h: 0.25}]})
        const p = plugin.addProjector(new Vector3(1, 0, 0), new Vector3(1, 0, 0), {size: 2, trackUndo: false})
        p.updateMatrixWorld(true)
        expect(p.userData.projectedDecal.rect).toBe(0)
        expect(p.scale.x).toBeCloseTo(2)
        expect(p.scale.y).toBeCloseTo(1) // 0.5 x 0.25 of a square image: 2:1
        const z = new Vector3().setFromMatrixColumn(p.matrixWorld, 2).normalize()
        expect(z.x).toBeCloseTo(1)
        const y = new Vector3().setFromMatrixColumn(p.matrixWorld, 1).normalize()
        expect(y.y).toBeCloseTo(1) // up stays up on a wall
    })
})

describe('ProjectedDecalsPlugin placement', () => {
    test('a parent with its own transform (as modelRootScale): the projector is still where it was asked, in world space', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        const root = new tp.Object3D2()
        root.scale.setScalar(0.01)
        root.position.set(5, 0, 0)
        root.updateMatrixWorld(true)
        const p = plugin.addProjector(new Vector3(1, 2, 3), new Vector3(0, 0, 1), {size: 2, parent: root, trackUndo: false})
        expect(p.parent).toBe(root)
        p.updateMatrixWorld(true)
        const pos = new Vector3(), scale = new Vector3()
        p.matrixWorld.decompose(pos, new tp.Quaternion(), scale)
        expect(pos.toArray().map(x => +x.toFixed(6))).toEqual([1, 2, 3])
        expect(scale.x).toBeCloseTo(2)
        expect(new Vector3().setFromMatrixColumn(p.matrixWorld, 2).normalize().z).toBeCloseTo(1)
    })

    test('a parent scaled unevenly: a box turned against its axes goes in the nearest ancestor where it is not sheared', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        const group = new tp.Object3D2()
        group.position.set(0, 1, 0)
        const stretched = new tp.Object3D2()
        stretched.scale.set(2, 1, 1)
        group.add(stretched)
        group.updateMatrixWorld(true)
        const normal = new Vector3(1, 0, 1).normalize()
        const check = (p: any) => {
            p.updateMatrixWorld(true)
            const x = new Vector3().setFromMatrixColumn(p.matrixWorld, 0), z = new Vector3().setFromMatrixColumn(p.matrixWorld, 2)
            expect(x.length()).toBeCloseTo(2) // the size asked
            expect(x.dot(z)).toBeCloseTo(0) // not sheared
            expect(z.normalize().dot(normal)).toBeCloseTo(1) // facing the normal
            expect(new Vector3().setFromMatrixPosition(p.matrixWorld).toArray().map(v => +v.toFixed(6))).toEqual([1, 2, 3])
        }
        const turned = plugin.addProjector(new Vector3(1, 2, 3), normal, {size: 2, parent: stretched, trackUndo: false})
        expect(turned.parent).toBe(group)
        check(turned)
        // along the parent's axes no shear is needed: it stays in the parent
        const aligned = plugin.addProjector(new Vector3(1, 2, 3), new Vector3(0, 0, 1), {size: 2, parent: stretched, trackUndo: false})
        expect(aligned.parent).toBe(stretched)
        aligned.updateMatrixWorld(true)
        expect(new Vector3().setFromMatrixColumn(aligned.matrixWorld, 0).length()).toBeCloseTo(2)
    })

    test('never above the model root (projectors are drawn from it and saved with it), even when it is scaled unevenly', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        const scene = new tp.Object3D2()
        const modelRoot = new tp.Object3D2()
        modelRoot.scale.set(2, 1, 1)
        scene.add(modelRoot)
        ;(plugin as any)._viewer = {scene: {modelRoot}, setDirty: () => {}}
        const warn = console.warn
        const warnings: string[] = []
        console.warn = (...args: any[]) => warnings.push(args.join(' '))
        try {
            const p = plugin.addProjector(new Vector3(1, 0, 0), new Vector3(1, 0, 1).normalize(), {size: 2, trackUndo: false})
            expect(p.parent).toBe(modelRoot)
            expect(plugin.projectors()).toContain(p)
            expect(warnings.some(w => w.includes('closest'))).toBe(true)
        } finally {
            console.warn = warn
            ;(plugin as any)._viewer = undefined
        }
        // the helper alone: with no top it would go to the scene
        const o = new tp.Object3D2(), world = new Matrix4().makeRotationY(Math.PI / 4)
        expect(tp.placeInParent(o, world, modelRoot)).toBe(scene)
        expect(tp.placeInParent(o, world, modelRoot, modelRoot)).toBe(modelRoot)
        // far from the origin: the position does not hide the shear
        const far = new Matrix4().makeRotationY(Math.PI / 4).setPosition(1e6, 0, 0)
        expect(tp.decomposeIn(o, far, modelRoot)).toBe(false)
        expect(tp.decomposeIn(o, new Matrix4().setPosition(1e6, 0, 0), modelRoot)).toBe(true)
    })

    test('a click adds a projector, a hover does not; the normal is right under a scale that is not uniform', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        plugin.placing = true
        const added: any[] = []
        plugin.addProjector = ((point: Vector3, normal: Vector3) => added.push(normal.clone())) as any
        const mesh = new tp.Mesh2(new PlaneGeometry(1, 1), new tp.PhysicalMaterial())
        mesh.scale.set(20, 1, 1)
        mesh.updateMatrixWorld(true)
        ;(plugin as any)._frontHit = () => ({object: mesh, point: new Vector3(), face: {normal: new Vector3(Math.SQRT1_2, 0, Math.SQRT1_2)}}) // the raycast of the viewer
        const hit = (kind: 'select' | 'hover') => (plugin as any)._onHit({kind, time: 0, intersects: {selectedObject: null, intersect: null, intersects: [], mouse: new tp.Vector2()}})
        hit('hover')
        expect(added.length).toBe(0)
        hit('select')
        expect(added.length).toBe(1)
        // the world normal of a face with local normal (0.71, 0, 0.71) under scale (20, 1, 1): (0.05, 0, 1) normalized
        expect(added[0].x).toBeCloseTo(0.05, 2)
        expect(added[0].z).toBeCloseTo(0.9987, 3)
    })

    test('a click on a turned instance of an InstancedMesh: the projector faces the surface clicked', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        plugin.placing = true
        const added: Vector3[] = []
        plugin.addProjector = ((_point: Vector3, normal: Vector3) => added.push(normal.clone())) as any
        const instanced = new tp.InstancedMesh(new tp.BoxGeometry(1, 1, 1), new tp.PhysicalMaterial(), 2)
        instanced.setMatrixAt(0, new Matrix4())
        instanced.setMatrixAt(1, new Matrix4().makeRotationY(Math.PI / 2).setPosition(5, 0, 0)) // its local +z faces world +x
        instanced.updateMatrixWorld(true)
        ;(plugin as any)._frontHit = () => ({object: instanced, instanceId: 1, point: new Vector3(5.5, 0, 0), face: {normal: new Vector3(0, 0, 1)}})
        ;(plugin as any)._onHit({kind: 'select', time: 0, intersects: {selectedObject: null, intersect: null, intersects: [], mouse: new tp.Vector2()}})
        expect(added[0].x).toBeCloseTo(1)
        expect(added[0].z).toBeCloseTo(0)
    })
})

describe('ProjectedDecalsPlugin enabled', () => {
    test('setting enabled marks the materials and the viewer dirty', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        let dirty = 0
        plugin.materialExtension.setDirty = () => dirty++
        plugin.enabled = false
        expect(dirty).toBe(1)
        plugin.enabled = true
        expect(dirty).toBe(2)
    })

    test('disable(key) stops drawing the decals, enable(key) brings them back', () => {
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture(), {rects: [{x: 0, y: 0, w: 1, h: 1}]})
        let dirty = 0
        plugin.materialExtension.setDirty = () => dirty++
        const material = new tp.PhysicalMaterial()
        const key = () => plugin.materialExtension.computeCacheKey!(material as any)
        expect(key()).toBe('1')
        plugin.disable('test')
        expect(dirty).toBe(1)
        expect(key()).toBe('0')
        plugin.enable('test')
        expect(dirty).toBe(2)
        expect(key()).toBe('1')
    })
})

describe('ScreenSpaceDecalsPlugin', () => {
    test('screen projectors: blend mode packed in params.w, settings kept by addProjector', () => {
        const out = {rows: [new tp.Vector4(), new tp.Vector4(), new tp.Vector4()], uv: new tp.Vector4(), params: new tp.Vector4()}
        tp.packProjectedDecal(new Matrix4(), {x: 0, y: 0, w: 1, h: 1}, true, {screen: true, blend: 'multiply'}, out)
        expect(out.params.w).toBe(1)
        tp.packProjectedDecal(new Matrix4(), {x: 0, y: 0, w: 1, h: 1}, true, {screen: true}, out)
        expect(out.params.w).toBe(0)
        const plugin = new tp.ProjectedDecalsPlugin()
        plugin.setAtlas(new tp.Texture())
        const p = plugin.addProjector(new Vector3(), new Vector3(0, 1, 0), {screen: true, blend: 'multiply', trackUndo: false})
        expect(p.userData.projectedDecal.screen).toBe(true)
        expect(p.userData.projectedDecal.blend).toBe('multiply')
        expect(plugin.addProjector(new Vector3(), new Vector3(0, 1, 0), {trackUndo: false}).userData.projectedDecal.screen).toBeUndefined()
    })

    test('the pass runs after the render and before the tone mapping, needs the render', () => {
        const pass = new tp.ScreenSpaceDecalsPass('screenSpaceDecals')
        expect(pass.after).toContain('render')
        expect(pass.before).toContain('screen')
        // no projector: nothing drawn and no swap, but still enabled (beforeRender runs only on enabled passes)
        let drawn = 0
        const renderer = {renderWithModes: (_: any, fn: () => void) => { drawn++; fn() }} as any
        pass.render(renderer, null, undefined)
        expect(pass.enabled).toBe(true)
        expect(pass.needsSwap).toBe(false)
        expect(drawn).toBe(0)
    })

    test('the camera matrix is taken when the pass draws (after the renders update it), not in beforeRender', () => {
        const pass = new tp.ScreenSpaceDecalsPass('screenSpaceDecals')
        const camera = new tp.PerspectiveCamera2()
        camera.updateMatrixWorld(true)
        pass.beforeRender(undefined as any, camera as any, undefined as any)
        camera.position.set(1, 2, 3) // moved by code, as the render's updateMatrixWorld does after beforeRender
        camera.updateMatrixWorld(true)
        pass.material.uniforms.decalCount.value = 1
        pass.render({renderWithModes: () => undefined} as any, null, undefined)
        expect(pass.material.uniforms.cameraMatrixWorld.value.elements[12]).toBe(1)
        expect(pass.material.uniforms.cameraMatrixWorld.value.elements[14]).toBe(3)
    })
})
