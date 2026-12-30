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
export const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

let hideToast
export function toast(text) {
    $('toast').textContent = text
    $('toast').hidden = false
    clearTimeout(hideToast)
    hideToast = setTimeout(() => ($('toast').hidden = true), 3150)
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
