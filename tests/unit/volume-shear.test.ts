import {describe, expect, test} from 'vitest'
import {Matrix3, Matrix4, Raycaster, Vector3} from 'three'
import {VolumeData} from '../../plugins/volume/src/VolumeData'
import {gridShear, VolumeObject} from '../../plugins/volume/src/VolumeObject'
import {opacityParamsKey} from '../../plugins/volume/src/derived/opacityParams'

// a direction matrix from its i, j, k columns
const axes = (i: number[], j: number[], k: number[]) => new Matrix3().set(i[0], j[0], k[0], i[1], j[1], k[1], i[2], j[2], k[2])
const close = (m: Matrix3, rows: number[][]) => {
    const e = m.elements // column major
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) expect(e[c * 3 + r]).toBeCloseTo(rows[r][c], 6)
}
const r = Math.SQRT1_2

describe('slanted boxes (gantry tilt, sheared affines)', () => {
    test('a square grid has no shear: axis aligned, rotated, oblique or mirrored', () => {
        const rot = new Matrix3().setFromMatrix4(new Matrix4().makeRotationAxis(new Vector3(1, 2, 3).normalize(), 0.7))
        for (const d of [new Matrix3(), axes([-1, 0, 0], [0, 1, 0], [0, 0, 1]), axes([0, 0, 1], [1, 0, 0], [0, 1, 0]), rot]) {
            expect(gridShear(d, d).elements).toEqual(new Matrix3().elements)
        }
        // no direction: none
        expect(gridShear(undefined, undefined).elements).toEqual(new Matrix3().elements)
    })

    test('a tilted stack: the slices step along their tilt', () => {
        // k at 45 degrees between the slice normal (z) and the rows (x), as positions advancing by (1, 0, 1)
        close(gridShear(axes([1, 0, 0], [0, 1, 0], [r, 0, r]), axes([1, 0, 0], [0, 1, 0], [r, 0, r])), [[1, 0, r], [0, 1, 0], [0, 0, r]])
        // mirrored (a left-handed grid): the object's x is the voxel i axis, the tilt is seen from that side
        close(gridShear(axes([-1, 0, 0], [0, 1, 0], [r, 0, r]), axes([-1, 0, 0], [0, 1, 0], [r, 0, r])), [[1, 0, -r], [0, 1, 0], [0, 0, r]])
    })

    test('the box of a tilted stack puts each slice where the file says, and is picked on its slanted faces', () => {
        // 4 x 4 x 4 voxels of 1 mm, slices 1.414 mm apart along (1, 0, 1): each slice moves 1 mm along x and z
        const d = new VolumeData({data: new Uint8Array(64), size: [4, 4, 4], spacing: [1, 1, Math.SQRT2], units: 'm'})
        d.direction = axes([1, 0, 0], [0, 1, 0], [r, 0, r])
        const o = new VolumeObject(d, {orientation: 'data'})
        close(o.boxShear, [[1, 0, r], [0, 1, 0], [0, 0, r]])
        const p = (o.geometry as any).parameters
        expect([p.width, p.height, p.depth].map((v: number) => +v.toFixed(6))).toEqual([4, 4, +(4 * Math.SQRT2).toFixed(6)])
        // the corners of the box: the top face is moved by 4 along x, the box is 4 deep
        const bb = o.geometry.boundingBox!
        expect([bb.min.x, bb.max.x, bb.min.z, bb.max.z].map(v => +v.toFixed(6))).toEqual([-4, 4, -2, 2])
        // the material sees the same shear
        expect((o.material as any)._boxShear(o)).toBe(o.boxShear)
        // the slanted faces are x - z = -2 and 2, between z = -2 and 2: rays down -z inside the bounding box
        o.updateMatrixWorld(true)
        const hits = (origin: Vector3) => {
            const rc = new Raycaster(origin, new Vector3(0, 0, -1))
            const out: any[] = []
            o.raycast(rc, out)
            return out
        }
        // at x = -3.5 the box spans z from -2 to -1.5, at 3.5 from 1.5 to 2; at -4.5 nothing (the bounding box has it)
        expect(hits(new Vector3(-3.5, 0, 10)).length).toBe(1)
        expect(hits(new Vector3(-3.5, 0, 10))[0].point.z).toBeCloseTo(-1.5, 5)
        expect(hits(new Vector3(3.5, 0, 10))[0].point.z).toBeCloseTo(2, 5)
        expect(hits(new Vector3(-4.5, 0, 10)).length).toBe(0)
        o.dispose()
    })

    test('the lighting fields of a slanted box have their own key', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const o = new VolumeObject(d)
        const m = o.material
        const square = (m as any)._derived._opacityParams(d, o)
        expect(square.shear).toBeUndefined()
        d.direction = axes([1, 0, 0], [0, 1, 0], [r, 0, r])
        o.refreshBox()
        const slanted = (m as any)._derived._opacityParams(d, o)
        expect(slanted.shear).toHaveLength(9)
        expect(opacityParamsKey(slanted)).not.toBe(opacityParamsKey(square))
        o.dispose()
    })
})

