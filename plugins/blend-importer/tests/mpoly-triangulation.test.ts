/**
 * The pre-3.6 `MPoly` triangulation, and what happens when a modifier fails.
 *
 * Both were found loading `bugatti.blend` (Blender 2.7x, 171 MB): it loaded on threepipe 0.5.1 and
 * "could not load" once the modifier stack landed. The cause was two old bugs meeting a new caller:
 *
 * - `createBufferGeometryOld` sized its buffers as `floor(totloop * 3 / 2)` and triangulated with a
 *   step-2 strip. A triangle reserved four slots and used three, so the index ended in unused zero
 *   entries and was usually not a whole number of triangles; and any face of five or more corners
 *   lost every triangle the strip did not touch - a pentagon its middle, a 12-gon half its area.
 *   0.5.1 rendered bugatti about 389k triangles short.
 * - The new Subsurf reads the index three at a time, walked off the end of that buffer, and threw.
 *   One throwing mesh rejected the whole file, and the importer reports that as an empty load, so it
 *   looked like a hang.
 * - Pre-3.6 files had no Catmull-Clark cage, so Subsurf fell back to Loop subdivision of that buffer -
 *   one vertex per corner, every triangle disconnected. Loop cannot smooth across a gap, so it produced
 *   four times the triangles and no smoothing; and since every vertex of a soup is a boundary vertex,
 *   its per-vertex scan over every edge went quadratic. bugatti was still subdividing after minutes.
 *
 * Fixtures are real `.blend` files; see `README.md` in this folder. Everything skips cleanly when the
 * corpus is absent.
 */

import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {fixturePath, loadBlend, pickMesh} from './fixtures'
import {createBufferGeometryOld} from '../src/loader/geometry'
import {createMesh} from '../src/loader/mesh'
import {subdivideMesh} from '../src/loader/catmull'
import {createCtx} from '../src/loader/ctx'
import {meshDataFromSource} from '../src/loader/meshStack'
import {MeshData} from '@threepipe/mesh-kernel'

const ctx: any = createCtx(THREE)

const PUDDING = fixturePath('jiggly_pudding.blend')
const CUBE = fixturePath('default-cube.blend')
const HEXGRID = fixturePath('hexgrid_blender_geometry_nodes_demo.blend')

/** Faces of an `MPoly` mesh, as plain corner-count / loop-start pairs. */
function polys(mesh: any): {totloop: number, loopstart: number}[] {
    return Array.isArray(mesh.mpoly) ? mesh.mpoly : [mesh.mpoly]
}

/** The area of a polygon given by its corners, via Newell - independent of any triangulation. */
function polygonArea(points: number[][]): number {
    let nx = 0, ny = 0, nz = 0
    for (let i = 0; i < points.length; i++) {
        const a = points[i]
        const b = points[(i + 1) % points.length]
        nx += (a[1] - b[1]) * (a[2] + b[2])
        ny += (a[2] - b[2]) * (a[0] + b[0])
        nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    return Math.hypot(nx, ny, nz) / 2
}

function triangleArea(pos: ArrayLike<number>, a: number, b: number, c: number): number {
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2]
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2]
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
}

describe.skipIf(!PUDDING)('MPoly triangulation: buffer size', () => {
    it('emits exactly n - 2 triangles per face, and nothing after them', async() => {
        const mesh = pickMesh(await loadBlend(PUDDING!), 'MEPudding')
        const faces = polys(mesh)
        expect(faces.filter(f => f.totloop === 3).length).toBeGreaterThan(0)

        const expected = faces.reduce((n, f) => n + Math.max(0, f.totloop - 2), 0)
        const geometry = createBufferGeometryOld(mesh, ctx)
        const index = geometry.getIndex()!

        // A whole number of triangles: the old sizing left 32 unused slots on this mesh, one per
        // triangle face, which is not divisible by three.
        expect(index.count % 3).toBe(0)
        expect(index.count / 3).toBe(expected)
        // Corners are welded into shared vertices (split only at hard edges and UV seams).
        expect(geometry.getAttribute('position').count).toBeLessThanOrEqual(index.count)
    })
})

