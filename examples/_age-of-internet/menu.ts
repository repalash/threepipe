/** What is around the game: the start, a break, the settings and the end. It knows nothing of the rules, and says what was chosen */
import {LevelId, LEVELS, StageId, STAGES, YEARS} from './sim.js'

export interface Settings {sound: boolean, music: boolean, /** all that makes it look good, or a fast picture on a slow machine */ picture: 'best' | 'fast', /** the last choices, and the fewest days it took against each */ level: LevelId, stage: StageId, name: string, best: Record<string, number | undefined>}
export type Screen = 'start' | 'new' | 'pause' | 'settings' | 'controls' | 'code' | 'end'
/** How it ended, or how it stands */
export interface Result {
    won: boolean
    title: string
    text: string
    /** Each company: its name, its colour, and a number for each row */
    companies: {name: string, color: string, values: (number | string)[], line: number[]}[]
    rows: string[]
    /** One can go on after that */
    goesOn: boolean
}
const KEY = 'age-of-internet settings'
export const readSettings = (): Settings => {
    const first: Settings = {sound: true, music: true, picture: matchMedia('(pointer: coarse)').matches ? 'fast' : 'best', level: 'easy', stage: 'garage', name: '', best: {}}
    try {
        return {...first, ...JSON.parse(localStorage.getItem(KEY) ?? '{}')}
    } catch {
        return first
    }
}
const safe = (text: string) => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

export class Menu {
    screen?: Screen
    private _back: Screen = 'start'
    private _drawn?: Screen
    private _result?: Result
    /** There is a game to go on with */
    saved?: string
    /** The code of the present game, for another device */
    code?: string
    /** What went wrong with a code */
    private _note = ''

    constructor(private _el: HTMLElement, readonly settings: Settings, private _on: {
        start(level: LevelId, name: string, stage: StageId): Promise<void>
        goOn(): void
        leave(): void
        /** Goes on with the game that has this code: or says why not */
        open(code: string): Promise<string | undefined>
        changed(): void
        click(): void
        controls(): string
    }) {
        _el.addEventListener('click', e => {
            const b = (e.target as HTMLElement).closest('button')
            if (b) this._tap(b)
        })
        _el.addEventListener('keydown', e => {
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') this._tap(_el.querySelector<HTMLElement>('[data-do=play], [data-do=open]')!)
        })
    }

    show(screen?: Screen, result?: Result) {
        this._note = ''
        if (screen && screen !== 'code' && screen !== 'settings' && screen !== 'controls') this._back = screen
        this.screen = screen
        if (result) this._result = result
        this._draw()
    }

    /** One step back: false if there is nothing to go back to */
    back(): boolean {
        if (this.screen === 'settings' || this.screen === 'controls') this.show(this._back)
        else if (this.screen === 'new' || this.screen === 'code') this.show('start')
        else if (this.screen === 'pause') this._on.goOn()
        else return false
        return true
    }

    private _tap(b: HTMLElement) {
        const {do: what, value} = b.dataset, s = this.settings
        this._on.click()
        if (what === 'level') s.level = value as LevelId
        else if (what === 'stage') s.stage = value as StageId
        else if (what === 'sound' || what === 'music') s[what] = !s[what]
        else if (what === 'picture') s.picture = value as Settings['picture']
        else if (what === 'play') {
            s.name = (this._el.querySelector('input')?.value ?? '').trim().slice(0, 18)
            this._save()
            b.textContent = 'One moment…'
            return void this._on.start(s.level, s.name || 'Your company', s.stage).catch(() => b.textContent = 'It did not work. Try again')
        } else if (what === 'open') {
            const text = this._el.querySelector('input')!.value
            b.textContent = 'One moment…'
            void this._on.open(text).then(note => {
                if (!note || this.screen !== 'code') return
                this._note = note
                this._draw()
                this._el.querySelector('input')!.value = text
            })
            return
        } else if (what === 'copy') {
            void navigator.clipboard?.writeText(b.dataset.text ?? '').then(() => b.textContent = 'Copied').catch(() => undefined)
            return
        } else if (what === 'go') return this._on.goOn()
        else if (what === 'leave') return this._on.leave()
        else if (what === 'back') return void this.back()
        else if (what) return this.show(what as Screen)
        // the name that is being typed stays
        const name = this._el.querySelector('input')?.value
        if (name !== undefined) s.name = name
        this._save()
        this._on.changed()
        this._draw()
        this._el.querySelector<HTMLElement>(value ? `[data-do=${what}][data-value=${value}]` : `[data-do=${what}]`)?.focus()
    }

    private _save() {
        try {
            localStorage.setItem(KEY, JSON.stringify(this.settings))
        } catch {
            // then they are only for now
        }
    }
    /** So many days it took to win: is it the best so far? */
    record(level: string, days: number): boolean {
        const old = this.settings.best[level]
        if (old !== undefined && old <= days) return false
        this.settings.best[level] = days
        this._save()
        return true
    }

