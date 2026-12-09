/**
 * Formats that are Z-up by definition come in Y-up (three.js), standing on the ground (Node).
 * Calls the importers' transform on what their three.js loaders return (a Group), without parsing files: the loaders read
 * XML with DOMParser, which Node doesn't have.
 */
import {beforeAll, describe, expect, it} from 'vitest'
import {Box3, BoxGeometry, Group, LoadingManager, Mesh, Vector3} from 'three'

let extra: typeof import('../../plugins/extra-importers/src')
beforeAll(async() => {
    await import('threepipe') // core first, it has circular static-init dependencies
    extra = await import('../../plugins/extra-importers/src')
}, 60_000)

// a column 1 x 1 wide and 4 tall in Z, standing on the XY plane, as a 3D printing file describes it
function zUpColumn() {
    const geometry = new BoxGeometry(1, 1, 4).translate(0, 0, 2)
    const group = new Group()
    group.add(new Mesh(geometry))
    return group
}

function loaderOf(plugin: any) {
    return plugin._importer.ctor({loadingManager: new LoadingManager()})
}

describe('Z-up formats are turned Y-up', () => {
    it.each(['ThreeMFLoadPlugin', 'AMFLoadPlugin'] as const)('%s', (name) => {
        const loader = loaderOf(new extra[name]())
        const res = loader.transform(zUpColumn(), {})
        res.updateMatrixWorld(true)
        const box = new Box3().setFromObject(res)
        const size = box.getSize(new Vector3())
        expect(size.y).toBeCloseTo(4, 5) // tall in Y now
        expect(size.z).toBeCloseTo(1, 5)
        expect(box.min.y).toBeCloseTo(0, 5) // still standing on the ground, not hanging below it
    })
})
