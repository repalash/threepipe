/**
 * @threepipe/vehicle-damage/three: computeVertexNormalsFast gives three.js' computeVertexNormals result (ported from the
 * wreck-arena game's tests); the DamageDeformer's meshes follow the lattice (positions from the binding, normals equal to
 * computeVertexNormals, only when the lattice moved, a nested mesh through its transform, a rigid group as one piece);
 * the damage attributes; the x-ray writes the lattice's springs and points.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {BoxGeometry, BufferAttribute, BufferGeometry, EventDispatcher, Group, Intersection, Object3D, Raycaster, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3} from 'three'
import {buildShellLattice, DamageLattice, EDGE_BEAM, EDGE_INNER, EDGE_OUTER, ShellLattice, standInBody} from '../../plugins/vehicle-damage/src'
import {computeTangentsFast, computeVertexNormalsFast, DamageDeformer, DamageXray, findRigidBlock, initDamageAttributes, splitByBlock, updateDamageAttributes} from '../../plugins/vehicle-damage/src/three'

const DT = 1 / 120
const maxDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m }

let body: ReturnType<typeof standInBody>
let lattice: ShellLattice
beforeAll(() => {
    body = standInBody()
    lattice = buildShellLattice(body.lattice)
})

/** The stand-in's surface as an indexed triangle mesh at `spacing` (m), in the lattice's frame. */
function surfaceGeometry(spacing = 0.06) {
    const s = body.surface.tessellate(spacing)
    const q = s.quads as ArrayLike<number>, index: number[] = []
    for (let i = 0; i < q.length; i += 4) index.push(q[i], q[i + 1], q[i + 2], q[i], q[i + 2], q[i + 3])
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(Float32Array.from(s.positions as ArrayLike<number>), 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
}

/** A lattice after a 20 m/s wall hit (four patches on the nose), settled. */
function dented() {
    const L = new DamageLattice(lattice)
    for (const x of [-0.78, 0.78]) for (const y of [0.35, 0.82]) L.applyImpact({x, y, z: 2.08}, {x: 0, y: 0, z: -1200 * 20 / 4}, 0.4)
    for (let i = 0; i < 2400 && !L.asleep; i++) L.step(DT)
    return L
}

describe('computeVertexNormalsFast', () => {
    test.each([true, false])('the same normals as three.js (indexed: %s)', indexed => {
        const base = new SphereGeometry(1, 48, 32)
        const g1 = indexed ? base : base.toNonIndexed(), g2 = g1.clone()
        // a dent
        for (const g of [g1, g2]) {
            const p = g.getAttribute('position').array as Float32Array
            for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 0.5) p[i + 2] -= 0.3 * (p[i + 2] - 0.5)
        }
        g1.computeVertexNormals()
        computeVertexNormalsFast(g2)
        expect(maxDiff(g1.getAttribute('normal').array, g2.getAttribute('normal').array)).toBeLessThan(1e-6)
    })

    test('falls back to three.js for an interleaved position attribute', () => {
        const ref = new SphereGeometry(1, 16, 12)
        const p = ref.getAttribute('position')
        const data = new Float32Array(p.count * 4)
        for (let i = 0; i < p.count; i++) data.set([p.getX(i), p.getY(i), p.getZ(i), 0], 4 * i)
        const g = new BufferGeometry()
        g.setAttribute('position', new InterleavedBufferAttribute(new InterleavedBuffer(data, 4), 3, 0))
        g.setIndex(ref.getIndex())
        ref.computeVertexNormals()
        computeVertexNormalsFast(g)
        expect(maxDiff(g.getAttribute('normal').array, ref.getAttribute('normal').array)).toBeLessThan(1e-6)
    })
})

