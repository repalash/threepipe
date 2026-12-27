import {_testFinish, _testStart, Vector3} from 'threepipe'
import {MapControls} from '../board/map-controls.js'
import {Store} from '../board/store.js'
import {loadTable} from '../items/table.js'
import {makeViewer} from '../review/look.js'
import {Field} from './field.js'
import type {Cell, Change, Cover, Edge} from './land.js'

// Gablecrown, begun again from its ground up: an empty field in the look of the cottage scene (looklab/), a map wide.
// It is made from its items (../items/), and things come into it one at a time, each when it matches the scene. The game as it was is ../index.html.
// ?clean=1 (no words), ?dense=0..1 (the grass)

async function init() {
    const q = new URLSearchParams(location.search), canvas = document.getElementById('mcanvas') as HTMLCanvasElement
    const phone = Math.min(innerWidth, innerHeight) < 640
    if (q.get('clean') === '1') document.body.classList.add('clean')
    const made = await makeViewer(canvas, phone, Number(q.get('frames')) || (phone ? 12 : 24)), {viewer} = made

    const table = await loadTable(), field = await new Field(made, table, Number(q.get('dense')) || (phone ? 0.6 : 1)).load(), SIZE = table.number('map-shape', 'size')

    // ── the view: the cottage scene's lens and tilt to start with, over a map
    const cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.fov = table.number('camera-view', 'lens')
    const controls = new MapControls(viewer, cam, canvas, {x0: -SIZE / 2, x1: SIZE / 2, z0: -SIZE / 2, z1: SIZE / 2}, 9, 190)
    controls.ground = (x, z) => field.land.height(x, z)
    controls.flyTo({x: 0, z: 0, dist: phone ? 44 : 37, yaw: 0.6, pitch: table.number('camera-view', 'tilt') * Math.PI / 180}, true)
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
    // ── the cells: seen when asked for, one tapped, changed by hand; kept with Palash's own things
    const store = new Store(), SLOT = 'field-land', el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
    const saved = JSON.parse(await store.get(SLOT).catch(() => null) ?? '[]') as Change[]
    if (Array.isArray(saved) && saved.length) field.restore(saved)
    let on = false, wide = 3, picked: Cell | null = null, timer = 0
    const round = () => {
        const out: {x: number, z: number}[] = [], r = (wide - 1) / 2
        if (picked) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) out.push({x: picked.x + a, z: picked.z + b})
        return out
    }
    const show = () => {
        const c = field.land.like.cell, m = picked && field.land.middle(picked.x, picked.z)
        field.cells(on, m ? [...m, wide * c / 2] : undefined)
        if (picked) picked = field.land.at(...m!)
        el('cells').setAttribute('aria-pressed', String(on))
        el('tools').hidden = !on
        el('say').textContent = picked ? `Height ${+picked.height.toFixed(2)} m, ${{grass: 'grass on grass soil', bare: 'bare earth', sand: 'sand soil'}[picked.cover]}` : 'Tap the ground to pick a cell.'
        for (const b of el('tools').querySelectorAll('button')) {
            const {edge, cover, wide: w} = b.dataset
            if (w) b.setAttribute('aria-pressed', String(Number(w) === wide))
            else if (edge || cover) b.setAttribute('aria-pressed', String(!!picked && (picked.edge === edge || picked.cover === cover)))
            if (!w && b.id !== 'reset') b.disabled = !picked
        }
    }
    const keep = () => { clearTimeout(timer); timer = window.setTimeout(() => void store.put(SLOT, JSON.stringify(field.land.changes), 'Field: the land', true).catch(e => { el('say').textContent = 'Not saved: ' + e.message }), 900) }
    const widen = (w: number) => { wide = w; show() }
    const change = (to: (c: Cell) => Partial<Cell>) => {
        field.change(round().flatMap(({x, z}) => { const c = field.land.at(...field.land.middle(x, z)); return c ? [{...to(c), x, z}] : [] }))
        show()
        keep()
    }
    el('cells').onclick = () => { on = !on; show() }
    el('up').onclick = () => { const h = picked!.height + field.land.like.step; change(() => ({height: h})) }
    el('down').onclick = () => { const h = picked!.height - field.land.like.step; change(() => ({height: h})) }
    for (const b of el('tools').querySelectorAll('button')) {
        const {edge, cover, wide: w} = b.dataset
        if (w) b.onclick = () => widen(Number(w))
        else if (edge) b.onclick = () => change(() => ({edge: edge as Edge}))
        else if (cover) b.onclick = () => change(() => ({cover: cover as Cover}))
    }
    el('reset').onclick = () => { if (field.land.changes.length && !confirm('Take back every change to the ground?')) return; field.reset(); show(); keep() }
    let press = {x: 0, y: 0}
    canvas.addEventListener('pointerdown', e => { press = {x: e.clientX, y: e.clientY} })
    canvas.addEventListener('pointerup', e => {
        if (!on || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) return
        const r = canvas.getBoundingClientRect(), p = field.under((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2)
        picked = p && field.land.at(p.x, p.z)
        show()
    })
    show()
    // places to go to
    for (const b of el('places').querySelectorAll<HTMLButtonElement>('button[data-go]')) b.onclick = () => { const [x, z, dist] = b.dataset.go!.split(',').map(Number); controls.flyTo({x, z, dist: dist * (phone ? 1.3 : 1)}) }
    el('busy').remove()
    viewer.setDirty()
    ;(window as any).__field = {viewer, controls, field, table, get grass() { return field.grass }, get progress() { return viewer.renderManager.frameCount }}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('busy')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
