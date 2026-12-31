import type {Soul} from '../folk/village.js'

// How somebody decided: who they are (to be written anew by the player), what the model was told, and how well it found each thing they could do to fit.

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
export class Thoughts {
    readonly root = make('section', 'f-mind')
    private _name = make('h3')
    private _who = make('textarea')
    private _told = make('p')
    private _list = make('div', 'f-options')
    private _note = make('small')
    private _soul: Soul | null = null
    private _shown = ''

    /** `state`: of the model that decides, in words (null: it is there) */
    constructor(private _state: () => string | null) {
        const again = make('button', '', 'Think again')
        again.type = 'button'
        again.title = 'Drops what they do now and asks the model anew'
        again.onclick = () => { const s = this._soul; if (s) { s.body.stop(); s.body.queue.length = 0; void s.mind.decide() } }
        Object.assign(this._who, {rows: 2, maxLength: 160, spellcheck: false})
        this._who.setAttribute('aria-label', 'Who they are')
        this._who.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); this._who.blur() } }
        this._who.onchange = () => { const s = this._soul, t = this._who.value.trim().replace(/\s+/g, ' '); if (!s) return; s.mind.who = t || s.mind.trait.is; this._who.value = s.mind.who; s.mind.again() }
        this.root.append(make('div', 'f-head', this._name, again), make('label', '', make('span', '', 'Who they are: write it anew'), this._who), make('h4', '', 'What the model was told'), this._told, make('h4', '', 'What fits best, it says'), this._list, this._note)
        this.root.hidden = true
    }
    show(s: Soul | null) {
        if (s !== this._soul) { this._soul = s; this._shown = ''; this._name.textContent = s?.name ?? ''; this._who.value = s?.mind.who ?? '' }
        this.root.hidden = !s
        if (!s) return
        const d = s.mind.decision, state = this._state(), key = `${s.mind.thinking} ${state} ${d?.at} ${d?.took}`
        if (key === this._shown) return
        this._shown = key
        this._told.textContent = d?.story ?? s.mind.story()
        // (the options as they were weighed, the likeliest first)
        this._list.replaceChildren(...(d?.options ?? []).map((o, k) => ({...o, k})).sort((a, b) => b.share - a.share).slice(0, 7).map(o => {
            const row = make('div', o.k === d!.chosen ? 'chosen' : '', make('span', '', o.wish), make('b', '', o.share < 0.005 ? '<1%' : Math.round(o.share * 100) + '%'))
            row.style.setProperty('--share', (o.share * 100).toFixed(1) + '%')
            return row
        }))
        this._note.textContent = state ?? (s.mind.thinking ? 'Thinking…' : d ? `Decided in ${(d.took / 1000).toFixed(d.took < 950 ? 2 : 1)} s. Usually the best one is taken, now and then the next.` : 'Decides as soon as there is nothing else to do.')
    }
}
