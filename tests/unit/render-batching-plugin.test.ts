/**
 * RenderBatchingPlugin: which meshes share a batch (the key), which are left out, that the instances are the world
 * matrices of their meshes (mirrored ones through a mirrored batch), that a moved mesh moves its instance, that a change
 * rebuilds only the batches that changed, and that removing the plugin leaves the scene as it was. No WebGL: the
 * plugin's own steps are called with a viewer that has what it reads. The renderer side (three-modded leaving out an
 * object with `drawnBy`) is checked in the render-batching example.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {Box3, BufferAttribute, BufferGeometry, DirectionalLight, EventDispatcher, LOD, Matrix4, Mesh, MeshDepthMaterial, MeshDistanceMaterial, Object3D, PerspectiveCamera, PointLight} from 'three'

let tp: typeof import('threepipe')
const timeout = 60_000
beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

function triangleGeometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([1, 0.5, 0.25, 2, 0.5, 0.25, 1, 1.5, 0.25]), 3))
    return g
}

/** A viewer with a scene (a model root of plain three.js objects), selection and the events the plugin uses */
function makeViewer() {
    const scene = new Object3D() as any
    const modelRoot = new Object3D()
    scene.add(modelRoot)
    scene.modelRoot = modelRoot
    scene.mainCamera = new PerspectiveCamera()
    scene.getModelBounds = () => new Box3().setFromObject(modelRoot)
    const sceneEvents = new EventDispatcher<any>()
    scene.addEventListener = sceneEvents.addEventListener.bind(sceneEvents)
    scene.removeEventListener = sceneEvents.removeEventListener.bind(sceneEvents)
    scene.dispatchEvent = sceneEvents.dispatchEvent.bind(sceneEvents)
    const selected: Object3D[] = []
    const picking = {getSelectedObjects: () => selected}
    const viewer = new EventDispatcher<any>() as any
    Object.assign(viewer, {
        scene,
        console,
        setDirty: () => undefined,
        getPlugin: (t: string) => t === 'Picking' ? picking : undefined,
        forPlugin: () => undefined,
    })
    return {viewer, scene, modelRoot, selected}
}

function makePlugin(viewer: any, setup?: (p: any) => void) {
    const p = new tp.RenderBatchingPlugin() as any
    p.chunkMode = 'none'
    setup?.(p)
    p.onAdded(viewer)
    return p
}

/** Brings the batches up to date, as before a render (without the three.js version check of update()) */
function step(p: any, viewer: any) {
    viewer.scene.updateMatrixWorld(true)
    p._build(p._groups())
    p._sync()
}

function mesh(geometry: BufferGeometry, material: any, x = 0) {
    const m = new Mesh(geometry, material)
    m.position.set(x, 0, 0)
    return m
}

/** The world matrix that a batched mesh is drawn with: its batch's matrix times its instance */
function drawnMatrix(o: Object3D) {
    const batch = o.drawnBy as any
    const i = batch.__members.indexOf(o)
    const m = new Matrix4()
    batch.getMatrixAt(i, m)
    return batch.matrixWorld.clone().multiply(m)
}

/** Marks each batch with its members, for drawnMatrix */
function markMembers(p: any) {
    for (const b of p._batches) b.mesh.__members = b.members
}

