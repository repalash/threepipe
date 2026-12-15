/**
 * PickingPlugin.widgetEnabled turns off the hover widget too, not only the selection widgets: while the widgets are off
 * the hover updates do not move it, so it would stay on the last hovered object. No WebGL.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'

let tp: any
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

describe('PickingPlugin.widgetEnabled and the hover widget', {timeout: 60_000}, () => {
    test('off detaches the hover widget; on attaches it to the hovered object again', () => {
        const plugin = new tp.PickingPlugin()
        const hover = {attach: vi.fn(), detach: vi.fn()}
        const hovered = new tp.Mesh()
        ;(plugin as any)._hoverWidget = hover
        ;(plugin as any)._picker = {hoverObject: hovered, selectedObject: null}
        plugin.widgetEnabled = false
        expect(hover.detach).toHaveBeenCalledTimes(1)
        plugin.widgetEnabled = true
        expect(hover.attach).toHaveBeenCalledWith(hovered)
    })

    test('setWidgetHidden: the box hides while an owner hides it, and two owners do not undo each other', () => {
        const plugin = new tp.PickingPlugin()
        const hover = {attach: vi.fn(), detach: vi.fn()}
        const hovered = new tp.Mesh()
        ;(plugin as any)._hoverWidget = hover
        ;(plugin as any)._picker = {hoverObject: hovered, selectedObject: null}
        const outline = {}, overlay = {}
        plugin.setWidgetHidden(outline, true)
        expect(plugin.widgetHidden).toBe(true)
        expect(hover.detach).toHaveBeenCalledTimes(1)
        plugin.setWidgetHidden(overlay, true)
        plugin.setWidgetHidden(outline, false) // the overlay still hides it
        expect(plugin.widgetHidden).toBe(true)
        expect(hover.attach).not.toHaveBeenCalled()
        plugin.setWidgetHidden(overlay, false)
        expect(plugin.widgetHidden).toBe(false)
        expect(hover.attach).toHaveBeenCalledWith(hovered)
        // the setting of the app is not changed, and it still turns the box off
        expect(plugin.widgetEnabled).toBe(true)
        plugin.widgetEnabled = false
        plugin.setWidgetHidden(outline, true)
        plugin.setWidgetHidden(outline, false)
        expect(hover.attach).toHaveBeenCalledTimes(1)
    })
})
