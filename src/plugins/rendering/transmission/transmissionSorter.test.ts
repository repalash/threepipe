/**
 * TransmissionSorter: the layers, the draw order, the medium around an object and the refreshed rectangles of the sorted
 * transmission render (TransmissionPlugin.sortedTransmission).
 */
import {expect, test} from 'vitest'
import {BatchedMesh, Bone, BoxGeometry, BufferGeometry, GLBufferAttribute, CylinderGeometry, Float32BufferAttribute, PlaneGeometry, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, OrthographicCamera, PerspectiveCamera, Plane, Scene, Skeleton, SkinnedMesh, Sphere, SphereGeometry, Texture, Uint16BufferAttribute, Vector3} from 'three'
import {TransmissionSorter, transmissionHullPoints} from './TransmissionSorter'
import {displacementReach} from './TransmissionDisplacement'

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
    // a thin-walled glass (thickness 0) is no volume: it contains nothing; and a volume again, without a move
    ;(outer.material as MeshPhysicalMaterial).thickness = 0
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    ;(outer.material as MeshPhysicalMaterial).thickness = 1
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    // thin-walled from the start, then a volume: the containers are found again
    const fresh = new TransmissionSorter()
    ;(outer.material as MeshPhysicalMaterial).thickness = 0
    fresh.begin(camera, scene, isVolume)
    expect(fresh.outerIorOf(liquid)).toBe(1)
    ;(outer.material as MeshPhysicalMaterial).thickness = 1
    fresh.begin(camera, scene, isVolume)
    expect(fresh.outerIorOf(liquid)).toBeCloseTo(1.5)
})

test('the containers are found again when the vertices of a mesh move (geometry.translate), with no move of the mesh', () => {
    const {scene, camera, liquid} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    liquid.geometry.translate(0, 0, -3) // out of the glass, behind it: the uuid and matrixWorld stay
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
})

test('only the drawn triangles of a volume contain: its draw range, and the groups of its volume materials', () => {
    const {scene, camera, outer, liquid} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    outer.geometry.setDrawRange(0, 0) // nothing drawn
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    outer.geometry.setDrawRange(0, Infinity)
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    // a box with two of its six faces (groups of BoxGeometry) in a material that is no volume: open, it contains nothing
    const wall = glass(1.5), open = glass(1.5, 0)
    ;(outer as Mesh).material = [wall, wall, open, open, wall, wall]
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    ;(outer as Mesh).material = [wall, wall, wall, wall, wall, wall]
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
})

test('an instanced mesh covers the screen and the distance of all its instances, and contains nothing', () => {
    const {scene, camera, liquid, ball} = makeScene()
    // instances at x = -3 and x = 3: the base box at the origin covers neither the ball (x = 3) nor the left side
    const instanced = new InstancedMesh(new BoxGeometry(0.5, 0.5, 0.5), glass(1.5), 2)
    instanced.setMatrixAt(0, new Matrix4().makeTranslation(-3, 0, 0))
    instanced.setMatrixAt(1, new Matrix4().makeTranslation(3, 0, 1))
    scene.remove(scene.getObjectByName('outer')!)
    scene.add(instanced)
    scene.updateMatrixWorld()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    const rect = sorter.rectOf(instanced)
    expect(rect.min.x).toBeLessThan(sorter.rectOf(liquid).min.x)
    expect(rect.intersectsBox(sorter.rectOf(ball))).toBe(true) // the instance in front of the ball overlaps it
    expect(sorter.layerOf(ball)).not.toBe(sorter.layerOf(instanced))
    // the nearest instance (z = 1) is nearer than the liquid at the origin
    expect(sorter.nearDistanceOf(instanced)).toBeLessThan(sorter.nearDistanceOf(liquid))
    // a moved instance: found again, without a change of the mesh's own transform
    instanced.setMatrixAt(1, new Matrix4().makeTranslation(-2, 0, 0)) // both on the left now
    instanced.instanceMatrix.needsUpdate = true
    sorter.begin(camera, scene, isVolume)
    expect(sorter.rectOf(instanced).intersectsBox(sorter.rectOf(ball))).toBe(false)
    expect(sorter.outerIorOf(ball)).toBe(1)
})

