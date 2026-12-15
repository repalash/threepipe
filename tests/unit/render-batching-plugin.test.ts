/**
 * RenderBatchingPlugin: which meshes share a batch (the key), which are left out, that the instances are the world
 * matrices of their meshes (mirrored ones through a mirrored batch), that a moved mesh moves its instance, that a change
 * rebuilds only the batches that changed, and that removing the plugin leaves the scene as it was. No WebGL: the
 * plugin's own steps are called with a viewer that has what it reads. The renderer side (three-modded leaving out an
 * object with `drawnBy`) is checked in the render-batching example.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {Box3, BufferAttribute, BufferGeometry, EventDispatcher, Matrix4, Mesh, Object3D} from 'three'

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
