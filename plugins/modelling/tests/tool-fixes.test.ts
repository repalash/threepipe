import {describe, expect, it} from 'vitest'
import {Matrix4, Object3D, Vector3} from 'threepipe'
import {measureMesh} from '@threepipe/mesh-kernel'
import {ModellingPlugin} from '../src/ModellingPlugin'
import {registerModifierType, unregisterModifierType} from '../src/modifiers'

/**
 * Tool bugs the rts-set agents hit (threepipe bug log T151-T155), each with the repro they reported.
 */
function makePlugin(): ModellingPlugin {
    const root = new Object3D()
    const viewer = {
        scene: {modelRoot: root, addObject: (o: Object3D) => root.add(o)},
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        forPlugin: () => undefined,
        assetManager: {registerGltfExtension: () => undefined, unregisterGltfExtension: () => undefined},
        setDirty: () => undefined,
        getPlugin: () => undefined,
        renderManager: {webglRenderer: undefined},
    }
    const plugin = new ModellingPlugin()
    plugin.onAdded(viewer as never)
    return plugin
}

async function must(plugin: ModellingPlugin, command: Record<string, unknown>) {
    const result = await plugin.run(command as never)
    expect(result.error).toBeUndefined()
    expect(result.ok).toBe(true)
    return result
}

const volume = (m: ModellingPlugin, name: string) => measureMesh(m.document.find(name)!.mesh).volume
const pos = (m: ModellingPlugin, name: string) => m.document.find(name)!.object.position.toArray().map(v => Math.round(v * 1e6) / 1e6 + 0)

describe('T153 transform turns about the object origin by default', () => {
    it('a cube at [5, 0, 0] turned about y stays at [5, 0, 0]; "center" likewise; a world pivot still works', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'b', position: [5, 0, 0]})
        await must(m, {op: 'transform', object: 'b', angle: Math.PI / 2, axis: 'y'})
        expect(pos(m, 'b')).toEqual([5, 0, 0])
        await must(m, {op: 'transform', object: 'b', rotate: [0, 1.2, 0], pivot: 'origin'})
        expect(pos(m, 'b')).toEqual([5, 0, 0])
        await must(m, {op: 'transform', object: 'b', angle: Math.PI / 2, axis: 'y', pivot: 'center'})
        expect(pos(m, 'b')).toEqual([5, 0, 0])
        await must(m, {op: 'transform', object: 'b', angle: Math.PI / 2, axis: 'y', pivot: [0, 0, 0]})
        expect(pos(m, 'b')).toEqual([0, 0, -5])
    })
})

describe('T154 a negative scale keeps solids outward', () => {
    it('applyTransform of a mirrored cube flips its faces back (Blender\'s corrective flip)', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'c', position: [3, 0, 0]})
        await must(m, {op: 'transform', object: 'c', scale: [-1, 1, 1], pivot: [0, 0, 0]})
        await must(m, {op: 'applyTransform', object: 'c'})
        expect(volume(m, 'c')).toBeCloseTo(1)
        const v = (await must(m, {op: 'validate', object: 'c'})).data as {objects: {verdict: string}[]}
        expect(v.objects[0].verdict).toBe('PASS')
    })

    it('join of a mirrored cube into another keeps both outward (volume adds up)', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'a'})
        await must(m, {op: 'primitive', type: 'cube', name: 'b', position: [4, 0, 0]})
        await must(m, {op: 'transform', object: 'b', scale: [-1, 1, 1]})
        await must(m, {op: 'join', object: ['a', 'b']})
        expect(volume(m, 'a')).toBeCloseTo(2)
    })
})

