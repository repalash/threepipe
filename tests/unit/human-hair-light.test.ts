import {describe, expect, it} from 'vitest'
import {Bone, BoxGeometry, CylinderGeometry, Float32BufferAttribute, InstancedMesh, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PerspectiveCamera, Scene, Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, Vector3} from 'three'
import {createHairGeometry, hairShare} from '../../plugins/human/src'
import {meanColor} from '../../plugins/human/src/hair/HairPlugin'
import {ambientDirections, areaSamples, casterSphere, casterState, ViewTurns} from '../../plugins/webgi-plugins/src'

describe('createHairGeometry', () => {
    // two strands: 3 points and 2 points
    const g = createHairGeometry({
        points: new Float32Array([0, 0, 0, 0, 1, 0, 0, 2, 0, 5, 0, 0, 5, 1, 0]),
        counts: [3, 2], radius: [0.1, 0.2], pigment: [1.3, 0, 0.3, 0.5],
    })
    const {points, strands, order} = g.userData.__hair, lone = order[0] === 1 ? 0 : 1 // where the strand of 2 points is

    it('has one instance for each piece between two points, none between strands', () => {
        expect(g.instanceCount).toBe(3)
        // the strands are in a random order, the pieces of one strand stay together
        const a = Array.from(g.getAttribute('hairSegment').array), t = Array.from(g.getAttribute('uv').array)
        const pieces = [0, 1, 2].map(i => [a[2 * i], a[2 * i + 1], t[2 * i], t[2 * i + 1]])
        expect(pieces).toEqual(lone ? [[0, 0, 0, 0.5], [1, 0, 0.5, 1], [3, 1, 0, 1]] : [[0, 0, 0, 1], [2, 1, 0, 0.5], [3, 1, 0.5, 1]])
    })

    it('leaves the pieces to the shader when all strands have as many points, and keeps what belongs to a strand together', () => {
        const n = 500, row = 4, places = Float32Array.from({length: 3 * row * n}, (_, i) => i), radius = Float32Array.from({length: n}, (_, i) => i + 1)
        const even = createHairGeometry({points: places, counts: new Array(n).fill(row), radius, triangles: Uint32Array.from({length: n}, (_, i) => 10 * i)}), hair = even.userData.__hair
        expect(Array.from(even.getAttribute('hairSegment').array)).toEqual([-row, 0])
        expect(even.getAttribute('uv')).toBeUndefined()
        expect(even.instanceCount).toBe(n * (row - 1))
        expect(hair.row).toBe(row)
        expect([...hair.order].sort((a, b) => a - b)).toEqual(Array.from({length: n}, (_, i) => i))
        for (let at = 0; at < n; at++) {
            const i = hair.order[at]
            expect(hair.strands.image.data[4 * at]).toBe(i + 1)
            expect(hair.triangles[at]).toBe(10 * i)
            for (let j = 0; j < row; j++) expect(hair.points.image.data[4 * (row * at + j)]).toBe(3 * (row * i + j))
        }
    })

    it('marks the ends of a strand with a negative width, so it never bends towards the next strand', () => {
        const w = [0, 1, 2, 3, 4].map(i => points.image.data[4 * i + 3])
        expect(w.map(Math.sign)).toEqual(lone ? [-1, 1, -1, -1, -1] : [-1, -1, -1, 1, -1])
    })

    it('keeps the radius and the pigment of each strand', () => {
        expect(strands.image.data[lone ? 0 : 4]).toBeCloseTo(0.1)
        expect(strands.image.data[4 * lone]).toBeCloseTo(0.2)
        expect(Array.from(strands.image.data.slice(4 * lone + 1, 4 * lone + 3) as Float32Array).map(v => +v.toFixed(3))).toEqual([0.3, 0.5])
    })

    it('has bounds that hold all points', () => {
        expect(g.boundingSphere!.center.toArray()).toEqual([2.5, 1, 0])
        expect(g.boundingSphere!.radius).toBeCloseTo(Math.hypot(2.5, 1))
    })

    it('spreads the random number of the strands evenly: far away, only a share of them is drawn', () => {
        const n = 20000
        const many = createHairGeometry({points: new Float32Array(6 * n), counts: new Array(n).fill(2), radius: new Float32Array(n)})
        const bins = new Array(10).fill(0)
        for (let i = 0; i < n; i++) bins[Math.floor(many.userData.__hair.strands.image.data[4 * i + 3] % 1 * 10)]++ // the whole part is the tuft
        for (const b of bins) expect(Math.abs(b / n - 0.1)).toBeLessThan(0.01)
        // the first pieces are those of the strands with the lowest numbers, which the vertex shader keeps
        const {upTo} = many.userData.__hair, number = many.userData.__hair.strands.image.data
        expect(upTo[64]).toBe(n)
        for (const step of [8, 20, 63]) {
            for (let i = 0; i < n; i += 97) expect(number[4 * i + 3] % 1 <= step / 64).toBe(i < upTo[step])
        }
        // a sixth of them casts shadows, six times as wide
        expect(many.userData.__hair.shadowSegments).toBe(Math.ceil(n / 6))
        expect(many.userData.__hair.shadowWidth).toBeCloseTo(6, 2)
    })
})

