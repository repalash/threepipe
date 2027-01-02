/**
 * Reads a page like somebody who looks at it: which windows are open, what is written there, and what one can press. What something else covers one cannot
 * press. And it presses for real: whatever is in front at that point gets the click. It knows nothing of the game
 */
export interface Spot {x: number, y: number}
export interface Control {
    id: string
    el: HTMLElement
    kind: 'button' | 'switch' | 'text field' | 'slider' | 'list'
    /** All that is written on it */
    text: string
    /** Where one can press it */
    at: Spot
    on?: boolean
    off?: boolean
    value?: string
    /** The window or the part of the page that it is in */
    of: string
}
export interface OpenWindow {id: string, el: HTMLElement, text: string}

const line = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
let WINDOWS = 'main, section, dialog, [role=dialog]'
/** What on this page is a window that lies over the rest, and a part that belongs together (selectors) */
export function reads(isWindow: string) { WINDOWS = isWindow }
/** What nobody else shall read or press: `data-private` on it, or around it. What its own cursor says and asks is for the person too */
const isPrivate = (el: Element) => !!el.closest('[data-private], #agent-hand')

/** Nobody can press it now */
const isShut = (el: Element) => !!el.closest(':disabled, [aria-disabled=true]')

export function isVisible(el: Element): boolean {
    const r = el.getBoundingClientRect()
    return r.width > 3 && r.height > 3 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && (el as any).checkVisibility?.({visibilityProperty: true, opacityProperty: false}) !== false
}
/** A point where this gets the click, or nothing when all of it is covered */
export function pressAt(el: Element): Spot | undefined {
    const r = el.getBoundingClientRect(), a = {x: Math.max(1, r.left), y: Math.max(1, r.top)}, b = {x: Math.min(innerWidth - 1, r.right), y: Math.min(innerHeight - 1, r.bottom)}
    for (const [u, v] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.8], [0.12, 0.5], [0.88, 0.5]]) {
        const p = {x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * v}, hit = document.elementFromPoint(p.x, p.y)
        if (hit && (el === hit || el.contains(hit))) return p
    }
    return undefined
}
const nameOf = (el: Element) => {
    if (isPrivate(el)) return ''
    const head = el.matches('h1, h2, h3') ? el : el.querySelector('h1, h2, h3, legend')
    return line(el.getAttribute('aria-label')) || (head ? textOf(head as HTMLElement, 60) : '') || line(el.id)
}
/** What is written there, without what is private */
export function textOf(el: HTMLElement, longest: number, without = ''): string {
    if (isPrivate(el)) return ''
    const out: string[] = [], walk = (n: Node) => {
        if (n.nodeType === 3) out.push(n.textContent ?? '')
        else if (n instanceof HTMLElement && !n.hidden && !isPrivate(n) && n.tagName !== 'TEXTAREA' && !(without && n.matches(without)) && isVisible(n)) {
            out.push(' ')
            n.childNodes.forEach(walk)
            out.push(' ')
        }
    }
    walk(el)
    return line(out.join('')).slice(0, longest)
}

