/**
 * The selection condition of the PickingPlugin (`isPickable`): `userData.userSelectable === false`,
 * `userData.bboxVisible === false` and `visible = false` on the hit object or on any of its parents keep it out of the
 * selection; a widget's handle selects as its widget does.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {Mesh, MeshBasicMaterial, Object3D} from 'three'

// Deferred import: threepipe core has circular static-init dependencies that only resolve once the graph is loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

/** A scene root, a model root in it and a group in that (all `assetType` model, as the viewer upgrades them) */
function tree() {
    const scene = new Object3D() as any
    scene.assetType = 'model'
    const modelRoot = new Object3D() as any
    scene.add(modelRoot)
    const group = new Object3D() as any
    group.assetType = 'model'
    modelRoot.add(group)
    return {scene, modelRoot, group}
}

function mesh(parent: Object3D) {
    const m = new Mesh(undefined, new MeshBasicMaterial()) as any
    m.assetType = 'model'
    parent.add(m)
    return m
}

describe('PickingPlugin isPickable', () => {
    test('a mesh with a material in a model is pickable', () => {
        const {group} = tree()
        expect(tp.isPickable(mesh(group))).toBe(true)
    })

    test('userSelectable false on the mesh itself keeps it out', () => {
        const {group} = tree()
        const m = mesh(group)
        m.userData.userSelectable = false
        expect(tp.isPickable(m)).toBe(false)
    })

    test('userSelectable false on a parent keeps the meshes inside it out', () => {
        const {group} = tree()
        const m = mesh(group)
        group.userData.userSelectable = false
        expect(tp.isPickable(m)).toBe(false)
    })

    test('bboxVisible false or a hidden parent keeps it out', () => {
        const a = tree(), b = tree()
        const m1 = mesh(a.group), m2 = mesh(b.group)
        m1.userData.bboxVisible = false
        b.group.visible = false
        expect(tp.isPickable(m1)).toBe(false)
        expect(tp.isPickable(m2)).toBe(false)
    })

    test('a group without a material is pickable only with userSelectable true (a text wrapper)', () => {
        const {group} = tree()
        expect(tp.isPickable(group)).toBe(false)
        group.userData.userSelectable = true
        expect(tp.isPickable(group)).toBe(true)
    })

    test('a handle of a widget follows its widget', () => {
        const {scene} = tree()
        const widget = new Object3D() as any
        widget.assetType = 'widget'
        scene.add(widget)
        const handle = mesh(widget)
        handle.assetType = undefined
        expect(tp.isPickable(handle)).toBe(true)
        widget.userData.bboxVisible = false // as the transform and pivot controls set it
        expect(tp.isPickable(handle)).toBe(false)
    })
})

describe('PickingPlugin userData.selectWhole', () => {
    test('a click on a part selects the nearest parent marked selectWhole, else the part', () => {
        const {group} = tree()
        const inner = new Object3D() as any
        group.add(inner)
        const m = mesh(inner)
        expect(tp.selectWholeTarget(m)).toBe(m)
        group.userData.selectWhole = true
        expect(tp.selectWholeTarget(m)).toBe(group)
        inner.userData.selectWhole = true
        expect(tp.selectWholeTarget(m)).toBe(inner) // the nearest
    })

    test('the hit event selects the marked parent; a widget still selects its object', () => {
        const {group} = tree()
        group.userData.selectWhole = true
        const m = mesh(group)
        const plugin = new tp.PickingPlugin() as any
        plugin._viewer = {}
        plugin._picker = {pickingMode: 'auto', selectionMode: 'object'}
        const hit = {type: 'hitObject', intersects: {selectedObject: m}} as any
        plugin._onObjectHit(hit)
        expect(hit.intersects.selectedObject).toBe(group)
        // picking a material (or a geometry, a texture) keeps the part: the material is the part's
        plugin._picker.selectionMode = 'material'
        const hitMat = {type: 'hitObject', intersects: {selectedObject: m}} as any
        plugin._onObjectHit(hitMat)
        expect(hitMat.intersects.selectedObject).toBe(m)
        plugin._picker.selectionMode = 'object'
        // a widget of another object, under a marked parent: its object, as before
        const target = mesh(tree().group)
        const widget = new Object3D() as any
        widget.assetType = 'widget'
        widget.object = target
        group.add(widget)
        const part = mesh(widget)
        const hit2 = {type: 'hitObject', intersects: {selectedObject: part}} as any
        plugin._onObjectHit(hit2)
        expect(hit2.intersects.selectedObject).toBe(target)
    })
})
