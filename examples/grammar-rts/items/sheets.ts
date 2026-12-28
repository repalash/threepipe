import {type Match, PEOPLES} from '../play/match.js'
import {icon} from '../ui/icons.js'
import {readJson, writeJson} from '../storage.js'
import type {NewGame} from './game.js'
import {FAR, type Keeper, NEAR, type Slot} from './keep.js'
import type {Sounds} from './sounds.js'
import type {Table} from './table.js'
import {MOTION} from './weather.js'

// What lies over the game while one does not play: the choices before a new one, and how one went. Each is an item (a panel), and
// only one is open at a time (interface.ts puts them in the page).

export const SHEETS = ['start-panel', 'saves-panel', 'settings-panel', 'ending-panel'] as const
export type SheetId = typeof SHEETS[number]
/** what the sheets ask of the page */
export interface Desk {
    begin(n: NewGame, guide: boolean): void
    keeper: Keeper
    sounds: Sounds
    /** the game is kept there; one that was kept goes on */
    keep(s: Slot): Promise<void>
    goOn(s: Slot): Promise<void>
    /** how fast time goes */
    speed: number
    /** first steps wanted: not after they were seen once */
    guide: boolean
    /** there can be battles; why not */
    canFight(): boolean
    has(item: string): boolean
    playerColour(): string
    close(): void
    open(id: SheetId): void
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...of: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...of); return e }
const sign = (name: string) => { const e = make('i', 'g-icon'); e.innerHTML = icon(name); return e }
const LAST = 'gablecrown-new-game', LESS = 'gablecrown-less-movement'
MOTION.less = readJson<boolean | null>(LESS, null)
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }
const FIRST: NewGame = {battle: false, people: 'lowland', rivals: 1, level: 'normal', land: 'valley', seed: 7, known: false}

export class Sheets {
    private _wants: boolean | null = null
    private _far: Slot[] | string | null = null
    private _said = ''
    private _sure = ''
    private _new: NewGame = {...FIRST, ...readJson<Partial<NewGame>>(LAST, {})}
    constructor(private _play: Match, private _table: Table, private _desk: Desk) {}

    /** what a sheet shows now; `alone`: on its own page, with an example where there is nothing yet */
    draw(id: SheetId, box: HTMLElement, alone: boolean) {
        const again = () => this.draw(id, box, alone)
        box.replaceChildren(...id === 'start-panel' ? this._start(again, alone) : id === 'saves-panel' ? this._saves(again, alone) : id === 'settings-panel' ? this._settings(again) : this._ending(alone))
    }

    /** one of a few: a row of buttons, the chosen one marked */
    private _choice<T extends string | number | boolean>(name: string, now: T, of: [T, string, string?][], set: (v: T) => void) {
        const row = make('div', 'g-pick'), all = make('div', 'g-choice', make('span', 'g-name', name), row)
        row.setAttribute('role', 'group')
        row.setAttribute('aria-label', name)
        for (const [v, label, no] of of) { const b = make('button', '', label); b.setAttribute('aria-pressed', String(v === now)); b.disabled = !!no; b.title = no ?? ''; b.onclick = () => set(v); row.append(b) }
        return all
    }
    button(name: string, text: string, f: () => void, main = false) { const b = make('button', 'g-button' + (main ? '' : ' g-second'), sign(name), make('span', '', text)); b.onclick = f; return b }

    private _start(again: () => void, alone: boolean): Node[] {
        const n = this._new, t = this._table, fights = alone || this._desk.canFight(), set = <K extends keyof NewGame>(k: K) => (v: NewGame[K]) => { n[k] = v; writeJson(LAST, n); again() }, battle = n.battle && fights
        const people = t.get(n.people + '-people'), last = alone || !this._desk.has('saving-rule') ? undefined : this._desk.keeper.near().filter(s => s.name).sort((a, b) => b.when - a.when)[0]
        return [make('h2', '', 'A new game'),
            ...last ? [make('div', 'g-row g-last', this.button('play', 'Go on', () => { void this._do(async() => this._desk.goOn(last), again) }, true), make('small', '', `${last.name}, ${ago(last.when)}`)), ...this._said ? [make('p', 'g-bad', this._said)] : []] : [],
            this._choice('The game', battle, [[false, 'A peaceful town'], [true, 'Battles', fights ? undefined : 'Its rules are still in scratch: the Opponent, Winning and Fighting rule, and the Made map']], set('battle')),
            make('p', '', battle ? 'Another town wants the land as you do. The last one standing has won, or whoever keeps a lantern spire lit.' : `Nobody to fight for the land, and no end.${this._desk.has('raiding-rule') ? ' But outlaws come out of the wilds.' : ''}`),
            this._choice('Your people', n.people, PEOPLES.map(p => [p, t.get(p + '-people').name.replace(' people', ''), this._desk.has(p + '-people') || alone || p === 'lowland' ? undefined : 'Still in scratch']), set('people')),
            make('p', '', people.says),
            ...battle ? [this._choice('Others', n.rivals, [[1, 'One'], [2, 'Two'], [3, 'Three']], set('rivals')), this._choice('How strong', n.level, [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], set('level'))] : [],
            this._choice('The land', n.land, [['valley', 'Valley'], ['hills', 'Hills']], set('land')),
            this._choice('Which one', 0, [[0, `Number ${n.seed}`], [1, 'Another']], v => { if (v) set('seed')(1 + Math.floor(Math.random() * 200)) }),
            this._choice('What you know of it', n.known, [[false, 'Only what is near'], [true, 'All of it']], set('known')),
            ...alone || this._desk.has('guide-panel') ? [this._choice('First steps', this._wants ?? this._desk.guide, [[true, 'Show me'], [false, 'I know them']], v => { this._wants = v; again() })] : [],
            make('div', 'g-row', this.button('play', 'Begin', () => { if (!alone) this._desk.begin({...n, battle}, this._wants ?? this._desk.guide) }, true), this.button('cancel', 'Not now', () => { if (!alone) this._desk.close() }))]
    }

