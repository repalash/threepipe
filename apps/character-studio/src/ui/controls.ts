/** Makes an element: `h('button.primary', {onclick}, 'Save')` */
export function h<K extends keyof HTMLElementTagNameMap = 'div'>(what: K | `${K}.${string}` | `.${string}`, props: Record<string, any> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
    const [tag, ...names] = what.split('.'), e = document.createElement(tag || 'div') as any
    if (names.length) e.className = names.join(' ')
    for (const [k, v] of Object.entries(props)) {
        if (k === 'style') Object.assign(e.style, v)
        else if (k in e && !k.startsWith('aria')) e[k] = v
        else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v)
    }
    e.append(...children.filter(c => c !== null && c !== undefined && c !== false) as (Node | string)[])
    return e
}
const NS = 'http://www.w3.org/2000/svg'
export function svg(tag: string, props: Record<string, string | number> = {}, ...children: Node[]): SVGElement {
    const e = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(props)) e.setAttribute(k, String(v))
    e.append(...children)
    return e
}

const PATHS = {
    undo: 'M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-3', redo: 'm15 7 5 5-5 5M20 12H10a5 5 0 0 0 0 10h3', out: 'M7 17 17 7M9 7h8v8', next: 'M5 12h14M13 6l6 6-6 6', back: 'm15 6-6 6 6 6', edit: 'm4 20 1-5L16 4l4 4L9 19z', down: 'm6 9 6 6 6-6',
    shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3', camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8', reset: 'M4 5v5h5M5 15a8 8 0 1 0 1-8L4 10', check: 'm5 13 4 4L19 7',
}
export type IconName = keyof typeof PATHS
export const icon = (name: IconName) => svg('svg', {viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true'}, svg('path', {d: PATHS[name]}))

/** Follows the pointer from a press on `e` until it is released */
export function drag(e: Element, move: (p: PointerEvent, start: boolean) => void, end: () => void) {
    e.addEventListener('pointerdown', event => {
        const p = event as PointerEvent
        if (p.button) return
        p.preventDefault()
        e.setPointerCapture(p.pointerId)
        ;(e as HTMLElement).focus?.({preventScroll: true})
        move(p, true)
        const go = (q: Event) => move(q as PointerEvent, false), stop = () => {
            e.removeEventListener('pointermove', go)
            e.removeEventListener('lostpointercapture', stop)
            end()
        }
        e.addEventListener('pointermove', go)
        e.addEventListener('lostpointercapture', stop)
    })
}

export interface NumberControl {
    label: string
    min: number
    max: number
    step?: number
    get(): number
    /** `quick` while it is dragged */
    set(v: number, quick: boolean): void
    show?(v: number): string
}
export interface Control {element: HTMLElement, refresh(): void}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function keys(e: HTMLElement, c: NumberControl, go: (v: number, quick: boolean) => void) {
    e.addEventListener('keydown', k => {
        const step = c.step ?? (c.max - c.min) / 100, by = ({ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10} as Record<string, number>)[k.key]
        const to = by ? c.get() + by * step : k.key === 'Home' ? c.min : k.key === 'End' ? c.max : undefined
        if (to === undefined) return
        k.preventDefault()
        go(to, false)
    })
}
const spoken = (e: HTMLElement, c: NumberControl) => {
    e.tabIndex = 0
    e.setAttribute('role', 'slider')
    e.setAttribute('aria-label', c.label)
    e.setAttribute('aria-valuemin', String(c.min))
    e.setAttribute('aria-valuemax', String(c.max))
}
const said = (e: HTMLElement, c: NumberControl) => {
    e.setAttribute('aria-valuenow', String(c.get()))
    e.setAttribute('aria-valuetext', (c.show ?? (v => v.toFixed(2)))(c.get()))
}
const round = (v: number, c: NumberControl) => clamp(c.step ? Math.round(v / c.step) * c.step : v, c.min, c.max)

/** A slider like a ruler: ticks, and one of them is lit */
export function ruler(c: NumberControl): Control {
    const TICKS = 40, value = h('output'), ticks = Array.from({length: TICKS + 1}, (_, i) => h(i % 5 ? 'i' : 'i.long')), hand = h('b'), line = h('.ruler-line', {}, ...ticks, hand)
    const element = h('.ruler', {}, h('.ruler-head', {}, h('span', {}, c.label), value), line)
    const go = (v: number, quick: boolean) => {
        c.set(round(v, c), quick)
        refresh()
    }
    const refresh = () => {
        const v = c.get()
        value.textContent = (c.show ?? (x => x.toFixed(2)))(v)
        hand.style.left = 100 * clamp((v - c.min) / (c.max - c.min), 0, 1) + '%'
        said(line, c)
    }
    spoken(line, c)
    keys(line, c, go)
    let last = 0
    drag(line, p => {
        const box = line.getBoundingClientRect()
        go(last = c.min + (c.max - c.min) * clamp((p.clientX - box.left) / box.width, 0, 1), true)
    }, () => go(last, false))
    refresh()
    return {element, refresh}
}

/** A round scale: turn it, or drag up and down */
export function dial(c: NumberControl): Control {
    const TICKS = 72, FROM = -150, TO = 150, ticks = Array.from({length: TICKS + 1}, (_, i) => svg('line', {x1: 0, y1: -92, x2: 0, y2: i % 6 ? -84 : -79, transform: `rotate(${FROM + (TO - FROM) * i / TICKS})`}))
    const value = h('output'), hand = svg('line', {x1: 0, y1: -98, x2: 0, y2: -72, class: 'hand'}), face = svg('svg', {viewBox: '-105 -105 210 210'}, svg('circle', {r: 100}), ...ticks, hand)
    const element = h('.dial', {}, h('.dial-title', {}, c.label), h('.dial-face', {}, face, value)), round_ = element.lastElementChild as HTMLElement
    const go = (v: number, quick: boolean) => {
        c.set(round(v, c), quick)
        refresh()
    }
    const refresh = () => {
        const v = c.get(), t = clamp((v - c.min) / (c.max - c.min), 0, 1), middle = c.min < 0 && c.max > 0 ? -c.min / (c.max - c.min) : 0
        hand.setAttribute('transform', `rotate(${FROM + (TO - FROM) * t})`)
        ticks.forEach((e, i) => e.classList.toggle('on', i / TICKS >= Math.min(t, middle) - 1e-6 && i / TICKS <= Math.max(t, middle) + 1e-6))
        value.textContent = (c.show ?? (x => x.toFixed(1)))(v)
        said(round_, c)
    }
    spoken(round_, c)
    keys(round_, c, go)
    let last = 0
    drag(round_, p => {
        const box = round_.getBoundingClientRect(), a = Math.atan2(p.clientX - box.left - box.width / 2, box.top + box.height / 2 - p.clientY) * 180 / Math.PI
        go(last = c.min + (c.max - c.min) * clamp((a - FROM) / (TO - FROM), 0, 1), true)
    }, () => go(last, false))
    round_.addEventListener('dblclick', () => go(clamp(0, c.min, c.max), false))
    refresh()
    return {element, refresh}
}

/** The place of shares in a triangle, and back. Corners: top, left, right, in 0 to 1 */
export const CORNERS = [[0.5, 0], [0, 1], [1, 1]] as const
export function sharesAt(x: number, y: number): [number, number, number] {
    const top = 1 - y, left = 1 - x - top / 2, right = x - top / 2, all = [top, left, right].map(v => Math.max(0, v)), sum = all[0] + all[1] + all[2] || 1
    return all.map(v => v / sum) as [number, number, number]
}
export const placeOf = (w: number[]): [number, number] => [0, 1].map(k => CORNERS.reduce((s, c, i) => s + c[k] * w[i], 0)) as [number, number]

/** Three faces, and a point between them that says how much of each */
export function triangle(o: {faces: () => {name: string, picture?: string}[], get(): number[], set(w: [number, number, number], quick: boolean): void, choose(i: number): void}): Control {
    const people = CORNERS.map((_, i) => h('button.face', {type: 'button', onclick: () => o.choose(i)})), shares = CORNERS.map(() => h('output')), hand = h('b', {tabIndex: 0, role: 'slider', 'aria-label': 'Between the three faces'})
    const lines = svg('svg', {viewBox: '0 0 100 100', preserveAspectRatio: 'none'}, svg('path', {d: 'M50 0 0 100H100z'}), ...CORNERS.map(() => svg('line', {class: 'ray'})))
    const field = h('.triangle-field', {}, lines, hand), element = h('.triangle', {}, field, ...people.map((p, i) => h('.corner', {'data-corner': String(i)}, p, shares[i])))
    const refresh = () => {
        const w = o.get(), [x, y] = placeOf(w)
        hand.style.left = 100 * x + '%'
        hand.style.top = 100 * y + '%'
        lines.querySelectorAll('.ray').forEach((l, i) => Object.entries({x1: 100 * CORNERS[i][0], y1: 100 * CORNERS[i][1], x2: 100 * x, y2: 100 * y}).forEach(([k, v]) => l.setAttribute(k, String(v))))
        o.faces().forEach((f, i) => {
            shares[i].textContent = Math.round(100 * w[i]) + '%'
            people[i].title = `${f.name}: choose another`
            people[i].style.backgroundImage = f.picture ? `url("${f.picture}")` : ''
            people[i].textContent = f.picture ? '' : f.name[0]
        })
        hand.setAttribute('aria-valuetext', o.faces().map((f, i) => `${f.name} ${Math.round(100 * w[i])}%`).join(', '))
    }
    let last: [number, number, number] = [1, 0, 0]
    const go = (w: [number, number, number], quick: boolean) => {
        o.set(last = w, quick)
        refresh()
    }
    drag(field, p => {
        const box = field.getBoundingClientRect()
        go(sharesAt(clamp((p.clientX - box.left) / box.width, 0, 1), clamp((p.clientY - box.top) / box.height, 0, 1)), true)
    }, () => go(last, false))
    hand.addEventListener('keydown', k => {
        const by = ({ArrowRight: [0.04, 0], ArrowLeft: [-0.04, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04]} as Record<string, number[]>)[k.key]
        if (!by) return
        k.preventDefault()
        const [x, y] = placeOf(o.get())
        go(sharesAt(clamp(x + by[0], 0, 1), clamp(y + by[1], 0, 1)), false)
    })
    refresh()
    return {element, refresh}
}

/** One of a few, like a switch with names */
export function segments<T extends string>(names: readonly T[], get: () => T, set: (v: T) => void, label = ''): Control {
    const buttons = names.map(n => h('button', {type: 'button', onclick: () => {
            set(n)
            refresh()
        }}, n)), element = h('.segments', {role: 'group', 'aria-label': label}, ...buttons)
    const refresh = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(names[i] === get())))
    refresh()
    return {element, refresh}
}

export function toggle(label: string, get: () => boolean, set: (v: boolean) => void): Control {
    const b = h('button.toggle', {type: 'button', role: 'switch', onclick: () => {
            set(!get())
            refresh()
        }}, h('span', {}, label), h('i')), refresh = () => b.setAttribute('aria-checked', String(get()))
    refresh()
    return {element: b, refresh}
}

/** Round colours to choose from */
export function swatches<T extends string>(items: {value: T, name: string, paint: string}[], get: () => T | undefined, set: (v: T) => void, kind = ''): Control {
    const buttons = items.map(i => h('button', {type: 'button', title: i.name, 'aria-label': i.name, style: {background: i.paint}, onclick: () => {
            set(i.value)
            refresh()
        }})), element = h('.swatches', {'data-kind': kind}, ...buttons), refresh = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i].value === get())))
    refresh()
    return {element, refresh}
}
