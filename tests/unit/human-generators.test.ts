import {describe, expect, it, vi} from 'vitest'
import {BufferAttribute, DataUtils, Float32BufferAttribute, Mesh, Sphere, SphereGeometry, Triangle, Vector3} from 'three'
import {AssetManager} from '../../src'
import {createIrisMaps, createScleraMap, eyeGLTFExtension, growHair, HairPlugin, IRIS_COLORS} from '../../plugins/human/src'

describe('growHair', () => {
    const sphere = new SphereGeometry(1, 48, 32) as any

    it('grows strands evenly on the surface, with the length asked for', () => {
        const s = growHair(sphere, {count: 4000, length: 0.2, lengthVariation: 0, points: 5, gravity: 0})
        expect(s.counts.length).toBe(4000)
        expect(s.points.length).toBe(4000 * 5 * 3)
        let up = 0
        const a = new Vector3(), b = new Vector3()
        for (let i = 0; i < 4000; i++) {
            const root = a.fromArray(s.points, 15 * i)
            expect(root.length()).toBeGreaterThan(0.98)
            expect(root.length()).toBeLessThanOrEqual(1.0001)
            if (root.y > 0) up++
            let length = 0
            for (let j = 1; j < 5; j++) length += a.fromArray(s.points, 15 * i + 3 * j).distanceTo(b.fromArray(s.points, 15 * i + 3 * j - 3))
            expect(length).toBeCloseTo(0.2, 4)
        }
        expect(Math.abs(up / 4000 - 0.5)).toBeLessThan(0.02)
    })

    it('grows only where it is told to, never into the mesh, and the same for the same seed', () => {
        const options = {count: 3000, length: 0.3, points: 6, gravity: 2, where: (p: Vector3) => p.y > 0.5 ? 1 : 0}
        const s = growHair(sphere, options as any), n = s.counts.length
        expect(Math.abs(n / 3000 - 0.25)).toBeLessThan(0.03) // the share of the sphere above y = 0.5
        const v = new Vector3()
        for (let i = 0; i < n; i++) {
            expect(s.points[18 * i + 1]).toBeGreaterThan(0.5)
            for (let j = 0; j < 6; j++) expect(v.fromArray(s.points, 18 * i + 3 * j).length()).toBeGreaterThan(0.98)
        }
        expect(growHair(sphere, options as any).points).toEqual(s.points)
        expect(growHair(sphere, {...options, seed: 2} as any).points).not.toEqual(s.points)
    })

    it('grows by a painted mask, and remembers the triangle of each strand', () => {
        const g = new SphereGeometry(1, 48, 32) as any, p = g.attributes.position
        g.setAttribute('hairline', new BufferAttribute(Float32Array.from({length: p.count}, (_, i) => p.getY(i) > 0 ? 1 : 0), 1))
        const s = growHair(g, {count: 3000, points: 4, mask: 'hairline'}), a = new Vector3(), root = new Vector3(), t = new Triangle()
        expect(Math.abs(s.counts.length / 3000 - 0.5)).toBeLessThan(0.05)
        for (let i = 0; i < s.counts.length; i++) {
            root.fromArray(s.points, 12 * i)
            expect(root.y).toBeGreaterThan(-0.15)
            const corners = [0, 1, 2].map(k => g.index.getX(3 * (s.triangles as any)[i] + k))
            t.setFromAttributeAndIndices(p, corners[0], corners[1], corners[2])
            expect(t.closestPointToPoint(root, a).distanceTo(root)).toBeLessThan(1e-6)
        }
        expect(() => growHair(g, {mask: 'nothing'})).toThrow('nothing')
    })

    it('lays combed hair on the skin, and long hair on spheres, not through them', () => {
        const g = new SphereGeometry(1, 64, 48) as any, v = new Vector3(), points = 14, comb = new Vector3(1, 0, 0)
        const far = (s: ReturnType<typeof growHair>) => Array.from({length: s.points.length / 3}, (_, i) => v.fromArray(s.points, 3 * i).length())
        const combed = far(growHair(g, {count: 400, points, length: 0.8, gravity: 0, comb, hug: 0.1}))
        expect(Math.min(...combed)).toBeGreaterThan(0.97)
        expect(Math.max(...combed)).toBeLessThan(1.16)
        const long = growHair(g, {count: 400, points: 30, length: 3, gravity: 3, lieOn: [new Sphere(new Vector3(), 1)], volume: 0.05})
        expect(Math.min(...far(long))).toBeGreaterThan(0.97)
        // it falls: the tips are lower than the roots
        const drop = Array.from({length: long.counts.length}, (_, i) => long.points[90 * i + 88] - long.points[90 * i + 1])
        expect(drop.filter(d => d < 0).length / drop.length).toBeGreaterThan(0.95)
        // wisps: tips are nearer to each other than without
        const spread = (clump: number) => {
            const s = growHair(g, {count: 2000, points: 6, length: 0.5, clump, clumps: 500}), tip = (i: number) => new Vector3().fromArray(s.points, 18 * i + 15), n = s.counts.length
            return Array.from({length: 200}, (_, i) => Math.min(...Array.from({length: n}, (__, j) => j === i ? 9 : tip(i).distanceTo(tip(j))))).reduce((a, b) => a + b, 0)
        }
        expect(spread(0.9)).toBeLessThan(0.85 * spread(0))
    })

    it('makes the share of white strands', () => {
        const s = growHair(sphere, {count: 5000, grey: 0.3, pigment: [2, 0.5]}), p = s.pigment as Float32Array
        let white = 0
        for (let i = 0; i < 5000; i++) if (p[2 * i] < 0.1) white++
        expect(Math.abs(white / 5000 - 0.3)).toBeLessThan(0.03)
    })
    it('begins with short and fine hair at the edge of where it grows', () => {
        const share = (p: {y: number}) => Math.min(1, Math.max(0, p.y * 3)) // none below the middle, all from a third on
        const s = growHair(sphere, {count: 20000, where: share, edge: 0.3, length: 0.1, lengthVariation: 0, curl: 0, gravity: 0, points: 4}), p = s.points as Float32Array, n = s.triangles.length
        const near = {length: 0, radius: 0, many: 0}, far = {length: 0, radius: 0, many: 0}
        for (let i = 0; i < n; i++) {
            const a = 12 * i, to = p[a + 1] < 0.08 ? near : p[a + 1] > 0.4 ? far : undefined
            if (!to) continue
            to.many++
            to.length += Math.hypot(p[a + 9] - p[a], p[a + 10] - p[a + 1], p[a + 11] - p[a + 2])
            to.radius += (s.radius as Float32Array)[i]
        }
        expect(far.length / far.many).toBeCloseTo(0.1, 2)
        expect(near.length / near.many).toBeLessThan(0.06)
        expect(near.radius / near.many).toBeLessThan(0.8 * far.radius / far.many)
    })
})

