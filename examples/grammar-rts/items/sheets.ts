import {MAPS} from '../play/maps/index.js'
import {AGE_ITEMS, type Match, PEOPLES} from '../play/match.js'
import {icon} from '../ui/icons.js'
import {TOUCH} from '../ui/touch.js'
import {readJson, writeJson} from '../storage.js'
import type {NewGame} from './game.js'
import type {Moves} from './interface.js'
import {FAR, type Kept, type Keeper, NEAR, type Slot} from './keep.js'
import type {Sounds} from './sounds.js'
import {type Level, TOUCHED} from './strength.js'
import type {Table} from './table.js'
import {MOTION} from './weather.js'

// What lies over the game while one does not play, as the older game has it (ui/menus.ts): the title and a new game's choices, the
// pause menu, the games kept, the settings, how to play, how a game went. Each is an item (a panel), only one is open at a time
// (interface.ts puts them in the page).

export const SHEETS = ['start-panel', 'menu-panel', 'saves-panel', 'settings-panel', 'ending-panel'] as const
export type SheetId = typeof SHEETS[number]
/** what the sheets ask of the page */
export interface Desk {
    /** resolves when the land and the town stand */
    begin(n: NewGame, guide: boolean): Promise<void>
    /** straight into the sandbox, on a land of its own */
    freely(n: NewGame): Promise<void>
    keeper: Keeper
    sounds: Sounds
    /** the game is kept there; one that was kept goes on */
    keep(s: Slot): Promise<void>
    goOn(s: Slot): Promise<void>
    /** the game as a file, and one from a file */
    written(): {name: string, game: Kept}
    goOnWith(k: Kept): Promise<void>
    moves(v?: Partial<Moves>): Moves
    picture(v?: Level | null): Level | null
    /** first steps wanted: not after they were seen once */
    guide: boolean
    steps(): void
    resign(): void
    /** there can be battles */
    canFight(): boolean
    has(item: string): boolean
    /** a sheet can be opened (its item is out of scratch) */
    shown(id: SheetId): boolean
    playerColour(): string
    close(): void
    open(id: SheetId): void
    items?(): void
    sandbox(): (() => void) | undefined
    /** the window to play with an AI (together/) */
    friend(): void
}

const kbd = (k: string) => `<kbd>${k}</kbd>`
/** the controls at a glance: ? opens and closes them */
export const CONTROLS = () => (TOUCH ? [
    ['Look', 'drag · pinch · twist'],
    ['Pick', 'tap · twice: all of a kind · box button, drag'],
    ['Let go', 'the × button, or tap with two fingers'],
    ['Order', 'tap where to go, a tree, a site, an enemy'],
    ['Build', 'drag it, or tap a place, then ✓'],
    ['Button', 'hold it: what it is'],
] : [
    ['Look', `${kbd('W')}${kbd('A')}${kbd('S')}${kbd('D')}, edges or right-drag · wheel · ${kbd('Q')}${kbd('E')} or Alt-drag`],
    ['Pick', `click · drag a box · ${kbd('Shift')} adds · twice: all of a kind`],
    ['Let go', `click open ground · ${kbd('Esc')}`],
    ['Order', `right-click · ${kbd('Shift')}: afterwards · ${kbd('A')} attack · ${kbd('X')} stop`],
    ['Build', `${kbd('B')} town · ${kbd('V')} war · ${kbd('R')} turns`],
    ['Go to', `${kbd('.')} idle · ${kbd('H')} town centre · ${kbd('Backspace')} last alert`],
    ['Groups', `${kbd('Ctrl')}+${kbd('1')}..${kbd('9')} set · ${kbd('1')}..${kbd('9')} pick`],
    ['Time', `${kbd('P')} stop · ${kbd('[')}${kbd(']')} speed`],
]).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')

/** what players know it by (not decided: also in tools/now/index.html and the title of items/index.html). Its id, its address and its saves stay gablecrown */
const GAME = 'Everytown'
const LAST = 'gablecrown-new-game', LESS = 'gablecrown-less-movement'
MOTION.less = readJson<boolean | null>(LESS, null)
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }
const esc = (t: string) => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const FIRST: NewGame = {battle: false, people: 'lowland', rivals: 1, level: 'normal', land: 'valley', seed: 7, known: false}
type Page = 'title' | 'new' | 'help'

