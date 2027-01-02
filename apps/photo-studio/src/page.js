// What every part of the page uses: find and draw elements, tell the person something, hand them a file.
export const $ = id => document.getElementById(id)
export const all = selector => [...document.querySelectorAll(selector)]
/** Draws the `<i data-lucide="name">` added since the last call. */
export const icons = () => window.lucide.createIcons()
export const html = (id, content) => ($(id).innerHTML = content)
export const button = (id, label, icon = '', css = '') =>
    `<button class="${css}" id="${id}">${icon ? `<i data-lucide="${icon}"></i>` : ''}${label}</button>`
/** Whether the page is a phone's: it has a layout of its own (mobile.js, mobile.css). */
export const phone = matchMedia('(max-width: 699px), (max-width: 980px) and (max-height: 530px)')
const FULL = 'studio-full'
const ASKS = ['start', 'goal', 'model', 'rig', 'surface', 'view', 'compare', 'inspect', 'template', 'trace', 'preset']
/**
 * Puts the screen in the address, so a reload stays on it, and remembers it for the first page's Continue. `asks`: what opens the same
 * again, while nobody touched it and it is kept nowhere else.
 */
export function setScreen(quick, asks = {}) {
    const url = new URL(location.href)
    for (const key of ASKS) url.searchParams.delete(key)
    url.searchParams.set('quick', quick ? '1' : '0')
    for (const [key, value] of Object.entries(asks)) url.searchParams.set(key, value)
    history.replaceState(null, '', url)
    rememberScreen(quick)
}
/** The screen the person is on, for Continue on the first page */
export function rememberScreen(quick) {
    try {
        localStorage.setItem(FULL, quick ? '' : '1')
    } catch {
        // no storage in a sandboxed preview: Continue opens Quick edit
    }
}
/** What the link of this page asks for, to keep it in the address */
export function linkAsks() {
    const params = new URLSearchParams(location.search)
    return Object.fromEntries(ASKS.filter(key => key !== 'start' && params.has(key)).map(key => [key, params.get(key)]))
}
/** The person changed something: a reload opens their work from here on, not the link they came with. */
export function forgetLink() {
    const params = new URLSearchParams(location.search)
    if (ASKS.some(key => params.has(key))) setScreen(params.get('quick') === '1')
}
export function wasFullStudio() {
    try {
        return !!localStorage.getItem(FULL)
    } catch {
        return false
    }
}
export const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

let hideToast
/** A note for a moment. `action`: [label, what it does], a button in it; it stays longer then. */
export function toast(text, action) {
    $('toast').textContent = text
    if (action) {
        const b = document.createElement('button')
        b.textContent = action[0]
        b.onclick = () => {
            $('toast').hidden = true
            action[1]()
        }
        $('toast').append(b)
    }
    $('toast').hidden = false
    clearTimeout(hideToast)
    hideToast = setTimeout(() => ($('toast').hidden = true), action ? 7000 : 3150)
}

export function modal(title, content) {
    $('dialogTitle').textContent = title
    html('dialogBody', content)
    icons()
    $('dialog').showModal()
}
export const closeModal = () => $('dialog').close()

let exported = () => {}
/** `fn(blob, file)` is told of each photo, film and map the person saves. */
export const onExport = fn => (exported = fn)
/** Downloads the file. */
export function save(blob, file) {
    if (!blob) throw Error('Unable to make file')
    exported(blob, file)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