describe('RenderBatchingPlugin', {timeout}, () => {
    test('a custom depth or distance material goes with the batch and is in its key; a custom G-buffer material is not batched', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = triangleGeometry(), m = new tp.PhysicalMaterial()
        const depth = new MeshDepthMaterial(), depth2 = new MeshDepthMaterial(), distance = new MeshDistanceMaterial()
        const a = [0, 1].map(i => mesh(g, m, i)), b = [2, 3].map(i => mesh(g, m, i)), c = [4, 5].map(i => mesh(g, m, i))
        a.forEach(o => { o.customDepthMaterial = depth; o.customDistanceMaterial = distance })
        b.forEach(o => o.customDepthMaterial = depth2)
        const gb = [6, 7].map(i => mesh(g, m, i))
        gb.forEach(o => o.customGBufferMaterial = new tp.PhysicalMaterial())
        modelRoot.add(...a, ...b, ...c, ...gb)
        const p = makePlugin(viewer)
        step(p, viewer)
        const batches = new Set([...a, ...b, ...c].map(o => o.drawnBy))
        expect(batches.size).toBe(3)
        const ba = a[0].drawnBy as any, bb = b[0].drawnBy as any, bc = c[0].drawnBy as any
        expect(ba.customDepthMaterial).toBe(depth)
        expect(ba.customDistanceMaterial).toBe(distance)
        expect(bb.customDepthMaterial).toBe(depth2)
        expect(bb.customDistanceMaterial).toBeUndefined()
        expect(bc.customDepthMaterial).toBeUndefined()
        expect(gb.map(o => o.drawnBy ?? null)).toEqual([null, null])
    })

    test('meshes with the same material and geometry share a batch; another material, geometry or shadow setting is another key', () => {
        const {viewer, modelRoot} = makeViewer()
        const g1 = triangleGeometry(), g2 = triangleGeometry()
        const m1 = new tp.PhysicalMaterial(), m2 = new tp.PhysicalMaterial()
        const a = [0, 1, 2].map(i => mesh(g1, m1, i))
        const b = [3, 4].map(i => mesh(g1, m2, i))
        const c = [5, 6].map(i => mesh(g2, m1, i))
        const d = [7, 8].map(i => mesh(g1, m1, i))
        d.forEach(o => o.castShadow = true)
        const alone = mesh(g2, m2, 9)
        modelRoot.add(...a, ...b, ...c, ...d, alone)
        const p = makePlugin(viewer)
        step(p, viewer)
        expect(p.batchCount).toBe(4)
        expect(p.batchedCount).toBe(9)
        expect(alone.drawnBy ?? null).toBe(null)
        expect(new Set(a.map(o => o.drawnBy)).size).toBe(1)
        expect(a[0].drawnBy).not.toBe(d[0].drawnBy)
        const batch = a[0].drawnBy as any
        expect(batch.isInstancedMesh).toBe(true)
        expect(batch.isDrawProxy).toBe(true)
        expect(batch.geometry).toBe(g1)
        expect(batch.material).toBe(m1)
        expect(batch.parent).toBe(p.root)
        // the batch is in the scene, outside the model root
        expect(p.root.parent).toBe(viewer.scene)
    })

    test('transparent, transmissive, multi-material, morphed, selected, hidden, opted out and too big meshes are drawn alone', () => {
        const {viewer, modelRoot, selected} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const pair = (setup: (o: Mesh) => void, material: any = m, geometry: BufferGeometry = g) => {
            const two = [mesh(geometry, material), mesh(geometry, material, 1)]
            two.forEach(setup)
            modelRoot.add(...two)
            return two
        }
        const ok = pair(() => undefined)
        const out = [
            ...pair(() => undefined, new tp.PhysicalMaterial({transparent: true, opacity: 0.5})),
            ...pair(() => undefined, new tp.PhysicalMaterial({transmission: 1})),
            ...pair(o => o.material = [m, m]),
            ...pair(() => undefined, m, (() => {
                const mg = triangleGeometry()
                mg.morphAttributes.position = [mg.attributes.position.clone()]
                return mg
            })()),
            ...pair(o => o.userData.batchDisabled = true),
        ]
        const hiddenParent = new Object3D()
        hiddenParent.visible = false
        const hidden = [mesh(g, m), mesh(g, m, 1)]
        hiddenParent.add(...hidden)
        modelRoot.add(hiddenParent)
        const sel = mesh(g, m, 2)
        modelRoot.add(sel)
        selected.push(sel)
        const p = makePlugin(viewer, x => x.maxTriangles = 1)
        step(p, viewer)
        // the two plain ones (one triangle each, maxTriangles 1)
        expect(ok.every(o => !!o.drawnBy)).toBe(true)
        expect([...out, ...hidden, sel].every(o => !o.drawnBy)).toBe(true)
        expect(p.batchedCount).toBe(2)
        p.maxTriangles = 0.5
        step(p, viewer)
        expect(p.batchedCount).toBe(0)
    })

    test('the instances are the world matrices of the meshes; mirrored meshes have their own batch, which carries the mirror', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const parent = new Object3D()
        parent.position.set(1, 2, 3)
        parent.rotation.set(0.3, 0.2, 0.1)
        modelRoot.add(parent)
        const scales: [number, number, number][] = [[1, 1, 1], [2, 2, 2], [-1, 1, 1], [1, -1, 1]]
        const meshes = scales.map((s, i) => {
            const o = mesh(g, m, i)
            o.rotation.set(i * 0.4, i * 0.1, 0)
            o.scale.set(...s)
            parent.add(o)
            return o
        })
        const p = makePlugin(viewer)
        step(p, viewer)
        markMembers(p)
        expect(p.batchCount).toBe(2)
        for (const o of meshes) {
            const d = drawnMatrix(o)
            expect(d.elements.every((v, k) => Math.abs(v - o.matrixWorld.elements[k]) < 1e-5)).toBe(true)
            // three.js turns the winding from the batch's own matrix: it carries the sign, each instance is positive
            const batch = o.drawnBy as any
            expect(Math.sign(batch.matrixWorld.determinant())).toBe(Math.sign(o.matrixWorld.determinant()))
            const inst = new Matrix4()
            batch.getMatrixAt(batch.__members.indexOf(o), inst)
            expect(inst.determinant()).toBeGreaterThan(0)
        }
    })

    test('a moved mesh moves its instance; becoming mirrored moves it to another batch', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const meshes = [0, 1, 2, 3].map(i => mesh(g, m, i))
        modelRoot.add(...meshes)
        const p = makePlugin(viewer)
        step(p, viewer)
        const batch = meshes[1].drawnBy as any
        const version = batch.instanceMatrix.version
        meshes[1].position.set(10, 5, 0)
        viewer.scene.updateMatrixWorld(true)
        p._sync()
        markMembers(p)
        expect(batch.instanceMatrix.version).toBeGreaterThan(version)
        expect(batch.boundingSphere).toBe(null) // recomputed for culling
        expect(drawnMatrix(meshes[1]).elements).toEqual(meshes[1].matrixWorld.elements)
        // the same batch: the groups did not change
        p._build(p._groups())
        expect(meshes[1].drawnBy).toBe(batch)

        meshes[2].scale.x = -1
        meshes[3].scale.x = -1
        viewer.scene.updateMatrixWorld(true)
        p._sync()
        expect(p._needsCheck).toBe(true) // asks for a check
        p._build(p._groups())
        expect(p.batchCount).toBe(2)
        expect(meshes[2].drawnBy).toBe(meshes[3].drawnBy)
        expect(meshes[2].drawnBy).not.toBe(meshes[0].drawnBy)
    })

    test('still meshes are not uploaded again; a move is synced in the scene\'s onBeforeRender, after three.js updates the world matrices', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const meshes = [0, 1, 2].map(i => mesh(g, m, i))
        // a rotation whose matrix has values that float32 cannot hold
        meshes.forEach(o => o.rotation.set(0.1, 0.2, 0.3))
        modelRoot.add(...meshes)
        const p = makePlugin(viewer)
        viewer.scene.updateMatrixWorld(true)
        p.update = tp.RenderBatchingPlugin.prototype.update // as in a viewer
        // the three.js here has Object3D.drawnBy (three-modded with repalash/three.js-modded#34)
        expect(tp.RenderBatchingPlugin.supported).toBe(true)
        {
            const render = () => {
                p.update() // preRender
                viewer.scene.updateMatrixWorld() // WebGLRenderer.render
                viewer.scene.onBeforeRender({}, viewer.scene, {}, null)
            }
            render()
            const batch = meshes[0].drawnBy as any
            const version = batch.instanceMatrix.version
            render()
            render()
            expect(batch.instanceMatrix.version).toBe(version)
            meshes[2].position.x = 7
            render()
            expect(batch.instanceMatrix.version).toBe(version + 1)
            markMembers(p)
            // the instance buffer is float32
            expect(drawnMatrix(meshes[2]).elements.every((v, k) => Math.abs(v - meshes[2].matrixWorld.elements[k]) < 1e-5)).toBe(true)
            p.onRemove(viewer)
            // the scene's own onBeforeRender is back
            expect(viewer.scene.onBeforeRender).toBe(Object3D.prototype.onBeforeRender)
        }
    })

    test('a change rebuilds only the batches whose meshes changed', () => {
        const {viewer, modelRoot} = makeViewer()
        const g1 = triangleGeometry(), g2 = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const a = [0, 1].map(i => mesh(g1, m, i))
        const b = [2, 3].map(i => mesh(g2, m, i))
        modelRoot.add(...a, ...b)
        const p = makePlugin(viewer)
        step(p, viewer)
        const batchA = a[0].drawnBy, batchB = b[0].drawnBy
        // a copy (as duplicate does: clone shares the geometry and the material) joins the group of b
        const copy = b[0].clone()
        modelRoot.add(copy)
        step(p, viewer)
        expect(a[0].drawnBy).toBe(batchA)
        expect(b[0].drawnBy).not.toBe(batchB)
        expect(copy.drawnBy).toBe(b[0].drawnBy)
        expect((batchB as any).parent).toBe(null) // the old batch is gone
        // removed again (undo)
        copy.removeFromParent()
        step(p, viewer)
        expect(copy.drawnBy).toBe(null)
        expect(p.batchedCount).toBe(4)
    })

    test('chunks: meshes far apart are in different batches in fixed mode', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const near = [0, 1].map(i => mesh(g, m, i))
        const far = [100, 101].map(i => mesh(g, m, i))
        modelRoot.add(...near, ...far)
        const p = makePlugin(viewer, x => {
            x.chunkMode = 'fixed'
            x.chunkSize = 10
        })
        step(p, viewer)
        expect(p.batchCount).toBe(2)
        expect(near[0].drawnBy).toBe(near[1].drawnBy)
        expect(near[0].drawnBy).not.toBe(far[0].drawnBy)
        p.chunkMode = 'auto' // bounds 1..103 along x: 4 cells of 25.5 from x = 1, the near pair in the first, the far one in the last
        step(p, viewer)
        expect(p.batchCount).toBe(2)
        p.chunkMode = 'none'
        step(p, viewer)
        expect(p.batchCount).toBe(1)
    })

    test('the largest subtrees that the batches draw whole are marked proxiedSubtree; a light, an unbatched mesh or a selection unmarks them', () => {
        const {viewer, modelRoot, selected} = makeViewer()
        const trunk = triangleGeometry(), leaves = triangleGeometry()
        const bark = new tp.PhysicalMaterial(), leaf = new tp.PhysicalMaterial()
        // a placed copy of a two-mesh model, as a model root with two meshes
        const tree = (x: number) => {
            const o = new Object3D()
            o.position.x = x
            o.add(mesh(trunk, bark), mesh(leaves, leaf))
            return o
        }
        const forest = new Object3D()
        const trees = [0, 1, 2, 3].map(i => tree(i * 3))
        forest.add(...trees)
        const lamp = new Object3D()
        ;(lamp as any).isLight = true
        modelRoot.add(forest, lamp)
        const p = makePlugin(viewer)
        step(p, viewer)
        // the model root has a light: the forest is the largest subtree drawn whole
        expect(forest.proxiedSubtree).toBe(true)
        expect(modelRoot.proxiedSubtree).toBe(false)
        expect(trees.some(t => t.proxiedSubtree)).toBe(false)
        // without the light, the whole model root
        lamp.removeFromParent()
        step(p, viewer)
        expect(modelRoot.proxiedSubtree).toBe(true)
        expect(forest.proxiedSubtree).toBe(false)
        // a unique mesh in the forest is drawn by itself: the trees are marked one by one
        const unique = mesh(triangleGeometry(), bark)
        forest.add(unique)
        step(p, viewer)
        expect(modelRoot.proxiedSubtree).toBe(false)
        expect(forest.proxiedSubtree).toBe(false)
        expect(trees.every(t => t.proxiedSubtree)).toBe(true)
        // a selected tree is drawn by itself (the outline): not marked
        selected.push(trees[1])
        step(p, viewer)
        expect(trees[1].proxiedSubtree).toBe(false)
        expect(trees[1].children.every(c => !c.drawnBy)).toBe(true)
        expect(trees[0].proxiedSubtree).toBe(true)
        // removed: no marks left
        p.onRemove(viewer)
        let marked = 0
        modelRoot.traverse(o => { if (o.proxiedSubtree) marked++ })
        expect(marked).toBe(0)
    })

    test('meshes in a static subtree are checked for moves only after a change in the scene or refresh()', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const world = new Object3D()
        world.matrixWorldStatic = true
        const still = [0, 1, 2].map(i => mesh(g, m, i))
        world.add(...still)
        const moving = [3, 4].map(i => mesh(g, m, i))
        modelRoot.add(world, ...moving)
        const p = makePlugin(viewer)
        step(p, viewer)
        markMembers(p)
        expect(still[0].drawnBy).toBe(moving[0].drawnBy) // one batch: static or not is not in the key
        expect(drawnMatrix(still[1]).elements[12]).toBeCloseTo(1)
        const batch = still[0].drawnBy as any
        // the static members are not read in a frame without a change
        const reads = {n: 0}
        for (const o of still) {
            const w = o.matrixWorld
            Object.defineProperty(o, 'matrixWorld', {configurable: true, get: () => {
                reads.n++
                return w
            }})
        }
        viewer.scene.updateMatrixWorld()
        p._sync()
        expect(reads.n).toBe(0)
        // moved in code, its world matrix updated by hand: not seen until a change is signalled
        still[1].position.x = 20
        still[1].updateMatrixWorld()
        moving[1].position.x = 30
        viewer.scene.updateMatrixWorld()
        p._sync()
        expect(drawnMatrix(moving[1]).elements[12]).toBeCloseTo(30) // a dynamic one follows at once
        expect(drawnMatrix(still[1]).elements[12]).toBeCloseTo(1)
        viewer.scene.dispatchEvent({type: 'sceneUpdate'})
        p._sync()
        expect(reads.n).toBeGreaterThan(0)
        expect(drawnMatrix(still[1]).elements[12]).toBeCloseTo(20)
        expect(still[1].drawnBy).toBe(batch)
        // and refresh()
        still[2].position.x = 40
        still[2].updateMatrixWorld()
        p.refresh()
        p._sync()
        expect(drawnMatrix(still[2]).elements[12]).toBeCloseTo(40)
    })

    test('disabled, or removed: no batch, no drawnBy, the group leaves the scene', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const meshes = [0, 1, 2].map(i => mesh(g, m, i))
        modelRoot.add(...meshes)
        const p = makePlugin(viewer)
        step(p, viewer)
        expect(p.batchedCount).toBe(3)
        p.enabled = false
        p.update()
        expect(p.batchCount).toBe(0)
        expect(meshes.every(o => !o.drawnBy)).toBe(true)
        p.enabled = true
        step(p, viewer)
        expect(p.batchedCount).toBe(3)
        p.onRemove(viewer)
        expect(meshes.every(o => !o.drawnBy)).toBe(true)
        expect(p.root.parent).toBe(null)
        expect(p.root.children.length).toBe(0)
        // the meshes keep their geometry and material
        expect(meshes.every(o => o.geometry === g && o.material === m)).toBe(true)
    })
})