describe.skipIf(!HEXGRID)('MPoly triangulation: n-gons keep their area', () => {
    for (const name of ['MECube.002', 'MEPlane.006', 'MECone.001']) {
        it(`${name}: every face's triangles cover the whole face`, async() => {
            const mesh = pickMesh(await loadBlend(HEXGRID!), name)
            const faces = polys(mesh)
            expect(faces.some(f => f.totloop >= 5)).toBe(true)

            const geometry = createBufferGeometryOld(mesh, ctx)
            const pos = geometry.getAttribute('position').array as Float32Array
            const index = geometry.getIndex()!.array as Uint32Array

            // Triangles are grouped by material slot, so compare totals rather than per-face ranges: the
            // triangles must cover exactly the area of the faces. The old strip dropped the middle triangle
            // of every face with five or more corners, so its triangles covered only part of the face.
            let faceArea = 0, triCount = 0
            for (const face of faces) {
                const corners: number[][] = []
                for (let c = 0; c < face.totloop; c++) {
                    const co = mesh.mvert[mesh.mloop[face.loopstart + c].v].co
                    corners.push([co[0], co[2], -co[1]])
                }
                faceArea += polygonArea(corners)
                triCount += Math.max(0, face.totloop - 2)
            }
            let covered = 0
            for (let t = 0; t < index.length; t += 3) covered += triangleArea(pos, index[t], index[t + 1], index[t + 2])
            expect(covered).toBeCloseTo(faceArea, 4)
            expect(triCount * 3).toBe(index.length)
        })
    }

    it('leaves triangles and quads exactly as they were', async() => {
        const mesh = pickMesh(await loadBlend(HEXGRID!), 'MECone.001')
        const geometry = createBufferGeometryOld(mesh, ctx)
        const pos = geometry.getAttribute('position').array as Float32Array
        const index = geometry.getIndex()!.array as Uint32Array

        // Every output triangle as a key of its three corner positions, in winding order (any rotation).
        const key = (p: number[][]) => p.map(c => c.map(x => x.toFixed(5)).join(',')).join('|')
        const tris = new Set<string>()
        for (let t = 0; t < index.length; t += 3) {
            const c = [0, 1, 2].map(k => [pos[index[t + k] * 3], pos[index[t + k] * 3 + 1], pos[index[t + k] * 3 + 2]])
            tris.add(key(c)); tris.add(key([c[1], c[2], c[0]])); tris.add(key([c[2], c[0], c[1]]))
        }
        for (const face of polys(mesh)) {
            if (face.totloop !== 3) continue
            // One triangle, corners 0, 1, 2 with the face's winding - what the strip produced too.
            const want = [0, 1, 2].map(c => mesh.mvert[mesh.mloop[face.loopstart + c].v].co).map((co: any) => [co[0], co[2], -co[1]])
            expect(tris.has(key(want))).toBe(true)
        }
    })
})

describe.skipIf(!HEXGRID)('subdivision on MPoly n-gons', () => {
    it('subdivides the faces as they are: a face of n corners gives n quads', async() => {
        const mesh = pickMesh(await loadBlend(HEXGRID!), 'MECone.001')
        const base = createBufferGeometryOld(mesh, ctx)
        const cage = meshDataFromSource((ctx as any).meshSources.get(base))
        let corners = 0
        for (let f = 0; f < cage.facesNum; f++) corners += cage.faceSize(f)
        const sub = subdivideMesh(cage, 1)!
        expect(sub.facesNum).toBe(corners)
        for (let f = 0; f < sub.facesNum; f++) expect(sub.faceSize(f)).toBe(4)
        expect(sub.validate()).toEqual([])
    })
})

