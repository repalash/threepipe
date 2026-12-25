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

// Keep the same link inventory for local builds and the published examples.
// Only curated entries get artwork. The rest stay searchable as compact rows.
const covers = new Map([
    ['ssgi-plugin', 'shots/ssgi.webp'],
    ['studio-reflections', 'home/coupe.webp'],
    ['studio-lamp', 'home/lamp.webp'],
    ['glass-gallery', 'GlassVaseFlowers'],
    ['gltf-khr-material-variants-plugin', 'MaterialsVariantsShoe'],
    ['gltf-load', 'ChronographWatch'],
    ['bloom-plugin', 'DamagedHelmet'],
    ['transmission-plugin', 'MosquitoInAmber'],
    ['tweakpane-editor', 'shots/tweakpane.webp'],
    ['ssao-plugin', 'shots/ssao.webp'],
    ['r3f-router-transitions-demo', 'shots/router.webp'],
])
const previews = new Map()
async function catalogPreview(name) {
    const response = await fetch('https://cloud.threepipe.org/api/v1/catalog/assets/khronos/' + name)
    if (!response.ok) throw new Error('No catalog entry for ' + name)
    const asset = await response.json()
    if (!asset.thumb_url || !asset.license || !asset.commercial) return null
    return asset
}

function addPreview(card, link, slug) {
    const source = covers.get(slug)
    const preview = document.createElement('div')
    preview.className = 'preview'
    preview.innerHTML = icon(cube)
    link.prepend(preview)
    const image = new Image()
    image.alt = ''
    image.decoding = 'async'
    image.loading = 'lazy'
    function fallback() {
        covers.delete(slug)
        cards.delete(entries.get(slug))
        render()
    }
    image.onerror = fallback
    image.onload = () => preview.querySelector('svg')?.remove()
    preview.append(image)
    if (source.startsWith('home/')) {
        image.className = 'studio'
        const file = source.slice(5)
        image.src = 'https://files.threepipe.org/a/db7d18dc4fac0e5a/' + file
        // Load the 16-view sheet on first interaction, never on a touch scroll.
        const motion = matchMedia('(prefers-reduced-motion: no-preference)')
        const turn = document.createElement('span')
        turn.className = 'turn ' + slug
        const sheet = new Image()
        sheet.onload = () => {
            turn.style.backgroundImage = 'url(' + sheet.src + ')'
            turn.classList.add('ready')
        }
        link.onpointermove = event => {
            if (!motion.matches || event.pointerType !== 'mouse') return
            const box = preview.getBoundingClientRect()
            const frame = Math.max(0, Math.min(15, Math.round(15 * (event.clientX - box.left) / box.width)))
            if (!turn.parentNode) {
                if (!sheet.src) sheet.src = 'https://files.threepipe.org/a/b3252bb01ac63830/' + file
                preview.append(turn)
            }
            turn.style.backgroundPosition = (frame % 4 * 100 / 3) + '% ' + (Math.floor(frame / 4) * 100 / 3) + '%'
        }
        link.onpointerleave = () => turn.remove()
        return
    }
    if (source.startsWith('shots/')) {
        image.src = 'https://files.threepipe.org/a/b5b9fa1633fcf0fe/' + source.slice(6)
        return
    }
    if (!previews.has(source)) previews.set(source, catalogPreview(source).catch(() => null))
    previews.get(source).then(asset => {
        if (!asset) return fallback()
        const credit = document.createElement('a')
        const names = (asset.authors || []).map(a => a.name).join(', ')
        if (asset.attribution && !names) return fallback()
        credit.textContent = [names, asset.license].filter(Boolean).join(' · ')
        credit.title = asset.label + ' — ' + credit.textContent
        credit.href = asset.source_url || 'https://cloud.threepipe.org/catalog'
        credit.className = 'credit'
        credit.target = '_blank'
        credit.rel = 'noopener'
        card.append(credit)
        image.className = 'catalog'
        image.src = asset.thumb_url
        if (!asset.video_url || matchMedia('(prefers-reduced-motion: reduce)').matches) return
        const video = document.createElement('video')
        video.muted = video.loop = video.playsInline = true
        const stop = () => {
            video.pause()
            video.remove()
            video.removeAttribute('src')
            video.load()
        }
        link.onpointerenter = event => {
            if (event.pointerType !== 'mouse') return
            video.src = asset.video_url
            preview.append(video)
            video.play().catch(() => video.remove())
        }
        link.onpointerleave = stop
        link.onclick = stop
    })
}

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
}

