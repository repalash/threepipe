import {sources} from '../sources.js'
import {
    build,
    clip,
    formats,
    joins,
    length,
    limit,
    locate,
    moves,
    titleOf,
    ratio,
    readProject,
    speed,
    templates,
    watchMoves,
    writeProject,
} from './sequence.js'
import {renderEngine} from './renderer.js'
import {exportFilm} from '../video.js'
import {listed, recipe, rigs} from '../recipes.js'

const glyph = id => '<i data-lucide="' + id + '"></i>'
const btn = (id, icon, label, txt = '') =>
    '<button id="mo' +
    id +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    glyph(icon) +
    (txt ? '<span>' + txt + '</span>' : '') +
    '</button>'
const select = (id, label) => '<select id="mo' + id + '" title="' + label + '" aria-label="' + label + '"></select>'
const icons = () => window.lucide.createIcons()
const marks = {
    push: 'zoom-in',
    pull: 'zoom-out',
    arc: 'rotate-cw',
    reverse: 'rotate-ccw',
    rise: 'move-up',
    over: 'scan',
    truck: 'move-horizontal',
    roll: 'rotate-3d',
    macro: 'scan-search',
    zoom: 'focus',
    turn: 'orbit',
    rock: 'axis-3d',
    float: 'box',
    land: 'arrow-down-to-line',
    sweep: 'sun',
    reveal: 'eclipse',
    rim: 'sunrise',
    glow: 'thermometer',
    finish: 'swatch-book',
    still: 'camera',
    dial: 'clock-3',
    crown: 'watch',
    colors: 'palette',
    hero: 'sparkles',
    open: 'aperture',
}
const pad = n => String(n).padStart(2, '0')
const clock = t => pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60)) + '.' + (Math.floor(t * 10) % 10)
const shell = `
 <div class="moTop">
  ${btn('Back', 'chevron-left', 'Return to Photo', 'Photo')}<b>Motion Studio</b>
  ${select('New', 'Start with a template')}${btn('Undo', 'undo-2', 'Undo')}${btn('Redo', 'redo-2', 'Redo')}
  <div class="moSpace"></div>
  ${select('Ratio', 'Aspect ratio')}${btn('File', 'folder-open', 'Motion project')}${btn('Export', 'download', 'Export video', 'Export video')}
 </div>
 <div class="moLib"><div class="moRow"><b>Motion presets</b><div class="moSpace"></div>${btn('Done', 'x', 'Close presets')}</div><div id="moMoves"></div></div>
 <div class="moMiddle">
   <div class="moRow moBar">${btn('Browse', 'layout-grid', 'Motion presets', 'Moves')}<span id="moSubject"></span><div class="moSpace"></div><span id="moMeta"></span>${btn('Edit', 'sliders-horizontal', 'Edit shot', 'Edit')}</div>
   <div id="moStage"><canvas id="motionPreview" aria-label="Film preview. Drag to reframe."></canvas></div>
   <div class="moTransport">
    <input type="range" step="0.001" min="0" id="moScrub" aria-label="Playhead">
    <div class="moRow"><span id="moNow"></span><span id="moTotal"></span><div class="moSpace"></div>
    <div class="moRow moCenter">${btn('Prev', 'skip-back', 'Previous shot')}${btn('Play', 'play', 'Play or pause (Space)')}${btn('Next', 'skip-forward', 'Next shot')}</div>
    ${btn('Loop', 'repeat', 'Loop playback')}${btn('Expand', 'maximize', 'Toggle large preview')}</div>
   </div>
 </div>
 <div class="moPanel">
   <div class="moRow"><b id="moInfo"></b><div class="moSpace"></div>${btn('DoneEdit', 'x', 'Close inspector')}</div>
   <div class="moTabs"><button>Shot</button><button>Frame</button><button>Text</button></div>
   <div id="moControls"></div>
 </div>
 <div class="moTimeline">
   <div class="moRow"><b>Storyboard</b><small id="moCount"></small><div class="moSpace"></div>
    ${btn('Left', 'arrow-left', 'Move earlier')}${btn('Right', 'arrow-right', 'Move later')}${btn('Copy', 'copy', 'Duplicate shot')}${btn('Delete', 'trash-2', 'Remove shot')}${btn('Add', 'plus', 'Add shot', 'Add shot')}</div>
   <div id="moStrip"></div>
 </div>
 <div id="moOverlay" hidden><div id="moCard">
   <div class="moRow"><b id="moHeading"></b><div class="moSpace"></div>${btn('Close', 'x', 'Close')}</div>
   <div id="moBody"></div>
 </div></div>
 <div id="moNote" role="status" hidden></div>`