/** Everything that one can press, the way it is named on the page */
export function controls(): Control[] {
    const names = new Map<string, number>()
    return [...document.querySelectorAll<HTMLElement>('button, summary, input, textarea, select, [role=button], [role=switch], [role=checkbox], [role=tab]')].flatMap((el): Control[] => {
        if (isPrivate(el) || isShut(el) || !isVisible(el)) return []
        const at = pressAt(el)
        if (!at) return []
        const field = el.matches('input, textarea, select') ? el as HTMLInputElement : undefined, role = el.getAttribute('role'), list = el instanceof HTMLSelectElement ? el : undefined
        const kind = list ? 'list' : field?.type === 'range' ? 'slider' : role === 'switch' || role === 'checkbox' || /^(checkbox|radio)$/.test(field?.type ?? '') ? 'switch' : field && !/^(button|submit|reset|image)$/.test(field.type) ? 'text field' : 'button'
        const text = list ? [...list.options].map(o => o.text).join(' / ').slice(0, 300) : field && kind === 'button' ? line(field.value) : textOf(el, 160)
        // what is written on it itself, else the first word in it that says something
        const own = line([...el.childNodes].map(o => o.nodeType === 3 ? o.textContent : '').join(' ')), first = own || [...el.querySelectorAll<HTMLElement>('b, span')].map(o => textOf(o, 160)).find(Boolean) || ''
        const label = line(el.getAttribute('aria-label')) || field?.labels?.[0] && textOf(field.labels[0], 160) || line(field?.placeholder) || (list ? '' : (first.length > 1 ? first : text).slice(0, 40)) || line(el.title) || kind
        const n = (names.get(label) ?? 0) + 1
        names.set(label, n)
        const isOn = (el.getAttribute('aria-pressed') ?? el.getAttribute('aria-checked') ?? el.getAttribute('aria-selected')) === 'true' || el.classList.contains('on') || kind === 'switch' && !!field?.checked, box = el.closest(WINDOWS + ', [role=group]')
        const value = list ? list.selectedOptions[0]?.text ?? '' : field && (kind === 'slider' || kind === 'text field') && field.type !== 'password' ? field.value : undefined
        return [{id: n > 1 ? `${label} ${n}` : label, el, at, text, kind, of: box ? nameOf(box) : '', ...isOn ? {on: true} : {}, ...el.classList.contains('off') ? {off: true} : {}, ...value === undefined ? {} : {value}}]
    })
}
/** The windows that lie over the rest, the one in front first */
export const windows = (): OpenWindow[] => [...document.querySelectorAll<HTMLElement>(WINDOWS)].filter(el => !el.hidden && isVisible(el) && !isPrivate(el) && line(el.textContent)).reverse().map(el => ({id: nameOf(el.querySelector('h1, h2') ?? el) || nameOf(el), el, text: textOf(el, 700)}))
/** What is at this point of the page, and what that belongs to. `no`: why one cannot press it */
export function inFront(p: Spot): {el: Element | null, name: string, no?: string} {
    const el = document.elementFromPoint(p.x, p.y), box = el?.closest(WINDOWS), part = el?.closest('[aria-label], [role=group]')
    return {el, no: !el ? undefined : isPrivate(el) ? 'is only for the person to press' : isShut(el) ? 'cannot be pressed now' : undefined, name: box ? nameOf(box.querySelector('h1, h2') ?? box) || nameOf(box) : part ? nameOf(part) : ''}
}

/** The pointer of this hand */
const HAND = 77
/**
 * Sends it. Controls capture the pointer that presses (`setPointerCapture`), and a browser refuses that for one that it does not know. All events of this hand
 * go to where it pressed anyway, so for the time of the event the capture of it is a thing done
 */
