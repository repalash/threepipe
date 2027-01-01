import {goalPicker} from './goal-picker.js'
import {byGoal, sizeOf} from './goals.js'
import {APP_NAME} from './name.js'
import {$, linkAsks, setScreen} from './page.js'
// Optional photo-first view. The full editor owns the scene, history and camera.
export function quickEditor(api) {
    const icon = name => '<i data-lucide="' + name + '"></i>'
    const holder = document.createElement('section'),
        home = document.createComment('studio viewport')
    const loadingHome = document.createComment('loading')
    const tabs = [
        ['styles', 'blend', 'Style'],
        ['crop', 'crop', 'Frame'],
        ['light', 'sun', 'Light'],
        ['paper', 'palette', 'Backdrop'],
    ]
    const colors = [
        ['White', '#ffffff'],
        ['Sand', '#e6cfae'],
        ['Blush', '#d89791'],
        ['Sage', '#97b7a4'],
        ['Sky', '#95b3d2'],
        ['Slate', '#494b58'],
        ['Black', '#161518'],
    ]
    const shapes = [
        ['1:1', 'Square'],
        ['4:5', 'Post'],
        ['9:16', 'Story'],
        ['16:9', 'Wide'],
        ['3:2', 'Print'],
    ]
    const btn = (id, symbol, label, text = '') =>
        '<button id="' + id + '" title="' + label + '" aria-label="' + label + '">' + icon(symbol) + text + '</button>'
    const heading = (title, note = '') => '<div class="easyHeading"><h2>' + title + '</h2>' + note + '</div>'
    const range = (id, name, min, max) =>
        '<label class="easyRange"><span>' +
        name +
        '</span><input type="range" min="' +
        min +
        '" max="' +
        max +
        '" step="1" id="' +
        id +
        '"></label>'
    holder.id = 'quickView'
    holder.innerHTML =
        '<div id="easyHeader"><div id="easyLogo"><a href="?quick=1&start=1" title="Start page">' +
        document.querySelector('header .mark').outerHTML.replaceAll('blade', 'easyBlade') +
        APP_NAME +
        '</a><button class="beta" title="This is a beta. Send feedback">Beta</button></div>' +
        '<button id="easyChoose" aria-haspopup="dialog"><img alt=""><span></span><b>Change</b>' +
        icon('chevron-down') +
        '</button>' +
        btn('easyUpload', 'folder-open', 'Open a 3D model', '<span>Open model</span><b>Open</b>') +
        '<div class="spacer"></div>' +
        btn('fullEditor', 'sliders-horizontal', 'Switch to full studio', '<span>Full studio</span><b>Studio</b>') +
        btn('savePhoto', 'download', 'Save photo as PNG', '<span>Save photo</span>') +
        '</div>' +
        '<div id="easyStage"><div id="goalRow"><button id="chooseGoal" aria-haspopup="dialog">' +
        icon('layout-grid') +
        '<span>Choose a look</span>' +
        icon('chevron-down') +
        '</button>' +
        '<div class="spacer"></div>' +
        btn('playGoal', 'play', 'Preview turntable', '<span>Play</span>') +
        btn('quickFix', 'wand-sparkles', 'Quick fixes', 'Quick fixes') +
        '</div><div id="easyPhoto"></div>' +
        '<div id="easyBar">' +
        btn('easyUndo', 'undo-2', 'Undo') +
        btn('easyRedo', 'redo-2', 'Redo') +
        '<span id="easyHint">Drag to turn · Scroll to zoom</span><span class="spacer"></span>' +
        btn('easyPan', 'hand', 'Move the photo', 'Move') +
        btn('easyFit', 'scan', 'Fit the whole subject', 'Fit') +
        '</div></div>' +
        '<div id="easyPanel">' +
        '<div id="easyTabs">' +
        tabs.map(([key, symbol, name]) => '<button data-section="' + key + '">' + icon(symbol) + name + '</button>').join('') +
        '</div>' +
        '<section id="styles">' +
        heading('Photo style', '<span id="easyStyle"></span>') +
        '<div id="styleCards"></div></section>' +
        '<section id="crop">' +
        heading('Frame', '<span id="easySize"></span>') +
        '<div class="easyChoice">' +
        shapes
            .map(
                ([ar, title]) =>
                    '<button data-ar="' +
                    ar +
                    '" title="' +
                    ar +
                    '"><i style="aspect-ratio:' +
                    ar.replace(':', '/') +
                    '"></i>' +
                    title +
                    '</button>'
            )
            .join('') +
        '</div>' +
        '<div id="easyAngles">' +
        [
            ['front', 'Front'],
            ['side', 'At an angle'],
            ['above', 'From above'],
        ]
            .map(([key, title]) => '<button data-view="' + key + '">' + title + '</button>')
            .join('') +
        '</div></section>' +
        '<section id="light">' +
        heading('Light', btn('easyLightReset', 'rotate-ccw', 'Reset lighting adjustments')) +
        range('easyBright', 'Brightness', -200, 200) +
        range('easyDirection', 'Direction', -180, 180) +
        '</section>' +
        '<section id="paper">' +
        heading('Backdrop', btn('easyOriginal', 'rotate-ccw', 'Restore style backdrop')) +
        '<div id="paperColors">' +
        colors
            .map(
                ([name, hex]) =>
                    '<button title="' + name + '" aria-label="' + name + '" data-bg="' + hex + '" style="--chip:' + hex + '"></button>'
            )
            .join('') +
        '<label title="Choose a color">' +
        icon('pipette') +
        '<input id="easyColor" type="color" aria-label="Custom backdrop color"></label></div>' +
        '<div id="easyChecks"><label id="easyShadow"><input type="checkbox">Ground shadow</label><label id="easyClear" title="Save a PNG without the backdrop"><input type="checkbox">Transparent PNG</label></div></section></div>'
    const fixes = document.createElement('dialog')
    fixes.id = 'fixes'
    const tweaks = [
        ['bright', 'sun', 'Make it brighter', 'Lift the whole image.'],
        ['shine', 'sun-dim', 'Reduce glare', 'Tone down bright reflections.'],
        ['soft', 'cloud', 'Soften shadows', 'Spread the light over a wider area.'],
        ['detail', 'scan-search', 'Bring out details', 'Light up the darker side of the subject.'],
    ]
    fixes.innerHTML =
        '<div class="easyHeading"><h2>Quick fixes</h2>' +
        btn('closeFix', 'x', 'Close') +
        '</div>' +
        tweaks
            .map(
                ([id, glyph, label, info]) =>
                    '<button data-fix="' +
                    id +
                    '">' +
                    icon(glyph) +
                    '<span><strong>' +
                    label +
                    '</strong><small>' +
                    info +
                    '</small></span></button>'
            )
            .join('')
    const progress = document.createElement('dialog')
    progress.id = 'movieProgress'
    progress.innerHTML =
        '<h2>Saving your video</h2><progress max="1" value="0" aria-label="Video export"></progress><div class="row"><span>Keep this tab open</span><button>Cancel</button></div>'
    document.body.append(fixes, progress)
    const picker = document.createElement('dialog')
    picker.id = 'easyPicker'
    picker.innerHTML =
        '<div class="easyHeading"><h2>Choose a subject</h2>' +
        btn('exitPicker', 'x', 'Close') +
        '</div><button id="easyFile">' +
        icon('folder-open') +
        'Open a 3D model</button><button id="easyCatalog">' +
        icon('globe') +
        'Browse the catalog</button><p>Choose a GLB or a glTF with its textures.</p><strong>Or try a sample</strong><div id="easySubjects"></div>'
    const back = document.createElement('button')
    back.id = 'quickBack'
    back.innerHTML = icon('wand-sparkles')
    back.title = 'Return to quick edit'
    back.setAttribute('aria-label', back.title)
    holder.hidden = true
    back.hidden = true
    document.body.append(holder, picker)
    api.cloud.quickButtons($('fullEditor'))
    $('rail').prepend(back)
    window.lucide.createIcons()
    const set = (el, value) => el.setAttribute('aria-pressed', String(value))
    const active = () => !holder.hidden
    let generation = 0,
        tab = 'styles',
        lastPreview = '',
        timer
    const small = matchMedia('(max-width:740px) and (orientation:portrait), (max-width:530px)')
    const names = {
        0: 'Golden sun',
        1: 'Soft light',
        2: 'Dark edges',
        4: 'Bright white',
        7: 'Twilight',
        8: 'Warm cream',
        10: 'Daylight',
        13: 'Neon',
        16: 'Golden hour',
        17: 'Warm glow',
        18: 'Portrait',
        20: 'Window blinds',
        22: 'Spotlight',
    }
    function subjectChanged(previous) {
        if (previous && active() && byGoal(previous)) api.applyGoal(byGoal(previous))
        if (!active()) return
        const {subject, models} = api.state(),
            model = models[subject]
        $('easyChoose').setAttribute('aria-label', 'Change subject, currently ' + model.title)
        $('easyChoose').querySelector('span').textContent = model.title
        $('easyChoose').querySelector('img').src = api.thumbnail(subject)
        delete $('styleCards').dataset.first
        lastPreview = ''
        sync()
    }
    function buildCards(first) {
        $('styleCards').dataset.first = first
        const {models, subject} = api.state()
        const picks = api.recommended[models[subject].id] || []
        const options = [...new Set([first, ...picks.slice(0, 4), 4, 1, 20, 7, 2, 8, 10])].slice(0, 6)
        $('styleCards').innerHTML = options
            .map(
                id =>
                    '<button data-style="' +
                    id +
                    '"><canvas width="150" height="104" style="background:' +
                    api.recipe(id).bg +
                    '"></canvas><span>' +
                    (names[id] || api.recipe(id).title) +
                    '</span></button>'
            )
            .join('')
        lastPreview = ''
    }
    function updateCards() {
        if (!active() || !$('styles').offsetWidth) return
        const {subject, variant, cam, rot, rig} = api.state()
        const key = JSON.stringify([subject, variant, cam, rot, rig.surface === 'plain' ? rig.bg : null, rig.shadow])
        if (key === lastPreview) return
        lastPreview = key
        const token = ++generation,
            queue = Array.from($('styleCards').children)
        function next() {
            if (!active() || generation !== token || !queue.length) return
            const {loading, recording} = api.state()
            if (loading || recording || document.hidden) {
                timer = setTimeout(next, 300)
                return
            }
            const b = queue.shift()
            api.renderPreview(b.firstChild, +b.dataset.style)
            timer = setTimeout(next, 60)
        }
        clearTimeout(timer)
        timer = setTimeout(next, 160)
    }
    function moved() {
        if (!active()) return
        clearTimeout(timer)
        generation++
        lastPreview = ''
        timer = setTimeout(updateCards, 350)
    }
    function sync() {
        if (!active()) return
        const {rig, current, cam, spin, models, subject} = api.state()
        const g = byGoal(cam.goal),
            video = g?.id === 'spin'
        const first = g?.style ?? models[subject].preset ?? (subject === 1 ? 2 : 0)
        if ($('styleCards').dataset.first !== String(first)) buildCards(first)
        $('chooseGoal').querySelector('span').textContent = g?.name || 'Choose a look'
        $('playGoal').hidden = !video
        $('playGoal').querySelector('span').textContent = spin ? 'Pause' : 'Play'
        $('playGoal').setAttribute('aria-label', spin ? 'Pause turntable' : 'Preview turntable')
        set($('playGoal'), spin)
        $('savePhoto').querySelector('span').textContent = video
            ? 'Save video'
            : $('easyClear').firstChild.checked
              ? 'Save cut-out'
              : 'Save photo'
        $('savePhoto').title = video ? 'Save 6-second turntable' : 'Save photo as PNG'
        $('savePhoto').setAttribute('aria-label', $('savePhoto').title)
        $('easyUndo').disabled = $('undo').disabled
        $('easyRedo').disabled = $('redo').disabled
        $('easyStyle').textContent = names[current] || rig.title
        for (const b of $('styleCards').children) set(b, +b.dataset.style === current)
        for (const b of holder.querySelectorAll('[data-ar]')) set(b, b.dataset.ar === cam.aspect)
        $('easySize').textContent = sizeOf(cam.aspect, video).join(' × ') + ' px'
        $('easyClear').hidden = video
        $('easyHint').textContent = ($('gate').classList.contains('panning') ? 'Drag to move' : 'Drag to turn') + ' · Scroll to zoom'
        $('easyBright').value = 100 * rig.exposure
        $('easyDirection').value = rig.easyAngle || 0
        $('easyDirection').setAttribute('aria-valuetext', String(rig.easyAngle || 0) + ' degrees')
        $('easyBright').setAttribute('aria-valuetext', Math.round(rig.exposure * 100) + ' from original')
        $('easyColor').value = rig.bg
        $('easyShadow').firstChild.checked = rig.shadow
        for (const b of holder.querySelectorAll('[data-bg]')) set(b, b.dataset.bg === rig.bg)
        set($('easyPan'), $('gate').classList.contains('panning'))
        updateCards()
    }
    function choose(section) {
        tab = section
        for (const b of $('easyTabs').children) {
            const chosen = b.dataset.section === tab
            set(b, chosen)
            $(b.dataset.section).hidden = small.matches && !chosen
        }
        sync()
    }
    /** `first`: as the page opens. Later the person comes from the full studio */
    function open(goal, first = true) {
        if (active()) return
        api.begin()
        $('gate').before(home)
        $('load').before(loadingHome)
        $('easyPhoto').append($('gate'), $('load'))
        document.body.classList.add('quick')
        holder.hidden = false
        back.hidden = true
        if (first) setScreen(true, api.cloud.untouched() ? (goal?.id ? {...linkAsks(), goal: goal.id} : api.asks()) : {})
        else leave(true)
        document.documentElement.classList.remove('openingQuick')
        if (goal?.id) api.applyGoal(goal)
        api.dimensions()
        subjectChanged()
        choose('styles')
    }
    /** To the other screen: it has settings a link can't say, so the project is kept from here on, changed or not */
    function leave(quick) {
        api.cloud.touch()
        setScreen(quick)
    }
    function advanced() {
        api.setSpin(false)
        generation++
        clearTimeout(timer)
        home.replaceWith($('gate'))
        loadingHome.replaceWith($('load'))
        holder.hidden = true
        document.body.classList.remove('quick')
        back.hidden = false
        leave(false)
        api.advanced()
    }
    back.onclick = () => open(null, false)
    $('chooseGoal').onclick = async () => {
        const state = api.state()
        if (state.loading || state.recording) return
        api.setSpin(false)
        sync()
        const {goal} = await goalPicker({selected: state.cam.goal, subject: state.models[state.subject].title})
        if (!goal) return
        api.mark()
        api.applyGoal(goal)
        subjectChanged()
        choose('styles')
        $('styleCards').scrollLeft = 0
    }
    $('playGoal').onclick = () => {
        api.setSpin(!api.state().spin)
        sync()
    }
    $('quickFix').onclick = () => fixes.showModal()
    fixes.onclick = e => {
        if (e.target === fixes || e.target.closest('#closeFix')) return fixes.close()
        const key = e.target.closest('[data-fix]')?.dataset.fix
        if (!key) return
        fixes.close()
        api.mark()
        const {rig} = api.state()
        const on = rig.lamps.filter((l, i) => (rig.solo >= 0 ? i === rig.solo : l.on))
        if (key === 'bright') rig.exposure = Math.min(2, rig.exposure + 0.35)
        if (key === 'detail') {
            rig.ambient = Math.min(2, rig.ambient * 1.18 + 0.09)
            rig.bounce = Math.min(1, (rig.bounce || 0) + 0.12)
            const fill = on.find(l => /fill|card/i.test(l.name))
            if (fill) fill.ev = Math.min(4, fill.ev + 0.45)
        }
        if (key === 'soft' || key === 'shine') {
            // Larger emitting surfaces cast softer shadows. Scale radiance
            // inversely with the new area to avoid brightening the whole image.
            for (const lamp of on) {
                const area = lamp.w * lamp.h
                const k = key === 'soft' ? 1.38 : 1.18
                lamp.w = Math.min(4, lamp.w * k)
                lamp.h = Math.min(4, lamp.h * k)
                lamp.ev = Math.max(-4, lamp.ev - Math.log2((lamp.w * lamp.h) / area) - (key === 'shine' ? 0.38 : 0))
                if (key === 'soft' && lamp.pattern) lamp.feather = Math.min(1, (lamp.feather || 0) + 0.22)
            }
            if (key === 'shine') {
                rig.sheen *= 0.55
                rig.ambient = Math.min(2, rig.ambient + 0.055)
            }
        }
        api.repaint()
        sync()
        api.toast(
            {bright: 'Brighter photo', detail: 'More light in shadows', soft: 'Softer shadows', shine: 'Reduced glare'}[key] +
                ' · Undo to restore'
        )
    }
    $('fullEditor').onclick = advanced
    $('easyFit').onclick = () => {
        api.mark()
        api.frame(api.state().cam.aspect)
    }
    $('easyPan').onclick = () => {
        api.photoNav.switchTo(!$('gate').classList.contains('panning'))
        sync()
    }
    for (const name of ['Undo', 'Redo'])
        $('easy' + name).onclick = () => {
            $(name.toLowerCase()).click()
            sync()
        }
    $('savePhoto').onclick = async () => {
        if (api.state().loading) return
        holder.inert = true
        try {
            if (api.state().cam.goal === 'spin') {
                let stop = false
                const meter = progress.querySelector('progress')
                meter.value = 0
                const cancel = progress.querySelector('button')
                cancel.textContent = 'Cancel'
                cancel.disabled = false
                progress.oncancel = e => {
                    e.preventDefault()
                    cancel.click()
                }
                cancel.onclick = () => {
                    stop = true
                    cancel.disabled = true
                    cancel.textContent = 'Stopping…'
                }
                progress.showModal()
                await api.saveVideo(
                    n => {
                        meter.value = n
                    },
                    () => stop,
                    $('easyStyle').textContent
                )
            } else await api.download($('easyClear').firstChild.checked, $('easyStyle').textContent)
        } finally {
            progress.close()
            holder.inert = false
            sync()
        }
    }
    $('easyUpload').onclick = () => $('files').click()
    $('easyFile').onclick = () => {
        picker.close()
        $('files').click()
    }
    $('easyCatalog').onclick = () => {
        picker.close()
        api.cloud.browse('model')
    }
    $('exitPicker').onclick = () => picker.close()
    picker.onclick = e => {
        if (e.target === picker) picker.close()
    }
    $('easyChoose').onclick = () => {
        const {models, subject} = api.state()
        const list = $('easySubjects')
        list.replaceChildren()
        models.forEach((m, i) => {
            if (i >= 7 && !m.files && !m.catalog) return
            const b = document.createElement('button'),
                im = new Image(),
                label = document.createElement('span')
            im.src = api.thumbnail(i)
            im.alt = ''
            label.textContent = m.title
            b.append(im, label)
            set(b, i === subject)
            b.onclick = () => {
                picker.close()
                api.chooseModel(i)
            }
            if (m.files || m.catalog) list.prepend(b)
            else list.append(b)
        })
        picker.showModal()
    }
    function paint(color) {
        const {rig} = api.state()
        Object.assign(rig, {bg: color, surface: 'plain', textureAmount: 0})
        api.repaint()
        sync()
    }
    holder.onclick = e => {
        const b = e.target.closest('button')
        if (!b) return
        const {section, style, ar, view, bg} = b.dataset
        if (section) {
            choose(section)
            return
        }
        if (!(style || ar || view || bg)) return
        api.mark()
        if (style) api.look(+style)
        if (ar || view) api.frame(ar || api.state().cam.aspect, view)
        if (bg) paint(bg)
        sync()
    }
    function direction(n) {
        const {rig} = api.state(),
            delta = n - (rig.easyAngle || 0)
        for (const lamp of rig.lamps) {
            delete lamp.aim
            lamp.angle = ((lamp.angle + delta + 540) % 360) - 180
        }
        rig.easyAngle = n
    }
    for (const id of ['easyColor', 'easyDirection', 'easyBright']) {
        const field = $(id)
        field.onpointerdown = api.mark
        field.onkeydown = e => {
            if (!e.repeat) api.mark()
        }
        field.oninput = () => {
            if (id === 'easyColor') return paint(field.value)
            if (id === 'easyDirection') direction(+field.value)
            else api.state().rig.exposure = +field.value / 100
            api.repaint()
            sync()
        }
    }
    $('easyClear').onchange = sync
    $('easyShadow').onchange = e => {
        api.mark()
        api.state().rig.shadow = e.target.checked
        api.repaint()
        sync()
    }
    $('easyLightReset').onclick = () => {
        api.mark()
        const {rig, current} = api.state()
        direction(0)
        rig.exposure = api.recipe(current).exposure
        api.repaint()
        sync()
    }
    $('easyOriginal').onclick = () => {
        api.mark()
        const {rig, current} = api.state(),
            {bg, surface, textureAmount} = api.recipe(current)
        Object.assign(rig, {bg, surface, textureAmount})
        api.repaint()
        sync()
    }
    small.addEventListener('change', () => choose(tab))
    // The existing phone menu is rebuilt whenever it opens.
    new MutationObserver(records => {
        if (!records.some(r => r.target.id === 'toolsMenu') || !$('toolsMenu')?.open || $('quickMenuReturn')) return
        const b = document.createElement('button')
        b.id = 'quickMenuReturn'
        b.textContent = 'Quick edit'
        b.onclick = () => {
            $('toolsMenu').close()
            open()
        }
        $('actions').prepend(b)
    }).observe(document.body, {attributes: true, attributeFilter: ['open'], subtree: true})
    return {active, open, sync, subjectChanged, moved}
}