    /** something that takes a while and may fail: said in the sheet */
    private async _do(f: () => Promise<void>, again: () => void) {
        this._said = 'One moment …'
        again()
        try { await f(); this._said = '' } catch (e) { this._said = (e as Error).message }
        again()
    }
    /** opened: nothing said yet, the server asked anew */
    opened() { this._said = this._sure = ''; this._far = null }

    private _saves(again: () => void, alone: boolean): Node[] {
        const k = this._desk.keeper, can = !alone && !!this._play.state.town && !this._play.state.over, far = this._far
        const near: Slot[] = alone ? NEAR.map((id, i) => ({id, far: false, name: i < 2 ? ['12 min, Tile age, a peaceful town', '31 min, Glass age, against Ashwick'][i] : null, when: Date.now() - 6e5 * (i + 1)})) : k.near()
        if (alone) this._far = FAR.map(id => ({id, far: true, name: null, when: 0}))
        else if (far === null) { this._far = 'Asking the server …'; k.far().then(s => { this._far = s }, e => { this._far = (e as Error).message }).finally(again) }
        const row = (s: Slot, n: number) => {
            const auto = s.id === 'auto', sure = (what: string) => this._sure === s.id + what, small = (text: string, no: boolean, f: () => void) => { const b = make('button', '', text); b.disabled = no; b.onclick = f; return b }
            const twice = (what: string, f: () => Promise<void>) => () => { if (!sure(what)) { this._sure = s.id + what; again(); return } this._sure = ''; void this._do(async() => { await f(); if (s.far) this._far = null }, again) }
            return make('div', 'g-slot', make('div', '', make('b', '', auto ? 'By itself' : `Place ${n}`), make('small', '', s.name ? `${s.name}, ${ago(s.when)}` : 'Nothing yet')), make('div', 'g-pick',
                ...auto ? [] : [small(sure('keep') ? 'Over it?' : 'Keep', !can, s.name ? twice('keep', async() => this._desk.keep(s)) : () => void this._do(async() => { await this._desk.keep(s); if (s.far) this._far = null }, again))],
                small('Go on', alone || !s.name, () => void this._do(async() => this._desk.goOn(s), again)), small(sure('drop') ? 'Sure?' : 'Remove', alone || !s.name, twice('drop', async() => k.drop(s)))))
        }
        const there = this._far
        return [make('h2', '', 'Games kept'), ...this._said ? [make('p', 'g-bad', this._said)] : [], make('h3', '', 'On this device'), ...near.map((s, i) => row(s, i)),
            make('h3', '', 'On the server'), ...typeof there === 'string' ? [make('p', '', there)] : (there ?? []).map((s, i) => row(s, i + 1)),
            make('div', 'g-row', this.button('cancel', 'Close', () => { if (!alone) this._desk.close() }))]
    }

