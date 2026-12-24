/**
 * three.ts on threepipe's three (Node): bevy_symbios_shape's three examples (detailed_villa, medieval_castle,
 * parametric_hall, from fixtures/derive-cases.json at the seed each example uses) built with `buildObject` and the
 * registries the examples set up. Every terminal is in exactly one object (an instance of an InstancedMesh, a Mesh,
 * or a clone of a registered asset), the objects are Bevy's batches (one per mesh and material), each instance's
 * bounding box is its terminal's (the scope's box for box meshes, inside it for the rest), and the geometries, UVs,
 * materials and userData are what the pure modules give.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {
    buildObject, hslToSrgba, type MeshData, meshCacheKeyString, ShapeMeshCache, type ShapeModel, ShapeRegistry, type ShapeObjectData,
    spawnModel, stringToHue, type Terminal,
} from '../../../generators/src/lib/grammar/index.js'
import {build, type DeriveCase, fixtures} from './golden-cases.js'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

const derive: DeriveCase[] = JSON.parse(readFileSync(join(fixtures, 'derive-cases.json'), 'utf8'))

/** An example's model at the seed it uses (the first of its case) */
function exampleModel(name: string): ShapeModel {
    const c = derive.find(d => d.name === name)!
    const interp = build(c)
    if (c.seeds[0] !== null) interp.seed = c.seeds[0]
    return interp.derive(c.scopes[0], c.root)
}

interface Example {name: string, materials: string[], stretch: string[], round?: string[], segments?: number, defaultMaterial?: boolean}
const EXAMPLES: Example[] = [
    {name: 'bevy detailed_villa', materials: ['Brick', 'Stucco', 'Concrete', 'Shingle', 'Metal', 'Glass', 'Wood', 'Pavers', 'Grass'], stretch: ['Pane', 'Door', 'GDoor']},
    {name: 'bevy medieval_castle', materials: ['Stone', 'Shingle', 'Wood', 'Glass', 'Dark', 'Grass'], stretch: ['Door', 'Gate', 'Pane']},
    {name: 'bevy parametric_hall default', materials: ['Stone', 'Marble', 'Tile', 'Foliage', 'Shade', 'Glass'], stretch: [], round: ['Column', 'Shrub'], segments: 20, defaultMaterial: true},
]

function registryOf(e: Example) {
    const registry = new ShapeRegistry<import('threepipe').Object3D, import('threepipe').Material>()
    const materials = new Map<string, import('threepipe').Material>()
    for (const id of e.materials) {
        const m = new tp.PhysicalMaterial({name: id})
        materials.set(id, m)
        registry.registerMaterial(id, m)
    }
    if (e.defaultMaterial) registry.defaultMaterial = new tp.PhysicalMaterial({name: 'default'})
    for (const id of e.stretch) registry.registerStretchMesh(id)
    for (const id of e.round ?? []) registry.registerRoundMesh(id)
    if (e.segments !== undefined) registry.setRoundSegments(e.segments)
    return {registry, materials}
}

/** The world AABB of a terminal's scope (its 8 corners, f64) */
function scopeBox(t: Terminal): import('threepipe').Box3 {
    const [sx, sy, sz] = t.scope.size, [px, py, pz] = t.scope.position, [qx, qy, qz, qw] = t.scope.rotation
    const q = new tp.Quaternion(qx, qy, qz, qw), box = new tp.Box3()
    for (const c of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]]) {
        box.expandByPoint(new tp.Vector3(c[0] * sx, c[1] * sy, c[2] * sz).applyQuaternion(q).add(new tp.Vector3(px, py, pz)))
    }
    return box
}

/** The world AABB of each instance (or the Mesh) of an object, by its terminal index */
function instanceBoxes(obj: import('threepipe').Object3D): Map<number, import('threepipe').Box3> {
    const out = new Map<number, import('threepipe').Box3>()
    const data = obj.userData as ShapeObjectData
    const mesh = obj as import('threepipe').Mesh
    mesh.geometry.computeBoundingBox()
    const local = mesh.geometry.boundingBox!
    data.terminals.forEach((ti, i) => {
        const m = new tp.Matrix4()
        if ((obj as import('threepipe').InstancedMesh).isInstancedMesh) (obj as import('threepipe').InstancedMesh).getMatrixAt(i, m)
        else m.compose(obj.position, obj.quaternion, obj.scale)
        out.set(ti, local.clone().applyMatrix4(m))
    })
    return out
}

