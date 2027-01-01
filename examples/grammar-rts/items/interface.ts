import {AGE_ITEMS, BUILT, type Fit, type House, isSoldier, ITEM_OF, type Kind, type Match, type Notice, type Person, type RuleId, TECH_OF, type What, WHATS} from '../play/match.js'
import type {BuildingType, Cost, TechId} from '../sim/defs.js'
import {icon} from '../ui/icons.js'
import {TOUCH} from '../ui/touch.js'
import type {NewGame} from './game.js'
import {Guide, guideSeen} from './guide.js'
import type {Kept, Keeper, Slot} from './keep.js'
import {CONTROLS, type SheetId, SHEETS, Sheets} from './sheets.js'
import type {Sounds} from './sounds.js'
import type {Level} from './strength.js'
import type {Table} from './table.js'

// The interface of the game: panels over its picture, each an item, in the places and the look of the older game's (ui/hud.ts). A bar at
// the top; the map at the bottom left, beside it what is picked, and what one can tell it as buttons with their keys; what the game
// says at the top left, the guide at the top right. Each shows a part of the state (play/match.ts) and asks the rules for something;
// none knows more than that. In the game a panel is there once it is out of scratch.

export const PANELS = ['stock-panel', 'map-panel', 'picked-panel', 'order-panel', 'building-panel', 'research-panel', 'trading-panel', 'message-panel', 'guide-panel', ...SHEETS] as const
export type PanelId = typeof PANELS[number]
/** what a panel needs beside the state */
/** (what the page itself does not have to know: `page` is the panel's own) */
export type Page = Omit<Around, 'page'>
export interface Around {
    /** the land from above, once (a canvas), and its size in metres */
    land(): {picture: HTMLCanvasElement, size: number}
    /** the corners of what the camera sees, on the ground */
    view(): [number, number][]
    /** somewhere else to look */
    look(x: number, z: number): void
    /** the first turn and distance again */
    straighten(): void
    /** another game, with what was chosen */
    begin(n: NewGame): Promise<void>
    /** a land of one's own, and straight into the sandbox on it */
    freely(n: NewGame): Promise<void>
    keeper: Keeper
    sounds: Sounds
    keep(s: Slot): Promise<void>
    goOn(s: Slot): Promise<void>
    /** the game written down, and one that was goes on */
    written(): {name: string, game: Kept}
    goOnWith(k: Kept): Promise<void>
    speed(v?: number): number
    /** the player has stopped the time */
    stopped(v?: boolean): boolean
    /** the picture's edge moves the land; what the wheel does */
    moves(v?: Partial<Moves>): Moves
    /** how much a picture is made of, if the player says so (null: by itself; items/strength.ts) */
    picture(v?: Level | null): Level | null
    /** where one looks, and from how far; a place of the land on the page (so high over the ground) */
    camera(): {x: number, z: number, dist: number, yaw: number}
    dot(x: number, up: number, z: number): [number, number] | null
    /** the minute the first outlaws come in */
    minute(): number
    canFight(): boolean
    has(item: string): boolean
    /** a sheet over the game was opened or put away: the game stands still for as long */
    covered(on: boolean): void
    on(rule: RuleId): boolean
    seen(x: number, z: number): boolean
    playerColour(): string
    /** a building is chosen: where to, on the land; and what is said of the place it is over now (`put`: a finger has put it there) */
    place(type: BuildingType | null): void
    placing(): {type: BuildingType, fit: Fit, put: boolean} | null
    here(): void
    /** the next click sends to fight; (fingers) the next drag is a box */
    attacking(v?: boolean): boolean
    boxing(v?: boolean): boolean
    /** the page of buildings that is open */
    page(): 'main' | 'town' | 'war'
    /** a step back: what is being placed, the box, whom one has picked */
    back(): void
    /** the items' own page, if the game stands in it */
    items?(): void
    /** everything can be changed, time stands (items/sandbox.ts) */
    sandbox?(): void
    /** the window to play with an AI is opened (friend.ts) */
    friend(): void
}
export interface Moves {edge: boolean, wheel: 'auto' | 'zoom' | 'pan'}
/** something one can press: its key and icon, its name, what it costs, why not */
export interface Action {key: string, icon: string, label: string, /** a word for it, under the sign (a finger has nothing to hover with) */ name?: string, cost?: Cost, /** what a press does with it: buy (+), sell (−) */ mark?: string, enabled: boolean, reason?: string | null, says?: string, count?: number, active?: boolean, /** marked to be seen: the next age can begin */ ready?: boolean, run(): void}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e }
const SIGN: Record<Kind, string> = {'villager': 'folk', 'scout': 'pathfinder', 'axe-fighter': 'hewer', 'spear-fighter': 'pikeward', 'archer': 'yewbow', 'rider': 'outrider', 'battering-ram': 'gatebreaker', 'stone-thrower': 'stonecaster'}
const DOES: Record<string, string> = {stand: 'Standing', walk: 'Walking', gather: 'Gathering', build: 'Building', hunt: 'Hunting', fight: 'Fighting'}
const GIVES: Record<Source['kind'], [name: string, sign: string]> = {tree: ['Tree', 'wood'], berry: ['Berry bush', 'food'], stone: ['Stone outcrop', 'stone'], ore: ['Ore outcrop', 'ore'], deer: ['Deer', 'food']}
type Source = Match['state']['sources'][number]
const high = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), first = (t: string) => (/^.*?[.!?](\s|$)/.exec(t)?.[0] ?? t).trim()
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const priced = (c: Cost, stock?: Record<What, number>) => WHATS.filter(r => c[r]).map(r => `<span class="cost${stock && stock[r] < c[r]! ? ' short' : ''}">${icon(r)}${Math.ceil(c[r]!)}</span>`).join(' ')
/** what cannot be taken back stands a little apart */
const HARD = new Set(['demolish', 'dismiss', 'cancel'])
/** what one can build, on two pages: for the town, and for war */
const TOWN: BuildingType[] = ['house', 'farm', 'granary', 'lumber', 'quarry', 'market', 'hall', 'wall', 'gate', 'monument'], WAR: BuildingType[] = ['barracks', 'range', 'stable', 'workshop', 'smithy', 'tower']
const SPEEDS = [0.5, 1, 1.5, 2, 3, 4, 8]

/** what someone does, in words */
export const doing = (p: Person, play: Match): string => {
    const at = p.at === null ? null : play.state.houses.find(h => h.id === p.at), name = at && play.nameOf(at.type)
    if (at && p.why.startsWith('building-rule')) return `${p.doing === 'build' ? 'Building' : 'Going to build'} the ${name}`
    if (at && p.why.startsWith('repairing-rule')) return `Mending the ${name}`
    if (at?.type === 'farm') return p.doing === 'gather' ? 'Working in the field' : 'Going to the field'
    if (p.why === 'sheltering-rule.2') return 'In shelter'
    if (p.why === 'sheltering-rule.1') return 'Running for shelter'
    if (p.doing === 'hunt') return 'Hunting a deer'
    if (p.why === 'fighting-rule.1' && p.doing === 'walk') return 'Going for an enemy'
    if (isSoldier(p.kind) && p.doing === 'stand') return 'On guard'
    if (p.doing === 'gather' && p.job && p.job !== 'stay') return `Gathering ${p.job.what}`
    if (p.doing === 'walk' && p.job && p.job !== 'stay') return p.why.startsWith('delivery-rule.1') ? `Bringing ${p.carrying?.what} home` : `Going to the ${p.job.what}`
    if (p.doing === 'walk' && p.why === 'patrol-rule.1') return 'On the round'
    return DOES[p.doing]
}

