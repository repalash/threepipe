import {_testFinish, _testStart, Vector3} from 'threepipe'
import {MapControls} from '../board/map-controls.js'
import {Field} from '../field/field.js'
import type {Coast} from '../field/sands.js'
import {type Tool, TOOLS} from '../field/state.js'
import {loadTable} from '../items/table.js'
import {makeViewer} from '../review/look.js'

// The ground, to be painted: a land, a brush for each thing one can do to it, and a stream wherever one draws it (GROUND.md).
// ?land=meadow|dry|dune|beach, ?clean=1 (no words)

interface Lie {name: string, kind: string, sand: number, still: boolean, coast?: Coast, rocks?: true, view: {x: number, z: number, dist: number, yaw: number, pitch: number}}
const LANDS: Record<string, Lie> = {
    meadow: {name: 'Meadow', kind: 'dry-sand', sand: 0, still: false, view: {x: 4, z: 8, dist: 46, yaw: 0.6, pitch: 0.66}},
    dry: {name: 'Dry sand', kind: 'dry-sand', sand: 44, still: false, view: {x: 4, z: 8, dist: 46, yaw: 0.6, pitch: 0.66}},
    dune: {name: 'Dunes', kind: 'dune-sand', sand: 58, still: true, view: {x: 2, z: 6, dist: 90, yaw: 1.75, pitch: 0.5}},
    beach: {name: 'Beach', kind: 'beach-sand', sand: 0, still: true, coast: {z: -44, wide: 26, slope: 0.038, deep: 10}, view: {x: 0, z: -36, dist: 50, yaw: 0.5, pitch: 0.62}},
    cliffs: {name: 'Cliffs', kind: 'dry-sand', sand: 0, still: true, rocks: true, view: {x: 0, z: -30, dist: 125, yaw: 0.25, pitch: 0.36}},
}

