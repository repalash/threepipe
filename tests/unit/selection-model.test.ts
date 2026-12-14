import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest'
import {Box3, BoxGeometry, BufferGeometry, DirectionalLight, EventDispatcher, Group, InstancedMesh, Line, LineBasicMaterial, Matrix4, Mesh, MeshBasicMaterial, Object3D, OrthographicCamera, PerspectiveCamera, Points, PointsMaterial, Vector3} from 'three'
import {JSUndoManager} from 'ts-browser-helpers'
import {IObject3D, ObjectPicker, ViewerActions} from 'threepipe'
import {
    childTargets,
    contentChildren,
    hasContent,
    isFrame,
    parentTarget,
    resolveTarget,
    scopeObjects,
    selectionLevels,
    siblingTarget,
    toggleSelected,
} from '../../plugins/tweakpane-editor/src/selection/selectionHierarchy'
import {SelectionUxPlugin} from '../../plugins/tweakpane-editor/src/selection/SelectionUxPlugin'
import {boxInfo, boxScreenRect, frontFaces, localBox, screenRect, toScreen} from '../../plugins/tweakpane-editor/src/selection/selectionBox'
import {ElementPool} from '../../plugins/tweakpane-editor/src/selection/ElementPool'
import {TransformControls} from '../../src/three/controls/TransformControls'

const geometry = new BoxGeometry(0.5, 0.5, 0.5)
const material = new MeshBasicMaterial()

function mesh(name: string, x = 0, y = 0, z = 0, size = 1) {
    const m = new Mesh(geometry, material)
    m.name = name
    m.position.set(x, y, z)
    m.scale.setScalar(size)
    return m as any as IObject3D
}

function group(name: string, ...children: Object3D[]) {
    const g = new Group()
    g.name = name
    g.add(...children)
    return g as any as IObject3D
}

/**
 * root > Ring > Band, Head > (Gem > Crown, Pavilion), (Prongs > Prong 1, Prong 2)
 *      > Scene > root > Watch > Case, Dial (glTF wrappers)
 *      > Stand
 */
function jewellery() {
    const s = {
        band: mesh('Band'), crown: mesh('Crown'), pavilion: mesh('Pavilion'), prong1: mesh('Prong 1'), prong2: mesh('Prong 2'),
        case: mesh('Case'), dial: mesh('Dial'), stand: mesh('Stand'),
    } as Record<string, IObject3D>
    s.gem = group('Gem', s.crown, s.pavilion)
    s.prongs = group('Prongs', s.prong1, s.prong2)
    s.head = group('Head', s.gem, s.prongs)
    s.ring = group('Ring', s.band, s.head)
    s.watch = group('Watch', s.case, s.dial)
    s.watchRoot = group('root', s.watch)
    s.watchScene = group('Scene', s.watchRoot)
    s.root = group('modelRoot', s.ring, s.watchScene, s.stand)
    return s
}

describe('selection hierarchy', () => {
    test('levels go from the top down; a group with a single child is one level with it', () => {
        const s = jewellery()
        expect(selectionLevels(s.root, s.crown)).toEqual([[s.ring], [s.head], [s.gem], [s.crown]])
        expect(selectionLevels(s.root, s.case)).toEqual([[s.watchScene, s.watchRoot, s.watch], [s.case]])
        expect(selectionLevels(s.root, s.watchRoot)).toEqual([[s.watchScene, s.watchRoot]]) // down to the node only
        expect(selectionLevels(s.root, s.root)).toEqual([])
        expect(selectionLevels(s.root, mesh('Outside'))).toEqual([])
    })

    test('helpers and empty groups are not content', () => {
        const s = jewellery()
        const light = new DirectionalLight() as any as IObject3D
        light.add(light.target) // the target child of a light
        const hidden = mesh('Not selectable')
        hidden.userData.userSelectable = false
        const empty = group('Empty')
        s.ring.add(light, hidden, empty)
        expect(contentChildren(light)).toEqual([])
        expect(contentChildren(s.ring)).toEqual([s.band, s.head, light, empty])
        expect(hasContent(light)).toBe(true)
        expect(hasContent(empty)).toBe(false)
        expect(childTargets(s.root, [s.ring])).toEqual([s.band, s.head, light])
    })

    test('nothing inside an object that cannot be selected is selected (as in the PickingPlugin); a hidden single child does not merge', () => {
        const a = mesh('A'), b = mesh('B'), c = mesh('C'), d = mesh('D'), e = mesh('E')
        const locked = group('Locked', a, b)
        locked.userData.userSelectable = false
        const hidden = group('Hidden', c, d)
        hidden.visible = false
        const wrapper = group('Wrapper', hidden)
        const outer = group('Outer', locked, e)
        const root = group('modelRoot', outer, wrapper)
        expect(selectionLevels(root, a)).toEqual([])
        expect(selectionLevels(root, locked)).toEqual([])
        expect(resolveTarget(root, [], a, false, false)).toBe(null) // not the locked group, and not its parts
        expect(resolveTarget(root, [], a, true, false)).toBe(null)
        // Enter, Tab and Ctrl+A do not reach them either; Outer is a wrapper of E only
        expect(selectionLevels(root, e)).toEqual([[outer, e]])
        expect(childTargets(root, [outer])).toEqual([])
        expect(scopeObjects(root, [])).toEqual([outer, wrapper])
        // a hidden group, and a group without a box, are left out the same way (as in the PickingPlugin)
        expect(selectionLevels(root, c)).toEqual([])
        expect(childTargets(root, [wrapper])).toEqual([]) // Enter: the parts of the hidden group are not shown
        expect(childTargets(root, [hidden])).toEqual([]) // a selected group hidden later (H): Enter does not reach its parts
        hidden.visible = true
        expect(childTargets(root, [hidden])).toEqual([c, d])
        expect(selectionLevels(root, c)).toEqual([[wrapper, hidden], [c]])
        hidden.userData.bboxVisible = false
        expect(selectionLevels(root, c)).toEqual([])
        expect(childTargets(root, [wrapper])).toEqual([])
    })

    test('a frame: a file root, or the only top-level object with meshes, with two or more parts', () => {
        const s = jewellery()
        expect(isFrame(s.root, s.ring)).toBe(false) // other top-level objects have meshes
        expect(isFrame(s.root, s.watchScene)).toBe(false)
        s.watchScene.userData.gltfAsset = {} // an imported glTF root
        expect(isFrame(s.root, s.watchScene)).toBe(true)
        expect(isFrame(s.root, s.watch)).toBe(false) // not at the top level

        const only = jewellery()
        only.root.remove(only.watchScene, only.stand)
        expect(isFrame(only.root, only.ring)).toBe(true)
        only.ring.remove(only.head)
        expect(isFrame(only.root, only.ring)).toBe(false) // one part only
    })

    test('a top-level group without meshes is not a frame, also when one other top-level object has meshes', () => {
        const s = jewellery()
        s.root.remove(s.watchScene, s.stand) // the ring is the only top-level object with meshes
        const lights = group('Lights', new DirectionalLight() as any, new DirectionalLight() as any)
        s.root.add(lights)
        expect(isFrame(s.root, s.ring)).toBe(true)
        expect(isFrame(s.root, lights)).toBe(false)
        const light = lights.children[0] as IObject3D
        expect(resolveTarget(s.root, [], light, false, false)).toBe(lights) // the group, not one light in it
    })

    test('resolveTarget: group first, deep, drill and siblings', () => {
        const s = jewellery()
        const r = (leaf: IObject3D, selected: IObject3D[], deep = false, drill = false) => resolveTarget(s.root, selected, leaf, deep, drill)
        // group first
        expect(r(s.crown, [])).toBe(s.ring)
        expect(r(s.case, [])).toBe(s.watchScene) // the outermost of the wrapper chain
        // deep (Ctrl+click): the leaf
        expect(r(s.crown, [], true)).toBe(s.crown)
        // the selected group stays; drill goes one level deeper each time
        expect(r(s.crown, [s.ring])).toBe(s.ring)
        expect(r(s.crown, [s.ring], false, true)).toBe(s.head)
        expect(r(s.crown, [s.head], false, true)).toBe(s.gem)
        expect(r(s.crown, [s.gem], false, true)).toBe(s.crown)
        expect(r(s.crown, [s.crown], false, true)).toBe(s.crown) // the deepest level
        expect(r(s.case, [s.watchScene], false, true)).toBe(s.case) // a chain is one level
        // a part of the same group as the selection: that part
        expect(r(s.prong1, [s.gem])).toBe(s.prongs)
        expect(r(s.pavilion, [s.crown])).toBe(s.pavilion)
        // outside the group of the selection: the top level
        expect(r(s.stand, [s.crown])).toBe(s.stand)
        expect(r(s.case, [s.crown])).toBe(s.watchScene)
        // a frame passes the click to its part
        s.watchScene.userData.gltfAsset = {}
        expect(r(s.dial, [])).toBe(s.dial)
        expect(r(mesh('Outside'), [])).toBe(null)
    })

    test('parent, children and siblings', () => {
        const s = jewellery()
        expect(parentTarget(s.root, [s.crown, s.stand])).toBe(s.gem) // of the primary selection
        expect(parentTarget(s.root, [s.ring])).toBe(null)
        expect(parentTarget(s.root, [])).toBe(null)
        expect(childTargets(s.root, [s.head])).toEqual([s.gem, s.prongs])
        expect(childTargets(s.root, [s.watchScene])).toEqual([s.case, s.dial])
        expect(childTargets(s.root, [s.crown])).toEqual([])

        expect(siblingTarget(s.root, [s.prong1], 1)).toBe(s.prong2)
        expect(siblingTarget(s.root, [s.prong2], 1)).toBe(s.prong1) // wraps around
        expect(siblingTarget(s.root, [s.prong1], -1)).toBe(s.prong2)
        expect(siblingTarget(s.root, [], 1)).toBe(s.ring)
        expect(siblingTarget(s.root, [], -1)).toBe(s.stand)
        // an object inside a chain (selected in a layers panel) counts as the chain's outermost object
        expect(siblingTarget(s.root, [s.watch], 1)).toBe(s.stand)
        expect(siblingTarget(s.root, [s.watchRoot], -1)).toBe(s.ring)
    })

    test('scope: the level of the selection; with nothing selected the top level, a frame stands for its parts', () => {
        const s = jewellery()
        expect(scopeObjects(s.root, [s.crown])).toEqual([s.crown, s.pavilion])
        expect(scopeObjects(s.root, [s.case])).toEqual([s.case, s.dial])
        expect(scopeObjects(s.root, [s.ring])).toEqual([s.ring, s.watchScene, s.stand])
        s.stand.visible = false
        expect(scopeObjects(s.root, [])).toEqual([s.ring, s.watchScene])
        s.watchScene.userData.gltfAsset = {}
        expect(scopeObjects(s.root, [])).toEqual([s.ring, s.case, s.dial])
    })

    test('Shift: toggle, an added object becomes the primary', () => {
        const s = jewellery()
        expect(toggleSelected([s.ring], s.stand)).toEqual([s.stand, s.ring])
        expect(toggleSelected([s.stand, s.ring], s.stand)).toEqual([s.ring])
    })
})