export class Sheets {
    private _page: Page = 'title'
    /** where Back leads */
    private _from: SheetId = 'start-panel'
    private _save = false
    private _wants: boolean | null = null
    private _far: Slot[] | string | null = null
    private _said = ''
    private _sure = ''
    private _new: NewGame = {...FIRST, ...readJson<Partial<NewGame>>(LAST, {})}
    constructor(private _play: Match, private _table: Table, private _desk: Desk) {}

    /** opened: nothing said yet, the server asked anew */
    opened(id: SheetId | null) { this._said = this._sure = ''; this._far = null; this._page = 'title'; if (id === 'start-panel' || id === 'menu-panel') this._from = id }

    /** what a sheet shows now; `alone`: on its own page, with an example where there is nothing yet */
    draw(id: SheetId, box: HTMLElement, alone: boolean) {
        const again = () => this.draw(id, box, alone), go = (p: Page) => () => { this._page = p; again() }, desk = this._desk
        const help = this._page === 'help' && (id === 'start-panel' || id === 'menu-panel')
        const back = () => desk.open(this._from), other = (to: SheetId, save = false) => () => { this._save = save; desk.open(to) }
        box.dataset.look = help ? 'help' : id === 'start-panel' && this._page === 'title' && !alone ? 'title' : id === 'ending-panel' ? this._play.state.over?.won === false && !alone ? 'lost' : 'won' : 'card'
        box.innerHTML = help ? this._help() : id === 'start-panel' ? this._page === 'title' && !alone ? this._title() : this._start(alone) : id === 'menu-panel' ? this._menu(alone) : id === 'saves-panel' ? this._saves(again, alone) : id === 'settings-panel' ? this._settings() : this._ending(alone)
        const near = desk.keeper.near().filter(s => s.name).sort((a, b) => b.when - a.when)[0]
        // (the land takes a moment: only the name until it stands)
        const begin = (n: NewGame, steps: boolean) => {
            box.dataset.look = 'card'
            box.innerHTML = `<h1 class="logo">${GAME}</h1><p class="status">…</p>`
            desk.begin(n, steps).catch(e => { this._said = (e as Error).message; again() })
        }
        const does: Record<string, () => void> = {
            friend: () => { desk.close(); desk.friend() },
            freely: () => { box.dataset.look = 'card'; box.innerHTML = `<h1 class="logo">${GAME}</h1><p class="status">…</p>`; desk.freely({...this._new, battle: false, land: 'islands'}).catch(e => { this._said = (e as Error).message; again() }) },
            title: go('title'), new: go('new'), help: go('help'), back, close: () => desk.close(), playOn: () => { this._play.playOn(); desk.close() }, save: other('saves-panel', true), load: other('saves-panel'), settings: other('settings-panel'), goOn: () => void this._do(async() => desk.goOn(near), again),
            tutorial: () => begin({...this._new, battle: desk.canFight(), rivals: 1, level: 'easy', land: 'valley'}, true), steps: () => desk.steps(), begin: () => { begin({...this._new, battle: this._new.battle && desk.canFight()}, this._wants ?? desk.guide); this._new.seed = 1 + Math.floor(Math.random() * 99999) },
            // (pressed twice: a page in a frame may not ask)
            resign: () => { if (this._sure === 'resign') { this._sure = ''; desk.resign(); return } this._sure = 'resign'; this._said = 'Again to give up'; again() }, start: () => desk.open('start-panel'), newGame: () => { desk.open('start-panel'); this._page = 'new'; this._redraw(box) }, sandbox: () => { desk.close(); desk.sandbox()?.() }, items: () => { desk.close(); desk.items?.() },
            file: () => { const {name, game} = desk.written(); void this._toFile(name + '.json', JSON.stringify(game), again) }, fromFile: () => this._fromFile(again),
        }
        // (by itself it is only looked at; what it sets, it sets)
        for (const b of box.querySelectorAll<HTMLButtonElement>('[data-go]')) b.onclick = () => { if (!alone) does[b.dataset.go!]() }
        for (const b of box.querySelectorAll<HTMLButtonElement>('[data-f]')) b.onclick = () => { this._set('people', b.dataset.f as NewGame['people']); again() }
        for (const b of box.querySelectorAll<HTMLButtonElement>('[data-slot]')) b.onclick = () => { if (!alone) this._slot(b.dataset.slot!, again) }
        for (const e of box.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]')) e.onchange = () => { this._chosen(e); again() }
        for (const e of box.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-s]')) e.onchange = e.oninput = () => this._setting(e)
    }
    /** the other sheet, which was opened from this one, drawn anew */
    private _redraw(from: HTMLElement) { const e = from.parentElement?.querySelector<HTMLElement>('.g-start-panel'); if (e) this.draw('start-panel', e, false) }

