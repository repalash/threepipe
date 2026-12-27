import {_testFinish, _testStart, type IMaterial, Mesh, PhysicalMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3} from 'threepipe'
import {MapControls} from '../board/map-controls.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {makeViewer} from '../review/look.js'
import {Grass} from './grass.js'

// Gablecrown, begun again from its ground up: an empty field in the look of the cottage scene (looklab/), a map wide.
// Things come into it one at a time, each when it matches the scene. The game as it was is ../index.html.
// ?clean=1 (no words), ?dense=0..1 (the grass)

const SIZE = 256

async function init() {
    const q = new URLSearchParams(location.search), canvas = document.getElementById('mcanvas') as HTMLCanvasElement
    const phone = Math.min(innerWidth, innerHeight) < 640
    if (q.get('clean') === '1') document.body.classList.add('clean')
    const {viewer, setLook} = await makeViewer(canvas, phone, Number(q.get('frames')) || (phone ? 12 : 24))

    // the lawn under the grass: the cottage scene's, on past the map's edge
    const map = await new TextureLoader().loadAsync(new URL('../textures/meadow.jpg', import.meta.url).href)
    map.colorSpace = SRGBColorSpace
    map.wrapS = map.wrapT = RepeatWrapping
    map.anisotropy = 8
    map.repeat.setScalar(1 / 3.2)
    const g = new PlaneGeometry(SIZE * 4, SIZE * 4).rotateX(-Math.PI / 2), uv = g.attributes.uv, pos = g.attributes.position
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i))
    const soil = new PhysicalMaterial({color: '#c6d2bc', map, roughness: 1})
    soil.name = 'Lawn'
    dressMaterial(soil as unknown as IMaterial, {kind: KIND.green, ref: 0.15})
    const lawn = new Mesh(g, soil)
    lawn.name = 'Lawn'
    lawn.receiveShadow = true
    viewer.scene.addObject(lawn, {addToRoot: true})
    const grass = new Grass(SIZE, Number(q.get('dense')) || (phone ? 0.6 : 1))
    grass.cover(soil)
    viewer.scene.addObject(grass.root, {addToRoot: true})

    // ── the view: the cottage scene's lens and tilt to start with, over a map
    const cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.fov = 20
    const controls = new MapControls(viewer, cam, canvas, {x0: -SIZE / 2, x1: SIZE / 2, z0: -SIZE / 2, z1: SIZE / 2}, 9, 190)
    controls.flyTo({x: 0, z: 0, dist: phone ? 44 : 37, yaw: 0.6, pitch: 38 * Math.PI / 180}, true)
    const target = new Vector3()
    let looked = ''
    viewer.addEventListener('preFrame', () => {
        // sharp round where you look, as deep as the view is wide (the lens blur of the cottage scene)
        const d = cam.position.distanceTo(target.copy(cam.target)), key = [target.x, target.z, d].map(v => v.toFixed(2)).join()
        if (key !== looked) {
            looked = key
            cam.near = Math.max(0.5, d * 0.12)
            cam.far = d * 4 + 60
            cam.updateProjectionMatrix()
            setLook(true, target, d * 0.17)
        }
        if (grass.update(cam, viewer.renderManager.renderSize.y * viewer.renderManager.renderScale)) viewer.setDirty()
    })
    document.getElementById('info')!.textContent = 'Step 1: the empty field'
    viewer.setDirty()
    ;(window as any).__field = {viewer, controls, grass, setLook, get progress() { return viewer.renderManager.frameCount }}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('info')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
