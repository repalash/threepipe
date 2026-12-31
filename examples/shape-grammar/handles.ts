import {ThreeViewer, Vector3} from 'threepipe'

// Numbers one changes on the thing itself: round grips in the 3D view, each for one number, no sliders beside it. Ported
// from the Meadow house editor (spatial.js of files.threepipe.org/s/meadow-eras-01, MIT, Palash Bansal): blue for the plot,
// orange for what goes up, dark for what has no size; the measure stands over the grip that is pulled, the side it moves
// is outlined, the other grips fade. A grip keeps to the side the camera is on, and clear of the others.

type P3 = [number, number, number]

export interface Grip {
    key: string
    color: string
    icon: keyof typeof ICONS
    /** where it sits now, on the sides (-1 or 1) the camera is on; null: not there */
    at: (sx: number, sz: number) => P3 | null
    /** the way it is pulled (x, y or z), and how far it moves for 1 more of its number (metres); none: over the screen */
    axis?: 0 | 1 | 2
    per?: number
    /** over the screen: this many dots for a step, sideways or up */
    dots?: number
    /** the side of the thing it moves: its middle and its two sizes */
    face?: (sx: number, sz: number) => {center: P3, size: [number, number]}
    /** written on it */
    badge?: (v: number) => string
    text: (v: number) => string
    /** its number is a plot's side: a square grip */
    land?: boolean
}

export interface HandlesApi {
    grips: () => Grip[]
    value: (key: string) => number
    range: (key: string) => {min: number, max: number, step: number}
    begin: (key: string) => void
    pull: (key: string, value: number) => void
    end: (key: string, changed: boolean) => void
}

const ICONS = {
    arrow: 'M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5',
    leaf: 'M12 21v-9m0 5C4 17 3 13 3 8c6 0 9 3 9 8m0-4C12 5 16 3 21 3c0 5-2 9-9 9',
    crack: 'M13 2 9 9l5 3-4 5 2 5',
    kinds: 'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
}
const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

interface Shown {grip: Grip, el: HTMLElement, x: number, y: number, sx: number, sz: number, dir: [number, number], metre: number}

export class Handles {
    private _shown: Shown[] = []
    private _pulled: Shown | null = null
    private _over: Shown | null = null
    private _on = false
    private readonly _tip: HTMLElement
    private readonly _side: SVGPolygonElement

    constructor(private readonly _viewer: ThreeViewer, private readonly _layer: HTMLElement, private readonly _api: HandlesApi) {
        _layer.innerHTML = '<svg><polygon></polygon></svg><div id="measure" hidden></div>'
        this._tip = _layer.querySelector('#measure')!
        this._side = _layer.querySelector('polygon')!
        _viewer.addEventListener('preFrame', () => this.place())
    }

    get pulling() { return !!this._pulled }

    /** The grips of the thing as it is now; none when it is off */
    refresh(on = this._on) {
        this._on = on
        if (this._pulled) { this.place(); return }
        // (the one in use by keys stays in use)
        const focused = this._shown.find(s => s.el === document.activeElement)?.grip.key
        for (const s of this._shown) s.el.remove()
        this._over = null
        this._shown = on ? this._api.grips().map(grip => {
            const el = document.createElement('div'), {min, max} = this._api.range(grip.key)
            el.className = 'grip' + (grip.land ? ' land' : '')
            el.style.setProperty('--ink3', grip.color)
            el.tabIndex = 0
            el.innerHTML = svg(ICONS[grip.icon]) + (grip.badge ? '<b></b>' : '')
            for (const [k, v] of [['role', 'slider'], ['aria-label', grip.text(this._api.value(grip.key))], ['aria-valuemin', min], ['aria-valuemax', max]] as const) el.setAttribute(k, String(v))
            const s: Shown = {grip, el, x: 0, y: 0, sx: 1, sz: 1, dir: [1, 0], metre: 1}
            el.onpointerenter = e => { if (!this._pulled && e.pointerType !== 'touch') { this._over = s; this.place() } }
            el.onpointerleave = () => { if (!this._pulled && this._over === s) { this._over = null; this.place() } }
            el.onfocus = () => { if (el.matches(':focus-visible')) { this._over = s; this.place() } }
            el.onblur = () => { if (this._over === s) { this._over = null; this.place() } }
            el.onpointerdown = e => this._begin(s, e)
            el.onkeydown = e => this._key(s, e)
            this._layer.append(el)
            return s
        }) : []
        this.place()
        if (focused) this._shown.find(s => s.grip.key === focused)?.el.focus({preventScroll: true})
    }

    private _snapped(key: string, v: number) {
        const {min, max, step} = this._api.range(key)
        return +clamp(min + Math.round((v - min) / step) * step, min, max).toFixed(4)
    }

