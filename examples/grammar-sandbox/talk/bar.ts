import type {Village} from '../folk/village.js'
import type {Models} from './models.js'
import type {Ears} from './ears.js'
import {Thoughts} from './thoughts.js'

// The line to talk to them, over the sandbox's tray; and, while somebody is picked, the card that shows how they decide (thoughts.ts).

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/></svg>'
/** what can be said, one after the other in the empty line */
const HINTS = ['Come here', 'Follow me', 'Go and talk to Wren', 'Everyone, dance!', 'Build a house here', 'What are you doing?']
export interface Desk {village: Village, models: Models, ears: Ears, picked(): number | null, pick(id: number | null): void, say(text: string): void}
export class Bar {
    readonly root = make('div', 'f-ui')
    readonly input = make('input') as HTMLInputElement
    private _to = make('button', 'f-to')
    private _mic = make('button', 'f-mic')
    private _hint = 0
    private _thoughts = new Thoughts(() => { const {state, part, why} = this._d.models; return state.mind === 'ready' ? null : state.mind === 'loading' ? `The model that decides is being loaded: ${Math.round(part.mind * 100)}%` : state.mind === 'failed' ? `The model that decides did not load: ${why.mind}` : 'The model that decides is not loaded: reload the page' })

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
        this.root.append(this._thoughts.root, form)
        setInterval(() => { this._hint = (this._hint + 1) % HINTS.length; this._words() }, 5000)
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
        this._words()
        this._thoughts.show(v.souls.get(picked ?? -1) ?? null)
        document.body.classList.toggle('minding', v.souls.has(picked ?? -1))
    }
}
