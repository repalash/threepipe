// Small controls to put over a canvas: a pad for two values, colours, chips, a ball for the light. For fingers and for a mouse

const CSS = `
.tpw{--ink:#f2efea;--soft:#b9b4ac;--line:#ffffff24;--card:#17171ae0;--on:#f2efea;color:var(--ink);font:500 14px/1.3 system-ui,sans-serif;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.tpw *{box-sizing:border-box}
.tpw button{font:inherit;color:inherit;border:0;background:none;min-height:40px;padding:0 14px;border-radius:20px;cursor:pointer;white-space:nowrap}
.tpw button:focus-visible,.tpw input:focus-visible,.tpw [tabindex]:focus-visible{outline:2px solid #8fb4ff;outline-offset:2px}
.tpw button[aria-pressed=true]{background:var(--on);color:#17171a}
@media(hover:hover){.tpw button:hover:not([aria-pressed=true]){background:#ffffff1c}}
.tpw-pad{position:relative;height:118px;border-radius:12px;touch-action:none;cursor:crosshair;background:#ffffff14;overflow:hidden;flex:1 1 190px;min-width:150px}
.tpw-pad span{position:absolute;font-size:12.5px;color:#fff;text-shadow:0 1px 3px #000c;pointer-events:none}
.tpw-dot{position:absolute;width:22px;height:22px;margin:-11px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 5px #000a;pointer-events:none}
.tpw-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.tpw-colors{display:flex;gap:8px;flex-wrap:wrap}
.tpw .tpw-color{width:40px;height:40px;padding:0;border-radius:50%;border:2px solid #ffffff40}
.tpw .tpw-color[aria-pressed=true]{border-color:#fff;box-shadow:0 0 0 2px #17171a,0 0 0 4px #fff}
.tpw-range{display:flex;align-items:center;gap:10px;flex:1 1 170px;min-width:150px}
.tpw-range span{flex:0 0 auto;min-width:62px;color:var(--soft)}
.tpw input[type=range]{flex:1;min-width:0;height:32px;margin:0;background:none;-webkit-appearance:none;appearance:none;cursor:pointer}
.tpw input[type=range]::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:#ffffff3d}
.tpw input[type=range]::-moz-range-track{height:4px;border-radius:2px;background:#ffffff3d}
.tpw input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;margin-top:-9px;border-radius:50%;background:#fff;box-shadow:0 1px 4px #0009}
.tpw input[type=range]::-moz-range-thumb{width:22px;height:22px;border:0;border-radius:50%;background:#fff}
.tpw-ball{position:relative;width:118px;height:118px;border-radius:50%;touch-action:none;cursor:grab;flex:none}
`
let styled = false

type Children = (Node | string)[]
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', children: Children = [], attributes: Record<string, string> = {}): HTMLElementTagNameMap[K] {
    if (!styled) {
        styled = true
        document.head.append(Object.assign(document.createElement('style'), {textContent: CSS}))
    }
    const e = document.createElement(tag)
    e.className = className
    e.append(...children)
    for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v)
    return e
}

export interface Widget {node: HTMLElement, /** Shows the values of now */ refresh: () => void}
/** What a widget calls before the first change of a drag, for undo */
type Begin = () => void

/** Follows a finger or the mouse over an element: 0 to 1 from left to right and from top to bottom */
function drag(node: HTMLElement, begin: Begin, move: (x: number, y: number) => void) {
    const at = (e: PointerEvent) => {
        const r = node.getBoundingClientRect()
        move(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)))
    }
    node.addEventListener('pointerdown', e => {
        e.preventDefault()
        node.setPointerCapture(e.pointerId)
        begin()
        at(e)
    })
    node.addEventListener('pointermove', e => node.hasPointerCapture(e.pointerId) && at(e))
}

