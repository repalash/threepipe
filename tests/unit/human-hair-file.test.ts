import {describe, expect, it} from 'vitest'
import {BufferAttribute, BufferGeometry, Matrix4, Mesh, PlaneGeometry, Vector3} from 'three'
import {growHair, HairPlugin, type HairStrands, packHair, unpackHair} from '../../plugins/human/src'
import {moveStrands} from '../../plugins/human/src/hair/strandsOf'

const near = (a: ArrayLike<number>, b: ArrayLike<number>, by: number) => {
    expect(a.length).toBe(b.length)
    let most = 0
    for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]))
    expect(most).toBeLessThanOrEqual(by)
}
const field = () => growHair(new PlaneGeometry(0.2, 0.2, 20, 20), {count: 3000, length: 0.03, points: 8, curl: 0.1, pigment: [1.3, 0.1], grey: 0.3, comb: new Vector3(1, 0, 0)})

describe('packHair', () => {
    it('gives back the strands, with errors far below what is seen', () => {
        const strands = field(), {info, bytes} = packHair(strands), back = unpackHair(info, bytes)
        expect(info).toMatchObject({strands: strands.counts.length, points: 8, pigment: true, triangles: true})
        // half a step, and the root to 1/65535 of the size
        near(back.points, strands.points, info.step / 2 + 0.3 / 65535)
        expect(info.step).toBeLessThan(1e-4)
        expect(Array.from(back.counts)).toEqual(Array.from(strands.counts))
        expect(Array.from(back.triangles!)).toEqual(Array.from(strands.triangles!))
        near(back.radius, strands.radius, info.radiusSize / 255)
        near(back.taper ?? [], strands.taper ?? [], 1 / 255)
        for (let i = 0; i < strands.counts.length; i++) {
            const [eu, pheo] = [strands.pigment![2 * i], strands.pigment![2 * i + 1]]
            expect(Math.abs(back.pigment![2 * i] - eu)).toBeLessThan(0.02 + 0.02 * eu)
            expect(Math.sign(back.pigment![2 * i + 1])).toBe(Math.abs(pheo) < 5e-5 ? Math.sign(back.pigment![2 * i + 1]) : Math.sign(pheo))
        }
        // floats need 12 bytes for a point
        expect(bytes.length).toBeLessThan(strands.points.byteLength * 0.75)
    })

    it('keeps strands of any length, in any order of triangles', () => {
        const strands: HairStrands = {
            points: new Float32Array([0, 0, 0, 0, 1, 0, 0, 2, 0.5, 5, 0, 0, 5, 1, 0, -3, 1, 1, -3, 1, 2, -3, 1, 3, -3, 9, 4]), counts: [3, 2, 4],
            radius: [0.1, 0.2, 0.15], pigment: [1.3, 0, 0.3, -0.5, 8, 2], triangles: [70000, 3, 4000000], taper: [1, 0.5, 0, 1, 0.2, 1, 0.8, 0.6, 0.1],
        }
        const {info, bytes} = packHair(strands), back = unpackHair(info, bytes)
        expect(info.points).toBe(0)
        expect(info.taper).toBe('point')
        expect(Array.from(back.counts)).toEqual([3, 2, 4])
        expect(Array.from(back.triangles!)).toEqual([70000, 3, 4000000])
        near(back.points, strands.points, info.step / 2 + 9 / 65535)
        near(back.taper!, strands.taper!, 1 / 500)
        near(back.pigment!, strands.pigment!, 0.05)
    })

    it('says when the bytes belong to something else', () => {
        const {info, bytes} = packHair(field())
        expect(() => unpackHair(info, bytes.subarray(1))).toThrow(/description/)
        expect(() => unpackHair({...info, version: 2 as any}, bytes)).toThrow(/newer version/)
    })

    it('works for no hair at all', () => {
        const {info, bytes} = packHair({points: new Float32Array(), counts: [], radius: []})
        expect(unpackHair(info, bytes).counts.length).toBe(0)
    })
})

describe('HairPlugin.GetStrands', () => {
    it('gives back what the hair was made from, in the same order', () => {
        const strands = field(), back = HairPlugin.GetStrands(HairPlugin.CreateHair(strands))
        expect(back.points).toEqual(strands.points)
        near(back.radius, strands.radius, 0)
        expect(Array.from(back.triangles!)).toEqual(Array.from(strands.triangles!))
        expect(back.pigment).toEqual(Float32Array.from(strands.pigment!))
    })

    it('moves strands with their triangle to another shape', () => {
        const g = new PlaneGeometry(0.2, 0.2, 20, 20), strands = growHair(g, {count: 200, length: 0.03, points: 4}), before = strands.points.slice()
        const m = new Matrix4().makeRotationFromEuler(new (class { isEuler = true; x = 0.3; y = 1; z = -2; order = 'XYZ' })() as any).setPosition(1, 2, 3)
        const moved = new BufferGeometry().copy(g).applyMatrix4(m)
        moveStrands(strands, new Mesh(moved), g.attributes.position as BufferAttribute)
        const v = new Vector3(), want = new Float32Array(before.length)
        for (let i = 0; i < before.length; i += 3) v.fromArray(before, i).applyMatrix4(m).toArray(want, i)
        near(strands.points, want, 1e-6)
    })

    it('moves them too when the positions of the followed mesh were changed in place', () => {
        const g = new PlaneGeometry(0.2, 0.2, 4, 4), strands = growHair(g, {count: 50, length: 0.03, points: 4}), hair = HairPlugin.CreateHair(strands), mesh = new Mesh(g)
        HairPlugin.Follow(hair, mesh)
        const p = g.attributes.position as BufferAttribute
        for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 0.5)
        p.needsUpdate = true
        near(HairPlugin.GetStrands(hair).points, strands.points.map((v, i) => i % 3 ? v : v + 0.5), 1e-6)
        // other hair, made for the mesh as it is now, does not move
        const later = growHair(g, {count: 50, length: 0.03, points: 4}), more = HairPlugin.CreateHair(later)
        HairPlugin.Follow(more, mesh)
        near(HairPlugin.GetStrands(more).points, later.points, 1e-6)
    })
})

