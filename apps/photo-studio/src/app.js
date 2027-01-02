import {useInventory} from './inventory.js'
import {ids, setPicture, sets, sources} from './sources.js'
import {workspace} from './workspace.js'
import {mobileStudio} from './mobile.js'
import {navigation} from './navigation.js'
import {swatches} from './materials.js'
import {profiles, defaults} from './profiles.js'
import {subjects, stageSample} from './catalogue.js'
import * as T from 'threepipe'
import {ASSETS, DOCS, FORMS as asset, SETS} from './assets.js'
import {createOptics, MAX} from './optics.js'
import {makeRing} from './solitaire.js'
import {makeFlacon} from './flacon.js'
import {buildSet} from './set.js'
import {placeIDs, placePicture, places} from './places.js'
import {addRig, listed, PLACES_AT, removeRig, rigInfo, rigs, recipe, recommended, SOURCES_AT} from './recipes.js'
import {mainFile} from './files.js'
import {disposeModel, readModel} from './model-file.js'
import {colorOfKelvin, drawBeam, fixtures, modifiers, setModifier} from './equipment.js'
import {finder} from './finder.js'
import {renderDialog} from './render-dialog.js'
import {APP_NAME} from './name.js'
import {cutOut, smoothPhoto} from './smooth.js'
import {$, all, button, closeModal, html, icons, linkAsks, modal, onExport, rememberScreen, save, setScreen, toast} from './page.js'
import {cleanName} from './setup.js'
import {writeProject} from './motion/sequence.js'
const v = (...p) => new T.Vector3(...p),
    clamp = T.MathUtils.clamp,
    rad = Math.PI / 180
const canvas = $('beauty')
/**
 * Starts the studio. `resume`: the project to open (cloud/draft.ts); `choice`: what the person picked on the first page of Quick
 * edit (goals.js), a goal and maybe files of their own.
 */