describe('DamageDeformer', () => {
    test('a mesh follows the lattice: positions from the binding, normals as computeVertexNormals', () => {
        const L = new DamageLattice(lattice)
        const g = surfaceGeometry()
        const rest = Float32Array.from(g.getAttribute('position').array as Float32Array)
        const mesh = new Mesh(g, new MeshBasicMaterial())
        const d = new DamageDeformer(L)
        const part = d.addMesh(mesh)
        // at rest: the first update writes the rest pose back
        expect(d.update(L, 0)).toBe(true)
        expect(maxDiff(g.getAttribute('position').array, rest)).toBeLessThan(1e-5)
        // the same version again: nothing to do
        expect(d.update(L, 0)).toBe(false)
        // dent a fresh lattice of the same build (a repair is the same): the deformer follows it
        const D = dented()
        expect(d.update(D, 1)).toBe(true)
        expect(d.damage).toBe(D)
        const pos = g.getAttribute('position').array as Float32Array
        expect(maxDiff(pos, part.binding.deformPoints())).toBe(0)
        let moved = 0
        for (let i = 0; i < pos.length; i += 3) if (rest[i + 2] > 1.9) moved = Math.max(moved, rest[i + 2] - pos[i + 2])
        expect(moved).toBeGreaterThan(0.05)
        const ref = g.clone()
        ref.computeVertexNormals()
        expect(maxDiff(g.getAttribute('normal').array, ref.getAttribute('normal').array)).toBeLessThan(1e-6)
    })

    test('a mesh with interleaved positions follows the lattice as the same mesh with plain ones, and its other interleaved data is kept', () => {
        const plain = surfaceGeometry(), src = plain.getAttribute('position').array as Float32Array, n = src.length / 3
        // the same positions interleaved with a uv (5 floats a vertex): vertex i's uv is (i, -i)
        const data = new Float32Array(5 * n)
        for (let i = 0; i < n; i++) { data.set(src.subarray(3 * i, 3 * i + 3), 5 * i); data[5 * i + 3] = i; data[5 * i + 4] = -i }
        const ib = new InterleavedBuffer(data, 5), g = plain.clone()
        g.setAttribute('position', new InterleavedBufferAttribute(ib, 3, 0))
        g.setAttribute('uv', new InterleavedBufferAttribute(ib, 2, 3))
        const a = new DamageDeformer(new DamageLattice(lattice)), b = new DamageDeformer(new DamageLattice(lattice))
        a.addMesh(new Mesh(g, new MeshBasicMaterial()))
        b.addMesh(new Mesh(plain, new MeshBasicMaterial()))
        const D = dented()
        a.update(D, 1); b.update(D, 1)
        const pg = g.getAttribute('position'), pp = plain.getAttribute('position')
        expect(pg.count).toBe(n)
        let diff = 0
        for (let i = 0; i < n; i++) diff = Math.max(diff, Math.abs(pg.getX(i) - pp.getX(i)), Math.abs(pg.getY(i) - pp.getY(i)), Math.abs(pg.getZ(i) - pp.getZ(i)))
        expect(diff).toBeLessThan(1e-6)
        const uv = g.getAttribute('uv')
        for (let i = 0; i < n; i++) { expect(uv.getX(i)).toBe(i); expect(uv.getY(i)).toBe(-i) }
    })

    test('the deformed geometry\'s bounds follow its points (raycasts test them first)', () => {
        const g = surfaceGeometry()
        g.computeBoundingBox(); g.computeBoundingSphere()
        const d = new DamageDeformer(new DamageLattice(lattice))
        d.addMesh(new Mesh(g, new MeshBasicMaterial()))
        d.update(dented(), 1)
        const ref = g.clone()
        ref.computeBoundingBox(); ref.computeBoundingSphere()
        expect(g.boundingBox!.equals(ref.boundingBox!)).toBe(true)
        expect(g.boundingSphere!.equals(ref.boundingSphere!)).toBe(true)
    })

    test('a threepipe geometry tells its listeners it changed: the BVH plugin refits its tree, and picking hits the dented mesh', async() => {
        const tp = await import('threepipe')
        const threeMeshBVH = await import('three-mesh-bvh')
        // a viewer with the parts the BVH plugin uses (as in bvh-plugin.test.ts)
        const modelRoot = new Object3D(), object3dManager = new tp.Object3DManager()
        const viewer = Object.assign(new EventDispatcher<any>(), {object3dManager, scene: Object.assign(modelRoot, {modelRoot, addObject: (o: Object3D) => o}),
            console: {error: vi.fn(), warn: vi.fn(), log: vi.fn()}, setDirty: vi.fn()}) as any
        const bvh = new tp.BVHPlugin(true, {lib: threeMeshBVH})
        bvh.onAdded(viewer)
        const m = new Mesh(surfaceGeometry(), new MeshBasicMaterial()) as any as import('threepipe').IObject3D
        m.userData.bvh = 'on'
        modelRoot.add(m)
        object3dManager.registerObject(m)
        viewer.dispatchEvent({type: 'postFrame'})
        const g = m.geometry!, tree = g.boundsTree!
        expect(tree).toBeDefined()
        const refit = vi.spyOn(tree, 'refit')
        const d = new DamageDeformer(new DamageLattice(lattice))
        d.addMesh(m as any)
        d.update(dented(), 1)
        expect(refit).toHaveBeenCalledTimes(1)
        // rays at the dented nose (+z): the same hits as three.js's raycast without the tree
        const hitsOf = (r: Raycaster, list: Intersection[]) => list.sort((a, b) => a.distance - b.distance).map(h => +h.distance.toFixed(5))
        let some = 0
        for (const x of [-0.78, -0.4, 0, 0.4, 0.78]) for (const y of [0.35, 0.6, 0.82]) {
            const r = new Raycaster(new Vector3(x, y, 4), new Vector3(0, 0, -1))
            const plain: Intersection[] = []
            Mesh.prototype.raycast.call(m, r, plain)
            const expected = hitsOf(r, plain)
            some += expected.length
            expect(hitsOf(r, r.intersectObject(m, false))).toEqual(expected)
        }
        expect(some).toBeGreaterThan(0)
        bvh.onRemove(viewer)
    })

    test('a rigid group the lattice has a block of the same name for stays put while the body around it dents', () => {
        const block = {name: 'engine', center: {x: 0, y: 0.6, z: 1.65}, half: {x: 0.3, y: 0.18, z: 0.2}}
        const lat = buildShellLattice({...standInBody().lattice, blocks: [block]})
        const L = new DamageLattice(lat)
        // a small box mesh inside the block, a rigid group named like it
        const g = new BufferGeometry()
        const pts: number[] = []
        for (const x of [-0.25, 0.25]) for (const y of [0.45, 0.75]) for (const z of [1.5, 1.8]) pts.push(x, y, z)
        g.setAttribute('position', new BufferAttribute(Float32Array.from(pts), 3))
        const engine = new Mesh(g, new MeshBasicMaterial())
        const d = new DamageDeformer(L)
        d.addMesh(engine, {rigid: 'engine', sample: 1})
        // dent the nose hard
        for (const x of [-0.78, 0.78]) for (const y of [0.35, 0.82]) L.applyImpact({x, y, z: 2.08}, {x: 0, y: 0, z: -1200 * 20 / 4}, 0.4)
        for (let i = 0; i < 600 && !L.asleep; i++) L.step(DT)
        d.update(L, 1)
        expect(engine.position.length()).toBe(0)
        expect(engine.quaternion.w).toBe(1)
    })

    test('a nested mesh (its geometry in its own frame) bends through its transform', () => {
        const D = dented()
        // the surface under a parent with a pose: its geometry in the mesh's frame
        const toLattice = new Matrix4().compose(new Vector3(0.3, 0.1, -0.2), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4), new Vector3(1, 1, 1))
        const local = surfaceGeometry(0.1).applyMatrix4(toLattice.clone().invert())
        const nested = new Mesh(local, new MeshBasicMaterial())
        // what it must show: its points in the lattice's frame, bound and deformed there
        const lp = local.getAttribute('position').array as Float32Array, bound = new Float32Array(lp.length), v = new Vector3()
        for (let i = 0; i < lp.length; i += 3) v.set(lp[i], lp[i + 1], lp[i + 2]).applyMatrix4(toLattice).toArray(bound, i)
        const expected = D.bindPoints(bound).deformPoints()
        const d = new DamageDeformer(new DamageLattice(lattice))
        d.addMesh(nested, {toLattice})
        d.update(D, 1)
        const shown = nested.geometry.clone().applyMatrix4(toLattice).getAttribute('position').array as Float32Array
        expect(maxDiff(shown, expected)).toBeLessThan(1e-5)
        let moved = 0
        for (let i = 0; i < bound.length; i += 3) moved = Math.max(moved, Math.abs(shown[i + 2] - bound[i + 2]))
        expect(moved).toBeGreaterThan(0.05)
        // a rigid mesh must be in the lattice's frame
        expect(() => d.addMesh(new Mesh(surfaceGeometry(0.2)), {toLattice, rigid: 'x'})).toThrow()
    })

    test('a loose part keeps its shape; a rigid group moves as one piece', () => {
        const L = new DamageLattice(lattice)
        const skin = new Mesh(surfaceGeometry(0.1), new MeshBasicMaterial())
        // an "engine": two boxes in the nose, one rigid group
        const box = (z: number) => {
            const g = new BufferGeometry()
            const p: number[] = []
            for (let x = -0.3; x <= 0.3001; x += 0.05) for (let y = 0.4; y <= 0.8001; y += 0.05) p.push(x, y, z)
            g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3))
            return new Mesh(g, new MeshBasicMaterial())
        }
        const e1 = box(1.4), e2 = box(1.6)
        const d = new DamageDeformer(L)
        const sp = d.addMesh(skin)
        d.addMesh(e1, {rigid: 'engine', sample: 4})
        d.addMesh(e2, {rigid: 'engine', sample: 4})
        expect(d.rigidGroups.get('engine')!.parts.length).toBe(2)
        d.update(L, 0)
        sp.loose = true
        const before = Float32Array.from(skin.geometry.getAttribute('position').array as Float32Array)
        d.update(dented(), 1)
        // loose: untouched
        expect(maxDiff(skin.geometry.getAttribute('position').array, before)).toBe(0)
        // the rigid meshes keep their geometry and share one pose (moved back by the crush)
        expect(e1.position.equals(e2.position) && e1.quaternion.equals(e2.quaternion)).toBe(true)
        expect(e1.position.length()).toBeGreaterThan(0.005)
    })

    test('damage attributes: the rest positions are the decoded xyz of interleaved and normalized positions', () => {
        // xyz and uv interleaved in one buffer
        const data = new Float32Array([0, 1, 2, 0.1, 0.2, 3, 4, 5, 0.3, 0.4, 6, 7, 8, 0.5, 0.6])
        const g = new BufferGeometry()
        g.setAttribute('position', new InterleavedBufferAttribute(new InterleavedBuffer(data, 5), 3, 0))
        initDamageAttributes(g)
        expect(Array.from(g.getAttribute('restPosition').array)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
        // normalized Int16: 16384 / 32767 per unit
        const q = new BufferGeometry()
        q.setAttribute('position', new BufferAttribute(new Int16Array([32767, 0, -32767, 16384, 16384, 0]), 3, true))
        initDamageAttributes(q)
        expect(Array.from(g.getAttribute('damage').array)).toEqual(new Array(6).fill(0))
        const r = q.getAttribute('restPosition').array
        for (let i = 0; i < 6; i++) expect(r[i]).toBeCloseTo(q.getAttribute('position').getComponent(Math.floor(i / 3), i % 3), 6)
        expect(r[0]).toBeCloseTo(1, 6)
        expect(r[2]).toBeCloseTo(-1, 6)
    })

    test('a painted part gets its damage attributes without initDamageAttributes; its tangents follow the dent', () => {
        const g = surfaceGeometry(0.1)
        // planar uvs (z, y) and the tangents a normal-mapped model has
        const pos = g.getAttribute('position')
        const uv = new Float32Array(pos.count * 2)
        for (let i = 0; i < pos.count; i++) { uv[2 * i] = pos.getZ(i); uv[2 * i + 1] = pos.getY(i) }
        g.setAttribute('uv', new BufferAttribute(uv, 2))
        g.computeTangents()
        const restTangents = Float32Array.from(g.getAttribute('tangent').array as Float32Array)
        const d = new DamageDeformer(new DamageLattice(lattice))
        d.addMesh(new Mesh(g, new MeshBasicMaterial()), {paint: true})
        expect(g.getAttribute('damage')).toBeTruthy()
        expect(() => d.update(dented(), 1)).not.toThrow()
        // the tangents moved with the surface, and are three.js's for the deformed geometry
        expect(maxDiff(g.getAttribute('tangent').array, restTangents)).toBeGreaterThan(0.05)
        const ref = g.clone()
        ref.computeTangents()
        expect(maxDiff(g.getAttribute('tangent').array, ref.getAttribute('tangent').array)).toBeLessThan(1e-4)
    })

    test('tangents follow the dent also when the uvs are normalized integers and the normals and tangents interleaved', () => {
        const g = surfaceGeometry(0.1)
        const pos = g.getAttribute('position')
        // planar uvs, as normalized uint16 (a quantized glTF), from the surface's z and y spans
        let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity
        for (let i = 0; i < pos.count; i++) { z0 = Math.min(z0, pos.getZ(i)); z1 = Math.max(z1, pos.getZ(i)); y0 = Math.min(y0, pos.getY(i)); y1 = Math.max(y1, pos.getY(i)) }
        const uv = new Uint16Array(pos.count * 2)
        for (let i = 0; i < pos.count; i++) { uv[2 * i] = Math.round((pos.getZ(i) - z0) / (z1 - z0) * 65535); uv[2 * i + 1] = Math.round((pos.getY(i) - y0) / (y1 - y0) * 65535) }
        g.setAttribute('uv', new BufferAttribute(uv, 2, true))
        // the normals and tangents three.js computes, then interleaved in one buffer (7 floats a vertex)
        const plain = g.clone()
        plain.setAttribute('uv', new BufferAttribute(Float32Array.from({length: uv.length}, (_, k) => uv[k] / 65535), 2))
        plain.computeVertexNormals()
        plain.computeTangents()
        const inter = new Float32Array(pos.count * 7)
        for (let i = 0; i < pos.count; i++) {
            for (let k = 0; k < 3; k++) inter[7 * i + k] = plain.getAttribute('normal').getComponent(i, k)
            for (let k = 0; k < 4; k++) inter[7 * i + 3 + k] = plain.getAttribute('tangent').getComponent(i, k)
        }
        const buf = new InterleavedBuffer(inter, 7)
        g.setAttribute('normal', new InterleavedBufferAttribute(buf, 3, 0))
        g.setAttribute('tangent', new InterleavedBufferAttribute(buf, 4, 3))
        const restTangents = Float32Array.from({length: pos.count * 4}, (_, k) => g.getAttribute('tangent').getComponent(Math.floor(k / 4), k % 4))
        const d = new DamageDeformer(new DamageLattice(lattice))
        d.addMesh(new Mesh(g, new MeshBasicMaterial()))
        d.update(dented(), 1)
        const t = g.getAttribute('tangent')
        const now = Float32Array.from({length: pos.count * 4}, (_, k) => t.getComponent(Math.floor(k / 4), k % 4))
        expect(maxDiff(now, restTangents)).toBeGreaterThan(0.05)
        // three.js's tangents for the deformed surface, from the same (denormalized) uvs
        const ref = g.clone()
        ref.setAttribute('uv', new BufferAttribute(Float32Array.from({length: uv.length}, (_, k) => uv[k] / 65535), 2))
        ref.computeTangents()
        expect(maxDiff(now, ref.getAttribute('tangent').array)).toBeLessThan(1e-4)
    })

    test('computeTangentsFast gives three.js computeTangents\' tangents (indexed and not), and skips a geometry without uvs', () => {
        for (const g of [new SphereGeometry(1, 24, 16), new SphereGeometry(1, 12, 8).toNonIndexed()]) {
            const ref = g.clone()
            if (!ref.index) ref.setIndex([...Array(ref.getAttribute('position').count).keys()])
            ref.computeTangents()
            g.setAttribute('tangent', new BufferAttribute(new Float32Array(4 * g.getAttribute('position').count), 4))
            computeTangentsFast(g)
            expect(maxDiff(g.getAttribute('tangent').array, ref.getAttribute('tangent').array)).toBeLessThan(1e-5)
        }
        const bare = surfaceGeometry(0.2)
        bare.setAttribute('tangent', new BufferAttribute(new Float32Array(4 * bare.getAttribute('position').count), 4))
        computeTangentsFast(bare)
        expect((bare.getAttribute('tangent').array as Float32Array).every(x => x === 0)).toBe(true)
    })

    test('damage attributes: zero at rest, crush and distortion after a hit', () => {
        const L = dented()
        const g = surfaceGeometry(0.1)
        initDamageAttributes(g)
        expect(maxDiff(g.getAttribute('restPosition').array, g.getAttribute('position').array)).toBe(0)
        const damage = g.getAttribute('damage').array as Float32Array
        expect(damage.every(x => x === 0)).toBe(true)
        const binding = L.bindPoints(g.getAttribute('position').array as Float32Array)
        updateDamageAttributes(g, binding, L.crush, L.nodeGradients())
        let crush = 0, distortion = 0
        for (let i = 0; i < damage.length; i += 2) { crush = Math.max(crush, damage[i]); distortion = Math.max(distortion, damage[i + 1]) }
        expect(crush).toBeGreaterThan(0.05)
        expect(distortion).toBeGreaterThan(0.05)
    })
})