// Keep the same nodes, bookmarks and decoded thumbnails across searches.
const cards = new WeakMap()
function exampleCard(item) {
    if (cards.has(item)) return cards.get(item)
    const {label, slug, category} = item
    const node = document.createElement('div')
    node.className = 'example' + (item.custom ? ' custom' : '')
    const link = document.createElement('a')
    link.href = '#' + slug + '/'
    const name = document.createElement('strong')
    name.textContent = ({
        'ssgi-plugin': 'Global illumination',
        'glass-gallery': 'Glass gallery',
        'gltf-khr-material-variants-plugin': 'Material variants',
    })[slug] || label
    name.title = label
    const detail = document.createElement('small')
    detail.textContent = category === 'Realistic Rendering (webgi)' ? 'WebGI · Rendering' : category
    link.append(name, detail)
    if (covers.has(slug)) addPreview(node, link, slug)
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
    cards.set(item, node)
    return node
}

function render() {
    const query = input.value.toLowerCase().trim()
    const all = filter === 'Recently viewed' ? recent.map(id => entries.get(id)).filter(Boolean) : [...entries.values()]
    const matches = all.filter(({slug, label, category}) =>
        (filter === 'All examples' || filter === 'Recently viewed' || filter === category || filter === 'Saved' && saved.has(slug)) &&
        (label + ' ' + category + ' ' + slug).toLowerCase().includes(query))
    const featured = filter === 'Recently viewed' ? [] : [...covers.keys()].map(id => entries.get(id)).filter(item => matches.includes(item))
    for (const media of gallery.querySelectorAll('video, .turn')) media.closest('a').onpointerleave()
    $('#featured').replaceChildren(...featured.map(exampleCard))
    $('#match-count').textContent = query ? matches.length : '/'
    $('#results').replaceChildren(...matches.filter(item => !featured.includes(item)).map(exampleCard))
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
        script('https://cdn.jsdelivr.net/npm/js-untar@2.0.0/build/dist/untar.js'),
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
async function edit(item) {
    if (editing === item) return
    editing = item
    status.hidden = false
    status.textContent = 'Loading editor…'
    try {
        editorPromise ??= initEditor()
        const setExample = await editorPromise
        if (editing !== item) return
        await setExample(href(item), [...entries.values()].map(href), item.custom ? read('tp-examples-custom-' + item.slug) : null,
            (id, old, content) => {
                const example = {id, label: item.label + id.slice(old.length).replaceAll('-', ' '), href: href({slug:id})}
                custom.push(example)
                write('tp-examples-custom', JSON.stringify(custom))
                write('tp-examples-custom-' + id, content)
                // The editor already switched to this copy. Don't reload the iframe.
                selected = editing = register(example)
                title(selected)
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
function showCode(open) {
    playground.classList.toggle('focus', !open)
    if (open) edit(selected)
}
function title(item) {
    document.title = item.label + ' · ThreePipe'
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
    browser.hidden = !!item
    playground.hidden = !item
    selected = item
    if (!item) {
        editing = null
        iframe.removeAttribute('srcdoc')
        iframe.removeAttribute('src')
        document.title = 'ThreePipe Examples'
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
        iframe.removeAttribute('srcdoc')
        iframe.src = href(item)
    }
    showCode(!small.matches)
}
for (const back of document.querySelectorAll('.back')) back.onclick = () => { location.hash = '' }
$('#show-code').onclick = () => showCode(true)
$('#toggle-code').onclick = () => showCode(false)
window.addEventListener('hashchange', route)
window.addEventListener('keydown', event => {
    if (event.target.matches('input, textarea, [contenteditable=true]')) return
    if (selected && event.key === '.') showCode(playground.classList.contains('focus'))
    if (!selected && (event.key === '/' || (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        event.preventDefault()
        input.focus()
    }
})
route()