it('draws all strands from near, and fewer from far away', () => {
    const mesh = new Mesh(new BoxGeometry(0.2, 0.2, 0.2)) as any, camera = new PerspectiveCamera(20) as any
    mesh.geometry.computeBoundingSphere()
    const at = (z: number) => {
        camera.position.z = z
        camera.updateMatrixWorld()
        return hairShare(mesh, camera, 1000, 4e-5, 0.5)
    }
    expect(at(0.3)).toBe(1)
    expect(at(1.5)).toBeGreaterThan(at(3))
    expect(at(100)).toBe(0.12)
    expect(hairShare(mesh, camera, 1000, 4e-5, 0)).toBe(1)
})

describe('samples of the area light shadows', () => {
    it('stay on the light, around its middle, and move from frame to frame', () => {
        for (const aspect of [0.3, 1, 4]) {
            const s = areaSamples(12, aspect, 1)
            expect(s.length).toBe(12)
            for (const [x, y] of s) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(1)
            const mean = [0, 1].map(k => s.reduce((t, v) => t + v[k], 0) / s.length)
            expect(Math.hypot(...mean)).toBeLessThan(0.35)
            expect(areaSamples(12, aspect, 2)).not.toEqual(s)
        }
    })

    it('cover the whole sphere for the ambient light', () => {
        const d = ambientDirections(16, 1)
        expect(d.length).toBe(16)
        for (const v of d) expect(v.length()).toBeCloseTo(1, 5)
        const mean = d.reduce((t, v) => t.add(v), d[0].clone().set(0, 0, 0)).divideScalar(16)
        expect(mean.length()).toBeLessThan(0.15)
    })

    it('fit around all instances of a caster, not only its geometry', () => {
        const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 2)
        mesh.setMatrixAt(0, new Matrix4().makeTranslation(-10, 0, 0))
        mesh.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0))
        expect(casterSphere(mesh as any).radius).toBeGreaterThan(10)
    })

    it('fit around the displacement of a caster, and of the largest of its instances', () => {
        const material = new MeshPhysicalMaterial({displacementMap: new Texture(), displacementScale: 0.5, displacementBias: -0.1}), g = new BoxGeometry(1, 1, 1), plain = new Mesh(g, new MeshPhysicalMaterial())
        const r = casterSphere(plain).radius
        expect(casterSphere(new Mesh(g, material)).radius).toBeCloseTo(r + 0.4)
        expect(casterSphere(plain).radius).toBeCloseTo(r) // the one of the geometry stays as it is
        const many = new InstancedMesh(g, material, 2)
        many.setMatrixAt(0, new Matrix4().makeScale(3, 3, 3))
        many.setMatrixAt(1, new Matrix4())
        expect(casterSphere(many).radius).toBeCloseTo(3 * r + 1.2)
    })

    it('fit around two meshes that share a geometry, each bound in its own way', () => {
        const g = new BoxGeometry(1, 1, 1), n = g.attributes.position.count
        g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(4 * n), 4))
        g.setAttribute('skinWeight', new Float32BufferAttribute(Float32Array.from({length: 4 * n}, (_, i) => i % 4 ? 0 : 1), 4))
        const meshes = [0, 10].map(x => {
            const mesh = new SkinnedMesh(g, new MeshBasicMaterial()), bone = new Bone()
            mesh.add(bone)
            mesh.position.x = x
            mesh.updateMatrixWorld(true)
            mesh.bind(new Skeleton([bone]))
            return mesh
        })
        for (const mesh of [...meshes, ...meshes]) {
            const sphere = casterSphere(mesh)
            expect(sphere.center.length()).toBeCloseTo(0)
            expect(sphere.radius).toBeCloseTo(Math.sqrt(0.75))
        }
    })

    it('fit around a skinned caster in its pose, with its morph targets', () => {
        const g = new CylinderGeometry(0.2, 0.2, 4, 12, 16), p = g.attributes.position, index: number[] = [], weight: number[] = []
        for (let i = 0; i < p.count; i++) {
            const w = Math.min(1, Math.max(0, p.getY(i) + 0.5))
            index.push(0, 1, 0, 0)
            weight.push(1 - w, w, 0, 0)
        }
        g.setAttribute('skinIndex', new Uint16BufferAttribute(index, 4))
        g.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4))
        g.morphAttributes.position = [new Float32BufferAttribute(Array.from({length: p.count}, () => [0, 0, 0.7]).flat(), 3)]
        g.morphTargetsRelative = true
        const mesh = new SkinnedMesh(g, new MeshBasicMaterial()), a = new Bone(), b = new Bone(), scene = new Scene()
        a.position.y = -2
        b.position.y = 2
        a.add(b)
        mesh.add(a)
        mesh.position.set(3, 0, 0)
        scene.add(mesh)
        mesh.bind(new Skeleton([a, b]))
        const v = new Vector3()
        const outside = () => {
            scene.updateMatrixWorld()
            const sphere = casterSphere(mesh as any)
            let worst = -Infinity
            for (let i = 0; i < p.count; i++) worst = Math.max(worst, mesh.getVertexPosition(i, v).distanceTo(sphere.center) - sphere.radius)
            return worst
        }
        expect(outside()).toBeLessThan(1e-6)
        b.rotation.z = 2
        b.scale.setScalar(3) // far out of the sphere at rest
        expect(outside()).toBeLessThan(1e-6)
        mesh.morphTargetInfluences![0] = 1
        expect(outside()).toBeLessThan(1e-6)
        mesh.position.y = 5
        expect(outside()).toBeLessThan(1e-6)
        expect(casterSphere(mesh as any).radius).toBeLessThan(12)
    })

    it('are drawn all or some after a change, then a few in each frame, each view with new points when its turn comes', () => {
        const t = new ViewTurns()
        expect([...t.start([3, 2])]).toEqual([0, 1, 2, 3, 4])
        expect(t.complete).toBe(true)
        expect([...t.next(2)]).toEqual([0, 1])
        expect([...t.next(2)]).toEqual([2, 3])
        expect([...t.next(2)]).toEqual([4, 0])
        expect([0, 1, 2, 3, 4].map(i => t.of(i))).toEqual([3, 2, 2, 2, 2])
        expect(t.next(99).size).toBe(5)
        // some at first: the groups fill up evenly before any view is drawn again
        expect([...t.start([6, 0, 4], [2, 2, 1])]).toEqual([0, 1, 6])
        expect(t.have).toEqual([2, 0, 1])
        expect([...t.next(3)]).toEqual([7, 2, 3])
        expect(t.have).toEqual([4, 0, 2])
        t.next(3)
        expect([...t.next(3)]).toHaveLength(1)
        expect(t.complete).toBe(true)
        expect(Array.from({length: 10}, (_, i) => t.of(i))).toEqual(new Array(10).fill(1))
        expect([...t.next(1)]).toEqual([0])
        // a light without shadows stays without views, also as the first one
        t.start([0, 3, 4], [0, 1, 1])
        expect([...t.next(3)].sort()).toEqual([1, 4, 5])
        t.next(9)
        expect(t.have).toEqual([0, 3, 4])
        expect(t.complete).toBe(true)
    })

    it('leave nothing of the shadows before, when no frames come to replace them', async() => {
        const {AreaLightShadowPlugin} = await import('../../plugins/webgi-plugins/src'), plugin = new AreaLightShadowPlugin() as any
        const weigh = (seen: number[], fresh: number[], whole?: number[]) => {
            const map = {seen}
            return [plugin._weigh(map, 2, {fresh, whole}).before, map.seen]
        }
        // two lights and the ambient light
        expect(weigh([50, 50, 0, 90], [12, 12, 16], [12, 12, 16])).toEqual([[24, 24, 0, 32], [36, 36, 0, 48]])
        plugin.accumulate = false
        expect(weigh([50, 50, 0, 90], [12, 12, 16], [12, 12, 16])).toEqual([[0, 0, 0, 0], [12, 12, 0, 16]])
        // the second part of the views of a frame adds to the first
        expect(weigh([32, 32, 0, 0], [0, 0, 16])).toEqual([[32, 32, 0, 0], [32, 32, 0, 16]])
    })

    it('are spread over the light also when there are only the first few of them', () => {
        for (const n of [1, 2, 7, 12, 16, 32]) expect(new Set(Array.from({length: n}, (_, i) => ViewTurns.Spread(i, n))).size).toBe(n)
        for (const aspect of [0.4, 1]) {
            const all = areaSamples(12, aspect, 3), few = [0, 1, 2, 3].map(i => all[ViewTurns.Spread(i, 12)])
            for (const k of [0, 1]) {
                expect(Math.abs(few.reduce((a, v) => a + v[k], 0) / 4)).toBeLessThan(0.4)
                expect(Math.max(...few.map(v => v[k])) - Math.min(...few.map(v => v[k]))).toBeGreaterThan(0.8)
            }
        }
    })

    it('are drawn again when a caster moves, bends or gets another shape, not when it stands still', () => {
        const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i])
        const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 2) as any
        const changed = (change: () => void) => {
            const before = casterState(mesh)
            change()
            return !same(before, casterState(mesh))
        }
        expect(changed(() => mesh.updateMatrixWorld())).toBe(false)
        expect(changed(() => {
            mesh.position.x = 1
            mesh.updateMatrixWorld()
        })).toBe(true)
        expect(changed(() => mesh.geometry.attributes.position.needsUpdate = true)).toBe(true)
        expect(changed(() => mesh.instanceMatrix.needsUpdate = true)).toBe(true)
        // another buffer with the same version, and an interleaved one, which has its version somewhere else
        expect(changed(() => mesh.geometry.setAttribute('uv', mesh.geometry.attributes.uv.clone()))).toBe(true)
        expect(changed(() => mesh.geometry.setIndex(mesh.geometry.index.clone()))).toBe(true)
        const buffer = new InterleavedBuffer(new Float32Array(48), 2)
        mesh.geometry.setAttribute('uv', new InterleavedBufferAttribute(buffer, 2, 0))
        changed(() => { /* the new buffer */ })
        expect(changed(() => buffer.needsUpdate = true)).toBe(true)
        // each instance with its own shape
        expect(changed(() => mesh.morphTexture = new Texture())).toBe(true)
        expect(changed(() => mesh.morphTexture.needsUpdate = true)).toBe(true)
        expect(changed(() => mesh.material.alphaTest = 0.5)).toBe(true)
        // hair compiles its visible material again when the camera starts and stops: its shadows come from another one
        expect(changed(() => mesh.material.needsUpdate = true)).toBe(true)
        mesh.userData.__areaShadowMaterial = new MeshBasicMaterial()
        changed(() => { /* the new material */ })
        expect(changed(() => mesh.material.needsUpdate = true)).toBe(false)
        expect(changed(() => mesh.userData.__areaShadowMaterial.needsUpdate = true)).toBe(true)
        delete mesh.userData.__areaShadowMaterial
        expect(changed(() => mesh.morphTargetInfluences = [0.5])).toBe(true)
        expect(changed(() => mesh.material.displacementScale = 0.1)).toBe(true)
        // a canvas or video that is a cutout
        mesh.material.alphaMap = new Texture()
        changed(() => { /* the new map */ })
        expect(changed(() => mesh.material.alphaMap.needsUpdate = true)).toBe(true)
        // the same picture at another place
        expect(changed(() => mesh.material.alphaMap.offset.x = 0.5)).toBe(true)
        expect(changed(() => mesh.material.alphaMap.repeat.set(2, 2))).toBe(true)
        expect(changed(() => mesh.material.alphaMap.rotation = 1)).toBe(true)
        expect(changed(() => mesh.material.alphaMap.channel = 1)).toBe(true)
        expect(changed(() => mesh.geometry.attributes.uv.needsUpdate = true)).toBe(true)
        mesh.material.displacementMap = new Texture()
        mesh.material.displacementMap.matrixAutoUpdate = false
        changed(() => { /* the new map */ })
        expect(changed(() => mesh.material.displacementMap.matrix.elements[6] = 0.2)).toBe(true)
        expect(changed(() => { /* nothing */ })).toBe(false)
        expect(changed(() => mesh.material.opacity = 0.4)).toBe(true)
        expect(changed(() => mesh.material.visible = false)).toBe(true)
        mesh.material = [new MeshBasicMaterial(), new MeshBasicMaterial()]
        expect(changed(() => mesh.material[1].visible = false)).toBe(true)
        expect(changed(() => mesh.geometry.groups[0].materialIndex = 1)).toBe(true)
    })
})

describe('meanColor', () => {
    it('is between that of white and dark strands, by their share, and warm for brown hair', () => {
        const of = (pigment: number[]) => meanColor(createHairGeometry({points: new Float32Array(3 * pigment.length), counts: new Array(pigment.length / 2).fill(2), radius: new Float32Array(pigment.length / 2), pigment}).userData.__hair)
        const white = of([0.05, 0]), dark = of([3, 0.15]), half = of([0.05, 0, 3, 0.15])
        expect(half.x).toBeCloseTo((white.x + dark.x) / 2, 5)
        expect(white.x).toBeGreaterThan(0.9)
        expect(dark.x).toBeLessThan(0.05)
        expect(dark.x).toBeGreaterThan(dark.z)
    })
})
