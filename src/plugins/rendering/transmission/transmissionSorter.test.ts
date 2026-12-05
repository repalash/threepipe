/**
 * TransmissionSorter: the layers, the draw order, the medium around an object and the refreshed rectangles of the sorted
 * transmission render (TransmissionPlugin.sortedTransmission).
 */
import {expect, test} from 'vitest'
import {BoxGeometry, Mesh, MeshPhysicalMaterial, PerspectiveCamera, Scene, SphereGeometry} from 'three'
import {TransmissionSorter} from './TransmissionSorter'

function glass(ior: number, thickness = 1) {
    return new MeshPhysicalMaterial({transmission: 1, thickness, ior})
}

// a glass (a closed box of 1 m) with a liquid (a box of 0.6 m) inside, and a smaller glass ball beside them, in front
// of a camera at z = 5
function makeScene() {
    const scene = new Scene()
    const outer = new Mesh(new BoxGeometry(1, 1, 1), glass(1.5))
    const liquid = new Mesh(new BoxGeometry(0.6, 0.6, 0.6), glass(1.333))
    const ball = new Mesh(new SphereGeometry(0.3), glass(1.5))
    ball.position.set(3, 0, 0)
    outer.name = 'outer'
    liquid.name = 'liquid'
    ball.name = 'ball'
    scene.add(outer, liquid, ball)
    scene.updateMatrixWorld()
    const camera = new PerspectiveCamera(60, 1, 0.1, 100)
    camera.position.set(0, 0, 5)
    camera.updateMatrixWorld()
    return {scene, camera, outer, liquid, ball}
}

const isVolume = (m: any) => m.transmission > 0 && m.thickness > 0

test('a liquid in a glass is in the layer above the glass behind it, a glass apart is in layer 0', () => {
    const {scene, camera, outer, liquid, ball} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.objects.length).toBe(3)
    // the liquid's bounding sphere is smaller: its nearest point is farther, so it is drawn before the glass
    expect(sorter.nearDistanceOf(liquid)).toBeGreaterThan(sorter.nearDistanceOf(outer))
    expect(sorter.layerOf(liquid)).toBe(0)
    expect(sorter.layerOf(outer)).toBe(1)
    expect(sorter.layerOf(ball)).toBe(0)
    expect(sorter.layerCount).toBe(2)
})

test('the medium around an object is the smallest volume that contains it, air (1) otherwise', () => {
    const {scene, camera, outer, liquid, ball} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    expect(sorter.outerIorOf(outer)).toBe(1)
    expect(sorter.outerIorOf(ball)).toBe(1)
    // a thin-walled glass (thickness 0) is no volume: it contains nothing
    ;(outer.material as MeshPhysicalMaterial).thickness = 0
    outer.position.x = 1e-9 // a change of the transforms finds the containers again
    outer.updateMatrixWorld()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
})

test('the sort draws by layer, then the farthest first; renderOrder and the group order come before', () => {
    // the ball is farther from the camera than the liquid, both in layer 0
    const {scene, camera, outer, liquid, ball} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    const item = (object: Mesh, id: number, renderOrder = 0, groupOrder = 0) => ({id, object, renderOrder, groupOrder})
    const items = [item(outer, 1), item(liquid, 2), item(ball, 3)]
    expect(items.slice().sort(sorter.sort).map(i => i.object.name)).toEqual(['ball', 'liquid', 'outer'])
    items[0].renderOrder = -1
    expect(items.slice().sort(sorter.sort)[0].object.name).toBe('outer')
    items[1].groupOrder = -1
    expect(items.slice().sort(sorter.sort)[0].object.name).toBe('liquid')
})

test('refreshRect: no refresh before an object that overlaps nothing drawn since the last one', () => {
    const {scene, camera, outer, liquid, ball} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.refreshRect(ball)).toBeUndefined()
    expect(sorter.refreshRect(liquid)).toBeUndefined()
    // the glass overlaps the liquid: refresh the rectangle of what was drawn (ball and liquid), in uv (it can reach
    // past the screen: the passes clamp it)
    const dirty = sorter.refreshRect(outer)!
    expect(dirty).toBeDefined()
    const liquidRect = sorter.rectOf(liquid), ballRect = sorter.rectOf(ball)
    expect(dirty.min.x).toBeCloseTo((Math.min(liquidRect.min.x, ballRect.min.x) + 1) / 2)
    expect(dirty.max.x).toBeCloseTo((Math.max(liquidRect.max.x, ballRect.max.x) + 1) / 2)
    expect(sorter.refreshedObjects.map(o => o.name)).toEqual(['ball', 'liquid'])
})

test('an object behind the camera plane covers the whole screen', () => {
    const {scene, camera, outer} = makeScene()
    camera.position.set(0, 0, 0.2) // inside the glass
    camera.updateMatrixWorld()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    const rect = sorter.rectOf(outer)
    expect(rect.min.toArray()).toEqual([-1, -1])
    expect(rect.max.toArray()).toEqual([1, 1])
    expect(sorter.nearDistanceOf(outer)).toBe(0)
})