describe('DamageXray (three/examples fat lines)', () => {
    test('disposed in x-ray mode, the body it hid is shown again', () => {
        const x = new DamageXray()
        let bodyVisible = true
        x.onBodyVisible = v => { bodyVisible = v }
        x.attach(new Group(), lattice)
        x.mode = 'xray'
        expect(bodyVisible).toBe(false)
        x.dispose()
        expect(bodyVisible).toBe(true)
    })

    test('draws the skin, inner skin and beams, and the outer nodes, at the lattice\'s positions', () => {
        const L = dented()
        const x = new DamageXray()
        const root = new Group()
        let bodyVisible = true
        x.onBodyVisible = v => { bodyVisible = v }
        x.attach(root, lattice)
        expect(root.children.length).toBe(2)
        // off: draws nothing
        expect(x.lines!.visible).toBe(false)
        x.mode = 'xray'
        expect(bodyVisible).toBe(false)
        x.update(L)
        const drawn: number[] = []
        for (let e = 0; e < lattice.numEdges; e++) if ([EDGE_OUTER, EDGE_INNER, EDGE_BEAM].includes(lattice.edgeKind[e])) drawn.push(e)
        const P = ((x.lines as any).geometry.attributes.instanceStart as InterleavedBufferAttribute).data.array as Float32Array
        expect(P.length).toBe(drawn.length * 6)
        const e = drawn[drawn.length >> 1], a = lattice.edges[2 * e], i = drawn.length >> 1
        expect([P[6 * i], P[6 * i + 1], P[6 * i + 2]]).toEqual([a, a, a].map((n, k) => Math.fround(L.positions[3 * n + k])))
        expect(x.points!.count).toBe(lattice.numOuter)
        x.cycle()
        expect(x.mode).toBe('off')
        expect(bodyVisible).toBe(true)
        // the points' instanced mesh is disposed too (its instance buffers are released on its own dispose event)
        let pointsDisposed = 0
        x.points!.addEventListener('dispose', () => pointsDisposed++)
        x.dispose()
        expect(root.children.length).toBe(0)
        expect(pointsDisposed).toBe(1)
    })
})