describe('selection box', () => {
    const point = () => 0.1

    test('one object: its own box turns with it (local), or the box on the world axes', () => {
        const m = new Mesh(new BoxGeometry(1, 2, 3), material) as any as IObject3D
        m.position.set(5, 0, 0)
        m.rotation.y = Math.PI / 2
        const local = boxInfo([m], 'local', point)
        expect(local.size.toArray().map(v => +v.toFixed(5))).toEqual([1, 2, 3])
        expect(local.center.toArray().map(v => +v.toFixed(5))).toEqual([5, 0, 0])
        expect(local.axes[0].toArray().map(v => +v.toFixed(5))).toEqual([0, 0, -1]) // the x axis of the mesh
        const world = boxInfo([m], 'world', point)
        expect(world.size.toArray().map(v => +v.toFixed(5))).toEqual([3, 2, 1])
        expect(world.base.toArray().map(v => +v.toFixed(5))).toEqual([5, -1, 0])
    })

    test('what is drawn: hidden parts and helpers are left out; a light inside is a small cube; an empty object is a cube', () => {
        const a = mesh('A', 0, 0, 0), hidden = mesh('Hidden', 10, 0, 0)
        hidden.visible = false
        const light = new DirectionalLight() as any as IObject3D
        light.position.set(0, 3, 0)
        light.add(light.target) // a helper: its target
        light.target.position.set(0, -50, 0)
        const g = group('G', a, hidden, light)
        const b = localBox(g, point)
        expect(b.min.toArray().map(v => +v.toFixed(5))).toEqual([-0.25, -0.25, -0.25])
        expect(b.max.toArray().map(v => +v.toFixed(5))).toEqual([0.25, 3.05, 0.25])
        expect(boxInfo([group('Empty')], 'local', point).size.toArray().map(v => +v.toFixed(5))).toEqual([0.1, 0.1, 0.1])
    })

    test('the box of several objects encloses the cube of each selected light, camera or empty object, as their own boxes do', () => {
        const size = (objs: IObject3D[]) => boxInfo(objs, 'world', point).size.toArray().map(v => +v.toFixed(5))
        const light1 = new DirectionalLight() as any as IObject3D, light2 = new DirectionalLight() as any as IObject3D
        light1.position.set(0, 0, 0) // a directional light starts at y 1
        light2.position.set(2, 0, 0)
        const empty = group('Empty')
        empty.position.set(0, 0, 5)
        const a = mesh('A')
        group('G', light1, light2, empty, a)
        expect(size([light1])).toEqual([0.1, 0.1, 0.1]) // the box of one light
        expect(size([light1, light2])).toEqual([2.1, 0.1, 0.1]) // not flat
        expect(size([light2, a])).toEqual([2.3, 0.5, 0.5]) // the light's cube reaches x 2.05
        expect(size([empty, a])).toEqual([0.5, 0.5, 5.3]) // the empty object's cube reaches z 5.05
    })

    test('the cube of a light or an empty object under a scaled parent is pointSize in world units, in each space', () => {
        const one = () => 1
        const size = (objs: IObject3D[], space: 'local' | 'world') => boxInfo(objs, space, one).size.toArray().map(v => +v.toFixed(5))
        const light = new DirectionalLight() as any as IObject3D
        light.position.set(0, 0, 0)
        const empty = group('Empty')
        empty.position.set(1, 0, 0)
        const parent = group('Scaled', light, empty)
        parent.scale.setScalar(10)
        for (const o of [light, empty]) {
            expect(size([o], 'local')).toEqual([1, 1, 1])
            expect(size([o], 'world')).toEqual([1, 1, 1]) // the size label does not change with the box space
        }
        // the box of both encloses the box of each
        const both = new Box3().setFromPoints(boxInfo([light, empty], 'world', one).corners).expandByScalar(1e-9)
        for (const o of [light, empty]) for (const c of boxInfo([o], 'local', one).corners) expect(both.containsPoint(c)).toBe(true)
        parent.scale.set(2, 10, 5) // each axis
        expect(size([empty], 'local')).toEqual([1, 1, 1])
        parent.scale.set(0, 10, 5) // flat: no division by zero
        expect(size([empty], 'local')).toEqual([0, 1, 1])
    })

    test('the box of several objects encloses the turned cube of a rotated light or empty object', () => {
        const one = () => 1
        const light = new DirectionalLight() as any as IObject3D, light2 = new DirectionalLight() as any as IObject3D
        light.position.set(0, 0, 0)
        light2.position.set(0, 0, 0)
        light.rotation.z = Math.PI / 4
        const empty = group('Empty')
        empty.rotation.z = Math.PI / 4
        group('G', light, light2, empty)
        for (const o of [light, empty]) {
            const both = boxInfo([o, light2], 'world', one)
            expect(both.size.toArray().map(v => +v.toFixed(5))).toEqual([1.41421, 1.41421, 1])
            const box = new Box3().setFromPoints(both.corners).expandByScalar(1e-9)
            for (const c of boxInfo([o], 'local', one).corners) expect(box.containsPoint(c)).toBe(true)
        }
    })

    test('a flat object (a scale of 0 on an axis, its own or of a parent) has a finite box, 0 on that axis', () => {
        const finite = (info: ReturnType<typeof boxInfo>) => [...info.corners, info.center, info.size].every(v => [v.x, v.y, v.z].every(Number.isFinite))
        const size = (info: ReturnType<typeof boxInfo>) => info.size.toArray().map(v => +v.toFixed(5))
        const flat = mesh('Flat', 1, 0, 0)
        flat.scale.z = 0
        const inFlat = mesh('In flat')
        const parent = group('Flat parent', inFlat)
        parent.scale.y = 0
        parent.position.set(-1, 0, 0)
        const lamp = new DirectionalLight() as any as IObject3D // a light inside a flat parent: its cube is flat too
        lamp.position.set(0, 0, 0)
        parent.add(lamp)
        const a = mesh('A', 0, 0, 3)
        group('G', flat, parent, a)
        for (const space of ['local', 'world'] as const) {
            expect(finite(boxInfo([flat], space, point))).toBe(true)
            expect(size(boxInfo([flat], space, point))).toEqual([0.5, 0.5, 0])
            expect(finite(boxInfo([parent], space, point))).toBe(true)
            expect(size(boxInfo([parent], space, point))).toEqual([0.5, 0, 0.5])
            expect(finite(boxInfo([inFlat], space, point))).toBe(true)
            expect(size(boxInfo([inFlat], space, point))).toEqual([0.5, 0, 0.5])
        }
        // a multiple selection with them
        const all = boxInfo([flat, parent, a], 'world', point)
        expect(finite(all)).toBe(true)
        expect(size(all)).toEqual([2.5, 0.5, 3.5])
    })

    test('the world box adds each part in the world: a rotated part in a rotated group', () => {
        const cube = new Mesh(new BoxGeometry(1, 1, 1), material) as any as IObject3D
        cube.rotation.z = -Math.PI / 4
        const g = group('G', cube)
        g.rotation.z = Math.PI / 4 // the cube is back on the world axes
        expect(boxInfo([g], 'world', point).size.toArray().map(v => +v.toFixed(5))).toEqual([1, 1, 1])
    })

    test('an object with bboxVisible false is left out with all inside it, as in Box3B', () => {
        const a = mesh('A'), far = mesh('Far', 10, 0, 0)
        const noBox = group('No box', far)
        noBox.userData.bboxVisible = false
        expect(localBox(group('G', a, noBox), point).getSize(new Vector3()).toArray().map(v => +v.toFixed(5))).toEqual([0.5, 0.5, 0.5])
    })

    test('an instanced mesh: the box of all its instances, as in Box3B', () => {
        const im = new InstancedMesh(new BoxGeometry(0.5, 0.5, 0.5), material, 2) as any as IObject3D
        ;(im as any).setMatrixAt(0, new Matrix4().makeTranslation(-5, 0, 0))
        ;(im as any).setMatrixAt(1, new Matrix4().makeTranslation(5, 0, 0))
        expect(localBox(im, point).getSize(new Vector3()).toArray().map(v => +v.toFixed(5))).toEqual([10.5, 0.5, 0.5])
    })

    test('the faces that face an orthographic camera follow its view direction, wherever the box is', () => {
        const info = boxInfo([mesh('Far right', 100, 0, 0, 2)], 'world', point)
        const eye = new Vector3(0, 0, 10)
        expect(frontFaces(info, eye)).toEqual([true, false, false, false, false, true]) // perspective: -x and +z
        expect(frontFaces(info, eye, new Vector3(0, 0, -1))).toEqual([false, false, false, false, false, true]) // +z only
    })

    test('the faces of a sheared box (a rotated part under a parent with a non-uniform scale)', () => {
        const part = new Mesh(new BoxGeometry(1, 1, 1), material) as any as IObject3D
        part.rotation.z = Math.PI / 4
        const parent = group('Stretched', part)
        parent.scale.set(2, 1, 1)
        const info = boxInfo([part], 'local', point)
        // the true normal of the +x face is across the other two edges; the camera is on its back side
        const eye = new Vector3(10, -10, 10)
        const n = new Vector3().crossVectors(info.axes[1], info.axes[2])
        const fc = info.center.clone().addScaledVector(info.axes[0], info.size.x / 2)
        expect(n.dot(eye.clone().sub(fc)) > 0).toBe(false)
        expect(frontFaces(info, eye)[1]).toBe(false)
    })

    test('a point behind the camera, for a perspective and an orthographic camera', () => {
        for (const cam of [new PerspectiveCamera(45, 1, 0.1, 100), new OrthographicCamera(-5, 5, 5, -5, -100, 100)]) {
            cam.position.set(0, 0, 10)
            cam.updateMatrixWorld(true)
            expect(toScreen(new Vector3(1, 0, 0), cam, 100, 100).behind).toBe(false)
            expect(toScreen(new Vector3(1, 0, 20), cam, 100, 100).behind).toBe(true)
        }
    })

    test('the screen rectangle leaves out the points behind the camera', () => {
        expect(screenRect([{x: 1, y: 2, behind: false}, {x: 5, y: -1, behind: false}, {x: 100, y: 100, behind: true}])).toEqual({minX: 1, minY: -1, maxX: 5, maxY: 2})
        expect(screenRect([{x: 1, y: 2, behind: true}])).toBe(null)
    })

    test('the screen rectangle of a box that crosses the near plane encloses its cross-section there', () => {
        const cam = new PerspectiveCamera(90, 1, 0.1, 100) // at the origin, looking down -z
        cam.updateMatrixWorld(true)
        const corners = (zMin: number, zMax: number) => Array.from({length: 8}, (_, i) => new Vector3(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? zMax : zMin))
        // in front: the rectangle of the projected corners (z -0.75 and -1.75 project to ±2/3 and ±2/7 of the half size)
        const front = boxScreenRect(corners(-1.75, -0.75), cam, 300, 300)!
        expect([front.minX, front.minY, front.maxX, front.maxY].map(v => +v.toFixed(3))).toEqual([50, 50, 250, 250])
        // crossing: at the near plane (z -0.1) the box covers ±5 times the half size, more than the whole canvas
        const crossing = boxScreenRect(corners(-0.75, 0.25), cam, 300, 300)!
        expect([crossing.minX, crossing.minY, crossing.maxX, crossing.maxY].map(v => +v.toFixed(3))).toEqual([-600, -600, 900, 900])
        expect(boxScreenRect(corners(0.25, 1), cam, 300, 300)).toBe(null) // all behind
        // the plugin draws the selection rectangle and its labels from it
        const old = screenRect(corners(-0.75, 0.25).map(c => toScreen(c, cam, 300, 300)))!
        expect(old.maxX - old.minX).toBeCloseTo(200, 3) // the front corners only: two thirds of the canvas
    })

    test('the element pool keeps an element between redraws and removes the ones not drawn', () => {
        const root = new FakeElement('g')
        const pool = new ElementPool(root as any, t => new FakeElement(t) as any)
        pool.begin()
        const a = pool.get('a', 'rect', {x: 1, fill: 'none'})
        pool.get('b', 'rect', {})
        pool.end()
        pool.begin()
        expect(pool.get('a', 'rect', {x: 2, fill: undefined})).toBe(a)
        pool.end()
        expect(root.children).toEqual([a])
        expect([a.getAttribute('x'), a.getAttribute('fill')]).toEqual(['2', null])
        pool.begin()
        expect(pool.get('a', 'path', {})).not.toBe(a) // another tag: a new element
        pool.clear()
        expect(root.children).toEqual([])
    })
})