export class Interface {
    readonly root = make('div', 'g-panels')
    private _of = new Map<PanelId, HTMLElement>()
    private _top = make('div', 'g-top')
    private _bottom = make('div', 'g-bottom')
    private _cover = make('div', 'g-cover')
    private _tip = make('div', 'g-tip')
    private _hint = make('div', 'g-drawtip')
    private _sandbox: HTMLButtonElement
    private _dawn = make('div', 'g-dawn', '<b></b>')
    private _controls = make('div', 'g-controls')
    private _float: Record<'keys' | 'idle' | 'box' | 'view' | 'confirm' | 'cancel' | 'away', HTMLButtonElement>
    private _map = make('canvas')
    private _land: ReturnType<Around['land']> | null = null
    /** the map's ground, a dot for each square of the rules */
    private _base: Uint8ClampedArray | null = null
    private _page: 'main' | 'town' | 'war' = 'main'
    private _actions: Action[] = []
    /** each part as it was drawn last: drawn again only when it is another (a button must not be swapped under a finger) */
    private _html = new Map<HTMLElement, string>()
    private _notices: (Notice & {at: number})[] = []
    private _lastNotice = -1
    private _idle = 0
    private _shown: PanelId[] = []
    private _alone = false
    private _sheets: Sheets
    readonly guide: Guide
    /** the sheet that lies over the game */
    sheet: SheetId | null = null
    /** what a button of the orders is for: told once by somebody who plays along (friend.ts) */
    about(el?: Element): {kind: string, title: string, text: string} | undefined { const b = el?.closest<HTMLElement>('.act[data-i]'), a = b && this._of.get('order-panel')?.contains(b) ? this._actions[Number(b.dataset.i)] : undefined; return a && {kind: a.label, title: a.label, text: first(a.says ?? a.label)} }
    private _ended: unknown = null
    private _age = -1
    private _whom = ''
    private _around: Around

    constructor(private _play: Match, private _table: Table, around: Page) {
        const _around = this._around = Object.assign(around, {page: () => this._page}) as Around
        const button = (cls: string, sign: string, title: string, text = '', f: () => void = () => { /* */ }) => { const b = make('button', cls, `${sign ? icon(sign) : ''}${text}`); b.title = title; b.dataset.sign = sign; b.setAttribute('aria-label', title); b.onclick = () => { f(); this.draw() }; return b }
        for (const id of PANELS) {
            const over = (SHEETS as readonly string[]).includes(id), e = make('div', `g-panel g-${id}${over ? ' g-card' : ['order-panel', 'building-panel', 'research-panel', 'trading-panel'].includes(id) ? ' g-orders' : ''}`)
            e.hidden = true
            this._of.set(id, e)
            ;(over ? this._cover : ['map-panel', 'picked-panel', 'order-panel'].includes(id) ? this._bottom : id === 'stock-panel' ? this._top : this.root).append(e)
        }
        this._float = {
            keys: button('g-hint', '', 'The controls (?)', '<kbd>?</kbd>', () => this.controls()),
            idle: button('g-idle', 'idle', 'All villagers with nothing to do (one by one: .)', '<b>0</b>', () => this._allIdle()),
            box: button('g-boxbtn', 'box', 'Draw a box to pick several', '', () => _around.boxing(!_around.boxing())),
            view: button('g-resetview', 'compass', 'The first turn and distance again', '', () => _around.straighten()),
            confirm: button('g-confirm', 'confirm', 'Build it here', '', () => _around.here()),
            cancel: button('g-cancel', 'cancel', 'Not now (Esc, or the right button)', '', () => { this._page = 'main'; _around.back() }),
            away: button('g-deselect', 'cancel', 'Let go (Esc; two fingers tapped)', '', () => _around.back()),
        }
        const menu = button('menu', 'menu', 'Menu (Esc)', '', () => this.open('menu-panel'))
        this._sandbox = button('menu sand', 'sites', 'Sandbox: time stands, change anything', '', () => _around.sandbox?.())
        this._top.append(this._sandbox, menu)
        this._of.get('map-panel')!.append(this._map)
        this.root.append(this._top, ...Object.values(this._float), this._bottom, this._tip, this._hint, this._dawn, this._controls, this._cover)
        this._sheets = new Sheets(_play, _table, {
            begin: async(n, steps) => { this.guide.end(); await _around.begin(n); this.open(null); if (steps && _around.has('guide-panel')) this.guide.begin() }, freely: async n => { this.guide.end(); await _around.freely(n) }, keeper: _around.keeper, sounds: _around.sounds, keep: async s => _around.keep(s),
            goOn: async s => { await _around.goOn(s); this.guide.end(); this.open(null) }, written: () => _around.written(), goOnWith: async k => { await _around.goOnWith(k); this.guide.end(); this.open(null) }, moves: v => _around.moves(v), picture: v => _around.picture(v), get guide() { return !guideSeen() }, steps: () => { this.open(null); this.guide.begin() }, resign: () => { this.open(null); this._play.resign() },
            canFight: () => _around.canFight(), has: i => _around.has(i), shown: id => this._shown.includes(id), playerColour: () => _around.playerColour(), close: () => this.open(null), open: id => this.open(id), friend: () => _around.friend(), items: _around.items, sandbox: () => _around.sandbox,
        })
        this.guide = new Guide(_play, _around, this.root)
        this.root.addEventListener('click', e => { if ((e.target as HTMLElement).closest('button')) _around.sounds.play('button-sound') }, true)
        _play.told = n => this._told(n)
        this._bindMap()
        this._stock(true)
    }

    /** the land has another shape, or it is another game */
    forget() { this._land = this._base = null; this._age = -1; this._notices = []; this._of.get('message-panel')!.replaceChildren(); this._page = 'main' }

