/**
 * Point clouds: points-only PLY files, XYZ and PCD come in as Points sized to the cloud, and PCD's up axis (Node).
 * Calls the importers' transform on what their three.js loaders return, without parsing files.
 */
import {beforeAll, describe, expect, it} from 'vitest'
import {BufferGeometry, Float32BufferAttribute, LoadingManager, Points, PointsMaterial} from 'three'

let tp: typeof import('threepipe')
let extra: typeof import('../../plugins/extra-importers/src')
beforeAll(async() => {
    tp = await import('threepipe') // core first, it has circular static-init dependencies
    extra = await import('../../plugins/extra-importers/src')
}, 60_000)

// n x n points spread over a square of the given side, in the XY plane
function grid(n: number, side: number) {
    const positions: number[] = []
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) positions.push(i / (n - 1) * side, j / (n - 1) * side, 0)
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3))
}

const loaderOf = (plugin: any) => plugin._importer.ctor({loadingManager: new LoadingManager()})

// n points along X, `step` apart
function line(n: number, step: number) {
    const positions: number[] = []
    for (let i = 0; i < n; i++) positions.push(i * step, 0, 0)
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3))
}

describe('estimatePointSize', () => {
    it('is the spacing of the points', () => {
        expect(tp.estimatePointSize(grid(101, 1))).toBeCloseTo(0.01, 5)
        // the same cloud 1000 times bigger gets 1000 times bigger points
        expect(tp.estimatePointSize(grid(101, 1000))).toBeCloseTo(10, 2)
    })
    it('works for a cloud along a line, not only a surface', () => {
        expect(tp.estimatePointSize(line(200, 0.1))).toBeCloseTo(0.1, 5)
    })
    it('skips repeated points', () => {
        const g = grid(21, 1)
        const p = Array.from(g.getAttribute('position').array as Float32Array)
        g.setAttribute('position', new Float32BufferAttribute([...p, ...p], 3)) // every point twice
        expect(tp.estimatePointSize(g)).toBeCloseTo(0.05, 5)
    })
    it('falls back to 1 without two distinct points', () => {
        expect(tp.estimatePointSize(new BufferGeometry())).toBe(1)
        expect(tp.estimatePointSize(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([1, 2, 3], 3)))).toBe(1)
        expect(tp.estimatePointSize(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([1, 2, 3, 1, 2, 3], 3)))).toBe(1)
    })
})

describe('PLY', () => {
    it('a file without faces is a point cloud, sized to it', () => {
        const res = loaderOf(new tp.PLYLoadPlugin()).transform(grid(11, 2), {})
        expect(res).toBeInstanceOf(Points)
        expect((res.material as PointsMaterial).size).toBeCloseTo(0.2, 5)
    })
    it('pointSize sets the size', () => {
        const res = loaderOf(new tp.PLYLoadPlugin()).transform(grid(11, 2), {pointSize: 0.5})
        expect((res.material as PointsMaterial).size).toBe(0.5)
    })
    it('parsed: a file with faces is a mesh, also when PLYLoader drops the index (per face texture coordinates)', () => {
        const loader = loaderOf(new tp.PLYLoadPlugin())
        const withFaceUvs = ['ply', 'format ascii 1.0', 'element vertex 3', 'property float x', 'property float y', 'property float z',
            'element face 1', 'property list uchar int vertex_indices', 'property list uchar float texcoord', 'end_header',
            '0 0 0', '1 0 0', '0 1 0', '3 0 1 2 6 0 0 1 0 0 1', ''].join('\n')
        const geometry = loader.parse(withFaceUvs)
        expect(geometry.index).toBeNull() // toNonIndexed
        expect(loader.transform(geometry, {}).isMesh).toBe(true)
        const pointsOnly = ['ply', 'format ascii 1.0', 'element vertex 3', 'property float x', 'property float y', 'property float z',
            'end_header', '0 0 0', '1 0 0', '0 1 0', ''].join('\n')
        expect(loader.transform(loader.parse(pointsOnly), {})).toBeInstanceOf(Points)
    })
    it('a file with faces is still a mesh', () => {
        const geometry = grid(2, 1).setIndex([0, 1, 2, 2, 1, 3])
        const res = loaderOf(new tp.PLYLoadPlugin()).transform(geometry, {})
        expect(res.isMesh).toBe(true)
        expect(res.geometry.getAttribute('normal')).toBeTruthy()
    })
})

