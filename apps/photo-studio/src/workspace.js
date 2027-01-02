// Full Studio uses the same controls and history as the small-screen editor.
// Reparent the live controls only while the desktop layout owns the viewport.
import {$, phone} from './page.js'

export function workspace({library, renderTiles, mark}) {
    const one = q => document.querySelector(q)
    const body = document.body,
        header = one('header'),
        bar = one('#shot .bar'),
        footer = one('footer')
    const icon = glyph => '<i data-lucide="' + glyph + '"></i>'
    const button = (id, glyph, title, label = '') =>
        '<button id="' + id + '" aria-label="' + title + '" title="' + title + '">' + icon(glyph) + label + '</button>'
    const add = (where, html, point = 'beforeend') => where.insertAdjacentHTML(point, html)
    const set = (item, on) => item.setAttribute('aria-pressed', String(on))
    const shelf = $('shelf'),
        project = $('project'),
        homes = new Map()
    let mounted = false,
        focus = false,
        inspector = innerWidth >= 900
    const visible = () => mounted && !body.classList.contains('quick')
    function move(el, container, before = null) {
        const mark = document.createComment(el.id)
        el.before(mark)
        homes.set(el, mark)
        container.insertBefore(el, before)
    }
    const initialProject = project.onclick
    add(project, '<img id="docCover" class="desktopOnly" alt="">', 'beforebegin')
    function updateCover() {
        const image = one('#modelTray [aria-pressed=true] img')
        if (image && $('docCover').src !== image.src) $('docCover').src = image.src
    }
    new MutationObserver(updateCover).observe($('modelTray'), {subtree: true, attributes: true, attributeFilter: ['aria-pressed']})
    const compact = matchMedia('(max-width:899px)')
    compact.addEventListener('change', e => {
        inspector = !e.matches
        refresh()
    })

    const floating = matchMedia('(max-width:1050px)')
    floating.addEventListener('change', e => {
        if (!visible() || phone.matches) return
        if (e.matches) library('')
        else if (body.dataset.mode === 'shot' && $('library').hidden) library('lights')
    })
    function closeShelf() {
        if (mounted) shelf.hidden = true
        project.setAttribute('aria-expanded', 'false')
    }
    function openShelf() {
        if (!shelf.hidden) {
            closeShelf()
            return
        }
        shelf.hidden = false
        const x = project.getBoundingClientRect().left
        shelf.style.left = Math.max(12, Math.min(x, innerWidth - shelf.offsetWidth - 12)) + 'px'
        project.setAttribute('aria-expanded', 'true')
        const current = one('#modelTray [aria-pressed=true]')
        current?.scrollIntoView({block: 'nearest', inline: 'nearest'})
    }
    // Additional icons are hidden in the compact layout.
    for (const [i, b] of Array.from($('modes').children).entries()) {
        add(b, '<span class="desktopOnly">' + icon(['image', 'columns-2', 'box'][i]) + '</span>', 'afterbegin')
    }
    for (const [i, b] of Array.from(document.querySelectorAll('#rail [data-panel]')).entries()) {
        add(b, '<span class="desktopOnly">' + ['Models', 'Lighting', 'Studio', 'Camera'][i] + '</span>')
    }
    add(
        one('header .right'),
        '<div id="deskActions" class="desktopOnly">' +
            button('deskFind', 'search', 'Search studio (/)') +
            button('deskFocus', 'maximize', 'Focus on the canvas (\\)') +
            button('showInspector', 'panel-right', 'Toggle inspector') +
            '</div>',
        'afterbegin'
    )
    add(shelf, '<strong id="shelfTitle" class="desktopOnly">Subjects</strong>', 'afterbegin')
    add(
        shelf,
        '<div class="desktopOnly" id="subjectOptions"></div><div class="desktopOnly" id="subjectMore">' +
            button('browseAll', 'layout-grid', 'Show all models', 'All models') +
            button('openFile', 'folder-open', 'Open a model', 'Open file') +
            '</div>'
    )
    add(bar, '<span class="desktopOnly" id="opticsTools"></span>' + button('showGrid', 'grid-3x3', 'Composition grid (G)'))
    $('showGrid').classList.add('desktopOnly')
    add($('gate'), '<div id="thirds" class="desktopOnly" hidden aria-hidden="true"></div>')
    add(
        footer,
        '<div class="desktopOnly" id="takesBar">' +
            button('foldTakes', 'chevron-down', 'Toggle shot strip', 'Shots') +
            '<div class="spacer"></div></div>',
        'afterbegin'
    )
    add($('properties').firstElementChild, '<span class="desktopOnly" id="deviceCount"></span>')
    const leftGrip =
        '<div id="libraryGrip" class="deskGrip desktopOnly" tabindex="0" role="separator" aria-orientation="vertical" aria-label="Library width"></div>'
    const rightGrip =
        '<div id="inspectorGrip" class="deskGrip desktopOnly" tabindex="0" role="separator" aria-orientation="vertical" aria-label="Inspector width"></div>'
    add($('library'), leftGrip)
    add($('inspector'), rightGrip)
    const setGrid = () => {
        const layer = $('thirds')
        layer.style.width = $('beauty').style.width
        layer.style.height = $('beauty').style.height
    }
    new ResizeObserver(setGrid).observe($('beauty'))
    $('showGrid').onclick = () => {
        $('thirds').hidden = !$('thirds').hidden
        setGrid()
        set($('showGrid'), !$('thirds').hidden)
    }
    function refresh() {
        if (!mounted) return
        const wasFocused = body.classList.contains('uncluttered')
        body.classList.toggle('uncluttered', focus)
        if (wasFocused && !focus) requestAnimationFrame(renderTiles)
        set($('showGrid'), !$('thirds').hidden)
        body.classList.toggle('hideProperties', !inspector)
        set($('deskFocus'), focus)
        set($('showInspector'), inspector && !focus)
        set($('foldTakes'), !body.classList.contains('takesFolded'))
        set($('lock'), $('lock').classList.contains('on'))
        for (const b of $('modes').children) set(b, b.dataset.mode === body.dataset.mode)
        for (const b of $('rail').querySelectorAll('[data-panel]')) set(b, b.classList.contains('on'))
        const num = $('fixtures').querySelectorAll('[data-select]').length
        if ($('deviceCount').textContent !== String(num)) $('deviceCount').textContent = num
    }
    function reveal() {
        if (!visible()) return
        if (floating.matches && !$('library').hidden) library('')
        inspector = true
        focus = false
        refresh()
    }
    function mount() {
        if (mounted) return
        mounted = true
        body.classList.add('desk')
        shelf.hidden = true
        project.onclick = openShelf
        project.setAttribute('aria-controls', 'shelf')
        project.setAttribute('aria-expanded', 'false')
        move($('sizeNow'), $('subjectOptions'))
        move($('finishNow'), $('subjectOptions'))
        move($('lensNow'), $('opticsTools'))
        move($('liveTrace'), bar)
        const nav = one('#shot .navTools')
        move($('fit'), nav)
        $('fit').innerHTML = icon('rotate-ccw')
        move($('highlight'), nav)
        move($('compose'), nav)
        move($('shotCount'), $('takesBar'), one('#takesBar .spacer'))
        for (const id of ['updateShot', 'restore', 'lightShots', 'renameShot', 'dropShot', 'compare', 'spin', 'new'])
            move($(id), $('takesBar'))
        window.lucide.createIcons()
        updateCover()
        refresh()
        requestAnimationFrame(renderTiles)
    }
    function unmount() {
        if (!mounted) return
        closeShelf()
        mounted = false
        body.classList.remove('desk', 'uncluttered', 'hideProperties', 'edit')
        for (const [el, mark] of homes) mark.replaceWith(el)
        homes.clear()
        $('fit').textContent = 'Reset'
        project.onclick = initialProject
        project.removeAttribute('aria-controls')
        project.removeAttribute('aria-expanded')
        shelf.hidden = false
    }
    // Register before the phone editor so it receives its original controls.
    phone.addEventListener('change', e => {
        if (e.matches) unmount()
        else setTimeout(checkLayout)
    })
    function checkLayout() {
        if (phone.matches || body.classList.contains('quick')) unmount()
        else mount()
    }
    new MutationObserver(checkLayout).observe(body, {attributes: true, attributeFilter: ['class']})
    const ui = new MutationObserver(refresh)
    ui.observe(body, {attributes: true, attributeFilter: ['data-mode']})
    ui.observe($('fixtures'), {childList: true})
    ui.observe($('lock'), {attributes: true, attributeFilter: ['class']})
    ui.observe($('library'), {attributes: true, attributeFilter: ['hidden']})
    $('showInspector').onclick = () => {
        if (focus || !inspector) reveal()
        else {
            inspector = false
            refresh()
        }
    }
    $('deskFocus').onclick = () => {
        focus = !focus
        closeShelf()
        refresh()
    }
    $('deskFind').onclick = () => $('find').click()
    $('openFile').onclick = () => {
        closeShelf()
        $('import').click()
    }
    $('browseAll').onclick = () => {
        closeShelf()
        focus = false
        refresh()
        library('models')
    }
    $('foldTakes').onclick = () => {
        body.classList.toggle('takesFolded')
        refresh()
    }
    $('modelTray').addEventListener('click', e => {
        if (mounted && e.target.closest('button')) closeShelf()
    })
    $('modelTray').addEventListener(
        'wheel',
        e => {
            if (mounted) e.stopImmediatePropagation()
        },
        {capture: true}
    )
    $('shots').addEventListener(
        'wheel',
        e => {
            if (!visible() || $('shots').scrollWidth <= $('shots').clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
            e.preventDefault()
            $('shots').scrollLeft += e.deltaY
        },
        {passive: false}
    )
    document.addEventListener(
        'pointerdown',
        e => {
            if (!mounted || shelf.hidden || shelf.contains(e.target) || project.contains(e.target) || $('dialog').open) return
            closeShelf()
        },
        true
    )
    document.addEventListener('click', e => {
        if (!visible()) return
        if (e.target.closest('#camTitle,#editSelected,#editCam,#editLamp,#add,#cameraRow,[data-fixture]')) reveal()
        if (e.target.closest('#new')) {
            body.classList.remove('takesFolded')
            refresh()
            $('shots').lastChild?.scrollIntoView({inline: 'nearest', block: 'nearest'})
        }
        if (e.target.closest('#rail,#modes')) {
            focus = false
            if (compact.matches) inspector = false
            refresh()
        }
        if (e.target.closest('#rail')) refresh()
        if (compact.matches && inspector && e.target.closest('#gate,#orbit') && !e.target.closest('[data-fixture]')) {
            inspector = false
            refresh()
        }
        if (innerWidth <= 1050 && !$('library').hidden && e.target.closest('#views')) library('')
    })
    document.addEventListener('keydown', e => {
        if (
            !visible() ||
            e.target.closest('input,select,textarea,[contenteditable]') ||
            e.ctrlKey ||
            e.altKey ||
            e.metaKey ||
            e.repeat ||
            one('dialog[open]')
        )
            return
        if (e.key === 'Escape') {
            if (!shelf.hidden) {
                closeShelf()
                project.focus()
            } else if (focus) {
                focus = false
                refresh()
            }
            return
        }
        if (e.key === '\\') $('deskFocus').click()
        if (e.key.toLowerCase() === 'g' && body.dataset.mode !== 'set') $('showGrid').click()
    })
    // The phone rail is hidden while editing. Keep the way back to Quick Edit.
    add(header, button('quickReturn', 'wand-sparkles', 'Return to Quick Edit'), 'afterbegin')
    $('quickReturn').onclick = () => $('quickBack')?.click()
    let scrubTarget
    document.addEventListener(
        'click',
        e => {
            if (e.target === scrubTarget && e.detail) {
                e.preventDefault()
                e.stopImmediatePropagation()
                scrubTarget = null
            }
        },
        true
    )
    // Drag numeric readouts without creating an undo step for every mouse move.
    document.addEventListener('pointerdown', e => {
        scrubTarget = null
        const field = e.target
        if (!visible() || !e.isPrimary || e.button !== 0 || !field.matches('.range output') || field.children.length) return
        const slider = field.closest('.range').querySelector('input[type=range]')
        let x = e.clientX,
            value = slider.valueAsNumber,
            dragged = false
        field.setPointerCapture(e.pointerId)
        function move(ev) {
            if (ev.pointerId !== e.pointerId) return
            const dx = ev.clientX - x
            if (!dragged) {
                if (Math.abs(dx) < 4) return
                dragged = true
                scrubTarget = field
                mark()
                field.classList.add('adjusting')
                body.classList.add('scrubbing')
            }
            x = ev.clientX
            value = Math.max(+slider.min, Math.min(+slider.max, value + (dx * (slider.max - slider.min)) / (ev.shiftKey ? 1760 : 220)))
            slider.value = value
            slider.dispatchEvent(new Event('input', {bubbles: true}))
        }
        function finish() {
            field.removeEventListener('pointermove', move)
            if (!dragged) return
            field.classList.remove('adjusting')
            body.classList.remove('scrubbing')
        }
        field.addEventListener('pointermove', move)
        field.addEventListener('lostpointercapture', finish, {once: true})
    })
    // Pointer and keyboard resizing, double-click to return to the responsive width.
    for (const [id, property, dir, min, max] of [
        ['library', '--libSize', 1, 216, 400],
        ['inspector', '--insSize', -1, 280, 460],
    ]) {
        const grip = $(id + 'Grip')
        let start, x
        const resize = value => {
            const val = Math.max(min, Math.min(value, max, Math.round(innerWidth * 0.3)))
            body.style.setProperty(property, val + 'px')
            grip.setAttribute('aria-valuenow', String(val))
        }
        grip.setAttribute('aria-valuemin', min)
        grip.setAttribute('aria-valuemax', max)
        grip.onpointerdown = e => {
            grip.setPointerCapture(e.pointerId)
            x = e.clientX
            start = $(id).offsetWidth
            body.classList.add('sizingPane')
            e.preventDefault()
        }
        grip.onpointermove = e => {
            if (grip.hasPointerCapture(e.pointerId)) resize(start + (e.clientX - x) * dir)
        }
        grip.onlostpointercapture = () => body.classList.remove('sizingPane')
        grip.ondblclick = () => body.style.removeProperty(property)
        grip.onkeydown = e => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                resize($(id).offsetWidth + (e.key === 'ArrowLeft' ? -12 : 12) * dir)
            }
            if (e.key === 'Home') grip.ondblclick()
        }
        new ResizeObserver(() => grip.setAttribute('aria-valuenow', $(id).offsetWidth)).observe($(id))
    }
    checkLayout()
    window.lucide.createIcons()
    return {reveal}
}