    private _draw() {
        const {screen, settings: s} = this, el = this._el
        el.hidden = !screen
        // it comes in once, and not again when only something on it has changed
        const isNew = screen !== this._drawn
        this._drawn = screen
        el.classList.toggle('comes', isNew)
        document.body.classList.toggle('menu', !!screen)
        document.body.dataset.screen = screen ?? ''
        if (!screen) return
        const button = (what: string, text: string, kind = '', value = '') => `<button type="button" data-do="${what}"${value && ` data-value="${value}"`} class="${kind}">${text}</button>`
        const back = button('back', 'Back', 'quiet'), title = '<h1><small>Age of</small>Internet</h1>'
        const onOff = (what: 'sound' | 'music', text: string) => `<button type="button" role="switch" aria-checked="${s[what]}" data-do="${what}" class="row"><b>${text}</b><i>${s[what] ? 'On' : 'Off'}</i></button>`
        // the names side by side, and only what is said of the one that is chosen
        const choice = (title_: string, what: string, all: Record<string, {name: string, says: string}>, now: string, days?: number) => `<h3>${title_}</h3><div class="levels" role="group" aria-label="${title_}">${Object.entries(all).map(([k, o]) =>
            `<button type="button" data-do="${what}" data-value="${k}" aria-pressed="${k === now}"><b>${o.name}</b></button>`).join('')}</div><p class="says">${all[now].says}${days ? ` <em>Won in ${YEARS.first + YEARS.each * (days - 1)}</em>` : ''}</p>`
        el.innerHTML = {
            start: () => `${title}<p>From a garage to one of the biggest companies there are.</p><nav>${this.saved ? button('go', `Go on<small>${this.saved}</small>`, 'main') : ''}${button('new', 'New game', this.saved ? '' : 'main')}${button('code', 'Go on with a code')}${button('controls', 'Controls')}${button('settings', 'Settings')}</nav>`,
            new: () => `<h2>New game</h2><label>Your company<input type="text" maxlength="18" placeholder="Your company" autocomplete="off" spellcheck="false" value="${safe(s.name)}"></label>${choice('Where do you begin?', 'stage', STAGES, s.stage)}${choice('Who do you play against?', 'level', LEVELS, s.level, s.best[`${s.stage} ${s.level}`])}<nav>${button('play', 'Start', 'main')}${back}</nav>`,
            code: () => `<h2>Go on with a code</h2><label>The code of your game<input type="text" maxlength="20" placeholder="ABCD-EFGH-JKLM" autocomplete="off" autocapitalize="characters" spellcheck="false"></label><p>${this._note || 'You find it in the menu of the game, on the other device.'}</p><nav>${button('open', 'Go on', 'main')}${back}</nav>`,
            pause: () => `<h2>Menu</h2><p>The game stands still. ${this.code ? 'Your game is saved. With this code you can go on with it on any device:' : 'Your game is saved in this browser.'}</p>${this.code ? `<div class="code" data-private><b>${this.code}</b><button type="button" data-do="copy" data-text="${this.code}">Copy</button></div>` : ''}<nav>${button('go', 'Go on', 'main')}${button('controls', 'Controls')}${button('settings', 'Settings')}${button('leave', 'Back to the start')}</nav>`,
            settings: () => `<h2>Settings</h2><div class="rows">${onOff('music', 'Music')}${onOff('sound', 'Sounds')}<div class="row"><b>Picture</b><span>${button('picture', 'Best', s.picture === 'best' ? 'on' : '', 'best')}${button('picture', 'Fast', s.picture === 'fast' ? 'on' : '', 'fast')}</span></div></div><nav>${back}</nav>`,
            controls: () => `<h2>Controls</h2>${this._on.controls()}<nav>${back}</nav>`,
            end: () => this._end(button),
        }[screen]()
        if (!isNew) return
        el.scrollTop = 0
        const input = el.querySelector('input')
        if (input && matchMedia('(pointer: fine)').matches && !s.name) input.focus()
    }

    private _end(button: (what: string, text: string, kind?: string) => string): string {
        const {title, text, companies, rows, goesOn, won} = this._result!, most = Math.max(1, ...companies.flatMap(c => c.line)), long = Math.max(2, ...companies.map(c => c.line.length)), W = 560, H = 150
        const graph = companies.map(c => `<polyline points="${c.line.map((v, i) => `${(i / (long - 1) * (W - 8) + 4).toFixed(1)},${(H - 4 - v / most * (H - 12)).toFixed(1)}`).join(' ')}" fill="none" stroke="${c.color}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`).join('')
        return `<h2 class="${won ? 'won' : 'lost'}">${title}</h2><p>${text}</p><table><thead><tr><th></th>${companies.map(c => `<th><i style="background:${c.color}"></i>${safe(c.name)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr><th>${r}</th>${companies.map(c => `<td>${c.values[i]}</td>`).join('')}</tr>`).join('')}</tbody></table>
            <figure><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cash earned from day to day"><path d="M4 ${H - 4}H${W - 4}" stroke="#ffffff40" stroke-width="2"/>${graph}</svg><figcaption>Cash earned, year after year</figcaption></figure><nav>${button('new', 'New game', 'main')}${goesOn ? button('go', 'Go on playing') : ''}${button('leave', 'Back to the start', 'quiet')}</nav>`
    }
}
