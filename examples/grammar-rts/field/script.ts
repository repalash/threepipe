import {_testFinish, _testStart, Vector3} from 'threepipe'
import {MapControls} from '../board/map-controls.js'
import {loadTable} from '../items/table.js'
import {makeViewer} from '../review/look.js'
import {Field} from './field.js'

// Gablecrown, begun again from its ground up: an empty field in the look of the cottage scene (looklab/), a map wide.
// It is made from its items (../items/), and things come into it one at a time, each when it matches the scene. The game as it was is ../index.html.
// ?clean=1 (no words), ?dense=0..1 (the grass)

async function init() {
    const q = new URLSearchParams(location.search), canvas = document.getElementById('mcanvas') as HTMLCanvasElement
    const phone = Math.min(innerWidth, innerHeight) < 640
    if (q.get('clean') === '1') document.body.classList.add('clean')
    const made = await makeViewer(canvas, phone, Number(q.get('frames')) || (phone ? 12 : 24)), {viewer} = made

    const table = await loadTable(), field = await new Field(made, table, Number(q.get('dense')) || (phone ? 0.6 : 1)).load(), SIZE = table.number('ground', 'size')

    // ── the view: the cottage scene's lens and tilt to start with, over a map
    const cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.fov = table.number('view', 'lens')
    const controls = new MapControls(viewer, cam, canvas, {x0: -SIZE / 2, x1: SIZE / 2, z0: -SIZE / 2, z1: SIZE / 2}, 9, 190)
    controls.flyTo({x: 0, z: 0, dist: phone ? 44 : 37, yaw: 0.6, pitch: table.number('view', 'tilt') * Math.PI / 180}, true)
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
            field.look(target, d)
        }
        field.update()
    })
    document.getElementById('info')!.textContent = 'Step 1: the empty field'
    viewer.setDirty()
    ;(window as any).__field = {viewer, controls, field, table, get grass() { return field.grass }, get progress() { return viewer.renderManager.frameCount }}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('info')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