describe('XYZ', () => {
    it('sizes the points to the cloud, or to pointSize', () => {
        const auto = loaderOf(new extra.XYZLoadPlugin()).transform(grid(11, 2), {})
        expect(auto).toBeInstanceOf(Points)
        expect(auto.material.size).toBeCloseTo(0.2, 5)
        expect(auto.geometry.getAttribute('normal')).toBeUndefined() // no made-up normals for points
        expect(loaderOf(new extra.XYZLoadPlugin()).transform(grid(11, 2), {pointSize: 0.25}).material.size).toBe(0.25)
    })
})

describe('PCD', () => {
    // a point on +Y and one on +Z, to see where they go
    const markers = () => new Points(
        new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 1, 0, 0, 0, 1], 3)),
        new PointsMaterial({size: 0.005}), // as PCDLoader makes it
    )
    const transformed = (options: any) => {
        const res = loaderOf(new extra.PCDLoadPlugin()).transform(markers(), options)
        return {p: Array.from(res.geometry.getAttribute('position').array as Float32Array).map(v => Math.round(v * 1e6) / 1e6 + 0), size: res.material.size}
    }
    it('default: PCL camera frame (Y down) is turned upright', () => {
        expect(transformed({}).p).toEqual([0, -1, 0, 0, 0, -1])
    })
    it('pcdUpAxis z: Z up becomes Y up', () => {
        expect(transformed({pcdUpAxis: 'z'}).p).toEqual([0, 0, -1, 0, 1, 0])
    })
    it('pcdUpAxis y: left as it is', () => {
        expect(transformed({pcdUpAxis: 'y'}).p).toEqual([0, 1, 0, 0, 0, 1])
    })
    it('sizes the points to the cloud, or to pointSize', () => {
        expect(transformed({}).size).toBeCloseTo(Math.SQRT2, 5) // the two points are sqrt(2) apart
        expect(transformed({pointSize: 0.3}).size).toBe(0.3)
    })
})

describe('autoScale keeps the look of a point cloud', () => {
    it('scales points sized in world units with the object, once per material, and undo restores them', () => {
        const root = new tp.Object3D2()
        const material = new PointsMaterial({size: 0.5})
        root.add(new Points(grid(21, 20), material), new Points(grid(21, 20), material)) // two clouds sharing a material
        const pixels = new PointsMaterial({size: 3, sizeAttenuation: false}) // sized on screen: not touched
        root.add(new Points(grid(5, 20), pixels))
        root.autoScale!(1)
        const s = root.scale.x
        expect(s).toBeLessThan(0.2)
        expect(material.size).toBeCloseTo(0.5 * s, 6)
        expect(pixels.size).toBe(3)
        root.autoScale!(1, undefined, true, true)
        expect(material.size).toBeCloseTo(0.5, 6)
    })
})

describe('autoScale and a points material shared outside the object', () => {
    it('copies the material for the scaled object, the other object keeps its size', () => {
        const scene = new tp.Object3D2()
        const material = new PointsMaterial({size: 0.5})
        const scaled = new tp.Object3D2()
        scaled.add(new Points(grid(21, 20), material))
        const other = new Points(grid(21, 20), material) // as after duplicateObject
        scene.add(scaled, other)
        scaled.autoScale!(1)
        const copy = (scaled.children[0] as Points).material as PointsMaterial
        expect(copy).not.toBe(material)
        expect(copy.size).toBeCloseTo(0.5 * scaled.scale.x, 6)
        expect(material.size).toBe(0.5)
        expect(other.material).toBe(material)
    })
})
