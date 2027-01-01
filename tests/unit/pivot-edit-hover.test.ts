/**
 * PivotEditPlugin: a click on the pivot marker toggles the pivot edit, a hover over it does not (with Hover Enabled every
 * pointer move over the marker is sent as a hitObject too). No WebGL.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

describe('PivotEditPlugin marker', {timeout: 60_000}, () => {
    function setup() {
        const picking = Object.assign(new tp.EventDispatcher(), {getSelectedObject: () => undefined})
        const viewer = {
            getPlugin: (type: any) => type === tp.PickingPlugin ? picking : undefined,
            forPlugin: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            setDirty: () => {},
            actions: {register: () => () => {}},
            scene: {addObject: () => {}, remove: () => {}},
        }
        const plugin = new tp.PivotEditPlugin()
        plugin.onAdded(viewer)
        const hit = (kind: 'select' | 'hover') => {
            const intersects: any = {selectedObject: null, intersect: null, intersects: [], selectedHandle: (plugin as any)._pivotMarker}
            picking.dispatchEvent({type: 'hitObject', time: 0, intersects, kind})
            return !!intersects.consumed
        }
        return {plugin, hit}
    }

    test('a hover over the marker does nothing, a click toggles the edit and is consumed', () => {
        const {plugin, hit} = setup()
        expect(hit('hover')).toBe(false)
        expect(plugin.editPivot).toBe(false)
        expect(hit('select')).toBe(true)
        expect(plugin.editPivot).toBe(true)
        hit('hover')
        expect(plugin.editPivot).toBe(true) // the hover does not end it
        hit('select')
        expect(plugin.editPivot).toBe(false)
    })
})
