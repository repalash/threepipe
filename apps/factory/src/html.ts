import type {By, Line, Node, Picture, State} from './graph'
import {done, holds, isNew, state} from './graph'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
/** Everything in a graph is somebody's text: it goes into the page only through this */
export const E = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
/** An address in a graph, when it leads to the web (not javascript: or data:), else nothing. Safe inside quotes. */
export function U(s: unknown) {
    try {
        const u = new URL(String(s))
        return u.protocol === 'https:' || u.protocol === 'http:' && u.hostname.endsWith('localhost') ? E(u.href) : ''
    } catch { return '' }
}
export const many = (c: number, one: string, more = one + 's') => `${c} ${c === 1 ? one : more}`
export const STATE: Record<Exclude<State, 'holds'>, string> = {none: 'Not made yet', scratch: 'Scratch', 'not-ready': 'Not ready', final: 'Final'}
export const KIND: Record<string, string> = {game: 'The game', app: 'The app', action: 'Something it does', branch: 'A branch', idea: 'An idea', look: 'Look', effect: 'An effect', surface: 'A surface', stage: 'A place', scene: 'A scene', group: 'A group', thing: 'A thing', part: 'A part', rule: 'A rule', screen: 'A screen', sound: 'A sound', system: 'Behind the scenes', way: 'A workflow', tool: 'A tool'}
export const kindOf = (n: Node) => Object.hasOwn(KIND, n.kind) ? KIND[n.kind] : n.kind

/** A person by name; an agent by what it calls itself, and whose it is */
export const who = (by?: By) => !by ? '' : typeof by === 'string' ? by : by.agent ? `${by.as ?? by.agent}, an agent of ${by.user}` : by.user
export const when = (d?: string | number) => d ? new Date(d).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'}) : ''

/** A picture is an address, or an object with its size */
export const pic = (p?: string | Picture): Picture | undefined => typeof p === 'string' ? {url: p} : p
export const goalOf = (n: Node): Picture | undefined => n.goal?.picture && {...pic(n.goal.picture), at: n.goal.at, title: `The goal of ${n.name}`}
export const nowOf = (n: Node, now = n.now): Picture | undefined => now?.picture && {...pic(now.picture), at: now.at, title: `${n.name} now`}

export function crop(p: Picture | undefined, ratio?: number | string, tag = 'button') {
    if (!p) return ''
    const big = tag === 'button' ? `data-big="${E(JSON.stringify(p))}" aria-label="See it large"` : '', img = `<img loading="lazy" decoding="async" alt="" src="${U(p.url)}"`
    if (!p.w || !p.h) return `<${tag} class="crop fit" style="aspect-ratio:${ratio ?? '4/3'}" ${big}>${img}></${tag}>`
    const [x0, y0, x1, y1] = p.at ?? [0, 0, 1, 1], own = p.w * (x1 - x0) / (p.h * (y1 - y0)), box = Number(ratio ?? Math.min(2.4, Math.max(1, own)))
    // the cut fills the frame, as object-fit: cover does
    const wide = own > box, w = wide ? own / box : 1, h = wide ? 1 : box / own
    const W = 100 * w / (x1 - x0), L = -x0 * W - (w - 1) * 50, H = 100 * h / (y1 - y0), T = -y0 * H - (h - 1) * 50
    return `<${tag} class="crop" style="aspect-ratio:${box}" ${big}>${img} style="width:${+W}%;height:${+H}%;left:${+L}%;top:${+T}%"></${tag}>`
}
export const href = (n: {id: string}) => `#node=${encodeURIComponent(n.id)}`
export const away = (project: string, node: string) => `?project=${encodeURIComponent(project)}#node=${encodeURIComponent(node)}`
export const chip = (n: Node) => `<a class="chip ${state(n)}" href="${href(n)}"><span class="dot"></span>${E(n.name)}${isNew(n) ? '<span class="new-dot" title="New for you"></span>' : ''}</a>`
/** In a list: the small copy of a picture, when it has one */
const small = (p?: Picture) => crop(p?.small ? {...p, url: p.small} : p, 52 / 36, 'span')
export const line = (n: Node) => `<a class="node ${state(n)}" href="${href(n)}">${small(goalOf(n) ?? nowOf(n))}<span>${E(n.name)}${isNew(n) ? '<span class="new-dot" title="New for you"></span>' : ''}${n.claim ? `<small>${E(who(n.claim.by))} works on it</small>` : n.ask ? '<small>needs an answer</small>' : ''}</span>${holds(n) ? `<small class="end">${done(n)}</small>` : `<span class="dot" title="${STATE[state(n) as 'none']}"></span>`}</a>`

export const AS = {decided: 'Decided', later: 'For later', dropped: 'Dropped'}
export const marks = '<p class="marks"><span class="said person">A person decided it</span><span class="said agent">An agent filled it in. Change what you like</span></p>'
/** One line of what was decided. `act`: the person may say yes to it, or change it */
export const said = (n: Node, l: Line, act: boolean) => `<li class="said ${l.who === 'person' ? 'person' : 'agent'}"><span>${E(l.says)}${l.why ? ` <span class="muted">${E(l.why)}</span>` : ''}${l.name ? ` <span class="muted">${E(l.name)}</span>` : ''}</span>${act ? `${l.who === 'agent' ? `<button class="small" data-do="yes" data-n="${E(n.id)}" data-i="${n.decided.indexOf(l)}">Yes</button>` : ''}<button class="small" data-do="reword" data-n="${E(n.id)}" data-i="${n.decided.indexOf(l)}">Change</button>` : ''}</li>`

let gone: ReturnType<typeof setTimeout>
export function toast(text: string) {
    $('toast').textContent = text
    clearTimeout(gone)
    gone = setTimeout(() => $('toast').textContent = '', 5000)
}
/** Asks for one text in a small window. Nothing: they pressed Cancel. */
export function askFor(o: {title: string, says?: string, value?: string, button: string, line?: boolean}): Promise<string | undefined> {
    const d = $<HTMLDialogElement>('say'), box = d.querySelector('.in-say')!, [cancel, yes] = d.querySelectorAll('button')
    d.querySelector('h2')!.textContent = o.title
    d.querySelector('p')!.textContent = o.says ?? ''
    const input = document.createElement(o.line ? 'input' : 'textarea')
    input.value = o.value ?? ''
    input.setAttribute('aria-label', o.title)
    box.replaceChildren(input)
    yes.textContent = o.button
    cancel.onclick = () => d.close('')
    d.returnValue = ''
    d.showModal()
    input.focus()
    return new Promise(resolve => d.addEventListener('close', () => resolve(d.returnValue === 'yes' && input.value.trim() ? input.value.trim() : undefined), {once: true}))
}
