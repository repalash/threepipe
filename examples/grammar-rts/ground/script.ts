import {Audio} from '../audio.js'
import {_testFinish, _testStart, Object3D, Vector3} from 'threepipe'
import {MapControls} from '../board/map-controls.js'
import {Field} from '../field/field.js'
import type {Coast} from '../field/sands.js'
import {type Tool, TOOLS} from '../field/state.js'
import {terrace} from '../field/roads.js'
import {bushOf, paint, treeOf} from '../items/general.js'
import {olderIn} from '../items/older.js'
import {preview} from '../items/preview.js'
import {loadTable} from '../items/table.js'
import {Falling} from '../motion/falling.js'
import {Ducks, Held} from '../motion/hand.js'
import {Marks} from '../motion/marks.js'
import {Coming} from '../motion/pieces.js'
import {Puffs} from '../motion/puffs.js'
import {fallsAt} from '../motion/year.js'
import {KIND} from '../looklab/style.js'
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
    let land = LANDS[q.get('land') ?? ''] ? q.get('land')! : 'meadow', tool: Tool | 'move' | 'touch' | 'place' = 'stream'
    olderIn(viewer)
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
        el<HTMLButtonElement>('clear').disabled = !field.strokes.length && !sites.length
        el('houses').hidden = tool !== 'place'
        for (const b of document.querySelectorAll<HTMLButtonElement>('#houses button')) b.setAttribute('aria-pressed', String(b.dataset.key === what))
        if (tool !== 'place') letGo()
        canvas.style.cursor = tool === 'move' ? 'grab' : 'crosshair'
    }
    const button = (row: string, key: string, text: string, to: () => void) => { const b = document.createElement('button'); b.textContent = text; b.dataset.key = key; b.onclick = () => { to(); show() }; el(row).append(b) }
    Object.entries(LANDS).forEach(([k, l]) => button('lands', k, l.name, () => { land = k; lie(); field.strokes.length = 0; field.apply(); cleared(); controls.flyTo(l.view, true) }))
    button('tools', 'move', 'Move', () => { tool = 'move' })
    button('tools', 'touch', 'Touch', () => { tool = 'touch' })
    button('tools', 'place', 'Build', () => { tool = 'place' })
    Object.entries(TOOLS).filter(([k]) => k !== 'rock' && k !== 'shape').reverse().forEach(([k, name]) => button('tools', k, name, () => { tool = k as Tool }))
    const audio = new Audio()
    audio.listener = () => ({x: controls.goal.x, z: controls.goal.z, d: controls.goal.dist})
    let loud = true
    // ── the day and the year
    const hour = el<HTMLInputElement>('hour'), season = el<HTMLInputElement>('season'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let passes = false
    const now_ = (h: number, y: number) => {
        field.set(h, y)
        const s = (y % 4 + 4) % 4, name = s < 0.5 || s >= 3.9 ? 'Early spring' : s < 1 ? 'Spring' : s < 2 ? 'Summer' : s < 3 ? 'Autumn' : 'Winter'
        audio.setNight(h > 19.5 || h < 5 ? 1 : 0)
        el('when').textContent = `${name}, ${String(Math.floor(h % 24)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`
    }
    const breeze = (on: boolean) => { Object.assign(field.air, on ? {wind: 1, clouds: 0.45} : {wind: 0, clouds: 0}); el('wind').setAttribute('aria-pressed', String(on)); viewer.setDirty() }
    for (const i of [hour, season]) i.oninput = () => now_(+hour.value, +season.value)
    el('passes').onclick = () => { passes = !passes; el('passes').setAttribute('aria-pressed', String(passes)) }
    el('wind').onclick = () => breeze(!field.air.wind)
    el('sound').onclick = () => { loud = !loud; el('sound').setAttribute('aria-pressed', String(loud)); if (loud) audio.unlock(); audio.setVolumes(loud ? 0.7 : 0, 0.8, 0.35) }
    if (q.get('hour')) hour.value = q.get('hour')!
    if (q.get('season')) season.value = q.get('season')!
    now_(+hour.value, +season.value)
    breeze(!calm)
    el('back').onclick = () => { field.back(); show() }
    el('clear').onclick = () => { field.back(true); cleared(); show() }

    // ── things put down: one hangs from the hand, falls where it is let go, and is built there piece by piece (motion/)
    const HOUSES = {'town-hall': 'Town hall', 'cottage': 'Cottage', 'family-house': 'Family house', 'granary': 'Granary'} as Record<string, string>, BUILT = 7
    const held = new Held((x, z) => field.land.height(x, z)), falling = new Falling(), middle = new Vector3(), ducks = new Ducks(), puffs = new Puffs(), stand = new Object3D(), sites: {it: Coming, holder: Object3D, was: number, t: number, smoke: number}[] = [], spare = new Map<string, Promise<Coming>>()
    for (const o of [held.root, puffs.mesh, falling.mesh, stand]) viewer.scene.addObject(o as any, {addToRoot: true})
    addEventListener('pointerdown', () => { if (loud) { audio.unlock(); audio.setVolumes(0.7, 0.8, 0.35) } })
    let what = 'town-hall', next: Coming | null = null, asked = 0, going = false
    /** how much room one takes: its floor and a little about it */
    const lot = (c: Coming, x: number, z: number) => ({x: x + c.floor.x, z: z + c.floor.z, wide: c.floor.wide + 0.8, deep: c.floor.deep + 0.8})
    const fits = (b: ReturnType<typeof lot>) => sites.every(s => { const o = lot(s.it, s.holder.position.x, s.holder.position.z); return Math.abs(o.x - b.x) > (o.wide + b.wide) / 2 || Math.abs(o.z - b.z) > (o.deep + b.deep) / 2 })
        && [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, c]) => field.land.height(b.x + a * b.wide / 2, b.z + c * b.deep / 2)).every((h, _, all) => Math.abs(h - all[4]) < 1.1)
    const fresh = async(id: string) => { const p = await preview(table.get(id), table), c = new Coming(p.object!); c.at(1.01); return c }
    const ready = (id: string) => { let c = spare.get(id); if (!c) spare.set(id, c = fresh(id)); return c }
    /** one of what is chosen into the hand */
    const hold = async(x: number, z: number) => {
        const me = ++asked, id = what
        say('Getting it ready…')
        const c = await ready(id).catch(e => { console.error(e); return null })
        say(c ? '' : 'It did not load.')
        if (!c || me !== asked || tool !== 'place') return
        spare.delete(id)
        next = c
        held.root.clear()
        held.root.add(c.root)
        held.take(x, z)
        audio.play('lift', x, z)
    }
    const letGo = () => { asked++; if (next && held.state === 'held') { spare.set(what, Promise.resolve(next)); next = null } if (held.state === 'held') held.drop(); ducks.under(null); field.hold(null) }
    /** set down where the hand is */
    const setDown = (x: number, z: number) => {
        const c = next
        if (!c || held.state !== 'held' || !fits(lot(c, x, z))) return
        next = null
        held.down(x, z, () => {
            const b = lot(c, x, z), y = field.land.height(x, z)
            puffs.ring(b.x, y, b.z, b.wide, b.deep)
            audio.play('land', x, z)
            ducks.stay(b)
            field.stand([...sites, {holder: {position: {x, z}}, it: c}].map(s => { const at = s.holder.position; return {...lot(s.it, at.x, at.z), of: (u: number, w: number) => s.it.foot(u - at.x, w - at.z)} }))
            // (what fell stands a moment, goes into its pieces, and they come)
            const holder = new Object3D()
            holder.position.set(x, y, z)
            sites.push({it: c, holder, was: 1, t: -0.75, smoke: 0})
            setTimeout(() => { held.drop(); held.root.clear(); holder.add(c.root); stand.add(holder); viewer.setDirty() }, 260)
        })
        viewer.setDirty()
    }
    viewer.addEventListener('preFrame', () => {
        const now = performance.now() / 1000, dt = Math.min(0.05, now - thenAt)
        thenAt = now
        let moves = held.step(dt)
        if (passes) {
            // (a day in forty seconds, a year in four of them)
            hour.value = String((field.time.hour + dt * 0.6) % 24)
            season.value = String((field.time.season + dt / 40) % 4)
            now_((field.time.hour + dt * 0.6) % 24, (field.time.season + dt / 40) % 4)
        }
        if (field.time.hour > 17 || field.time.hour < 7) field.lamps(sites.filter(s => s.t > BUILT).flatMap(s => s.it.lights.map(l => [s.holder.position.x + l.x, s.holder.position.y + l.y, s.holder.position.z + l.z, 1] as [number, number, number, number])))
        if (field.air.wind && falling.step(dt, middle.set(controls.goal.x, 0, controls.goal.z), controls.goal.dist, (x, z) => field.land.height(x, z), fallsAt(field.time.season))) moves = true
        if (next && held.state === 'held') { const b = lot(next, ...held.at); field.hold(b, fits(b)); ducks.under(b) } else if (held.state === 'none') { field.hold(null); ducks.under(null) }
        for (const s of sites) {
            if (s.t < BUILT + 3 && s.holder.children.length) {
                s.t += dt
                // back into its pieces quickly, then up: quick at first, the roof with time
                const k = s.t < 0 ? Math.max(0, -s.t / 0.4 - 0.3) : Math.min(1.01, s.t / BUILT)
                s.it.at(k)
                if (s.t > 0 && s.was < 1 && k >= 1) audio.play('build-done', s.holder.position.x, s.holder.position.z, 0.6)
                if (s.t > 0) for (const l of s.it.between(s.was, k)) if (Math.random() < 0.3) audio.play(l.when < 0.17 ? 'stone' : 'hammer', s.holder.position.x + l.x, s.holder.position.z + l.z, 0.5)
                if (s.t > 0) for (const l of s.it.between(s.was, k)) if (l.wide > 0.25 && Math.random() < 0.22) puffs.add(s.holder.position.x + l.x, s.holder.position.y + l.y + 0.05, s.holder.position.z + l.z, 0.07 + Math.min(0.2, l.wide * 0.1), (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, '#f3e6cd', {life: 0.4, vy: 0.3})
                s.was = s.t < 0 ? -1 : k
                viewer.renderManager.resetShadows()
                moves = true
            } else if (s.t >= BUILT + 3 && s.it.chimney && (s.smoke -= dt) < 0) {
                s.smoke = 0.42
                const c = s.it.chimney
                puffs.add(s.holder.position.x + c.x, s.holder.position.y + c.y, s.holder.position.z + c.z, 0.2 + Math.random() * 0.12, 0.35, 0.22, '#eceaf2', {life: 3.2, vy: 0.75, still: true})
            }
        }
        if (ducks.step(dt)) { moves = true; viewer.renderManager.resetShadows() }
        if (held.state !== 'none') viewer.renderManager.resetShadows()
        if (puffs.step(dt) || moves) { viewer.setDirty(); going = true } else if (going) { going = false; viewer.setDirty() }
    })
    let thenAt = performance.now() / 1000
    /** bushes and trees on the meadow, for something to be in the way */
    const wood = new Object3D()
    viewer.scene.addObject(wood as any, {addToRoot: true})
    const plant = () => {
        wood.clear()
        ducks.clear()
        if (land !== 'meadow') return
        const bush = [bushOf(table, 'round-bush'), bushOf(table, 'flowering-bush'), bushOf(table, 'tall-bush')], tree = treeOf(table, 'small-tree')
        for (let k = 0; k < 26; k++) {
            const a = k * 2.4, far = 9 + (k * 7.7) % 21, x = 4 + Math.cos(a) * far, z = 8 + Math.sin(a) * far, big = k % 4 === 0, o = (big ? tree : bush[k % 3]).clone()
            o.position.set(x, field.land.height(x, z), z)
            o.rotation.y = k * 1.7
            o.scale.setScalar(0.85 + (k * 0.37) % 0.4)
            o.traverse(c => { c.castShadow = c.receiveShadow = true })
            wood.add(o)
            ducks.add(o, big ? 2 : 1.4)
        }
    }
    /** the meadow knows of its trees */
    const known = () => field.wooded(wood.children.map(o => [o.position.x, o.position.z, 1.4] as [number, number, number]))
    const cleared = () => { letGo(); for (const s of sites) s.it.dispose(); sites.length = 0; stand.clear(); field.stand([]); plant(); known() }

    // a terrace while it is drawn: four posts and the ropes between them, as high as it will be
    const marks = new Marks(paint('Marking wood', {kind: KIND.painted, clean: '#e8c894'}), paint('Marking rope', {kind: KIND.painted, clean: '#fff6e0'})), posts = marks.root
    posts.visible = false
    viewer.scene.addObject(posts as any, {addToRoot: true})
    const frame = (a?: number, b?: number, c = 0, d = 0) => {
        const t = a === undefined || b === undefined ? null : terrace([a, b, c, d], (x, z) => field.land.height(x, z))
        posts.visible = !!t
        field.hold(t ? {x: (t.x0 + t.x1) / 2, z: (t.z0 + t.z1) / 2, wide: t.x1 - t.x0, deep: t.z1 - t.z0} : null)
        if (!t) return
        marks.set(([[t.x0, t.z0], [t.x1, t.z0], [t.x1, t.z1], [t.x0, t.z1]] as const).map(([x, z]) => [x, field.land.height(x, z), z]), t.level)
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    field.laid = (x, y, z, what_) => { audio.play(what_ === 'earth' ? 'earth' : 'stone', x, z, what_ === 'earth' ? 1 : 0.7); if (Math.random() < (what_ === 'stone' ? 0.35 : 0.2)) puffs.add(x, y + 0.05, z, 0.08 + Math.random() * 0.08, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, '#e7d6b8', {life: 0.4, vy: 0.4}) }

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
    Object.entries(HOUSES).forEach(([k, name]) => button('houses', k, name, () => { letGo(); what = k }))
    const rest = () => { drawing = null; line = []; controls.on = true; show() }
    canvas.addEventListener('pointerdown', e => {
        if (tool === 'move' || e.button || e.ctrlKey) return
        if (tool === 'place') { const p = under(e); if (p) { e.stopImmediatePropagation(); if (held.state === 'held') held.to(p.x, p.z); else if (!next) void hold(p.x, p.z); setting = e.pointerType !== 'mouse' || held.state === 'held' ? e.pointerId : null; controls.on = false } return }
        // (a second finger: it was the view one meant)
        if (drawing !== null) { if (tool !== 'stream' && tool !== 'pond' && tool !== 'touch' && tool !== 'terrace') field.lift(); frame(); rest(); return }
        const p = under(e)
        if (!p) return
        e.stopImmediatePropagation()
        controls.on = false
        drawing = e.pointerId
        canvas.setPointerCapture(e.pointerId)
        line = [p.x, p.z]
        if (tool === 'touch') { finger = [p.x, p.z, 1]; return }
        if (tool === 'terrace') return
        // (a stream shows as one draws it: its line dug a little, until the water comes)
        field.paint(tool === 'stream' || tool === 'pond' ? 'path' : tool, tool === 'stream' || tool === 'pond' ? Math.max(1, wide() * 0.5) : wide(), p.x, p.z)
    }, {capture: true})
    addEventListener('pointermove', e => {
        const r = canvas.getBoundingClientRect(), px = r.height / (2 * cam.position.distanceTo(cam.target) * Math.tan((cam.fov ?? 20) * Math.PI / 360))
        ring.hidden = tool === 'move' || tool === 'place' || tool === 'terrace' || e.target !== canvas
        if (tool === 'place' && (e.target === canvas || setting === e.pointerId)) { const p = under(e); if (p) { if (held.state === 'held') held.to(p.x, p.z); else if (!next && held.state === 'none' && e.pointerType === 'mouse' && !asking && sites.every(s => { const o = lot(s.it, s.holder.position.x, s.holder.position.z); return Math.abs(p.x - o.x) > o.wide / 2 + 1.5 || Math.abs(p.z - o.z) > o.deep / 2 + 1.5 })) { asking = true; void hold(p.x, p.z).finally(() => { asking = false }) } viewer.setDirty() } return }
        Object.assign(ring.style, {left: e.clientX + 'px', top: e.clientY + 'px', width: wide() * px + 'px', height: wide() * px * 0.7 + 'px'})
        if (e.pointerId !== drawing || tool === 'move' || tool === 'place') return
        const p = under(e)
        if (!p) return
        if (tool === 'touch') { finger = [p.x, p.z, 1]; return }
        line.push(p.x, p.z)
        if (tool === 'terrace') { const [a, b] = line; frame(a, b, p.x, p.z); return }
        field.paint(tool === 'stream' || tool === 'pond' ? 'path' : tool, tool === 'stream' || tool === 'pond' ? Math.max(1, wide() * 0.5) : wide(), p.x, p.z)
    })
    let setting: number | null = null, asking = false
    const end = (e: PointerEvent) => {
        if (tool === 'place') { if (setting === e.pointerId) { setting = null; controls.on = true; const p = under(e); if (p) setDown(p.x, p.z); show() } return }
        if (e.pointerId !== drawing) return
        const at = line
        if (tool === 'touch') { rest(); return }
        if (tool === 'terrace') { frame(); say(field.stroke({tool, wide: 1, at: [at[0], at[1], at[at.length - 2], at[at.length - 1]]}) ? '' : 'Draw a longer line for a terrace.'); rest(); return }
        field.lift()
        if (tool === 'stream' || tool === 'pond') {
            // the mark it was drawn with goes, the stream comes
            field.back()
            say(field.stroke({tool, wide: wide(), at}) ? '' : 'A stream needs a longer line.')
        }
        rest()
    }
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    say('')
    plant()
    known()
    show()
    viewer.setDirty()
    ;(window as any).__ground = {viewer, controls, field, table, held, sites, ducks, puffs}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('busy')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