    // ── the title
    private _title(): string {
        const d = this._desk, first = d.guide && d.has('guide-panel'), last = d.has('saving-rule') && d.keeper.near().some(s => s.name)
        return `<div class="crest">${icon('hall')}</div><h1 class="logo">${GAME}</h1><div class="rule"></div>
            <div class="col">${d.has('guide-panel') ? `<button class="${first ? 'primary' : ''}" data-go="tutorial" title="A small game with an easy rival, step by step">First steps</button>` : ''}
                <button class="${first ? '' : 'primary'}" data-go="new">New game</button>
                <button data-go="freely" title="Shape land, build, plant: all of it free, and all of it can be taken back">Sandbox</button>
                ${last ? '<button data-go="goOn">Continue</button>' : ''}
                ${d.shown('saves-panel') ? '<button data-go="load">Load</button>' : ''}
                ${d.shown('settings-panel') ? '<button data-go="settings">Settings</button>' : ''}
                <button data-go="help">Controls</button>
                <button data-go="friend">Play with an AI</button>
            </div>${this._status()}`
    }

    // ── a new game
    private _set<K extends keyof NewGame>(k: K, v: NewGame[K]) { this._new[k] = v; writeJson(LAST, this._new) }
    private _chosen(e: HTMLInputElement | HTMLSelectElement) {
        const v = e.value
        switch (e.dataset.k) {
        case 'guide': this._wants = (e as HTMLInputElement).checked; break
        case 'rivals': this._set('battle', v !== '0'); if (v !== '0') this._set('rivals', Number(v)); break
        case 'level': this._set('level', v as NewGame['level']); break
        case 'land': this._set('land', v as NewGame['land']); break
        case 'known': this._set('known', v === 'all'); break
        case 'seed': this._set('seed', Math.max(1, Math.round(Number(v)) || 1)); break
        default:
        }
    }
    private _start(alone: boolean): string {
        const n = this._new, t = this._table, d = this._desk, fights = alone || d.canFight(), battle = n.battle && fights
        const people = PEOPLES.map(p => { const no = !alone && p !== 'lowland' && !d.has(p + '-people'), i = t.get(p + '-people'); return `<button class="folk ${n.people === p ? 'on' : ''}" data-f="${p}" ${no ? 'disabled' : ''} title="${no ? 'Still in scratch' : i.says}"><b>${i.name.replace(/ people$/, '')}</b></button>` }).join('')
        const opt = (k: string, name: string, of: [string | number, string][], now: string | number, no = '') => `<label>${name}<select data-k="${k}" ${no ? `disabled title="${no}"` : ''}>${of.map(([v, l]) => `<option value="${v}" ${String(v) === String(now) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
        const why = fights ? '' : 'Still in scratch: the Opponent, Winning and Fighting rule, or the Made map'
        return `<h2>New game</h2><div class="folks">${people}</div><div class="grid">
                ${opt('rivals', 'Rivals', [[0, 'None: peaceful'], [1, 'One rival'], [2, 'Two rivals'], [3, 'Three rivals']], battle ? n.rivals : 0, why)}
                ${opt('level', 'Strength', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], n.level, battle ? '' : 'Nobody to fight')}
                ${opt('land', 'Land', MAPS.map(m => [m.id, m.name]), n.land)}
                ${opt('known', 'Map', [['near', 'Unknown'], ['all', 'Known']], n.known ? 'all' : 'near')}
                <label>Land number <input data-k="seed" type="number" min="1" value="${n.seed}"></label>
                ${alone || d.has('guide-panel') ? `<label class="check"><input data-k="guide" type="checkbox" ${this._wants ?? d.guide ? 'checked' : ''}> First steps</label>` : ''}
            </div>
            <div class="row"><button data-go="title">Back</button><button class="primary" data-go="begin">Begin</button></div>`
    }

    // ── the menu
    private _menu(alone: boolean): string {
        const d = this._desk, s = this._play.state, b = (go: string, text: string, on = true, cls = '') => alone || on ? `<button class="${cls}" data-go="${go}">${text}</button>` : ''
        return `<h2>Paused</h2><div class="col">${b('close', 'Resume', true, 'primary')}${b('save', 'Save', d.shown('saves-panel') && d.has('saving-rule'))}${b('load', 'Load', d.shown('saves-panel'))}${b('settings', 'Settings', d.shown('settings-panel'))}
            ${b('help', 'Controls')}${b('friend', 'Play with an AI')}${b('steps', 'First steps', d.shown('start-panel') && d.has('guide-panel'))}${!alone && d.sandbox() ? '<button data-go="sandbox">Sandbox</button>' : ''}${b('resign', 'Give up', !!s.rivals.length && !s.over)}${b('start', 'Title', d.shown('start-panel'))}${!alone && d.items ? '<button data-go="items">Its items</button>' : ''}</div>`
    }

    // ── the games kept
    /** something that takes a while and may fail: said in the sheet */
    private async _do(f: () => Promise<void>, again: () => void, done = '') {
        this._said = '…'
        again()
        try { await f(); this._said = done } catch (e) { this._said = (e as Error).message }
        again()
    }
    private _slot(at: string, again: () => void) {
        const [what, id] = at.split(':'), k = this._desk.keeper, s = [...k.near(), ...Array.isArray(this._far) ? this._far : []].find(o => o.id === id)
        if (!s) return
        // (a game that is there is lost by it: a second press)
        if (what !== 'load' && s.name && this._sure !== at) { this._sure = at; this._said = what === 'drop' ? 'Again to remove' : 'Again to overwrite'; again(); return }
        this._sure = ''
        if (what === 'load') void this._do(async() => this._desk.goOn(s), again)
        else void this._do(async() => { await (what === 'drop' ? k.drop(s) : this._desk.keep(s)); if (s.far) this._far = null }, again, what === 'drop' ? 'Removed' : 'Saved')
    }
    private _saves(again: () => void, alone: boolean): string {
        const k = this._desk.keeper, save = this._save && !alone, can = !!this._play.state.town && !this._play.state.over
        const near: Slot[] = alone ? NEAR.map((id, i) => ({id, far: false, name: i < 2 ? ['12 min, Tile age, a peaceful town', '31 min, Glass age, against Ashwick'][i] : null, when: Date.now() - 6e5 * (i + 1)})) : k.near()
        if (alone) this._far = FAR.map(id => ({id, far: true, name: null, when: 0}))
        else if (this._far === null) { this._far = 'reading …'; k.far().then(s => { this._far = s }, e => { this._far = (e as Error).message }).finally(again) }
        const row = (s: Slot, name: string, off = false) => `<div class="slot"><button data-slot="${save ? 'save' : 'load'}:${s.id}" ${off || (save ? !can : !s.name) ? 'disabled' : ''}>${name}<small ${s.name ? `title="${esc(s.name)}, ${ago(s.when)}"` : ''}>${s.name ? esc(s.name.split(', ').slice(0, 2).join(' · ')) : 'empty'}</small></button>${s.name && !save ? `<button class="x" data-slot="drop:${s.id}" title="Remove it" aria-label="Remove ${name}">×</button>` : ''}</div>`
        const far = this._far
        return `<h2>${save ? 'Save' : 'Load'}</h2><div class="col">${near.filter(s => save ? s.id !== 'auto' : s.id !== 'auto' || s.name).map(s => row(s, s.id === 'auto' ? 'Autosave' : `Slot ${s.id}`)).join('')}
            ${Array.isArray(far) ? far.map((s, i) => row(s, `Server ${i + 1}`)).join('') : `<button disabled>Server<small>${esc(far ?? '')}</small></button>`}
            ${save ? `<button data-go="file" ${can ? '' : 'disabled'}>To a file</button>` : '<button data-go="fromFile">From a file</button>'}</div>
            ${this._status()}<div class="row"><button data-go="back">Back</button></div>`
    }
    /** the share sheet where it takes files (a phone), else a download */
    private async _toFile(name: string, text: string, again: () => void) {
        const file = new File([text], name, {type: 'application/json'})
        if (TOUCH && navigator.canShare?.({files: [file]})) { await navigator.share({files: [file]}).catch(() => { /* not wanted after all */ }); return }
        const a = Object.assign(document.createElement('a'), {href: URL.createObjectURL(file), download: name})
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 60000)
        this._said = 'Saved'
        again()
    }
    private _fromFile(again: () => void) {
        const i = Object.assign(document.createElement('input'), {type: 'file', accept: '.json,application/json'})
        i.onchange = () => { const f = i.files?.[0]; if (f) void this._do(async() => this._desk.goOnWith(this._desk.keeper.read(await f.text())), again) }
        i.click()
    }

