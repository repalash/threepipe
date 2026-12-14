/**
 * OutlinePlugin (webgi-plugins) hides the box widget of the PickingPlugin while it outlines the selection, and keeps it
 * for a selected line: on each change of the selection, with PickingPlugin.setWidgetHidden, and through widgetEnabled
 * on a threepipe before setWidgetHidden. No WebGL.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'

let tp: any, OutlinePlugin: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    OutlinePlugin = (await import('../../plugins/webgi-plugins/src/plugins/postprocessing/OutlinePlugin')).OutlinePlugin
}, 60_000)

function setup(picking: any) {
    const plugin = new OutlinePlugin()
    plugin.enableDynamicSelection = false // no transparency animation
    Object.assign(plugin, {_viewer: {getPlugin: () => picking, setDirty: vi.fn(), renderManager: {screenPass: {setDirty: vi.fn()}}}, _pickingPlugin: picking})
    const select = (o: any) => {
        picking.selected = o
        plugin._onSelectedObjectChanged()
    }
    return {plugin, select}
}

describe('OutlinePlugin and the box widget of the PickingPlugin', {timeout: 60_000}, () => {
    test('a change of the selection updates the box: hidden for a mesh, shown for a line', () => {
        const hiders = new Set<object>()
        const picking: any = {selected: null, getSelectedObject() {
            return this.selected
        }, setWidgetHidden: (o: object, h: boolean) => h ? hiders.add(o) : hiders.delete(o)}
        const {select} = setup(picking)
        select(new tp.Mesh())
        expect(hiders.size).toBe(1)
        select(new tp.Line())
        expect(hiders.size).toBe(0)
        select(new tp.Mesh())
        expect(hiders.size).toBe(1)
        // while the transparency animation runs (it returns before it sets the transparency): the box follows too
        const {plugin: animating, select: selectAnimating} = setup(picking)
        selectAnimating(new tp.Mesh())
        animating._animationCallBack = () => undefined
        selectAnimating(new tp.Line())
        expect(hiders.has(animating)).toBe(false)
    })

    test('removed with a mesh selected: the box shows again, also after the teardown sets the texture', () => {
        const hiders = new Set<object>()
        const picking: any = {selected: null, getSelectedObject() {
            return this.selected
        }, setWidgetHidden: (o: object, h: boolean) => h ? hiders.add(o) : hiders.delete(o), removeEventListener: vi.fn()}
        const {plugin, select} = setup(picking)
        select(new tp.Mesh())
        expect(hiders.size).toBe(1)
        const viewer = Object.assign(plugin._viewer, {
            getPlugin: (t: any) => t === tp.PickingPlugin ? picking : undefined,
            console: {error: vi.fn()},
            removeEventListener: vi.fn(),
            renderManager: {screenPass: {setDirty: vi.fn(), material: {unregisterMaterialExtensions: vi.fn()}}, disposeTarget: vi.fn(), unregisterPass: vi.fn()},
        })
        plugin.target = {} // the teardown disposes it and sets the texture (a uniform: setDirty)
        vi.stubGlobal('document', {removeEventListener: vi.fn()}) // the mouse move listener (no DOM in Node)
        try {
            plugin.onRemove(viewer)
        } finally {
            vi.unstubAllGlobals()
        }
        expect(hiders.size).toBe(0)
    })

    test('a threepipe before setWidgetHidden: through widgetEnabled, and only what it turned off is turned on again', () => {
        const picking: any = {selected: null, widgetEnabled: true, getSelectedObject() {
            return this.selected
        }}
        const {plugin, select} = setup(picking)
        select(new tp.Mesh())
        expect(picking.widgetEnabled).toBe(false)
        select(new tp.Line())
        expect(picking.widgetEnabled).toBe(true)
        // off by the app: it stays off
        picking.widgetEnabled = false
        select(new tp.Mesh())
        plugin._hidePickingWidget(picking, false)
        expect(picking.widgetEnabled).toBe(false)
    })
})
