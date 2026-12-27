import {pull} from './pull.js'

// A number or a choice as a scale: its name and what it is now, a track under them. All of the row can be pulled, from where
// it stands; on the track, to where the finger is. Ported from the Meadow house editor (make() in handles.js, MIT, Palash
// Bansal), as are the shapes of the icons.

export interface Stop {value: string, label: string, icon?: string, color?: string}
export interface ScaleOf {
    id: string
    label: string
    /** a choice: its stops */
    stops?: Stop[]
    min: number
    max: number
    step: number
    kind?: 'view' | 'home'
    /** the number, or which of the stops (-1: none of them) */
    value(): number
    text(): string
    begin(): void
    set(v: number): void
    /** let go: `changed` since it began */
    end(changed: boolean, back: boolean): void
}
export interface Scale {root: HTMLElement, id: string, sync(): void, off(is: boolean): void}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const svg = (d: string, size = 19) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="${d}"/></svg>`

export function scale(o: ScaleOf): Scale {
    const {stops} = o, row = document.createElement('div'), track = document.createElement('div'), read = document.createElement('div'), out = document.createElement('b'), n = stops?.length ?? 0
    const glyph = !!stops?.every(s => s.icon), swatch = !!stops?.every(s => s.color)
    row.className = 'control ' + (o.kind ?? (swatch ? 'swatch' : glyph ? 'glyph' : stops ? 'discrete' : 'numeric'))
    row.dataset.key = o.id
    row.tabIndex = 0
    row.setAttribute('role', 'slider')
    row.setAttribute('aria-label', o.label)
    track.className = 'track'
    track.setAttribute('aria-hidden', 'true')
    if (!o.kind) { const name = document.createElement('span'); name.textContent = o.label; read.className = 'read'; read.append(name, out); row.append(read) }
    if (stops) {
        track.style.setProperty('--count', String(n))
        for (const s of stops) {
            const e = document.createElement('span')
            if (swatch) { const i = document.createElement('i'); i.style.background = s.color!; e.append(i) } else if (glyph) e.innerHTML = svg(s.icon!); else if (o.kind === 'view') e.textContent = s.label; else e.append(document.createElement('i'))
            e.title = s.label
            track.append(e)
        }
    }
    row.append(track)
    const min = stops ? 0 : o.min, max = stops ? n - 1 : o.max, step = stops ? 1 : o.step, snap = (v: number) => +clamp(min + Math.round((v - min) / step) * step, min, max).toFixed(4)
    const isOff = () => row.getAttribute('aria-disabled') === 'true'
    const sync = () => {
        const v = o.value(), text = o.text()
        if (out.textContent !== text) out.textContent = text
        row.style.setProperty('--pos', 100 * (stops ? (Math.max(v, 0) + 0.5) / n : clamp((v - min) / (max - min || 1), 0, 1)) + '%')
        row.setAttribute('aria-valuemin', String(min))
        row.setAttribute('aria-valuemax', String(max))
        row.setAttribute('aria-valuenow', String(Math.max(min, v)))
        row.setAttribute('aria-valuetext', text)
        row.classList.toggle('unset', !!stops && v < 0)
        if (stops) Array.from(track.children).forEach((e, k) => e.classList.toggle('current', k === v))
    }
    row.onpointerdown = e => {
        if (e.button !== 0 || !e.isPrimary || isOff()) return
        const r = track.getBoundingClientRect(), pad = stops ? r.width / n / 2 : 0, left = r.left + pad, wide = Math.max(1, r.width - 2 * pad), from = o.value(), x = e.clientX, there = (!!o.kind || e.clientY >= r.top - 2) && !e.shiftKey
        let v = from, next = from, moved = false
        const move = (m: PointerEvent) => {
            const dx = m.clientX - x
            if (!there && !moved && Math.abs(dx) < 2) return
            moved = true
            next = snap(there ? min + (m.clientX - left) / wide * (max - min) : Math.max(from, min) + dx * (m.shiftKey ? step / 4 : (max - min) / wide))
        }
        const paint = () => { if (next === v) return; v = next; o.set(v); sync() }
        o.begin()
        row.classList.add('active')
        pull(row, e, {move, paint, scrolls: !o.kind, end: back => { row.classList.remove('active'); if (back && v !== from) { o.set(from); sync() } o.end(!back && v !== from, back) }})
        // (a finger may be about to scroll: it counts when it is lifted)
        if (e.pointerType !== 'touch' || o.kind) { move(e); paint() }
    }
    row.onkeydown = e => {
        if (isOff()) return
        const v = o.value(), by = step * (e.shiftKey ? 10 : 1), far = step * 10
        const to = ({ArrowLeft: v - by, ArrowDown: v - by, ArrowRight: v + by, ArrowUp: v + by, Home: min, End: max, PageUp: v + far, PageDown: v - far} as Record<string, number>)[e.key]
        if (to === undefined) return
        e.preventDefault()
        const next = snap(to)
        if (next === v) return
        o.begin()
        o.set(next)
        sync()
        o.end(true, false)
    }
    sync()
    return {root: row, id: o.id, sync, off: is => { row.setAttribute('aria-disabled', String(is)); row.tabIndex = is ? -1 : 0 }}
}

/** what a choice looks like, by its name: all of a scale's have one, or it has dots */
export const GLYPHS: Record<string, string> = {
    // (footprints and roofs: the editor's own)
    'original-plan': 'M3 21V10l9-7 9 7v11z', 'oval': 'M12 5a10 7 0 1 0 .01 0', 'octagonal': 'M8 3h8l5 5v8l-5 5H8l-5-5V8z', 'garden-pavilion': 'M2 5h20v14H2z', 'soft-rectangle': 'M8 5h8a6 6 0 0 1 6 6v2a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6v-2a6 6 0 0 1 6-6z', 'original-roof': 'M2 16l10-9 10 9M5 14v6h14v-6', 'hip-or-cone': 'M2 17l7-9h6l7 9z', 'domed-skylight': 'M2 17a10 10 0 0 1 20 0zM12 7v10', 'mansard': 'M2 18l4-10 6-2 6 2 4 10z', 'planted-terrace': 'M2 13h20v4H2zm6 0V8m0 3-3-3m3 3 3-4', 'barrel-vault': 'M2 17v-3q10-14 20 0v3z', 'wave-canopy': 'M2 15q5-12 10-5t10 0v7H2z', 'spire': 'M3 19l9-16 9 16z',
    'round': 'M12 3a9 9 0 1 0 .01 0', 'tall': 'M12 2a6 10 0 1 0 .01 0', 'long': 'M12 6a10 6 0 1 0 .01 0', 'bean': 'M4 13C3 7 9 5 12 8s9 0 9 6-7 7-10 4-6 1-7-5z', 'odd': 'M5 8c3-6 6-1 9-3s8 3 6 7 1 8-5 8-5-3-8-2-5-6-2-10z',
    'square': 'M4 4h16v16H4z', 'smooth': 'M2 17c8 0 12-10 20-10', 'bank': 'M2 17h6l8-10h6', 'step': 'M2 17h10V7h10',
    'house': 'M4 20v-9l8-7 8 7v9zM10 20v-5h4v5', 'hall': 'M2 20v-9l5-5h10l5 5v9zM10 6V3h4v3M10 20v-5h4v5', 'line': 'M2 9h20M2 14h20M5 6v13M12 6v13M19 6v13', 'plot': 'M4 5h16v15H4zM4 11h16m-8-6v15',
    'cottage': 'M4 20v-9l8-7 8 7v9zM10 20v-5h4v5', 'town-hall': 'M2 20v-9l5-5h10l5 5v9zM10 6V3h4v3M10 20v-5h4v5',
}
/** a finish as a swatch */
export const SWATCHES: Record<string, string> = {'era-palette': 'linear-gradient(130deg,#e9cc89 33%,#9e5942 33% 66%,#688777 66%)', 'wheat-thatch': '#d3a456', 'fired-clay': '#ba5633', 'blue-slate': '#4d5b70', 'oiled-cedar': '#915636', 'red-copper': 'linear-gradient(110deg,#87422a,#fab882,#a44b28)', 'aged-verdigris': '#609c91', 'brushed-zinc': 'linear-gradient(115deg,#7f8b90,#e5eaed,#889195)', 'blackened-steel': '#303333', 'clear-glass': 'linear-gradient(130deg,#61859a,#d8fbff,#62909e)', 'sage-ceramic': '#98ab8b', 'pearl-titanium': 'linear-gradient(115deg,#e4e9ef,#fff8ea,#aca7a9)', 'dichroic-glass': 'linear-gradient(115deg,#64d9cd,#f3c7ee,#7985cf)', 'honey-limestone': '#d0b795', 'warm-brick': '#9e4936', 'lime-plaster': '#efe1cc'}
/** the headings of a thing's numbers */
export const HEADS: Record<string, string> = {
    'Architecture': 'M3 20v-9l9-8 9 8v9h-7v-6h-4v6Z', 'Lot': 'M4 5h16v15H4zM4 11h16m-8-6v15', 'Materials': 'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5', 'Living': 'M12 22V10m0 6C2 16 2 8 3 5c5 1 9 3 9 8m0-3C12 5 16 3 21 2c1 7-2 11-9 11',
    'Time & character': 'M3 12a9 9 0 1 0 2-5L3 9m0-5v5h5m4-2v5l4 2', 'Scene': 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0', 'Shape': 'M12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8', 'Settings': 'M4 7h9m5 0h2M4 17h2m5 0h9M13 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M6 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
}
export const TOOLS = {
    undo: 'M9 5l-6 6 6 6M3 11h12q6 0 6 8', redo: 'M15 5l6 6-6 6m6-6H9q-6 0-6 8', fit: 'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5M9 9h6v6H9z', reset: 'M3 12a9 9 0 1 0 2-5L3 9m0-5v5h5',
    share: 'M10 14l4-4m-6 1-2 2a4 4 0 1 0 5 5l2-2m3-3 2-2a4 4 0 1 0-5-5l-2 2', hide: 'M3 3l18 18M10 5a11 11 0 0 1 11 7l-2 3M5 7l-3 5q5 9 15 6M9 10a3 3 0 0 0 4 4', handles: 'M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5', names: 'M3 4h8l10 9-8 8L3 12zM7.500 8.500h.01',
}