    // ── the settings
    private _settings(): string {
        const {loud} = this._desk.sounds, m = this._desk.moves(), chk = (k: string, l: string, on: boolean) => `<label class="chk"><input type="checkbox" data-s="${k}" ${on ? 'checked' : ''}> ${l}</label>`, rng = (k: string, l: string, v: number) => `<label>${l}<input type="range" data-s="${k}" min="0" max="1" step="0.05" value="${v}"></label>`
        const sel = (k: string, l: string, title: string, of: [string, string][], now: string) => `<label title="${title}">${l}<select data-s="${k}">${of.map(([v, t]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
        return `<h2>Settings</h2><div class="grid">${chk('on', 'Sound', loud.on)}${TOUCHED ? '' : chk('edge', 'Edge scrolling', m.edge)}${rng('all', 'Volume', loud.all)}${rng('outdoors', 'Wind and birds', loud.outdoors)}
            ${TOUCHED ? '' : sel('wheel', 'Scroll wheel', 'Auto: a trackpad moves the land, a mouse wheel zooms', [['auto', 'Auto'], ['zoom', 'Zoom'], ['pan', 'Move']], m.wheel)}
            ${sel('picture', 'Picture', 'Auto: as fine as it stays smooth', [['null', 'Auto'], ['0', 'Fine'], ['1', 'Light'], ['2', 'Fast']], String(this._desk.picture()))}
            ${sel('less', 'Movement', 'Less: no wind, and nothing swings or drops', [['null', 'As my device'], ['false', 'All'], ['true', 'Less']], String(MOTION.less))}
            </div><div class="row"><button data-go="back">Back</button></div>`
    }
    private _setting(e: HTMLInputElement | HTMLSelectElement) {
        const {sounds, moves} = this._desk, v = e.value, on = (e as HTMLInputElement).checked
        switch (e.dataset.s) {
        case 'on': sounds.set({on}); break
        case 'all': sounds.set({all: Number(v)}); break
        case 'outdoors': sounds.set({outdoors: Number(v)}); break
        case 'edge': moves({edge: on}); break
        case 'wheel': moves({wheel: v as Moves['wheel']}); break
        case 'picture': this._desk.picture(v === 'null' ? null : Number(v) as Level); break
        case 'less': MOTION.less = v === 'null' ? null : v === 'true'; writeJson(LESS, MOTION.less); break
        default:
        }
    }

    private _help() { return `<h2>Controls</h2><div class="help"><table>${CONTROLS()}</table></div><div class="row"><button data-go="title">Back</button></div>` }
    /** how it went with what one asked for: a word, or what is wrong */
    private _status() { return this._said ? `<p class="status">${esc(this._said)}</p>` : '' }

    // ── how a game went
    private _ending(alone: boolean): string {
        const s = this._play.state, w = this._play.world, over = s.over ?? {won: true, how: 'conquest', at: 1500}, played = !alone && !!s.over, d = this._desk
        // (on its own page: a game that never was)
        const line = (a: number, b: number) => Array.from({length: 11}, (_, k) => ({t: k * 150, score: Math.round(a * k + b * k * k)}))
        interface One {name: string, colour: string, score: number, age: number, line: {t: number, score: number}[], food: number, wood: number, rock: number, trained: number, killed: number, lost: number, built: number, razed: number, learned: number}
        const all: One[] = played ? w.players.filter(p => !p.neutral).map(p => { const {stats: q} = p, g = q.gathered; return {name: p.id ? p.name : 'You', colour: this._play.colourOf(p.id) ?? d.playerColour(), score: w.score(p.id), age: p.age, line: [{t: 0, score: 0}, ...q.history, {t: w.time, score: w.score(p.id)}], food: g.food, wood: g.wood, rock: g.stone + g.ore, trained: q.trained, killed: q.killed, lost: q.lost, built: q.built, razed: q.razed, learned: q.techs} })
            : [{name: 'You', colour: d.playerColour(), score: 1420, age: 2, line: line(60, 8.2), food: 4100, wood: 3300, rock: 1800, trained: 71, killed: 24, lost: 11, built: 38, razed: 9, learned: 6}, {name: 'Ashwick', colour: this._table.colour('opponent-rule', 'first'), score: 910, age: 1, line: line(85, 0.6), food: 3000, wood: 2400, rock: 1000, trained: 52, killed: 9, lost: 31, built: 24, razed: 1, learned: 3}]
        const T = Math.max(60, over.at), max = Math.max(1, ...all.flatMap(p => p.line.map(q => q.score)))
        const lines = all.map(p => `<polyline points="${p.line.map(h => `${(20 + h.t / T * 370).toFixed(1)},${(140 - h.score / max * 128).toFixed(1)}`).join(' ')}" fill="none" stroke="${p.colour}" stroke-width="2.5" stroke-linejoin="round"/>`).join('')
        const every = T > 2400 ? 600 : 300, ticks = Array.from({length: Math.floor(T / every) + 1}, (_, i) => i * every).map(t => `<line x1="${20 + t / T * 370}" y1="140" x2="${20 + t / T * 370}" y2="144" stroke="var(--g-edge)"/><text x="${20 + t / T * 370}" y="153" font-size="8" text-anchor="middle" fill="var(--g-ink2)">${t / 60}m</text>`).join('')
        const legend = all.map((p, i) => `<g transform="translate(${26 + i * 92},10)"><rect width="10" height="3" y="3" fill="${p.colour}"/><text x="14" y="8" font-size="8" fill="var(--ink)">${p.name}</text></g>`).join('')
        const row = (label: string, f: (p: One) => string | number) => `<tr><td>${label}</td>${all.map(p => `<td>${f(p)}</td>`).join('')}</tr>`
        const how = {conquest: over.won ? 'No rival left' : 'Town centre lost', lantern: over.won ? 'Your spire burned on' : 'Their spire burned on', resigned: 'Given up'}[over.how]
        return `<h2 class="${over.won ? 'won' : 'lost'}">${over.won ? 'Victory' : 'Defeat'}</h2><p class="dim">${how} · ${Math.floor(over.at / 60)} min</p>
            <svg viewBox="0 0 400 158" class="chart" role="img" aria-label="The points of each player over time"><line x1="20" y1="140" x2="390" y2="140" stroke="var(--g-edge)"/>${ticks}${lines}${legend}<text x="4" y="14" font-size="8" fill="var(--g-ink2)">points</text></svg>
            <table class="stats"><tr><td></td>${all.map(p => `<th style="color:${p.colour}">${p.name}</th>`).join('')}</tr>
            ${row('Age', p => this._table.get(AGE_ITEMS[p.age]).name)}${row('Points', p => p.score)}${row('Food gathered', p => Math.round(p.food))}${row('Wood gathered', p => Math.round(p.wood))}${row('Stone and ore', p => Math.round(p.rock))}
            ${row('Trained', p => p.trained)}${row('Beaten / lost', p => `${p.killed} / ${p.lost}`)}${row('Built / razed', p => `${p.built} / ${p.razed}`)}${row('Learned', p => p.learned)}</table>
            <div class="row">${played && over.won ? '<button class="primary" data-go="playOn">Play on</button>' : '<button data-go="close">See the land</button>'}<button data-go="start">Title</button><button class="${played && over.won ? '' : 'primary'}" data-go="newGame">New game</button></div>`
    }
}