describe('hair that follows', () => {
    const renderer = () => ({
        render: vi.fn(), setRenderTarget: vi.fn(), getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
        xr: {enabled: false}, shadowMap: {autoUpdate: true}, autoClear: true,
    }) as any
    const face = () => {
        const g = new SphereGeometry(1, 16, 12)
        g.morphAttributes.position = [new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)]
        return new Mesh(g)
    }

    it('is worked out again only when the pose changes', () => {
        const mesh = face(), hair = HairPlugin.CreateHair(growHair(mesh.geometry, {count: 50, points: 4})), r = renderer()
        const follow = HairPlugin.Follow(hair, mesh)
        expect(hair.parent).toBe(mesh)
        expect(follow.update(r)).toBe(true)
        const drawn = r.render.mock.calls.length
        expect(drawn).toBeGreaterThan(0)
        mesh.position.x = 2 // the whole head: the hair is its child
        expect(follow.update(r)).toBe(false)
        expect(r.render.mock.calls.length).toBe(drawn)
        mesh.morphTargetInfluences![0] = 0.5
        expect(follow.update(r)).toBe(true)
        expect(follow.version).toBe(2)
        expect(r.autoClear && r.shadowMap.autoUpdate).toBe(true)
    })

    it('reads the moved points, and those at rest again when it ends', () => {
        const mesh = face(), hair = HairPlugin.CreateHair(growHair(mesh.geometry, {count: 50, points: 4})), data = hair.geometry.userData
        const rest = data.__hair.points
        const follow = HairPlugin.Follow(hair, mesh)
        expect(data.__hair.points).toBe(follow.target.texture)
        expect(data.__areaShadowPoints).toBe(follow.target.texture)
        HairPlugin.Unfollow(hair)
        expect(data.__hair.points).toBe(rest)
        expect(data.__areaShadowPoints).toBe(rest)
        const strands = {...growHair(mesh.geometry, {count: 5, points: 4}), triangles: undefined}
        expect(() => HairPlugin.Follow(HairPlugin.CreateHair(strands), mesh)).toThrow('triangles')
    })

    it('reads other vertices when the mesh gets them, and is gone with all that belongs to it', () => {
        const mesh = face(), hair = HairPlugin.CreateHair(growHair(mesh.geometry, {count: 50, points: 4})), r = renderer(), follow = HairPlugin.Follow(hair, mesh)
        follow.update(r)
        const other = mesh.geometry.attributes.position.clone()
        mesh.geometry.setAttribute('position', other)
        expect(follow.update(r)).toBe(true)
        expect((follow as any)._pose._proxy.geometry.attributes.position).toBe(other)
        const gone: string[] = []
        ;(hair.userData.__areaShadowGeometry as any).addEventListener('dispose', () => gone.push('geometry'))
        ;(hair.userData.__areaShadowMaterial as any).addEventListener('dispose', () => gone.push('material'))
        hair.geometry.dispose()
        ;(hair.material as any).dispose()
        expect(gone.sort()).toEqual(['geometry', 'material'])
    })

    it('shares the pose of a head between all the hair on it', () => {
        const mesh = face(), r = renderer(), make = () => HairPlugin.Follow(HairPlugin.CreateHair(growHair(mesh.geometry, {count: 50, points: 4})), mesh)
        const hair = make(), beard = make(), calls = () => r.render.mock.calls.length
        expect(hair.update(r)).toBe(true)
        const both = calls() // the vertices of the head, and the points of the hair
        expect(beard.update(r)).toBe(true)
        expect(calls() - both).toBe(both - 1)
        // hair that goes leaves the pose to the other
        hair.dispose()
        mesh.morphTargetInfluences![0] = 0.5
        expect(beard.update(r)).toBe(true)
        expect(beard.update(r)).toBe(false)
        beard.dispose()
        expect(make().update(r)).toBe(true)
    })

    it('can get another colour', () => {
        const hair = HairPlugin.CreateHair(growHair(new SphereGeometry(1), {count: 5, points: 4})), {strands, count, order} = hair.geometry.userData.__hair
        const radius = strands.image.data[0], version = strands.version
        HairPlugin.SetPigment(hair, i => [i, 0.5])
        for (let i = 0; i < count; i++) expect([...strands.image.data.slice(4 * i + 1, 4 * i + 3)]).toEqual([order[i], 0.5])
        expect(strands.image.data[0]).toBe(radius)
        expect(strands.version).toBeGreaterThan(version)
    })
})