describe('slanted boxes in the scene', () => {
    // texture coordinate -> world, as the march maps it: matrixWorld * boxShear * ((uvw - 0.5) * size)
    const world = (o: VolumeObject, uvw: Vector3) => {
        const p = (o.geometry as any).parameters
        return uvw.clone().subScalar(0.5).multiply(new Vector3(p.width, p.height, p.depth)).applyMatrix3(o.boxShear).applyMatrix4(o.matrixWorld)
    }
    const rasToScene = new Matrix3().set(-1, 0, 0, 0, 0, 1, 0, 1, 0)

    for (const [name, i, j, k] of [
        ['a tilted gantry', [1, 0, 0], [0, 1, 0], [0, -0.3, 1]],
        ['a mirrored, oblique and sheared grid', [0, -1, 0.1], [0.9, 0, 0.2], [0.5, 0.4, 0.8]],
    ] as [string, number[], number[], number[]][]) {
        test(`every voxel is where its file says, standing (anatomical): ${name}`, () => {
            const n = (v: number[]) => new Vector3(...v).normalize().toArray()
            const d = new VolumeData({data: new Uint8Array(4 * 5 * 6), size: [4, 5, 6], spacing: [0.7, 1.1, 2.5], units: 'm'})
            d.direction = axes(n(i), n(j), n(k))
            d.origin = [3, -2, 5]
            const o = new VolumeObject(d, {unitScale: 1})
            o.updateMatrixWorld(true)
            const patient = d.patientMatrix!
            const base = new Vector3(0.1, 0.2, 0.3)
            for (const uvw of [new Vector3(0.9, 0.2, 0.3), new Vector3(0.1, 0.8, 0.3), new Vector3(0.1, 0.2, 0.95), new Vector3(0.7, 0.6, 0.05)]) {
                // a difference: the box is centred on the object, the patient space has the origin
                const expected = uvw.clone().applyMatrix4(patient).sub(base.clone().applyMatrix4(patient)).applyMatrix3(rasToScene)
                const got = world(o, uvw).sub(world(o, base))
                expect(got.distanceTo(expected)).toBeLessThan(1e-9)
            }
            o.dispose()
        })
    }
})

describe('review fixes (#367)', () => {
    test('a box slanted by a reflection keeps its faces outward', () => {
        const a = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'a', units: 'm'})
        a.direction = new Matrix3()
        const b = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'b', units: 'm'})
        b.direction = axes([-1, 0, 0], [0, 1, 0], [0, 0.3, 1].map(v => v / Math.hypot(0.3, 1)))
        const o = new VolumeObject([a, b])
        o.material.sourceField = 'b'
        o.refreshBox() // as the viewer does for the volumes using the material (appliedMeshes)
        expect(o.boxShear.determinant()).toBeLessThan(0)
        const pos = o.geometry.getAttribute('position'), index = o.geometry.index!
        const v = (i: number) => new Vector3().fromBufferAttribute(pos, index.getX(i))
        for (let i = 0; i < index.count; i += 3) {
            const p0 = v(i), p1 = v(i + 1), p2 = v(i + 2)
            const n = p1.clone().sub(p0).cross(p2.clone().sub(p0))
            const centroid = p0.clone().add(p1).add(p2).divideScalar(3)
            expect(n.dot(centroid)).toBeGreaterThan(0) // the box is centred on the origin
        }
        o.dispose()
    })
})