    private _begin(s: Shown, e: PointerEvent) {
        // (ctrl and a click is the menu's, on a Mac)
        if (e.button !== 0 || e.ctrlKey || this._pulled) return
        e.preventDefault()
        const {grip, el} = s, from = this._api.value(grip.key), {step} = this._api.range(grip.key), x0 = e.clientX, y0 = e.clientY, [dx, dy] = s.dir, dots = s.metre * (grip.per ?? 1)
        let now = from
        this._pulled = this._over = s
        el.setPointerCapture(e.pointerId)
        el.classList.add('pull')
        this._layer.classList.add('pulling')
        this._api.begin(grip.key)
        this.place()
        const to = (v: number) => { if (v === now) return; now = v; this._api.pull(grip.key, v); this.place() }
        const move = (m: PointerEvent) => {
            if (m.pointerId !== e.pointerId) return
            // let go without a word (a menu, another window, a gesture of the system took it): it does not follow the pointer on
            if (!(m.buttons & 1)) { done(false); return }
            const x = m.clientX - x0, y = m.clientY - y0, fine = m.shiftKey ? 0.16 : 1
            // along its own way as it is seen, in metres; or so many dots a step
            to(this._snapped(grip.key, from + (grip.axis === undefined ? (Math.abs(x) > Math.abs(y) ? x : -y) / (grip.dots ?? 12) * step : (x * dx + y * dy) / dots) * fine))
        }
        const stop = new AbortController(), {signal} = stop, done = (back: boolean) => {
            if (signal.aborted) return
            stop.abort()
            if (back) to(from)
            this._pulled = this._over = null
            el.classList.remove('pull')
            this._layer.classList.remove('pulling')
            this._api.end(grip.key, now !== from)
        }
        // (on the window: they arrive also where the grip has lost the pointer, or is hidden)
        addEventListener('pointermove', move, {signal, capture: true})
        addEventListener('pointerup', u => { if (u.pointerId === e.pointerId) done(false) }, {signal, capture: true})
        addEventListener('pointercancel', u => { if (u.pointerId === e.pointerId) done(true) }, {signal, capture: true})
        el.addEventListener('lostpointercapture', () => done(false), {signal})
        for (const over of ['blur', 'contextmenu']) addEventListener(over, () => done(false), {signal, capture: over !== 'blur'})
        addEventListener('keydown', k => { if (k.key === 'Escape') done(true) }, {signal, capture: true})
    }

    private _key(s: Shown, e: KeyboardEvent) {
        const {key} = s.grip, {min, max, step} = this._api.range(key), v = this._api.value(key), by = step * (e.shiftKey ? 10 : 1)
        const to = ({Home: min, End: max, ArrowLeft: v - by, ArrowDown: v - by, ArrowRight: v + by, ArrowUp: v + by} as Record<string, number>)[e.key]
        if (to === undefined) return
        e.preventDefault()
        e.stopPropagation()
        const next = this._snapped(key, to)
        if (next === v) return
        this._api.begin(key)
        this._api.pull(key, next)
        this._api.end(key, true)
    }

    private readonly _v = new Vector3()
    private _screen([x, y, z]: P3, w: number, h: number): [number, number] {
        this._v.set(x, y, z).project(this._viewer.scene.mainCamera)
        return [(1 + this._v.x) * w / 2, (1 - this._v.y) * h / 2]
    }

    /** Puts every grip where its thing is on the screen */
    place() {
        if (!this._shown.length) { if (!this._tip.hidden) { this._tip.hidden = true; this._side.setAttribute('points', '') } return }
        const {clientWidth: w, clientHeight: h} = this._viewer.canvas, cam = this._viewer.scene.mainCamera.position, used: Shown[] = [], gap = w < 700 ? 34 : 38, foot = h - (document.getElementById('deck')?.offsetHeight ?? 0) - 40
        for (const s of this._shown) {
            const {grip, el} = s
            // (its side stays the same while it is pulled)
            if (s !== this._pulled) { s.sx = cam.x < 0 ? -1 : 1; s.sz = cam.z < 0 ? -1 : 1 }
            const at = grip.at(s.sx, s.sz)
            el.hidden = !at
            if (!at) continue
            const p = this._screen(at, w, h), a = clamp(p[0], 24, w - 24), b = clamp(p[1], 74, foot)
            let x = a, y = b
            // the nearest free place, when another grip is there
            for (let n = 0; n < 112 && used.some(u => Math.hypot(x - u.x, y - u.y) < gap); n++) { const r = gap * (1 + Math.floor(n / 16)) * 0.69, t = n * 2.4; x = clamp(a + r * Math.cos(t), 24, w - 24); y = clamp(b + r * Math.sin(t), 74, foot) }
            s.x = x
            s.y = y
            used.push(s)
            el.style.left = x + 'px'
            el.style.top = y + 'px'
            const v = this._api.value(grip.key)
            if (grip.badge) el.lastElementChild!.textContent = grip.badge(v)
            el.setAttribute('aria-valuenow', String(v))
            el.setAttribute('aria-valuetext', grip.text(v))
            if (grip.axis === undefined) continue
            const q: P3 = [...at]
            q[grip.axis] += grip.axis === 0 ? s.sx : grip.axis === 2 ? s.sz : 1
            const [x1, y1] = this._screen(q, w, h), l = Math.hypot(x1 - p[0], y1 - p[1])
            // (its scale stays that of the start while it is pulled)
            if (s !== this._pulled) { s.metre = Math.max(4, l); s.dir = l > 2 ? [(x1 - p[0]) / l, (y1 - p[1]) / l] : [0, -1] }
            el.style.setProperty('--angle', Math.atan2(s.dir[1], s.dir[0]) + 'rad')
        }
        const s = this._pulled ?? this._over
        this._tip.hidden = !s
        const face = s?.grip.face?.(s.sx, s.sz)
        if (s) {
            this._tip.textContent = s.grip.text(this._api.value(s.grip.key))
            const half = this._tip.offsetWidth / 2 + 6
            this._tip.style.left = clamp(s.x, half, w - half) + 'px'
            this._tip.style.top = (s.y < 130 ? s.y + 28 : s.y - 54) + 'px'
        }
        if (s && face) {
            const {axis} = s.grip, points = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const q: P3 = [...face.center]; q[axis === 0 ? 2 : 0] += i * face.size[0] / 2; q[axis === 1 ? 2 : 1] += j * face.size[1] / 2; return this._screen(q, w, h).map(o => o.toFixed(1)).join() })
            this._side.setAttribute('points', points.join(' '))
            this._side.style.color = s.grip.color
        } else this._side.setAttribute('points', '')
    }
}