describe('createIrisMaps', () => {
    const mean = (m: any) => {
        const d = m.irisMap.image.data as Uint8Array, s = [0, 0, 0]
        // the outer half, where the fibres have their own colour
        for (let i = d.length / 2; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k] * 8 / d.length
        return s
    }
    it('has the colour asked for, closes around the pupil, and has height in mm', () => {
        const blue = createIrisMaps({...IRIS_COLORS.blue, size: 512}), brown = createIrisMaps({...IRIS_COLORS.brown, size: 512})
        const [r, , b] = mean(blue), [r2, , b2] = mean(brown)
        expect(b).toBeGreaterThan(r)
        expect(r2).toBeGreaterThan(b2)
        const d = blue.irisMap.image.data as unknown as Uint8Array, W = 512, H = 128
        const step = (x1: number, x2: number) => {
            let s = 0
            for (let y = 0; y < H; y++) s += Math.abs(d[4 * (y * W + x1) + 1] - d[4 * (y * W + x2) + 1])
            return s / H
        }
        let inside = 0
        for (let x = 0; x < W - 1; x++) inside = Math.max(inside, step(x, x + 1))
        expect(step(W - 1, 0)).toBeLessThanOrEqual(inside * 1.2)
        const heights = Array.from(blue.irisHeightMap.image.data as unknown as Uint16Array, v => DataUtils.fromHalfFloat(v))
        expect(Math.min(...heights.slice(0, 60000))).toBeGreaterThan(-0.2)
        expect(Math.max(...heights.slice(0, 60000))).toBeLessThan(0.15)
    })
})

