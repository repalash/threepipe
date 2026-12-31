import type {Soul, Village} from '../folk/village.js'
import type {ModelId} from './model-list.js'
import {Models} from './models.js'
import type {Ears} from './ears.js'
import {Thoughts} from './thoughts.js'

// The page's own two cards: who lives here and what they are at (top left), and the line to talk to them (over the sandbox's tray).

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/></svg>'
const FACE: Record<Soul['mind']['mood'], string> = {happy: '☺', fine: '●', tired: 'z', hungry: '!', lonely: '…'}
/** what can be said, one after the other in the empty line */
const HINTS = ['Go to the well', 'Chop a tree, then sit by the fire', 'Build a house here', 'Tell Ash he is lazy', 'Everyone, dance!', 'Follow me', 'I am starving, find us something to eat', 'What are you doing?', 'Clover, go to the hay']
const BRAINS: [ModelId, string, string][] = [['mind', 'Decides what they do', 'Until it is there they only do as they are told'], ['sense', 'Understands what you mean', 'By words alone until it is there'], ['ears', 'Hears you speak', 'Loaded when you first press the microphone'], ['voice', 'Talks freely', 'A language model; ready-made lines until it is there']]

export interface Desk {village: Village, models: Models, ears: Ears, picked(): number | null, pick(id: number | null): void, say(text: string): void, load(m: ModelId): void}
export class Bar {
    readonly root = make('div', 'f-ui')
    readonly input = make('input') as HTMLInputElement
    private _list = make('div', 'f-list')
    private _to = make('button', 'f-to')
    private _mic = make('button', 'f-mic')
    private _brains = make('details', 'f-brains')
    private _rows = new Map<number, HTMLElement>()
    private _hint = 0
    private _thoughts = new Thoughts(() => { const {state, part, why} = this._d.models; return state.mind === 'ready' ? null : state.mind === 'loading' ? `The model that decides is being loaded: ${Math.round(part.mind * 100)}%` : state.mind === 'failed' ? `The model that decides did not load: ${why.mind}` : 'The model that decides is not loaded: see Their brains' })