describe('rigid block of a model part', () => {
    /** An engine group as a modeller makes it: the block (40 x 30 x 40 cm), a radiator plate 3 cm deep in front of it,
     * and a hose 4 cm thick running forward from it, three separate pieces in one geometry (flat shaded: BoxGeometry
     * lists each corner once per face). */
    function engineGroup() {
        const parts = [
            new BoxGeometry(0.4, 0.3, 0.4).translate(0, 0.5, 1.2),
            new BoxGeometry(0.6, 0.35, 0.03).translate(0, 0.5, 1.7),
            new BoxGeometry(0.04, 0.04, 0.45).translate(0.1, 0.62, 1.45),
        ]
        const pos: number[] = [], nrm: number[] = [], index: number[] = []
        for (const g of parts) {
            const base = pos.length / 3
            pos.push(...(g.getAttribute('position').array as Float32Array)); nrm.push(...(g.getAttribute('normal').array as Float32Array))
            for (const i of g.index!.array as Uint16Array) index.push(base + i)
        }
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3))
        g.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3))
        g.setIndex(index)
        return g
    }

    test('the block is the compact piece, not the radiator plate or the hose; the split puts those with the bending body', () => {
        const g = engineGroup()
        const b = findRigidBlock(g, 'engine')!
        expect(b.name).toBe('engine')
        for (const [v, want] of [[b.center.x, 0], [b.center.y, 0.5], [b.center.z, 1.2], [b.half.x, 0.2], [b.half.y, 0.15], [b.half.z, 0.2]]) expect(v).toBeCloseTo(want, 5)
        const {block, rest} = splitByBlock(g, b)
        // 12 triangles a box: the block's 12 inside, the plate's and the hose's 24 outside, every vertex kept with its normal
        expect(block!.index!.count / 3).toBe(12)
        expect(rest!.index!.count / 3).toBe(24)
        expect(block!.getAttribute('position').count + rest!.getAttribute('position').count).toBe(g.getAttribute('position').count)
        expect(block!.getAttribute('normal').count).toBe(block!.getAttribute('position').count)
        block!.computeBoundingBox(); rest!.computeBoundingBox()
        expect(block!.boundingBox!.max.z).toBeCloseTo(1.4, 5)
        expect(rest!.boundingBox!.max.z).toBeCloseTo(1.715, 5)
    })

    test('the split takes a piece of hundreds of thousands of triangles (no argument-count limit)', () => {
        // one connected strip of 400,000 triangles inside the block's box (zigzag in z: bounds with a volume)
        const n = 200_000, pos = new Float32Array(6 * (n + 1)), index = new Uint32Array(6 * n)
        for (let i = 0; i <= n; i++) {
            const x = -0.1 + 0.2 * i / n
            pos.set([x, 0, 0, x, 0.05, (i % 2) * 0.05], 6 * i)
        }
        for (let i = 0; i < n; i++) {
            const a = 2 * i
            index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], 6 * i)
        }
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(pos, 3))
        g.setIndex(new BufferAttribute(index, 1))
        const {block, rest} = splitByBlock(g, {name: 'engine', center: {x: 0, y: 0, z: 0}, half: {x: 0.2, y: 0.2, z: 0.2}})
        expect(block!.index!.count).toBe(6 * n)
        expect(rest).toBeNull()
    })

    test('the split keeps each attribute\'s stored values: normalized colours and interleaved data', () => {
        const g = engineGroup()
        const n = g.getAttribute('position').count
        // a normalized Uint8 colour (a model's vertex colour): vertex i stores (i % 256, 255, 7)
        const col = new Uint8Array(3 * n)
        for (let i = 0; i < n; i++) { col[3 * i] = i % 256; col[3 * i + 1] = 255; col[3 * i + 2] = 7 }
        g.setAttribute('color', new BufferAttribute(col, 3, true))
        // an interleaved uv and a padding float, 3 floats a vertex: vertex i stores uv (i, -i)
        const buf = new Float32Array(3 * n)
        for (let i = 0; i < n; i++) { buf[3 * i] = i; buf[3 * i + 1] = -i; buf[3 * i + 2] = 99 }
        g.setAttribute('uv', new InterleavedBufferAttribute(new InterleavedBuffer(buf, 3), 2, 0))
        const b = findRigidBlock(g, 'engine')!
        const {block, rest} = splitByBlock(g, b)
        for (const part of [block!, rest!]) {
            // the source vertex of each part vertex: the one at the same position with the same normal and colour red
            const pc = part.getAttribute('color'), pu = part.getAttribute('uv')
            expect(pc.normalized).toBe(true)
            expect(pc.array).toBeInstanceOf(Uint8Array)
            for (let i = 0; i < pc.count; i++) {
                // the uv's u is the source vertex's index; its colour and v follow from it
                const src = pu.getX(i)
                expect(Number.isInteger(src) && src >= 0 && src < n).toBe(true)
                expect([pc.array[3 * i], pc.array[3 * i + 1], pc.array[3 * i + 2]]).toEqual([src % 256, 255, 7])
                expect(pu.getY(i)).toBe(-src)
            }
        }
    })
})