describe.each(EXAMPLES)('three.ts: $name', (e) => {
    test('every terminal in one object, the objects Bevy\'s batches, the boxes the terminals\'', () => {
        const model = exampleModel(e.name)
        const {registry, materials} = registryOf(e)
        const root = buildObject(tp, model, registry)
        expect(root.userData.snapPlanes).toHaveLength(model.snap_planes.length)
        // every terminal exactly once
        const seen = new Set<number>()
        let instances = 0
        for (const obj of root.children) {
            const data = obj.userData as ShapeObjectData
            for (const ti of data.terminals) {
                expect(seen.has(ti), `terminal ${ti} twice`).toBe(false)
                seen.add(ti)
            }
            const inst = obj as import('threepipe').InstancedMesh
            const count = inst.isInstancedMesh ? inst.count : 1
            expect(count).toBe(data.terminals.length)
            instances += count
            expect(data.meshIds).toEqual(data.terminals.map(ti => model.terminals[ti].mesh_id))
        }
        expect(instances).toBe(model.terminals.length)
        expect(seen.size).toBe(model.terminals.length)
        // the objects are the groups of one mesh (cache key) and one material, in the order of their first terminal
        const spawned = spawnModel(model, registry, new ShapeMeshCache<MeshData>())
        const keyOf = (ti: number) => {
            const t = spawned.terminals[ti]
            const m = t.material!
            return meshCacheKeyString(t.meshKey!) + '|' + (m.kind === 'registry' ? (m.material as {uuid: string}).uuid : 'fallback ' + m.meshId)
        }
        const groups = new Map<string, number[]>()
        for (let ti = 0; ti < model.terminals.length; ti++) {
            const k = keyOf(ti)
            if (!groups.has(k)) groups.set(k, [])
            groups.get(k)!.push(ti)
        }
        expect(root.children.map(o => (o.userData as ShapeObjectData).terminals)).toEqual([...groups.values()])
        // fewer draws than terminals: Bevy's batches are instanced
        expect(root.children.length).toBeLessThan(model.terminals.length)
        // each instance's box: the scope's for box meshes (to f32), inside the scope's for the rest
        let boxes = 0
        for (const obj of root.children) {
            for (const [ti, box] of instanceBoxes(obj)) {
                const t = model.terminals[ti], expected = scopeBox(t)
                const tol = 1e-5 * (1 + expected.getSize(new tp.Vector3()).length() + expected.max.length())
                const isBox = (t.face_profile === 'Rectangle' || (typeof t.face_profile !== 'string' && 'Taper' in t.face_profile && t.face_profile.Taper <= 0)) &&
                    registry.roundSegmentsFor(t.mesh_id, t.material?.id) === 0
                const flat = t.scope.size.some(s => Math.abs(s) < 1e-3)
                if (isBox && !flat) {
                    expect(box.min.distanceTo(expected.min), `terminal ${ti} ${t.mesh_id}`).toBeLessThan(tol)
                    expect(box.max.distanceTo(expected.max), `terminal ${ti} ${t.mesh_id}`).toBeLessThan(tol)
                    boxes++
                } else {
                    // a flat scope renders 1e-3 thick (transform.ts `nonzero`)
                    const grown = expected.clone().expandByScalar(tol + 1e-3)
                    expect(grown.containsBox(box), `terminal ${ti} ${t.mesh_id}`).toBe(true)
                }
            }
        }
        expect(boxes).toBeGreaterThan(0)
        // the whole object's box is the instances' (three's own measure of instanced meshes)
        const union = new tp.Box3()
        for (const obj of root.children) for (const box of instanceBoxes(obj).values()) union.union(box)
        const whole = new tp.Box3().setFromObject(root)
        expect(whole.min.distanceTo(union.min)).toBeLessThan(1e-3)
        expect(whole.max.distanceTo(union.max)).toBeLessThan(1e-3)
        // materials: the registered ones, else (no default) Bevy's fallback colour of the mesh id
        for (const obj of root.children) {
            const mat = (obj as import('threepipe').Mesh).material as import('threepipe').PhysicalMaterial
            const t = model.terminals[(obj.userData as ShapeObjectData).terminals[0]]
            const id = t.material?.id
            if (id !== undefined && materials.has(id)) expect(mat).toBe(materials.get(id))
            else if (registry.defaultMaterial) expect(mat).toBe(registry.defaultMaterial)
            else {
                const c = hslToSrgba(stringToHue(t.mesh_id), 0.4, 0.6), rgb = mat.color.getRGB({r: 0, g: 0, b: 0}, tp.SRGBColorSpace)
                expect([rgb.r, rgb.g, rgb.b].map((x, k) => Math.abs(x - [c.red, c.green, c.blue][k]))).toSatisfy((d: number[]) => d.every(x => x < 1e-6))
                expect(mat.roughness).toBe(0.5)
                expect(mat.isPhysicalMaterial).toBe(true)
            }
        }
    })

    test('the geometry is the MeshData, V flipped for three.js textures', () => {
        const model = exampleModel(e.name)
        const {registry} = registryOf(e)
        const cache = new ShapeMeshCache<MeshData>()
        const root = buildObject(tp, model, registry, {cache})
        const spawned = spawnModel(model, registry, cache)
        for (const obj of root.children) {
            const g = (obj as import('threepipe').Mesh).geometry
            const mesh = spawned.terminals[(obj.userData as ShapeObjectData).terminals[0]].mesh!
            expect(g.attributes.position.array).toEqual(mesh.positions)
            expect(g.attributes.normal.array).toEqual(mesh.normals)
            expect(Array.from(g.attributes.uv.array)).toEqual(Array.from(mesh.uvs, (v, i) => i % 2 ? Math.fround(1 - v) : v))
            expect(Array.from(g.attributes.tangent.array)).toEqual(Array.from(mesh.tangents, (v, i) => i % 4 === 3 ? -v : v))
            expect(g.index!.array).toEqual(mesh.indices)
        }
        // the second build of the model through the shared cache: every mesh a hit, the same geometries
        const again = buildObject(tp, model, registry, {cache})
        expect(again.children.map(o => (o as import('threepipe').Mesh).geometry)).toEqual(root.children.map(o => (o as import('threepipe').Mesh).geometry))
    })
})