    constructor(private _d: Desk) {
        const {input} = this, form = make('form', 'f-say', this._to, input, this._mic)
        Object.assign(input, {type: 'text', autocomplete: 'off', maxLength: 200, spellcheck: false, enterKeyHint: 'send'})
        input.setAttribute('aria-label', 'Say something')
        this._to.type = this._mic.type = 'button'
        this._to.title = 'To whom: click a name, or somebody on the land'
        this._to.onclick = () => _d.pick(null)
        this._mic.innerHTML = MIC
        this._mic.title = 'Speak: hold it, or hold V'
        this._mic.setAttribute('aria-label', 'Speak')
        form.onsubmit = e => { e.preventDefault(); const t = input.value.trim(); if (t) _d.say(t); input.value = '' }
        input.onkeydown = e => { if (e.key === 'Escape') input.blur(); e.stopPropagation() }
        this._mic.onpointerdown = e => { this._mic.setPointerCapture(e.pointerId); void this.speak(true) }
        this._mic.onpointerup = this._mic.onpointercancel = () => void this.speak(false)
        addEventListener('keydown', e => {
            if ((e.target as HTMLElement).matches('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return
            if (e.key === 'Enter') { e.preventDefault(); input.focus() } else if (e.key.toLowerCase() === 'v' && !e.repeat) void this.speak(true)
        })
        addEventListener('keyup', e => { if (e.key.toLowerCase() === 'v') void this.speak(false) })
        addEventListener('blur', () => void this.speak(false))
        const top = this._brains.appendChild(make('summary', '', 'Their brains'))
        top.title = 'Which models run in this page'
        this.root.append(make('div', 'f-folk', this._list, this._brains), this._thoughts.root, form)
        setInterval(() => { this._hint = (this._hint + 1) % HINTS.length; this._words() }, 5000)
        this.models()
        this.draw()
    }
    private _heard = false
    private _speaking = false
    /** held: it listens; let go: what was said is said */
    async speak(on: boolean) {
        const {ears, models} = this._d
        if (on === this._speaking) return
        this._speaking = on
        if (on) {
            try { await ears.begin(); void models.load('ears') } catch { this._speaking = false; this.tell(self.origin === 'null' ? 'This address gives pages no microphone: write to them' : 'No microphone: allow it in the browser'); return }
            // (let go before it had begun)
            if (!this._speaking) { await ears.end(); return }
            this._mic.classList.add('on')
            this.tell('Listening…')
            return
        }
        this._mic.classList.remove('on')
        if (!ears.on) return
        const sound = await ears.end().catch(() => null)
        if (!sound) { this.tell('Nothing was heard: hold it while you speak.'); return }
        this.tell(models.state.ears === 'ready' ? 'One moment…' : 'The ears are being loaded…')
        try { const text = (await models.hear(sound)).trim(); this.tell(''); if (text) this._d.say(text) } catch (e) { this.tell((e as Error).message) }
    }
    private _told = ''
    private _toldAt = 0
    tell(text: string) { this._told = text; this._toldAt = performance.now(); this._words() }
    private _words() {
        if (this._told && performance.now() - this._toldAt > 6000 && !this._speaking) this._told = ''
        const s = this._d.village.souls.get(this._d.picked() ?? -1)
        this.input.placeholder = this._told || (this._heard ? '' : 'Try: ') + HINTS[this._hint]
        this._to.textContent = s ? s.name : 'Anyone'
        this._to.classList.toggle('one', !!s)
    }
    said() { this._heard = true; this._words() }

    /** a few times a second */
    draw() {
        const {village: v} = this._d, picked = this._d.picked()
        for (const [id, r] of this._rows) if (!v.souls.has(id)) { r.remove(); this._rows.delete(id) }
        for (const s of v.souls.values()) {
            let r = this._rows.get(s.id)
            if (!r) {
                r = make('button', 'f-one', make('i'), make('b', '', s.name), make('span'))
                r.onclick = () => this._d.pick(this._d.picked() === s.id ? null : s.id)
                this._rows.set(s.id, r)
                this._list.append(r)
            }
            const {task} = s.body, does = s.body.held ? 'up in the air!' : s.mind.thinking ? 'thinking…' : task ? v.wordsFor(task) : 'nothing', load = s.load.many ? ` (${s.load.many} ${s.load.what})` : '', text = does + load
            const [face, , span] = r.children as unknown as HTMLElement[]
            if (span.textContent !== text) span.textContent = text
            const {mood} = s.mind
            if (face.dataset.mood !== mood) { face.dataset.mood = mood; face.textContent = FACE[mood]; r.title = `${s.name} is ${mood === 'fine' ? 'well' : mood}` }
            r.setAttribute('aria-pressed', String(picked === s.id))
        }
        this._words()
        this._thoughts.show(v.souls.get(picked ?? -1) ?? null)
        document.body.classList.toggle('minding', v.souls.has(picked ?? -1))
    }
    /** the models: what each is for, whether it is there */
    models() {
        const {models: m} = this._d, rows = BRAINS.map(([id, is, else_]) => {
            const state = m.state[id], b = make('button', '', state === 'ready' ? 'On' : state === 'loading' ? Math.round(m.part[id] * 100) + '%' : state === 'failed' ? 'Try again' : `Load ${Models.mb(id)} MB`)
            b.disabled = state === 'ready' || state === 'loading'
            b.onclick = () => this._d.load(id)
            return make('div', 'f-brain ' + state, make('span', '', make('b', '', is), make('small', '', state === 'failed' ? m.why[id] ?? 'It did not load' : state === 'ready' ? 'Runs in this page' : else_)), b)
        })
        this._brains.replaceChildren(this._brains.firstElementChild!, ...rows)
    }
}
