// The phone dock moves the editor's actual controls. Their values and listeners
// survive a rotation, and the desktop layout gets the same nodes back.
import {ASSETS, DOCS} from './assets.js'
export function mobileStudio({library, showDevice, camera, photoNav, mini, renderTiles, MAX}) {
    const $ = id => document.getElementById(id)
    const body = document.body
    const screen = matchMedia('(max-width: 699px), (max-width: 980px) and (max-height: 530px)')
    const icon = name => '<i data-lucide="' + name + '"></i>'
    const btn = (id, glyph, label, caption = '') =>
        '<button id="' + id + '" title="' + label + '" aria-label="' + label + '">' + icon(glyph) + caption + '</button>'
    const tabs = [
        ['models', 'box', 'Models'],
        ['lights', 'lightbulb', 'Lights'],
        ['camera', 'camera', 'Camera'],
        ['set', 'layers-3', 'Studio'],
        ['shots', 'images', 'Shots'],
    ]
    const tray = document.createElement('section'),
        dock = document.createElement('nav'),
        tools = document.createElement('div')
    tray.id = 'tray'
    dock.id = 'dock'
    tools.id = 'touchTools'
    dock.setAttribute('aria-label', 'Studio tools')
    dock.innerHTML = tabs
        .map(([id, glyph, name]) => '<button data-tab="' + id + '" aria-controls="tray">' + icon(glyph) + name + '</button>')
        .join('')
    tools.innerHTML =
        btn('touchPan', 'hand', 'Pan both views', 'Pan') +
        btn('touchReset', 'maximize', 'Reset current view') +
        '<span class="spacer"></span>' +
        btn('touchMenu', 'ellipsis', 'More tools')
    const card = (name, top, bottom) =>
        '<section id="touch-' + name + '"><div class="dockRow">' + top + '</div><div class="filmstrip">' + bottom + '</div></section>'
    tray.innerHTML =
        '<button id="grip" aria-label="Collapse tray"></button>' +
        card('models', btn('allModels', 'grid-2x2', 'Browse all models', 'All') + '<span class="spacer"></span>', '') +
        card('lights', btn('allLights', 'sliders-horizontal', 'All lighting presets', 'Presets') + '<span class="spacer"></span>', '') +
        card(
            'camera',
            btn('precision', 'sliders-horizontal', 'Camera settings', 'Adjust') + '<span class="spacer"></span>',
            [35, 50, 72, 85, 100, 135].map(n => '<button data-focal="' + n + '">' + n + '<small>mm</small></button>').join('')
        ) +
        card(
            'set',
            btn('surfaces', 'palette', 'Surfaces and studio settings', 'Surfaces') + '<span class="spacer"></span>',
            [
                ['auto', 'Auto', ''],
                ['Tabletop', 'Atelier', 'atelier'],
                ['Light box', 'Lightbox', 'jewelry'],
                ['Studio', 'Loft', 'loft'],
                ['Soundstage', 'Stage', 'bay'],
            ]
                .map(
                    ([id, name, pic]) =>
                        '<button data-space="' +
                        id +
                        '">' +
                        (pic ? '<img alt="" loading="lazy" src="' + ASSETS + 'studios/' + pic + '-v61.jpg">' : icon('scan')) +
                        '<span>' +
                        name +
                        '</span></button>'
                )
                .join('')
        ) +
        card('shots', '<span class="spacer"></span>', '')
    const more = document.createElement('dialog')
    more.id = 'toolsMenu'
    more.innerHTML =
        '<div class="heading"><h2>More tools</h2><div class="spacer"></div>' +
        btn('hideTools', 'x', 'Close tools') +
        '</div><div id="actions"></div>'
    const actions = [
        ['find', 'search', 'Search studio'],
        ['import', 'folder-open', 'Import model'],
        ['repeatPNG', 'download', 'Repeat PNG'],
        ['new', 'image-plus', 'Save shot'],
        ['compare', 'columns-2', 'Compare'],
        ['spin', 'rotate-3d', 'Spin'],
        ['highlight', 'scan', 'Place highlight'],
        ['labels', 'tags', 'Set labels'],
        ['detail', 'scan-search', 'Inspect gear'],
        ['saveProject', 'cloud-upload', 'Save project'],
        ['projects', 'folder', 'Projects'],
        ['help', 'circle-help', 'Help'],
    ]
    const homes = new Map()
    let current = 'models',
        collapsed = false
    const selected = () => !!body.classList.contains('edit') || !$('library').hidden
    function move(id, dest, before = null) {
        const el = $(id),
            mark = document.createComment(id)
        el.before(mark)
        homes.set(el, mark)
        dest.insertBefore(el, before)
    }
    function setup() {
        $('work').append(tray)
        body.append(dock, more)
        $('views').after(tools)
        const row = t => $('touch-' + t).firstElementChild,
            strip = t => $('touch-' + t).lastElementChild
        const header = document.querySelector('header')
        move('find', header, header.firstChild)
        move('import', strip('models'))
        move('modelTray', strip('models'))
        for (const id of ['sizeNow', 'finishNow', 'keepRig']) move(id, row('models'))
        for (const id of ['lampNow', 'muteNow', 'powerNow', 'editLamp']) move(id, row('lights'))
        $('evNow').parentElement.id = 'evReading'
        move('evReading', row('lights'), $('editLamp'))
        move('looks', strip('lights'))
        strip('lights').onscroll = renderTiles
        for (const [tab] of tabs)
            strip(tab).onwheel = e => {
                const el = e.currentTarget
                if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    e.preventDefault()
                    el.scrollLeft += e.deltaY
                }
            }
        for (const id of ['lock', 'compose', 'aspect']) move(id, row('camera'))
        move('pickStage', row('set'))
        for (const id of ['new', 'spin', 'restore']) move(id, row('shots'))
        move('shots', strip('shots'))
        move('undo', tools, $('touchPan'))
        move('redo', tools, $('touchPan'))
        move('compare', tools, $('touchMenu'))
        move('liveTrace', tools, $('touchMenu'))
        // The active subject also opens the full model browser.
        const title = $('touchTitle') || document.createElement('button')
        title.id = 'touchTitle'
        title.title = 'Browse models'
        title.onclick = () => openLibrary('models')
        header.insertBefore(title, $('modes'))
        window.lucide.createIcons()
    }
    function sync() {
        if (!screen.matches || !tray.isConnected) return
        $('touchTitle').textContent = $('project').textContent
        const active = selected()
        body.classList.toggle('hasPanel', active)
        if (!active && body.classList.contains('largePanel')) body.classList.remove('largePanel')
        tray.hidden = active || collapsed
        for (const b of dock.children) {
            b.setAttribute('aria-pressed', String(current === b.dataset.tab && (!collapsed || active)))
            $('touch-' + b.dataset.tab).hidden = b.dataset.tab !== current
        }
        tray.querySelectorAll('[data-focal]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.focal === camera()?.lens)))
        tray.querySelectorAll('[data-space]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.space === $('pickStage').value)))
        $('touchPan').setAttribute(
            'aria-pressed',
            String($('orbit').classList.contains('panning') && $('gate').classList.contains('panning'))
        )
        $('editLamp').title = 'Adjust ' + ($('lampNow').selectedOptions[0]?.text || 'light')
        document.querySelector('#properties h2').textContent = $('cameraRow').classList.contains('on') ? 'Camera' : 'Lighting'
        $('powerNow').title = $('evNow').value + ' EV'
    }
    function closePanel() {
        body.classList.remove('edit', 'largePanel')
        library('')
    }
    function openLibrary(name) {
        current = name
        collapsed = false
        body.classList.remove('edit')
        library(name)
        $('contents').scrollTop = 0
        sync()
    }
    function choose(name) {
        const fold = name === current && !selected() && !collapsed
        closePanel()
        current = name
        collapsed = fold
        sync()
        if (collapsed) return
        requestAnimationFrame(() => {
            const item = tray.querySelector('section:not([hidden]) .filmstrip :is([aria-pressed=true],.on)')
            item?.scrollIntoView({block: 'nearest', inline: 'nearest'})
            if (current === 'lights') renderTiles()
        })
    }
    function menu() {
        $('actions').innerHTML =
            actions
                .filter(([id]) => !$(id).hidden)
                .filter(([id]) => !['detail', 'labels'].includes(id) || body.dataset.mode !== 'shot')
                .map(
                    ([id, glyph, label]) =>
                        '<button data-for="' +
                        id +
                        '" class="' +
                        ($(id).classList.contains('on') ? 'on' : '') +
                        '">' +
                        icon(glyph) +
                        label +
                        '</button>'
                )
                .join('') +
            '<a href="' +
            DOCS +
            'uploads/index.html" target="_blank">' +
            icon('list-checks') +
            'Cloud log</a><a href="' +
            DOCS +
            'studios/index.html" target="_blank">' +
            icon('book-open') +
            'Studio guide</a>'
        window.lucide.createIcons()
        more.showModal()
    }
    function start() {
        body.classList.toggle('handset', screen.matches)
        if (!screen.matches) {
            if (!tray.isConnected) return
            more.close()
            for (const [el, mark] of homes) mark.replaceWith(el)
            homes.clear()
            document.querySelector('#properties h2').textContent = 'Equipment'
            $('touchTitle').remove()
            tray.remove()
            dock.remove()
            tools.remove()
            more.remove()
            body.classList.remove('hasPanel', 'largePanel', 'edit')
            library(body.dataset.mode === 'shot' && innerWidth > 970 ? 'lights' : '')
            return
        }
        if (!tray.isConnected) setup()
        closePanel()
        sync()
        $('touchMenu').onclick = menu
        $('hideTools').onclick = () => more.close()
        more.onclick = e => {
            const id = e.target.closest('[data-for]')?.dataset.for
            if (id) {
                more.close()
                if (id === 'highlight' && body.dataset.mode === 'set') document.querySelector('#modes [data-mode=shot]').click()
                $(id).click()
            } else if (e.target === more) more.close()
        }
        $('touchPan').onclick = () => {
            const pan = $('touchPan').getAttribute('aria-pressed') !== 'true'
            photoNav.switchTo(pan)
            mini.nav.switchTo(pan)
            sync()
        }
        $('touchReset').onclick = () => (body.dataset.mode === 'set' ? $('setHome').click() : photoNav.action('reset'))
        const grip = $('grip')
        grip.onclick = () => {
            collapsed = true
            sync()
        }
        grip.onpointerdown = e => {
            grip.setPointerCapture(e.pointerId)
            grip.dataset.start = e.clientY
        }
        grip.onpointerup = e => {
            if (e.clientY - Number(grip.dataset.start) > 22) {
                collapsed = true
                sync()
            }
        }
        $('allModels').onclick = () => openLibrary('models')
        $('allLights').onclick = () => openLibrary('lights')
        $('precision').onclick = () => showDevice(MAX)
        $('surfaces').onclick = () => openLibrary('set')
    }
    dock.onclick = e => {
        const b = e.target.closest('[data-tab]')
        if (b) choose(b.dataset.tab)
    }
    tray.addEventListener('click', e => {
        const b = e.target.closest('[data-space],[data-focal]')
        if (!b) return
        const field = $(b.dataset.space ? 'pickStage' : 'lensNow')
        field.value = b.dataset.space || b.dataset.focal
        field.dispatchEvent(new Event('change', {bubbles: true}))
        sync()
    })
    // Give scrolling to the content, reserving the panel title for resizing.
    for (const heading of [$('library').firstElementChild, $('properties').firstElementChild]) {
        const expand = document.createElement('button')
        expand.className = 'expandPane'
        expand.innerHTML = icon('chevrons-up-down')
        expand.setAttribute('aria-label', 'Resize panel')
        heading.querySelector('h2').after(expand)
        expand.onclick = () => body.classList.toggle('largePanel')
        let startY
        heading.addEventListener('pointerdown', e => {
            if (!screen.matches || e.target.closest('button')) return
            startY = e.clientY
            heading.setPointerCapture(e.pointerId)
        })
        heading.addEventListener('pointerup', e => {
            if (startY == null) return
            const dy = e.clientY - startY
            startY = null
            if (dy < -25) body.classList.add('largePanel')
            if (dy > 25) {
                if (body.classList.contains('largePanel')) body.classList.remove('largePanel')
                else closePanel()
            }
        })
        heading.addEventListener('pointercancel', () => (startY = null))
    }
    new ResizeObserver(() => {
        if (screen.matches && current === 'lights') renderTiles()
    }).observe(tray)
    const changes = new MutationObserver(sync)
    for (const el of [body, $('library'), $('gate'), $('orbit')])
        changes.observe(el, {attributes: true, attributeFilter: el === body ? ['class', 'data-mode'] : ['hidden', 'class']})
    changes.observe($('project'), {childList: true})
    screen.addEventListener('change', start)
    start()
    return {
        sync,
        device(i) {
            if (screen.matches) {
                current = i === MAX ? 'camera' : 'lights'
                collapsed = false
                sync()
            }
        },
        openLibrary,
    }
}