test('a batched mesh covers the screen and the distance of all its instances, and contains nothing', () => {
    const {scene, camera, liquid, ball} = makeScene()
    // instances at x = -3 and x = 3, as the instanced mesh above: its geometry's box is at the origin
    const batched = new BatchedMesh(2, 64, 64, glass(1.5))
    const box = batched.addGeometry(new BoxGeometry(0.5, 0.5, 0.5))
    batched.setMatrixAt(batched.addInstance(box), new Matrix4().makeTranslation(-3, 0, 0))
    const front = batched.addInstance(box)
    batched.setMatrixAt(front, new Matrix4().makeTranslation(3, 0, 1))
    scene.remove(scene.getObjectByName('outer')!)
    scene.add(batched)
    scene.updateMatrixWorld()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    const rect = sorter.rectOf(batched)
    expect(rect.min.x).toBeLessThan(sorter.rectOf(liquid).min.x)
    expect(rect.intersectsBox(sorter.rectOf(ball))).toBe(true)
    expect(sorter.nearDistanceOf(batched)).toBeLessThan(sorter.nearDistanceOf(liquid))
    expect(sorter.outerIorOf(ball)).toBe(1) // not a container
    // a moved instance: found again
    batched.setMatrixAt(front, new Matrix4().makeTranslation(-2, 0, 0))
    sorter.begin(camera, scene, isVolume)
    expect(sorter.rectOf(batched).intersectsBox(sorter.rectOf(ball))).toBe(false)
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

test('groups: glass of a group is not layered or refreshed over its own group, glass of another one between still is', () => {
    const {scene, camera, outer, liquid, ball} = makeScene()
    const sorter = new TransmissionSorter()
    // the glass and the liquid follow the ray through each other (e.g. both traced)
    const traced = (o: any) => o === outer || o === liquid ? 'traced' : undefined
    sorter.begin(camera, scene, isVolume, traced)
    expect(sorter.groupOf(outer)).toBe('traced')
    expect(sorter.groupOf(ball)).toBeUndefined()
    expect(sorter.layerOf(liquid)).toBe(0)
    expect(sorter.layerOf(outer)).toBe(0)
    expect(sorter.layerCount).toBe(1)
    expect(sorter.refreshRect(ball)).toBeUndefined()
    expect(sorter.refreshRect(liquid)).toBeUndefined()
    expect(sorter.refreshRect(outer)).toBeUndefined() // the liquid is met by the glass's own ray
    // a glass of no group behind them, drawn between the two: it is refreshed (with the liquid) before the glass
    const back = new Mesh(new BoxGeometry(1.2, 1.2, 0.1), glass(1.5))
    back.name = 'back'
    back.position.set(0, 0, -2)
    scene.add(back)
    scene.updateMatrixWorld()
    const tracedOuter = (o: any) => o === outer || o === back ? 'traced' : undefined
    sorter.begin(camera, scene, isVolume, tracedOuter)
    expect(sorter.layerOf(liquid)).toBeGreaterThan(sorter.layerOf(back))
    expect(sorter.layerOf(outer)).toBeGreaterThan(sorter.layerOf(liquid))
    expect(sorter.refreshRect(back)).toBeUndefined()
    expect(sorter.refreshRect(liquid)).toBeDefined() // the liquid (no group) over the back glass
    expect(sorter.refreshRect(outer)).toBeDefined() // the glass over the liquid (another group)
    expect(sorter.refreshedObjects.map(o => o.name)).toEqual(['liquid'])
    // without groups, as before
    sorter.begin(camera, scene, isVolume)
    expect(sorter.groupOf(outer)).toBeUndefined()
})

test('refreshRect: the next material groups of an object (one draw each) do not refresh over the object itself', () => {
    const {scene, camera, outer, liquid, ball} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.refreshRect(ball)).toBeUndefined()
    expect(sorter.refreshRect(ball)).toBeUndefined() // its second group
    expect(sorter.refreshRect(liquid)).toBeUndefined()
    expect(sorter.refreshRect(outer)).toBeDefined() // over the liquid
    expect(sorter.refreshRect(outer)).toBeUndefined()
    expect(sorter.refreshedObjects.map(o => o.name)).toEqual(['ball', 'liquid']) // each once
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

test('with an orthographic camera, glass is sorted by its depth along the view, not its distance', () => {
    // camera at the origin looking down -z: the box at x = 10 is in front of the one at x = 9 (z -5 against -6), but
    // farther from the camera position
    const scene = new Scene()
    const front = new Mesh(new BoxGeometry(2, 2, 0.1), glass(1.5))
    const back = new Mesh(new BoxGeometry(2, 2, 0.1), glass(1.5))
    front.position.set(10, 0, -5)
    back.position.set(9, 0, -6)
    scene.add(front, back)
    scene.updateMatrixWorld()
    const camera = new OrthographicCamera(5, 15, 5, -5, -10, 100) // a negative near: it sees behind its position
    camera.updateMatrixWorld()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.objects.length).toBe(2)
    expect(sorter.nearDistanceOf(back)).toBeGreaterThan(sorter.nearDistanceOf(front))
    expect(sorter.layerOf(back)).toBe(0)
    expect(sorter.layerOf(front)).toBe(1)
    // the front box behind the camera position (seen, the near is negative): a negative depth, still drawn last
    front.position.z = 0.5
    scene.updateMatrixWorld()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.nearDistanceOf(front)).toBeLessThan(0)
    expect(sorter.layerOf(front)).toBe(1)
})

test('the bounds of a displaced object are grown by the reach of its displacement', () => {
    const disp = (p: Partial<MeshPhysicalMaterial>) => new Mesh(new SphereGeometry(0.3), Object.assign(glass(1.5), p))
    expect(displacementReach(disp({displacementScale: 2}))).toBe(0) // no map: not displaced
    expect(displacementReach(disp({displacementMap: new Texture()}))).toBe(1) // scale 1, bias 0
    expect(displacementReach(disp({displacementMap: new Texture(), displacementScale: 0.2, displacementBias: -0.5}))).toBe(0.5)
    expect(displacementReach(disp({displacementMap: new Texture(), displacementScale: -0.4, displacementBias: 0.1}))).toBeCloseTo(0.3)

    const {scene, camera, ball} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    const width = sorter.rectOf(ball).max.x - sorter.rectOf(ball).min.x
    const near = sorter.nearDistanceOf(ball)
    ball.material.displacementMap = new Texture()
    ball.material.displacementScale = 0.3 // radius 0.3 to up to 0.6
    sorter.begin(camera, scene, isVolume)
    expect(sorter.rectOf(ball).max.x - sorter.rectOf(ball).min.x).toBeGreaterThan(width * 1.8)
    expect(sorter.nearDistanceOf(ball)).toBeCloseTo(near - 0.3)
})

test('a mesh with a material array and no groups draws nothing (as three), and contains nothing', () => {
    const {scene, camera, outer, liquid} = makeScene()
    outer.geometry.clearGroups()
    outer.material = [glass(1.5)] as any
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    outer.geometry.addGroup(0, Infinity, 0) // drawn: its walls again
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
})

test('the containers are found again when a volume changes between a material and an array of it, with the same geometry', () => {
    const {scene, camera, outer, liquid} = makeScene()
    outer.geometry.clearGroups() // [material] has no walls then, the material alone the whole geometry
    const material = glass(1.5)
    outer.material = material
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    outer.material = [material] as any
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    outer.material = material
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
})

test('the medium of a volume with a material array is a material its groups draw, not an unused entry', () => {
    const {scene, camera, outer, liquid} = makeScene()
    outer.geometry.clearGroups()
    outer.geometry.addGroup(0, Infinity, 1) // every triangle with the entry 1
    outer.material = [glass(1.1), glass(1.5)] as any
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
})

test('a volume does not contain an object where its clipping cuts it away', () => {
    const {scene, camera, outer, liquid} = makeScene()
    const sorter = new TransmissionSorter()
    const all = new Plane(new Vector3(0, 0, 1), -10) // cuts away everything near the origin (z < 10)
    const back = new Plane(new Vector3(0, 0, 1), 0.4) // cuts away z < -0.4 only: the centre is kept
    outer.material.clippingPlanes = [all]
    sorter.begin(camera, scene, isVolume, undefined, {clippingPlanes: [], localClippingEnabled: false})
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5) // local clipping off: not clipped
    sorter.begin(camera, scene, isVolume, undefined, {clippingPlanes: [], localClippingEnabled: true})
    expect(sorter.outerIorOf(liquid)).toBe(1) // the container is cut away where the liquid is
    outer.material.clippingPlanes = [back]
    sorter.begin(camera, scene, isVolume, undefined, {clippingPlanes: [], localClippingEnabled: true})
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5) // cut open behind, kept at the liquid
    back.constant = -0.4 // edited in place: cuts away z < 0.4, the centre too
    sorter.begin(camera, scene, isVolume, undefined, {clippingPlanes: [], localClippingEnabled: true})
    expect(sorter.outerIorOf(liquid)).toBe(1)
    // clipIntersection: cut away only where all the planes cut
    outer.material.clippingPlanes = [all, new Plane(new Vector3(0, 0, -1), 10)]
    outer.material.clipIntersection = true
    sorter.begin(camera, scene, isVolume, undefined, {clippingPlanes: [], localClippingEnabled: true})
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    // the renderer's planes cut every material
    outer.material.clippingPlanes = null
    sorter.begin(camera, scene, isVolume, undefined, {clippingPlanes: [all], localClippingEnabled: false})
    expect(sorter.outerIorOf(liquid)).toBe(1)
})