describe('HairFollow', () => {
    // counts what is drawn: the shaders need a GPU
    const renderer = () => {
        const r = {draws: 0, target: null as any, autoClear: true, xr: {enabled: false}, shadowMap: {autoUpdate: true}, getRenderTarget: () => r.target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget: (t: any) => { r.target = t }, render: () => { r.draws++ }}
        return r
    }
    const setup = (g: BufferGeometry) => {
        const mesh = new Mesh(g), hair = HairPlugin.CreateHair(growHair(g, {count: 50, length: 0.03, points: 4})), follow = HairPlugin.Follow(hair, mesh), r = renderer()
        const update = () => follow.update(r as any, hair.geometry.boundingSphere), holds = (x: number) => hair.geometry.boundingSphere!.containsPoint(new Vector3(x, 0, 0) as any)
        return {mesh, update, holds}
    }

    it('sees a change of an interleaved position, or another one with the same version', async() => {
        const {InterleavedBuffer, InterleavedBufferAttribute} = await import('three'), g = new PlaneGeometry(0.2, 0.2, 4, 4).toNonIndexed()
        const buffer = new InterleavedBuffer(g.attributes.position.array.slice(), 3)
        g.setAttribute('position', new InterleavedBufferAttribute(buffer, 3, 0) as any)
        const {update} = setup(g)
        expect([update(), update()]).toEqual([true, false])
        buffer.needsUpdate = true
        expect([update(), update()]).toEqual([true, false])
        g.setAttribute('position', new BufferAttribute(new Float32Array(buffer.array), 3))
        expect([update(), update()]).toEqual([true, false])
    })

    it('has bounds that hold the hair of a mesh without a skeleton, when it moves', () => {
        const g = new PlaneGeometry(0.2, 0.2, 4, 4), n = g.attributes.position.count
        g.morphTargetsRelative = true
        g.morphAttributes.position = [new BufferAttribute(Float32Array.from({length: 3 * n}, (_, i) => i % 3 ? 0 : 1), 3)]
        const {mesh, update, holds} = setup(g)
        update()
        expect(holds(1)).toBe(false)
        mesh.morphTargetInfluences![0] = 1
        update()
        expect(holds(1)).toBe(true)
        mesh.morphTargetInfluences![0] = 0
        update()
        expect(holds(1)).toBe(false)
        for (let i = 0; i < n; i++) (g.attributes.position as BufferAttribute).setX(i, 2)
        g.attributes.position.needsUpdate = true
        update()
        expect(holds(2)).toBe(true)
    })
})

describe('hair in a GLB', () => {
    it('is there again after saving and loading, and follows its mesh', async() => {
        const tp = await import('threepipe'), {hairMaterialGLTFExtension: look, hairStrandsGLTFExtension: hairs} = await import('../../plugins/human/src')
        const g = new tp.BufferGeometry2().copy(new PlaneGeometry(0.2, 0.2, 4, 4) as any), n = g.attributes.position.count
        g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * n), 4))
        g.setAttribute('skinWeight', new BufferAttribute(Float32Array.from({length: 4 * n}, (_, i) => i % 4 ? 0 : 1), 4))
        g.morphTargetsRelative = true
        g.morphAttributes.position = [new BufferAttribute(new Float32Array(3 * n).fill(0.01), 3)]
        const head = new tp.SkinnedMesh(g as any, new tp.PhysicalMaterial({name: 'skin'}) as any), bone = new tp.Bone(), root = new tp.Object3D2()
        head.add(bone)
        head.bind(new tp.Skeleton([bone]))
        root.add(head as any)
        const strands = growHair(g as any, {count: 500, length: 0.03, points: 5, pigment: [0.4, 1]}), hair = HairPlugin.CreateHair(strands, {scatter: 0.9, depth: 2})
        HairPlugin.Follow(hair, head)

        const exporter = new tp.GLTFExporter2()
        for (const ext of [...tp.GLTFExporter2.ExportExtensions, look.export, hairs.export]) exporter.register(ext as any)
        const saved = new Promise<ArrayBuffer>((resolve, reject) => exporter.parse(root as any, resolve as any, reject as any, {exportExt: 'glb'}))
        // the page goes on drawing while the file is written
        expect(hair.geometry.userData.__hair).toBeDefined()
        const glb = await saved

        const loader = new tp.GLTFLoader2(new tp.LoadingManager())
        for (const ext of [...tp.GLTFLoader2.ImportExtensions, look.import, hairs.import]) loader.register(ext as any)
        const {scene} = await loader.parseAsync(glb, '')
        const back = scene.getObjectByName('hair') as any, surface = back.parent
        expect(surface.isSkinnedMesh).toBe(true)
        expect(back.geometry.userData.__hair.follow.surface).toBe(surface)
        expect(back.material.userData._hair).toMatchObject({scatter: 0.9, depth: 2})
        expect(back.castShadow && back.receiveShadow).toBe(true)
        const again = HairPlugin.GetStrands(back)
        near(again.points, strands.points, 1e-4)
        expect(Array.from(again.triangles!)).toEqual(Array.from(strands.triangles!))
        // nothing of the strands is left as a mesh for others
        const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true))))
        expect(json.meshes).toHaveLength(1)
        expect(json.extensionsRequired ?? []).not.toContain(hairs.name)
    })
})