/** A tree with three levels: two meshes, one mesh, nothing (past the last distance) */
function lodTree(x: number, z: number, geo: BufferGeometry[], mat: any[], hysteresis = 0.1) {
    const lod = new LOD()
    lod.position.set(x, 0, z)
    const l0 = new Object3D()
    l0.add(new Mesh(geo[0], mat[0]), new Mesh(geo[1], mat[1]))
    l0.children[1].position.y = 2
    lod.addLevel(l0, 0, hysteresis)
    lod.addLevel(new Mesh(geo[2], mat[0]), 20, hysteresis)
    lod.addLevel(new Object3D(), 50, hysteresis)
    return lod
}

/** The instance matrices of the first count instances of an InstancedMesh, as strings, sorted */
function instances(batch: any) {
    const out: string[] = []
    const m = new Matrix4()
    for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, m)
        out.push(m.elements.map((v: number) => v.toFixed(3)).join(','))
    }
    return out.sort()
}

describe('RenderBatchingPlugin LOD batches', {timeout}, () => {
    const geo = () => [triangleGeometry(), triangleGeometry(), triangleGeometry()]
    const mat = () => [new tp.PhysicalMaterial(), new tp.PhysicalMaterial()]

    test('copies of a LOD form one LOD batch: a mesh per level part; the LOD is skipped by the renderer', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = geo(), m = mat()
        const trees = [0, 1, 2, 3, 4].map(i => lodTree(i * 10, 0, g, m))
        modelRoot.add(...trees)
        const p = makePlugin(viewer)
        step(p, viewer)
        expect(p.batchCount).toBe(1)
        expect(p.batchedLodCount).toBe(5)
        expect(p.batchedCount).toBe(0) // no mesh batch: the levels are not batched one by one
        const b = p._lodBatches[0]
        expect(b.levels.map((l: any) => l.parts.length)).toEqual([2, 1, 0])
        for (const t of trees) {
            const parts = [t.levels[0].object.children[0], t.levels[0].object.children[1], t.levels[1].object]
            expect(parts.map(o => o.drawnBy)).toEqual([b.levels[0].parts[0], b.levels[0].parts[1], b.levels[1].parts[0]])
        }
        expect(p.getBatch(trees[2].levels[1].object)).toBe(b.levels[1].parts[0])
        // all the model is drawn by the batches: the model root is skipped, LODs included
        expect(modelRoot.proxiedSubtree).toBe(true)
        // another object makes the LODs the marked subtrees
        modelRoot.add(mesh(triangleGeometry(), m[0]))
        step(p, viewer)
        expect(modelRoot.proxiedSubtree).toBe(false)
        expect(trees.every(t => t.proxiedSubtree)).toBe(true)
    })

    test('each copy is at the level LOD.update picks (hysteresis included), and the instances are the meshes of the copies at that level', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = geo(), m = mat()
        const trees: LOD[] = []
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) trees.push(lodTree(i * 12, j * 12, g, m, 0.15))
        // a reference copy of each, updated by three.js
        const refs = trees.map(t => {
            const r = lodTree(t.position.x, t.position.z, g, m, 0.15)
            r.updateMatrixWorld(true)
            return r
        })
        modelRoot.add(...trees)
        const p = makePlugin(viewer)
        step(p, viewer)
        const b = p._lodBatches[0]
        const camera = scene.mainCamera as PerspectiveCamera
        // a path in and out, past each distance both ways, and a zoom
        const path: [number, number, number, number][] = []
        // from far away (every copy at the empty level: the batch is skipped while its chunk stays past 50 m), in
        for (let k = 0; k <= 40; k++) path.push([-260 + k * 5, 4, 30, 1])
        for (let k = 0; k <= 60; k++) path.push([-60 + k * 3, 4, 30, 1])
        for (let k = 0; k <= 60; k++) path.push([120 - k * 3, 4, 30 + Math.sin(k / 5) * 40, k > 40 ? 2 : 1])
        let moves = 0, skipped = 0
        const pick = p._pickLevel.bind(p)
        let picks = 0
        p._pickLevel = (...a: any[]) => {
            picks++
            return pick(...a)
        }
        for (const [x, y, z, zoom] of path) {
            picks = 0
            camera.position.set(x, y, z)
            camera.zoom = zoom
            camera.updateMatrixWorld(true)
            const before = Array.from(b.level)
            p._sync()
            refs.forEach(r => r.update(camera))
            trees.forEach((t, i) => {
                expect(b.level[i]).toBe(refs[i].getCurrentLevel())
                // the copy is left as LOD.update leaves it
                expect(t.getCurrentLevel()).toBe(refs[i].getCurrentLevel())
                expect(t.levels.map(l => l.object.visible)).toEqual(refs[i].levels.map(l => l.object.visible))
            })
            moves += before.filter((l, i) => l !== b.level[i]).length
            if (picks === 0) skipped++
            // the instances of each level part: the world matrices of that part of the copies at the level
            b.levels.forEach((lv: any, l: number) => lv.parts.forEach((part: any, k: number) => {
                const at = trees.filter((_, i) => b.level[i] === l)
                expect(part.count).toBe(at.length)
                expect(part.visible).toBe(at.length > 0)
                const want = at.map((_, n) => b.parts[trees.indexOf(at[n])][l][k].matrixWorld.elements.map((v: number) => v.toFixed(3)).join(',')).sort()
                expect(instances(part)).toEqual(want)
            }))
        }
        expect(moves).toBeGreaterThan(36) // the path changed levels many times
        expect(skipped).toBeGreaterThan(10) // and the far frames picked no level

        // a copy that moves while the batch is skipped picks its level in the same sync
        camera.position.set(-400, 4, 30)
        camera.zoom = 1
        camera.updateMatrixWorld(true)
        p._sync()
        expect(Array.from(b.level).every(l => l === 2)).toBe(true)
        trees[7].position.set(-395, 0, 30)
        refs[7].position.copy(trees[7].position)
        viewer.scene.updateMatrixWorld(true)
        refs[7].updateMatrixWorld(true)
        p._sync()
        refs[7].update(camera)
        expect(b.level[7]).toBe(0)
        expect(refs[7].getCurrentLevel()).toBe(0)
        expect(b.levels[0].parts[0].count).toBe(1)
        expect(instances(b.levels[0].parts[1])).toEqual([trees[7].levels[0].object.children[1].matrixWorld.elements.map(v => v.toFixed(3)).join(',')])
        // and the bounds follow it
        expect(b.levels[0].parts[0].boundingBox.min.x).toBeLessThan(-390)
    })

    test('a batch skips the level picks only while no copy can change level', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = geo(), m = mat()
        // five copies 1 m apart on x; levels at 0, 20 and 50 m (hysteresis 0.2)
        const trees = [0, 1, 2, 3, 4].map(i => lodTree(i, 0, g, m, 0.2))
        modelRoot.add(...trees)
        const p = makePlugin(viewer)
        step(p, viewer)
        const b = p._lodBatches[0]
        const camera = scene.mainCamera as PerspectiveCamera
        const pick = p._pickLevel.bind(p)
        let picks = 0
        p._pickLevel = (...a: any[]) => {
            picks++
            return pick(...a)
        }
        const at = (x: number) => {
            camera.position.set(x, 0, 0)
            camera.updateMatrixWorld(true)
            picks = 0
            p._sync()
            return Array.from(b.level)
        }
        expect(at(-30)).toEqual([1, 1, 1, 1, 1]) // 30 to 34 m
        // 17.5 to 21.5 m: inside the hysteresis of level 1 (down at 16 m): all stay, no pick
        expect(at(-17.5)).toEqual([1, 1, 1, 1, 1])
        expect(picks).toBe(0)
        expect(at(-10)).toEqual([0, 0, 0, 0, 0]) // 10 to 14 m
        // 17 to 21 m: the nearest still before 20 m, the farthest past it: picked one by one
        expect(at(-17)).toEqual([0, 0, 0, 1, 1])
        expect(picks).toBe(5)
    })

    test('static LOD copies in a still batch are not read in a frame; a change in the scene checks them', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = geo(), m = mat()
        const world = new Object3D()
        world.matrixWorldStatic = true
        const trees = [0, 1, 2, 3].map(i => lodTree(i, 0, g, m, 0))
        world.add(...trees)
        modelRoot.add(world)
        const camera = scene.mainCamera as PerspectiveCamera
        camera.position.set(-200, 0, 0)
        camera.updateMatrixWorld(true)
        const p = makePlugin(viewer)
        step(p, viewer)
        const b = p._lodBatches[0]
        expect(Array.from(b.level)).toEqual([2, 2, 2, 2])
        const moved = p._moved.bind(p)
        let checks = 0
        p._moved = (...a: any[]) => {
            checks++
            return moved(...a)
        }
        viewer.scene.updateMatrixWorld()
        p._sync()
        expect(checks).toBe(0)
        // a copy brought to the camera, signalled by a change: picks level 0
        trees[2].position.set(-195, 0, 0)
        trees[2].updateMatrixWorld()
        p._sync()
        expect(b.level[2]).toBe(2) // not signalled yet
        viewer.scene.dispatchEvent({type: 'sceneUpdate'})
        p._sync()
        expect(checks).toBe(4)
        expect(b.level[2]).toBe(0)
        expect(b.levels[0].parts[0].count).toBe(1)
    })

    test('a level over maxTriangles is left to three.js: its copies are shown, culled and drawn by three.js, the other levels batched', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = geo(), m = mat()
        // level 0 of two triangles, over maxTriangles 1
        const big = new BufferGeometry()
        big.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3))
        big.setIndex([0, 1, 2, 2, 1, 3])
        const trees = [0, 1, 2].map(i => {
            const t = lodTree(i * 2, 0, [big, g[1], g[2]], m, 0)
            return t
        })
        modelRoot.add(...trees)
        const camera = scene.mainCamera as PerspectiveCamera
        camera.position.set(0, 0, 5)
        camera.updateMatrixWorld(true)
        const p = makePlugin(viewer, x => x.maxTriangles = 1)
        step(p, viewer)
        expect(p.batchedLodCount).toBe(3)
        const b = p._lodBatches[0]
        expect(b.levels.map((l: any) => l.own)).toEqual([true, false, false])
        expect(b.levels[0].parts.length).toBe(0)
        for (const t of trees) {
            expect(t.levels[0].object.children[0].drawnBy ?? null).toBe(null) // three.js draws it
            expect(t.levels[1].object.drawnBy).toBe(b.levels[1].parts[0])
            expect(t.proxiedSubtree).toBe(false) // walked: the renderer updates it and draws level 0
        }
        expect(modelRoot.proxiedSubtree).toBe(false)
        // near: level 0, shown for three.js; nothing in the batch's instances
        expect(Array.from(b.level)).toEqual([0, 0, 0])
        expect(trees.every(t => t.levels[0].object.visible && !t.levels[1].object.visible)).toBe(true)
        expect(b.levels[1].parts[0].count).toBe(0)
        // far: level 1 in the batch, level 0 hidden
        camera.position.set(0, 0, 30)
        camera.updateMatrixWorld(true)
        p._sync()
        expect(Array.from(b.level)).toEqual([1, 1, 1])
        expect(b.levels[1].parts[0].count).toBe(3)
        expect(trees.every(t => !t.levels[0].object.visible && t.levels[1].object.visible)).toBe(true)
        // a LOD with no level batched is not an LOD batch
        p.maxTriangles = 0
        step(p, viewer)
        expect(p.batchedLodCount).toBe(0)
    })

    test('a level change uploads only the instances that changed', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = geo(), m = mat()
        const trees = Array.from({length: 40}, (_, i) => lodTree(i * 100, 0, g, m, 0))
        modelRoot.add(...trees)
        const p = makePlugin(viewer)
        step(p, viewer) // the camera at the origin: tree 0 at level 0, the others past 50: the empty level
        const b = p._lodBatches[0]
        expect(b.levels[0].parts[0].count).toBe(1)
        expect(b.levels[2].slots.length).toBe(39)
        const part = b.levels[1].parts[0]
        const camera = scene.mainCamera as PerspectiveCamera
        // tree 20 at 30: level 1
        camera.position.set(2000 + 30, 0, 0)
        camera.updateMatrixWorld(true)
        const version = part.instanceMatrix.version
        let ranges: any[] = []
        const add = part.instanceMatrix.addUpdateRange.bind(part.instanceMatrix)
        part.instanceMatrix.addUpdateRange = (start: number, count: number) => {
            ranges.push({start, count})
            add(start, count)
        }
        p._sync()
        expect(b.level[20]).toBe(1)
        expect(part.count).toBe(1)
        expect(part.instanceMatrix.version).toBe(version + 1)
        expect(ranges).toEqual([{start: 0, count: 16}])
        // nothing changes: nothing uploaded
        ranges = []
        p._sync()
        expect(part.instanceMatrix.version).toBe(version + 1)
        expect(ranges).toEqual([])
        // a moved copy: its instance only, and the bounds follow
        trees[20].position.y = 5
        viewer.scene.updateMatrixWorld(true)
        p._sync()
        expect(ranges).toEqual([{start: 0, count: 16}])
        expect(part.boundingBox.max.y).toBeGreaterThan(5)
    })

    test('a LOD that cannot be batched keeps its meshes: none of them is batched one by one', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = geo(), m = mat()
        const trees = [0, 1, 2].map(i => lodTree(i * 10, 0, g, m))
        const glass = new tp.PhysicalMaterial({transparent: true, opacity: 0.5})
        ;(trees[0].levels[1].object as Mesh).material = glass
        const manual = lodTree(40, 0, g, m)
        manual.autoUpdate = false // a plain group: its visible meshes are batched as meshes
        modelRoot.add(...trees, manual)
        const p = makePlugin(viewer)
        step(p, viewer)
        expect(p.batchedLodCount).toBe(2)
        trees[0].traverse(o => expect(o.drawnBy ?? null).toBe(null))
        expect(trees[0].proxiedSubtree).toBe(false)
        // trees[0]: its transparent level is left to three.js, which makes it another key (alone: not batched)
        // the meshes of the manual LOD: no other mesh has their key (those of the copies are in the LOD batch)
        manual.traverse(o => expect(o.drawnBy ?? null).toBe(null))
        // a copy that turns autoUpdate off leaves its batch
        trees[1].autoUpdate = false
        p._sync()
        expect(p._needsCheck).toBe(true)
        step(p, viewer)
        expect(p.batchedLodCount).toBe(0) // one copy left: below minInstances
        // the two manual LODs now batch their visible meshes as meshes: trees[1] is at level 0 (as the batch left it),
        // the manual one shows all its levels
        const l0 = (t: LOD) => t.levels[0].object.children
        expect(l0(manual).every((o, k) => !!o.drawnBy && o.drawnBy === l0(trees[1])[k].drawnBy)).toBe(true)
        expect(trees[1].levels[1].object.visible).toBe(false)
        expect(manual.levels[1].object.drawnBy ?? null).toBe(null) // alone
    })

    test('removed: no batch, no drawnBy, the copies are drawn by the LOD again', () => {
        const {viewer, modelRoot} = makeViewer()
        const g = geo(), m = mat()
        const trees = [0, 1, 2].map(i => lodTree(i * 10, 0, g, m))
        modelRoot.add(...trees)
        const p = makePlugin(viewer)
        step(p, viewer)
        expect(p.batchedLodCount).toBe(3)
        p.onRemove(viewer)
        for (const t of trees) t.traverse(o => {
            expect(o.drawnBy ?? null).toBe(null)
            expect(o.proxiedSubtree).toBe(false)
        })
        expect(p.root.children.length).toBe(0)
    })
})