test('a volume wholly cut away by its alpha cut contains nothing', () => {
    const {scene, camera, outer, liquid} = makeScene()
    const sorter = new TransmissionSorter()
    outer.material.alphaTest = 0.5
    outer.material.opacity = 0.4 // under the cut: discarded everywhere
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    outer.material.opacity = 1 // kept
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    outer.material.alphaTest = 0
    outer.material.alphaHash = true
    outer.material.opacity = 0
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    // a cut by the map's alpha is per pixel: the walls are kept
    outer.material.alphaHash = false
    outer.material.alphaTest = 0.5
    outer.material.opacity = 1
    outer.material.map = new Texture()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
})

test('a volume the GPU deforms (skinned, morphed) contains nothing: its position buffer is not its shape', () => {
    const {scene, camera, outer, liquid} = makeScene()
    const sorter = new TransmissionSorter()
    outer.geometry.morphAttributes.position = [outer.geometry.attributes.position.clone()]
    outer.updateMorphTargets()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    delete outer.geometry.morphAttributes.position
    // a skinned glass with the same box, its bone at the origin
    const geometry = outer.geometry.clone()
    const count = geometry.attributes.position.count
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4))
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(count * 4).map((_, i) => i % 4 === 0 ? 1 : 0), 4))
    const skinned = new SkinnedMesh(geometry, outer.material)
    const bone = new Bone()
    skinned.add(bone)
    skinned.bind(new Skeleton([bone]))
    outer.removeFromParent()
    scene.add(skinned)
    scene.updateMatrixWorld()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
})