describe('three.ts options', () => {
    test('instancing off: a Mesh per terminal; flipV off: Bevy\'s UVs', () => {
        const model = exampleModel('bevy detailed_villa')
        const {registry} = registryOf(EXAMPLES[0])
        const root = buildObject(tp, model, registry, {instancing: false, flipV: false})
        expect(root.children.length).toBe(model.terminals.length)
        expect(root.children.every(o => (o as import('threepipe').Mesh).isMesh && !(o as import('threepipe').InstancedMesh).isInstancedMesh)).toBe(true)
        const spawned = spawnModel(model, registry, new ShapeMeshCache<MeshData>())
        root.children.forEach((o, i) => expect((o as import('threepipe').Mesh).geometry.attributes.uv.array).toEqual(spawned.terminals[i].mesh!.uvs))
    })

    test('registered assets are cloned and placed per terminal; the material callback fills unregistered ids', () => {
        const model = exampleModel('bevy detailed_villa')
        const {registry} = registryOf({...EXAMPLES[0], materials: ['Brick']})
        const door = new tp.Group()
        door.add(new tp.Mesh(new tp.BoxGeometry(1, 1, 1)))
        registry.registerMesh('Door', door)
        const asked: string[] = []
        const glass = new tp.PhysicalMaterial({name: 'callback'})
        const root = buildObject(tp, model, registry, {material: id => (asked.push(id), id === 'Glass' ? glass : undefined)})
        const doors = model.terminals.map((t, i) => [t, i] as const).filter(([t]) => t.mesh_id === 'Door')
        expect(doors.length).toBeGreaterThan(0)
        const clones = root.children.filter(o => o.children.length === 1 && (o.userData as ShapeObjectData).meshIds[0] === 'Door')
        expect(clones.length).toBe(doors.length)
        expect(clones.map(o => (o.userData as ShapeObjectData).terminals[0])).toEqual(doors.map(([, i]) => i))
        // a clone of the asset under a holder placed by the transform (centroid, rotation, scale = the scope's size)
        const [t] = doors[0]
        const c = clones[0]
        expect(c.children[0]).not.toBe(door)
        expect(c.children[0].children[0].type).toBe('Mesh')
        expect(c.scale.x).toBeCloseTo(t.scope.size[0], 5)
        expect(new tp.Box3().setFromObject(c).min.distanceTo(scopeBox(t).min)).toBeLessThan(1e-4)
        // the callback is asked once per unregistered id, never for Brick
        expect(asked.includes('Brick')).toBe(false)
        expect(new Set(asked).size).toBe(asked.length)
        const glassy = root.children.filter(o => (o as import('threepipe').Mesh).material === glass)
        expect(glassy.length).toBeGreaterThan(0)
        for (const o of glassy) for (const ti of (o.userData as ShapeObjectData).terminals) expect(model.terminals[ti].material?.id).toBe('Glass')
    })

    test('round columns of the hall: 20-segment prisms, labels and masses in userData', () => {
        const model = exampleModel('bevy parametric_hall default')
        const {registry} = registryOf(EXAMPLES[2])
        const root = buildObject(tp, model, registry)
        const columns = root.children.filter(o => (o.userData as ShapeObjectData).meshIds.includes('Column'))
        expect(columns.length).toBeGreaterThan(0)
        for (const o of columns) expect((o as import('threepipe').Mesh).geometry.attributes.position.count).toBe(21 * 2 + 2 * 22)
        const labelled = model.terminals.filter(t => t.label).length, massive = model.terminals.filter(t => t.mass_properties).length
        const labels = root.children.flatMap(o => (o.userData as ShapeObjectData).labels ?? []).filter(l => l !== null)
        const masses = root.children.flatMap(o => (o.userData as ShapeObjectData).masses ?? []).filter(m => m !== null)
        expect(labels.length).toBe(labelled)
        expect(masses.length).toBe(massive)
    })
})