describe('RenderBatchingPlugin: heavy instances culled for each camera', {timeout}, () => {
    /** The instance matrices drawn now (the first count of the bound list), as strings, sorted */
    const drawn = (batch: any) => {
        const out: string[] = []
        const m = new Matrix4()
        const offset = batch.instanceMatrix.offset ?? 0
        for (let i = 0; i < batch.count; i++) {
            m.fromArray(batch.instanceMatrix.array, offset + i * 16)
            out.push(m.elements.map(v => v.toFixed(3)).join(','))
        }
        return out.sort()
    }
    /** A directional light whose shadow camera looks down at (x, z), 2 × half m wide */
    const sunAt = (x: number, z: number, half = 5) => {
        const sun = new DirectionalLight()
        sun.castShadow = true
        sun.position.set(x, 40, z)
        sun.target.position.set(x, 0, z)
        for (const k of ['left', 'bottom'] as const) sun.shadow.camera[k] = -half
        for (const k of ['right', 'top'] as const) sun.shadow.camera[k] = half
        sun.shadow.camera.updateProjectionMatrix()
        return sun
    }
    const key = (o: Object3D) => o.matrixWorld.elements.map(v => v.toFixed(3)).join(',')

    test('a batch of heavy meshes draws only the ones in view of each render\'s camera, and a shadow caster the ones a shadow camera sees', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const front = [-1, 0, 1].map(x => mesh(g, m, x))
        const behind = mesh(g, m, 0)
        behind.position.z = 30
        modelRoot.add(...front, behind)
        const camera = scene.mainCamera as PerspectiveCamera
        camera.position.set(0, 0, 10)
        camera.updateMatrixWorld(true)
        const p = makePlugin(viewer, x => x.cullTriangles = 1)
        step(p, viewer)
        const batch = front[0].drawnBy as any
        expect(behind.drawnBy).toBe(batch)
        const renderer = {userData: {}, shadowMap: {enabled: false}}
        p._cull(renderer, camera)
        expect(batch.count).toBe(3)
        expect(drawn(batch)).toEqual(front.map(key).sort())
        // the bounds are all the copies', not the drawn ones'
        expect(batch.boundingBox.max.z).toBeGreaterThan(29)
        // the same view: nothing uploaded again
        const version = batch.instanceMatrix.data.version
        p._cull(renderer, camera)
        expect(batch.instanceMatrix.data.version).toBe(version)
        // turned around: only the one behind
        camera.lookAt(0, 0, 40)
        camera.updateMatrixWorld(true)
        p._cull(renderer, camera)
        expect(drawn(batch)).toEqual([key(behind)])
        expect(batch.instanceMatrix.data.version).toBeGreaterThan(version)
        // GPU picking draws the meshes themselves: the batches are left as they are
        p._cull({userData: {drawProxiedObjects: true}}, camera)
        expect(drawn(batch)).toEqual([key(behind)])
    })

    test('a shadow caster draws in each shadow map only the instances that shadow camera sees (one list per camera)', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = triangleGeometry()
        const m = new tp.PhysicalMaterial()
        const front = [-1, 0, 1].map(x => mesh(g, m, x))
        const behind = mesh(g, m, 0)
        behind.position.z = 30
        const far = mesh(g, m, 60)
        modelRoot.add(...front, behind, far)
        const camera = scene.mainCamera as PerspectiveCamera
        camera.position.set(0, 0, 10)
        camera.updateMatrixWorld(true)
        const p = makePlugin(viewer, x => x.cullTriangles = 1)
        step(p, viewer)
        const batch = front[0].drawnBy as any
        batch.castShadow = true
        // two cascades: one over the front copies, one over the one behind; a light added after the build (outside the
        // model, as CascadedShadowsPlugin's) has its list from the next render on
        const near = sunAt(0, 0), back = sunAt(0, 30)
        scene.add(near, near.target)
        scene.updateMatrixWorld(true)
        const renderer = {userData: {}, shadowMap: {enabled: true}}
        p._cull(renderer, camera)
        scene.add(back, back.target)
        scene.updateMatrixWorld(true)
        p._cull(renderer, camera)
        const c = p._culled.get(batch)
        expect(c.views.length).toBe(3)
        const shadow = (light: any) => {
            batch.onBeforeShadow(null, batch, camera, light.shadow.camera)
            return drawn(batch)
        }
        expect(shadow(near)).toEqual(front.map(key).sort())
        expect(shadow(back)).toEqual([key(behind)])
        // after a shadow map the view's list again, and for the scene
        batch.onAfterShadow()
        expect(drawn(batch)).toEqual(front.map(key).sort())
        batch.onBeforeShadow(null, batch, camera, back.shadow.camera)
        batch.onBeforeRender()
        expect(drawn(batch)).toEqual(front.map(key).sort())
        // one upload of one buffer for the render; the same views: none
        const version = c.buffer.version
        p._cull(renderer, camera)
        expect(c.buffer.version).toBe(version)
        // a cascade's change uploads its list only
        c.buffer.clearUpdateRanges() // as three.js does once it uploaded them
        back.position.set(60, 40, 0)
        back.target.position.set(60, 0, 0)
        scene.updateMatrixWorld(true)
        p._cull(renderer, camera)
        expect(c.buffer.version).toBe(version + 1)
        expect(c.buffer.updateRanges).toEqual([{start: 2 * c.capacity * 16, count: 16}])
        expect(shadow(back)).toEqual([key(far)])
        // a point light (no frustum) draws all the copies
        const point = new PointLight()
        point.castShadow = true
        scene.add(point)
        p._cull(renderer, camera)
        expect(shadow(point).length).toBe(5)
        // a mesh that casts no shadow: the view's list for every shadow camera; shadows off: same
        batch.castShadow = false
        p._cull(renderer, camera)
        expect(shadow(back)).toEqual(front.map(key).sort())
        // a copy moves meanwhile: its shadow lists are written again when they are used
        front[0].position.x = -1.5
        viewer.scene.updateMatrixWorld(true)
        p._sync()
        p._cull(renderer, camera)
        batch.castShadow = true
        p._cull({userData: {}, shadowMap: {enabled: false}}, camera)
        expect(shadow(back)).toEqual(front.map(key).sort())
        p._cull(renderer, camera)
        expect(shadow(back)).toEqual([key(far)])
        expect(shadow(near)).toEqual(front.map(key).sort())
        // a render that draws no shadow map (threepipe draws them only when asked): the view's list only
        p._cull({userData: {}, shadowMap: {enabled: true, autoUpdate: false, needsUpdate: false}}, camera)
        expect(c.kept).toBe(1)
        p._cull({userData: {}, shadowMap: {enabled: true, autoUpdate: false, needsUpdate: true}}, camera)
        expect(c.kept).toBe(4)
        expect(shadow(back)).toEqual([key(far)])
        // a list that grows into places it never had: written (a shadow camera that sees nothing, then the first copy)
        const narrow = sunAt(200, 0, 0.3)
        scene.add(narrow, narrow.target)
        scene.updateMatrixWorld(true)
        p._cull(renderer, camera)
        expect(shadow(narrow)).toEqual([])
        narrow.position.set(0.2, 40, 0)
        narrow.target.position.set(0.2, 0, 0)
        scene.updateMatrixWorld(true)
        p._cull(renderer, camera)
        expect(shadow(narrow)).toEqual([key(front[0])])
    })

    test('a heavy LOD level is culled for each camera, the light ones by chunk', () => {
        const {viewer, modelRoot, scene} = makeViewer()
        const g = [triangleGeometry(), triangleGeometry(), triangleGeometry()], m = [new tp.PhysicalMaterial(), new tp.PhysicalMaterial()]
        const big = new BufferGeometry()
        big.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3))
        big.setIndex([0, 1, 2, 2, 1, 3])
        const trees = [-4, 0, 4].map(x => lodTree(x, 0, [big, g[1], g[2]], m, 0))
        const back = lodTree(0, 0, [big, g[1], g[2]], m, 0)
        back.position.z = 14
        modelRoot.add(...trees, back)
        const camera = scene.mainCamera as PerspectiveCamera
        camera.position.set(0, 0, 10)
        camera.updateMatrixWorld(true)
        // level 0 (2 triangles) culled per camera, level 1 (1 triangle) by chunk
        const p = makePlugin(viewer, x => x.cullTriangles = 2)
        step(p, viewer)
        const b = p._lodBatches[0]
        expect(Array.from(b.level)).toEqual([0, 0, 0, 0]) // all within 20 m
        const l0 = b.levels[0].parts[0], l1 = b.levels[1].parts[0]
        expect(p._culled.has(l0)).toBe(true)
        expect(p._culled.has(l1)).toBe(false)
        p._cull({userData: {}, shadowMap: {enabled: false}}, camera)
        expect(l0.count).toBe(3) // the one behind the camera is not drawn
        expect(drawn(l0)).toEqual(trees.map(t => key(t.levels[0].object.children[0])).sort())
        // the back copy moves away to level 1: the culled level keeps the others
        back.position.z = 40
        viewer.scene.updateMatrixWorld(true)
        p._sync()
        p._cull({userData: {}, shadowMap: {enabled: false}}, camera)
        expect(b.level[3]).toBe(1)
        expect(l0.count).toBe(3)
        expect(l1.count).toBe(1)
    })
})