describe('T151 closed lathes and sweeps come out outward whichever way the profile winds', () => {
    it('a lathe written top-down', async() => {
        const m = makePlugin()
        const r = await must(m, {op: 'lathe', name: 'cap', profile: [[0, 0.44], [0.2, 0.3], [0.2, 0.17], [0, 0.17]]})
        expect(volume(m, 'cap')).toBeGreaterThan(0)
        expect((r.data as {flipped?: string}).flipped).toBeDefined()
        const up = await must(m, {op: 'lathe', name: 'cap2', profile: [[0, 0.17], [0.2, 0.17], [0.2, 0.3], [0, 0.44]]})
        expect(volume(m, 'cap2')).toBeCloseTo(volume(m, 'cap'))
        expect((up.data as {flipped?: string}).flipped).toBeUndefined()
    })

    it('a sweep with a custom profile in the other winding', async() => {
        const m = makePlugin()
        await must(m, {op: 'sweep', name: 'p', path: [[0, 0, -1.5], [0, 0, 1.5]], profile: [[-1.1, 0], [1.1, 0], [0, -2]]})
        expect(volume(m, 'p')).toBeGreaterThan(0)
    })

    it('validate fails an inside-out closed mesh', async() => {
        const m = makePlugin()
        // mirroring the vertices in place (as edit mode does, in Blender too) turns the faces inward
        await must(m, {op: 'primitive', type: 'cube', name: 'inv'})
        await must(m, {op: 'transform', object: 'inv', faces: {from: 0, to: 5}, scale: [-1, 1, 1]})
        const name = 'inv'
        expect(volume(m, name)).toBeLessThan(0)
        const v = (await must(m, {op: 'validate', object: name})).data as {objects: {verdict: string, checks: {id: string, verdict: string}[]}[]}
        expect(v.objects[0].checks.find(c => c.id === 'orientation')?.verdict).toBe('FAIL')
        expect(v.objects[0].verdict).toBe('FAIL')
    })
})

describe('T152 index lists take {from, to}', () => {
    it('bevel edges and transform faces as ranges; a bad range is refused', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'l', size: 1})
        await must(m, {op: 'bevel', object: 'l', edges: {from: 0, to: 11}, offset: 0.03})
        expect(m.document.find('l')!.mesh.facesNum).toBe(26)
        await must(m, {op: 'primitive', type: 'cube', name: 'k', size: 1})
        await must(m, {op: 'transform', object: 'k', faces: {from: 0, to: 0}, move: [0, 0.5, 0]})
        const bad = await m.run({op: 'bevel', object: 'k', edges: {from: 0}} as never)
        expect(bad.ok).toBe(false)
        expect(bad.error).toContain('"edges"')
    })

    it('refuses ranges it cannot walk: past the safe integers, backwards, negative', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'k', size: 1})
        for (const edges of [{from: 9007199254740992, to: 9007199254740992}, {from: 5, to: 2}, {from: -1, to: 2}]) {
            const r = await m.run({op: 'bevel', object: 'k', edges} as never)
            expect(r.ok).toBe(false)
            expect(r.error).toContain('"edges"')
        }
        expect(m.document.find('k')!.mesh.facesNum).toBe(6)
    })
})