    /** Which panels are seen; `alone`: one by itself, large, in the middle of its page */
    show(which: PanelId[], alone = false) {
        if (alone || !which.includes('start-panel')) this.sheet = null
        this._shown = which
        this._alone = alone
        const sheet = (id: PanelId) => (SHEETS as readonly string[]).includes(id)
        for (const [id, e] of this._of) {
            // (what one builds, learns and trades is among the orders; by itself it has a page of its own)
            e.hidden = !which.includes(id) || !alone && (sheet(id) ? id !== this.sheet : ['building-panel', 'research-panel', 'trading-panel'].includes(id))
            if (alone && sheet(id) && which.includes(id)) this._sheets.draw(id as SheetId, e, true)
        }
        const has = (id: PanelId) => which.includes(id)
        this.root.classList.toggle('alone', alone)
        this.root.classList.toggle('covered', !!this.sheet)
        this._top.hidden = !has('stock-panel') && (alone || !has('menu-panel'))
        this._bottom.hidden = !['map-panel', 'picked-panel', 'order-panel'].some(id => has(id as PanelId))
        this._cover.hidden = !alone && !this.sheet
        for (const b of this._top.querySelectorAll<HTMLElement>('.menu')) b.hidden = alone || !has('menu-panel')
        if (alone) for (const b of Object.values(this._float)) b.style.display = 'none'
        this._html.clear()
        const said = this._of.get('message-panel')!
        if (alone && has('message-panel')) said.replaceChildren(...([['alert', 'We are under attack!']] as const).map(([k, t]) => { const e = make('div', 'notice ' + k); e.textContent = t; return e }))
        else if (this._alone) said.replaceChildren()
        this.look()
        this.draw()
    }

    /** a sheet over the game, or none */
    open(id: SheetId | null) {
        this.sheet = id && this._shown.includes(id) ? id : null
        this._page = 'main'
        this.controls(false)
        this._untip()
        for (const s of SHEETS) this._of.get(s)!.hidden = s !== this.sheet
        this._cover.hidden = !this.sheet
        this._sheets.opened(this.sheet)
        if (this.sheet) this._sheets.draw(this.sheet, this._of.get(this.sheet)!, false)
        this.root.classList.toggle('covered', !!this.sheet)
        this._around.covered(!!this.sheet)
        this.draw()
    }

    /** the colours, the corners, the size of letters and icons, as the table says */
    look() {
        const t = this._table, s = this.root.style
        for (const k of ['paper', 'ink', 'accent']) s.setProperty('--' + k, t.colour('panel-colour', k))
        s.setProperty('--round', t.number('panel-shape', 'round') + 'px')
        s.setProperty('--text', t.number('panel-shape', 'text') + 'px')
        s.setProperty('--clear', String(t.number('panel-shape', 'solid')))
        s.setProperty('--line', String(t.number('icon-shape', 'line')))
        s.setProperty('--icon', t.number('icon-shape', 'size') + 'px')
    }

    /** the controls at a glance: ? opens and closes it */
    controls(on = !this._controls.classList.contains('on')) {
        if (on && !this._controls.firstChild) { this._controls.innerHTML = `<div class="head"><b>Controls</b><button class="x" title="Close (?)" aria-label="Close">×</button></div><table>${CONTROLS()}</table>`; this._controls.querySelector('button')!.onclick = () => this.controls(false) }
        this._controls.classList.toggle('on', on)
    }

    /** beside the pointer while a wall is drawn: how much of it, and why not (null: nothing) */
    hint(text: string | null, no: string | null = null, x = 0, y = 0) {
        const e = this._hint, o = this.root.getBoundingClientRect()
        e.style.display = text === null ? 'none' : 'block'
        e.replaceChildren(text ?? '', ...no ? [make('span', '', ' ' + no)] : [])
        Object.assign(e.style, {left: Math.min(x - o.left + 16, o.width - e.offsetWidth - 6) + 'px', top: y - o.top + 14 + 'px'})
    }

    // ── what is drawn, a few times a second
    private _put(e: HTMLElement, html: string): boolean { if (this._html.get(e) === html) return false; this._html.set(e, html); e.innerHTML = html; return true }

    draw() {
        const s = this._play.state, whom = JSON.stringify([s.picked, s.pickedHouses, s.looked])
        // (another picked: the first page again)
        if (whom !== this._whom) { this._whom = whom; this._page = 'main' }
        if (this._age >= 0 && s.age === this._age + 1 && !this._alone && this._shown.includes('message-panel')) this._newAge(s.age)
        this._age = s.age
        this._sandbox.hidden = this._alone || !this._around.sandbox
        this._stock()
        this._picked()
        this._orders()
        this._guided()
        if (this._alone) { this._drawMap(); return }
        this._place()
        this._says()
        this._drawMap()
        if (s.over && this._ended !== s.over && this._shown.includes('ending-panel')) { this._ended = s.over; setTimeout(() => this.open('ending-panel'), 1800) }
    }