    private _settings(again: () => void): Node[] {
        const {loud} = this._desk.sounds, set = (more: Partial<typeof loud>) => { this._desk.sounds.set(more); again() }, near = (v: number, of: number[]) => of.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a)
        return [make('h2', '', 'Settings'),
            this._choice('Sound', loud.on, [[true, 'On'], [false, 'Off']], on => set({on})),
            this._choice('How loud', near(loud.all, [0.35, 0.7, 1]), [[0.35, 'Quiet'], [0.7, 'Middle'], [1, 'Loud']], all => set({all})),
            this._choice('Wind and birds', near(loud.outdoors, [0, 0.5, 1]), [[0, 'None'], [0.5, 'Soft'], [1, 'Full']], outdoors => set({outdoors})),
            this._choice('Movement', String(MOTION.less), [['null', 'As my device'], ['false', 'All of it'], ['true', 'Less']], v => { MOTION.less = v === 'null' ? null : v === 'true'; writeJson(LESS, MOTION.less); again() }),
            make('p', '', 'Less: no wind, and nothing swings or drops.'),
            this._choice('Time goes', this._desk.speed, [[1, 'As it is'], [2, 'Twice'], [3, 'Three times']], v => { this._desk.speed = v; again() }),
            make('div', 'g-row', this.button('cancel', 'Close', () => this._desk.close()))]
    }

    private _ending(alone: boolean): Node[] {
        const s = this._play.state, w = this._play.world, over = s.over ?? {won: true, how: 'conquest', at: 1500}, played = !alone && !!s.over
        // (on its own page: a game that never was)
        const line = (a: number, b: number) => Array.from({length: 11}, (_, k) => ({t: k * 150, score: Math.round(a * k + b * k * k)}))
        const all = played ? w.players.filter(p => !p.neutral).map(p => ({name: p.id ? p.name : 'You', colour: this._play.colourOf(p.id) ?? this._desk.playerColour(), score: w.score(p.id), age: p.age, line: [{t: 0, score: 0}, ...p.stats.history, {t: w.time, score: w.score(p.id)}], did: [Object.values(p.stats.gathered).reduce((a, b) => a + b, 0), p.stats.built, p.stats.trained, p.stats.killed, p.stats.lost]}))
            : [{name: 'You', colour: this._desk.playerColour(), score: 1420, age: 2, line: line(60, 8.2), did: [9200, 38, 71, 24, 11]}, {name: 'Ashwick', colour: this._table.colour('opponent-rule', 'first'), score: 910, age: 1, line: line(85, 0.6), did: [6400, 24, 52, 9, 31]}]
        const T = Math.max(60, over.at), top = Math.max(1, ...all.flatMap(p => p.line.map(q => q.score))), W = 420, H = 150, NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), put = (tag: string, at: Record<string, string | number>, text = '') => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); e.textContent = text; svg.append(e) }
        svg.setAttribute('viewBox', `0 0 ${W} ${H + 20}`)
        svg.setAttribute('role', 'img')
        svg.setAttribute('aria-label', 'The points of each player over time')
        const every = T > 2400 ? 600 : 300
        for (let k = 0; k * every <= T; k++) { const x = 4 + k * every / T * (W - 8); put('line', {x1: x, x2: x, y1: 6, y2: H, stroke: 'currentColor', 'stroke-opacity': 0.12}); put('text', {x: Math.min(W - 14, Math.max(8, x)), y: H + 14, 'font-size': 11, 'text-anchor': 'middle', fill: 'currentColor', 'fill-opacity': 0.7}, `${k * every / 60}`) }
        for (const p of all) put('polyline', {points: p.line.map(q => `${(4 + q.t / T * (W - 8)).toFixed(1)},${(H - q.score / top * (H - 10)).toFixed(1)}`).join(' '), fill: 'none', stroke: p.colour, 'stroke-width': 3, 'stroke-linejoin': 'round'})
        const how = {conquest: over.won ? 'No other town stands.' : 'Your town centre is gone, and no other was built in time.', lantern: over.won ? 'Your lantern spire has burned long enough.' : 'The lantern spire of another town has burned long enough.', resigned: 'You gave up.'}[over.how]
        const rows: [string, (p: typeof all[number]) => string | number][] = [['Points', p => p.score], ['Age', p => ['Timber', 'Tile', 'Glass', 'Tower'][p.age]], ['Gathered', p => Math.round(p.did[0])], ['Built', p => p.did[1]], ['Trained', p => p.did[2]], ['Beaten', p => p.did[3]], ['Lost', p => p.did[4]]]
        return [make('h2', '', over.won ? 'You have won' : 'You have lost'), make('p', '', `${how} It took ${Math.round(over.at / 60)} minutes.`), svg, make('small', 'g-axis', 'Points, over the minutes'),
            make('div', 'g-table', make('table', '', make('tr', '', make('th'), ...all.map(p => { const c = make('th', '', make('i', 'g-dot'), p.name); (c.firstChild as HTMLElement).style.background = p.colour; return c })), ...rows.map(([name, f]) => make('tr', '', make('td', '', name), ...all.map(p => make('td', '', String(f(p)))))))),
            make('div', 'g-row', this.button('play', 'A new game', () => { if (!alone) this._desk.open('start-panel') }, true), this.button('eye', 'Look at the land', () => { if (!alone) this._desk.close() }))]
    }
}