describe('review fixes (#367, eighth pass)', () => {
    test('a field shown after the orientation is drawn where its file says, in the frame the object was turned by', () => {
        const rasToScene = new Matrix3().set(-1, 0, 0, 0, 0, 1, 0, 1, 0)
        const mk = (name: string, i: number[], j: number[], k: number[]) => {
            const d = new VolumeData({data: new Uint8Array(4 * 5 * 6), size: [4, 5, 6], spacing: [0.7, 1.1, 2.5], name, units: 'm'})
            d.direction = axes(i, j, k)
            d.origin = [1, 2, 3]
            return d
        }
        const a = mk('a', [1, 0, 0], [0, 1, 0], [0, 0, 1])
        const b = mk('b', [0, 1, 0], [-1, 0, 0], [0, r, r]) // turned, and tilted
        const o = new VolumeObject([a, b], {unitScale: 1}) // turned by a
        o.material.sourceField = 'b'
        o.refreshBox() // as the viewer does for the volumes using the material
        o.updateMatrixWorld(true)
        const world = (uvw: Vector3) => {
            const p = (o.geometry as any).parameters
            return uvw.clone().subScalar(0.5).multiply(new Vector3(p.width, p.height, p.depth)).applyMatrix3(o.boxShear).applyMatrix4(o.matrixWorld)
        }
        const patient = b.patientMatrix!
        const base = new Vector3(0.1, 0.2, 0.3)
        const check = () => {
            o.updateMatrixWorld(true)
            for (const uvw of [new Vector3(0.9, 0.2, 0.3), new Vector3(0.1, 0.8, 0.3), new Vector3(0.1, 0.2, 0.95)]) {
                const expected = uvw.clone().applyMatrix4(patient).sub(base.clone().applyMatrix4(patient)).applyMatrix3(rasToScene)
                expect(world(uvw).sub(world(base)).distanceTo(expected)).toBeLessThan(1e-9)
            }
        }
        check()
        // turned again while b is shown: by b now (its frame), still where its file says
        o.applyOrientation()
        check()
        o.dispose()
    })
})

describe('review fixes (#367, ninth pass)', () => {
    test('a clone keeps the frame the source was turned by, and draws the field where its file says', () => {
        const mk = (name: string, i: number[], j: number[], k: number[]) => {
            const d = new VolumeData({data: new Uint8Array(4 * 5 * 6), size: [4, 5, 6], spacing: [0.7, 1.1, 2.5], name, units: 'm'})
            d.direction = axes(i, j, k)
            return d
        }
        const a = mk('a', [1, 0, 0], [0, 1, 0], [0, 0, 1])
        const b = mk('b', [0, 1, 0], [-1, 0, 0], [0, r, r])
        const o = new VolumeObject([a, b], {unitScale: 1}) // turned by a
        o.material.sourceField = 'b'
        o.refreshBox()
        expect(o.boxShear.equals(new Matrix3())).toBe(false)
        const c = o.clone()
        c.refreshBox() // as the viewer does
        expect(c.boxShear.toArray()).toEqual(o.boxShear.toArray())
        expect(c.quaternion.toArray()).toEqual(o.quaternion.toArray())
        const box = (x: VolumeObject) => {
            const p = (x.geometry as any).parameters
            return new Vector3(0.4, 0.5, 0.5).multiply(new Vector3(p.width, p.height, p.depth)).applyMatrix3(x.boxShear)
        }
        expect(box(c).distanceTo(box(o))).toBeLessThan(1e-12)
        c.dispose()
        o.dispose()
    })
})

describe('review fixes (#367, tenth pass)', () => {
    test('a saved volume keeps the frame it was turned by: a field shown later is slanted the same after loading', async() => {
        const {VOLUME_GLTF_EXTENSION, volumeGLTFExtension} = await import('../../plugins/volume/src/gltf')
        const mk = (name: string, i: number[], j: number[], k: number[]) => {
            const d = new VolumeData({data: new Uint8Array(4 * 5 * 6), size: [4, 5, 6], spacing: [0.7, 1.1, 2.5], name, units: 'm'})
            d.direction = axes(i, j, k)
            d.filePath = `https://example.com/${name}.nii`
            return d
        }
        const a = mk('a', [1, 0, 0], [0, 1, 0], [0, 0, 1])
        const b = mk('b', [0, 1, 0], [-1, 0, 0], [0, r, r])
        const o = new VolumeObject([a, b], {unitScale: 1}) // turned by a
        o.activeField = 'b' // shown without turning again
        expect(o.boxShear.equals(new Matrix3())).toBe(false)
        const nodeDef: any = {}
        volumeGLTFExtension.export({extensionsUsed: {}} as any).writeNode(o as any, nodeDef)
        o.updateMatrix()
        // loaded again: the active field's file, then the saved node's settings and transform
        const b2 = mk('b', [0, 1, 0], [-1, 0, 0], [0, r, r])
        const loaded = new VolumeObject(b2, {unitScale: 1})
        const saved = new VolumeObject()
        saved.matrix.copy(o.matrix)
        saved.userData.__volumeSettings = JSON.parse(JSON.stringify(nodeDef.extensions[VOLUME_GLTF_EXTENSION]))
        loaded._copyFromEmbedded(saved as any)
        expect(loaded.boxShear.toArray().map(v => +v.toFixed(12))).toEqual(o.boxShear.toArray().map(v => +v.toFixed(12)))
        expect(loaded.quaternion.angleTo(o.quaternion)).toBeLessThan(1e-9)
        for (const x of [o, loaded, saved]) x.dispose()
    })
})