/** Two values at once. `get` and `set` have them from 0 to 1, the second one from the bottom */
export function pad({labels, background = '', get, set, begin, name}: {name: string, labels: {left?: string, right?: string, top?: string, bottom?: string}, background?: string, get: () => [number, number], set: (x: number, y: number) => void, begin: Begin}): Widget {
    const dot = el('div', 'tpw-dot'), places: Record<string, string> = {left: 'left:9px;top:50%;transform:translateY(-50%)', right: 'right:9px;top:50%;transform:translateY(-50%)', top: 'top:6px;left:50%;transform:translateX(-50%)', bottom: 'bottom:6px;left:50%;transform:translateX(-50%)'}
    const node = el('div', 'tpw-pad', [...Object.entries(labels).map(([k, v]) => el('span', '', [v!], {style: places[k]})), dot], {'tabindex': '0', 'role': 'application', 'aria-label': `${name}: arrow keys change it`})
    if (background) node.style.background = background
    const refresh = () => {
        const [x, y] = get()
        dot.style.left = 100 * x + '%'
        dot.style.top = 100 * (1 - y) + '%'
    }
    const to = (x: number, y: number) => {
        set(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)))
        refresh()
    }
    drag(node, begin, (x, y) => to(x, 1 - y))
    node.addEventListener('keydown', e => {
        const step = ({ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]} as Record<string, number[]>)[e.key]
        if (!step) return
        e.preventDefault()
        if (!e.repeat) begin()
        const [x, y] = get()
        to(x + 0.04 * step[0], y + 0.04 * step[1])
    })
    refresh()
    return {node, refresh}
}

export function colors(list: {name: string, css: string}[], get: () => string, set: (name: string) => void, begin: Begin): Widget {
    const buttons = list.map(({name, css}) => {
        const b = el('button', 'tpw-color', [], {'type': 'button', 'aria-label': name, 'title': name})
        b.style.background = css
        b.onclick = () => {
            begin()
            set(name)
            refresh()
        }
        return b
    })
    const refresh = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(get() === list[i].name)))
    refresh()
    return {node: el('div', 'tpw-colors', buttons), refresh}
}

export function chips(list: string[], get: () => string, set: (name: string) => void, begin: Begin): Widget {
    const buttons = list.map(name => {
        const b = el('button', '', [name], {type: 'button'})
        b.onclick = () => {
            begin()
            set(name)
            refresh()
        }
        return b
    })
    const refresh = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(get() === list[i])))
    refresh()
    return {node: el('div', 'tpw-row', buttons, {style: 'gap:2px'}), refresh}
}

export function range(label: string, min: number, max: number, get: () => number, set: (v: number) => void, begin: Begin, step = (max - min) / 200): Widget {
    const input = el('input', '', [], {'type': 'range', 'min': String(min), 'max': String(max), 'step': String(step), 'aria-label': label})
    input.addEventListener('pointerdown', begin)
    input.addEventListener('keydown', e => !e.repeat && begin())
    input.addEventListener('input', () => set(+input.value))
    const refresh = () => { input.value = String(get()) }
    refresh()
    return {node: el('label', 'tpw-range', [el('span', '', [label]), input]), refresh}
}

/** A ball that is lit from where the lamp is. Drag the light over it: x and y from -1 to 1 */
export function lightBall(get: () => [number, number], set: (x: number, y: number) => void, begin: Begin): Widget {
    const node = el('div', 'tpw-ball', [], {'tabindex': '0', 'role': 'application', 'aria-label': 'Place of the lamp: drag the light over the ball, or use the arrow keys'})
    const refresh = () => {
        const [x, y] = get()
        node.style.background = `radial-gradient(circle at ${50 + 42 * x}% ${50 - 42 * y}%,#fff 0,#f3dfc9 9%,#b98f72 34%,#4b362b 68%,#1b1512 100%)`
    }
    drag(node, begin, (x, y) => {
        set(2 * x - 1, 1 - 2 * y)
        refresh()
    })
    node.addEventListener('keydown', e => {
        const step = ({ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]} as Record<string, number[]>)[e.key]
        if (!step) return
        e.preventDefault()
        const [x, y] = get()
        set(Math.max(-1, Math.min(1, x + 0.08 * step[0])), Math.max(-1, Math.min(1, y + 0.08 * step[1])))
        refresh()
    })
    refresh()
    return {node, refresh}
}