describe('T155 a radial array turns about a pivot in the object\'s own space, into a mesh or into objects alike', () => {
    it('objects land where the baked copies do', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'link', size: 0.4, position: [2, 0, -2]})
        await must(m, {op: 'array', object: 'link', count: 4, angle: Math.PI * 2, pivot: [0, 0, 1], into: 'objects', name: 'r'})
        // the copy a quarter turn on: the origin's offset from the pivot, [0, 0, -1], turned 90 degrees about y
        expect(pos(m, 'r')).toEqual([1, 0, -1])
        expect(pos(m, 'r.001')).toEqual([2, 0, 0])
        expect(pos(m, 'r.002')).toEqual([3, 0, -1])
    })

    it('a source with a non-uniform scale: copies match the baked array (the turn goes into each copy\'s mesh)', async() => {
        const world = (m: ModellingPlugin, names: string[]) => names.flatMap(n => {
            const e = m.document.find(n)!
            e.object.updateMatrixWorld(true)
            const v = e.mesh.positions, out: number[][] = []
            for (let i = 0; i < e.mesh.vertsNum; i++) {
                const p = new Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]).applyMatrix4(e.object.matrixWorld)
                out.push(p.toArray().map(x => Math.round(x * 1e6) / 1e6 + 0))
            }
            return out
        }).map(p => p.join(',')).sort()
        const build = async(into: 'mesh' | 'objects') => {
            const m = makePlugin()
            await must(m, {op: 'primitive', type: 'cube', name: 's', size: 0.2, position: [1, 0, 0], scale: [2, 1, 1]})
            const r = await must(m, {op: 'array', object: 's', count: 8, angle: Math.PI * 2, pivot: [-0.5, 0, 0], into, name: 'c', merge: false})
            return {m, r}
        }
        const baked = await build('mesh')
        const objects = await build('objects')
        const names = objects.m.document.entries.map(e => e.name)
        expect(names.length).toBe(8)
        expect(world(objects.m, names)).toEqual(world(baked.m, ['s']))
        expect(objects.r.warnings?.join(' ')).toContain('non-uniform scale')
    })

    it('a non-uniformly scaled source with a position-dependent modifier: each copy is the evaluated shape turned by its step', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 's', size: 0.2, scale: [2, 1, 1]})
        await must(m, {op: 'modifier', object: 's', add: {type: 'mirror', axis: 'x', center: [0.5, 0, 0]}})
        const src = m.document.find('s')!
        src.object.updateMatrixWorld(true)
        const O = src.object.matrixWorld.clone()
        const ev = src.evaluated.clone()
        const pivot = new Vector3(-0.3, 0, 0)
        await must(m, {op: 'array', object: 's', count: 8, angle: Math.PI * 2, pivot: pivot.toArray(), into: 'objects', name: 'c'})
        const key = (v: Vector3) => v.toArray().map(x => Math.round(x * 1e6) / 1e6 + 0).join(',')
        const shape = (verts: ArrayLike<number>, n: number, M: Matrix4) =>
            Array.from({length: n}, (_, k) => key(new Vector3(verts[k * 3], verts[k * 3 + 1], verts[k * 3 + 2]).applyMatrix4(M))).sort()
        const copies = ['c', 'c.001', 'c.002', 'c.003', 'c.004', 'c.005', 'c.006']
        copies.forEach((name, k) => {
            const step = new Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z)
                .multiply(new Matrix4().makeRotationY(Math.PI * 2 / 8 * (k + 1)))
                .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z))
            const expected = shape(ev.positions, ev.vertsNum, O.clone().multiply(step))
            const e = m.document.find(name)!
            e.object.updateMatrixWorld(true)
            expect(shape(e.evaluated.positions, e.evaluated.vertsNum, e.object.matrixWorld), name).toEqual(expected)
        })
    })
    it('a sheared copy realizes what a modifier makes besides the mesh (instances), as applying the stack does', async() => {
        registerModifierType<{type: 'withExtra'}>({
            type: 'withExtra',
            check() {},
            describe: () => 'with extra',
            // realizing adds one vertex: a stand-in for instances
            evaluate: mesh => ({mesh, geometry: {extra: true}, realize: mm => { const out = mm.clone(); out.resize({verts: out.vertsNum + 1}); return out }}),
        }, true)
        try {
            const m = makePlugin()
            await must(m, {op: 'primitive', type: 'cube', name: 's', size: 0.2, scale: [2, 1, 1]})
            m.document.find('s')!.modifiers = [{type: 'withExtra'} as never]
            m.document.rebake(m.document.find('s')!)
            await must(m, {op: 'array', object: 's', count: 8, angle: Math.PI * 2, into: 'objects', name: 'c'})
            // a quarter turn decomposes exactly and keeps the live modifier; an eighth turn is sheared and baked
            const quarter = m.document.find('c.001')!, eighth = m.document.find('c')!
            expect(quarter.modifiers.length).toBe(1)
            expect(eighth.modifiers.length).toBe(0)
            expect(eighth.mesh.vertsNum).toBe(9)
        } finally {
            unregisterModifierType('withExtra')
        }
    })

})