describe('createScleraMap', () => {
    const pixels = (o: any) => createScleraMap({size: 256, ...o}).image.data as Uint8Array
    /** How much less green than red there is on average: red veins and yellow */
    const red = (d: Uint8Array) => d.reduce((s, v, i) => s + (i % 4 === 0 ? v : i % 4 === 1 ? -v : 0), 0) / (d.length / 4)
    it('is the same for a seed, and another eye for another one', () => {
        expect(pixels({seed: 3})).toEqual(pixels({seed: 3}))
        expect(pixels({seed: 3})).not.toEqual(pixels({seed: 4}))
    })
    it('has more red with more veins, and none under the iris', () => {
        const none = red(pixels({veins: 0, yellow: 0})), some = red(pixels({veins: 1, yellow: 0})), many = red(pixels({veins: 3, yellow: 0}))
        expect(some).toBeGreaterThan(none + 1)
        expect(many).toBeGreaterThan(some + 1)
        const d = pixels({veins: 3, yellow: 0}), middle = 4 * (128 * 256 + 128)
        expect(d[middle] - d[middle + 1]).toBeLessThan(6)
    })
    it('is yellow beside the nose first', () => {
        const d = pixels({veins: 0, yellow: 1, nose: 1}), blue = (mm: number) => d[4 * (124 * 256 + Math.round((mm + 18) / 36 * 256)) + 2]
        expect(blue(9.6)).toBeLessThan(blue(-9.6) - 20)
    })
})

describe('saving', () => {
    it('gives the viewer to the import of a glTF extension', () => {
        const register = vi.fn(), load = vi.fn(), viewer = {}
        ;(AssetManager.prototype as any)._loaderCreate.call({viewer, gltfExtensions: [{name: 'x', import: load}]}, {loader: {isGLTFLoader2: true, register}})
        register.mock.calls[0][0]('parser')
        expect(load).toHaveBeenCalledWith('parser', viewer)
    })

    it('writes the settings of an eye, and reads them back', async() => {
        const def: any = {}, w: any = {extensionsUsed: {}}
        eyeGLTFExtension.export(w).writeMaterial({userData: {_eye: {pupil: 2.5, limbus: 0.2, irisColor: '#112233'}}}, def)
        expect(w.extensionsUsed.WEBGI_materials_eye).toBe(true)
        const params: any = {}
        await eyeGLTFExtension.import({json: {materials: [JSON.parse(JSON.stringify(def))]}} as any).extendMaterialParams(0, params)
        expect(params.userData._eye).toMatchObject({pupil: 2.5, limbus: 0.2, irisColor: '#112233', relief: 1})
    })

    it('makes the iris and the white of an eye again from their numbers', async() => {
        const def: any = {}, w: any = {extensionsUsed: {}}, sclera = {veins: 2, yellow: 0.4, seed: 5, size: 128}, iris = {seed: 3, size: 128}
        eyeGLTFExtension.export(w).writeMaterial({userData: {_eye: {sclera, iris, scleraMap: createScleraMap(sclera), ...createIrisMaps(iris)}}}, def)
        const saved = JSON.stringify(def), params: any = {}
        expect(saved.length).toBeLessThan(600)
        await eyeGLTFExtension.import({json: {materials: [JSON.parse(saved)]}} as any).extendMaterialParams(0, params)
        expect(params.userData._eye.scleraMap.image.data).toEqual(createScleraMap(sclera).image.data)
        expect(params.userData._eye.irisMap.image.width).toBe(128)
    })
})