// region SelectionUxPlugin with a fake viewer

const SIZE = 400

/** The node setup has no DOM: a small element with what the overlay uses */
class FakeElement {
    children: FakeElement[] = []
    parent?: {children: FakeElement[]}
    className = ''
    textContent = ''
    style: Record<string, string> = {}
    attributes = new Map<string, string>()
    /** Where the containing block of the element is on the screen, and its scale (a CSS transform) */
    layout = {left: 0, top: 0, scale: 1}
    constructor(readonly tagName: string) {}
    /** The box on the screen of an element placed with `left`, `top`, `width` and `height` in its containing block */
    getBoundingClientRect() {
        const n = (k: string) => parseFloat(this.style[k] || '0')
        const {left, top, scale} = this.layout
        return {left: left + n('left') * scale, top: top + n('top') * scale, width: n('width') * scale, height: n('height') * scale}
    }
    setAttribute(k: string, v: string) {
        this.attributes.set(k, v)
    }
    getAttribute(k: string) {
        return this.attributes.get(k) ?? null
    }
    removeAttribute(k: string) {
        this.attributes.delete(k)
    }
    appendChild(c: FakeElement) {
        c.parent = this
        this.children.push(c)
        return c
    }
    replaceChildren(...cs: FakeElement[]) {
        this.children = []
        cs.forEach(c => this.appendChild(c))
    }
    remove() {
        if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this)
        this.parent = undefined
    }
    /** All elements below this one, depth first */
    all(): FakeElement[] {
        return this.children.flatMap(c => [c, ...c.all()])
    }
}

/** An event with the fields the plugin reads */
/**
 * A window for the events of a test: as a page, its capture listeners run before its bubble listeners (an event sent to
 * a node's EventTarget calls all its listeners in the order they were added), and stopImmediatePropagation stops the rest.
 */
class WindowStandIn {
    private _listeners: {type: string, fn: EventListenerOrEventListenerObject, capture: boolean}[] = []
    addEventListener(type: string, fn: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
        const capture = typeof options === 'boolean' ? options : !!options?.capture
        if (!this._listeners.some(l => l.type === type && l.fn === fn && l.capture === capture)) this._listeners.push({type, fn, capture})
    }
    removeEventListener(type: string, fn: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) {
        const capture = typeof options === 'boolean' ? options : !!options?.capture
        this._listeners = this._listeners.filter(l => !(l.type === type && l.fn === fn && l.capture === capture))
    }
    dispatchEvent(e: Event) {
        let stopped = false
        const stop = e.stopImmediatePropagation.bind(e)
        Object.defineProperty(e, 'stopImmediatePropagation', {value: () => {
            stopped = true
            stop()
        }})
        for (const capture of [true, false]) {
            for (const l of this._listeners.filter(x => x.type === e.type && x.capture === capture)) {
                if (stopped) return !e.defaultPrevented
                if (typeof l.fn === 'function') l.fn(e)
                else l.fn.handleEvent(e)
            }
        }
        return !e.defaultPrevented
    }
}

function ev(type: string, fields: Record<string, any> = {}) {
    return Object.assign(new Event(type, {cancelable: true}), {isPrimary: true, button: 0, buttons: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...fields})
}

/** A key event with its `code` and the `key` that a US keyboard types (`KeyA`: `a`), for the shortcuts of `viewer.actions` */
function keyEv(type: string, code: string, fields: Record<string, any> = {}) {
    return ev(type, {code, key: code.startsWith('Key') ? code.slice(3).toLowerCase() : code, repeat: false, ...fields})
}

/**
 * Table (x -2) > Top, Legs > Leg 1, Leg 2; Lamp (x 2) with Wall behind it; the camera looks down -z.
 * The canvas is the container, a SIZE px square at the page origin; the overlay is its child.
 */
function setup() {
    const top = mesh('Top', 0, 0.5, 0), leg1 = mesh('Leg 1', -0.6, -0.5, 0), leg2 = mesh('Leg 2', 0.6, -0.5, 0)
    const legs = group('Legs', leg1, leg2)
    const table = group('Table', top, legs)
    table.position.x = -2
    const lamp = mesh('Lamp', 2, 0, 0)
    const wall = mesh('Wall', 2, 0, -3, 4)
    const root = group('modelRoot', table, lamp, wall)
    root.updateMatrixWorld(true)

    // setInteractions: a Shift press holds the camera (a box select), as ICamera does
    const camera = Object.assign(new PerspectiveCamera(45, 1, 0.1, 100), {setInteractions: vi.fn()})
    camera.position.set(0, 0, 10)
    camera.updateMatrixWorld(true)

    const canvas = Object.assign(new EventTarget(), {
        style: {},
        children: [] as FakeElement[],
        // the layout box of the canvas in its containing block (CSS px), and its box on the screen
        offsetLeft: 0, offsetTop: 0, offsetWidth: SIZE, offsetHeight: SIZE,
        getBoundingClientRect: () => ({left: 0, top: 0, x: 0, y: 0, width: SIZE, height: SIZE}), // the core picker reads x and y
        appendChild(c: FakeElement) {
            c.parent = canvas
            canvas.children.push(c)
        },
        // for the transform controls
        ownerDocument: {pointerLockElement: null},
        setPointerCapture: () => undefined,
        releasePointerCapture: () => undefined,
    })
    const picker = new ObjectPicker(root, canvas as any, camera as any)
    const undoManager = new JSUndoManager({limit: 100, debug: false, bindHotKeys: false})
    picker.undoManager = undoManager
    const picking = Object.assign(new EventDispatcher<any>(), {
        picker,
        isDisabled: () => false,
        getSelectedObjects: () => picker.selectedObjects,
        widgetEnabled: true,
        hoverEnabled: true,
        // as PickingPlugin.setWidgetHidden: the owners that hide the box
        widgetHiders: new Set<object>(),
        setWidgetHidden(owner: object, hidden: boolean) {
            if (hidden) this.widgetHiders.add(owner)
            else this.widgetHiders.delete(owner)
        },
    })
    // a getter (Object.assign would copy its value)
    Object.defineProperty(picking, 'widgetHidden', {get: () => picking.widgetHiders.size > 0})
    picker.addEventListener('selectedObjectChanged', e => picking.dispatchEvent(e))
    picker.addEventListener('hitObject', e => {
        // as PickingPlugin._onObjectHit: a hit on a widget selects its object, with the widget and the handle
        const hit = e.intersects.selectedObject
        let w: any = hit
        while (w && w.assetType !== 'widget') w = w.parent
        if (hit && w?.object) Object.assign(e.intersects, {selectedObject: w.object, selectedWidget: w, selectedHandle: hit.userData.isWidgetHandle ? hit : undefined})
        picking.dispatchEvent(e) // the same intersects object
    })
    /** Other plugins of the viewer, by type */
    const plugins: Record<string, any> = {}
    const viewer = Object.assign(new EventDispatcher<any>(), {
        container: canvas,
        canvas,
        scene: {modelRoot: root, mainCamera: camera},
        renderManager: {frameCount: 0},
        getPlugin: (p: any) => p?.PluginType === 'Picking' ? picking : plugins[p],
        // the keys of the actions: on the window of the test (no viewer: every key)
        actions: new ViewerActions(),
    }) as any
    document.elementFromPoint = () => canvas as any

    const ux = new SelectionUxPlugin()
    ux.onAdded(viewer)
    const events: string[] = []
    ux.addEventListener('uxUpdate', e => events.push(e.reason))

    /** The screen point of an object's centre */
    const at = (o: Object3D) => {
        const p = o.getWorldPosition(new Vector3()).project(camera)
        return {clientX: (p.x + 1) / 2 * SIZE, clientY: (1 - p.y) / 2 * SIZE}
    }
    let time = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => time)
    const wait = (ms: number) => time += ms
    const click = (o: Object3D | {clientX: number, clientY: number}, mods: Record<string, any> = {}) => {
        const p = (o as Object3D).isObject3D ? at(o as Object3D) : o
        canvas.dispatchEvent(ev('pointerdown', {...p, ...mods}))
        window.dispatchEvent(ev('pointerup', {...p, ...mods}))
        wait(100)
    }
    const dblclick = (o: Object3D) => canvas.dispatchEvent(ev('dblclick', at(o)))
    const key = (code: string, mods: Record<string, any> = {}) => {
        const e = keyEv('keydown', code, mods)
        window.dispatchEvent(e)
        return e.defaultPrevented
    }
    const names = () => ux.selected.map(o => o.name)
    /** Draw the overlay (a frame of the viewer) and return its root */
    const frame = () => {
        viewer.dispatchEvent({type: 'postFrame'})
        return canvas.children[0]
    }
    /** Draw a frame and return the SVG elements of the overlay */
    const lines = () => frame().children[0].children
    /** Draw a frame and return the label elements of the overlay */
    const labels = () => frame().children[1].children
    return {ux, viewer, plugins, picking, undoManager, canvas, events, table, legs, leg1, leg2, top, lamp, wall, at, wait, click, dblclick, key, names, frame, lines, labels, camera}
}

/**
 * {@link setup} with the transform gizmo of a TransformControlsPlugin on the lamp (or on the table), selected. The point
 * `xArm` is on the gizmo's X arrow of the lamp, over empty space: a click there clears the selection. The point `yArm` is
 * on the gizmo's Y arrow, 0.5 above the object: on the table, it is over the top.
 */
function setupGizmo(on: 'lamp' | 'table' = 'lamp') {
    const s = setup()
    const controls = new TransformControls(s.camera, s.canvas as any)
    s.plugins.TransformControlsPlugin = {isDisabled: () => false, transformControls: controls}
    const o = s[on]
    s.ux.select([o])
    controls.attach(o)
    controls.updateMatrixWorld()
    const starts: string[] = []
    controls.addEventListener('mouseDown', () => starts.push(controls.axis!))
    const screen = (v: Vector3) => {
        const p = v.project(s.camera)
        return {clientX: (p.x + 1) / 2 * SIZE, clientY: (1 - p.y) / 2 * SIZE}
    }
    const xArm = screen(new Vector3(2.9, 0, 0))
    const yArm = screen(o.getWorldPosition(new Vector3()).add(new Vector3(0, 0.5, 0)))
    return {...s, controls, starts, xArm, yArm}
}