function options(element, list, val) {
    element.replaceChildren(...list.map(([key, label]) => new Option(label, key)))
    element.value = val
}
const values = list => list.map(v => [v, v])
export async function direct(api, kind) {
    api.moves = [...(api.id === 'watch' ? watchMoves : []), ...moves.filter(([id]) => id !== 'finish' || api.choices.length > 1)]
    /** The environments of the clips: of their photos, and of the presets that light them. */
    const loadRooms = clips =>
        Promise.all([...new Set(clips.flatMap(c => [c.take.lighting.room, ...(c.rig < 0 ? [] : [recipe(c.rig).room])]))].map(api.loadRoom))
    let unread
    if (!api.project && api.saved)
        try {
            api.project = readProject({...api.saved, subject: api.id, model: api.title}, api)
        } catch (e) {
            unread = e
            api.project = null
            console.error(e)
        }
    // the film stays as it is when an environment does not load: it is lit by the studio's own until it does
    const noRoom =
        api.project &&
        (await loadRooms(api.project.clips).then(
            () => false,
            () => true
        ))
    let p = api.project || build(api, kind),
        time = 0,
        idx = 0,
        tab = 0,
        key = 0,
        playing = false,
        loop = true,
        raf,
        timer,
        thumbTimer,
        notice,
        drag,
        previous,
        closed = false,
        encoding = false,
        cancelled = false,
        url
    const engine = renderEngine(api),
        undo = [],
        redo = []
    if (api.lightIndex >= 0 && api.project) {
        undo.push({p: api.project, idx: 0, time: 0})
        const shot = build(api, 'source').clips[0]
        p = structuredClone(api.project)
        if (p.clips.length < 16) {
            idx = p.clips.length
            time = length(p)
            p.clips.push(shot)
        } else throw Error('Storyboard full. Remove a shot to add the light animation.')
    }
    const box = document.createElement('dialog')
    box.id = 'motionEditor'
    box.setAttribute('aria-label', 'Motion Studio')
    box.innerHTML = shell
    const $ = id => box.querySelector('#mo' + id),
        action = (id, fn) => ($(id).onclick = fn)
    const panel = $('Controls'),
        preview = box.querySelector('#motionPreview'),
        strip = $('Strip'),
        scrub = $('Scrub')
    const current = () => p.clips[idx],
        start = (i = idx) => p.clips.slice(0, i).reduce((t, c) => t + c.seconds, 0)
    const file = api.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-motion'
    const small = () => matchMedia('(max-width: 940px)').matches
    const drawer = value => (box.dataset.drawer = value)
    const note = msg => {
        clearTimeout(notice)
        $('Note').hidden = false
        $('Note').textContent = msg
        notice = setTimeout(() => ($('Note').hidden = true), 3200)
    }
    const snapshot = () => structuredClone({p, idx, time})
    function remember(field) {
        const now = performance.now()
        if (!field || field !== previous?.field || now - previous.at > 650) {
            undo.push(snapshot())
            if (undo.length > 32) undo.shift()
        }
        previous = {field, at: now}
        redo.length = 0
        history()
    }
    function history() {
        $('Undo').disabled = !undo.length
        $('Redo').disabled = !redo.length
    }
    function restore(src, dest) {
        if (!src.length) return
        pause()
        previous = null
        dest.push(snapshot())
        ;({p, idx, time} = src.pop())
        refresh()
        history()
    }
    function pause() {
        if (!playing) return
        playing = false
        cancelAnimationFrame(raf)
        $('Play').innerHTML = glyph('play')
        icons()
        show()
        thumbs()
    }
    function play() {
        if (playing) return pause()
        clearTimeout(thumbTimer)
        clearTimeout(timer)
        drawer('')
        playing = true
        $('Play').innerHTML = glyph('pause')
        icons()
        if (time >= length(p) - 0.001) time = 0
        else if (time === settled()) time = start() // from a chosen shot: with its transition
        const zero = performance.now() - time * 1000
        function tick() {
            let t = (performance.now() - zero) / 1000
            if (t >= length(p)) {
                if (!loop) {
                    seek(length(p))
                    pause()
                    return
                }
                t %= length(p)
            }
            seek(t)
            raf = requestAnimationFrame(tick)
        }
        tick()
    }
    function fit() {
        const ar = ratio(p.format),
            w = Math.min($('Stage').clientWidth, $('Stage').clientHeight * ar)
        preview.style.width = w + 'px'
        preview.style.height = w / ar + 'px'
    }
    function show() {
        if (encoding || closed) return
        const ar = ratio(p.format),
            size = playing
                ? 720
                : Math.min(1536, Math.max(900, Math.round(Math.max(preview.clientWidth, preview.clientHeight) * devicePixelRatio)))
        const w = Math.round(size * Math.min(1, ar)),
            h = Math.round(size / Math.max(1, ar))
        if (preview.width !== w || preview.height !== h) {
            preview.width = w
            preview.height = h
        }
        if (!playing && tab === 1 && Math.abs(time - start()) < 0.0001) engine.draw(preview, current(), 0, time, false)
        else engine.paint(preview, p, time, playing)
        $('Now').textContent = clock(time)
        $('Total').textContent = '/ ' + clock(length(p))
        scrub.max = length(p)
        scrub.value = time
        scrub.style.setProperty('--pos', (100 * time) / length(p) + '%')
        strip.children[idx]?.style.setProperty('--progress', 100 * locate(p, time).u + '%')
    }
    function seek(t, force = false) {
        time = limit(t, 0, length(p))
        const next = locate(p, time).i
        if (next !== idx || force) {
            idx = next
            previous = null
            key = 0
            highlight()
            inspect()
        }
        show()
    }
    function jump(i) {
        pause()
        seek(settled(limit(i, 0, p.clips.length - 1)), true)
    }
    function highlight() {
        const c = current()
        $('Info').textContent = pad(idx + 1) + '   /   ' + titleOf(c)
        $('Meta').textContent = 'Shot ' + pad(idx + 1) + '   /   ' + pad(p.clips.length)
        $('Left').disabled = idx === 0
        $('Right').disabled = idx === p.clips.length - 1
        $('Delete').disabled = p.clips.length === 1
        $('Copy').disabled = $('Add').disabled = p.clips.length >= 16
        for (const el of $('Moves').querySelectorAll('button')) el.classList.toggle('on', el.dataset.move === c.move)
        for (const [i, b] of [...strip.children].entries()) {
            b.classList.toggle('on', i === idx)
            b.style.setProperty('--progress', i < idx ? '100%' : '0%')
        }
        const b = strip.children[idx]
        if (strip.scrollHeight > strip.clientHeight) {
            if (b.offsetTop < strip.scrollTop) strip.scrollTop = b.offsetTop
            if (b.offsetTop + b.offsetHeight > strip.scrollTop + strip.clientHeight)
                strip.scrollTop = b.offsetTop + b.offsetHeight - strip.clientHeight
        }
        if (b.offsetLeft < strip.scrollLeft) strip.scrollLeft = b.offsetLeft
        if (b.offsetLeft + b.offsetWidth > strip.scrollLeft + strip.clientWidth)
            strip.scrollLeft = b.offsetLeft + b.offsetWidth - strip.clientWidth
    }
    function thumbs() {
        clearTimeout(thumbTimer)
        thumbTimer = setTimeout(() => {
            if (closed || playing || encoding) return
            for (const [i, c] of p.clips.entries()) {
                const out = strip.children[i].querySelector('canvas')
                if (out.dataset.done) continue
                out.width = 168
                out.height = Math.round(168 / ratio(p.format))
                engine.draw(out, c, 0.55, start(i) + c.seconds * 0.55, true)
                out.dataset.done = 1
            }
            show()
        }, 160)
    }
    /** A mark on the playhead's line where each shot begins */
    function cuts() {
        scrub.style.setProperty(
            '--cuts',
            p.clips
                .slice(1)
                .map((_, i) => `linear-gradient(#fff9,#fff9) ${(100 * start(i + 1)) / length(p)}% 50%/2px 9px no-repeat`)
                .join(',') || 'linear-gradient(transparent,transparent)'
        )
    }
    function updateTile(i) {
        const b = strip.children[i],
            c = p.clips[i]
        b.querySelector('span').textContent = titleOf(c)
        b.querySelector('small').textContent = c.seconds + 's'
        b.style.flexGrow = c.seconds
        cuts()
        delete b.querySelector('canvas').dataset.done
        thumbs()
    }
    function refresh() {
        api.remember(p)
        $('Ratio').value = p.format
        $('Count').textContent = p.clips.length + ' shots  ·  ' + length(p) + 's'
        strip.replaceChildren()
        p.clips.forEach((c, i) => {
            const b = document.createElement('button')
            b.innerHTML = '<canvas></canvas><em>' + pad(i + 1) + '</em><span></span><small></small>'
            b.onclick = () => jump(i)
            b.draggable = true
            b.ondragstart = e => {
                pause()
                e.dataTransfer.setData('application/x-shot', String(i))
            }
            b.ondragover = e => e.preventDefault()
            b.ondrop = e => {
                e.preventDefault()
                const n = e.dataTransfer.getData('application/x-shot')
                if (n !== '') reorder(+n, i)
            }
            strip.append(b)
            updateTile(i)
        })
        fit()
        seek(time, true)
        // the tile that had the keyboard is a new one: without this, Space and undo go to the page behind
        if (!box.contains(document.activeElement) || document.activeElement === box) strip.children[idx]?.focus({preventScroll: true})
    }
    /** Where the shot shows by itself: after the transition that brings it in. */
    const settled = (i = idx) => start(i) + (i && p.clips[i].join ? Math.min(0.4, p.clips[i].seconds * 0.33) : 0)
    function change(fn, i = idx) {
        pause()
        remember()
        fn()
        idx = i
        time = settled()
        refresh()
    }
    function reorder(a, b) {
        if (a !== b && p.clips[a] && p.clips[b]) change(() => p.clips.splice(b, 0, ...p.clips.splice(a, 1)), b)
    }
    function pick(move) {
        const c = current()
        change(() => {
            if (watchMoves.some(([id]) => id === c.move)) c.rig = -1
            c.move = move
            c.easing = move === 'turn' ? 1 : 0
            c.rig = {dial: 32, crown: 33, colors: 30, hero: 30, open: 30}[move] ?? c.rig
            if (move === 'finish' || move === 'colors') c.finish = -1
        })
        drawer('')
        seek(start() + c.seconds * 0.45)
    }
    function edit(obj, field, value, tag) {
        pause()
        remember(tag)
        obj[field] = value
        if (field === 'from' || field === 'to') time = start() + (field === 'to' ? current().seconds - 0.0002 : 0)
        if (field === 'seconds') {
            time = Math.min(time, start() + value - 0.0002)
            $('Count').textContent = p.clips.length + ' shots  ·  ' + length(p) + 's'
        }
        if ((field === 'title' || field === 'line') && locate(p, time).u < 0.5) time = start() + current().seconds * 0.72
        updateTile(idx)
        show()
        if (field === 'rig' && value >= 0)
            loadRooms([obj]).then(
                () => {
                    if (closed) return
                    updateTile(idx)
                    show()
                },
                () => note('Could not load environment')
            )
    }
    function inspect() {
        const c = current(),
            special = watchMoves.some(([id]) => id === c.move)
        box.querySelectorAll('.moTabs button').forEach((b, i) => b.classList.toggle('on', i === tab))
        panel.replaceChildren()
        panel.scrollTop = 0
        function add(tag, text) {
            const el = document.createElement(tag)
            el.textContent = text
            panel.append(el)
            return el
        }
        function list(label, items, applied, cb) {
            const row = add('label', label),
                s = document.createElement('select')
            s.setAttribute('aria-label', label)
            options(s, items, applied)
            row.append(s)
            s.onchange = () => cb(s.value)
        }
        function slider(label, obj, field, min, max, step, unit = '', mult = 1) {
            const row = add('label', label),
                s = document.createElement('input'),
                num = document.createElement('output')
            s.type = 'range'
            s.setAttribute('aria-label', label)
            Object.assign(s, {min, max, step, value: obj[field]})
            row.append(num, s)
            const update = () => {
                num.textContent = Number((obj[field] * mult).toFixed(2)) + unit
                s.style.setProperty('--pos', (100 * (obj[field] - min)) / (max - min) + '%')
            }
            update()
            s.oninput = () => {
                if (tab === 1) endpoint()
                edit(obj, field, +s.value, s)
                update()
            }
        }
        if (tab === 0) {
            list('Motion', api.moves, c.move, pick)
            slider('Duration', c, 'seconds', 0.5, 12, 0.25, 's')
            slider('Amount', c, 'amount', 0, 2, 0.01, '%', 100)
            list(
                'Easing',
                speed.map((s, i) => [i, s]),
                c.easing,
                v => edit(c, 'easing', +v)
            )
            if (idx)
                list(
                    'Transition in',
                    joins.map((s, i) => [i, s]),
                    c.join,
                    v => {
                        edit(c, 'join', +v)
                        seek(start() + 0.09)
                    }
                )
            add('h4', 'Studio')
            if (!special)
                list(
                    'Camera',
                    api.takes.map((t, i) => [i, t.title]),
                    api.takes.findIndex(t => t.title === c.take.title),
                    v => change(() => (c.take = structuredClone(api.takes[v])))
                )
            list(
                'Lighting',
                [[-1, 'From ' + c.take.title], ...rigs.map(([label], i) => [i, label]).filter(([i]) => listed(i) || i === c.rig)],
                c.rig,
                v => {
                    edit(c, 'rig', +v)
                    inspect()
                }
            )
            const fixtures = (c.rig < 0 ? c.take.lighting : recipe(c.rig)).lamps
            const channels = fixtures.flatMap((l, i) => (l.source ? [[i, l.name]] : []))
            if (channels.length) {
                const j = channels.find(([j]) => j === c.channel)?.[0] ?? channels[0][0]
                const src = fixtures[j]
                if (channels.length > 1)
                    list('Animate', channels, j, v => {
                        edit(c, 'channel', +v)
                        inspect()
                    })
                if (c.from == null || c.channel !== j) {
                    add('button', 'Animate ' + src.name).onclick = () => {
                        pause()
                        remember()
                        Object.assign(c, {channel: j, from: 0.12, to: 0.9})
                        inspect()
                        updateTile(idx)
                        show()
                    }
                } else {
                    add('h4', src.straight ? 'Tube width' : sources[src.source][1])
                    slider('Start', c, 'from', 0, 1, 0.01, '%', 100)
                    slider('End', c, 'to', 0, 1, 0.01, '%', 100)
                    add('button', 'Hold source still').onclick = () => {
                        pause()
                        remember()
                        delete c.from
                        delete c.to
                        inspect()
                        updateTile(idx)
                        show()
                    }
                }
            }
            if (api.choices.length > 1)
                list(
                    'Finish',
                    [[-1, ['colors', 'finish'].includes(c.move) ? 'Cycle finishes' : 'From photo'], ...api.choices.map((s, i) => [i, s])],
                    c.finish,
                    v => edit(c, 'finish', +v)
                )
            slider('Light sweep', c, 'light', -180, 180, 1, '°')
            slider('Exposure', c, 'exposure', -3, 3, 0.05, ' EV')
        } else if (tab === 1) {
            const bar = add('div', '')
            bar.className = 'moTabs'
            for (const [i, text] of ['Start', 'End'].entries()) {
                const b = document.createElement('button')
                bar.append(b)
                b.textContent = text
                b.classList.toggle('on', key === i)
                b.onclick = () => {
                    key = i
                    endpoint()
                    inspect()
                }
            }
            const k = c.keys[key]
            slider('Zoom', k, 'zoom', 0.25, 4, 0.01, '×')
            slider('Pan X', k, 'x', -1, 1, 0.005, '%', 100)
            slider('Pan Y', k, 'y', -1, 1, 0.005, '%', 100)
            slider('Orbit', k, 'yaw', -180, 180, 1, '°')
            slider('Tilt', k, 'tilt', -60, 60, 1, '°')
            add('button', 'Reset this frame').onclick = () => {
                endpoint()
                edit(c.keys, key, clip(c.take).keys[0])
                inspect()
            }
            add('p', 'Drag the picture to frame the selected endpoint. Use Hold frame for a fully custom move.')
        } else {
            for (const [field, label, max] of [
                ['title', 'Headline', 48],
                ['line', 'Second line', 64],
                ['ink', 'Text color', 0],
            ]) {
                const row = add('label', label),
                    s = document.createElement('input')
                s.type = max ? 'text' : 'color'
                s.value = c[field]
                if (max) s.maxLength = max
                s.oninput = () => edit(c, field, s.value, s)
                row.append(s)
            }
            list('Placement', values(['Auto', 'Bottom', 'Center', 'Left']), c.position, v => edit(c, 'position', v))
            add('p', 'Text fades in over the first half of the shot. Leave both lines blank for clean footage.')
        }
    }
    function endpoint() {
        pause()
        time = start() + (key ? current().seconds - 0.0002 : 0)
        show()
    }
    function inspector(i) {
        pause()
        tab = i
        key = locate(p, time).u > 0.5 ? 1 : 0
        if (i === 1) endpoint()
        if (i === 2) seek(start() + current().seconds * 0.72)
        inspect()
    }
    preview.onpointerdown = e => {
        if (e.button !== 0 || drag) return
        pause()
        if (tab !== 1) {
            tab = 1
            key = locate(p, time).u > 0.5 ? 1 : 0
            inspect()
        }
        endpoint()
        const k = current().keys[key]
        drag = {x: e.clientX, y: e.clientY, k, offset: {...k}, id: e.pointerId}
        preview.setPointerCapture(e.pointerId)
    }
    preview.onpointermove = e => {
        if (!drag || e.pointerId !== drag.id) return
        if (!drag.started) {
            remember()
            drag.started = true
        }
        drag.k.x = limit(drag.offset.x - (e.clientX - drag.x) / preview.clientWidth, -1, 1)
        drag.k.y = limit(drag.offset.y + (e.clientY - drag.y) / preview.clientHeight, -1, 1)
        show()
    }
    preview.onlostpointercapture = () => {
        drag = null
        inspect()
        updateTile(idx)
    }
    function overlay(title, html) {
        pause()
        drawer('')
        $('Overlay').hidden = false
        $('Heading').textContent = title
        $('Body').innerHTML = html
        for (const el of box.children) if (el !== $('Overlay') && el !== $('Note')) el.inert = true
        $('Close').focus()
    }
    function dismiss() {
        if (encoding) {
            cancelled = true
            return
        }
        if (url) URL.revokeObjectURL(url)
        url = null
        $('Overlay').hidden = true
        $('Body').replaceChildren()
        for (const el of box.children) el.inert = false
        thumbs()
        show()
    }
    function project() {
        overlay(
            'Motion project',
            '<p>Save the edit and studio settings. To reopen, load the same model first. Model files stay separate.</p><button id="moSave">Save project</button><button id="moLoad">Open project…</button><input type="file" id="moJSON" accept=".json" hidden>'
        )
        action('Save', () => api.save(new Blob([JSON.stringify(writeProject(p))], {type: 'application/json'}), file + '.json'))
        action('Load', () => $('JSON').click())
        $('JSON').onchange = async () => {
            try {
                const f = $('JSON').files[0]
                if (!f) return
                if (f.size > 2000000) throw Error('File too large')
                const data = readProject(JSON.parse(await f.text()), api)
                await loadRooms(data.clips)
                if (closed || $('Overlay').hidden || !$('JSON')) return
                dismiss()
                change(() => (p = data), 0)
            } catch (e) {
                note(e.message)
                if ($('JSON')) $('JSON').value = ''
            }
        }
    }
    function output() {
        overlay(
            'Export video',
            '<label>Resolution' +
                select('Size', 'Resolution') +
                '</label><label>Frame rate' +
                select('FPS', 'Frame rate') +
                '</label><label>Format' +
                select('Codec', 'Video format') +
                '</label><p id="moSpecs"></p><button id="moRun" class="primary">Render video</button>'
        )
        const ar = ratio(p.format)
        const dim = n => Math.round(n / 2) * 2
        const dims = h => (ar >= 1 ? [dim(h * ar), h] : [h, dim(h / ar)])
        options(
            $('Size'),
            [1080, 720, 480].map(h => [h, dims(h).join(' × ')]),
            1080
        )
        options(
            $('FPS'),
            [24, 30].map(f => [f, f + ' fps']),
            24
        )
        options(
            $('Codec'),
            [
                ['auto', 'Automatic · prefer MP4'],
                ['mp4', 'MP4 · H.264'],
                ['webm', 'WebM · VP9'],
            ],
            'auto'
        )
        $('Specs').textContent = p.format + '   /   ' + length(p) + ' seconds   /   Silent video'
        action('Run', async () => {
            const fps = +$('FPS').value,
                format = $('Codec').value,
                [width, height] = dims(+$('Size').value)
            const canvas = Object.assign(document.createElement('canvas'), {width, height})
            encoding = true
            cancelled = false
            overlay(
                'Rendering video',
                '<progress max="1"></progress><small id="moStatus">Preparing frames…</small><button id="moCancel">Cancel render</button>'
            )
            action('Cancel', () => {
                cancelled = true
                $('Cancel').textContent = 'Stopping…'
            })
            try {
                const blob = await exportFilm({
                    canvas,
                    formats: format === 'auto' ? ['mp4', 'webm'] : [format],
                    fallback: format === 'auto',
                    fps,
                    seconds: length(p),
                    cancel: () => cancelled,
                    paint: t => engine.paint(canvas, p, t),
                    progress: f => {
                        $('Body').querySelector('progress').value = f
                        $('Status').textContent = Math.round(f * 100) + '%   ·   ' + width + ' × ' + height
                    },
                })
                if (!blob || cancelled) return
                url = URL.createObjectURL(blob)
                const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
                overlay(
                    'Video ready',
                    '<video controls playsinline muted loop></video><small>' +
                        width +
                        ' × ' +
                        height +
                        ' · ' +
                        fps +
                        ' fps · ' +
                        (blob.size / 1e6).toFixed(2) +
                        ' MB</small><button id="moDownload" class="primary">Save ' +
                        (ext === 'webm' ? 'WebM' : 'MP4') +
                        '</button>'
                )
                $('Body').querySelector('video').src = url
                action('Download', () => api.save(blob, file + '-' + p.format.replace(':', 'x') + '.' + ext))
            } catch (e) {
                note(e.message)
            } finally {
                encoding = false
                if (!url) dismiss()
            }
        })
    }
    const resize = new ResizeObserver(() => {
        fit()
        clearTimeout(timer)
        timer = setTimeout(() => {
            if (!playing) show()
        }, 150)
    })
    let finish
    const end = new Promise(resolve => (finish = resolve))
    box.onclose = finish
    function exit() {
        box.close()
        finish()
    }
    function escape() {
        if (!$('Overlay').hidden) dismiss()
        else if (box.dataset.drawer) drawer('')
        else if (box.classList.contains('moBig')) box.classList.remove('moBig')
        else if (playing) pause()
        else exit()
    }
    box.oncancel = e => {
        e.preventDefault()
        escape()
    }
    box.onkeydown = e => {
        e.stopPropagation()
        if (!$('Overlay').hidden || e.target.matches('input[type=text],select,input[type=color]')) return
        if (e.code === 'Space') {
            e.preventDefault()
            play()
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault()
            $(e.shiftKey ? 'Redo' : 'Undo').click()
        } else if (!e.target.matches('input')) {
            if (['Backspace', 'Delete'].includes(e.key)) $('Delete').click()
            if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                pause()
                seek(time + (e.key === 'ArrowRight' ? 1 : -1) / 24)
            }
        }
    }
    for (const type of ['dragover', 'drop'])
        box.addEventListener(type, e => {
            e.preventDefault()
            e.stopPropagation()
        })
    action('Back', exit)
    action('Close', dismiss)
    action('File', project)
    action('Export', output)
    action('Expand', () => {
        drawer('')
        box.classList.toggle('moBig')
    })
    action('Undo', () => restore(undo, redo))
    action('Redo', () => restore(redo, undo))
    action('Play', play)
    action('Prev', () => jump(idx - 1))
    action('Next', () => jump(idx + 1))
    action('Loop', () => {
        $('Loop').classList.toggle('on', (loop = !loop))
    })
    $('Loop').classList.add('on')
    action('Add', () => {
        tab = 0
        change(() => p.clips.splice(idx + 1, 0, clip(api.takes[0])), idx + 1)
        if (small()) drawer('moves')
    })
    action('Copy', () => change(() => p.clips.splice(idx + 1, 0, structuredClone(current())), idx + 1))
    action('Delete', () => change(() => p.clips.splice(idx, 1), Math.min(idx, p.clips.length - 2)))
    action('Left', () => reorder(idx, idx - 1))
    action('Right', () => reorder(idx, idx + 1))
    action('Browse', () => {
        pause()
        drawer('moves')
    })
    action('Edit', () => {
        pause()
        drawer('edit')
    })
    action('Done', () => drawer(''))
    action('DoneEdit', () => drawer(''))
    box.querySelectorAll('.moTabs button').forEach((b, i) => (b.onclick = () => inspector(i)))
    scrub.oninput = () => {
        const next = +scrub.value
        pause()
        seek(next)
    }
    options($('New'), [['', 'Templates'], ...templates], '')
    $('New').options[0].disabled = true
    $('New').onchange = () => {
        const kind = $('New').value
        $('New').value = ''
        tab = 0
        change(() => (p = build(api, kind)), 0)
        note('Template applied · Undo to restore the previous edit')
    }
    options($('Ratio'), values(formats), p.format)
    $('Ratio').onchange = () => {
        pause()
        remember()
        p.format = $('Ratio').value
        refresh()
    }
    $('Subject').textContent = api.title
    for (const cat of new Set(api.moves.map(m => m[2]))) {
        const h = document.createElement('h4')
        h.textContent = cat
        $('Moves').append(h)
        for (const [id, label, group] of api.moves)
            if (group === cat) {
                const b = document.createElement('button')
                b.dataset.move = id
                b.title = 'Replace motion with ' + label
                b.innerHTML = glyph(marks[id]) + '<span>' + label + '</span>'
                b.onclick = () => pick(id)
                $('Moves').append(b)
            }
    }
    document.body.append(box)
    try {
        icons()
        box.showModal()
        if (unread) note('The saved film could not be read, so this is a new one.')
        if (noRoom) note('Could not load an environment of this film. Open it again to retry.')
        $('Back').blur()
        history()
        refresh()
        resize.observe($('Stage'))
        await end
        api.remember(p)
    } finally {
        closed = true
        cancelAnimationFrame(raf)
        ;[timer, thumbTimer, notice].forEach(clearTimeout)
        resize.disconnect()
        engine.close()
        box.remove()
    }
}
