import {$, all, button, closeModal, html, icons, modal, nextFrame, save, toast} from './page.js'
import {encoder, exportFilm, recordedType} from './video.js'

const STILL = 0,
    TURNTABLE = 1,
    MAP = 2
const videoType = window.VideoEncoder ? 'video/mp4' : recordedType()
const isMP4 = !!videoType?.includes('mp4')

// What the person chose last, for as long as the page is open: the output, the settings of each, and those of the last PNG.
let lastKind = STILL,
    lastPNG
const preferences = []

/**
 * The Render dialog: a still, a turntable or the environment as a map, in real time or path traced.
 *
 * `photo` is the picture as it is now (nothing changes it while the dialog is open) and what draws it: see openRender() in
 * app.js. `repeat` renders the last PNG again with its settings; `first` is the output a link asks for (`render`, `film` or
 * `trace`); `live` is whether the view is path traced now.
 */
export function renderDialog(photo, {repeat = false, first = '', live = false} = {}) {
    if (repeat && !lastPNG) return
    const {canvas, draw, capture, rig, cam, rot, ratio} = photo
    $('dialog').classList.add('output')
    modal(
        'Render',
        `<div id="monitor"><div class="row"><b id="subjectCaption"></b><span>${cam.lens} mm &nbsp; / &nbsp; ${cam.aspect}</span></div>
        <div id="matte"><canvas id="proof"></canvas></div>
        <div id="transport"><button id="play" title="Preview movement">▶</button><small id="clock"></small><input title="Scrub motion" type="range" id="scrub" min="0" max="1000" value="0"></div>
        <div id="frames"></div></div>
        <div id="delivery"><div class="switch" id="kinds"><button class="on">Still</button><button>Turntable</button><button>Environment</button></div>
        <div id="options"></div><p id="info"></p><div id="job" hidden><progress style="width:100%" value="0" max="1"></progress></div>${button('go', 'Render PNG', 'download', 'primary')}</div>`
    )
    $('subjectCaption').textContent = photo.title + '   /   ' + photo.shot
    const proof = $('proof'),
        progress = $('job').firstChild
    let kind = -1,
        traced = false, // with the path tracer
        orbit = false, // the turntable: the camera turns, not the subject
        busy = false, // exporting
        closed = false
    let playing = false,
        phase = 0, // of the turn, 0 to 1
        raf = 0,
        lastTick = 0
    // a path trace or a row of frames that is not the latest one stops
    let traceTicket = 0,
        framesTicket = 0

    /** The size in pixels of a picture whose shorter side is `size`: even numbers, which the video encoders ask for. */
    const sizeOf = size => [2 * Math.round((size * Math.min(ratio, 1)) / 2), 2 * Math.round(size / Math.max(ratio, 1) / 2)]
    /** The camera and the rotation of the subject at a phase of the turn. */
    const poseAt = t => (orbit ? [{...cam, angle: cam.angle + t * 360}, rot] : [cam, rot + t * Math.PI * 2])
    const copyToProof = () => proof.getContext('2d').drawImage(canvas, 0, 0, proof.width, proof.height)

    function settings() {
        const values = {path: traced, orbit}
        for (const item of all('#options select')) values[item.id] = item.value
        return values
    }
    function remember() {
        if (kind < 0 || repeat) return
        lastKind = kind
        preferences[kind] = settings()
    }

    // ---- the preview ----

    function show(t) {
        const {clientWidth, clientHeight} = $('matte')
        const limit = Math.min(1.9, window.devicePixelRatio || 1),
            maxX = Math.min(1600, Math.max(120, clientWidth * limit)),
            maxY = Math.min(1400, Math.max(120, clientHeight * limit))
        const y = Math.round(Math.min(maxY, maxX / ratio)),
            x = Math.round(y * ratio)
        if (!busy) {
            const k = playing ? 1 : Math.min(2, Math.sqrt(3000000 / (x * y)))
            capture(proof, Math.round(x * k), Math.round(y * k), rig, ...poseAt(t))
        }
        if (kind !== TURNTABLE) return
        const seconds = +$('duration').value
        $('clock').textContent = (seconds * t).toFixed(1) + ' / ' + seconds + ' s'
        $('scrub').value = Math.round(t * 1000)
        const at = Math.min(6, Math.floor(t * 7))
        for (const [i, b] of [...$('frames').children].entries()) b.classList.toggle('on', i === at)
    }
    function play(on) {
        playing = on
        $('play').textContent = on ? 'Ⅱ' : '▶'
        lastTick = performance.now()
        cancelAnimationFrame(raf)
        function advance(time) {
            if (closed || !playing || busy) return
            phase = (phase + (time - lastTick) / (1000 * +$('duration').value)) % 1
            lastTick = time
            show(phase)
            raf = requestAnimationFrame(advance)
        }
        if (on) raf = requestAnimationFrame(advance)
    }
    function scrub(t) {
        play(false)
        phase = t
        show(t)
    }
    /** The row of seven frames under the turntable. */
    async function drawFrames() {
        const ticket = ++framesTicket
        $('frames').replaceChildren()
        for (let i = 0; i < 7; i++) {
            await nextFrame()
            if (ticket !== framesTicket || closed || busy || kind !== TURNTABLE) return
            const b = document.createElement('button'),
                picture = document.createElement('canvas')
            b.append(picture)
            b.title = Math.round((i / 7) * 360) + '°'
            b.onclick = () => scrub(i / 7)
            b.classList.toggle('on', !i)
            capture(picture, Math.round(141 * ratio), 141, rig, ...poseAt(i / 7))
            $('frames').append(b)
        }
    }
    $('play').onclick = () => play(!playing)
    $('scrub').oninput = e => scrub(+e.target.value / 1000)

    // ---- path tracing ----

    /** What trace.js takes of the photo, drawn once so its scene is up to date. */
    function sceneToTrace(x, y) {
        const pose = t => {
            const [c, r] = poseAt(t)
            draw(320, Math.round(320 / ratio), rig, c, r, false)
            photo.placeCamera(c, x / y)
        }
        pose(0)
        const {scene, camera, renderer, root, rawRoom, placeNow, d} = photo
        return {scene, camera, renderer, root, rawRoom, d, rig, place: placeNow(), pose, denoise: +$('denoise').value}
    }
    async function traceStill(x, y, samples) {
        const ticket = ++traceTicket
        const stale = () => closed || traceTicket !== ticket
        $('traceState').textContent = 'Preparing scene…'
        const {trace} = await import('./trace.js')
        if (stale()) return
        const input = sceneToTrace(x, y)
        $('traceState').textContent = 'Compiling on GPU…'
        $('job').hidden = false
        progress.value = 0
        await trace(input, x, y, samples, +$('bounces').value, stale, (n, _frame, drawn) => {
            if (stale()) return
            if (proof.width !== x || proof.height !== y) Object.assign(proof, {width: x, height: y})
            if (drawn) copyToProof()
            $('traceState').textContent = `${n} / ${samples} spp  ·  ${x} × ${y}`
            progress.value = n / samples
        })
        if (!stale()) $('job').hidden = true
    }

    function setEngine(on) {
        traced = on
        const ticket = ++traceTicket
        $('job').hidden = true
        $('tracing').hidden = !on
        if ($('backdrop')) $('backdrop').disabled = on
        all('#engines button').forEach((b, i) => {
            b.classList.toggle('on', !!i === on)
            b.setAttribute('aria-pressed', !!i === on)
        })
        if (kind === TURNTABLE) {
            const supported = on ? !!window.VideoEncoder : !!videoType
            $('go').disabled = !supported
            $('go').textContent = on ? 'Trace turntable' : 'Render turntable'
            $('format').textContent = on ? 'WebM · VP9' : isMP4 ? 'MP4' : 'WebM'
            $('info').textContent = !supported
                ? 'Video encoder unavailable in this browser.'
                : on
                  ? 'Playback uses the real-time preview. Export traces each frame at the chosen frame rate. Close to cancel.'
                  : 'One revolution, drawn in real-time quality. Keep this tab active.'
            return
        }
        $('go').disabled = false
        $('go').textContent = on ? 'Trace PNG' : 'Render PNG'
        $('info').textContent = on
            ? 'GPU preview · 32 samples. Still images use the sample count above. Beam patterns are traced. Custom glass uses a physical approximation.'
            : 'Real-time WebGL with the current lens, light patterns and sweep.'
        if (!on) return show(0)
        traceStill(...sizeOf(480), 32).catch(e => {
            if (closed || traceTicket !== ticket + 1) return
            console.error(e)
            $('job').hidden = true
            $('go').disabled = true
            $('traceState').textContent = 'Trace unavailable · ' + e.message
            $('info').textContent = 'Switch to Real-time to use the WebGL renderer.'
        })
    }

    // ---- the options of each output ----

    const select = (id, label, options, chosen) =>
        `<label class="row">${label}<select id="${id}">${options
            .map(([value, text = value]) => `<option value="${value}" ${value === chosen ? 'selected' : ''}>${text}</option>`)
            .join('')}</select></label>`
    const numbers = (...list) => list.map(n => [n])

    function setKind(next) {
        if (next === kind) return
        remember()
        const chosen = repeat ? lastPNG : preferences[next]
        kind = next
        traceTicket++
        framesTicket++
        traced = orbit = false
        play(false)
        phase = 0
        $('delivery').scrollTop = 0
        $('job').hidden = true
        $('transport').hidden = $('frames').hidden = kind !== TURNTABLE
        all('#kinds button').forEach((b, i) => b.classList.toggle('on', i === kind))
        const noVideo = kind === TURNTABLE && !videoType
        $('go').disabled = noVideo
        $('go').textContent = ['Render PNG', 'Render turntable', 'Export EXR'][kind]
        $('info').textContent = noVideo
            ? 'Video recording is unavailable in this browser.'
            : [
                  'The PNG uses the current lens, crop, lighting and backdrop.',
                  'One revolution, drawn frame by frame. Keep this tab active.',
                  'Preview shows the lit subject. The 2:1 linear EXR includes the room and panels at the subject center. It excludes the backdrop, subject, local shadows and exposure.',
              ][kind]
        const sizes = kind === TURNTABLE ? [480, 720, 1080] : [1024, 2048, 4096]
        const resolutions = sizes.map(size => [size, (kind === MAP ? [size, size / 2] : sizeOf(size)).join(' × ')])
        const engine = `<h2>Renderer</h2><div id="engines" class="switch"><button class="on" aria-pressed="true">Real-time</button><button aria-pressed="false">Path tracer</button></div>
            <div hidden id="tracing">${kind === TURNTABLE ? select('fps', 'Frame rate', numbers(12, 24, 30), 24) : ''}
            ${kind === TURNTABLE ? select('samples', 'Samples', numbers(2, 4, 8, 16, 32, 64), 8) : select('samples', 'Samples', numbers(8, 32, 128, 512), 128)}
            ${select('bounces', 'Bounces', numbers(2, 5, 8, 12), 5)}
            ${select(
                'denoise',
                'Denoise',
                [
                    ['0', 'Off'],
                    ['.58', 'Light'],
                    ['.9', 'Balanced'],
                ],
                '.9'
            )}<small id="traceState" role="status"></small></div>`
        const motion = `<h2>Motion</h2><div id="motion" class="switch"><button class="on"><i data-lucide="rotate-3d"></i>Spin subject</button><button><i data-lucide="orbit"></i>Orbit camera</button></div>
            ${select(
                'duration',
                'Duration',
                [4, 8, 12].map(s => [s, s + ' seconds']),
                8
            )}<div class="row">Rotation<span>360°</span></div><div class="line"></div>`
        html(
            'options',
            `${kind === MAP ? '' : engine}${kind === TURNTABLE ? motion : ''}
            <h2>Output</h2>${select('res', 'Resolution', resolutions, sizes[1])}
            ${
                kind === STILL && !photo.hasSet
                    ? select(
                          'backdrop',
                          'Backdrop',
                          [
                              ['photo', 'As in the photo'],
                              ['clear', 'None · transparent'],
                          ],
                          'photo'
                      )
                    : kind === STILL
                      ? '<p class="hint">A photo in a set keeps its backdrop.</p>'
                      : ''
            }
            <div class="row">Format<span id="format">${['PNG', isMP4 ? 'MP4' : 'WebM', 'EXR'][kind]}</span></div>
            <div class="row">${kind === MAP ? 'Projection<span>Equirectangular' : 'Color<span>sRGB'}</span></div>`
        )
        if (kind !== MAP) {
            all('#engines button').forEach((b, i) => (b.onclick = () => setEngine(i === 1)))
            $('bounces').onchange = $('denoise').onchange = () => setEngine(true)
        }
        if (kind === TURNTABLE) {
            icons()
            $('duration').onchange = () => scrub(0)
            all('#motion button').forEach((b, i) => (b.onclick = () => setOrbit(!!i)))
            drawFrames()
        }
        for (const item of all('#options select')) if (chosen?.[item.id] !== undefined) item.value = chosen[item.id]
        if (kind === TURNTABLE && chosen?.orbit) setOrbit(true)
        if (kind !== MAP && chosen?.path && !repeat) setEngine(true)
        else {
            show(0)
            if (repeat) traced = chosen.path
        }
    }
    function setOrbit(on) {
        orbit = on
        all('#motion button').forEach((b, i) => b.classList.toggle('on', !!i === on))
        scrub(0)
        drawFrames()
    }

    // ---- export ----

    /** Each gives the file, or nothing when the dialog was closed meanwhile. */
    async function still(x, y) {
        if (!traced) {
            $('job').hidden = false
            return photo.png(x, y, {clear: $('backdrop')?.value === 'clear', step: done => (progress.value = done), stale: () => closed})
        }
        await traceStill(x, y, +$('samples').value)
        return closed ? null : new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    }
    function map(size) {
        draw(undefined, undefined, rig, cam, rot, false)
        return photo.exportMap(rig, photo.d, photo.center, size)
    }
    async function tracedFilm(x, y) {
        const {trace} = await import('./trace.js')
        if (closed) return null
        const fps = +$('fps').value,
            seconds = +$('duration').value,
            frames = fps * seconds
        $('job').hidden = false
        $('traceState').textContent = 'Building scene…'
        const input = sceneToTrace(x, y)
        const movie = await encoder(canvas, {format: 'webm', width: x, height: y, fps})
        Object.assign(proof, {width: x, height: y})
        try {
            await trace(
                {...input, frames, orbit, onFrame: movie.add},
                x,
                y,
                +$('samples').value,
                +$('bounces').value,
                () => closed,
                (n, frame, drawn) => {
                    if (!drawn) return
                    copyToProof()
                    $('traceState').textContent = `Frame ${frame + 1} / ${frames}  ·  ${n} spp`
                    progress.value = (frame + 1) / frames
                    $('scrub').value = Math.round((frame * 1000) / frames)
                    $('clock').textContent = (frame / fps).toFixed(2) + ' / ' + seconds + ' s'
                }
            )
            return closed ? null : await movie.finish()
        } finally {
            movie.close()
        }
    }
    function recordedFilm(x, y) {
        const seconds = +$('duration').value
        $('job').hidden = false
        return exportFilm({
            canvas,
            width: x,
            height: y,
            formats: ['mp4', 'webm'],
            fallback: true,
            fps: 30,
            seconds,
            cancel: () => closed,
            progress: done => (progress.value = done),
            paint(t) {
                draw(x, y, rig, ...poseAt(t / seconds), false)
                copyToProof()
                show(t / seconds)
            },
        })
    }
    async function render() {
        const size = +$('res').value,
            [x, y] = sizeOf(size)
        play(false)
        framesTicket++
        photo.recording((busy = true))
        all('#dialogBody button,#dialogBody select').forEach(control => (control.disabled = true))
        $('go').textContent = 'Rendering…'
        const clear = kind === STILL && !traced && $('backdrop')?.value === 'clear'
        const file = [photo.title, photo.shot, photo.lighting, ...(clear ? ['transparent'] : []), x + 'x' + y]
            .map(part => part.trim().replace(/[^\p{L}\p{N}.-]+/gu, '-'))
            .join('_')
            .slice(0, 170)
        try {
            if (!document.hidden) await nextFrame()
            const [blob, ext] =
                kind === STILL
                    ? [await still(x, y), 'png']
                    : kind === MAP
                      ? [map(size), 'exr']
                      : traced
                        ? [await tracedFilm(x, y), 'webm']
                        : [await recordedFilm(x, y)]
            if (closed || !blob) return
            save(blob, file + '.' + (ext ?? (blob.type.includes('mp4') ? 'mp4' : 'webm')))
            if (kind === STILL) {
                lastPNG = settings()
                $('repeatPNG').hidden = false
                $('repeatPNG').title = `Repeat ${traced ? 'traced' : 'real-time'} PNG · ${size} px (Shift + R)`
            }
            finish()
            closeModal()
            toast('Export ready')
        } catch (e) {
            console.error(e)
            finish()
            closeModal()
            toast(e.message)
        } finally {
            photo.recording((busy = false))
            photo.closed()
        }
    }

    const observer = new ResizeObserver(() => {
        if (!closed && !busy && !playing && !traced) show(phase)
    })
    /** Once: when the export is done, or the person closes the dialog. */
    function finish() {
        remember()
        $('dialog').onclose = null
        closed = true
        cancelAnimationFrame(raf)
        observer.disconnect()
        $('dialog').classList.remove('output')
        if (!busy) photo.closed()
    }
    $('dialog').onclose = () => {
        // the event comes late: it can be of the dialog before this one, which an export closed
        if (!$('dialog').open) finish()
    }
    $('go').onclick = render
    all('#kinds button').forEach((b, i) => (b.onclick = () => setKind(i)))
    setKind(repeat || first === 'trace' ? STILL : first ? TURNTABLE : live ? STILL : lastKind)
    observer.observe($('matte'))
    if (!repeat && !traced && (first === 'trace' || first === 'film' || live)) setEngine(true)
    if (repeat) {
        $('options').hidden = $('kinds').hidden = true
        $('info').textContent = 'Repeating the previous PNG settings. Close to cancel.'
        render()
    }
}