function send(el: Element, e: PointerEvent) {
    const proto = Element.prototype, {setPointerCapture, releasePointerCapture} = proto
    proto.setPointerCapture = function(id) { if (id !== HAND) setPointerCapture.call(this, id) }
    proto.releasePointerCapture = function(id) { if (id !== HAND) releasePointerCapture.call(this, id) }
    try { el.dispatchEvent(e) } finally { Object.assign(proto, {setPointerCapture, releasePointerCapture}) }
}
/** A click at this point, on whatever is in front there */
export function press(p: Spot, how: {pointer: 'mouse' | 'touch', right?: boolean}) {
    const el = document.elementFromPoint(p.x, p.y)
    if (!el || isPrivate(el) || isShut(el)) return
    const button = how.right ? 2 : 0, all = {clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, pointerId: HAND, pointerType: how.pointer, isPrimary: true, button}
    send(el, new PointerEvent('pointerdown', {...all, buttons: how.right ? 2 : 1}))
    send(el, new PointerEvent('pointerup', {...all, buttons: 0}))
    // what is there may be the picture in a button: the click goes up to it, as a real one does
    if (!how.right) send(el, new PointerEvent('click', all))
}
/** Pressed here, moved along and let go of there. `at` gives the place at every moment; `along` moves the cursor to the next one */
export async function drag(along: (() => Promise<void>)[], at: () => Spot, pointer: 'mouse' | 'touch') {
    const from = at(), el = document.elementFromPoint(from.x, from.y)
    if (!el || isPrivate(el) || isShut(el)) return
    const moves = (type: string, buttons: number) => { const p = at(); send(el, new PointerEvent(type, {clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, pointerId: HAND, pointerType: pointer, isPrimary: true, button: 0, buttons})) }
    moves('pointerdown', 1)
    const timer = setInterval(() => moves('pointermove', 1), 30)
    // what was not drawn to its end counts for nothing
    let ends = 'pointercancel'
    try {
        for (const go of along) await go()
        moves('pointermove', 1)
        ends = 'pointerup'
    } finally {
        clearInterval(timer)
        moves(ends, 0)
    }
}
/** The mouse is there, without a button: then the page shows what a click would do. Returns what takes it away again */
export function hover(p: Spot): () => void {
    const el = document.elementFromPoint(p.x, p.y), all = {bubbles: true, pointerId: HAND, pointerType: 'mouse', isPrimary: true, clientX: p.x, clientY: p.y}
    if (el) send(el, new PointerEvent('pointermove', all))
    return () => { if (el) send(el, new PointerEvent('pointerleave', {...all, bubbles: false})) }
}
/** Writes into a field, moves a slider or chooses from a list, like somebody at the keyboard */
export function fill(el: HTMLElement, value: string) {
    const input = el as HTMLInputElement
    input.focus()
    if (el instanceof HTMLSelectElement) {
        const all = [...el.options], i = all.findIndex(o => o.text.trim().toLowerCase() === value.trim().toLowerCase())
        if (i < 0 || all[i].disabled) throw new Error(`there is no "${value}" in that list. It has: ${all.filter(o => !o.disabled).map(o => o.text).join(', ')}.`)
        el.selectedIndex = i
    } else Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value) // (past React, which takes a plain `value =` as its own)
    for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, {bubbles: true}))
}

/** A plain drawing of what lies over the picture: enough to see what covers what */
export function sketch(pen: CanvasRenderingContext2D, scale: number) {
    const box = (el: Element, color: string) => {
        const r = el.getBoundingClientRect()
        pen.fillStyle = color
        pen.beginPath()
        pen.roundRect(r.left * scale, r.top * scale, r.width * scale, r.height * scale, 8 * scale)
        pen.fill()
        return r
    }
    const words = (text: string, r: {left: number, top: number, width: number, height: number}, color: string, middle = false) => {
        const size = Math.max(9, 14 * scale), rows: string[] = []
        pen.font = `700 ${size}px sans-serif`
        pen.fillStyle = color
        for (const w of text.split(' ')) {
            const last = rows[rows.length - 1]
            if (last !== undefined && pen.measureText(last + ' ' + w).width < r.width * scale - 12) rows[rows.length - 1] += ' ' + w
            else rows.push(w)
        }
        const fit = rows.slice(0, Math.max(1, Math.floor(r.height * scale / (size * 1.25))))
        fit.forEach((o, i) => pen.fillText(o, r.left * scale + 6, r.top * scale + (middle ? (r.height * scale - fit.length * size * 1.25) / 2 : 4) + size * (1 + i * 1.25)))
    }
    for (const el of document.querySelectorAll<HTMLElement>(WINDOWS)) if (!el.hidden && el.tagName !== 'BUTTON' && isVisible(el) && !el.querySelector(WINDOWS) && !(el instanceof HTMLCanvasElement)) words(textOf(el, 400, 'button'), box(el, el.tagName === 'MAIN' ? '#10201fd8' : '#fffdf5'), el.tagName === 'MAIN' ? '#fff' : '#10201f')
    for (const c of controls()) words(c.id, box(c.el, c.on ? '#0f8a8d' : c.off ? '#c9c4b2' : '#e8e2cd'), c.on ? '#fff' : '#10201f', true)
}
