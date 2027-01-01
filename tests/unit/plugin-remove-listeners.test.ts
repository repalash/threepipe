/**
 * Plugins that are removed take the listeners they added with them: no event reaches a removed plugin, and one that is
 * added again handles each event once (Node, no WebGL).
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, Object3D} from 'three'

vi.mock('../../plugins/gaussian-splatting/src/three-gaussian-splat/ThreeGaussianSplatPlugin.css?inline', () => ({default: ''}))
vi.mock('../../plugins/gaussian-splatting/src/three-gaussian-splat/cpp-sorter/SortWorkerManager', () => ({SortWorkerManager: class {}}))

let tp: typeof import('threepipe')
beforeAll(async() => {
    // the window of the node setup has no events, and its elements cannot be removed
    Object.assign(window, {addEventListener: vi.fn(), removeEventListener: vi.fn()})
    const createElement = document.createElement.bind(document)
    document.createElement = ((tag: string) => Object.assign(createElement(tag), {remove: vi.fn()})) as any
    tp = await import('threepipe')
}, 60_000)

/** An event dispatcher that knows how many listeners it has */
class Counted extends EventDispatcher<any> {
    listeners = new Set<string>()
    private _ids = new Map<any, number>()
    private _key(type: string, l: any) {
        if (!this._ids.has(l)) this._ids.set(l, this._ids.size)
        return type + ':' + this._ids.get(l)
    }
    addEventListener(type: any, l: any) {
        super.addEventListener(type, l)
        this.listeners.add(this._key(type, l))
    }
    removeEventListener(type: any, l: any) {
        super.removeEventListener(type, l)
        this.listeners.delete(this._key(type, l))
    }
}

function fakeViewer() {
    const picking = Object.assign(new Counted(), {selected: undefined as any, getSelectedObject: () => picking.selected})
    const scene = Object.assign(new Counted(), {
        mainCamera: new tp.PerspectiveCamera2(''),
        addObject: vi.fn(), remove: vi.fn(),
    })
    const canvas = {addEventListener: vi.fn(), removeEventListener: vi.fn(), style: {}, ownerDocument: {addEventListener: vi.fn(), removeEventListener: vi.fn()}}
    const viewer = Object.assign(new Counted(), {
        scene, canvas, container: undefined, console,
        timeline: new Counted(),
        object3dManager: Object.assign(new Counted(), {getObjects: () => [], getMaterials: () => []}),
        renderManager: Object.assign(new Counted(), {
            gbufferUnpackExtension: {} as any, gbufferTarget: {}, renderer: {}, webglRenderer: {background: {getBoxMesh: () => undefined}},
            registerPass: vi.fn(), unregisterPass: vi.fn(), disposeTarget: vi.fn(),
            createTarget: () => ({texture: {}}),
        }),
        assetManager: {importer: {addImporter: vi.fn(), removeImporter: vi.fn()}},
        actions: {register: () => () => undefined},
        getPlugin: (t: any) => t === tp.PickingPlugin ? picking : undefined,
        forPlugin: vi.fn(), setDirty: vi.fn(),
    })
    const count = () => [viewer, picking, scene, viewer.timeline, viewer.object3dManager, viewer.renderManager].reduce((n, d) => n + d.listeners.size, 0)
    return {viewer: viewer as any, picking, count}
}

/** SSAOPlugin with a pass that only keeps its material extensions (the real one needs WebGL classes) */
function ssaoPlugin() {
    const plugin: any = new tp.SSAOPlugin()
    plugin._createPass = () => {
        const extensions: any[] = []
        return {extensions, material: {
            registerMaterialExtensions: (e: any[]) => extensions.push(...e),
            unregisterMaterialExtensions: (e: any[]) => e.forEach(e1 => extensions.splice(extensions.indexOf(e1), 1)),
        }}
    }
    return plugin
}

describe('a removed plugin leaves no listeners', {timeout: 60_000}, () => {
    test.each([
        ['TransformControlsPlugin', () => new tp.TransformControlsPlugin()],
        ['PivotControlsPlugin', () => new tp.PivotControlsPlugin()],
        ['PivotEditPlugin', () => new tp.PivotEditPlugin()],
        ['SSAOPlugin', () => ssaoPlugin()],
        ['HDRiGroundPlugin', () => new tp.HDRiGroundPlugin()],
        ['AnimationObjectPlugin', () => new tp.AnimationObjectPlugin()],
        ['ThreeGaussianSplatPlugin', async() => new (await import('../../plugins/gaussian-splatting/src/three-gaussian-splat/ThreeGaussianSplatPlugin')).ThreeGaussianSplatPlugin()],
    ])('%s', async(_, create) => {
        const {viewer, count} = fakeViewer()
        const plugin: any = await create()
        for (let i = 0; i < 2; i++) { // and when it is added again
            plugin.onAdded(viewer)
            expect(count()).toBeGreaterThan(0)
            plugin.onRemove(viewer)
            expect(count()).toBe(0)
            expect(plugin._viewer).toBeUndefined()
        }
    })
})

describe('plugins that are added again', {timeout: 60_000}, () => {
    test.each(['TransformControlsPlugin', 'PivotControlsPlugin'] as const)('%s handles a selection once', (name) => {
        const {viewer, picking} = fakeViewer()
        const plugin = new tp[name]()
        plugin.onAdded(viewer)
        plugin.onRemove(viewer)
        plugin.onAdded(viewer)
        plugin.selectionFilterTest = vi.fn(o => o)
        picking.dispatchEvent({type: 'selectedObjectChanged', object: new Object3D()})
        expect(plugin.selectionFilterTest).toHaveBeenCalledTimes(1)
    })

    test('PivotEditPlugin: a click on the marker toggles the edit once, for the object selected meanwhile', () => {
        const {viewer, picking} = fakeViewer()
        const plugin: any = new tp.PivotEditPlugin()
        plugin.onAdded(viewer)
        plugin.onRemove(viewer)
        picking.selected = new Object3D()
        plugin.onAdded(viewer)
        expect(plugin._selectedObject).toBe(picking.selected)
        plugin._onEditPivotChange = vi.fn() // no gizmo
        picking.dispatchEvent({type: 'hitObject', kind: 'select', intersects: {selectedHandle: plugin._pivotMarker}})
        expect(plugin.editPivot).toBe(true)
    })

    test('SSAOPlugin: the new pass gets the unpack extension, and the extension can change when it is removed', () => {
        const {viewer} = fakeViewer()
        const plugin = ssaoPlugin()
        plugin.onAdded(viewer)
        plugin.onRemove(viewer)
        expect(() => viewer.renderManager.dispatchEvent({type: 'gbufferUnpackExtensionChanged'})).not.toThrow()
        plugin.onAdded(viewer)
        expect(plugin.pass.extensions).toEqual([viewer.renderManager.gbufferUnpackExtension])
    })
})