    // ── the bar at the top
    private _stock(begin = false) {
        const e = this._of.get('stock-panel')!, {_play: play, _table: table} = this, s = play.state, $ = <T extends HTMLElement>(q: string) => e.querySelector<T>(q)!
        if (begin) {
            e.innerHTML = `${WHATS.map(r => `<span class="res" data-r="${r}" title="${high(r)}">${icon(r)}<b>0</b></span>`).join('')}<span class="res pop" title="People, and room for so many">${icon('pop')}<b>0</b></span>
                <button class="age" title="The age, and the way to the next one">${icon('age')}<b></b><i class="bar"><i></i></i></button><span class="clock" title="The time of this game">${icon('clock')}<b>0:00</b></span>
                <span class="speed" title="How fast time goes ([ and ])"><button data-s="-" aria-label="Slower">−</button><b>1×</b><button data-s="+" aria-label="Faster">+</button><button data-s="p" title="Stop the time (P)" aria-label="Stop the time">${icon('pause')}</button></span>`
            $('.age').onclick = () => this._toAge()
            for (const b of e.querySelectorAll<HTMLElement>('[data-s]')) b.onclick = () => { this._speed(b.dataset.s!); this.draw() }
            return
        }
        const text = (q: string, t: string) => { const o = $(q); if (o.textContent !== t) o.textContent = t }
        for (const r of WHATS) text(`[data-r="${r}"] b`, s.stock[r].toLocaleString('en'))
        text('.pop b', s.room === null ? String(s.people.length) : `${s.people.length} / ${s.room}`)
        $('.pop').classList.toggle('short', s.room !== null && s.people.length >= s.room)
        const way = play.way, up = way?.queued
        $('.age').hidden = !this._alone && !this._around.on('advancing-rule')
        text('.age b', table.get(AGE_ITEMS[s.age]).name + (up ? ` → ${table.get(AGE_ITEMS[s.age + 1]).name}` : ''))
        $('.age .bar').style.display = up ? '' : 'none'
        if (up) $('.age .bar i').style.width = `${Math.round(way.progress * 100)}%`
        $('.age').classList.toggle('ready', !!way?.ready)
        text('.clock b', clock(s.time))
        text('.speed b', this._around.stopped() ? 'stopped' : this._around.speed() + '×')
    }
    private _speed(k: string) {
        const a = this._around
        if (k === 'p') { a.stopped(!a.stopped()); return }
        const i = SPEEDS.indexOf(a.speed())
        a.speed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 1 : i) + (k === '+' ? 1 : -1)))])
    }
    /** the town centre, which leads on to the next age */
    private _toAge() { const t = this._play.state.town; if (!t) return; this._play.pickTown(); this._around.look(t.x, t.z); this.draw() }
    /** the next age begins now, if it can */
    private _advance() { const w = this._play.way, h = this._play.state.houses.find(o => o.type === 'hall'); if (w?.ready && h) this._play.learn(h.id, w.tech); else this._toAge() }
    /** all of them at once; the camera only moves when none of them is in the picture */
    private _allIdle() {
        const l = this._play.idle
        if (!l.length) return
        this._play.pick(l.map(p => p.id))
        const seen = l.some(p => { const d = this._around.dot(p.x, 1, p.z); return d && d[0] > 0 && d[1] > 0 && d[0] < innerWidth && d[1] < innerHeight })
        if (!seen) this._around.look(l[0].x, l[0].z)
    }
    private _nextIdle() { const l = this._play.idle; if (!l.length) return; const now = l.findIndex(p => this._play.state.picked.includes(p.id)), p = l[now >= 0 ? (now + 1) % l.length : this._idle++ % l.length]; this._play.pick([p.id]); this._around.look(p.x, p.z) }

    // ── what is picked
    /** what the next age still wants, in words */
    private _missing(): string[] {
        const w = this._play.way
        if (!w) return []
        const names = w.missing.filter(t => this._play.kinds.includes(t)).map(t => this._play.nameOf(t)), list = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]
        return [...w.short.map(x => `${x.need} ${x.res} (you have ${x.have})`), ...w.have < w.need ? [`${w.need - w.have === 1 ? 'one more kind of workplace' : `${w.need - w.have} more kinds of workplaces`}${list ? `: a ${list}` : ''} (${w.have} of ${w.need})`] : [], ...w.hall === undefined ? ['a town centre'] : []]
    }
    private _goal(): string {
        const w = this._play.way, s = this._play.state
        // (the last age: what is left to do is the spire)
        if (!w) {
            if (s.age < 3 || !this._play.kinds.includes('monument') || s.houses.some(h => h.type === 'monument')) return ''
            const no = this._play.cannotBuild('monument'), name = high(this._play.nameOf('monument'))
            return `<button class="goal${no ? '' : ' ready'}" data-goal="spire" title="${no ?? `Build the ${name.toLowerCase()}`}">${icon('monument')}<b>${name}</b>${priced(this._play.costOf('monument'), s.stock)}</button>`
        }
        const name = this._table.get(AGE_ITEMS[w.next]).name, title = w.ready ? `On to the ${name.toLowerCase()} (U)` : w.queued ? `On the way to the ${name.toLowerCase()}` : `The ${name.toLowerCase()} needs ${this._missing().join('; ')}`
        return `<button class="goal${w.ready ? ' ready' : ''}" data-goal="${w.ready ? 'advance' : 'open'}" title="${title}">${icon('age')}${w.queued ? `<i class="bar"><i style="width:${Math.round(w.progress * 100)}%"></i></i>` : `<b>${name}</b>${priced(w.cost, s.stock)}<span class="cost${w.have < w.need ? ' short' : ''}">${icon('build')}${w.have}/${w.need}</span>`}</button>`
    }
    private _picked() {
        const e = this._of.get('picked-panel')!
        if (e.hidden) return
        const {_play: play, _table: table} = this, s = play.state, l = s.looked, chosen = play.chosen, houses = s.houses.filter(h => s.pickedHouses.includes(h.id)).sort((a, b) => Number(b.id === s.pickedHouse) - Number(a.id === s.pickedHouse))
        const health = (k: number, big = true) => `<i class="hp${big ? ' big' : ''}"><i style="width:${Math.round(k * 100)}%"></i></i>`, one = (sign: string, body: string) => `<div class="one"><div class="big">${icon(sign)}</div><div>${body}</div></div>`
        const owner = (id: number, colour: string | null) => `<span class="owner" style="--c:${colour ?? this._around.playerColour()}">${id ? s.rivals.find(r => r.id === id)?.name ?? 'Outlaws' : 'You'}</span>`
        const person = (p: Person) => {
            const c = play.card(p.id), n = (sign: string, v: string | number, title: string) => `<span title="${title}">${icon(sign)}${v}</span>`
            if (!c) return ''
            return one(SIGN[p.kind], `<h3 title="${p.foe ? '' : doing(p, play)}">${table.get(p.kind).name} ${owner(p.owner, p.colour)}</h3>${health(p.health)}<small>${c.hp}</small>
                <p class="stats">${n('swords', c.attack, `Its blow${c.bonus.length ? `: ${c.bonus.join(', ')}` : ''}`)}${n('shield', c.armour.join('/'), 'Armour against blows / arrows')}${c.reach > 2 ? n('range', Math.round(c.reach), 'How far it reaches (m)') : ''}${p.carrying ? n(p.carrying.what, p.carrying.amount, 'In hand') : ''}</p>`)
        }
        const house = (h: House) => {
            const i = table.get(h.item), d = play.world.numbers.BUILDINGS[h.type], jobs = h.owner ? [] : play.jobs(h.id), n = (sign: string, v: string | number, title: string) => `<span title="${title}">${icon(sign)}${v}</span>`
            const info = !h.done ? n('build', Math.round(h.progress * 100) + '%', 'Being built') : h.owner ? '' : [h.type === 'farm' ? n('food', h.food ?? 0, 'Food left') + n('folk', `${h.workers}/2`, 'At work') : '', h.type === 'monument' && s.lit?.owner === 0 ? n('clock', clock(s.lit.left), 'Until you have won') : '', d.pop ? n('pop', d.pop, 'Room for so many') : '', h.inside ? n('shelter', `${h.inside}/${h.holds}`, 'In shelter') : ''].join('')
            const tags = jobs.map((j, k) => `<button class="q" data-q="${k}" title="${j.kind ? table.get(j.kind).name : table.get(TECH_OF[j.tech!]).name}: take it back">${icon(j.kind ? SIGN[j.kind] : j.tech!.startsWith('age') ? 'age' : 'tech')}${k ? '' : `<i class="prog" style="height:${Math.round(j.done * 100)}%"></i>`}</button>`).join('')
            return one(h.type, `<h3 title="${first(i.says).replace(/"/g, '')}">${i.name} ${owner(h.owner, h.colour)}</h3>${health(h.health)}<small>${h.hp}</small>${info ? `<p class="stats">${info}</p>` : ''}${tags ? `<div class="queue">${tags}</div>` : ''}`)
        }
        const group = (k: string, sign: string, n: number, name: string, hp: number) => `<button class="grp" data-k="${k}" title="${n} × ${name}">${icon(sign)}<b>${n}</b>${health(hp, false)}</button>`
        const mean = (all: {health: number}[]) => all.reduce((a, o) => a + o.health, 0) / all.length
        let html: string
        const source = l?.source !== undefined ? s.sources.find(o => o.id === l.source && o.left > 0) : undefined, foe = l?.foe !== undefined ? s.foes.find(p => p.id === l.foe) : undefined, theirs = l?.house !== undefined ? s.theirs.find(h => h.id === l.house) : undefined
        if (chosen.length > 1) html = `<div class="multi">${[...new Set(chosen.map(p => p.kind))].map(k => { const all = chosen.filter(p => p.kind === k); return group(k, SIGN[k], all.length, table.get(k).name, mean(all)) }).join('')}</div>`
        else if (houses.length > 1) html = `<div class="multi">${group('', houses[0].type, houses.length, table.get(houses[0].item).name, mean(houses))}</div>`
        else if (chosen.length) html = person(chosen[0])
        else if (houses.length) html = house(houses[0])
        else if (foe) html = person(foe)
        else if (theirs) html = house(theirs)
        else if (source) html = one(GIVES[source.kind][1], `<h3>${GIVES[source.kind][0]}</h3><p class="stats"><span title="Left">${icon(source.what)}${source.left}</span></p>`)
        // (by itself, on its page: one of the people)
        else html = this._alone && !s.people.length ? one('folk', `<h3>Villager ${owner(0, null)}</h3>${health(0.8)}<small>20</small><p class="stats"><span>${icon('swords')}3</span><span>${icon('shield')}0/0</span><span>${icon('wood')}10</span></p>`) : this._goal()
        e.classList.toggle('empty', !html)
        if (!this._put(e, html)) return
        for (const b of e.querySelectorAll<HTMLElement>('[data-goal]')) b.onclick = () => { if (b.dataset.goal === 'spire') { if (!this._play.cannotBuild('monument')) this._around.place('monument') } else if (b.dataset.goal === 'advance') this._advance(); else this._toAge(); this.draw() }
        for (const b of e.querySelectorAll<HTMLElement>('.grp')) b.onclick = () => { if (b.dataset.k) { play.pick(play.chosen.filter(p => p.kind === b.dataset.k).map(p => p.id)); this.draw() } }
        for (const b of e.querySelectorAll<HTMLElement>('[data-q]')) b.onclick = () => { if (s.pickedHouse !== null) play.takeBack(s.pickedHouse, Number(b.dataset.q)); this.draw() }
    }
    // ── what one can tell them
    /** the two pages of what one can build; one of them, open */
    private _builds(): Action[] {
        const {kinds} = this._play
        return ([['b', 'town', 'build', 'Build for the town', TOWN], ['v', 'war', 'buildMil', 'Build for war', WAR]] as const).filter(([,,,, all]) => all.some(t => kinds.includes(t)))
            .map(([key, page, sign, label, all]) => ({key, icon: sign, name: page === 'town' ? 'Build' : 'War', label, says: `${high(all.filter(t => kinds.includes(t)).map(t => this._play.nameOf(t)).join(', '))}.`, enabled: true, run: () => { this._page = page }}))
    }
    private _pages(): Action[] { return [...(this._page === 'town' ? TOWN : WAR).filter(t => this._play.kinds.includes(t)).map(t => this._building(t)), {key: 'escape', icon: 'back', label: 'Back', enabled: true, run: () => { this._page = 'main' }}] }
    private _building(t: BuildingType): Action {
        const play = this._play, d = play.world.numbers.BUILDINGS[t], no = this._alone ? null : play.cannotBuild(t), i = this._table.get(ITEM_OF[t])
        return {key: d.hotkey.toLowerCase(), icon: t, label: high(play.nameOf(t)), cost: play.costOf(t), says: i.says, enabled: !no, reason: no, active: this._around.placing()?.type === t, run: () => { this._page = 'main'; this._around.place(t) }}
    }
    private _lessons(h: House): Action[] {
        const play = this._play
        return play.lessons(h.id).filter(l => l.going === null).map(l => { const i = this._table.get(l.item), up = l.id.startsWith('age'); return {key: up ? 'u' : '', icon: up ? 'age' : 'tech', label: up ? `On to the ${i.name.toLowerCase()}` : i.name.replace(/ technology$/, ''), cost: l.cost, says: i.says, enabled: !l.no, reason: up && l.no ? this._missing().join('; ') || l.no : l.no, ready: up && !l.no, run: () => play.learn(h.id, l.id)} })
    }
    private _trades(): Action[] {
        const {stock, prices} = this._play.state
        return (['food', 'wood', 'stone'] as const).flatMap(r => [
            {key: '', icon: r, mark: '+', name: 'Buy', label: `Buy 100 ${r} for ${prices[r].buy} ore`, cost: {ore: prices[r].buy}, enabled: this._alone || stock.ore >= prices[r].buy, reason: stock.ore >= prices[r].buy ? null : 'Not enough ore', run: () => this._play.trade(r, true)},
            {key: '', icon: r, mark: '−', name: 'Sell', label: `Sell 100 ${r} for ${prices[r].sell} ore`, cost: {[r]: 100}, enabled: this._alone || stock[r] >= 100, reason: stock[r] >= 100 ? null : `Not enough ${r}`, run: () => this._play.trade(r, false)}])
    }
    private _horn(key = 'n'): Action[] { const s = this._play.state; return this._around.on('sheltering-rule') ? [{key, icon: 'alert', name: s.horn ? 'All clear' : 'Horn', label: s.horn ? 'All clear: everybody back to work' : 'Sound the horn: villagers near a shelter go in', says: 'In shelter they heal, and more arrows fly.', enabled: !!s.town, reason: s.town ? null : 'There is no town centre', run: () => this._play.sound()}] : [] }
    /** what cannot be taken back is pressed twice; the button says so meanwhile */
    private _sure = {what: '', until: 0}
    private _surely(what: string, does: string, run: () => void) {
        if (this._sure.what === what && performance.now() < this._sure.until) { this._sure.what = ''; run(); return }
        this._sure = {what, until: performance.now() + 4000}
        this._play.tell(`Press again to ${does}.`, 'alert')
    }
    /** what can be pressed now */
    private _can(): Action[] {
        const {_play: play, _around: a} = this, s = play.state, chosen = play.chosen, has = (id: PanelId) => this._shown.includes(id), out: Action[] = []
        if (s.looked) return []
        if (chosen.length) {
            const folk = chosen.every(p => p.kind === 'villager'), builds = folk && has('building-panel') && a.on('building-rule') && play.kinds.length > 0
            if (builds && this._page !== 'main') return this._pages()
            if (builds) out.push(...this._builds())
            if (chosen.some(p => isSoldier(p.kind)) && a.on('fighting-rule')) out.push({key: 'a', icon: 'attack', name: 'Attack', label: `Attack (then ${TOUCH ? 'tap' : 'click'})`, says: 'They go there and fight what they meet on the way.', enabled: true, active: a.attacking(), run: () => { a.attacking(true) }})
            out.push({key: 'x', icon: 'stop', label: 'Stop', says: 'They stop what they do.', enabled: true, run: () => play.stop()})
            if (a.on('sheltering-rule')) out.push({key: 'g', icon: 'shelter', name: 'Shelter', label: 'Into shelter', says: 'Into the nearest town centre, watchtower or house. There they heal, and more arrows fly.', enabled: true, run: () => play.shelter()})
            out.push({key: 'delete', icon: 'dismiss', name: 'Send away', label: 'Send away for good', says: 'They leave the town and do not come back.', enabled: true, run: () => { this._surely('away', `send ${chosen.length > 1 ? chosen.length + ' people' : 'them'} away for good`, () => play.dismiss()) }})
            return out
        }
        const houses = s.houses.filter(h => s.pickedHouses.includes(h.id)), h = houses.find(o => o.id === s.pickedHouse)
        if (h) {
            const down: Action = {key: 'delete', icon: h.done ? 'demolish' : 'cancel', label: h.done ? 'Take it down' : 'Give it up', says: h.done ? 'Nothing is paid back.' : 'What it cost comes back: all of it, before anybody has worked on it.', enabled: true, run: () => { if (!h.done) play.giveUp(h.id); else this._surely('down' + h.id, houses.length > 1 ? `take down ${houses.length} buildings` : `take down the ${play.nameOf(h.type)}`, () => { for (const o of houses) play.giveUp(o.id) }) }}
            if (!h.done) return [down]
            const same = houses.filter(o => o.done), busy = (o: House) => play.jobs(o.id).length, free = () => same.reduce((b, o) => busy(o) < busy(b) ? o : b, h)
            for (const r of play.recruits(h.id)) { const d = play.world.numbers.UNITS[({'villager': 'folk', 'scout': 'pathfinder', 'axe-fighter': 'hewer', 'spear-fighter': 'pikeward', 'archer': 'yewbow', 'rider': 'outrider', 'battering-ram': 'gatebreaker', 'stone-thrower': 'stonecaster'} as const)[r.kind]], n = same.reduce((k, o) => k + play.jobs(o.id).filter(j => j.kind === r.kind).length, 0), no = play.recruits(free().id).find(q => q.kind === r.kind)?.no ?? null; out.push({key: d.hotkey.toLowerCase(), icon: SIGN[r.kind], label: this._table.get(r.kind).name, cost: r.cost, says: this._table.get(r.kind).says, count: n || undefined, enabled: !no, reason: no, run: () => play.train(r.kind, free().id)}) }
            if (has('research-panel')) out.push(...this._lessons(h))
            if (h.type === 'hall') out.push(...this._horn())
            else if (h.inside) out.push({key: 'n', icon: 'unshelter', label: 'Out again', says: 'Those in shelter there come out.', enabled: true, run: () => play.letOut(h.id)})
            if (h.type === 'market' && has('trading-panel') && a.on('trading-rule')) out.push(...this._trades())
            return h.type === 'hall' || h.item === 'cottage-plot' ? out : [...out, down]
        }
        // nothing picked: the town at a glance, and building (who is nearest goes, the idle ones first)
        const builds = has('building-panel') && a.on('building-rule') && play.kinds.length > 0 && s.people.some(p => p.kind === 'villager')
        if (builds && this._page !== 'main') return this._pages()
        if (builds) out.push(...this._builds())
        const idle = play.idle, army = s.people.filter(p => isSoldier(p.kind)), sites = s.houses.filter(o => !o.done), t = s.town
        out.push({key: '', icon: 'idle', name: 'Idle', label: `With nothing to do: ${idle.length}`, count: idle.length || undefined, enabled: idle.length > 0, reason: idle.length ? null : 'Everybody is at work', run: () => this._allIdle()},
            {key: '', icon: 'army', name: 'Soldiers', label: `Your soldiers: ${army.length}`, says: 'All of them are picked.', count: army.length || undefined, enabled: army.length > 0, reason: army.length ? null : 'There are none yet: a training yard trains them', run: () => { play.pick(army.map(p => p.id)); a.look(army.reduce((k, p) => k + p.x, 0) / army.length, army.reduce((k, p) => k + p.z, 0) / army.length) }},
            {key: 'h', icon: 'hall', name: 'Town', label: 'The town centre', enabled: !!t, reason: t ? null : 'There is none', run: () => this._toAge()},
            {key: '', icon: 'sites', name: 'Sites', label: sites.length ? `Being built: ${sites.slice(0, 4).map(o => `${play.nameOf(o.type)} ${Math.round(o.progress * 100)}%`).join(', ')}` : 'Nothing is being built', count: sites.length || undefined, enabled: sites.length > 0, run: () => { const o = sites[this._idle++ % sites.length]; play.pickHouse(o.id); a.look(o.x, o.z) }}, ...this._horn(''))
        if (!t && play.kinds.includes('hall')) out.push(this._building('hall'))
        return out
    }
    private _orders() {
        const draw = (e: HTMLElement, all: () => Action[]) => {
            if (e.hidden) return
            const now = all()
            if (e === this._of.get('order-panel')) this._actions = now
            const html = now.map((a, i) => `<button class="act${a.enabled ? '' : ' off'}${a.active ? ' on' : ''}${a.ready ? ' ready' : ''}${HARD.has(a.icon) ? ' hard' : ''}${a.cost ? ' paid' : ''}" data-i="${i}" data-sign="${a.icon}" aria-label="${a.label}${a.reason ? `: ${a.reason}` : ''}" aria-disabled="${!a.enabled}"><span class="ico">${icon(a.icon)}</span>${a.count ?? a.mark ? `<span class="n">${a.count ?? a.mark}</span>` : ''}${a.key.length === 1 ? `<span class="k">${a.key.toUpperCase()}</span>` : ''}${a.cost ? `<span class="p">${priced(a.cost, this._alone ? undefined : this._play.state.stock)}</span>` : ''}<span class="nm">${a.name ?? a.label.replace(/^On to the /, '').split(/[:(]/)[0].trim()}</span></button>`).join('')
            if (!this._put(e, html)) return
            for (const b of e.querySelectorAll<HTMLButtonElement>('.act')) this._bind(b, () => e === this._of.get('order-panel') ? this._actions[Number(b.dataset.i)] : all()[Number(b.dataset.i)])
        }
        draw(this._of.get('order-panel')!, () => this._can())
        if (!this._alone) return
        draw(this._of.get('building-panel')!, () => (this._play.kinds.length ? this._play.kinds : BUILT).map(t => this._building(t)))
        draw(this._of.get('research-panel')!, () => (['fellingaxes', 'handcarts', 'ironpicks', 'heavyplough'] as TechId[]).map(id => { const i = this._table.get(TECH_OF[id]); return {key: '', icon: 'tech', label: i.name.replace(/ technology$/, ''), cost: this._play.world.numbers.TECHS[id].cost, says: i.says, enabled: true, run: () => { /* */ }} }))
        draw(this._of.get('trading-panel')!, () => this._trades())
    }
    /** a button and what is behind it: a click acts, over it one reads what it is; a finger held on it reads, and does not act */
    private _bind(b: HTMLButtonElement, of: () => Action | undefined) {
        let held = 0, read = false
        b.onpointerdown = e => { if (e.pointerType !== 'touch') return; read = false; held = window.setTimeout(() => { const a = of(); if (a) { this._explain(b, a); read = true; navigator.vibrate?.(8) } }, 250) }
        b.onpointerup = () => clearTimeout(held)
        b.onpointercancel = () => { clearTimeout(held); this._untip() }
        b.oncontextmenu = e => e.preventDefault()
        b.onclick = () => {
            const a = of()
            if (!a || this._alone) return
            if (read) { read = false; this._untip(1500); return }
            if (a.enabled) { a.run(); this._untip() } else { this._around.sounds.play('refusal-sound'); if (TOUCH) { this._explain(b, a); this._untip(2500) } }
            this.draw()
        }
        b.onpointerenter = e => { const a = of(); if (a && e.pointerType !== 'touch') this._explain(b, a) }
        b.onpointerleave = e => { if (e.pointerType !== 'touch') this._untip() }
    }
    private _whys = false
    private _tips = 0
    private _explain(b: HTMLElement, a: Action) {
        clearTimeout(this._tips)
        const e = this._tip, o = this.root.getBoundingClientRect(), r = b.getBoundingClientRect()
        e.innerHTML = `<b>${a.label}</b>${a.key && !TOUCH && a.key !== 'escape' ? ` <kbd>${a.key === 'delete' ? 'Delete' : a.key.toUpperCase()}</kbd>` : ''}${a.cost ? `<div>${priced(a.cost, this._alone ? undefined : this._play.state.stock)}</div>` : ''}${a.says ? `<p>${first(a.says)}</p>` : ''}${a.reason ? `<p class="why">${a.reason}</p>` : ''}`
        e.style.display = 'block'
        e.style.left = Math.max(6, Math.min(o.width - e.offsetWidth - 6, r.left - o.left - 40)) + 'px'
        e.style.top = Math.max(6, r.top - o.top - e.offsetHeight - 8) + 'px'
    }
    private _untip(ms = 0) { clearTimeout(this._tips); if (ms) this._tips = window.setTimeout(() => { this._tip.style.display = 'none' }, ms); else this._tip.style.display = 'none' }

    /** a key; whether it means something in the game */
    key(k: string): boolean {
        const a = this._around, {_play: play} = this, s = play.state, done = () => { this.draw(); return true }
        if (k === '?' || k === '/') { this.controls(); return true }
        if (k === 'escape') { if (this._controls.classList.contains('on')) this.controls(false); else if (this._page !== 'main') this._page = 'main'; else if (s.picked.length || s.pickedHouse !== null || s.looked) play.pick([]); else if (this._shown.includes('menu-panel')) this.open('menu-panel'); return done() }
        if (k === 'f1') { this.open('menu-panel'); return true }
        if (k === 'p') { this._speed('p'); return done() }
        if (k === '.') { this._nextIdle(); return done() }
        if (k === ']' || k === 'pageup') { this._speed('+'); return done() }
        if (k === '[' || k === 'pagedown') { this._speed('-'); return done() }
        if (k === 'u' && !s.picked.length && s.pickedHouse === null && this._shown.includes('research-panel')) { this._advance(); return done() }
        if (k === 'home') { this._toAge(); return done() }
        // (to the last thing that happened somewhere; again: the one before)
        if (k === 'backspace') { const l = this._notices.filter(n => n.x !== undefined && s.time - n.at < 120); if (!l.length) a.sounds.play('refusal-sound'); else { this._lastNotice = (this._lastNotice + 1) % l.length; const n = l[l.length - 1 - this._lastNotice]; a.look(n.x!, n.z!) } return true }
        this._orders()
        const act = this._shown.includes('order-panel') ? this._actions.find(o => o.key === k) : undefined
        if (!act) return false
        if (act.enabled) act.run(); else { a.sounds.play('refusal-sound'); if (act.reason) play.tell(act.reason) }
        return done()
    }

    // ── what the game says
    private _told(n: Notice) {
        if (n.kind === 'quiet' || this._alone) return
        const box = this._of.get('message-panel')!, last = this._notices.at(-1), now = this._play.state.time
        this._notices.push({...n, at: now})
        if (this._notices.length > 40) this._notices.shift()
        if (n.x !== undefined) this._lastNotice = -1
        // (one at a time, the newest; but an alert is read first)
        if (last?.kind === 'alert' && n.kind !== 'alert' && now - last.at < 3) return
        const e = make('div', 'notice ' + n.kind)
        e.textContent = n.text.replace(/\.$/, '')
        if (n.x !== undefined) { e.classList.add('go'); e.onclick = () => this._around.look(n.x!, n.z!) }
        for (const o of [...box.querySelectorAll('.notice:not(.stays)')]) o.remove()
        box.prepend(e)
        setTimeout(() => e.classList.add('fade'), 3500)
        setTimeout(() => e.remove(), 4400)
    }
    /** what stays as long as it is so: no town centre, a spire that burns */
    private _says() {
        const s = this._play.state, box = this._of.get('message-panel')!, text = s.over ? '' : s.homeless !== null ? `No town centre: ${clock(s.homeless)}` : s.lit ? `${s.lit.owner ? `Spire of ${s.rivals.find(r => r.id === s.lit!.owner)?.name}` : 'Your spire'}: ${clock(s.lit.left)}` : ''
        let e = box.querySelector<HTMLElement>('.stays:not(.attack)')
        // (an attack, for as long as it goes on: a press looks there)
        const hit = this._play.attacked
        let f = box.querySelector<HTMLElement>('.attack')
        if (!hit) f?.remove(); else {
            if (!f) { box.append(f = make('div', 'notice alert stays go attack')); f.textContent = 'Under attack ›' }
            f.onclick = () => this._around.look(hit.x, hit.z)
        }
        if (!text) { e?.remove(); return }
        if (!e) box.append(e = make('div', 'notice alert stays'))
        if (e.textContent !== text) e.textContent = text
    }
    private _newAge(age: number) {
        const i = this._table.get(AGE_ITEMS[age]), e = this._dawn
        e.querySelector('b')!.textContent = i.name
        e.classList.remove('show')
        void e.offsetWidth
        e.classList.add('show')
    }

    // ── what floats over the bottom, and where the messages have room (their heights change with the page)
    private _place() {
        const f = this._float, a = this._around, o = this.root.getBoundingClientRect(), up = this._bottom.hidden ? 8 : Math.round(o.bottom - this._bottom.getBoundingClientRect().top + 8), site = a.placing(), busy = !!site || a.attacking(), s = this._play.state, map = this._shown.includes('map-panel'), idle = this._play.idle.length, set = (b: HTMLElement, on: boolean, y = up) => { b.style.display = on ? '' : 'none'; b.style.bottom = y + 'px' }
        set(f.idle, map && this._shown.includes('picked-panel'))
        f.idle.querySelector('b')!.textContent = String(idle)
        f.idle.classList.toggle('none', !idle)
        set(f.keys, map)
        set(f.box, TOUCH && map)
        f.box.classList.toggle('on', a.boxing())
        set(f.view, TOUCH && map)
        set(f.cancel, busy)
        set(f.confirm, !!site?.put)
        if (site?.put) { f.confirm.style.right = 12 + f.cancel.offsetWidth + 10 + 'px'; f.confirm.classList.toggle('no', !!site.fit.no); f.confirm.title = site.fit.no ?? 'Build it here' }
        // (where it cannot stand: why, beside it)
        const why = site && site.type !== 'wall' && (!TOUCH || site.put) ? site.fit.no : null, spot = why && site ? a.dot(site.fit.x, 0, site.fit.z) : null
        if (spot) { this.hint('', why, spot[0] + o.left, spot[1] + o.top + 14); this._whys = true } else if (this._whys) { this._whys = false; this.hint(null) }
        set(f.away, TOUCH && !busy && (a.boxing() || s.picked.length > 0 || s.pickedHouse !== null || !!s.looked))
        const box = this._of.get('message-panel')!, guide = this._of.get('guide-panel')!, g = guide.hidden || !guide.firstChild ? null : guide.getBoundingClientRect(), beside = g && g.left - o.left - 24 >= 200, top = Math.round((this._top.hidden ? 0 : this._top.getBoundingClientRect().bottom - o.top) + 10), y0 = g && !beside ? Math.round(g.bottom - o.top + 8) : top
        Object.assign(box.style, {top: y0 + 'px', maxHeight: Math.max(40, o.height - up - (map ? 90 : 10) - y0) + 'px', maxWidth: Math.max(200, Math.min(420, (beside ? g.left - o.left : o.width) - 24)) + 'px'})
    }

    // ── the guide
    private _guided() {
        const e = this._of.get('guide-panel')!
        if (e.hidden) return
        const g = this._alone ? {says: '<b>Right-click a tree</b>', how: '', k: 5, of: 13, checks: []} : this.guide.now(), away = !this._alone && this.guide.away
        e.classList.toggle('empty', !g)
        if (!this._put(e, g ? `<span title="${g.how}">${g.checks.length ? g.checks.map(c => `<span class="${c.got ? 'got' : ''}">${c.got ? '✓' : '○'} ${c.label}</span>`).join(' ') : g.says}</span>${away ? `<button data-g="away" title="Show me" aria-label="Show me">${icon('eye')}</button>` : ''}<button data-g="next" title="Next (${g.k} of ${g.of})" aria-label="Next">›</button><button data-g="end" title="End the first steps" aria-label="End the first steps">×</button>` : '')) return
        for (const b of e.querySelectorAll<HTMLElement>('[data-g]')) b.onclick = () => { if (this._alone) return; const w = this.guide.away; if (b.dataset.g === 'next') this.guide.next(); else if (b.dataset.g === 'end') this.guide.end(); else if (w) this._around.look(w.x, w.z); this.draw() }
    }

    // ── the map: as the camera sees it, right is less x
    private _bindMap() {
        const c = this._map, at = (e: PointerEvent): [number, number] => { const r = c.getBoundingClientRect(), S = this._land?.size ?? 256; return [(0.5 - (e.clientX - r.left) / r.width) * S, (0.5 - (e.clientY - r.top) / r.height) * S] }
        let drags = false
        c.width = c.height = 200
        c.setAttribute('aria-label', 'The map: press to look there')
        c.oncontextmenu = e => e.preventDefault()
        c.onpointerdown = e => {
            if (this._alone) return
            const [x, z] = at(e)
            // (the right button sends those picked there)
            if (e.button === 2) { this._play.send(x, z, false, e.shiftKey); return }
            drags = true
            c.setPointerCapture(e.pointerId)
            this._around.look(x, z)
        }
        c.onpointermove = e => { if (drags) this._around.look(...at(e)) }
        c.onpointerup = c.onpointercancel = () => { drags = false }
    }
    private _drawMap() {
        // (nor in the sandbox: nobody sees it there)
        if (this._of.get('map-panel')!.hidden || document.body.classList.contains('sandbox')) return
        const {_play: play} = this, w = play.world, M = w.map.w, s = play.state, me = w.players[0], L = this._land ??= this._around.land(), W = this._map.width, g = this._map.getContext('2d')!, a = this._around, fog = a.on('sight-rule')
        const small = this._small ??= document.createElement('canvas'), sg = small.getContext('2d', {willReadFrequently: true})!
        if (!this._base || small.width !== M) { small.width = small.height = M; sg.drawImage(L.picture, 0, 0, M, M); this._base = sg.getImageData(0, 0, M, M).data.slice() }
        const img = sg.createImageData(M, M), d = img.data, cell = (x: number, z: number) => { const i = Math.floor((0.5 - x / L.size) * M), j = Math.floor((0.5 - z / L.size) * M); return i < 0 || j < 0 || i >= M || j >= M ? -1 : j * M + i }
        d.set(this._base)
        const COLOURS = {tree: [52, 122, 72], stone: [190, 190, 186], ore: [214, 140, 64], berry: [210, 90, 140], deer: [210, 90, 140]}
        for (const o of s.sources) if (o.left > 0) { const i = cell(o.x, o.z); if (i >= 0) d.set(COLOURS[o.kind], i * 4) }
        // (the mist's colours: seen before, through it; never seen, the mist itself)
        if (fog) for (let i = 0; i < M * M; i++) { const o = M * M - 1 - i; if (me.visible[o]) continue; const k = me.explored[o] ? 0.55 : 0; d[i * 4] = d[i * 4] * k + 142 * (1 - k); d[i * 4 + 1] = d[i * 4 + 1] * k + 166 * (1 - k); d[i * 4 + 2] = d[i * 4 + 2] * k + 200 * (1 - k) }
        sg.putImageData(img, 0, 0)
        g.imageSmoothingEnabled = false
        g.drawImage(small, 0, 0, W, W)
        const at = (x: number, z: number): [number, number] => [(0.5 - x / L.size) * W, (0.5 - z / L.size) * W], k = W / L.size, own = a.playerColour()
        for (const h of [...s.houses, ...s.theirs]) { const [x, z] = at(h.x, h.z), wide = Math.max(2, h.wide * k), deep = Math.max(2, h.deep * k); g.fillStyle = h.colour ?? own; g.fillRect(x - wide / 2, z - deep / 2, wide, deep); if (h.type === 'hall' || h.type === 'monument') { g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x - wide / 2, z - deep / 2, wide, deep) } }
        for (const p of [...s.people, ...s.foes]) if (p.why !== 'sheltering-rule.2') { const [x, z] = at(p.x, p.z), r = p.kind === 'villager' ? 2 : 3; g.fillStyle = p.colour ?? own; g.fillRect(x - r / 2, z - r / 2, r, r) }
        for (const n of this._notices) if (n.kind === 'alert' && n.x !== undefined && s.time - n.at < 6) { const [x, z] = at(n.x, n.z!); g.strokeStyle = 'rgba(255, 80, 60, .9)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, z, 4 + (s.time - n.at) % 1 * 10, 0, 7); g.stroke() }
        const v = a.view()
        if (v.length > 2) { g.strokeStyle = 'rgba(255, 255, 255, .9)'; g.lineWidth = 1.2; g.beginPath(); v.forEach(([x, z], i) => { const [p, q] = at(x, z); if (i) g.lineTo(p, q); else g.moveTo(p, q) }); g.closePath(); g.stroke() }
    }
    private _small?: HTMLCanvasElement
}