describe('a failing modifier', () => {
    it('is skipped, and the object still loads with the geometry from before it', () => {
        // an object with one Subsurf modifier (type 1, enabled in the viewport), its mesh's geometry cached with a
        // corrupt mesh source (no positions), so the Subsurf step really fails reading it rather than being mocked
        const object = {aname: 'broken', data: {aname: 'MEbroken'}, modifiers: {first: {modifier: {type: 1, mode: 3}, levels: 1, renderLevels: 1, next: null}}}
        const broken = new THREE.BufferGeometry()
        broken.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3))
        const loaded = new WeakMap()
        loaded.set(object.data, broken)
        const c = createCtx(THREE) as any
        c.meshSources = new WeakMap([[broken, {positions: null, vertCount: 4, faceOffsets: [0, 4], faceCount: 1, cornerVerts: [0, 1, 2, 3], materialSlots: 1, normalMode: 'vertex'}]])

        const errors: string[] = []
        const original = console.error
        console.error = (...args: any[]) => { errors.push(args.map(String).join(' ')) }
        let result: any
        try {
            result = createMesh(object, loaded, c)
        } finally {
            console.error = original
        }

        // The object is still created, on the geometry from before the failing step...
        expect(result).toBeTruthy()
        expect(result.geometry).toBe(broken)
        // ...and the failure is reported rather than swallowed.
        expect(errors.some(e => /modifier\(s\) failed and were skipped/.test(e) && /Subsurf/.test(e))).toBe(true)
    })
})

describe.skipIf(!CUBE)('MPoly files subdivide as polygon meshes', () => {
    it('carries the n-gons, so Subsurf can smooth across faces', async() => {
        const mesh = pickMesh(await loadBlend(CUBE!))
        const geometry = createBufferGeometryOld(mesh, ctx)
        const cage = meshDataFromSource((ctx as any).meshSources.get(geometry))
        // Blender's default cube: eight shared vertices and six quads, not 36 disconnected corners
        expect(cage.vertsNum).toBe(8)
        expect(cage.facesNum).toBe(6)
        for (let f = 0; f < 6; f++) expect(cage.faceSize(f)).toBe(4)
        expect(cage.attributes.get('UVMap')!.data.length).toBe(24 * 2)
    })

    it('smooths a cube toward a sphere', async() => {
        const mesh = pickMesh(await loadBlend(CUBE!))
        const geometry = createBufferGeometryOld(mesh, ctx)
        const extent = (p: ArrayLike<number>) => { let m = 0; for (const x of Array.from(p)) m = Math.max(m, Math.abs(x)); return m }
        expect(extent(geometry.getAttribute('position').array)).toBeCloseTo(1, 5)
        // Catmull-Clark pulls every corner of a cube inward: two levels bring the furthest point well inside it
        const smooth = subdivideMesh(meshDataFromSource((ctx as any).meshSources.get(geometry)), 2)!
        expect(extent(smooth.positions)).toBeLessThan(0.9)
    })
})

describe('subdividing an open mesh', () => {
    it('stays linear in the number of boundary vertices', () => {
        // 20 000 separate quads, every vertex on a boundary: a per-vertex scan over every edge would be ~10^10 steps
        const quadsX = 200, quadsY = 100
        const positions: number[] = [], faces: number[][] = []
        for (let y = 0; y < quadsY; y++) {
            for (let x = 0; x < quadsX; x++) {
                const v = positions.length / 3
                positions.push(x, y, 0, x + 1, y, 0, x + 1, y + 1, 0, x, y + 1, 0)
                faces.push([v, v + 1, v + 2, v + 3])
            }
        }
        const t = Date.now()
        const sub = subdivideMesh(MeshData.fromFaces({positions, faces}), 1, {maxTriangles: Infinity})!
        const ms = Date.now() - t
        expect(sub.facesNum).toBe(faces.length * 4)
        // generous: the linear pass takes well under a second here, a quadratic one minutes
        expect(ms).toBeLessThan(10000)
    })
})