async function start({resume, choice}) {
    icons()
    const {renderer, camera, scene, root, setup, paint, prepare, exportMap, loadRoom, hasRoom, rawRoom, placeNow, roomData, warm} =
        await createOptics(canvas)
    const mini = buildSet(editDevice, select, roomData)
    const catalog = await fetch(asset + 'models/catalog.json')
        .then(r => r.json())
        .catch(() => [])
    const models = [
        {title: 'Aster 01', id: 'aster', make: makeFlacon},
        {title: 'Solitaire', id: 'ring', make: makeRing},
        ...subjects,
        ...catalog,
    ]
    let subject = 0,
        sel = 0,
        which = 'lights',
        current = 0,
        version = 0,
        d = 0.14,
        box,
        group,
        choices = [],
        variant = 0
    const center = v()
    let rig = recipe(0),
        cam,
        shots = [],
        selectedShot = 0,
        rot = 0,
        ratio = 1,
        w = 1,
        h = 1
    let dirty = true,
        changed = true,
        spin = false,
        lock = false,
        place = false,
        recording = false,
        drag,
        loading = false
    let stage = 'auto',
        lightTab = 0,
        term = '',
        category = '',
        roomTicket = 0
    // the parts that are made further down
    let touch, quick, desk, cloud // eslint-disable-line prefer-const -- used before they are there
    const sessions = new Map()
    const past = [],
        future = []
    const historyButtons = () => {
        $('undo').disabled = !past.length
        $('redo').disabled = !future.length
        quick?.sync()
    }
    // An undo step is the state before a gesture, kept only once the gesture changed something: a click that changes
    // nothing is no step and leaves redo alone. The studio layout and the model's size are part of it.
    let before
    const moment = () => ({...saveState('Edit'), stage, size: d, list: [...shots], at: selectedShot})
    function mark() {
        if (!cam || loading || recording) return
        settle()
        before = moment()
    }
    function settle() {
        if (!before || loading || JSON.stringify(before) === JSON.stringify(moment())) return
        past.push(before)
        before = null
        if (past.length > 48) past.shift()
        future.length = 0
        historyButtons()
    }
    function travel(from, to) {
        if (loading || recording || $('dialog').open) return
        settle()
        before = null
        if (!from.length) return
        to.push(moment())
        const {stage: layout, size, list, at, ...state} = from.pop()
        if (size !== d) resizeModel(size)
        stage = layout
        updateRoom()
        const same = list.length === shots.length && list.every((s, i) => s === shots[i])
        shots = list
        selectedShot = at
        if (!same) showShots()
        else all('#shots button').forEach((b, i) => b.classList.toggle('on', i === at))
        applyState(state)
        historyButtons()
    }
    $('orbit').addEventListener('equipmentdrag', mark)
    $('undo').onclick = () => travel(past, future)
    $('redo').onclick = () => travel(future, past)
    const edits =
        '#looks button,#contents [data-rig],#contents [data-equipment],#contents [data-room],#fixtures [data-eye],#controls #enabled,#remove,#solo,#centerLight,#shade,#add,#reset,#restore,#fit,#reframeleft,#reframeright,#shots button,button[data-c],#beauty,#orbit [data-fixture],#aspect,#variant'
    document.addEventListener(
        'click',
        e => {
            if (e.target.closest(edits) && !e.target.closest('#beauty,#orbit')) mark()
        },
        true
    )
    document.addEventListener(
        'pointerdown',
        e => {
            if (e.target.closest('input[data-key],input[type=color],#beauty,#gate,#orbit,#aspect,#variant')) mark()
        },
        true
    )
    document.addEventListener('keydown', e => {
        if (e.target.matches('input,textarea,select') || $('finderDialog').open || $('dialog').open) return
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault()
            $(e.shiftKey ? 'redo' : 'undo').click()
        }
    })
    let scrollAt = -1000
    const preview = new Map()
    const wipe = $('wipe'),
        seam = $('seam'),
        pinned = $('pinned')
    function splitAt(n) {
        n = clamp(n, 0, 100)
        wipe.style.setProperty('--split', n + '%')
        seam.setAttribute('aria-valuenow', Math.round(n))
        $('beforeTag').hidden = n < 22
        $('afterTag').hidden = n > 78
    }
    let pinnedState
    /** The two sides by the name of their light; the pinned one can be taken back */
    function nameSides() {
        if (wipe.hidden && !pinnedState) return
        const [then, now] = [rigs[pinnedState.current][0], rigs[current][0]],
            b = document.createElement('button')
        b.textContent = 'Use this'
        b.title = 'Go back to the pinned look'
        b.onclick = () => {
            mark()
            const back = pinnedState
            compare(false)
            applyState(structuredClone(back))
        }
        $('beforeTag').replaceChildren(then + (then === now ? ' · before' : ''), b)
        $('afterTag').textContent = now + (then === now ? ' · now' : '')
    }
    function compare(on, announce = true) {
        if (on) {
            if (!group || loading || recording) return
            setSpin(false)
            capture(pinned, w, h, rig, cam, rot)
            pinnedState = saveState('')
            dirty = true
            nameSides()
            splitAt(50)
            if (announce) toast('View pinned. Change the light or finish, then drag the divider.')
        } else pinned.width = pinned.height = 1
        wipe.hidden = !on
        $('compare').classList.toggle('on', on)
        $('compare').setAttribute('aria-pressed', String(on))
        $('compare').title = on ? 'Remove pinned view' : 'Pin this view and compare edits'
    }
    $('compare').onclick = () => compare(wipe.hidden)
    seam.onpointerdown = e => seam.setPointerCapture(e.pointerId)
    seam.onpointermove = e => {
        if (!seam.hasPointerCapture(e.pointerId)) return
        const rect = wipe.getBoundingClientRect()
        splitAt((100 * (e.clientX - rect.left)) / rect.width)
    }
    seam.onkeydown = e => {
        const n = +seam.getAttribute('aria-valuenow')
        const pos = {ArrowLeft: n - 2, ArrowRight: n + 2, Home: 0, End: 100}[e.key]
        if (typeof pos === 'number') {
            e.preventDefault()
            splitAt(pos)
        }
    }
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !wipe.hidden && !$('dialog').open && !$('finderDialog').open) compare(false)
    })
    function dimensions() {
        const gate = $('gate'),
            ar = $('aspect').value.split(':').map(Number)
        if (!wipe.hidden && ratio !== ar[0] / ar[1]) compare(false)
        ratio = ar[0] / ar[1]
        const x = gate.clientWidth,
            y = gate.clientHeight
        if (!x || !y) return
        const size = Math.max(1, Math.min(x / ratio, y))
        const gutter = (x - size * ratio) / 2
        $('shot').classList.toggle('sideSpace', gutter > 196)
        $('shot').classList.toggle('sideTools', gutter > 56 && gutter <= 196 && y >= 112)
        $('shot').classList.toggle('shortTools', y < 240)
        canvas.style.width = Math.round(size * ratio) + 'px'
        canvas.style.height = Math.round(size) + 'px'
        wipe.style.width = canvas.style.width
        wipe.style.height = canvas.style.height
        h = Math.round(size * Math.min(2.5, Math.max(1.65, devicePixelRatio * 1.22), Math.sqrt(3100000 / (size * size * ratio))))
        w = Math.round(h * ratio)
        dirty = true
    }
    function freshCamera(angle = 14, el = 10) {
        return {angle, elevation: el, lens: 85, dist: 3.24, zoom: 1, x: 0, y: 0, aspect: '1:1'}
    }
    function placeCamera(c, ar) {
        const fov = 2 * Math.atan(16 / (c.lens * c.zoom * Math.min(ar, 1)))
        const a = c.angle * rad,
            b = c.elevation * rad
        const target = center.clone().add(v(Math.cos(a) * c.x, c.y, -Math.sin(a) * c.x).multiplyScalar(d))
        camera.position.copy(target).add(v(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(d * c.dist))
        camera.lookAt(target)
        Object.assign(camera, {near: 0.004 * d, far: d * 65, aspect: ar, fov: fov / rad})
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        return target
    }
    function updateSet(state = rig, target = placeCamera(cam, ratio)) {
        mini.update(
            group,
            {...state, stage, fov: camera.fov, aspect: camera.aspect, camPos: camera.position.clone(), target},
            center,
            d,
            sel
        )
    }
    function draw(width = w, height = h, state = rig, c = cam, rotation = rot, live = true) {
        if (!group || !width || !height) return
        interruptTrace()
        const moving = live && (spin || performance.now() < interactiveUntil)
        if (moving) {
            const scale = Math.min(1, Math.sqrt(460000 / (width * height)))
            width = Math.round(width * scale)
            height = Math.round(height * scale)
            refine = true
        } else if (live) refine = false
        if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false)
        const target = placeCamera(c, width / height)
        const move = group.rotation.y !== rotation
        group.rotation.y = rotation
        setup(state, d, center, changed || move, moving)
        paint()
        if (live) {
            if ($('orbit').clientWidth > 0 && (!moving || performance.now() - rigAt > 32)) {
                rigAt = performance.now()
                updateSet(state, target)
            }
            warmed.add(setKey())
            markShot()
            if (!wipe.hidden) nameSides()
            $('lens').textContent = Math.round(c.lens) + ' mm'
            $('camMeta').textContent = units(c.dist) + '  ·  ' + Math.round(c.lens) + ' mm'
            dirty = changed = false
            settle()
            if (!moving) settled()
        }
    }
    function capture(dest, width, height, state, c, r) {
        dest.width = width
        dest.height = height
        draw(width, height, state, c, r, false)
        dest.getContext('2d').drawImage(canvas, 0, 0, width, height)
        changed = true
    }
    /** The photo at this size on the canvas, as good as it gets: for a file. */
    const drawFine = (width, height, options) =>
        smoothPhoto(renderer, camera, width, height, () => draw(width, height, {...rig, ...options?.light}, cam, rot, false), options)
    /** The photo as a PNG; `clear`: without the backdrop. Nothing when `stale` says so. */
    async function png(width, height, {clear = false, step, stale} = {}) {
        let picture = canvas
        if (clear) {
            const pictures = []
            let count
            for (const backdrop of [1, 2]) {
                count = await drawFine(width, height, {
                    count,
                    light: {backdrop},
                    step: done => step?.((backdrop - 1 + done) / 2),
                    stale,
                })
                if (stale?.()) return
                const copy = Object.assign(document.createElement('canvas'), {width, height})
                copy.getContext('2d').drawImage(canvas, 0, 0)
                pictures.push(copy)
            }
            picture = cutOut(...pictures)
        } else await drawFine(width, height, {step, stale})
        return stale?.() ? undefined : new Promise(resolve => picture.toBlob(resolve, 'image/png'))
    }
    let live = false,
        epoch = 0,
        idle
    function interruptTrace() {
        epoch++
        clearTimeout(idle)
        $('liveTrace').querySelector('span').textContent = live ? 'Live' : 'Trace'
    }
    function toggleTrace(on) {
        live = on
        $('liveTrace').setAttribute('aria-pressed', String(on))
        interruptTrace()
        if (on) {
            setSpin(false)
            if (document.body.dataset.mode === 'set') mode('split')
        }
        dirty = true
    }
    $('liveTrace').onclick = () => toggleTrace(!live)
    function settled() {
        if (document.body.dataset.mode === 'set') return
        if (live) refineView()
        else if (rig.place) smoothView()
    }
    /** A walk-in studio at rest: the same photo from many passes, as in a file. Its shading has a grain in a single one. */
    function smoothView() {
        const ticket = epoch
        const stale = () => epoch !== ticket || recording || loading || preparing || dirty || spin || $('dialog').open
        idle = setTimeout(() => {
            if (stale()) return
            const [width, height] = [canvas.width, canvas.height]
            smoothPhoto(renderer, camera, width, height, paint, {stale, count: 12}).catch(console.error)
        }, 260)
    }
    function refineView() {
        const ticket = epoch
        const stale = () => epoch !== ticket || !live || recording || loading || dirty || spin || $('dialog').open
        idle = setTimeout(async () => {
            if (stale()) return
            if (drag) {
                refineView()
                return
            }
            try {
                const {trace} = await import('./trace.js')
                if (stale()) return
                const k = Math.min(1, 760 / Math.max(w, h))
                $('liveTrace').querySelector('span').textContent = 'Tracing…'
                await trace({scene, camera, renderer, root, rawRoom, d, rig, place: placeNow()}, Math.round(w * k), Math.round(h * k), 48, 5, stale, n => {
                    $('liveTrace').querySelector('span').textContent = n + ' spp'
                })
            } catch (e) {
                if (!stale()) {
                    toggleTrace(false)
                    toast('Trace unavailable. ' + e.message)
                    console.error(e)
                }
            }
        }, 360)
    }
    let last = 0,
        interactiveUntil = 0,
        rigAt = 0,
        refine = false
    function interact() {
        interactiveUntil = performance.now() + 155
    }
    document.addEventListener(
        'input',
        e => {
            if (e.target.matches('[data-key],input[type=color]')) interact()
        },
        true
    )
    $('gate').addEventListener('pointermove', e => {
        if (e.buttons) interact()
    })
    $('gate').addEventListener('wheel', interact, {passive: true})
    $('orbit').addEventListener('pointermove', e => {
        if (e.buttons) interact()
    })
    new ResizeObserver(() => (dirty = true)).observe($('orbit'))
    function frame(t) {
        if (!recording && !$('dialog').classList.contains('output')) {
            if (spin) {
                rot += Math.min(60, t - last) * (quick?.active() && cam.goal === 'spin' ? Math.PI / 3000 : 0.00052)
                dirty = true
            }
            if (dirty && group && !warmed.has(setKey())) prepareSet()
            if (!preparing) {
                if (dirty || (refine && !spin && t >= interactiveUntil)) draw()
                mini.draw()
            }
        }
        last = t
        requestAnimationFrame(frame)
    }
    // The first time a set shows, its materials compile, which takes seconds: in the background, with a note, and the last photo stays
    const warmed = new Set()
    let preparing = false
    const setKey = () => (hasSet() ? setNow() : studioNow())
    async function prepareSet() {
        if (preparing) return
        preparing = true
        const painted = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)))
        try {
            while (!warmed.has(setKey())) {
                const key = setKey() // another one can be picked meanwhile
                $('load').querySelector('strong').textContent = 'Preparing ' + $('room').textContent + '…'
                $('load').hidden = false
                await painted()
                if (rig.place) await Promise.all([loadRoom(rig.room), $('orbit').clientWidth > 0 && mini.openRoom(rig.place)])
                placeCamera(cam, ratio)
                setup(rig, d, center, true, false)
                updateSet()
                await Promise.race([Promise.all([warm(), mini.warm()]), new Promise(resolve => setTimeout(resolve, 20000))])
                warmed.add(key)
            }
        } catch (e) {
            console.error(e) // drawn all the same, with a pause
            warmed.add(setKey())
        }
        preparing = false
        dirty = true
        await painted()
        if (!preparing && !loading) $('load').hidden = true
    }
    function setSpin(on) {
        spin = on
        $('spin').classList.toggle('on', spin)
    }
    function mode(m) {
        document.body.dataset.mode = m
        all('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m))
        $(m === 'shot' ? 'rigSlot' : 'views').append($('set'))
        if (m === 'set' || m === 'split') library('')
        else if (!which && innerWidth > 1050 && !document.body.classList.contains('handset')) library('lights')
        document.body.classList.remove('edit')
        dimensions()
    }
    function saveState(title) {
        return {
            title,
            ...(quick?.active() ? {quickStage: stage} : {}),
            c: structuredClone(cam),
            lighting: structuredClone(rig),
            current,
            rot,
            variant,
        }
    }
    let autoShots = false // the shots are the ones the studio made, and nobody touched them
    function startShots() {
        autoShots = true
        const hero = saveState('Hero')
        shots = [hero, saveState('Detail'), saveState('Profile'), saveState('Three-quarter')]
        Object.assign(shots[1].c, {
            zoom: subject === 1 ? 2.55 : 2.45,
            y: subject === 1 ? 0.31 : 0.02,
            x: subject === 1 ? -0.03 : -0.155,
            angle: subject === 1 ? 9 : cam.angle + 21,
        })
        Object.assign(shots[2].c, {angle: 82, elevation: 5})
        Object.assign(shots[3].c, {angle: -42, elevation: 24})
        models[subject]?.shots?.forEach(([title, angle, elevation, zoom, x = 0, y = 0], j) => {
            const shot = shots[j + 1]
            shot.title = title
            Object.assign(shot.c, {angle, elevation, zoom, x, y})
        })
        selectedShot = 0
        html('shots', '')
        shots.forEach(shotTile)
    }
    function shotTile(s, i) {
        const b = document.createElement('button'),
            dest = document.createElement('canvas')
        b.append(dest, document.createTextNode(String(i + 1).padStart(2, '0') + '  ' + s.title))
        $('shots').append(b)
        b.onclick = () => restoreShot(i)
        b.classList.toggle('on', i === selectedShot)
        const ar = s.c.aspect.split(':').map(Number)
        const width = Math.round((146 * ar[0]) / ar[1])
        const source = document.createElement('canvas')
        capture(source, width, 146, s.lighting, s.c, s.rot)
        dest.width = width
        dest.height = 146
        dest.style.aspectRatio = width + ' / 146'
        dest.getContext('2d').drawImage(source, 0, 0)
        $('shotCount').textContent = shots.length + ' saved'
        dirty = true
    }
    /** What a shot is, to compare two: without what only the panels add to a light */
    const shotKey = ({c, lighting: {lamps, ...lighting}, rot: turn, variant: finish}) =>
        JSON.stringify([
            c,
            lighting,
            lamps.map(l => {
                const light = {...l}
                defaults(light)
                return {...light, roll: l.roll ?? 0, temp: 0, aim: l.aim ?? null}
            }),
            turn,
            finish,
        ])
    const shotEdited = () => !!shots[selectedShot] && !!rig && shotKey(saveState('')) !== shotKey(shots[selectedShot])
    function markShot() {
        const edited = shotEdited()
        $('updateShot').disabled = $('restore').disabled = !edited
        all('#shots button').forEach((b, j) => b.classList.toggle('edited', edited && j === selectedShot))
    }
    function showShots() {
        html('shots', '')
        for (const [j, s] of shots.entries()) {
            applyVariant(s.variant)
            shotTile(s, j)
        }
    }
    function restoreShot(i) {
        const left = shots[selectedShot],
            edits = i !== selectedShot && shotEdited() ? saveState(left.title) : null
        mark()
        selectedShot = i
        applyState(structuredClone(shots[i]))
        all('#shots button').forEach((b, j) => b.classList.toggle('on', j === i))
        if (edits)
            toast('Your changes to ' + left.title + ' were not saved.', [
                'Save them to ' + left.title,
                () => {
                    const at = shots.indexOf(left)
                    if (at < 0) return
                    mark()
                    autoShots = false
                    shots[at] = edits
                    redrawShots()
                    toast('Updated ' + left.title)
                },
            ])
    }
    /** Draws the shots again and leaves the photo as it is */
    function redrawShots() {
        const now = saveState('')
        showShots()
        applyVariant(now.variant)
        changed = dirty = true
        markShot()
    }
    $('updateShot').onclick = () => {
        mark()
        autoShots = false
        shots[selectedShot] = saveState(shots[selectedShot].title)
        redrawShots()
        toast('Updated ' + shots[selectedShot].title)
    }
    $('renameShot').onclick = () => {
        const shot = shots[selectedShot]
        modal(
            'Name of the shot',
            '<input id="shotName" aria-label="Name of the shot" maxlength="40">' + button('applyName', 'Rename', '', 'primary')
        )
        const input = $('shotName')
        input.value = shot.title
        const apply = () => {
            closeModal()
            const title = cleanName(input.value, shot.title) // what a project file takes
            if (title === shot.title) return
            mark()
            autoShots = false
            shots[selectedShot] = {...shot, title}
            redrawShots()
        }
        $('applyName').onclick = apply
        input.onkeydown = e => {
            if (e.key !== 'Enter') return
            e.preventDefault() // or the button that opened this gets the key, and opens it again
            apply()
        }
        input.focus()
        input.select()
    }
    $('dropShot').onclick = () => {
        if (shots.length < 2) return toast('This is the only shot. Save another one first.')
        mark()
        autoShots = false
        const gone = shots[selectedShot]
        shots = shots.filter(s => s !== gone)
        selectedShot = Math.min(selectedShot, shots.length - 1)
        applyState(structuredClone(shots[selectedShot])) // what is selected is what is seen
        redrawShots()
        settle()
        toast('Deleted ' + gone.title, ['Undo', () => $('undo').click()])
    }
    /** The light and the room around it, of the photo as it is, in every shot: their cameras and finishes stay */
    $('lightShots').onclick = () => {
        mark()
        autoShots = false
        shots = shots.map(s => ({...s, lighting: structuredClone(rig), current}))
        redrawShots()
        settle()
        toast('All ' + shots.length + ' shots have this light', ['Undo', () => $('undo').click()])
    }
    function applyState(s) {
        setSpin(false)
        placing(false)
        roomTicket++
        cam = s.c
        rig = s.lighting
        rot = s.rot
        current = s.current
        if (s.quickStage) {
            stage = s.quickStage
            updateRoom()
        }
        syncWorkflow()
        applyVariant(s.variant)
        looks()
        $('aspect').value = cam.aspect
        dimensions()
        select(0)
        library(which)
        changed = true
    }
    let requested = 0
    function chooseModel(i) {
        if (i !== subject || loading) load(i)
        if (innerWidth <= 1050 || document.body.classList.contains('handset')) {
            library('')
            document.body.classList.remove('edit')
        }
    }
    function syncWorkflow() {
        $('rigPick').value = current
        $('pickStage').value = setNow()
        for (const b of all('[data-model-index]')) {
            const active = +b.dataset.modelIndex === subject
            b.setAttribute('aria-pressed', active)
            if (active && !$('shelf').hidden) b.scrollIntoView({block: 'nearest', inline: 'nearest'})
        }
    }
    // Imported files stay in the tab. Keep their File handles, not a GPU scene per item.
    const own = m => !!(m?.files || m?.catalog) // from the person's files or the catalog, not a sample of the studio
    function thumbnail(i) {
        const m = models[i]
        return m.files || m.cover
            ? m.cover
            : i < 2 + subjects.length
              ? ASSETS + 'pictures/' + (m.id === 'digital' ? 'watch' : m.id === 'watch' ? 'meridian' : m.id) + '.webp'
              : asset + 'assets/' + m.id + '.webp'
    }
    function trayItem(m, i) {
        const b = document.createElement('button')
        b.dataset.modelIndex = i
        b.title = m.title + (m.files ? ' · Local file' : '')
        b.setAttribute('aria-label', m.title)
        const image = new Image()
        image.src = thumbnail(i)
        image.alt = ''
        const label = document.createElement('span')
        label.textContent = m.title
        b.append(image, label)
        b.onclick = () => chooseModel(i)
        if (own(m)) {
            b.className = 'local'
            $('modelTray').prepend(b)
        } else $('modelTray').append(b)
    }
    function resizeModel(value) {
        const k = value / d
        group.scale.multiplyScalar(k)
        box.multiplyScalar(k)
        center.multiplyScalar(k)
        d = value
        updateRoom()
        changed = dirty = true
        preview.clear()
        syncRanges($('controls'))
        library(which)
        $('setHome').click()
    }
    function sizing() {
        if (!group || recording || loading) return
        modal(
            'Model size',
            '<p>Set the longest dimension. The studio scales the camera and lights with the model.</p><div class="row"><input id="mm" aria-label="Longest dimension in millimetres" type="number" required step="any" min="1" max="50000"><b>mm</b></div><div id="scales"></div>' +
                button('applySize', 'Apply size', '', 'primary')
        )
        const mm = $('mm')
        mm.value = +(d * 1000).toFixed(2)
        function apply() {
            if (!mm.reportValidity()) return
            mark()
            resizeModel(+mm.value / 1000)
            closeModal()
            toast(units(1) + ' · ' + $('room').textContent)
        }
        for (const [name, size] of [
            ['Ring', 22],
            ['Watch', 70],
            ['Bottle', 160],
            ['Shoe', 290],
            ['Person', 1750],
            ['Car', 4600],
        ]) {
            const b = document.createElement('button')
            b.innerHTML = name + '<small>' + size + ' mm</small>'
            b.onclick = () => {
                mm.value = size
                apply()
            }
            $('scales').append(b)
        }
        $('applySize').onclick = apply
        mm.onkeydown = e => {
            if (e.key === 'Enter') apply()
        }
        mm.focus()
        mm.select()
    }
    // Fit the visible bounds against the four planes of the camera frustum.
    // Keep the lens, aspect and chosen viewing direction, including after a crop.
    function frameSubject(c, allAngles = false) {
        const [x, y] = c.aspect.split(':').map(Number),
            ar = x / y
        const a = c.angle * rad,
            b = c.elevation * rad
        const eye = v(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
        const right = v(Math.cos(a), 0, -Math.sin(a)),
            up = v().crossVectors(eye, right)
        const tan = 16 / (c.lens * Math.min(ar, 1)),
            pt = v()
        let distance = 0
        group.rotation.y = rot
        group.updateWorldMatrix(true, true)
        group.traverseVisible(m => {
            if (!m.isMesh) return
            const geo = m.geometry
            if (!geo.boundingBox) geo.computeBoundingBox()
            const bounds = geo.boundingBox
            if (bounds.isEmpty()) return
            for (let i = 0; i < 8; i++) {
                pt.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z)
                pt.applyMatrix4(m.matrixWorld).sub(center).divideScalar(d)
                // Bound both frustum axes over a complete rotation around the vertical axis.
                if (allAngles) {
                    const r = Math.hypot(pt.x, pt.z),
                        k = 0.87 * tan
                    const cy = pt.y * Math.sin(b)
                    distance = Math.max(distance, cy + r * Math.hypot(Math.cos(b), 1 / (ar * k)))
                    for (const side of [-1, 1])
                        distance = Math.max(
                            distance,
                            cy + (side * pt.y * Math.cos(b)) / k + r * Math.abs(Math.cos(b) - (side * Math.sin(b)) / k)
                        )
                    continue
                }
                distance = Math.max(distance, pt.dot(eye) + Math.max(Math.abs(pt.dot(right)) / ar, Math.abs(pt.dot(up))) / (0.87 * tan))
            }
        })
        if (distance > 0 && Number.isFinite(distance))
            Object.assign(c, {x: 0, y: 0, dist: clamp(distance, 0.75, 9), zoom: allAngles ? Math.min(1, 9 / distance) : 1})
    }
    let activeLamp = 0
    function refreshStrip() {
        const l = rig.lamps[activeLamp]
        if (!l || !cam) return
        $('lampNow').title = l.name + ' · Select light'
        $('finishNow').title = choices[variant] || 'Material finish'
        const list = $('lampNow')
        if (list.options.length !== rig.lamps.length || rig.lamps.some((r, i) => list.options[i].text !== r.name)) {
            list.replaceChildren(...rig.lamps.map((r, i) => new Option(r.name, i)))
        }
        list.value = activeLamp
        $('muteNow').setAttribute('aria-pressed', String(rig.solo >= 0 ? rig.solo === activeLamp : l.on))
        $('powerNow').value = l.ev
        $('powerNow').style.setProperty('--power', (l.ev + 4) * 12.5 + '%')
        if (document.activeElement !== $('evNow')) $('evNow').value = l.ev.toFixed(1)
        const lens = $('lensNow')
        if (lens.value !== String(cam.lens)) {
            lens.replaceChildren(
                ...[...new Set([35, 50, 72, 85, 100, 135, cam.lens])].sort((a, b) => a - b).map(mm => new Option(mm + ' mm', mm))
            )
            lens.value = cam.lens
        }
        $('finishNow').value = variant
        touch?.sync()
    }
    function showDevice(i) {
        desk?.reveal()
        if (innerWidth < 781 || document.body.classList.contains('handset')) {
            library('')
            document.body.classList.add('edit')
        }
        touch?.device(i)
        select(i)
        $('properties').scrollTop = 0
    }
    $('sizeNow').onclick = sizing
    $('lampNow').onchange = e => {
        select(+e.target.value)
        e.target.blur()
    }
    $('editLamp').onclick = () => showDevice(activeLamp)
    $('editCam').onclick = () => showDevice(MAX)
    $('muteNow').onclick = () => {
        mark()
        const l = rig.lamps[activeLamp]
        l.on = rig.solo >= 0 ? rig.solo !== activeLamp : !l.on
        rig.solo = -1
        select(sel)
    }
    function power(n) {
        const l = rig.lamps[activeLamp]
        l.ev = clamp(Math.round(n * 10) / 10, -4, 4)
        syncRanges($('controls'))
        fixtureInfo()
        interact()
        dirty = true
    }
    $('powerNow').onpointerdown = mark
    $('powerNow').onkeydown = e => {
        if (!e.repeat) mark()
    }
    $('powerNow').oninput = e => power(+e.target.value)
    $('evNow').onfocus = e => e.target.select()
    $('evNow').onkeydown = e => {
        if (e.key === 'Enter') e.target.blur()
    }
    $('evNow').onchange = e => {
        if (e.target.value) {
            mark()
            power(+e.target.value)
        }
    }
    $('evNow').onblur = () => ($('evNow').value = rig.lamps[activeLamp].ev.toFixed(1))
    $('lensNow').onchange = e => {
        mark()
        if (lock) {
            refreshStrip()
            return toast('Unlock the camera to reframe')
        }
        const n = +e.target.value
        cam.dist = clamp((cam.dist * n) / cam.lens, 0.75, 9)
        cam.lens = n
        syncCamera()
        refreshStrip()
        e.target.blur()
    }
    $('compose').onclick = () => {
        if (lock) return toast('Unlock the camera to reframe')
        mark()
        frameSubject(cam)
        placing(false)
        syncCamera()
    }
    $('finishNow').onchange = e => {
        mark()
        applyVariant(+e.target.value)
        looks()
        changed = true
        library(which)
        e.target.blur()
    }

    function initWorkflow() {
        const tray = $('modelTray')
        models.forEach(trayItem)
        tray.onwheel = e => {
            if (document.body.classList.contains('handset')) return
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.preventDefault()
                tray.scrollLeft += e.deltaY
            }
        }
        function cycle(step) {
            const order = Array.from(tray.children, b => +b.dataset.modelIndex)
            const from = order.indexOf(loading ? requested : subject)
            chooseModel(order[(Math.max(0, from) + step + order.length) % order.length])
        }
        $('modelBack').onclick = () => cycle(-1)
        $('modelNext').onclick = () => cycle(1)
        $('keepRig').onclick = () => {
            $('keep').click()
        }
        $('keep').onchange = () => $('keepRig').setAttribute('aria-pressed', $('keep').checked)
        rigs.forEach(([name], i) => $('rigPick').add(new Option(name, i)))
        function light(i) {
            mark()
            preset(i)
        }
        function nextRig(step) {
            let i = current
            do i = (i + step + rigs.length) % rigs.length
            while (!listed(i))
            return i
        }
        $('rigPick').onchange = e => {
            light(+e.target.value)
            e.target.blur()
        }
        const room = pickStudio
        for (const [value, , , name] of sets.slice(4)) $('pickStage').add(new Option(name, value))
        $('pickStage').onchange = e => {
            room(e.target.value)
            e.target.blur()
        }
        const showSearch = finder(add => {
            models.forEach((m, i) =>
                add(
                    'Model',
                    m.title,
                    () => chooseModel(i),
                    thumbnail(i),
                    m.files
                        ? 'import local file'
                        : m.id +
                              ' ' +
                              (i < 7
                                  ? [
                                        'bottle perfume',
                                        'jewelry ring diamond',
                                        'car automotive',
                                        'watch chronograph',
                                        'shoe sneaker',
                                        'portrait human',
                                        'watch digital',
                                    ][i]
                                  : 'shader ball ' + m.family)
                )
            )
            rigs.forEach(([label], i) => listed(i) && add('Lighting', label, () => light(i)))
            for (const o of $('pickStage').options) add('Studio', o.text, () => room(o.value))
            for (const [key, [name]] of Object.entries(swatches))
                add(
                    'Surface',
                    name,
                    () => {
                        mark()
                        pickSurface(key)
                        dirty = true
                        if (which === 'set') library('set')
                    },
                    ASSETS + 'textures/' + key + '.webp'
                )
            choices.forEach((name, i) =>
                add('Finish', name, () => {
                    mark()
                    applyVariant(i)
                    looks()
                    library(which)
                })
            )
            shots.forEach((s, i) =>
                add('Shot', s.title, () => {
                    mark()
                    restoreShot(i)
                })
            )
            for (const [label, id] of [
                ['Fit shot', 'fit'],
                ['Reset set', 'setHome'],
                ['Save shot', 'new'],
                ['Compare', 'compare'],
                ['Add light', 'add'],
                ['Import model', 'import'],
                ['Render', 'render'],
                ['Motion Studio', 'motionStudio'],
                ['Edit selected equipment', 'editSelected'],
                ['Toggle path tracing', 'liveTrace'],
                ['Camera controls', 'cameraRow'],
                ['Help and shortcuts', 'help'],
            ])
                add('Action', label, () => $(id).click())
            if (document.body.classList.contains('desk')) {
                for (const [label, id] of [
                    ['Toggle inspector', 'showInspector'],
                    ['Toggle focus view', 'deskFocus'],
                    ['Collapse or expand shots', 'foldTakes'],
                ])
                    add('View', label, () => $(id).click())
                if (document.body.dataset.mode !== 'set') add('View', 'Toggle composition grid', () => $('showGrid').click())
            }
            for (const name of ['pan', 'orbit'])
                add('Tool', name, () => {
                    photoNav.action(name)
                    mini.nav.action(name)
                })
            for (const name of ['shot', 'split', 'set']) add('View', name, () => mode(name))
        })
        $('find').onclick = showSearch
        let activeNav = photoNav
        $('orbit').addEventListener('pointerenter', () => (activeNav = mini.nav))
        $('gate').addEventListener('pointerenter', () => (activeNav = photoNav))
        const space = on => {
            mini.nav.space(on)
            photoNav.space(on)
        }
        window.addEventListener('blur', () => space(false))
        window.addEventListener('keyup', e => {
            if (e.code === 'Space') space(false)
        })
        document.addEventListener('keydown', e => {
            if (
                recording ||
                $('dialog').open ||
                $('finderDialog').open ||
                e.target.matches('input:not([type=range]),textarea,[contenteditable]')
            )
                return
            if (quick?.active()) return
            if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
                e.preventDefault()
                showSearch()
                return
            }
            if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('select')) return
            if (e.code === 'Space' && (!e.target.matches('button,a') || !e.target.matches(':focus-visible'))) {
                e.preventDefault()
                space(true)
                return
            }
            if (e.repeat || !cam) return
            const nav = document.body.dataset.mode === 'split' ? activeNav : document.body.dataset.mode === 'set' ? mini.nav : photoNav
            const k = e.key.toLowerCase()
            if (k === 'm') {
                e.preventDefault()
                $('motionStudio').click()
                return
            }
            const keyAction = {h: 'pan', o: 'orbit', f: 'reset', '=': 'in', '+': 'in', '-': 'out'}[k]
            if (keyAction) nav.action(keyAction)
            else if (k === '[' || k === ']') cycle(k === '[' ? -1 : 1)
            else if (k === ',' || k === '.') light(nextRig(k === ',' ? -1 : 1))
            else if (['1', '2', '3'].includes(k)) mode(['shot', 'split', 'set'][+k - 1])
            else if (k === 't') toggleTrace(!live)
            else if (k === 'r' && e.shiftKey && !$('repeatPNG').hidden) $('repeatPNG').click()
            else if (k === 'r') $('render').click()
            else if (k === '?') $('help').click()
            else return
            e.preventDefault()
        })
        icons()
    }
    function subjectTitle() {
        return models[subject].title
    }
    function applyVariant(n) {
        variant = n
        $('finishNow').value = n
        $('finishNow').title = choices[n] || 'Material finish'
        if (!choices.length) return
        group.userData.finish = n
        preview.clear()
        group.traverse(m => {
            const mat = m.userData._variantMaterials?.[choices[n]]?.material
            if (mat) m.material = mat
        })
        prepare(group)
        dirty = true
    }
    /** The photo has a set around the product: one with its own light, or a walk-in studio */
    const hasSet = () => !!rig?.place || (!!rig?.lamps[0]?.source && rig.scenery !== false)
    const studioNow = () => (stage === 'auto' ? (d < 0.07 ? 'Light box' : d < 0.85 ? 'Tabletop' : d < 3 ? 'Studio' : 'Soundstage') : stage)
    /** What the picker has: `auto`, a studio, `set:<source>` or `place:<id>` */
    const setNow = () => (rig?.place ? 'place:' + rig.place : hasSet() ? 'set:' + rig.lamps[0].source : stage)
    const pictureTile = (data, name, picture, title = name) =>
        `<button ${data} title="${title}"><div class="pic" style="background:url(${setPicture(picture)}) left center/${/^sources/.test(picture) ? '200% auto' : 'cover'} no-repeat"></div><span>${name}</span></button>`
    const setTiles = wanted =>
        sets
            .filter(([value]) => wanted(value))
            .map(([value, name, picture, title]) => pictureTile(`data-set="${value}"`, name, picture, title))
            .join('')
    // The light that goes with each studio: the name of a preset
    const studioLight = {'Light box': 'High key', Tabletop: 'Soft wrap', Studio: 'Butterfly', Soundstage: 'Showroom'}
    /**
     * Shows this set. A studio (`auto`: the one of the subject's size) takes the equipment and the light as they are; a source of light
     * stays, without its own set. `set:<source>` brings its light with it.
     */
    function pickStudio(value) {
        mark()
        if (value.startsWith('set:')) {
            preset(SOURCES_AT + ids.indexOf(value.slice(4)))
            return showSet()
        }
        if (value.startsWith('place:')) {
            preset(PLACES_AT + placeIDs.indexOf(value.slice(6)))
            return showSet()
        }
        if (rig.place) Object.assign(rig, {place: undefined, room: 'studio'})
        stage = value
        if (rig.lamps[0]?.source) {
            rig.scenery = false
            if ($('builtSet')) $('builtSet').checked = false
        }
        dirty = true
        showSet()
        const light = rigs.findIndex(([name]) => name === studioLight[studioNow()])
        if (light >= 0 && light !== current)
            toast('The photo keeps your light.', [
                'Light it for this studio',
                () => {
                    mark()
                    preset(light)
                },
            ])
        // a studio changes nothing in the photo, and a phone shows one of the two
        if (document.body.classList.contains('handset') && document.body.dataset.mode === 'shot') mode('set')
    }
    function showSet() {
        updateRoom()
        $('setHome').click()
    }
    function markStudio() {
        if (which !== 'set') return
        $('roomAuto').checked = stage === 'auto' && !hasSet()
        const now = hasSet() ? setNow() : studioNow()
        all('#setTiles button').forEach(b => b.classList.toggle('on', b.dataset.set === now))
    }
    function updateRoom() {
        const active = studioNow()
        $('room').textContent = hasSet() ? (rig.place ? places[rig.place].name : rig.lamps[0].name + ' set') : sets.find(([value]) => value === active)[3]
        $('sizeNow').querySelector('span').textContent = units(1)
        $('sizeNow').title = 'Set longest dimension · ' + units(1)
        $('room').title = 'Choose studio layout'
        $('pickStage').value = setNow()
        markStudio()
        touch?.sync()
    }
    const editsByModel = new Map(),
        savedMotion = new Map() // savedMotion: as read from a project, checked when Motion Studio opens it
    let forget = false // a new project: the shots on screen are not kept for the model
    let settledVersion = 0 // the last load that ended: a model that is still loading has no state to save
    let opening // the project being opened: its shots take the place of the model's own
    function install(model, id, {variants = [], name = '', files} = {}) {
        const bounds = new T.Box3().setFromObject(model, true),
            size = bounds.getSize(v()),
            mid = bounds.getCenter(v())
        const axis = Math.max(...size.toArray())
        if (!isFinite(axis) || axis <= 0) throw Error('No visible geometry')
        const fresh = id < 0
        if (fresh) {
            id = models.length
            let title = name || 'Local model',
                n = 2
            while (models.some(m => m.title === title)) title = name + ' (' + n++ + ')'
            models.push({id: 'local-' + id, title, files, angle: 14, aspect: $('aspect').value})
        }
        const wrap = new T.Group()
        wrap.add(model)
        model.position.sub(v(mid.x, bounds.min.y, mid.z))
        if (group) {
            if (!forget) sessions.set(subject, {current: saveState('Current'), shots, selectedShot, stage, size: d})
            root.remove(group)
            disposeModel(group)
        }
        const previousGoal = cam?.goal
        if (subject !== id) {
            category = ''
            term = ''
            lightTab = 0
        }
        compare(false)
        subject = id
        group = wrap
        root.add(group)
        d = axis
        box = size
        center.set(0, size.y / 2, 0)
        choices = variants
        variant = 0
        if (choices.length) applyVariant(models[id]?.finish || 0)
        else prepare(group)
        preview.clear()
        changed = dirty = true
        rot = 0
        setSpin(false)
        placing(false)
        const spec = models[id]
        cam = freshCamera(id === 1 ? 29 : id > 1 ? models[id].angle : 14, id === 1 ? 22 : 9)
        if (id === 1) {
            cam.zoom = 0.91
            cam.y = -0.06
        }
        if (spec?.credit)
            Object.assign(cam, {
                lens: spec.lens,
                elevation: spec.elevation,
                dist: spec.dist || 3.24,
                zoom: spec.zoom,
                x: spec.x || 0,
                y: spec.y || 0,
            })
        if (id >= 0) $('aspect').value = spec.aspect || '1:1'
        cam.aspect = $('aspect').value
        dimensions()
        if (!files && !spec.catalog && (!$('keep').checked || !shots.length)) {
            current = !shots.length && rigId >= 0 ? rigId : (spec.preset ?? (id === 1 ? 2 : 0))
            rig = recipe(current)
            if (id === 1 && current === 2) rig.ambient = 0.46
        }
        $('byline').hidden = !(spec?.credit || spec?.byline)
        $('byline').textContent = spec?.credit || spec?.byline || ''
        $('byline').href = spec?.source || ASSETS + 'subjects/credits.txt'
        for (const l of rig.lamps) delete l.aim
        past.length = future.length = 0
        before = null
        historyButtons()
        roomTicket++
        $('project').textContent = subjectTitle()
        $('name').textContent = subjectTitle()
        $('name').title = subjectTitle()
        stage = spec?.stage || 'auto'
        updateRoom()
        if (id === 0 && rig.lamps[0]?.source) Object.assign(cam, {zoom: 0.79, elevation: 5.5, angle: 6})

        const prior = opening || sessions.get(id)
        if (fresh || (own(spec) && !prior)) {
            // A wide import should not inherit a previous portrait crop, or vice versa.
            const shape = (size.x * 0.97 + size.z * 0.24) / Math.max(axis * 0.04, size.y + size.z * 0.15)
            if (shape >= 1.95 || shape <= 0.68) {
                spec.aspect = cam.aspect = shape >= 1.95 ? '16:9' : '4:5'
                $('aspect').value = cam.aspect
                dimensions()
            }
            frameSubject(cam)
        }
        $('finishNow').replaceChildren(...choices.map((c, i) => new Option(c, i)))
        $('finishNow').hidden = !choices.length
        $('sizeNow').classList.toggle('imported', !!files)
        if (prior) {
            const retained = rig
            shots = prior.shots
            autoShots = false
            selectedShot = prior.selectedShot
            stage = prior.stage
            if (prior.size !== d) resizeModel(prior.size)
            else updateRoom()
            const state = structuredClone(prior.current)
            for (const s of [state, ...shots]) if (s.variant && !choices[s.variant]) s.variant = 0
            if ($('keep').checked && !opening) {
                state.lighting = retained
                state.current = current
            }
            applyState(state)
            html('shots', '')
            for (const [j, s] of shots.entries()) {
                applyVariant(s.variant)
                shotTile(s, j)
            }
            applyVariant(state.variant)
        } else {
            select(0)
            startShots()
            looks()
            library(which)
        }
        const shown = $('shots').querySelector('canvas')
        if (own(spec) && !spec.cover && shown) {
            spec.cover = shown.toDataURL('image/jpeg', 0.85)
            const tile = $('modelTray').querySelector(`[data-model-index="${id}"] img`)
            if (tile) tile.src = spec.cover
        }
        if (fresh) {
            trayItem(spec, id)
            if (which === 'models') library(which)
            toast(quick?.active() ? 'Your model is ready.' : 'Imported · ' + units(1) + ' long. Use the ruler to adjust size.')
        }
        syncWorkflow()
        refreshStrip()
        draw()
        mini.draw()
        quick?.subjectChanged(prior ? null : previousGoal)
    }
    async function load(i, files) {
        cloud?.keep() // the last edits, before another model comes
        requested = i
        if (models[i]?.files) files = models[i].files
        const request = ++version
        loading = true
        $('load').hidden = false
        $('load').querySelector('strong').textContent = i < 0 ? 'Opening local model…' : 'Preparing ' + models[i].title + '…'
        try {
            if (i >= 0 && models[i].make) {
                install(models[i].make(), i)
                return true
            }
            const spec = models[i]
            const {scene: model, variants} = await readModel(
                renderer,
                i < 0 || files
                    ? {files}
                    : spec.catalog
                      ? {url: spec.url, failed: 'This model could not be downloaded from the catalog.'}
                      : {url: (spec.credit ? ASSETS + 'subjects/' : asset + 'models/') + (spec.file || spec.id) + '.glb'}
            )
            const name = files ? cleanName(mainFile(files).name.replace(/\.[^.]*$/, ''), 'Model') : ''
            await stageSample(model, spec, variants)
            if (request !== version) {
                disposeModel(model)
                return
            }
            if (files || spec?.catalog)
                model.traverse(o => {
                    if (o.isLight || o.isCamera) o.visible = false
                })
            install(model, i, {variants, name, files})
            if (files && innerWidth <= 1050) {
                library('')
                document.body.classList.remove('edit')
            }
            return true
        } catch (e) {
            console.error(e)
            toast(String(e.message || e))
        } finally {
            if (version === request) {
                loading = false
                settledVersion = version
                $('load').hidden = true
            }
        }
    }
    function placing(on) {
        place = on
        $('highlight').classList.toggle('on', on)
        $('gate').classList.toggle('placing', on)
        $('aim').hidden = true
        if (on) {
            photoNav.switchTo(false)
            if (sel === MAX) select(0)
            toast('Click the surface to place the selected reflection')
        }
    }
    const ray = new T.Raycaster()
    function positionLight(e) {
        const rect = canvas.getBoundingClientRect()
        ray.setFromCamera(
            new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height),
            camera
        )
        const hit = ray.intersectObject(group, true).find(h => h.face)
        if (!hit) return
        const normal = (hit.normal || hit.face.normal).clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(hit.object.matrixWorld))
        const l = rig.lamps[sel],
            out = ray.ray.direction.clone().reflect(normal),
            p = hit.point
                .clone()
                .addScaledVector(out, l.dist * d)
                .sub(center)
        if (p.y + center.y < d * 0.03) {
            toast('Below the floor. Choose a higher point.')
            return
        }
        editDevice(sel, Math.atan2(p.x, p.z) / rad, Math.asin(p.y / p.length()) / rad, p.length() / d)
        l.aim = hit.point.clone().divideScalar(d).toArray()
        const gate = $('gate').getBoundingClientRect()
        Object.assign($('aim').style, {top: e.clientY - gate.top + 'px', left: e.clientX - gate.left + 'px'})
        $('aim').hidden = false
    }
    function editDevice(i, a, b, r) {
        const device = i === MAX ? cam : rig.lamps[i]
        if (i !== MAX) delete device.aim
        device.angle = Math.round(a * 10) / 10
        device.elevation = clamp(b, i === MAX ? 2 : -8, 88)
        device.dist = clamp(r, i === MAX ? 0.75 : 0.35, 9)
        if (device.source === 'sun') device.amount = clamp((device.elevation - 9) / 71, 0, 1)
        if (i === MAX && which === 'camera') syncRanges($('contents'))
        syncRanges($('controls'))
        dirty = true
    }
    function syncCamera() {
        quick?.moved()
        syncRanges($('contents'))
        syncRanges($('controls'))
        dirty = true
        interact()
    }
    function scrollHistory() {
        if (performance.now() - scrollAt > 300) mark()
        scrollAt = performance.now()
    }
    function cameraPan(base, dx, dy) {
        const step = (32 * base.dist) / (base.lens * base.zoom * Math.min(canvas.clientWidth, canvas.clientHeight))
        cam.x = clamp(base.x - dx * step, -4, 4)
        cam.y = clamp(base.y + dy * step, -4, 4)
        syncCamera()
    }
    const photoNav = navigation($('gate'), {
        begin(e, pan) {
            if (drag || recording || !group) return
            if (lock && (!place || pan)) {
                toast('Unlock the camera to reframe')
                return
            }
            drag = {id: e.pointerId, x: e.clientX, y: e.clientY, cam: {...cam}, pan: pan || e.shiftKey}
            if (place && !drag.pan) positionLight(e)
        },
        move(e) {
            if (e.pointerId !== drag?.id) return
            const dx = e.clientX - drag.x,
                dy = e.clientY - drag.y,
                c = drag.cam
            if (drag.pan) {
                cameraPan(c, dx, dy)
                return
            }
            if (place) {
                positionLight(e)
                return
            }
            cam.angle = ((c.angle - dx * 0.36 + 540) % 360) - 180
            cam.elevation = clamp(c.elevation + dy * 0.28, 1, 85)
            syncCamera()
        },
        finish: () => (drag = null),
        zoom(f) {
            if (lock || recording || !cam) return
            scrollHistory()
            cam.zoom = clamp(cam.zoom * f, 0.35, 5)
            syncCamera()
        },
        pinch(dx, dy, f) {
            if (lock || recording || !cam) return
            scrollHistory()
            cameraPan(cam, dx, dy)
            cam.zoom = clamp(cam.zoom * f, 0.35, 5)
            syncCamera()
        },
        reset() {
            if (lock) return toast('Unlock the camera to reframe')
            mark()
            fit()
        },
        pan: () => placing(false),
    })
    function units(value) {
        const m = d * value
        return Math.abs(m) < 0.1 ? +(m * 1000).toFixed(1) + ' mm' : Math.abs(m) < 1 ? +(m * 100).toFixed(1) + ' cm' : +m.toFixed(2) + ' m'
    }
    function range(key, label, min, max, step, unit, owner = 'lamp') {
        return (
            '<label class="range"><span class="row">' +
            label +
            '<output></output></span><input type="range" data-owner="' +
            owner +
            '" data-key="' +
            key +
            '" data-unit="' +
            unit +
            '" min="' +
            min +
            '" max="' +
            max +
            '" step="' +
            step +
            '" aria-label="' +
            label +
            '"></label>'
        )
    }
    // Edit in the unit shown next to the slider, including physical distances.
    function editNumber(output, slider) {
        if (output.querySelector('input')) return
        const text = output.textContent,
            unit = slider.dataset.unit
        const factor = unit === '%' ? 100 : unit === 'distance' ? d * (text.endsWith(' mm') ? 1000 : text.endsWith(' cm') ? 100 : 1) : 1
        const field = document.createElement('input')
        field.type = 'number'
        field.step = 'any'
        field.className = 'exact'
        field.value = parseFloat(text)
        field.setAttribute('aria-label', slider.getAttribute('aria-label') + ' in ' + (unit === 'distance' ? text.split(' ').pop() : unit))
        const suffix = text.replace(/^[+\-\d.]+/, '').trim()
        output.replaceChildren(field, document.createTextNode(suffix))
        let cancel = false
        field.onkeydown = e => {
            e.stopPropagation()
            if (e.key === 'Escape' || e.key === 'Enter') {
                e.preventDefault()
                cancel = e.key === 'Escape'
                commit()
            }
        }
        function commit() {
            if (!field.isConnected) return
            field.onchange = field.onblur = null
            const value = field.valueAsNumber
            if (!slider.isConnected) return
            output.textContent = text
            if (!cancel && Number.isFinite(value) && value !== parseFloat(text)) {
                const next = value / factor
                if (next < +slider.min - 1e-8 || next > +slider.max + 1e-8) {
                    const limit = n => +(n * factor).toFixed(3)
                    toast('Range ' + limit(slider.min) + ' to ' + limit(slider.max) + ' ' + suffix)
                    return
                }
                mark()
                const step = slider.step
                slider.step = 'any'
                slider.value = next
                slider.dispatchEvent(new Event('input', {bubbles: true}))
                slider.step = step
            }
        }
        field.onchange = field.onblur = commit
        field.focus()
        field.select()
    }
    function syncRanges(parent) {
        refreshStrip()
        all('[data-lens]').forEach(b => b.classList.toggle('on', +b.dataset.lens === cam?.lens))
        for (const el of parent.querySelectorAll('[data-key]')) {
            const {key, owner, unit} = el.dataset
            const obj = owner === 'rig' ? rig : owner === 'cam' ? cam : rig.lamps[sel]
            if (!obj) continue
            const n = obj[key]
            el.value = n
            el.style.setProperty('--v', ((el.value - el.min) / (el.max - el.min)) * 100 + '%')
            const output = el.previousElementSibling.querySelector('output')
            output.tabIndex = 0
            output.title = document.body.classList.contains('desk')
                ? 'Drag to adjust · Shift for fine control · Click to type'
                : 'Enter a value'
            output.onclick = e => {
                if (e.target === output) {
                    e.preventDefault()
                    editNumber(output, el)
                }
            }
            output.onkeydown = e => {
                if (e.key === 'Enter') {
                    e.preventDefault()
                    editNumber(output, el)
                }
            }
            if (!output.querySelector('input'))
                output.textContent =
                    unit === 'distance'
                        ? units(n)
                        : unit === '%'
                          ? Math.round(n * 100) + '%'
                          : unit === ' EV'
                            ? (n > 0 ? '+' : '') + n.toFixed(1) + unit
                            : Math.round(n) + unit
            el.oninput = () => {
                if (key === 'lens') setLens(+el.value)
                else obj[key] = +el.value
                if (owner === 'lamp' && ['dist', 'angle', 'elevation'].includes(key)) delete obj.aim
                if (owner === 'lamp' && key === 'temp') {
                    obj.color = colorOfKelvin(obj.temp)
                    $('lampColor').value = obj.color
                }
                dirty = true
                syncRanges($('contents'))
                syncRanges($('controls'))
                fixtureInfo()
            }
        }
    }
    function tints(colors, active) {
        return (
            '<div class="tints">' +
            colors
                .map(
                    c =>
                        '<button title="' +
                        c +
                        '" data-c="' +
                        c +
                        '" class="' +
                        (c === active ? 'on' : '') +
                        '" style="background:' +
                        c +
                        '"></button>'
                )
                .join('') +
            '<input type="color" value="' +
            active +
            '" title="Custom color"></div>'
        )
    }
    function bindTints(parent, cb) {
        const color = parent.querySelector('input[type=color]')
        function apply(c) {
            cb(c)
            for (const el of parent.querySelectorAll('[data-c]')) el.classList.toggle('on', el.dataset.c === c)
            color.value = c
            dirty = true
        }
        color.oninput = () => apply(color.value)
        for (const el of parent.querySelectorAll('[data-c]')) el.onclick = () => apply(el.dataset.c)
    }
    function fixtureInfo() {
        if (cam && rig) updateRoom()
        refreshStrip()
        if ($('beamScope') && rig.lamps[sel]) drawBeam($('beamScope'), rig.lamps[sel])
        activeShape()
        for (const [j, l] of rig.lamps.entries()) {
            const row = $('lamp' + j)
            if (!row) continue
            const tile = row.querySelector('i.swatch')
            tile.style.setProperty('--light', l.color)
            tile.style.setProperty('--w', Math.round(19 * Math.min(1, l.w / l.h)) + 'px')
            tile.style.setProperty('--h', Math.round(17 * Math.min(1, l.h / l.w)) + 'px')
            row.querySelector('small').textContent = (l.ev > 0 ? '+' : '') + l.ev.toFixed(1) + ' EV'
        }
        if ($('roomLight')) {
            $('roomLight').querySelector('small').textContent = Math.round(rig.ambient * 100) + '%'
            $('roomLight').style.opacity = rig.ambient > 0 && rig.solo < 0 ? 1 : 0.54
        }
    }
    let roomLevel = 0.46 // of the room light, before its eye was closed
    function select(i) {
        if (i !== MAX) activeLamp = i
        const name = i === MAX ? 'Camera' : rig.lamps[i].name
        $('editSelected').querySelector('span').textContent = name
        $('editSelected').title = 'Edit ' + name
        $('cameraRow').classList.toggle('on', i === MAX)
        sel = i
        dirty = true
        $('aim').hidden = true
        html(
            'fixtures',
            rig.lamps
                .map(
                    (l, j) =>
                        '<div class="fixture ' +
                        (i === j ? 'on' : '') +
                        '" id="lamp' +
                        j +
                        '" style="opacity:' +
                        (rig.solo < 0 ? (l.on ? 1 : 0.54) : rig.solo === j ? 1 : 0.54) +
                        '"><button data-eye="' +
                        j +
                        '" title="Toggle ' +
                        l.name +
                        '"><i data-lucide="' +
                        (l.on ? 'eye' : 'eye-off') +
                        '"></i></button><button data-select="' +
                        j +
                        '">' +
                        l.name +
                        '<div class="spacer"></div><small></small><i class="swatch"></i></button></div>'
                )
                .join('') +
                `<div class="fixture roomLight" id="roomLight" style="opacity:${rig.ambient > 0 ? 1 : 0.54}"><button id="roomEye" title="Toggle the light of the room"><i data-lucide="${rig.ambient > 0 ? 'eye' : 'eye-off'}"></i></button><button id="roomFill" title="The light of the room, from all sides: Room fill">Room light<div class="spacer"></div><small></small></button></div>`
        )
        $('roomEye').onclick = () => {
            mark()
            if (rig.ambient > 0) roomLevel = rig.ambient // not in the rig: on again is the same light as before, and no change of the shot
            rig.ambient = rig.ambient > 0 ? 0 : roomLevel
            select(i)
            if (which === 'set') syncRanges($('contents'))
        }
        $('roomFill').onclick = () => {
            library('set')
            const slider = $('contents').querySelector('[data-key="ambient"]')
            slider?.scrollIntoView({block: 'center'})
            slider?.focus()
        }
        all('[data-eye]').forEach(
            (el, j) =>
                (el.onclick = () => {
                    rig.lamps[j].on = !rig.lamps[j].on
                    rig.solo = -1
                    select(i)
                })
        )
        all('[data-select]').forEach((el, j) => (el.onclick = () => select(j)))
        fixtureInfo()
        if (i === MAX) {
            placing(false)
            html('controls', cameraSettings('right'))
            cameraEvents('right')
        } else {
            const l = rig.lamps[i]
            defaults(l)
            l.roll ??= 0
            l.temp ??= l.color === '#fff2dd' ? 5200 : l.color === '#ffe2b7' ? 4300 : 6500
            html(
                'controls',
                '<div id="quick"><strong>Modifier</strong><div class="tiles">' +
                    modifierTiles() +
                    '</div></div><div class="row lightRow"><input type="color" title="Light color" id="lampColor" value="' +
                    l.color +
                    '"><strong>' +
                    l.name +
                    '</strong><div class="spacer"></div>' +
                    button('solo', 'Solo', '', 'short ' + (rig.solo === i ? 'on' : 'flat')) +
                    button('remove', '', 'trash-2', 'short') +
                    '</div>' +
                    '<div class="profileRow"><canvas id="beamScope" width="88" height="88"></canvas><label>Beam pattern<select id="pattern" aria-label="Beam pattern">' +
                    profiles.map((name, n) => '<option value="' + n + '">' + name + '</option>').join('') +
                    '</select></label></div>' +
                    (l.pattern
                        ? range('cone', 'Beam angle', 6, 140, 1, '°') +
                          (l.pattern === 6 ? '' : range('feather', 'Feather', 0, 1, 0.01, '%')) +
                          range('shift', 'Offset', -1.5, 1.5, 0.01, '%')
                        : '') +
                    range('ev', 'Power', -4, 4, 0.1, ' EV') +
                    range('temp', 'Warmth', 2000, 11000, 50, ' K') +
                    range('w', 'Width', 0.05, 4, 0.01, 'distance') +
                    range('h', 'Height', 0.05, 4, 0.01, 'distance') +
                    range('roll', 'Roll', -180, 180, 1, '°') +
                    range('angle', 'Angle', -180, 180, 1, '°') +
                    range('elevation', 'Elevation', -8, 88, 1, '°') +
                    range('dist', 'Distance', 0.35, 9, 0.01, 'distance') +
                    '<div class="row">' +
                    button('focusLight', 'Place highlight', 'scan', 'short flat') +
                    button('centerLight', 'Aim at center', '', 'short') +
                    '</div>'
            )
            if (l.source) {
                const info = sources[l.source]
                const scenePicker = ids.map((v, j) => '<option value="' + (j + SOURCES_AT) + '">' + sources[v][0] + '</option>').join('')
                const portal = ['blinds', 'curtain', 'doorway', 'window', 'foliage', 'skylight'].includes(l.source)
                html(
                    'quick',
                    '<div class="sourceTitle"><strong>Motivated lighting</strong></div>' +
                        '<div class="sourceSelect"><button id="srcPrev" title="Previous lighting scene" aria-label="Previous lighting scene">‹</button><select aria-label="Lighting scene" id="sourceLook">' +
                        scenePicker +
                        '</select><button id="srcNext" title="Next lighting scene" aria-label="Next lighting scene">›</button></div>' +
                        range('amount', l.straight ? 'Tube width' : info[1], 0, 1, 0.01, '%') +
                        (portal
                            ? '<label class="sourceTitle">Outside<select id="sourceOutside"><option value="daylight">Daylight</option><option value="sunset">Warm coast</option></select></label>'
                            : '') +
                        '<label class="sourceTitle">Visible in shot<input id="sourceShow" type="checkbox"></label>' +
                        (i === 0 ? '<label class="sourceTitle">Full set<input id="builtSet" type="checkbox"></label>' : '') +
                        '<button id="sourceMotion"  class="full"><i data-lucide="clapperboard"></i>Animate light</button>'
                )
                const n = ids.indexOf(l.source)
                $('sourceLook').value = SOURCES_AT + n
                const pickScene = j => {
                    mark()
                    preset(j)
                    showDevice(0)
                }
                $('sourceLook').onchange = e => pickScene(+e.target.value)
                $('srcPrev').onclick = () => pickScene(SOURCES_AT + ((n + ids.length - 1) % ids.length))
                $('srcNext').onclick = () => pickScene(SOURCES_AT + ((n + 1) % ids.length))
                if (portal) {
                    $('sourceOutside').value = l.outside
                    $('sourceOutside').onchange = e => {
                        mark()
                        l.outside = e.target.value
                        l.color = l.outside === 'sunset' ? '#ffaf77' : recipe(n + SOURCES_AT).lamps[0].color
                        $('lampColor').value = l.color
                        dirty = true
                    }
                }
                if (i === 0) {
                    $('builtSet').checked = rig.scenery !== false
                    $('builtSet').onchange = e => {
                        mark()
                        rig.scenery = e.target.checked
                        if (rig.scenery) stage = 'auto'
                        dirty = true
                        updateRoom()
                    }
                }
                $('sourceShow').checked = l.showSource
                $('sourceShow').onchange = e => {
                    mark()
                    l.showSource = e.target.checked
                    dirty = true
                }
                $('sourceMotion').onclick = () => openMotion(i)
                for (const name of ['pattern', 'cone', 'shift', 'w', 'h', 'elevation', 'roll']) {
                    if (name === 'pattern') {
                        $('pattern').closest('.profileRow').hidden = true
                        continue
                    }
                    if (
                        (name === 'elevation' && l.source !== 'sun') ||
                        (name === 'w' && !['blinds', 'doorway', 'foliage'].includes(l.source)) ||
                        (name === 'h' && !['blinds', 'doorway', 'foliage'].includes(l.source)) ||
                        (name === 'roll' && l.pattern)
                    )
                        continue
                    const el = $('controls').querySelector('[data-key="' + name + '"]')
                    if (el) el.parentNode.hidden = true
                }
            }
            if (l.kind !== 'spot' && l.kind !== 'silk' && l.kind !== 'panel') {
                $('quick').insertAdjacentHTML(
                    'beforeend',
                    '<label class="row">Housing<select id="housing"><option value="auto">Match studio</option><option value="softbox">Rectangular</option><option value="octa">Octagonal</option></select></label>'
                )
                $('housing').value = l.kind || 'auto'
                $('housing').onchange = e => {
                    mark()
                    if (e.target.value === 'auto') delete l.kind
                    else l.kind = e.target.value
                    select(i)
                }
            }
            $('pattern').value = l.pattern
            drawBeam($('beamScope'), l)
            $('pattern').onchange = e => {
                mark()
                l.pattern = +e.target.value
                l.feather = [0.2, 0.38, 0.048, 0.032, 0.04, 0.04, 0.12, 0.018, 0.024, 0.024][l.pattern]
                if (l.pattern && l.cone === 68) l.cone = 38
                select(i)
            }
            if (!l.source) connectModifiers($('quick'))
            $('lampColor').oninput = e => {
                l.color = e.target.value
                fixtureInfo()
                dirty = true
            }
            $('solo').onclick = () => {
                rig.solo = rig.solo === i ? -1 : i
                select(i)
            }
            $('remove').title = 'Remove light'
            $('remove').onclick = () => {
                if (rig.lamps.length === 1) return toast('Keep at least one fixture')
                rig.lamps.splice(i, 1)
                rig.solo = -1
                select(0)
            }
            $('centerLight').onclick = () => {
                delete l.aim
                placing(false)
                dirty = true
            }
            $('focusLight').onclick = () => {
                placing(!place)
                document.body.classList.remove('edit')
            }
        }
        syncRanges($('controls'))
        icons()
    }
    let matchLens = false
    function setLens(n) {
        if (matchLens) cam.dist = clamp((cam.dist * n) / cam.lens, 0.75, 9)
        cam.lens = n
        dirty = true
    }
    function cameraSettings(where) {
        return (
            '<div class="primes" id="primes' +
            where +
            '">' +
            [35, 50, 72, 85, 100, 135].map(mm => '<button data-lens="' + mm + '">' + mm + '</button>').join('') +
            '</div><label class="dolly"><input type="checkbox" class="matchLens" ' +
            (matchLens ? 'checked' : '') +
            '>Move camera to maintain framing</label>' +
            range('lens', 'Lens', 24, 150, 1, ' mm', 'cam') +
            range('angle', 'Orbit', -180, 180, 1, '°', 'cam') +
            range('elevation', 'Elevation', 1, 85, 1, '°', 'cam') +
            range('dist', 'Distance', 0.75, 9, 0.01, 'distance', 'cam') +
            range('zoom', 'Crop', 0.35, 5, 0.01, '%', 'cam') +
            button('reframe' + where, 'Reframe', 'scan-line', 'full flat') +
            '<p class="hint">The orange frame shows the lens coverage at the subject. Open Split or Set and select Camera 01 to see it. Shift-drag the rig to change its height.</p>'
        )
    }
    function cameraEvents(where) {
        $('reframe' + where).onclick = fit
        const primes = $('primes' + where)
        primes.onclick = e => {
            if (!e.target.dataset.lens) return
            mark()
            setLens(+e.target.dataset.lens)
            syncRanges($('contents'))
            syncRanges($('controls'))
        }
        primes.nextElementSibling.firstElementChild.onchange = e => {
            matchLens = e.target.checked
            all('.matchLens').forEach(c => (c.checked = matchLens))
        }
    }
    function reframe(c, aspect) {
        if (own(models[subject])) {
            c.aspect = aspect
            return
        }
        const width = a => {
            const [x, y] = a.split(':').map(Number)
            return Math.max(1, x / y)
        }
        const base = width(models[subject]?.aspect || '1:1')
        c.zoom = clamp((c.zoom * Math.min(base, width(aspect))) / Math.min(base, width(c.aspect)), 0.35, 5)
        c.aspect = aspect
    }
    function fit() {
        const aspect = cam.aspect
        cam = {...shots[0].c}
        reframe(cam, aspect)
        dirty = true
        placing(false)
        syncRanges($('contents'))
        syncRanges($('controls'))
    }
    function preset(i) {
        const wasSource = rig.lamps[0]?.source
        current = i
        rig = recipe(i)
        // a preset of the person or the catalog can have an environment that is not loaded yet
        if (!hasRoom(rig.room))
            loadRoom(rig.room).then(
                () => (dirty = true),
                () => toast('Could not load environment')
            )
        if (rig.lamps[0]?.source) {
            stage = 'auto'
            if (!wasSource && subject === 0 && cam.angle === 14 && cam.zoom === 1)
                Object.assign(cam, {zoom: 0.79, elevation: 5.5, angle: 6})
        }
        syncWorkflow()
        updateRoom()
        all('#looks button').forEach(b => b.classList.toggle('on', +b.dataset.look === i))
        roomTicket++
        select(0)
        if (which === 'set') library('set')
        all('[data-rig]').forEach(b => b.classList.toggle('on', +b.dataset.rig === i))
        if (innerWidth <= 1050 || document.body.classList.contains('handset')) library('')
    }
    const rooms = [
        ['studio', 'Black studio', ASSETS + 'pictures/studio-scene.webp'],
        ['daylight', 'Daylight', ASSETS + 'pictures/daylight-scene.webp'],
        ['sunset', 'Sunset', ASSETS + 'pictures/sunset-scene.webp'],
    ]
    const addRoom = (id, name, thumb) => {
        if (!rooms.some(r => r[0] === id)) rooms.push([id, cleanName(name, 'Environment'), thumb])
    }
    function modifierTiles() {
        return modifiers
            .map(
                ([name], i) =>
                    '<button data-equipment="' +
                    i +
                    '" title="Set ' +
                    name +
                    ' shape"><div class="pic kit"><div style="background-position:' +
                    50 * (i % 3) +
                    '% ' +
                    (i > 2 ? 100 : 0) +
                    '%"></div></div><span>' +
                    name +
                    '</span></button>'
            )
            .join('')
    }
    function connectModifiers(where) {
        where.querySelectorAll('[data-equipment]').forEach(
            (b, i) =>
                (b.onclick = () => {
                    const j = sel === MAX ? 0 : sel,
                        l = rig.lamps[j]
                    if (l.source) {
                        delete l.source
                        l.pattern = 0
                    }
                    l.name = setModifier(l, i) + ' ' + (j + 1)
                    select(j)
                })
        )
        activeShape()
    }
    function activeShape() {
        const lamp = rig.lamps[sel] || rig.lamps[0]
        all('[data-equipment]').forEach(b => {
            const [, w, h] = modifiers[+b.dataset.equipment]
            b.classList.toggle('on', lamp?.w === w && lamp?.h === h)
        })
    }
    function filterLights() {
        let count = 0
        for (const el of all('#browse button,#fixtureShelf button')) {
            const i = +el.dataset.rig
            el.hidden =
                !el.textContent.toLowerCase().includes(term.toLowerCase()) ||
                !!(category && !lightTab && !category.split(',').includes(String(i)))
            if (!el.hidden) count++
        }
        $('noResults').hidden = !!count
    }
    // The person's own presets and the catalog's, as categories, when there are any
    const addedRigs = () =>
        [
            ['My presets', 'mine'],
            ['From the catalog', 'catalog'],
        ]
            .map(([label, from]) => [label, [...rigs.keys()].filter(i => rigInfo(i)?.from === from && listed(i)).join(',')])
            .filter(([, list]) => list)
    function lighting() {
        const tabs = ['Rigs', 'Lights', 'Rooms', 'Sources']
        const categories = [
            ['All lighting', ''],
            ['Walk-in studios', placeIDs.map((_, j) => j + PLACES_AT).join(',')],
            ['Motivated lighting', ids.map((_, j) => j + SOURCES_AT).join(',')],
            [
                'New in Studio',
                rigs
                    .slice(26, SOURCES_AT)
                    .map((_, j) => j + 26)
                    .join(','),
            ],
            ...addedRigs(),
            ['Watches', recommended.watch.join(',')],
            ['Footwear', recommended.shoe.join(',')],
            ['Projected light', '20,21,22,23,24,25,33,35'],
            ['Tabletop', '30,31,32,33,34,35,36,40,0,1,2,4,5,8,10,11,17,20,21,22,23,24'],
            ['Jewelry', '33,41,30,31,32,2,3,6,8,9,13,17,22,23,24,25'],
            ['Portrait', '37,38,39,1,4,7,10,14,15,18,20,21,23,25'],
            ['Automotive', '26,27,28,29,3,6,7,9,12,13,16,19,20,23,24'],
        ]
        html(
            'contents',
            '<label class="search"><i data-lucide="search"></i><input type="search" id="filter" placeholder="Search ' +
                tabs[lightTab].toLowerCase() +
                '…"></label><div id="lightingTabs">' +
                tabs.map((label, i) => '<button class="' + (i === lightTab ? 'on' : '') + '">' + label + '</button>').join('') +
                '</div>' +
                (!lightTab
                    ? '<select id="category" aria-label="Lighting category">' +
                      categories.map(([label, val]) => '<option value="' + val + '">' + label + '</option>').join('') +
                      '</select>'
                    : '<p class="hint">' +
                      (lightTab === 3
                          ? 'Choose a scene to replace the rig, or add a single source. Thumbnails are reference photos.'
                          : lightTab === 1
                            ? 'Combine up to eight lights. Each new light can be moved and adjusted independently.'
                            : 'Choose the environment for reflections and ambient fill.') +
                      '</p>') +
                '<div class="tiles" id="browse"></div><p class="hint" id="noResults" hidden>No matches in this category.</p>'
        )
        $('filter').value = term
        $('filter').oninput = e => {
            term = e.target.value
            filterLights()
            renderTiles()
        }
        all('#lightingTabs button').forEach(
            (b, i) =>
                (b.onclick = () => {
                    lightTab = i
                    term = ''
                    library('lights')
                })
        )
        if (!lightTab) {
            $('category').value = category
            $('category').onchange = e => {
                category = e.target.value
                filterLights()
                renderTiles()
            }
            const order = new Set([current, ...(recommended[models[subject].id] || []), ...rigs.keys()])
            html(
                'browse',
                [...order]
                    .filter(listed)
                    .map(i => {
                        const [label, bg, , lamps] = rigs[i]
                        return (
                            '<button data-rig="' +
                            i +
                            '" class="' +
                            (i === current ? 'on' : '') +
                            '" title="' +
                            lamps.map(l => l.name).join(' · ') +
                            '"><div class="pic" style="background:' +
                            bg +
                            '"></div><span>' +
                            label +
                            '</span><small class="lampCount">' +
                            lamps.length +
                            ' lights</small></button>'
                        )
                    })
                    .join('')
            )
            all('[data-rig]').forEach(b => {
                const i = +b.dataset.rig
                b.onclick = () => preset(i)
                if (preview.has(i)) b.firstElementChild.append(preview.get(i))
            })
            $('browse').insertAdjacentHTML(
                'afterend',
                '<div class="presetRow">' +
                    button('savePreset', 'Save this lighting', 'bookmark-plus', 'full flat') +
                    (rigInfo(current)?.from === 'mine' ? button('deletePreset', 'Delete preset', 'trash-2', 'full flat') : '') +
                    button('morePresets', 'More presets', 'globe', 'full flat') +
                    '</div>'
            )
            $('savePreset').onclick = () => cloud.savePreset()
            if ($('deletePreset')) $('deletePreset').onclick = () => cloud.deletePreset(current)
            $('morePresets').onclick = () => cloud.browse('preset')
            $('morePresets').hidden = true
            cloud.hasPresets().then(any => {
                if ($('morePresets')) $('morePresets').hidden = !any
            })
            renderTiles()
        } else if (lightTab === 3) {
            $('browse').insertAdjacentHTML(
                'beforebegin',
                '<div class="sourceTools"><select id="sourceAction" aria-label="Apply source"><option value="rig">Replace rig</option><option value="add">Add one source</option></select></div>'
            )
            html('browse', ids.map(id => pictureTile(`data-source="${id}"`, sources[id][0], 'sources/' + id)).join(''))
            all('[data-source]').forEach(b => b.classList.toggle('on', hasSet() && !rig.place && b.dataset.source === rig.lamps[0].source))
            all('[data-source]').forEach(
                (b, j) =>
                    (b.onclick = () => {
                        if ($('sourceAction').value === 'add') {
                            if (rig.lamps.length >= MAX) return toast('All eight lights are in use')
                            mark()
                            rig.lamps.push(recipe(j + SOURCES_AT).lamps[0])
                            rig.solo = -1
                            showDevice(rig.lamps.length - 1)
                        } else {
                            mark()
                            preset(SOURCES_AT + j)
                            all('[data-source]').forEach(el => el.classList.toggle('on', el === b))
                        }
                    })
            )
            filterLights()
        } else if (lightTab === 1) {
            html('browse', modifierTiles())
            connectModifiers($('browse'))
            $('browse').insertAdjacentHTML(
                'beforebegin',
                '<div class="kicker">Add a light</div><div id="fixtureShelf">' +
                    fixtures
                        .map(
                            ([name, l], i) =>
                                '<button data-insert="' +
                                i +
                                '" title="Add ' +
                                name +
                                '"><i style="--width:' +
                                Math.round((17 * l.w) / Math.max(l.w, l.h)) +
                                'px;--height:' +
                                Math.round((17 * l.h) / Math.max(l.w, l.h)) +
                                'px;--tint:' +
                                l.color +
                                ';--round:' +
                                (l.kind === 'octa' || l.kind === 'spot' ? '50%' : '2px') +
                                '"></i>' +
                                name +
                                '</button>'
                        )
                        .join('') +
                    '</div><div class="kicker">Reshape selected light</div>'
            )
            for (const b of all('[data-insert]'))
                b.onclick = () => {
                    if (rig.lamps.length < MAX) mark()
                    insertLight(+b.dataset.insert)
                }
        } else {
            if (rig.room.startsWith('catalog:')) addRoom(rig.room, rig.room.split('/').pop().replace(/[_-]+/g, ' '), null)
            html(
                'browse',
                rooms
                    .map(
                        ([id, name]) =>
                            '<button data-room="' +
                            id +
                            '" class="' +
                            (rig.room === id ? 'on' : '') +
                            '"><div class="pic"></div><span>' +
                            name +
                            '</span></button>'
                    )
                    .join('')
            )
            all('[data-room]').forEach((b, i) => {
                if (rooms[i][2]) b.firstElementChild.append(Object.assign(new Image(), {alt: '', src: rooms[i][2]}))
            })
            $('browse').insertAdjacentHTML('afterend', button('moreRooms', 'More environments', 'globe', 'full flat'))
            $('moreRooms').onclick = () => cloud.browse('environment')
            $('browse').insertAdjacentHTML('afterend', range('ambient', 'Fill', 0, 2, 0.01, '%', 'rig'))
            all('[data-room]').forEach(
                b =>
                    (b.onclick = async () => {
                        const token = ++roomTicket
                        try {
                            await loadRoom(b.dataset.room)
                            if (token !== roomTicket) return
                            mark()
                            rig.room = b.dataset.room
                            dirty = true
                            all('[data-room]').forEach(el => el.classList.toggle('on', el === b))
                        } catch {
                            toast('Could not load environment')
                        }
                    })
            )
        }
        filterLights()
    }
    function pickSurface(id) {
        rig.surface = id
        rig.textureScale = 1
        rig.textureAmount = id === 'plain' ? 0 : 1
        if (Object.hasOwn(swatches, id)) {
            const [, rgb, , rough] = swatches[id]
            rig.bg =
                '#' +
                rgb
                    .map(c =>
                        Math.round(c * 255)
                            .toString(16)
                            .padStart(2, '0')
                    )
                    .join('')
            rig.sheen = Math.min(0.86, (1 - rough) ** 2 * 1.38)
        } else if (id === 'auto') {
            const source = recipe(current)
            rig.bg = source.bg
            rig.sheen = source.sheen
            rig.textureAmount = 0.78
        }
        dirty = true
    }
    function materialPanel() {
        const active = rig.surface
        const chips = Object.entries(swatches)
            .map(
                ([id, [name]]) =>
                    '<button class="swatch" data-stock="' +
                    id +
                    '" title="' +
                    name +
                    '" aria-label="' +
                    name +
                    '" aria-pressed="' +
                    (id === active) +
                    '" style="background-image:url(' +
                    ASSETS +
                    'textures/' +
                    id +
                    '.webp)"></button>'
            )
            .join('')
        return (
            '<div class="stock"><div class="row"><strong>Surface</strong><a target="_blank" href="' +
            DOCS +
            'textures/index.html">All maps ↗</a></div><div class="stockGrid">' +
            chips +
            '</div><div class="row"><span>' +
            (swatches[active]?.[0] || (active === 'plain' ? 'Solid color' : 'Studio default')) +
            '</span><button class="flat short" data-stock="plain">Solid</button><button class="flat short" data-stock="auto">Reset</button></div>' +
            (active === 'plain'
                ? ''
                : range('textureScale', 'Tile size', 0.25, 4, 0.05, '%', 'rig') +
                  range('textureAmount', 'Strength', 0, 1, 0.01, '%', 'rig')) +
            '</div>'
        )
    }
    function library(name) {
        const other = name !== which
        which = name
        $('library').hidden = !which
        all('#rail button[data-panel]').forEach(b => b.classList.toggle('on', b.dataset.panel === name))
        if (!name) {
            $('contents').replaceChildren()
            renderTiles()
            return
        }
        const title = {models: 'Subjects', lights: 'Lighting', camera: 'Camera', set: 'Studio'}
        $('libTitle').textContent = title[which]
        $('policy').hidden = name !== 'models'
        if (name === 'lights') {
            lighting()
        } else if (name === 'models') {
            html(
                'contents',
                button('chooseFile', 'Open model', 'upload', 'full flat') +
                    button('catalogModels', 'Browse the catalog', 'globe', 'full flat') +
                    '<p class="hint">Drop a GLB or glTF with its textures. Sign in to keep your models in your drive.</p><div id="variants"></div><div class="kicker">Studio objects</div><div id="studioModels" class="tiles"></div><div class="kicker">Shader Forms</div><div class="tiles" id="forms"></div>'
            )
            $('chooseFile').onclick = () => $('files').click()
            $('catalogModels').onclick = () => cloud.browse('model')
            if (choices.length) {
                html('variants', '<div class="kicker">Finish</div><select id="variant" style="width:100%"></select>')
                choices.forEach((n, i) => $('variant').add(new Option(n, i, false, i === variant)))
                $('variant').onchange = e => {
                    applyVariant(+e.target.value)
                    looks()
                    changed = true
                }
            }
            for (const [i, m] of models.entries()) {
                if (m.files && !m.cover) continue
                const b = document.createElement('button')
                b.classList.toggle('on', i === subject)
                b.innerHTML = '<div class="pic"><img alt="" src="' + thumbnail(i) + '"></div>'
                const caption = document.createElement('span')
                caption.textContent = m.title
                b.append(caption)
                if (m.credit) b.title = m.title + ' · ' + m.credit
                b.onclick = () => chooseModel(i)
                if (own(m)) $('studioModels').prepend(b)
                else $(i < 2 + subjects.length ? 'studioModels' : 'forms').append(b)
            }
        } else if (name === 'camera') {
            html('contents', cameraSettings('left'))
            cameraEvents('left')
        } else {
            html(
                'contents',
                '<div id="setTiles" class="tiles"><div class="kicker">Walk-in studios</div><p class="hint">The whole room is in the photo. The first lamp is its sun.</p>' +
                    setTiles(value => value.startsWith('place:')) +
                    '<div class="kicker">Sets with their own light</div><p class="hint">They light the photo.</p>' +
                    setTiles(value => value.startsWith('set:')) +
                    '<div class="kicker">Studios for your lights</div><p class="hint">The room around the equipment. The photo stays as it is.</p>' +
                    setTiles(value => !/^(set|place):/.test(value)) +
                    '</div><label class="check"><input id="roomAuto" type="checkbox">Studio by the size of the subject</label>' +
                    materialPanel() +
                    '<strong>Backdrop tint</strong>' +
                    tints(['#f1d5ae', '#ffffff', '#c3c6cc', '#797d86', '#262427', '#14333c'], rig.bg) +
                    range('exposure', 'Exposure', -3, 3, 0.1, ' EV', 'rig') +
                    range('ambient', 'Room fill', 0, 2, 0.01, '%', 'rig') +
                    range('bounce', 'Floor bounce', 0, 1, 0.01, '%', 'rig') +
                    range('sheen', 'Reflection', 0, 1, 0.01, '%', 'rig') +
                    range('beam', 'Light bands', 0, 1, 0.01, '%', 'rig') +
                    range('tilt', 'Band tilt', -70, 70, 1, '°', 'rig') +
                    button('shade', rig.shadow ? 'Shadows on' : 'Shadows off', 'sun', 'full flat') +
                    '<div class="line"></div><div class="kicker">Subject size</div><strong>' +
                    units(box.x / d) +
                    ' × ' +
                    units(box.y / d) +
                    ' × ' +
                    units(box.z / d) +
                    '</strong><p class="hint">Width × height × depth. The rig scales with the longest axis.</p>' +
                    button('scale', 'Set size', 'ruler', 'full flat') +
                    '<div class="line"></div>' +
                    button('recipe', 'Save setup', 'download', 'full flat') +
                    button('openSetup', 'Load setup', 'folder-open', 'full') +
                    '<p class="hint">Stores the fixture positions, colors, sizes, backdrop and camera as JSON.</p>'
            )
            all('[data-stock]').forEach(
                b =>
                    (b.onclick = () => {
                        mark()
                        pickSurface(b.dataset.stock)
                        const y = $('contents').scrollTop
                        library('set')
                        $('contents').scrollTop = y
                    })
            )
            $('roomAuto').onchange = () => pickStudio($('roomAuto').checked ? 'auto' : studioNow())
            all('#setTiles button').forEach(b => (b.onclick = () => pickStudio(b.dataset.set)))
            markStudio()
            bindTints($('contents'), c => (rig.bg = c))
            $('shade').onclick = () => {
                rig.shadow = !rig.shadow
                dirty = true
                library('set')
            }
            $('scale').onclick = sizing
            $('openSetup').onclick = () => $('setupFile').click()
            $('recipe').onclick = () =>
                save(
                    new Blob(
                        [
                            JSON.stringify(
                                {
                                    stage,
                                    model: subjectTitle(),
                                    longAxisMeters: d,
                                    rig,
                                    camera: cam,
                                    rotationRadians: rot,
                                    finish: variant,
                                    shots,
                                },
                                null,
                                2
                            ),
                        ],
                        {type: 'application/json'}
                    ),
                    'studio.json'
                )
        }
        icons()
        syncRanges($('contents'))
        if (other) $('contents').scrollTop = 0
    }
    $('contents').addEventListener('scroll', renderTiles, {passive: true})
    // The compact strip and the library share one offscreen preview per rig.
    const strip = $('looks')
    function looks() {
        const top = recommended
        const order = new Set([
            ...(current >= SOURCES_AT && current < PLACES_AT ? ids.map((_, j) => SOURCES_AT + j) : []),
            ...(top[models[subject]?.id] || []),
            ...rigs.keys(),
        ])
        strip.replaceChildren()
        for (const i of order) {
            if (!listed(i)) continue
            const b = document.createElement('button'),
                pic = document.createElement('div')
            b.dataset.look = i
            b.classList.toggle('on', i === current)
            b.onclick = () => preset(i)
            pic.style.backgroundColor = rigs[i][1]
            b.append(pic, rigs[i][0])
            strip.append(b)
        }
        strip.scrollLeft = 0
        renderTiles()
    }
    strip.onscroll = renderTiles
    new ResizeObserver(renderTiles).observe(strip)
    const askedRooms = new Set()
    let scheduled = false
    function renderTiles() {
        if (scheduled || !group) return
        scheduled = true
        requestAnimationFrame(() => {
            scheduled = false
            if (!group) return
            if ($('motionEditor')?.open) return
            if (recording || preparing || spin || drag || performance.now() < interactiveUntil || $('dialog').open) {
                setTimeout(renderTiles, 180)
                return
            }
            const compact = (strip.clientWidth > 0 || strip.firstElementChild?.offsetWidth > 0) && (which !== 'lights' || lightTab)
            if (!compact && (which !== 'lights' || lightTab || !$('library').clientWidth)) return
            for (const b of all(compact ? '#looks button' : '[data-rig]')) {
                const i = +(compact ? b.dataset.look : b.dataset.rig)
                if (b.hidden) continue
                if (compact) {
                    const rect = b.getBoundingClientRect()
                    if (rect.left > innerWidth + 80 || rect.right < 0 || rect.top > innerHeight + 80 || rect.bottom < 0) continue
                } else if (b.getBoundingClientRect().top > $('contents').getBoundingClientRect().bottom + 50) continue
                const pic = b.firstElementChild
                if (preview.has(i)) {
                    if (compact && !pic.style.backgroundImage) pic.style.backgroundImage = 'url(' + preview.get(i).toDataURL() + ')'
                    else if (!compact && !pic.childNodes.length) pic.append(preview.get(i))
                    continue
                }
                const light = recipe(i)
                if (light.place) {
                    pic.style.background = `url(${placePicture(light.place)}) center/cover no-repeat`
                    continue
                }
                if (light.lamps[0].source) {
                    // a set is heavy to draw for its tile: its picture
                    pic.style.background = `url(${SETS}sources/${light.lamps[0].source}.webp) right center/200% auto no-repeat`
                    continue
                }
                if (!hasRoom(light.room)) {
                    // drawn once its environment is here; asked for once
                    if (!askedRooms.has(light.room)) loadRoom(light.room).then(renderTiles, console.error)
                    askedRooms.add(light.room)
                    continue
                }
                const c = document.createElement('canvas'),
                    spec = models[subject]
                const pose = {...shots[0].c}
                if (spec?.aspect === '16:9') pose.zoom *= 0.64
                if (spec?.aspect === '3:2') pose.zoom *= 0.76
                if (spec?.aspect === '4:5') pose.zoom *= 0.82
                capture(c, 206, 179, light, pose, 0)
                preview.set(i, c)
                if (compact) pic.style.backgroundImage = 'url(' + c.toDataURL() + ')'
                else pic.replaceChildren(c)
                draw()
                setTimeout(renderTiles, 45)
                return
            }
        })
    }
    $('modes').onclick = e => {
        if (e.target.dataset.mode) mode(e.target.dataset.mode)
    }
    $('rail').onclick = e => {
        const el = e.target.closest('button[data-panel]')
        if (el) {
            document.body.classList.remove('edit')
            library(which === el.dataset.panel ? '' : el.dataset.panel)
        }
    }
    $('collapse').onclick = () => library('')
    $('expand').onclick = () => mode(document.body.dataset.mode === 'set' ? 'shot' : 'set')
    $('name').onclick = $('project').onclick = () => library('models')
    $('room').onclick = () =>
        document.body.classList.contains('handset') ? touch.openLibrary('set') : library(which === 'set' ? '' : 'set')
    $('cameraRow').onclick = $('camTitle').onclick = () => showDevice(MAX)
    $('lens').onclick = () => library('camera')
    $('lock').onclick = () => {
        lock = !lock
        $('lock').classList.toggle('on', lock)
        html('lock', '<i data-lucide="' + (lock ? 'lock' : 'lock-open') + '"></i>')
        icons()
    }
    $('fit').onclick = () => (lock ? toast('Unlock the camera to reframe') : fit())
    $('highlight').onclick = () => placing(!place)
    $('aspect').onchange = e => {
        const full = own(models[subject]) && cam.zoom === 1 && cam.x === 0 && cam.y === 0
        reframe(cam, e.target.value)
        if (full) {
            frameSubject(cam)
            syncCamera()
        }
        dimensions()
        e.target.blur()
    }
    $('editSelected').onclick = () => showDevice(sel)
    $('closeInspector').onclick = () => document.body.classList.remove('edit')
    $('mobileLight').onclick = () => {
        library('')
        document.body.classList.toggle('edit')
    }
    $('spin').onclick = () => setSpin(!spin)
    $('reset').onclick = () => preset(current)
    function insertLight(index) {
        if (rig.lamps.length >= MAX) return toast('All eight lights are in use. Remove one to add another.')
        const [name, l] = fixtures[index]
        let angle = l.angle
        for (
            let i = 0;
            i < 8 && rig.lamps.some(q => Math.cos((q.angle - angle) * rad) > 0.962 && Math.abs(q.elevation - l.elevation) < 16);
            i++
        )
            angle += 41
        const label = name + ' ' + (rig.lamps.length + 1)
        rig.solo = -1
        rig.lamps.push({...l, angle: ((angle + 540) % 360) - 180, name: label})
        select(rig.lamps.length - 1)
        $('fixtures').scrollTop = $('fixtures').scrollHeight
        if (innerWidth <= 1050) library('')
        toast('Added ' + label + ' · ' + rig.lamps.length + ' of ' + MAX)
    }
    $('add').onclick = () => insertLight(0)
    $('new').onclick = () => {
        if (!group) return
        const i = shots.length
        if (i >= 16) return toast('The contact sheet holds 16 shots.')
        mark()
        autoShots = false
        shots = [...shots, saveState('Take ' + (i + 1))]
        all('#shots button').forEach(b => b.classList.remove('on'))
        selectedShot = i
        shotTile(shots[i], i)
        $('shots').lastChild.scrollIntoView({block: 'nearest', inline: 'nearest'})
        toast('Saved the camera, finish and lighting')
    }
    $('restore').onclick = () => restoreShot(selectedShot)
    async function loadSetup(file) {
        const ticket = ++roomTicket
        try {
            if (file.size > 1500000) throw Error('Check the setup file size')
            const config = JSON.parse(await file.text())
            const {parseSetup} = await import('./setup.js')
            const state = parseSetup(config, rigs)
            const same = config.model === subjectTitle()
            await Promise.all([...new Set([state.lighting.room, ...(same ? state.shots.map(s => s.lighting.room) : [])])].map(loadRoom))
            if (ticket !== roomTicket || loading || recording) return
            if (!same) {
                mark()
                state.variant = variant
                applyState(state)
                toast('Applied camera and lighting at the current subject size')
                return
            }
            if (['auto', 'Light box', 'Tabletop', 'Studio', 'Soundstage'].includes(config.stage)) stage = config.stage
            const k = config.longAxisMeters / d
            group.scale.multiplyScalar(k)
            box.multiplyScalar(k)
            center.multiplyScalar(k)
            d = config.longAxisMeters
            updateRoom()
            preview.clear()
            past.length = future.length = 0
            historyButtons()
            shots = state.shots
            selectedShot = 0
            html('shots', '')
            for (const [i, s] of shots.entries()) {
                if (!choices[s.variant]) s.variant = 0
                applyVariant(s.variant)
                shotTile(s, i)
            }
            if (!choices[state.variant]) state.variant = 0
            applyState(state)
            toast('Restored the setup and ' + shots.length + ' shots')
        } catch (e) {
            toast('Could not open this studio setup')
            console.error(e)
        }
    }
    $('setupFile').onchange = e => {
        if (e.target.files.length) loadSetup(e.target.files[0])
        e.target.value = ''
    }
    $('import').onclick = () => $('files').click()
    $('files').onchange = e => {
        if (e.target.files.length && !recording) load(-1, [...e.target.files])
        e.target.value = ''
    }
    window.ondragover = e => {
        e.preventDefault()
        $('drop').hidden = false
    }
    window.ondragleave = e => {
        if (!e.relatedTarget) $('drop').hidden = true
    }
    window.ondrop = e => {
        e.preventDefault()
        $('drop').hidden = true
        if (!recording && !$('dialog').open) {
            const fs = [...e.dataTransfer.files]
            if (fs.length === 1 && fs[0].name.endsWith('.json')) loadSetup(fs[0])
            else load(-1, fs)
        }
    }
    $('help').onclick = () =>
        document.body.classList.contains('handset')
            ? modal(
                  'Touch controls',
                  '<p><b>Move around</b><br>Drag to orbit, pinch to zoom or slide two fingers to pan. Turn on Pan for one-finger movement.</p>' +
                      '<p><b>Make room</b><br>Tap the active tab to hide its tray. Tap again to reopen it. Swipe up on a panel title to expand it, or down to shrink or close it.</p>' +
                      '<p><b>Light the shot</b><br>In Set, drag a light or the camera. Tap Edit for precise settings. In Shot, use Place highlight from More tools and tap a glossy surface.</p>' +
                      '<p><b>Capture</b><br>Choose Camera to frame the subject. Shots saves takes in this tab. Render exports your work. Your work is kept on this device. Sign in to open it on any device.</p>'
              )
            : modal(
                  APP_NAME,
                  '<p><b>Workspace</b><br>Press 1, 2 or 3 for Shot, Split or Set. Use G to toggle the composition grid, \\ to focus on the canvas and / to search. Drag a panel edge to resize it or double-click to reset its width.</p><p><b>Move the camera</b><br>Drag to orbit, scroll to zoom and hold Space while dragging to pan. Use H for Pan, O for Orbit and F to reset. Frame centers the model at the current angle and lens.</p><p><b>Fine adjustments</b><br>Drag a number beside a slider. Hold Shift for finer control, or click to type a value. Click the model name in the title bar for size and finish. Use [ and ] to change models, comma and period to change lighting.</p><p><b>Render</b><br>Use T for path tracing, R to render and Shift + R to repeat the last PNG settings.</p><p><b>Lighting</b><br>Choose the crosshair below the image and click a glossy surface to move the light.</p><p>Drag a labeled light or the camera in the set. Hold Shift to change height. Drag free space to inspect the rig.</p><p>Select Camera 01 to display its field of view. Pick a lens and enable automatic camera movement to keep framing constant. In Set, double-click a fixture for a close-up. Drag the background to orbit and use the reset arrow to return.</p><p>In the equipment inspector, choose a beam pattern and adjust beam angle, edge feather, offset and roll. Floor bounce in Studio tints the underside of the subject with reflected light.</p><p>Compare pins the current frame. Try another finish or rig and drag the divider. Render always uses the live view.</p><p>Save shot adds a take to the project. The project is kept on this device. Sign in to save projects, models and renders to your account and open them anywhere. Press Ctrl or Command + S to save.</p><a class="flat" target="_blank" href="' +
                      DOCS +
                      'lighting/index.html">Lighting studies ↗</a><a class="flat" target="_blank" href="' +
                      DOCS +
                      'review/index.html">Studio review ↗</a><a class="flat" target="_blank" href="' +
                      DOCS +
                      'assets/index.html">Asset register ↗</a><a class="flat" target="_blank" href="' +
                      DOCS +
                      'design/index.html">Design walkthrough ↗</a>'
              )
    $('cancel').onclick = closeModal
    $('render').onclick = () => openRender()
    $('repeatPNG').onclick = () => openRender({repeat: true})
    window.onkeydown = e => {
        if (!$('finderDialog').open && e.key === 'Escape') {
            placing(false)
            document.body.classList.remove('edit')
            if (innerWidth <= 1050 || document.body.classList.contains('handset')) library('')
        }
    }
    new ResizeObserver(dimensions).observe($('gate'))
    for (const surface of [canvas, $('studio')])
        surface.addEventListener('webglcontextlost', () => {
            toggleTrace(false)
            cloud?.keep()
            loading = true
            modal(
                'The graphics driver stopped',
                '<p>The browser took the graphics memory back, which happens on phones and with many open tabs. Your project is kept on this device: reload to go on.</p>' +
                    button('reloadStudio', 'Reload', 'rotate-ccw', 'primary')
            )
            $('reloadStudio').onclick = () => {
                location.reload()
            }
        })
    initWorkflow()
    desk = workspace({library, renderTiles, mark})
    touch = mobileStudio({library, showDevice, camera: () => cam, photoNav, mini, renderTiles, MAX})
    const params = new URLSearchParams(location.search)
    const view = params.get('view'),
        rigId = rigs.findIndex(([label]) => label === params.get('rig'))
    if (rigId >= 0) {
        current = rigId
        rig = recipe(rigId)
    }
    if (rigId >= SOURCES_AT && rigId < PLACES_AT) {
        lightTab = 3
        category = ''
    }
    if (rigId >= 20 && rigId <= 25) category = '20,21,22,23,24,25'
    mode(['set', 'split'].includes(view) ? view : 'shot')
    if (innerWidth <= 1050) library('')
    // What projects, the drive and the catalog (src/cloud) see of the studio
    function addModel(spec) {
        const known = models.findIndex(m => (spec.catalog ? m.catalog === spec.catalog : spec.drive && m.drive === spec.drive))
        if (known >= 0) return known
        let title = cleanName(spec.title, 'Model'),
            n = 2
        while (models.some(m => m.title === title)) title = cleanName(spec.title, 'Model').slice(0, 54) + ' (' + n++ + ')'
        models.push({
            id: spec.catalog ? 'catalog-' + spec.catalog : 'local-' + models.length,
            angle: 14,
            aspect: $('aspect').value,
            ...spec,
            title,
        })
        trayItem(models.at(-1), models.length - 1)
        return models.length - 1
    }
    function rigsChanged() {
        $('rigPick').replaceChildren(...[...rigs.keys()].filter(listed).map(i => new Option(rigs[i][0], i)))
        $('rigPick').value = current
        looks()
        if (which === 'lights' && !lightTab) lighting()
    }
    const studio = {
        toast,
        rigInfo,
        busy: () => loading || recording,
        subject: () => models[subject],
        // Everything a project keeps, as it is now; null while a model loads
        state() {
            if (!group || loading || version !== settledVersion) return null
            return structuredClone({
                size: d,
                stage,
                current: saveState('Current'),
                shots,
                selectedShot,
                motion: editsByModel.has(subject) ? writeProject(editsByModel.get(subject)) : (savedMotion.get(subject) ?? null),
            })
        },
        lighting: () => structuredClone(rig),
        picture(size = 480) {
            const c = document.createElement('canvas'),
                k = size / Math.max(canvas.width, canvas.height, 1)
            c.width = Math.max(1, Math.round(canvas.width * k))
            c.height = Math.max(1, Math.round(canvas.height * k))
            c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height)
            return new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.85))
        },
        addModel,
        sample: id => models.findIndex(m => m.id === id && !own(m)),
        show: i => chooseModel(i),
        // Opens a model with the shots, the camera and the lights of a project (src/cloud/project.ts read them)
        async open(i, state) {
            if (recording) return false
            await Promise.all([...new Set([state.current, ...state.shots].map(s => s.lighting.room))].map(id => loadRoom(id)))
            opening = state
            editsByModel.delete(i)
            if (state.motion) savedMotion.set(i, state.motion)
            else savedMotion.delete(i)
            try {
                return !!(await load(i))
            } finally {
                opening = null
            }
        },
        // The model as it first opens: nothing of an earlier visit
        async fresh(i) {
            sessions.delete(i)
            editsByModel.delete(i)
            savedMotion.delete(i)
            forget = true
            try {
                return !!(await load(i))
            } finally {
                forget = false
            }
        },
        addPreset(lighting, info) {
            const i = addRig(lighting, info)
            preview.delete(i)
            rigsChanged()
            return i
        },
        removePreset(i) {
            removeRig(i)
            rigsChanged()
        },
        usePreset(i) {
            mark()
            preset(i)
        },
        addRoom,
        setRoom: async id => {
            const token = ++roomTicket
            await loadRoom(id)
            if (token !== roomTicket) return
            mark()
            rig.room = id
            dirty = true
            if (which === 'lights' && lightTab === 2) lighting()
        },
        onExport,
    }
    let filmFirst = false // the first page asked for a film: the full studio, with Motion Studio open
    const {connect} = await import('./cloud/connect')
    cloud = connect(studio)
    // the logo leads to the first page, which offers the last project: the last change is written before the page goes
    document.addEventListener('click', async e => {
        const link = e.target.closest?.('#home, #easyLogo a')
        if (!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        try {
            await cloud.keep()
        } finally {
            location.assign(link.href)
        }
    })
    const resumed = !!resume && (await cloud.resume(resume))
    const goal = resumed
        ? null
        : params.get('quick') === '1'
          ? choice?.goal || (await import('./goals.js')).byGoal(params.get('goal'))
          : null
    const startModel = Math.max(
        0,
        models.findIndex(m => m.id === (params.get('model') || goal?.sample))
    )
    if (choice?.files) await load(-1, choice.files)
    if (!group) await load(startModel)
    if (group && params.get('preset') && !resumed) await cloud.applyPreset(params.get('preset'))
    const chosen = params.get('surface')
    if (chosen && (Object.hasOwn(swatches, chosen) || chosen === 'plain')) {
        pickSurface(chosen)
        if (group) {
            startShots()
            dimensions()
            draw()
        }
    }
    if (!group && startModel) await load(0)
    if (!group) throw Error('Cannot prepare a subject. Please reload the studio.')
    const alternate = rigs.findIndex(([label]) => label === params.get('compare'))
    if (alternate >= 0 && alternate !== current && view !== 'render') {
        dimensions()
        compare(true, false)
        preset(alternate)
    }
    if ((view === 'set' || view === 'split') && params.has('inspect')) {
        const subject = params.get('inspect')
        select(subject === 'camera' || subject === 'frame' ? MAX : 0)
        dimensions()
        draw()
        mini.draw()
        if (subject === 'camera' || subject === 'light') $('detail').click()
    }
    dimensions()
    draw()
    mini.draw()
    requestAnimationFrame(frame)
    useInventory(renderer) // the photo is there: now what may be newer than what is built in
    if (params.get('quick') !== '1') rememberScreen(false)
    if (params.get('quick') === '1' && goal?.film) {
        setScreen(false, {model: models[subject].id, view: 'motion'})
        document.documentElement.classList.remove('openingQuick')
        filmFirst = true
    } else if (params.get('quick') === '1') {
        const quickStyle = i => {
            const style = recipe(i)
            style.shadow = rig.shadow
            if (rig.surface === 'plain') Object.assign(style, {bg: rig.bg, surface: 'plain', textureAmount: 0})
            // a style that is white is the white of a shop, without paper
            else if (style.bg === '#ffffff') Object.assign(style, {surface: 'plain', textureAmount: 0, sheen: 0})
            return style
        }
        const {quickEditor} = await import('./quick.js')
        const {sizeOf: photoSize} = await import('./goals.js')
        const fileName = (...more) =>
            [subjectTitle(), ...more]
                .map(part => part.trim().replace(/[^\p{L}\p{N}.-]+/gu, '-'))
                .join('_')
                .slice(0, 170)
        let framings = {}
        quick = quickEditor({
            state: () => ({rig, cam, current, subject, models, loading, recording, choices, variant, rot, spin}),
            cloud,
            /** What opens this again: the link, or the sample that is there without one */
            asks() {
                const link = linkAsks()
                return Object.keys(link).length || own(models[subject]) ? link : {model: models[subject].id}
            },
            thumbnail,
            chooseModel,
            photoNav,
            mark,
            recipe,
            dimensions,
            toast,
            setSpin,
            recommended,
            applyGoal(g) {
                setSpin(false)
                rot = 0
                const match = models[subject].id === g.sample
                stage = g.stage
                preset(g.style)
                if (g.id === 'jewelry') rig.ambient = 0.46
                if (g.id === 'listing') Object.assign(rig, {surface: 'plain', textureAmount: 0, sheen: 0})
                cam = {...freshCamera(g.angle, g.elevation), lens: g.lens, aspect: g.aspect, goal: g.id}
                $('aspect').value = cam.aspect
                if (match && g.id !== 'spin' && g.id !== 'listing') {
                    const spec = models[subject]
                    Object.assign(cam, {
                        dist: spec.dist || 3.24,
                        zoom: spec.zoom || (subject === 1 ? 0.91 : 1),
                        x: spec.x || 0,
                        y: spec.y || (subject === 1 ? -0.06 : 0),
                    })
                } else frameSubject(cam, g.id === 'spin')
                updateRoom()
                syncWorkflow()
                refreshStrip()
                dimensions()
                dirty = changed = true
            },
            async saveVideo(progress, cancelled, look) {
                if (recording || loading || !group) return
                setSpin(false)
                rot = 0 // the film starts as the photo is framed, wherever the preview stopped
                recording = true
                const [width, height] = photoSize(cam.aspect, true)
                try {
                    const {exportFilm} = await import('./video.js')
                    const blob = await exportFilm({
                        canvas,
                        width,
                        height,
                        formats: ['mp4', 'webm'],
                        fallback: true,
                        fps: 30,
                        seconds: 6,
                        progress,
                        cancel: cancelled,
                        paint: t => draw(width, height, rig, cam, rot + (Math.PI * 2 * t) / 6, false),
                    })
                    if (cancelled()) return
                    if (!blob?.size) throw Error('The browser returned an empty video. Try again.')
                    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
                    save(blob, fileName(look, '360', width + 'x' + height) + '.' + ext)
                    toast('Video ready · 6 seconds · ' + ext.toUpperCase())
                } catch (e) {
                    toast(e.message || 'Unable to save this video.')
                } finally {
                    recording = false
                    changed = true
                    draw()
                }
            },
            begin() {
                if (live) toggleTrace(false)
                if (lock) $('lock').click()
                compare(false)
                placing(false)
                setSpin(false)
                mode('shot')
                library('')
                photoNav.switchTo(false)
            },
            advanced() {
                if (autoShots && shotEdited()) startShots() // they were made before the look was chosen
                dimensions()
                select(0)
                looks()
                if (!document.body.classList.contains('handset') && innerWidth > 1050) library('lights')
                dirty = changed = true
            },
            renderPreview(dest, index) {
                // The small cards use the same lighting and model as the full image.
                const c = {...cam}
                const ar = cam.aspect.split(':').map(Number)
                const ratio = ar[0] / ar[1]
                const width = Math.round(200 * Math.min(1, ratio)),
                    height = Math.round(200 / Math.max(1, ratio))
                capture(dest, width, height, quickStyle(index), c, rot)
                draw()
            },
            look(i) {
                const next = quickStyle(i)
                preset(i)
                Object.assign(rig, next)
                dirty = changed = true
            },
            repaint() {
                interact()
                dirty = changed = true
            },
            frame(aspect, angle) {
                // a format comes back framed as it was left, from the same angle
                const view = JSON.stringify([subject, cam.angle, cam.elevation, cam.lens])
                if (framings.view !== view) framings = {view}
                framings[cam.aspect] = {x: cam.x, y: cam.y, dist: cam.dist, zoom: cam.zoom}
                const before = !angle && aspect !== cam.aspect && framings[aspect]
                cam.aspect = $('aspect').value = aspect
                if (before) {
                    Object.assign(cam, before)
                    syncCamera()
                    return dimensions()
                }
                if (angle === 'front') Object.assign(cam, {angle: 0, elevation: 4})
                if (angle === 'side') Object.assign(cam, {angle: 40, elevation: 16})
                if (angle === 'above') Object.assign(cam, {angle: 0, elevation: 84})
                frameSubject(cam, cam.goal === 'spin')
                syncCamera()
                dimensions()
            },
            async download(clear, look) {
                if (recording || loading || !group) return
                recording = true
                try {
                    const [width, height] = photoSize(cam.aspect)
                    const step = done => toast('Saving the photo… ' + Math.round(done * 100) + '%')
                    const blob = await png(width, height, {clear: clear && !hasSet(), step})
                    save(blob, fileName(look, ...(clear && !hasSet() ? ['transparent'] : []), width + 'x' + height) + '.png')
                    toast('Photo ready · ' + width + ' × ' + height + ' px')
                } catch (e) {
                    console.error(e)
                    toast('Unable to save this photo. Please try again.')
                } finally {
                    recording = false
                    changed = true
                    draw()
                }
            },
        })
        quick.open(goal)
        dimensions()
        draw()
    }
    if (!quick) {
        // opened in the full studio: Quick edit is not loaded, so the way back is a new page with the same project
        const back = document.createElement('button')
        back.id = 'quickBack'
        back.title = 'Return to quick edit'
        back.setAttribute('aria-label', back.title)
        back.innerHTML = '<i data-lucide="wand-sparkles"></i>'
        back.onclick = async () => {
            await cloud.touch()
            setScreen(true)
            location.reload()
        }
        $('rail').prepend(back)
        icons()
    }
    cloud.start()
    async function openMotion(index) {
        const lightIndex = Number.isInteger(index) ? index : -1
        if (recording || loading || !group || quick?.active() || $('dialog').open) return
        const wasLive = live,
            wasSpin = spin
        setSpin(false)
        toggleTrace(false)
        recording = true
        const resting = group.position.clone()
        try {
            const {direct} = await import('./motion/director.js')
            const api = {
                root: group,
                renderer,
                scene,
                camera,
                setup,
                paint,
                prepare,
                loadRoom,
                d,
                center,
                choices,
                // the person's light and backdrop, not the ones the sample comes with: the film goes on with them
                ownLight: current !== (models[subject].preset ?? 0) || rig.surface === 'plain' || shotEdited(),
                save,
                canvas,
                // the shots the studio made itself have the light it began with: the film is of the photo as it is now
                takes: [
                    saveState('Current photo'),
                    ...structuredClone(autoShots ? shots.map(s => ({...s, lighting: rig, current, variant})) : shots),
                ],
                title: subjectTitle(),
                id: models[subject].id,
                lightIndex,
                project: editsByModel.get(subject),
                saved: savedMotion.get(subject),
                remember: p => {
                    savedMotion.delete(subject)
                    editsByModel.set(subject, p)
                },
            }
            await direct(api, lightIndex >= 0 ? 'source' : params.get('template') || (rig.lamps[0]?.source ? 'source' : null))
        } catch (e) {
            console.error(e)
            toast('Motion Studio · ' + e.message)
        } finally {
            recording = false
            group.position.copy(resting)
            group.rotation.y = rot
            camera.up.set(0, 1, 0)
            applyVariant(variant)
            prepare(group)
            changed = dirty = true
            dimensions()
            draw()
            setSpin(wasSpin)
            if (wasLive) toggleTrace(true)
            renderTiles()
        }
    }
    $('motionStudio').disabled = false
    $('motionStudio').onclick = openMotion
    window.addEventListener('outside-ready', () => (dirty = true))
    if ((view === 'motion' || filmFirst) && !quick?.active()) openMotion()
    if (params.get('trace') === '1' && view !== 'motion') toggleTrace(true)
    if (['render', 'trace', 'film'].includes(view)) openRender({first: view})
    /** `first`: the output the link asks for (`view=render|film|trace`). */
    function openRender(o) {
        if (!group || loading || recording || $('dialog').open) return
        interruptTrace()
        setSpin(false)
        renderDialog(
            {
                renderer,
                scene,
                camera,
                root,
                rawRoom,
                placeNow,
                exportMap,
                canvas,
                draw,
                png,
                hasSet: hasSet(),
                capture,
                // for a picture of the scene as it is now: in a walk-in studio the camera stays in the room, as `setup` keeps it
                placeCamera: (c, ar) => {
                    const target = placeCamera(c, ar)
                    placeNow()?.keepCamera(camera, center)
                    return target
                },
                rig,
                cam,
                rot,
                d,
                center,
                ratio,
                title: subjectTitle(),
                shot: shots[selectedShot].title,
                lighting: rigs[current][0],
                recording(on) {
                    recording = on
                },
                closed() {
                    changed = dirty = true
                    draw()
                },
            },
            {live, ...o}
        )
    }
}
export const startStudio = o =>
    start(o).catch(e => {
        document.documentElement.classList.remove('openingQuick')
        console.error(e)
        $('load').hidden = false
        $('load').textContent = 'Studio unavailable. ' + e.message
    })