async function init() {
    const q = new URLSearchParams(location.search), canvas = document.getElementById('mcanvas') as HTMLCanvasElement, phone = Math.min(innerWidth, innerHeight) < 640
    if (q.get('clean') === '1') document.body.classList.add('clean')
    const made = await makeViewer(canvas, phone, phone ? 12 : 24), {viewer} = made, table = await loadTable(), el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
    const set = (id: string, key: string, v: number) => { (table.get(id).settings![key] as {value: number}).value = v }, shape = {hill: table.number('map-shape', 'hill'), rolling: table.number('map-shape', 'rolling')}
    let land = LANDS[q.get('land') ?? ''] ? q.get('land')! : 'meadow', tool: Tool | 'move' | 'touch' = 'stream'
    const field = new Field(made, table, phone ? 0.6 : 1)
    const lie = () => {
        const l = LANDS[land]
        set('map-shape', 'sand', l.sand)
        set('map-shape', 'hollow', 0)
        for (const k of ['hill', 'rolling'] as const) set('map-shape', k, l.still ? 0 : shape[k])
        field.sandKind = l.kind
        field.coast = l.coast ?? null
        field.rocky = !!l.rocks
    }
    lie()
    await field.load()
    const SIZE = table.number('map-shape', 'size'), cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.fov = table.number('camera-view', 'lens')
    const controls = new MapControls(viewer, cam, canvas, {x0: -SIZE / 2, x1: SIZE / 2, z0: -SIZE / 2, z1: SIZE / 2}, 6, 190)
    controls.ground = (x, z) => field.land.height(x, z)
    controls.flyTo(LANDS[land].view, true)
    const target = new Vector3()
    let looked = ''
    viewer.addEventListener('preFrame', () => {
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

    // ── what there is to press
    const say = (text: string) => { const b = el('busy'); b.textContent = text; b.hidden = !text }
    const show = () => {
        for (const b of document.querySelectorAll<HTMLButtonElement>('#lands button')) b.setAttribute('aria-pressed', String(b.dataset.key === land))
        for (const b of document.querySelectorAll<HTMLButtonElement>('#tools button')) b.setAttribute('aria-pressed', String(b.dataset.key === tool))
        el<HTMLButtonElement>('back').disabled = el<HTMLButtonElement>('clear').disabled = !field.strokes.length
        canvas.style.cursor = tool === 'move' ? 'grab' : 'crosshair'
    }
    const button = (row: string, key: string, text: string, to: () => void) => { const b = document.createElement('button'); b.textContent = text; b.dataset.key = key; b.onclick = () => { to(); show() }; el(row).append(b) }
    Object.entries(LANDS).forEach(([k, l]) => button('lands', k, l.name, () => { land = k; lie(); field.strokes.length = 0; field.apply(); controls.flyTo(l.view, true) }))
    button('tools', 'move', 'Move', () => { tool = 'move' })
    button('tools', 'touch', 'Touch', () => { tool = 'touch' })
    Object.entries(TOOLS).reverse().forEach(([k, name]) => button('tools', k, name, () => { tool = k as Tool }))
    el('back').onclick = () => { field.back(); show() }
    el('clear').onclick = () => { field.back(true); show() }

    // ── the brush: one finger or the left button draws; two fingers, the right button and the wheel move the view as ever
    const wide = () => Number(el<HTMLInputElement>('wide').value), ring = el('ring'), under = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return field.under((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2) }
    let drawing: number | null = null, line: number[] = [], finger: [x: number, z: number, much: number] | null = null
    // (what a finger has parted stands up again behind it, a little past upright, then still)
    const past: [x: number, z: number, t: number][] = []
    viewer.addEventListener('preFrame', () => {
        const now = performance.now() / 1000, last = past[past.length - 1]
        if (finger && drawing !== null && (!last || Math.hypot(finger[0] - last[0], finger[1] - last[1]) > 0.55)) past.push([finger[0], finger[1], now])
        while (past.length && now - past[0][2] > 1.6 || past.length > 11) past.shift()
        field.feet([...finger && drawing !== null ? [[finger[0], finger[1], 1.9, 1] as [number, number, number, number]] : [], ...past.map(([x, z, t]): [number, number, number, number] => { const k = (now - t) / 1.6; return [x, z, 1.7, Math.max(0, (1 - k) ** 1.6)] })])
        if (past.length || drawing !== null) viewer.setDirty()
    })
    const rest = () => { drawing = null; line = []; controls.on = true; show() }
    canvas.addEventListener('pointerdown', e => {
        if (tool === 'move' || e.button || e.ctrlKey) return
        // (a second finger: it was the view one meant)
        if (drawing !== null) { if (tool !== 'stream' && tool !== 'touch') field.lift(); rest(); return }
        const p = under(e)
        if (!p) return
        e.stopImmediatePropagation()
        controls.on = false
        drawing = e.pointerId
        canvas.setPointerCapture(e.pointerId)
        line = [p.x, p.z]
        if (tool === 'touch') { finger = [p.x, p.z, 1]; return }
        // (a stream shows as one draws it: its line dug a little, until the water comes)
        field.paint(tool === 'stream' ? 'path' : tool, tool === 'stream' ? Math.max(1, wide() * 0.5) : wide(), p.x, p.z)
    }, {capture: true})
    addEventListener('pointermove', e => {
        const r = canvas.getBoundingClientRect(), px = r.height / (2 * cam.position.distanceTo(cam.target) * Math.tan((cam.fov ?? 20) * Math.PI / 360))
        ring.hidden = tool === 'move' || e.target !== canvas
        Object.assign(ring.style, {left: e.clientX + 'px', top: e.clientY + 'px', width: wide() * px + 'px', height: wide() * px * 0.7 + 'px'})
        if (e.pointerId !== drawing || tool === 'move') return
        const p = under(e)
        if (!p) return
        if (tool === 'touch') { finger = [p.x, p.z, 1]; return }
        line.push(p.x, p.z)
        field.paint(tool === 'stream' ? 'path' : tool, tool === 'stream' ? Math.max(1, wide() * 0.5) : wide(), p.x, p.z)
    })
    const end = (e: PointerEvent) => {
        if (e.pointerId !== drawing) return
        const at = line
        if (tool === 'touch') { rest(); return }
        field.lift()
        if (tool === 'stream') {
            // the mark it was drawn with goes, the stream comes
            field.back()
            say(field.stroke({tool, wide: wide(), at}) ? '' : 'A stream needs a longer line.')
        }
        rest()
    }
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    say('')
    show()
    viewer.setDirty()
    ;(window as any).__ground = {viewer, controls, field, table}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('busy')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