describe('SelectionUxPlugin', () => {
    // the window of the node setup is globalThis, without events: a new event target for each test
    beforeEach(() => {
        const win = new WindowStandIn()
        Object.assign(globalThis, {
            addEventListener: win.addEventListener.bind(win),
            removeEventListener: win.removeEventListener.bind(win),
            dispatchEvent: win.dispatchEvent.bind(win),
        })
        const doc = document as any
        vi.spyOn(doc, 'createElement').mockImplementation((tag: any) => new FakeElement(tag))
        vi.spyOn(doc, 'createElementNS').mockImplementation((_ns: any, tag: any) => new FakeElement(tag))
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    test('a click selects the group; again keeps it; a double click drills one level each time', () => {
        const {click, dblclick, leg1, names, events} = setup()
        click(leg1)
        expect(names()).toEqual(['Table'])
        expect(events).toEqual(['selection'])
        click(leg1) // the second click of a double click
        expect(names()).toEqual(['Table'])
        dblclick(leg1)
        expect(names()).toEqual(['Legs'])
        click(leg1)
        click(leg1)
        dblclick(leg1)
        expect(names()).toEqual(['Leg 1'])
    })

    test('a click on another part of the selected group selects that part', () => {
        const {ux, click, legs, top, names} = setup()
        ux.select([legs])
        click(top)
        expect(names()).toEqual(['Top'])
    })

    test('a click again on the same spot after a pause selects the object behind, then cycles', () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']})
        try {
            const {click, lamp, wait, names} = setup()
            click(lamp)
            expect(names()).toEqual(['Lamp'])
            wait(500)
            click(lamp)
            expect(names()).toEqual(['Lamp']) // it can still be a double click
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual(['Wall'])
            wait(500)
            click(lamp)
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual(['Lamp'])
        } finally {
            vi.useRealTimers()
        }
    })

    test('a Ctrl/Cmd+click again on the same spot selects the part behind; a click of another kind does not go behind', () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']})
        try {
            const {click, lamp, wait, names} = setup()
            click(lamp, {ctrlKey: true})
            wait(500)
            click(lamp, {ctrlKey: true})
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual(['Wall'])
            // a Ctrl/Cmd+click after a click on the same spot is a new click; then a Ctrl/Cmd+click again goes behind
            click({clientX: 2, clientY: 2}) // empty space
            wait(500)
            click(lamp)
            wait(500)
            click(lamp, {ctrlKey: true})
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual(['Lamp'])
            wait(500)
            click(lamp, {ctrlKey: true})
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual(['Wall'])
        } finally {
            vi.useRealTimers()
        }
    })

    test('a selection change or a disabled plugin during the wait cancels the click behind', () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']})
        try {
            const {ux, click, key, lamp, wait, names} = setup()
            click(lamp)
            wait(500)
            click(lamp) // the click behind waits
            key('Escape') // the parent: nothing
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual([])
            click(lamp)
            wait(500)
            click(lamp)
            ux.enabled = false
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual(['Lamp'])
        } finally {
            vi.useRealTimers()
        }
    })

    test('a double click after a pause goes one level in, not to the object behind', () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']})
        try {
            const {click, dblclick, lamp, legs, leg1, wait, names} = setup()
            click(lamp)
            wait(500)
            click(lamp) // the first click of the double click
            click(lamp) // the second one, which cancels the click behind
            dblclick(lamp)
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual(['Lamp']) // a mesh: one level in is the lamp itself, not the wall
            click(leg1)
            wait(500)
            click(leg1)
            click(leg1)
            dblclick(leg1)
            vi.advanceTimersByTime(SelectionUxPlugin.ClickAgainDelay)
            expect(names()).toEqual([legs.name])
        } finally {
            vi.useRealTimers()
        }
    })

    test('Shift adds and removes, Ctrl selects the deepest object, empty space selects nothing', () => {
        const {click, leg1, lamp, names} = setup()
        click(leg1)
        click(lamp, {shiftKey: true})
        expect(names()).toEqual(['Lamp', 'Table'])
        click(leg1, {shiftKey: true})
        expect(names()).toEqual(['Lamp'])
        click(leg1, {ctrlKey: true})
        expect(names()).toEqual(['Leg 1'])
        click({clientX: 2, clientY: 2})
        expect(names()).toEqual([])
    })

    test('with Multi-Select off in the PickingPlugin, one object is selected: Shift+click is a click, Enter the first child, Ctrl+A nothing', () => {
        const {ux, picking, click, key, leg1, lamp, table, names} = setup()
        picking.picker.multiSelectEnabled = false
        click(leg1)
        click(lamp, {shiftKey: true})
        expect(names()).toEqual(['Lamp'])
        ux.select([table])
        key('Enter')
        expect(names()).toEqual(['Top'])
        expect(key('KeyA', {ctrlKey: true})).toBe(false) // left to the page
        expect(names()).toEqual(['Top'])
    })

    test('a drag past the threshold is not a click and is left to the camera controls', () => {
        const {canvas, at, leg1, names} = setup()
        const p = at(leg1)
        canvas.dispatchEvent(ev('pointerdown', p))
        window.dispatchEvent(ev('pointermove', {clientX: p.clientX + 10, clientY: p.clientY, buttons: 1}))
        window.dispatchEvent(ev('pointerup', {clientX: p.clientX + 10, clientY: p.clientY}))
        expect(names()).toEqual([])
    })

    test('a second touch (a pinch) cancels the press: the release of the first finger is not a click', () => {
        const {canvas, at, leg1, lamp, names} = setup()
        const p = at(leg1)
        canvas.dispatchEvent(ev('pointerdown', p))
        canvas.dispatchEvent(ev('pointerdown', {...at(lamp), isPrimary: false}))
        window.dispatchEvent(ev('pointerup', {...at(lamp), isPrimary: false}))
        window.dispatchEvent(ev('pointerup', p))
        expect(names()).toEqual([])
    })

    test('a long press is not a click, as in the core picker', () => {
        const {canvas, at, lamp, wait, names} = setup()
        const p = at(lamp)
        canvas.dispatchEvent(ev('pointerdown', p))
        wait(ObjectPicker.PointerClickMaxTime)
        window.dispatchEvent(ev('pointerup', p))
        expect(names()).toEqual([])
        canvas.dispatchEvent(ev('pointerdown', p))
        wait(ObjectPicker.PointerClickMaxTime - 1)
        window.dispatchEvent(ev('pointerup', p))
        expect(names()).toEqual(['Lamp'])
    })

    test('a touch on the transform gizmo moves the object and is not a click: the gizmo finds its axis after the press', () => {
        const {canvas, xArm, wait, starts, names} = setupGizmo()
        // on touch, no hover finds the axis before the press
        const touch = {...xArm, pointerType: 'touch', pointerId: 2}
        const moved = {...touch, clientX: touch.clientX + 2}
        // a quick tap, and a hold of a precision adjustment
        for (const ms of [50, 500]) {
            canvas.dispatchEvent(ev('pointerdown', touch))
            wait(ms)
            window.dispatchEvent(ev('pointermove', {...moved, buttons: 1}))
            canvas.dispatchEvent(ev('pointerup', moved))
            window.dispatchEvent(ev('pointerup', moved))
            wait(1000)
            expect(names()).toEqual(['Lamp'])
        }
        expect(starts).toEqual(['X', 'X'])
    })

    test('with the transform gizmo on, a tap off the gizmo selects as before', () => {
        const {canvas, at, top, starts, names} = setupGizmo()
        const touch = {...at(top), pointerType: 'touch', pointerId: 2}
        canvas.dispatchEvent(ev('pointerdown', touch))
        canvas.dispatchEvent(ev('pointerup', touch))
        window.dispatchEvent(ev('pointerup', touch))
        expect(starts).toEqual([])
        expect(names()).toEqual(['Table'])
    })

    test('a mouse press on the gizmo axis under the pointer is not a click', () => {
        const {canvas, xArm, controls, starts, names} = setupGizmo()
        const mouse = {...xArm, pointerType: 'mouse', pointerId: 1}
        canvas.dispatchEvent(ev('pointermove', mouse))
        expect(controls.axis).toBe('X') // the hover found the axis
        canvas.dispatchEvent(ev('pointerdown', mouse))
        canvas.dispatchEvent(ev('pointerup', mouse))
        window.dispatchEvent(ev('pointerup', mouse))
        expect(starts).toEqual(['X'])
        expect(names()).toEqual(['Lamp'])
    })

    test('a double click on a gizmo axis over an object moves the object: no selection change, no level in', () => {
        const {canvas, yArm, controls, starts, names} = setupGizmo('table')
        const mouse = {...yArm, pointerType: 'mouse', pointerId: 1}
        canvas.dispatchEvent(ev('pointermove', mouse))
        expect(controls.axis).toBe('Y') // the hover found the axis
        // the gizmo clears its axis on the release: the second press finds it again only in its own pointerdown
        for (let i = 0; i < 2; i++) {
            canvas.dispatchEvent(ev('pointerdown', mouse))
            canvas.dispatchEvent(ev('pointerup', mouse))
            window.dispatchEvent(ev('pointerup', mouse))
        }
        expect(controls.axis).toBe(null)
        canvas.dispatchEvent(ev('dblclick', mouse))
        expect(starts).toEqual(['Y', 'Y'])
        expect(names()).toEqual(['Table']) // not the top under the axis
    })

    test('a double click after a click that another hitObject listener vetoed does not go one level in', () => {
        const {ux, canvas, picking, at, table, top, wait, names} = setup()
        let vetoed = true // as the DepthOfFieldPlugin (edit): a click sets the focus
        picking.addEventListener('hitObject', (e: any) => {
            if (vetoed && e.intersects.intersect) e.intersects.selectedObject = null
        })
        ux.select([table])
        const double = () => {
            for (let i = 0; i < 2; i++) {
                canvas.dispatchEvent(ev('pointerdown', at(top)))
                canvas.dispatchEvent(ev('pointerup', at(top)))
                window.dispatchEvent(ev('pointerup', at(top)))
                wait(50)
            }
            canvas.dispatchEvent(ev('dblclick', at(top)))
            wait(1000)
        }
        double()
        expect(names()).toEqual(['Table'])
        vetoed = false
        double() // a double click of this plugin goes one level in
        expect(names()).toEqual(['Top'])
    })

    test('a short quick drag on empty space keeps the selection (the core picker takes it as a click)', () => {
        const {canvas, click, top, names} = setup()
        click(top)
        expect(names()).toEqual(['Table'])
        const p = {clientX: 2, clientY: 2}, q = {clientX: 12, clientY: 2} // 10 px in no time: a click for the core picker
        canvas.dispatchEvent(ev('pointerdown', p))
        window.dispatchEvent(ev('pointermove', {...q, buttons: 1}))
        canvas.dispatchEvent(ev('pointerup', q))
        window.dispatchEvent(ev('pointerup', q))
        expect(names()).toEqual(['Table'])
    })

    test('a press on a widget handle (a curve point) is left to the PickingPlugin', () => {
        const {ux, click, lamp, picking, names} = setup()
        const widget = Object.assign(group('Lamp widget'), {assetType: 'widget', object: lamp})
        const handle = mesh('Handle', 2, 0, 1) // in front of the lamp
        handle.userData.isWidgetHandle = true
        widget.add(handle)
        widget.updateMatrixWorld(true)
        picking.picker.extraObjects.push(widget)
        click(handle)
        expect(names()).toEqual([]) // this plugin does not select the lamp
        const hit = {intersects: {selectedHandle: handle} as any}
        ;(ux as any)._onPickerHit(hit)
        expect(hit.intersects.consumed).toBeUndefined() // the core pick goes on, with the handle for the gizmo
    })

    test('with a curve point selected, a click on the curve moves the gizmo to the curve, a click on another point to that point', () => {
        const {canvas, picking, at, lamp, wait, names} = setup()
        const widget = Object.assign(group('Lamp widget'), {assetType: 'widget', object: lamp})
        const h1 = mesh('Handle 1', 3.5, 0, 0), h2 = mesh('Handle 2', 3.5, 1, 0) // beside the lamp, over empty space
        h1.userData.isWidgetHandle = h2.userData.isWidgetHandle = true
        widget.add(h1, h2)
        widget.updateMatrixWorld(true)
        picking.picker.extraObjects.push(widget)
        // the object that the transform gizmo is on, as in the TransformControlsPlugin
        let gizmo: Object3D | null = null
        let changes = 0
        picking.addEventListener('selectedObjectChanged', (e: any) => {
            gizmo = e.object ? e.intersects?.selectedHandle ?? e.intersects?.selectedObject ?? e.object : null
            changes++
        })
        // a tap that the core picker also sees (the release on the canvas)
        const tap = (o: Object3D, after = 1000) => {
            canvas.dispatchEvent(ev('pointerdown', at(o)))
            canvas.dispatchEvent(ev('pointerup', at(o)))
            window.dispatchEvent(ev('pointerup', at(o)))
            wait(after)
        }
        tap(h1)
        expect(names()).toEqual(['Lamp'])
        expect(gizmo).toBe(h1)
        tap(lamp, 100)
        expect(names()).toEqual(['Lamp'])
        expect(gizmo).toBe(lamp)
        const n = changes
        tap(lamp, 100) // the same object, no point: no change
        expect(changes).toBe(n)
        tap(h1)
        expect(gizmo).toBe(h1)
        tap(h2)
        expect(names()).toEqual(['Lamp'])
        expect(gizmo).toBe(h2)
    })

    test('a click that another hitObject listener vetoes (no selected object, or consumed) does not select', () => {
        const {canvas, picking, undoManager, at, lamp, top, wait, names} = setup()
        // a tap that the core picker also sees (the release on the canvas)
        const tap = (o: Object3D) => {
            canvas.dispatchEvent(ev('pointerdown', at(o)))
            canvas.dispatchEvent(ev('pointerup', at(o)))
            window.dispatchEvent(ev('pointerup', at(o)))
            wait(1000)
        }
        // added after this plugin, as a plugin added later: DepthOfFieldPlugin (edit) sets the focus with a click
        let veto: 'object' | 'consumed' | null = 'object'
        picking.addEventListener('hitObject', (e: any) => {
            if (veto === 'object' && e.intersects.intersect) e.intersects.selectedObject = null
            if (veto === 'consumed') e.intersects.consumed = true
        })
        tap(lamp)
        expect(names()).toEqual([])
        expect(undoManager.stack).toHaveLength(0)
        veto = 'consumed' // as PivotEditPlugin on its marker
        tap(lamp)
        expect(names()).toEqual([])
        expect(undoManager.stack).toHaveLength(0)
        veto = null
        tap(lamp)
        expect(names()).toEqual(['Lamp'])
        // a miss is not a veto: a click on empty space clears the selection
        veto = 'object'
        tap(top)
        expect(names()).toEqual(['Lamp'])
        tap({position: new Vector3(0, 3, 0), getWorldPosition: (v: Vector3) => v.set(0, 3, 0)} as any)
        expect(names()).toEqual([])
    })

    test('when the picker picks materials (or geometries, textures), the core picker keeps the clicks', () => {
        const {ux, picking, click, key, lamp, names} = setup()
        ux.select([lamp])
        picking.picker.pickingMode = 'material'
        const hit = {intersects: {} as {consumed?: boolean}}
        ;(ux as any)._onPickerHit(hit)
        expect(hit.intersects.consumed).toBeUndefined() // the core picker selects the material
        expect(key('Escape')).toBe(false)
        picking.picker.pickingMode = 'auto'
        picking.picker.selectionMode = 'texture'
        click(lamp.parent!.children[2]) // the wall
        expect(picking.picker.selectionMode).toBe('texture') // not switched back to objects by an object selection
        expect(names()).toEqual(['Lamp'])
    })

    test('a hit on a part that cannot be selected selects its first parent that can, as the core picker does', () => {
        const {picking, click, lamp, names} = setup()
        const g = lamp.parent as IObject3D
        const box = group('Box')
        box.userData.userSelectable = true
        g.add(box)
        g.remove(lamp)
        box.add(lamp)
        lamp.userData.userSelectable = false
        box.updateMatrixWorld(true)
        const condition = picking.picker.selectionCondition
        picking.picker.selectionCondition = (o: IObject3D) => o.userData.userSelectable === true || condition(o)
        click(lamp)
        expect(names()).toEqual(['Box'])
    })

    test('a click on a part of a group that cannot be selected goes to the object behind it', () => {
        const {click, lamp, names} = setup()
        const g = lamp.parent as IObject3D
        const locked = group('Locked')
        locked.userData.userSelectable = false
        g.add(locked)
        g.remove(lamp)
        locked.add(lamp)
        locked.updateMatrixWorld(true)
        click(lamp)
        expect(names()).toEqual(['Wall'])
    })

    test('the pointer is measured on the canvas, also when the container is larger', () => {
        const {viewer, click, lamp, names} = setup()
        viewer.container = {getBoundingClientRect: () => ({left: 0, top: 0, width: SIZE * 2, height: SIZE * 2})}
        click(lamp)
        expect(names()).toEqual(['Lamp'])
    })

    test('targetsAt lists the objects in the order a click picks them: a line on a surface first, within a few pixels', () => {
        const {ux, wall, camera} = setup()
        const line = (name: string, y: number) => {
            const l = new Line(new BufferGeometry().setFromPoints([new Vector3(0.5, y, -2.02), new Vector3(2.5, y, -2.02)]), new LineBasicMaterial())
            l.name = name
            wall.parent!.add(l)
            l.updateMatrixWorld(true)
            return l
        }
        const onWall = line('On wall', 0.8) // just behind the front face of the wall
        line('Far', 1.3) // 0.5 units off the ray: about 24 px away
        const p = new Vector3(1.2, 0.8, -2.02).project(camera)
        const x = (p.x + 1) / 2 * SIZE, y = (1 - p.y) / 2 * SIZE
        expect(ux.targetsAt(x, y).map(list => list[0].name)).toEqual(['On wall', 'Wall']) // also before any raycastLeaf
        expect(ux.raycastLeaf(x, y)?.leaf).toBe(onWall)
    })

    test('a point is hit within a few pixels too, not within the default world-space radius', () => {
        const {ux, wall, camera} = setup()
        const px = (v: Vector3) => {
            const p = v.clone().project(camera)
            return {x: (p.x + 1) / 2 * SIZE, y: (1 - p.y) / 2 * SIZE}
        }
        const at = new Vector3(1.2, 0.8, -2.02)
        const perUnit = px(at).y - px(at.clone().setY(at.y + 1)).y // screen px per world unit up, at the wall
        const pts = new Points(new BufferGeometry().setFromPoints([at.clone().setY(at.y + 20 / perUnit)]), new PointsMaterial())
        pts.name = 'Above' // a point 20 px above the pointer: a click there must not hit it
        wall.parent!.add(pts)
        pts.updateMatrixWorld(true)
        const {x, y} = px(at)
        expect(ux.targetsAt(x, y).map(list => list[0].name)).toEqual(['Wall'])
    })

    test('the line tolerance stays a few pixels when the perspective camera is zoomed (FoV zoom)', () => {
        const {ux, wall, camera} = setup()
        camera.zoom = 10
        camera.updateProjectionMatrix()
        const px = (v: Vector3) => {
            const p = v.clone().project(camera)
            return {x: (p.x + 1) / 2 * SIZE, y: (1 - p.y) / 2 * SIZE}
        }
        const at = new Vector3(1.2, 0.8, -2.02)
        const perUnit = px(at).y - px(at.clone().setY(at.y + 1)).y // screen px per world unit up, at the wall
        const dy = 20 / perUnit // 20 px above the pointer: a click there must not hit the line
        const l = new Line(new BufferGeometry().setFromPoints([new Vector3(0.5, at.y + dy, -2.02), new Vector3(2.5, at.y + dy, -2.02)]), new LineBasicMaterial())
        l.name = 'Above'
        wall.parent!.add(l)
        l.updateMatrixWorld(true)
        const {x, y} = px(at)
        expect(ux.targetsAt(x, y).map(list => list[0].name)).toEqual(['Wall'])
    })

    test('a hidden object is not selected: the click goes to the visible one behind it', () => {
        const {click, lamp, names} = setup()
        lamp.visible = false
        click(lamp)
        expect(names()).toEqual(['Wall'])
    })

    test('keys: an Escape that an open menu or popover stops does not change the selection', () => {
        // an open menu that closes on Escape, as the layout menu of the editor frame: it stops the key. In a page it
        // listens on the document, before the window's bubble phase: here a bubble listener added before the plugin's.
        const menu = (e: Event) => (e as KeyboardEvent).code === 'Escape' && e.stopImmediatePropagation()
        window.addEventListener('keydown', menu)
        const {ux, key, leg1, names} = setup()
        ux.select([leg1])
        key('Escape')
        expect(names()).toEqual(['Leg 1'])
        window.removeEventListener('keydown', menu)
        expect(key('Escape')).toBe(true) // no menu: the parent
        expect(names()).toEqual(['Legs'])
    })

    test('keys: Escape selects the parent over the Clear the selection of the PickingPlugin, and a tool that is on wins over both', () => {
        const {ux, viewer, key, leg1, names} = setup()
        // the actions of the PickingPlugin (priority 0) and of the path tool while it is on (priority 2)
        const clear = vi.fn(() => ux.select([]))
        viewer.actions.register({id: 'picking.clearSelection', label: 'Clear', shortcut: 'Escape', run: clear})
        let toolOn = false
        const back = vi.fn()
        viewer.actions.register({id: 'pathTool.back', label: 'Back', shortcut: 'Escape', priority: 2, enabled: () => toolOn, run: back})
        ux.select([leg1])
        expect(key('Escape')).toBe(true)
        expect(names()).toEqual(['Legs'])
        expect(clear).not.toHaveBeenCalled()
        toolOn = true
        key('Escape')
        expect(names()).toEqual(['Legs'])
        expect(back).toHaveBeenCalledTimes(1)
        toolOn = false
        key('Escape')
        key('Escape') // the top level: nothing
        expect(names()).toEqual([])
        expect(key('Escape')).toBe(true) // nothing selected: the PickingPlugin's action takes it
        expect(clear).toHaveBeenCalledTimes(1)
    })

    test('keys: Enter on a line with no parts is left to the next action (the path tool edits it)', () => {
        const {ux, viewer, key, lamp, legs, names} = setup()
        const edit = vi.fn()
        viewer.actions.register({id: 'pathTool.editSelected', label: 'Edit', shortcut: 'Enter', run: edit})
        ux.select([lamp])
        key('Enter')
        expect(edit).toHaveBeenCalledTimes(1)
        ux.select([legs])
        key('Enter')
        expect(names()).toEqual(['Leg 1', 'Leg 2'])
        expect(edit).toHaveBeenCalledTimes(1)
    })

    test('while the path tool is on, the clicks and keys are the tool\'s: this plugin selects nothing, the keys are left alone', () => {
        const {ux, plugins, click, key, leg1, names} = setup()
        plugins.PathToolPlugin = {active: true}
        click(leg1)
        expect(names()).toEqual([])
        ux.select([leg1])
        expect(key('Escape')).toBe(false)
        expect(key('Tab')).toBe(false)
        expect(names()).toEqual(['Leg 1'])
        plugins.PathToolPlugin = {active: false}
        ux.select([])
        click(leg1)
        expect(names()).toEqual(['Table'])
    })

    test('a click away from the path ends the path tool on its release, and then selects as a click does', () => {
        const {ux, plugins, canvas, at, leg1, names} = setup()
        const tool = {active: true}
        plugins.PathToolPlugin = tool
        canvas.dispatchEvent(ev('pointerdown', at(leg1)))
        tool.active = false // the path tool ends on the release (its listener runs first, in the capture phase)
        window.dispatchEvent(ev('pointerup', at(leg1)))
        expect(names()).toEqual(['Table'])
        // a release while the tool is still on (a click on the path) selects nothing here
        ux.select([])
        tool.active = true
        canvas.dispatchEvent(ev('pointerdown', at(leg1)))
        window.dispatchEvent(ev('pointerup', at(leg1)))
        expect(names()).toEqual([])
    })

    test('a double click on a selected curve with nothing deeper goes on (the path tool edits it); on a mesh it stops', () => {
        const {ux, canvas, at, lamp, leg1, names} = setup()
        const dbl = (o: Object3D) => {
            const e = ev('dblclick', at(o))
            const stop = vi.spyOn(e, 'stopPropagation')
            canvas.dispatchEvent(e)
            return stop.mock.calls.length > 0
        }
        ux.select([lamp])
        expect(dbl(lamp)).toBe(true) // a mesh: a path tool must not edit a line near it
        expect(names()).toEqual(['Lamp'])
        ;(lamp as any).geometry.userData.generationParams = {curve: {}} // a generated line
        expect(dbl(lamp)).toBe(false)
        expect(names()).toEqual(['Lamp'])
        ux.select([leg1.parent!.parent as IObject3D])
        expect(dbl(leg1)).toBe(true) // one level in: Legs
        expect(names()).toEqual(['Legs'])
    })

    test('Tab with one object alone at its level is left to the page (the focus moves)', () => {
        const {ux, key, table, lamp, wall, names} = setup()
        lamp.visible = false
        wall.visible = false
        ux.select([table])
        expect(key('Tab')).toBe(false)
        expect(names()).toEqual(['Table'])
    })

    /** Leg 1, Leg 2 and the lamp share the material "Metal" (two copies: the same name), the top and the wall have their own */
    function metalSetup() {
        const t = setup()
        const named = (name: string) => Object.assign(new MeshBasicMaterial(), {name})
        const metal = named('Metal')
        ;(t.leg1 as any).material = metal
        ;(t.leg2 as any).material = named('Metal')
        ;(t.lamp as any).material = metal
        ;(t.top as any).material = named('Wood')
        ;(t.wall as any).material = named('Plaster')
        return t
    }

    test('presets: levels (group, Ctrl the part), parts (part, Ctrl the material), materials (material, Ctrl the part)', () => {
        const {ux, click, leg1, names} = metalSetup()
        expect([ux.clickSelects, ux.modClickSelects]).toEqual(['group', 'part'])
        ux.usePreset('parts')
        click(leg1)
        expect(names()).toEqual(['Leg 1'])
        click(leg1, {ctrlKey: true})
        expect(names()).toEqual(['Leg 1', 'Leg 2', 'Lamp']) // the same material object, or the same name
        ux.usePreset('materials')
        ux.select([])
        click(leg1)
        expect(names()).toEqual(['Leg 1', 'Leg 2', 'Lamp'])
        click(leg1, {ctrlKey: true})
        expect(names()).toEqual(['Leg 1'])
        ux.usePreset('levels')
        expect([ux.clickSelects, ux.modClickSelects]).toEqual(['group', 'part'])
    })

    test('materials: Shift+click adds or removes the whole material; a double click on one of its parts selects that part', () => {
        const {ux, click, dblclick, leg1, lamp, top, names} = metalSetup()
        ux.usePreset('materials')
        click(top)
        click(lamp, {shiftKey: true})
        expect(names()).toEqual(['Lamp', 'Leg 1', 'Leg 2', 'Top'])
        click(leg2Of(ux), {shiftKey: true})
        expect(names()).toEqual(['Top'])
        click(leg1)
        dblclick(leg1)
        expect(names()).toEqual(['Leg 1'])
    })

    /** Leg 2 of the scene of the plugin */
    function leg2Of(ux: SelectionUxPlugin) {
        return (ux as any)._viewer.scene.modelRoot.getObjectByName('Leg 2')
    }

    test('a click on empty space with Shift or Ctrl/Cmd keeps the selection; without, it selects nothing', () => {
        const {ux, click, lamp, names} = setup()
        ux.select([lamp])
        click({clientX: 2, clientY: 2}, {shiftKey: true})
        expect(names()).toEqual(['Lamp'])
        click({clientX: 2, clientY: 2}, {ctrlKey: true})
        expect(names()).toEqual(['Lamp'])
        click({clientX: 2, clientY: 2})
        expect(names()).toEqual([])
    })

    test('clickBehind off: a click again on the same spot keeps the selection', () => {
        vi.useFakeTimers()
        try {
            const {ux, click, wait, lamp, names} = setup()
            ux.clickBehind = false
            click(lamp)
            wait(600)
            click(lamp)
            vi.advanceTimersByTime(500)
            expect(names()).toEqual(['Lamp'])
        } finally {
            vi.useRealTimers()
        }
    })

    test('hoveredTargets: what a click would select, all the parts of a material', () => {
        const {ux, viewer, canvas, at, leg1} = metalSetup()
        ux.usePreset('materials')
        canvas.dispatchEvent(ev('pointermove'))
        window.dispatchEvent(ev('pointermove', at(leg1)))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(ux.hoveredTargets.map(o => o.name)).toEqual(['Leg 1', 'Leg 2', 'Lamp'])
        expect(ux.hovered?.name).toBe('Leg 1')
    })

    test('Select every part with this material: the action adds the parts that share a material with the selection', async() => {
        const {ux, viewer, leg1, top, names} = metalSetup()
        const action = viewer.actions.get('selectionUx.selectSameMaterial')
        ux.select([top])
        expect(action.enabled()).toBe(false) // no other part has wood
        ux.select([leg1])
        expect(action.enabled()).toBe(true)
        await viewer.actions.run('selectionUx.selectSameMaterial')
        expect(names()).toEqual(['Leg 1', 'Leg 2', 'Lamp'])
        // a selected group: the parts inside it count
        ux.select([leg1.parent!.parent as IObject3D])
        ux.selectSameMaterial()
        expect(names()).toEqual(['Table', 'Lamp'])
    })

    test('Ctrl/Cmd+A selects all parts when a click selects parts or materials', () => {
        const {ux, key, names} = setup()
        ux.usePreset('parts')
        key('KeyA', {ctrlKey: true})
        expect(names()).toEqual(['Top', 'Leg 1', 'Leg 2', 'Lamp', 'Wall'])
    })

    test('Shift+drag selects with a box: the parts (or the objects at the level) whose centre is inside join the selection; the camera stays still', () => {
        const {ux, canvas, camera, at, leg1, leg2, lamp, names} = setup()
        const drag = (a: {clientX: number, clientY: number}, b: {clientX: number, clientY: number}) => {
            canvas.dispatchEvent(ev('pointerdown', {...a, shiftKey: true}))
            window.dispatchEvent(ev('pointermove', {...b, buttons: 1, shiftKey: true}))
            window.dispatchEvent(ev('pointerup', {...b, shiftKey: true}))
        }
        const around = (...os: Object3D[]) => {
            const ps = os.map(at)
            return [{clientX: Math.min(...ps.map(p => p.clientX)) - 12, clientY: Math.min(...ps.map(p => p.clientY)) - 12},
                {clientX: Math.max(...ps.map(p => p.clientX)) + 12, clientY: Math.max(...ps.map(p => p.clientY)) + 12}] as const
        }
        ux.usePreset('parts')
        ux.select([lamp])
        drag(...around(leg1, leg2))
        expect(names()).toEqual(['Lamp', 'Leg 1', 'Leg 2'])
        expect(camera.setInteractions.mock.calls).toEqual([[false, 'SelectionUxPlugin', false], [true, 'SelectionUxPlugin', false]])
        // a click selects groups: the objects at the level of the selection (here the top level)
        ux.usePreset('levels')
        ux.select([])
        drag(...around(lamp))
        expect(names()).toEqual(['Lamp'])
        // a Shift press with no drag is a Shift+click
        ux.select([])
        drag(at(lamp), at(lamp))
        expect(names()).toEqual(['Lamp'])
    })

    test('the keys are actions in viewer.actions, removed with the plugin', () => {
        const {ux, viewer} = setup()
        expect(viewer.actions.list('Selection').map((a: any) => a.id)).toEqual(['selectionUx.selectParent', 'selectionUx.selectChildren', 'selectionUx.nextSibling', 'selectionUx.previousSibling', 'selectionUx.selectAll', 'selectionUx.selectSameMaterial'])
        ux.onRemove(viewer)
        expect(viewer.actions.list('Selection')).toEqual([])
    })

    test('keys: Esc and Shift+Enter parent, Enter children, Tab siblings, Ctrl+A the level', () => {
        const {ux, key, leg1, names} = setup()
        expect(key('Escape')).toBe(false) // nothing selected: Esc stays for others
        ux.select([leg1])
        expect(key('Tab')).toBe(true)
        expect(names()).toEqual(['Leg 2'])
        key('Tab', {shiftKey: true})
        expect(names()).toEqual(['Leg 1'])
        expect(key('Escape')).toBe(true)
        expect(names()).toEqual(['Legs'])
        key('Enter', {shiftKey: true})
        expect(names()).toEqual(['Table'])
        key('Enter')
        expect(names()).toEqual(['Top', 'Legs'])
        key('KeyA', {ctrlKey: true})
        expect(names()).toEqual(['Top', 'Legs']) // the level of Top
        key('Escape')
        key('Escape')
        expect(names()).toEqual([])
        key('KeyA', {ctrlKey: true}) // Mod+A: Ctrl here, Cmd on a Mac
        expect(names()).toEqual(['Table', 'Lamp', 'Wall'])
    })

    test('a button reached with the keyboard keeps Tab and Enter; a button clicked with the mouse does not', () => {
        const {ux, leg1, names} = setup()
        ux.select([leg1])
        let keyboard = true
        const button = {tagName: 'BUTTON', isContentEditable: false, matches: (s: string) => s === ':focus-visible' && keyboard, closest: (s: string) => s.includes('button') ? button : null}
        const press = (code: string, mods: Record<string, any> = {}) => {
            const e = keyEv('keydown', code, mods)
            Object.defineProperty(e, 'target', {value: button})
            window.dispatchEvent(e)
            return e.defaultPrevented
        }
        expect(press('Tab')).toBe(false) // the focus moves to the next control
        expect(press('Tab', {shiftKey: true})).toBe(false)
        expect(press('Enter')).toBe(false) // presses the button
        expect(names()).toEqual(['Leg 1'])
        keyboard = false // the focus stays on a button after a mouse click: Tab goes to the selection, Enter still presses it
        expect(press('Tab')).toBe(true)
        expect(names()).toEqual(['Leg 2'])
        expect(press('Enter')).toBe(false)
    })

    test('each selection change is one undo step', () => {
        const {click, dblclick, key, leg1, lamp, undoManager, names} = setup()
        click(leg1)
        click(leg1)
        dblclick(leg1)
        click(lamp, {shiftKey: true})
        key('Escape') // Lamp is the primary: its parent is the top level
        expect(names()).toEqual([])
        expect(undoManager.stack).toHaveLength(4)
        undoManager.undo()
        expect(names()).toEqual(['Lamp', 'Legs'])
        undoManager.undo()
        expect(names()).toEqual(['Legs'])
        undoManager.undo()
        expect(names()).toEqual(['Table'])
        undoManager.redo()
        undoManager.redo()
        expect(names()).toEqual(['Lamp', 'Legs'])
    })

    test('hover: the target of a click; inside the selected group, the part a double click selects', () => {
        const {ux, viewer, canvas, at, leg1, table, events} = setup()
        const move = () => {
            canvas.dispatchEvent(ev('pointermove'))
            window.dispatchEvent(ev('pointermove', at(leg1)))
            viewer.dispatchEvent({type: 'preFrame'})
        }
        move()
        expect(ux.hovered?.name).toBe('Table')
        expect(events).toEqual(['hover'])
        ux.select([table])
        viewer.dispatchEvent({type: 'preFrame'}) // the pointer did not move: the selection change updates the hover
        expect(ux.hovered?.name).toBe('Legs')
        canvas.dispatchEvent(ev('pointerleave'))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(ux.hovered).toBe(null)
    })

    test('hover: Ctrl/Cmd shows the deepest object; other keys do not raycast again', () => {
        const {ux, viewer, canvas, at, leg1} = setup()
        canvas.dispatchEvent(ev('pointermove'))
        window.dispatchEvent(ev('pointermove', at(leg1)))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(ux.hovered?.name).toBe('Table')
        const raycasts = vi.spyOn(ux as any, '_intersect')
        window.dispatchEvent(keyEv('keydown', 'ControlLeft', {key: 'Control', ctrlKey: true}))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(ux.hovered?.name).toBe('Leg 1')
        window.dispatchEvent(keyEv('keyup', 'ControlLeft', {key: 'Control'}))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(ux.hovered?.name).toBe('Table')
        expect(raycasts).toHaveBeenCalledTimes(2)
        window.dispatchEvent(keyEv('keydown', 'KeyX')) // typing, in a text field or not
        window.dispatchEvent(keyEv('keyup', 'KeyX'))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(raycasts).toHaveBeenCalledTimes(2)
    })

    test('hover follows a change of the view under a still pointer, but not while a button moves the camera', () => {
        const {ux, viewer, canvas, camera, at, leg1} = setup()
        const p = at(leg1) // the pointer stays here
        canvas.dispatchEvent(ev('pointermove'))
        window.dispatchEvent(ev('pointermove', p))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(ux.hovered?.name).toBe('Table')
        /** A frame after the view changed: the viewer resets the frame count before it renders */
        const frame = (reset: boolean) => {
            viewer.renderManager.frameCount = reset ? 0 : 3
            viewer.dispatchEvent({type: 'preRender'})
            viewer.dispatchEvent({type: 'preFrame'})
        }
        camera.position.x = -20 // a zoom, a camera view transition or the damping after a release: nothing under the pointer
        camera.updateMatrixWorld(true)
        frame(false) // a progressive frame of the same view
        expect(ux.hovered?.name).toBe('Table')
        frame(true)
        expect(ux.hovered).toBe(null)
        // an orbit with the button held: no raycast per frame
        window.dispatchEvent(ev('pointermove', {...p, buttons: 1}))
        camera.position.x = 0
        camera.updateMatrixWorld(true)
        frame(true)
        expect(ux.hovered).toBe(null)
        window.dispatchEvent(ev('pointerup', p))
        frame(true)
        expect(ux.hovered?.name).toBe('Table')
    })

    test('takes the clicks of the PickingPlugin while enabled', () => {
        const {ux, picking} = setup()
        // on the picker, after the PickingPlugin and its listeners
        const hit = {intersects: {} as any}
        picking.picker.dispatchEvent({type: 'hitObject', ...hit})
        expect(hit.intersects.consumed).toBe(true)
        ux.enabled = false
        const hit2 = {intersects: {} as any}
        picking.picker.dispatchEvent({type: 'hitObject', ...hit2})
        expect(hit2.intersects.consumed).toBeUndefined()
    })

    test('overlay: the box of the selection on the canvas; the box of the PickingPlugin is off while it draws', () => {
        const {ux, picking, table, lines, camera} = setup()
        expect(lines()).toEqual([])
        expect(picking.widgetHidden).toBe(true)
        expect(picking.hoverEnabled).toBe(false)
        ux.select([table])
        const [rect, ...rest] = lines()
        expect(rest).toEqual([])
        expect(rect.tagName).toBe('rect')
        // Table spans x -2.85..-1.15, y -0.75..0.75, z -0.25..0.25: the rectangle around its 8 corners on screen
        const xs: number[] = [], ys: number[] = []
        for (const x of [-2.85, -1.15]) for (const y of [-0.75, 0.75]) for (const z of [-0.25, 0.25]) {
            const v = new Vector3(x, y, z).project(camera)
            xs.push((v.x + 1) / 2 * SIZE)
            ys.push((1 - v.y) / 2 * SIZE)
        }
        expect(+rect.getAttribute('x')!).toBeCloseTo(Math.min(...xs), 1)
        expect(+rect.getAttribute('y')!).toBeCloseTo(Math.min(...ys), 1)
        expect(+rect.getAttribute('width')!).toBeCloseTo(Math.max(...xs) - Math.min(...xs), 1)
        expect(+rect.getAttribute('height')!).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 1)
    })

    test('overlay: a flat object has its box; an object with a non-finite transform has none, and no NaN reaches the page', () => {
        const {ux, lamp, lines, labels} = setup()
        const text = () => JSON.stringify([...lines(), ...labels()].map(e => [[...e.attributes], e.style, e.textContent]))
        const flat = mesh('Flat', 0, 2, 0)
        flat.scale.z = 0
        const broken = mesh('Broken', NaN, 0, 0)
        lamp.parent!.add(flat, broken)
        for (const style of ['rect', 'box', 'brackets'] as const) {
            ux.boxStyle = style
            const tag = style === 'rect' ? 'rect' : 'path'
            ux.select([flat])
            expect(lines().length).toBeGreaterThan(0)
            expect(lines().every(e => e.tagName === tag)).toBe(true)
            expect(text()).not.toMatch(/NaN|Infinity/)
            ux.select([broken])
            expect(lines()).toEqual([])
            expect(text()).not.toMatch(/NaN|Infinity/)
            ux.select([lamp, broken]) // the box of the lamp only
            expect(lines().map(e => e.tagName)).toEqual([tag])
            expect(text()).not.toMatch(/NaN|Infinity/)
        }
    })

    test('overlay: the rectangle of a selection that reaches behind the camera covers its part in front of it', () => {
        const {ux, table, camera, lines, labels} = setup()
        const rod = new Mesh(new BoxGeometry(0.5, 0.5, 10), material) as any as IObject3D // z -5..5
        rod.name = 'Rod'
        table.parent!.add(rod)
        rod.updateMatrixWorld(true)
        camera.position.set(0, 0, 3) // inside the rod's length: its far end is behind the camera
        camera.updateMatrixWorld(true)
        ux.select([rod])
        const rect = lines()[0]
        // at the near plane the rod is far wider than the view; its front corners alone make a rectangle of 30 px
        expect(+rect.getAttribute('x')!).toBeLessThan(0)
        expect(+rect.getAttribute('width')!).toBeGreaterThan(SIZE)
        expect(labels()).toHaveLength(2) // the name and the size
    })

    test('overlay: the name after the parent names, a click on a parent name selects it; the size', () => {
        const {ux, canvas, leg1, lamp, table, labels, lines, names} = setup()
        ux.select([leg1])
        const [name, size] = labels()
        expect(name.children.map(c => c.textContent)).toEqual(['Table', '/', 'Legs', '/', 'Leg 1'])
        expect(size.textContent).toBe('0.50 × 0.50 × 0.50')
        const e = ev('pointerdown')
        Object.defineProperty(e, 'target', {value: name.children[2]}) // Legs
        canvas.dispatchEvent(e)
        expect(e.defaultPrevented).toBe(true)
        expect(names()).toEqual(['Legs'])
        expect(labels()[0].children.map(c => c.textContent)).toEqual(['Table', '/', 'Legs'])
        // several objects: a box for each, and one around all
        ux.unit = 'cm'
        ux.select([lamp, table])
        expect(labels().map(l => l.children.map(c => c.textContent).join('') || l.textContent)).toEqual(['2 selected', '5.10 × 1.50 × 0.50 cm'])
        expect(lines().map(l => l.tagName + ' ' + l.getAttribute('stroke-width')).sort()).toEqual(['rect 1', 'rect 1', 'rect 1.5'])
    })

    test('overlay: a wrapper chain shows the innermost name that is not generic, also when its outermost object is selected', () => {
        const {ux, table, labels} = setup()
        const watch = group('Watch', mesh('Case'), mesh('Dial'))
        const scene = group('Scene', group('root', watch))
        table.parent!.add(scene)
        expect(ux.displayName(scene)).toBe('Watch')
        ux.select([watch.children[0] as IObject3D])
        expect(labels()[0].children.map(c => c.textContent)).toEqual(['Watch', '/', 'Case'])
    })

    test('overlay: the box of the hovered object, also inside the selected group', () => {
        const {ux, viewer, canvas, at, leg1, table, lines} = setup()
        canvas.dispatchEvent(ev('pointermove'))
        window.dispatchEvent(ev('pointermove', at(leg1)))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(lines().map(l => [l.tagName, l.getAttribute('stroke-width')])).toEqual([['rect', '1']]) // Table
        ux.select([table])
        viewer.dispatchEvent({type: 'preFrame'})
        expect(lines().map(l => l.tagName + ' ' + l.getAttribute('stroke-width')).sort()).toEqual(['rect 1', 'rect 1.5']) // Legs, Table
        ux.showHover = false
        expect(lines()).toHaveLength(1)
    })

    test('overlay: with a click by material, a hover box around each part of the material', () => {
        const {ux, viewer, canvas, at, leg1, leg2, lamp, lines} = setup()
        const metal = Object.assign(new MeshBasicMaterial(), {name: 'Metal'})
        for (const o of [leg1, leg2, lamp]) (o as any).material = metal
        ux.usePreset('materials')
        canvas.dispatchEvent(ev('pointermove'))
        window.dispatchEvent(ev('pointermove', at(leg1)))
        viewer.dispatchEvent({type: 'preFrame'})
        expect(ux.hoveredTargets.map(o => o.name)).toEqual(['Leg 1', 'Leg 2', 'Lamp'])
        expect(lines()).toHaveLength(3)
    })

    test('overlay: the box and brackets styles', () => {
        const {ux, lamp, lines} = setup()
        ux.select([lamp])
        ux.boxStyle = 'box'
        const edges = (d: string | null) => (d ?? '').split('M').length - 1
        // the camera at the origin sees the front (+z) and the left (-x) faces of the lamp: 7 edges; 5 are hidden
        expect(lines().map(l => edges(l.getAttribute('d')))).toEqual([7, 5])
        ux.xray = false
        expect(lines().map(l => edges(l.getAttribute('d')))).toEqual([7])
        ux.boxStyle = 'brackets'
        expect(lines().map(l => edges(l.getAttribute('d')))).toEqual([24]) // 3 strokes at each corner
    })

    test('overlay: a frame without a change does not draw; a render of a changed view, the selection or a setting does', () => {
        const {ux, viewer, canvas, camera, lamp, table, frame, lines, labels} = setup()
        ux.select([lamp])
        const x0 = lines()[0].getAttribute('x')
        const reads = vi.spyOn(canvas, 'getBoundingClientRect'), rootReads = vi.spyOn(frame(), 'getBoundingClientRect')
        frame()
        frame()
        expect(reads).not.toHaveBeenCalled() // no layout read and no DOM write while nothing changes
        expect(rootReads).not.toHaveBeenCalled()
        camera.position.x = 1
        camera.updateMatrixWorld(true)
        const render = (frameCount: number) => {
            viewer.renderManager.frameCount = frameCount
            viewer.dispatchEvent({type: 'preRender'})
        }
        render(3) // a progressive frame of the same view
        frame()
        expect(reads).not.toHaveBeenCalled()
        render(0) // the first frame of a changed view
        expect(lines()[0].getAttribute('x')).not.toBe(x0)
        // the canvas and the overlay are measured once per draw, not once per box corner
        expect([reads.mock.calls.length, rootReads.mock.calls.length]).toEqual([1, 1])
        reads.mockClear()
        rootReads.mockClear()
        ux.select([table])
        frame()
        expect([reads.mock.calls.length, rootReads.mock.calls.length]).toEqual([1, 1])
        ux.unit = 'cm'
        expect(labels()[1].textContent).toBe('1.70 × 1.50 × 0.50 cm')
        table.name = 'Desk' // a change the overlay does not see, until redrawOverlay
        expect(labels()[0].children.map(c => c.textContent)).toEqual(['Table'])
        ux.redrawOverlay()
        expect(labels()[0].children.map(c => c.textContent)).toEqual(['Desk'])
    })

    /**
     * Layouts of the page, as a browser reports them: where the containing block of the overlay is on the screen and its
     * scale, the layout box of the canvas (`offsetLeft`, `offsetTop`, `offsetWidth`, `offsetHeight`), and the box of the
     * canvas on the screen (`getBoundingClientRect`)
     */
    const layouts = [
        // the parent at (20, 20) on the screen, scrolled by (30, 70); the canvas at (40, 120) in its content
        {name: 'a scrolled positioned parent', block: {left: -10, top: -50, scale: 1}, offset: [40, 120, SIZE, SIZE], rect: [30, 70, SIZE, SIZE]},
        // the page scrolled by (5, 40); the body has a margin; the canvas at (58, 108) on the page: the offset of the
        // canvas and the containing block of the overlay are the page
        {name: 'a static body with a margin', block: {left: -5, top: -40, scale: 1}, offset: [58, 108, SIZE, SIZE], rect: [53, 68, SIZE, SIZE]},
        // the positioned parent at (10, 10); a static container in it scrolled by 70, the canvas at (8, 120) in that
        // container: the offset of the canvas does not count the scroll, and the overlay is not in the scrolled content
        {name: 'a scrolled ancestor that is not the offset parent', block: {left: 10, top: 10, scale: 1}, offset: [8, 120, SIZE, SIZE], rect: [18, 60, SIZE, SIZE]},
        // an ancestor at (20, 20) with transform: scale(0.5); the canvas at (50, 50) in it
        {name: 'a scale transform on an ancestor', block: {left: 20, top: 20, scale: 0.5}, offset: [50, 50, SIZE, SIZE], rect: [45, 45, SIZE / 2, SIZE / 2]},
        // the positioned parent at (20, 20); the canvas at (25, 25) in a static table cell at (15, 15) in that parent:
        // the cell is the offset parent of the canvas, not the containing block of the overlay
        {name: 'a static table cell', block: {left: 20, top: 20, scale: 1}, offset: [25, 25, SIZE, SIZE], rect: [60, 60, SIZE, SIZE]},
    ]

    test.each(layouts)('overlay: over the canvas, drawn in the CSS px of the canvas, with $name', ({block, offset, rect}) => {
        const drawn = () => {
            const s = setup()
            s.ux.select([s.lamp])
            return s
        }
        // the lines of the default layout: the canvas at the origin, no scale
        const expected = drawn().lines().map(l => l.getAttribute('x'))
        const {canvas, frame, lines} = drawn()
        const [offsetLeft, offsetTop, offsetWidth, offsetHeight] = offset, [left, top, width, height] = rect
        Object.assign(canvas, {offsetLeft, offsetTop, offsetWidth, offsetHeight, getBoundingClientRect: () => ({left, top, width, height})})
        const root = canvas.children[0]
        root.layout = block
        frame()
        const r = root.getBoundingClientRect()
        expect([r.left, r.top, r.width, r.height].map(v => +v.toFixed(1))).toEqual(rect) // on the canvas on the screen
        expect([root.style.width, root.style.height]).toEqual([`${SIZE}.0px`, `${SIZE}.0px`])
        expect(lines().map(l => l.getAttribute('x'))).toEqual(expected) // the same box in the CSS px of the canvas
    })

    test('overlay: a scroll of any element or a window resize that moves the canvas draws it again, at the new place', () => {
        const {ux, viewer, canvas, frame} = setup()
        // the canvas is in a static scrolling container; the containing block of the overlay is outside it, at the origin
        let left = 0, top = 0
        canvas.getBoundingClientRect = () => ({left, top, width: SIZE, height: SIZE})
        const root = canvas.children[0]
        frame()
        expect([root.style.left, root.style.top]).toEqual(['0.0px', '0.0px'])
        top = -30 // the container scrolls by 30 px
        frame()
        expect(root.style.top).toBe('0.0px') // no render, no change seen
        // scroll does not bubble: the window sees the scroll of any element in the capture phase
        window.dispatchEvent(new Event('scroll'))
        frame()
        expect(root.style.top).toBe('-30.0px')
        left = canvas.offsetLeft = 12 // a window resize moves the canvas, not its size: no render
        window.dispatchEvent(new Event('resize'))
        frame()
        expect(root.style.left).toBe('12.0px')
        const removed = vi.spyOn(globalThis, 'removeEventListener')
        ux.onRemove(viewer)
        for (const type of ['scroll', 'resize']) expect(removed.mock.calls.some(c => c[0] === type)).toBe(true)
    })

    test('overlay: another plugin that hides the box of the PickingPlugin (the outline) keeps it hidden after the overlay stops', () => {
        const {ux, picking, frame} = setup()
        const outline = {}
        picking.setWidgetHidden(outline, true)
        frame()
        ux.overlay = false
        frame()
        expect(picking.widgetHidden).toBe(true)
        picking.setWidgetHidden(outline, false)
        expect(picking.widgetHidden).toBe(false)
        // the setting of the app is never changed
        expect(picking.widgetEnabled).toBe(true)
    })

    test('overlay: the hover of the PickingPlugin is as before when the overlay stops, or as the app set it meanwhile', () => {
        const {ux, picking, frame} = setup()
        picking.hoverEnabled = false
        frame()
        ux.overlay = false
        frame()
        expect(picking.hoverEnabled).toBe(false)
        ux.overlay = true
        frame()
        picking.hoverEnabled = true // the app turns it on while the overlay draws
        ux.overlay = false
        frame()
        expect(picking.hoverEnabled).toBe(true)
    })

    test('overlay: a hover box of the PickingPlugin shown when the overlay starts is cleared', () => {
        const {picking, lamp, frame} = setup()
        picking.picker.setHoverObject(lamp)
        frame()
        expect(picking.picker.hoverObject).toBe(null)
    })

    test('overlay: off while an element without it is fullscreen (the canvas itself), then the box of the PickingPlugin is back', () => {
        const {ux, picking, canvas, frame} = setup()
        let fullscreen: any = null
        Object.defineProperty(document, 'fullscreenElement', {configurable: true, get: () => fullscreen})
        try {
            frame()
            expect(picking.widgetHidden).toBe(true)
            // FullScreenPlugin.enter() with no element: the canvas, not its overlay
            fullscreen = {contains: () => false}
            expect(frame().style.display).toBe('none')
            expect(picking.widgetHidden).toBe(false)
            expect(picking.hoverEnabled).toBe(true)
            // a container of the overlay (the viewer container): the overlay shows
            fullscreen = {contains: (n: any) => n === canvas.children[0]}
            expect(frame().style.display).toBe('')
            expect(picking.widgetHidden).toBe(true)
            fullscreen = null
            expect(frame().style.display).toBe('')
            expect(ux.overlay).toBe(true)
        } finally {
            delete (document as any).fullscreenElement
        }
    })

    test('overlay: off with the plugin or with `overlay` false, then the box of the PickingPlugin is back; onRemove removes it', () => {
        const {ux, picking, viewer, canvas, frame} = setup()
        frame()
        ux.enabled = false
        expect(frame().style.display).toBe('none')
        expect(picking.widgetHidden).toBe(false)
        ux.enabled = true
        expect(frame().style.display).toBe('')
        expect(picking.widgetHidden).toBe(true)
        ux.overlay = false
        expect(frame().style.display).toBe('none')
        expect(picking.hoverEnabled).toBe(true)
        ux.overlay = true
        frame()
        ux.onRemove(viewer)
        expect(canvas.children).toEqual([])
        expect(picking.widgetHidden).toBe(false)
        expect(picking.hoverEnabled).toBe(true)
        // added again: the overlay shows again
        ux.onAdded(viewer)
        expect(frame().style.display).toBe('')
        expect(picking.widgetHidden).toBe(true)
    })

    test('an editor plugin: a UI toggle for enabled, a constructor flag, and not saved in the viewer config', () => {
        const ux = new SelectionUxPlugin(false)
        expect(ux.enabled).toBe(false)
        expect(ux.toJSON).toBeUndefined()
        const ui = ux.uiConfig as any
        expect(ui.label).toBe('Selection UX')
        const toggle = ui.children.map((c: any) => typeof c === 'function' ? c() : c).find((c: any) => c.type === 'checkbox')
        expect(toggle.property).toEqual([ux, 'enabled'])
    })

    test('the overlay settings are in the UI folder, and a change there draws the overlay again', () => {
        const {ux, lamp, lines} = setup()
        const ui = ux.uiConfig as any
        const items = ui.children.map((c: any) => typeof c === 'function' ? c() : c)
        const props = items.map((c: any) => c.property?.[1])
        expect(props).toEqual(['enabled', 'clickSelects', 'modClickSelects', 'clickBehind', 'overlay', 'boxStyle', 'boxSpace', 'xray', 'showHover', 'showName', 'showSize', 'unit', 'accent'])
        expect(items[5].children.map((c: any) => c.label)).toEqual(['rect', 'box', 'brackets'])
        ux.select([lamp])
        expect(lines()[0].tagName).toBe('rect')
        const [obj, key] = items[5].property
        obj[key] = 'brackets' // as the UI sets it
        expect(lines()[0].tagName).toBe('path')
    })

    test('onRemove removes the listeners', () => {
        const {ux, viewer, picking, click, key, leg1, lamp} = setup()
        ux.select([lamp])
        ux.onRemove(viewer)
        click(leg1)
        key('Escape')
        expect(picking.getSelectedObjects()).toEqual([lamp])
    })
})

// endregion