test('a skinned glass is sorted where its bones put it, not in its bind pose', () => {
    const {scene, camera, ball} = makeScene()
    const geometry = new BoxGeometry(0.5, 0.5, 0.5)
    const count = geometry.attributes.position.count
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4))
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(count * 4).map((_, i) => i % 4 === 0 ? 1 : 0), 4))
    const skinned = new SkinnedMesh(geometry, glass(1.5))
    const bone = new Bone()
    skinned.add(bone)
    skinned.position.set(3, 0, 2) // in front of the ball (at x = 3) in its bind pose
    scene.add(skinned)
    scene.updateMatrixWorld()
    skinned.bind(new Skeleton([bone]))
    skinned.boundingSphere = new Sphere(new Vector3(), 50) // set for culling, as apps do for skinned meshes
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.nearDistanceOf(skinned)).toBeLessThan(sorter.nearDistanceOf(ball))
    // the bone moves it behind the ball
    bone.position.z = -4
    scene.updateMatrixWorld()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.nearDistanceOf(skinned)).toBeGreaterThan(sorter.nearDistanceOf(ball))
    expect(skinned.boundingSphere.radius).toBe(50) // the mesh's own sphere is left as it was
})

test('the medium around a skinned glass follows its pose, and around a displaced one its reach', () => {
    const {scene, camera, ball} = makeScene()
    // a small skinned glass beside the big glass (at x = 3, as the ball), moved into it by its bone
    const geometry = new BoxGeometry(0.2, 0.2, 0.2)
    const count = geometry.attributes.position.count
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4))
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(count * 4).map((_, i) => i % 4 === 0 ? 1 : 0), 4))
    const skinned = new SkinnedMesh(geometry, glass(1.333))
    const bone = new Bone()
    skinned.add(bone)
    skinned.position.set(3, 0, 0)
    ball.removeFromParent()
    scene.add(skinned)
    scene.updateMatrixWorld()
    skinned.bind(new Skeleton([bone]))
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(skinned)).toBe(1)
    bone.position.x = -3 // into the liquid in the big glass, the mesh not moved
    scene.updateMatrixWorld()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(skinned)).toBeCloseTo(1.333)
    // a thin glass (not a volume) in the liquid: its displacement grows its sphere out of the liquid, into the big glass
    const thin = new Mesh(new SphereGeometry(0.05), glass(1.5, 0))
    thin.material.displacementMap = new Texture()
    thin.material.displacementScale = 0.1 // radius 0.15, inside the liquid's 0.52
    scene.add(thin)
    scene.updateMatrixWorld()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(thin)).toBeCloseTo(1.333)
    thin.material.displacementScale = 0.6 // radius 0.65: above the liquid's, inside the glass's 0.87
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(thin)).toBeCloseTo(1.5)
})

