import {data} from './data.js'

// What is on the page: the data, to be changed; the code that runs, as it is; and the messages, as they come.

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const button = (text: string, does: () => void) => { const b = make('button', '', text); b.type = 'button'; b.onclick = does; return b }

export class Panel {
    readonly root = make('section', 'p-panel')
    readonly line = make('form', 'p-say')
    readonly input = make('input')
    private _log = make('div', 'p-log')
    private _state = make('small')
    private _switch = make('div', 'p-switch')
    /** `turn`: what answers now */
    constructor(say: (text: string) => void, turn: (to: 'table' | 'model') => void) {
        const code = make('pre'), which = (to: 'table' | 'model', text: string) => { const b = button(text, () => { this.turned(to); turn(to) }); b.dataset.to = to; return b }
        this._switch.append(which('table', 'Table'), which('model', 'Model'))
        this.turned('table')
        void fetch(new URL('./agent.js', import.meta.url).href).then(async f => f.text()).then(t => { code.textContent = t.replace(/\n?\/\/# sourceMappingURL.*\s*$/, '') })
        this.root.append(
            make('div', 'p-part', make('h3', '', 'Data'), make('h4', '', 'Table 1: name → what is known'), this._rows('table', {x: 0, z: 0}), make('h4', '', 'Table 2: prompt → response'), this._rows('responses', ''),
                make('h4', '', 'Actions'), ...Object.keys(data.actions).map(k => make('div', 'p-row', make('b', '', k), this._area(data.actions[k].description, v => { data.actions[k].description = v }))),
                make('h4', '', 'Instructions'), this._area(data.instructions, v => { data.instructions = v })),
            make('div', 'p-part', make('h3', '', 'Code'), code),
            make('div', 'p-part', make('div', 'p-head', make('h3', '', 'Messages'), this._switch), this._state, this._log))
        Object.assign(this.input, {type: 'text', autocomplete: 'off', maxLength: 300})
        this.input.setAttribute('aria-label', 'Say something')
        const send = make('button', '', 'Send')
        this.line.append(this.input, send)
        this.line.onsubmit = e => { e.preventDefault(); const t = this.input.value.trim(); if (t && !this.input.disabled) { this.input.value = ''; say(t) } }
        // (what is written here is no key of the sandbox's)
        for (const e of [this.root, this.line]) e.addEventListener('keydown', k => k.stopPropagation())
    }
    private _area(value: string, set: (v: string) => void) { const t = make('textarea'); t.value = value; t.rows = 2; t.spellcheck = false; t.oninput = () => set(t.value); return t }
    /** one table: names, and what stands beside them, as JSON; prompts and responses are plain text, just as they are */
    private _rows(of: 'table' | 'responses', empty: unknown): HTMLElement {
        const root = make('div'), text = of === 'responses', draw = () => root.replaceChildren(...Object.keys(data[of]).map(name => {
            const key = make('textarea'), value = make('textarea')
            let now = name
            key.value = name
            value.value = text ? data[of][name] : JSON.stringify(data[of][name])
            key.rows = value.rows = 1
            key.spellcheck = value.spellcheck = false
            key.setAttribute('aria-label', of + ' name')
            value.setAttribute('aria-label', of + ' value')
            key.onchange = () => { const to = text ? key.value : key.value.trim(); if (!to || to !== now && to in data[of]) { key.value = now; return } data[of] = Object.fromEntries(Object.entries(data[of]).map(([k, v]) => [k === now ? to : k, v])); now = to }
            value.oninput = () => { if (text) { data[of][now] = value.value; return } try { data[of][now] = JSON.parse(value.value); value.classList.remove('wrong') } catch { value.classList.add('wrong') } }
            const remove = button('×', () => { delete data[of][now]; draw() })
            remove.setAttribute('aria-label', 'Remove')
            return make('div', text ? 'p-pr' : 'p-kv', key, value, remove)
        }), button('Add a row', () => { let n = 1; while (`new ${n}` in data[of]) n++; data[of][`new ${n}`] = empty; draw() }))
        draw()
        return root
    }
    turned(to: 'table' | 'model') { for (const b of this._switch.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.to === to)) }
    /** what goes on, over the messages and in the empty line */
    tell(text: string, can: boolean) { this._state.textContent = text; this.input.placeholder = text; this.input.disabled = !can }
    private _round = 0
    private _out: HTMLElement | null = null
    /** a line of the messages. `piece`: a bit of the text that comes out, as it is written */
    show(what: string, value: any) {
        const row = (text: string) => { const is = make('span', '', text); this._log.append(make('div', 'p-' + what.replace(' ', '-'), make('b', '', what), is)); return is }
        if (what === 'you') this._round = 0
        if (what === 'text in') { this._log.append(make('h4', '', `Round ${++this._round}`)); this._out = null }
        if (what === 'piece') { what = 'text out'; this._out ??= row(''); this._out.textContent += value } else if (what === 'text out') { this._out ??= row(''); this._out.textContent = value || '(nothing: this text is not in table 2)' } else row(typeof value === 'string' ? value : value.join('\n'))
        const p = this._log.parentElement!
        p.scrollTop = p.scrollHeight
    }
}
