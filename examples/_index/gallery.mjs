import {bindRoughness} from './roughness.mjs'

const $ = selector => document.querySelector(selector)
const browser = $('#browser')
const gallery = $('#gallery')
const input = $('#filterInput')
const playground = $('#playground')
const iframe = $('#example-iframe')
const status = $('#editor-status')
const small = matchMedia('(max-width: 800px)')
const icon = path => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`
const bookmark = 'M6 3h12v18l-6-4-6 4z'
const cube = 'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10'

// Which examples exist and their categories: the index below (examples/index.html). Their pictures: the catalog's
// example rows, `threepipe/example-<folder>` (kind page, tag example: a still, a hover video, the credit), matched by
// folder. A row of another key with tag `example` is a catalog-only showcase: listed in the category its tags name
// (as scripts/sample-assets/examples-list.mjs tags them), opening its own page. An example without a row, or a row
// without previews, keeps the plain placeholder.
const CATALOG = 'https://cloud.threepipe.org/api/v1/catalog/'
const categoryTag = c => c.replace(/\(.*?\)/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const rows = new Map() // folder (or showcase key) → row
async function exampleRows() {
    const all = []
    let cursor
    do {
        const url = new URL(CATALOG + 'assets')
        url.search = new URLSearchParams({kind: 'page', tag: 'example', limit: '100', ...cursor ? {cursor} : {}})
        const response = await fetch(url)
        if (!response.ok) throw new Error('Catalog: ' + response.status)
        const page = await response.json()
        all.push(...page.items)
        cursor = page.next
    } while (cursor)
    return all
}
function creditOf(row) {
    // one name per author (a row lists a person once per role), without the tools
    const names = [...new Set((row.authors || []).filter(a => a.role !== 'tool').map(a => a.name))].join(', ')
    return [names, row.license].filter(Boolean).join(' · ')
}

function addPreview(card, link, item) {
    const row = rows.get(item.slug)
    const preview = document.createElement('div')
    preview.className = 'preview'
    preview.innerHTML = icon(cube)
    link.prepend(preview)
    if (!row) return
    const credit = creditOf(row)
    if (credit) {
        const a = document.createElement('a')
        a.textContent = credit
        a.title = row.label + ' — ' + credit
        a.href = 'https://cloud.threepipe.org/catalog?a=' + encodeURIComponent(row.key)
        a.className = 'credit'
        a.target = '_blank'
        a.rel = 'noopener'
        card.append(a)
    }
    if (!row.thumb_url) return
    const image = new Image()
    image.alt = ''
    image.decoding = 'async'
    image.loading = 'lazy'
    image.onload = () => preview.querySelector('svg')?.remove()
    image.src = row.thumb_url
    preview.append(image)
    if (!row.video_url) return
    const video = document.createElement('video')
    video.muted = video.loop = video.playsInline = true
    const stop = () => {
        video.pause()
        video.remove()
        video.removeAttribute('src')
        video.load()
    }
    link.onpointerenter = event => {
        if (event.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
        video.src = row.video_url
        preview.append(video)
        video.play().catch(() => video.remove())
    }
    link.onpointerleave = stop
    link.onclick = stop
}

// Light, dark or the system's: the docs' choice, in the key VitePress keeps it in (the site and /examples/ share an
// origin), so a choice in either carries over. 'auto' (or none) follows the system, as VitePress's appearance: true.
const APPEARANCE = 'vitepress-theme-appearance'
const system = matchMedia('(prefers-color-scheme: dark)')
const THEMES = {
    auto: ['System theme', 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18'],
    light: ['Light theme', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'],
    dark: ['Dark theme', 'M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z'],
}
let appearance = 'auto'
try { appearance = THEMES[localStorage.getItem(APPEARANCE)] ? localStorage.getItem(APPEARANCE) : 'auto' } catch { /* a sandboxed preview */ }
function applyTheme() {
    const dark = appearance === 'dark' || appearance === 'auto' && system.matches
    document.documentElement.classList.toggle('dark', dark)
    window.monaco?.editor.setTheme(dark ? 'tp-dark' : 'tp-light')
    const [label, path] = THEMES[appearance], button = $('#theme')
    button.innerHTML = icon(path)
    button.title = label + ' (click to change)'
    button.setAttribute('aria-label', label + ', click for the next one')
}
$('#theme').onclick = () => {
    appearance = {auto: 'light', light: 'dark', dark: 'auto'}[appearance]
    try { localStorage.setItem(APPEARANCE, appearance) } catch { /* kept for this page only */ }
    applyTheme()
}
system.addEventListener('change', applyTheme)
// another tab of the docs or the gallery changed it
window.addEventListener('storage', e => {
    if (e.key !== APPEARANCE) return
    appearance = THEMES[e.newValue] ? e.newValue : 'auto'
    applyTheme()
})
applyTheme()

// Opaque previews on files.threepipe.org cannot read localStorage.
const memory = new Map()
function read(key) {
    if (memory.has(key)) return memory.get(key)
    try { return localStorage.getItem(key) } catch { return null }
}
function write(key, value) {
    memory.set(key, value)
    try {
        if (value === null) localStorage.removeItem(key)
        else localStorage.setItem(key, value)
    } catch { /* keep this session usable */ }
}
function list(key) {
    try {
        const value = JSON.parse(read(key))
        if (Array.isArray(value)) return value
    } catch { /* malformed browser data */ }
    return []
}

const saved = new Set(list('tp-examples-saved'))
const recent = list('tp-examples-recent')
const custom = list('tp-examples-custom')
const entries = new Map()
const categories = []
let filter = 'All examples'
let selected
let lastFocus
const href = ({slug}) => new URL('./' + slug + '/', location.href).href
for (const heading of $('#index').content.querySelectorAll('.category')) {
    const category = heading.textContent.trim()
    categories.push(category)
    for (const a of heading.nextElementSibling.querySelectorAll('li > a')) {
        const slug = a.getAttribute('href').slice(2, -1)
        entries.set(slug, {slug, category, label: a.textContent.trim()})
    }
}
// The catalog's rows: the cards are drawn without them first, then again with their previews.
exampleRows().then(items => {
    for (const row of items) {
        const folder = row.source === 'threepipe' && row.name.startsWith('example-') ? row.name.slice(8) : null
        if (folder) {
            if (entries.has(folder)) rows.set(folder, row) // a folder the index leaves out stays out
            continue
        }
        const category = categories.find(c => row.tags?.includes(categoryTag(c))) ?? 'Showcase'
        if (!categories.includes(category)) {
            categories.push(category)
            addFilter(category)
        }
        rows.set(row.key, row)
        entries.set(row.key, {slug: row.key, category, label: row.label, url: row.url})
    }
    for (const item of entries.values()) cards.delete(item)
    if (selected) renderList()
    else render()
}, error => console.warn('Example previews unavailable', error))

function register(example) {
    const item = {slug: example.id, label: example.label, category: 'Custom', custom: true}
    entries.set(item.slug, item)
    return item
}
custom.forEach(register)
function forget(item) {
    if (!confirm('Delete your copy of ' + item.label + '?')) return
    entries.delete(item.slug)
    custom.splice(custom.findIndex(c => c.id === item.slug), 1)
    write('tp-examples-custom', JSON.stringify(custom))
    write('tp-examples-custom-' + item.slug, null)
    saved.delete(item.slug)
    write('tp-examples-saved', JSON.stringify([...saved]))
    render()
    renderList()
}

// Keep the same nodes, bookmarks and decoded thumbnails across searches.
const cards = new WeakMap()
function exampleCard(item) {
    if (cards.has(item)) return cards.get(item)
    const {label, slug, category} = item
    const node = document.createElement('div')
    node.className = 'example' + (item.custom ? ' custom' : '')
    const link = document.createElement('a')
    link.href = item.url ?? '#' + slug + '/' // a showcase opens its own page
    const name = document.createElement('strong')
    name.textContent = label
    name.title = label
    const detail = document.createElement('small')
    detail.textContent = category === 'Realistic Rendering (webgi)' ? 'WebGI · Rendering' : category
    link.append(name, detail)
    const actions = document.createElement('div')
    actions.className = 'example-actions'
    const mark = document.createElement('button')
    mark.innerHTML = icon(bookmark)
    mark.title = 'Save example'
    mark.setAttribute('aria-label', 'Save ' + label)
    mark.setAttribute('aria-pressed', saved.has(slug))
    mark.onclick = () => {
        if (saved.has(slug)) saved.delete(slug)
        else saved.add(slug)
        write('tp-examples-saved', JSON.stringify([...saved]))
        mark.setAttribute('aria-pressed', saved.has(slug))
        if (filter === 'Saved') render()
    }
    actions.append(mark)
    if (item.custom) {
        const remove = document.createElement('button')
        remove.innerHTML = icon('M5 5l14 14M5 19 19 5')
        remove.setAttribute('aria-label', 'Delete ' + label)
        remove.onclick = () => forget(item)
        actions.append(remove)
    }
    node.append(link, actions)
    addPreview(node, link, item) // the credit goes after the link, over its preview
    cards.set(item, node)
    return node
}

function render() {
    const query = input.value.toLowerCase().trim()
    const all = filter === 'Recently viewed' ? recent.map(id => entries.get(id)).filter(Boolean) : [...entries.values()]
    const matches = all.filter(({slug, label, category}) =>
        (filter === 'All examples' || filter === 'Recently viewed' || filter === category || filter === 'Saved' && saved.has(slug)) &&
        (label + ' ' + category + ' ' + slug).toLowerCase().includes(query))
    for (const media of gallery.querySelectorAll('video')) media.closest('a').onpointerleave()
    $('#match-count').textContent = query ? matches.length : '/'
    $('#results').replaceChildren(...matches.map(exampleCard))
    $('#empty').hidden = matches.length !== 0
    for (const button of document.querySelectorAll('#filters button')) {
        button.setAttribute('aria-pressed', button.textContent === filter)
        button.hidden = button.textContent === 'Custom' && !custom.length
    }
}

function addFilter(label, shape) {
    const button = document.createElement('button')
    if (shape) button.innerHTML = icon(shape)
    button.append(label)
    button.onclick = () => {
        filter = label
        gallery.scrollTop = 0
        render()
    }
    $('#filters').append(button)
}
addFilter('All examples', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z')
addFilter('Saved', bookmark)
addFilter('Recently viewed', 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2')
$('#filters').insertAdjacentHTML('beforeend', '<h2>Categories</h2>')
for (const category of categories) addFilter(category)
input.onkeydown = event => {
    if (event.isComposing) return
    if (event.key === 'Enter') gallery.querySelector('.example > a')?.click()
    if (event.key === 'Escape') {
        event.preventDefault()
        input.value = ''
        input.oninput()
    }
}
input.oninput = () => {
    const url = new URL(location.href)
    if (input.value) url.searchParams.set('q', input.value)
    else url.searchParams.delete('q')
    history.replaceState(null, '', url)
    gallery.scrollTop = 0
    render()
}
$('#empty button').onclick = () => {
    filter = 'All examples'
    input.value = ''
    input.oninput()
}

// Defer editor downloads until an example is opened. Keep scripts in their
// original order so the classic bundles see the right AMD environment.
function script(src) {
    return new Promise((resolve, reject) => {
        const el = document.createElement('script')
        el.onload = resolve
        el.onerror = reject
        el.src = src
        document.head.append(el)
    })
}
async function initEditor() {
    const {setupCodeEditor} = await import('./editor/setup.mjs')
    await Promise.all([
        script('https://cdn.jsdelivr.net/npm/pako@2.1.0/dist/pako.min.js'),
        script('https://cdn.jsdelivr.net/npm/js-untar@2.0.0/build/dist/untar.min.js'),
    ])
    await script('https://unpkg.com/monaco-editor@0.52.2/min/vs/loader.js')
    await Promise.all([
        script('https://unpkg.com/monacopilot@1.2.7/dist/index.global.js'),
        script('https://unpkg.com/monaco-tm@0.1.0/dist/index.global.js'),
    ])
    const setExample = setupCodeEditor(iframe)
    bindRoughness(await window.monacoPromise, iframe)
    return setExample
}
let editorPromise
let editing
/** The editor is for another example than the one that is open: a build that ends later must not replace that one */
function leaveEditor() {
    editing = null
    editorPromise?.then(setExample => setExample.cancel(), () => {})
}
async function edit(item) {
    if (editing === item) return
    editing = item
    status.hidden = false
    status.textContent = 'Loading editor…'
    try {
        editorPromise ??= initEditor()
        const setExample = await editorPromise
        if (editing !== item) return
        await setExample(href(item), [...entries.values()].filter(e => !e.url).map(href), item.custom ? read('tp-examples-custom-' + item.slug) : null,
            (id, old, content) => {
                const example = {id, label: item.label + id.slice(old.length).replaceAll('-', ' '), href: href({slug:id})}
                custom.push(example)
                write('tp-examples-custom', JSON.stringify(custom))
                write('tp-examples-custom-' + id, content)
                // The editor already switched to this copy. Don't reload the iframe.
                selected = editing = register(example)
                title(selected)
                renderList()
                location.hash = id + '/'
            }, (id, content) => write('tp-examples-custom-' + id, content))
        if (editing === item) {
            status.hidden = !!$('.codefile')
            status.textContent = 'No editable source for this example.'
        }
    } catch (error) {
        console.warn('Example editor unavailable', error)
        if (editing === item) status.textContent = 'Editor unavailable. Open the standalone example to see its source.'
    }
}
// The list and the code next to an example. On a large screen the list is open and the code is not, until one opens it;
// both stay as one leaves them. On a small screen the example has all of it. The editor loads when the code is first open.
const openPanes = {list: read('tp-examples-list') !== '0', code: read('tp-examples-code') === '1'}
function showPanes() {
    for (const pane of ['list', 'code']) playground.classList.toggle(pane, openPanes[pane] && (!small.matches || openPanes.small === pane))
    for (const button of document.querySelectorAll('.toggle-code')) button.setAttribute('aria-pressed', playground.classList.contains('code'))
    if (selected && playground.classList.contains('code')) edit(selected)
}
function togglePane(pane, open = !playground.classList.contains(pane)) {
    openPanes[pane] = open
    openPanes.small = open ? pane : undefined
    if (!small.matches) write('tp-examples-' + pane, open ? '1' : '0')
    showPanes()
    if (pane === 'list' && open) markSelected()
}
small.addEventListener('change', showPanes)

const listInput = $('#listInput'), rowsOf = new Map()
/** The list: every example that has a page here, by category */
function renderList() {
    rowsOf.clear()
    const query = listInput.value.toLowerCase().trim(), parts = []
    for (const category of new Set([...categories, 'Custom'])) {
        const items = [...entries.values()].filter(e => e.category === category && !e.url && (e.label + ' ' + category + ' ' + e.slug).toLowerCase().includes(query))
        if (!items.length) continue
        const heading = document.createElement('h2')
        heading.textContent = category
        parts.push(heading)
        for (const item of items) {
            const a = document.createElement('a'), picture = document.createElement('span'), name = document.createElement('span')
            a.href = '#' + item.slug + '/'
            a.title = item.label
            picture.className = 'thumb'
            const thumb = rows.get(item.slug)?.thumb_url
            if (thumb) {
                const image = new Image()
                image.alt = ''
                image.loading = 'lazy'
                image.decoding = 'async'
                image.src = thumb
                picture.append(image)
            } else picture.innerHTML = icon(cube)
            name.textContent = item.label
            a.append(picture, name)
            rowsOf.set(item.slug, a)
            parts.push(a)
        }
    }
    $('#list').replaceChildren(...parts)
    markSelected()
}
function markSelected() {
    for (const [slug, a] of rowsOf) {
        const on = slug === selected?.slug
        a.classList.toggle('selected', on)
        if (!on) {
            a.removeAttribute('aria-current')
            continue
        }
        a.setAttribute('aria-current', 'page')
        const box = a.getBoundingClientRect(), all = $('#list').getBoundingClientRect()
        if (box.top < all.top || box.bottom > all.bottom) a.scrollIntoView({block: 'center'})
    }
}
/** The example before or after this one in the list */
function step(by) {
    const slugs = [...rowsOf.keys()], at = slugs.indexOf(selected?.slug), next = slugs[at < 0 ? 0 : at + by]
    if (next) location.hash = next + '/'
}
listInput.oninput = renderList
listInput.onkeydown = event => {
    if (event.key === 'Escape') {
        listInput.value = ''
        renderList()
    }
    if (event.key === 'Enter' && rowsOf.size) location.hash = [...rowsOf.keys()][0] + '/'
}
function title(item) {
    document.title = item.label + ' · threepipe'
    $('#title').textContent = item.label
    iframe.title = item.label
    $('#standalone').hidden = !!item.custom
    $('#standalone').href = href(item)
}

let scroll = 0
function route() {
    const slug = location.hash.slice(1).replace(/\/$/, '')
    const item = entries.get(slug)
    if (item && selected === item) return
    if (!browser.hidden) {
        scroll = gallery.scrollTop
        lastFocus = document.activeElement
    }
    if (editing !== item) leaveEditor()
    browser.hidden = !!item
    playground.hidden = !item
    selected = item
    if (!item) {
        iframe.removeAttribute('srcdoc')
        iframe.removeAttribute('src')
        document.title = 'threepipe Examples'
        input.value = new URLSearchParams(location.search).get('q') || ''
        render()
        gallery.scrollTop = scroll
        if (lastFocus?.hash) {
            const link = [...gallery.querySelectorAll('a')].find(a => a.hash === lastFocus.hash)
            link?.focus({preventScroll: true})
        }
        return
    }
    title(item)
    const index = recent.indexOf(slug)
    if (index !== -1) recent.splice(index, 1)
    recent.unshift(slug)
    recent.length = Math.min(recent.length, 24)
    write('tp-examples-recent', JSON.stringify(recent))
    if (item.custom) {
        iframe.removeAttribute('src')
        iframe.srcdoc = read('tp-examples-custom-' + slug) || ''
    } else {
        // in place of the last one: a new `src` would be one more step for the back button
        if (iframe.hasAttribute('src') && !iframe.hasAttribute('srcdoc')) iframe.contentWindow.location.replace(href(item))
        else {
            iframe.removeAttribute('srcdoc')
            iframe.src = href(item)
        }
    }
    openPanes.small = undefined
    showPanes()
    if (rowsOf.size) markSelected()
    else renderList()
}
for (const back of document.querySelectorAll('.back')) back.onclick = () => { location.hash = '' }
for (const button of document.querySelectorAll('.toggle-code')) button.onclick = () => togglePane('code')
$('#close-code').onclick = () => togglePane('code', false)
$('#hide-list').onclick = () => togglePane('list', false)
$('#show-list').onclick = () => togglePane('list', true)
$('#previous').onclick = () => step(-1)
$('#next').onclick = () => step(1)
window.addEventListener('hashchange', route)
window.addEventListener('keydown', event => {
    if (event.target.matches('input, textarea, [contenteditable=true]')) return
    if (selected && event.key === '.') togglePane('code')
    if (selected && event.key === ',') togglePane('list')
    if (selected && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        step(event.key === 'ArrowDown' ? 1 : -1)
    }
    if (!selected && (event.key === '/' || (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        event.preventDefault()
        input.focus()
    }
})
route()