test('a volume with a displacement map contains nothing: its position buffer is not its shape', () => {
    const {scene, camera, outer, liquid} = makeScene()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
    outer.material.displacementMap = new Texture()
    outer.material.displacementScale = -0.4 // shrinks the glass
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBe(1)
    outer.material.displacementScale = 0 // displaces nothing: a container again
    sorter.begin(camera, scene, isVolume)
    expect(sorter.outerIorOf(liquid)).toBeCloseTo(1.5)
})

test('the rectangle of a round glass is of its outline (convex hull), not of its box: glass beside glass is one layer', () => {
    // two cups (tapered cylinders) side by side, nearly touching, seen from above and the side: the projected corners of
    // their boxes overlap, their outlines do not
    const scene = new Scene()
    const a = new Mesh(new CylinderGeometry(0.5, 0.4, 1.2, 48), glass(1.5))
    const b = new Mesh(new CylinderGeometry(0.5, 0.4, 1.2, 48), glass(1.5))
    a.position.set(-0.53, 0, 0)
    b.position.set(0.53, 0, 0)
    scene.add(a, b)
    scene.updateMatrixWorld()
    const camera = new PerspectiveCamera(45, 1.5, 0.1, 100)
    camera.position.set(0.6, 1.2, 3)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const sorter = new TransmissionSorter()
    sorter.begin(camera, scene, isVolume)
    expect(sorter.rectOf(a).intersectsBox(sorter.rectOf(b))).toBe(false)
    expect(sorter.layerCount).toBe(1)
    // the box of each, projected, reaches the other: as before
    const boxRect = (m: Mesh) => {
        m.geometry.computeBoundingBox()
        const r = {minX: Infinity, maxX: -Infinity}
        const box = m.geometry.boundingBox!
        const pm = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(m.matrixWorld)
        for (let i = 0; i < 8; i++) {
            const v = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(pm)
            r.minX = Math.min(r.minX, v.x)
            r.maxX = Math.max(r.maxX, v.x)
        }
        return r
    }
    expect(boxRect(a).maxX).toBeGreaterThan(boxRect(b).minX)
    // the hull holds every vertex: the rectangle is still conservative
    const pos = a.geometry.getAttribute('position')
    const pm = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(a.matrixWorld)
    const rect = sorter.rectOf(a)
    for (let i = 0; i < pos.count; i++) {
        const v = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(pm)
        expect(v.x).toBeGreaterThanOrEqual(rect.min.x - 1e-6)
        expect(v.x).toBeLessThanOrEqual(rect.max.x + 1e-6)
        expect(v.y).toBeGreaterThanOrEqual(rect.min.y - 1e-6)
        expect(v.y).toBeLessThanOrEqual(rect.max.y + 1e-6)
    }
})

test('transmissionHullPoints: kept until the positions change; none for points in one plane', () => {
    const geometry = new CylinderGeometry(0.5, 0.5, 1, 16)
    const hull = transmissionHullPoints(geometry)!
    expect(hull.length / 3).toBeGreaterThanOrEqual(4)
    expect(hull.length / 3).toBeLessThanOrEqual(geometry.getAttribute('position').count)
    expect(transmissionHullPoints(geometry)).toBe(hull)
    geometry.translate(1, 0, 0) // needsUpdate on the positions: a new hull, moved
    const moved = transmissionHullPoints(geometry)!
    expect(moved).not.toBe(hull)
    expect(Math.min(...moved.filter((_, i) => i % 3 === 0))).toBeCloseTo(0.5)
    expect(transmissionHullPoints(new PlaneGeometry(1, 1, 4, 4))).toBeUndefined()
    // points in one plane whose first four make QuickHull's initial (flat) tetrahedron, its faces of positive area:
    // the last point is never added, so the hull would miss a corner of the pane
    const pane = new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0, 0.5, 0.5, 0, 2, 2, 0])
    expect(transmissionHullPoints(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pane, 3)))).toBeUndefined()
    // points on one line, or all at one point: three's QuickHull throws on these, so they get no hull (not an error)
    expect(transmissionHullPoints(new BoxGeometry(0, 1, 0))).toBeUndefined()
    expect(transmissionHullPoints(new BoxGeometry(0, 0, 0))).toBeUndefined()
    // positions only on the GPU (GLBufferAttribute): nothing to read, so no hull (not an error)
    const gpu = new BufferGeometry().setAttribute('position', new GLBufferAttribute(null as any, 0x1406, 3, 4, 24) as any)
    expect(transmissionHullPoints(gpu)).toBeUndefined()
})

