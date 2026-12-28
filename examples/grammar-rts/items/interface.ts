import {AGE_ITEMS, BUILT, type Fit, isSoldier, ITEM_OF, type Kind, type Lesson, TECH_OF, type Match, type Person, type RuleId, type What} from '../play/match.js'
import type {BuildingType, Cost} from '../sim/defs.js'
import {icon} from '../ui/icons.js'
import type {NewGame} from './game.js'
import {Guide, guideSeen} from './guide.js'
import type {Keeper, Slot} from './keep.js'
import type {Sounds} from './sounds.js'
import {type SheetId, SHEETS, Sheets} from './sheets.js'
import type {Table} from './table.js'

// The interface of the game: panels over its picture, each an item. Each shows a part of the state (play/match.ts) and asks the
// rules for something; none knows more than that. In the game a panel is there once it is out of scratch.

export const PANELS = ['stock-panel', 'map-panel', 'picked-panel', 'order-panel', 'building-panel', 'research-panel', 'trading-panel', 'message-panel', 'menu-panel', 'guide-panel', ...SHEETS] as const
export type PanelId = typeof PANELS[number]
/** what a panel needs beside the state */
export interface Around {
    /** the land from above, once (a canvas), and its size in metres */
    land(): {picture: HTMLCanvasElement, size: number}
    /** the corners of what the camera sees, on the ground */
    view(): [number, number][]
    /** somewhere else to look */
    look(x: number, z: number): void
    /** another game, with what was chosen */
    begin(n: NewGame): Promise<void>
    keeper: Keeper
    sounds: Sounds
    keep(s: Slot): Promise<void>
    goOn(s: Slot): Promise<void>
    speed(v?: number): number
    /** where one looks, and from how far; a place of the land on the page (so high over the ground) */
    camera(): {x: number, z: number, dist: number}
    dot(x: number, up: number, z: number): [number, number] | null
    /** the minute the first outlaws come in */
    minute(): number
    /** the list of buildings is open (the interface's own) */
    shop(): boolean
    canFight(): boolean
    has(item: string): boolean
    /** a sheet over the game was opened or put away: the game stands still for as long */
    covered(on: boolean): void
    on(rule: RuleId): boolean
    seen(x: number, z: number): boolean
    playerColour(): string
    /** a building is chosen: where to, on the land; and what is said of the place it is over now */
    place(type: BuildingType | null): void
    placing(): {type: BuildingType, fit: Fit} | null
    turn(): void
    here(): void
    /** all of a kind in the picture (none: soldiers of every kind, wherever they are) */
    soldiers(): void
}

const make = (tag: string, cls = '', ...of: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...of); return e }
const sign = (name: string) => { const e = make('i', 'g-icon'); e.innerHTML = icon(name); return e }
const NAMES: Record<What, string> = {food: 'Food', wood: 'Wood', stone: 'Stone', ore: 'Ore'}
const DOES: Record<string, string> = {stand: 'Standing', walk: 'Walking', mime: 'Busy with nothing much', gather: 'Gathering', build: 'Building', hunt: 'Hunting', fight: 'Fighting'}
const SIGN: Record<Kind, string> = {'villager': 'folk', 'scout': 'pathfinder', 'axe-fighter': 'hewer', 'spear-fighter': 'pikeward', 'archer': 'yewbow', 'rider': 'outrider', 'battering-ram': 'gatebreaker', 'stone-thrower': 'stonecaster'}
const PLURAL = (k: Kind, n: number) => `${n} ${k.replace(/-/g, ' ')}${n > 1 ? 's' : ''}`
/** what something costs, in words; short: with a sign for each */
const price = (c: Cost) => Object.entries(c).filter(([, n]) => n).map(([r, n]) => `${n} ${r}`).join(', ') || 'nothing'
const high = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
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
    private _drawn = ''
    private _land: ReturnType<Around['land']> | null = null
    /** the list of buildings is open */
    private _shop = false
    private _idle = 0
    /** a finished building that is to go: asked for once, not yet a second time */
    private _sure = -1
    private _shown: PanelId[] = []
    private _alone = false
    private _sheets: Sheets
    readonly guide: Guide
    /** the sheet that lies over the game; the menu is open; the end of this game was shown */
    sheet: SheetId | null = null
    private _menu = false
    private _ended: unknown = null
    private _yield = false

    constructor(private _play: Match, private _table: Table, private _around: Around) {
        for (const id of PANELS) { const e = make('div', 'g-panel g-' + id); e.hidden = true; this._of.set(id, e); this.root.append(e) }
        this._sheets = new Sheets(_play, _table, {begin: (n, first) => { this.open(null); this.guide.end(); void _around.begin(n).then(() => { if (first && _around.has('guide-panel')) this.guide.begin() }) }, keeper: _around.keeper, sounds: _around.sounds, keep: async s => _around.keep(s), goOn: async s => { await _around.goOn(s); this.guide.end(); this.open(null) }, get speed() { return _around.speed() }, set speed(v) { _around.speed(v) }, get guide() { return !guideSeen() }, canFight: () => _around.canFight(), has: i => _around.has(i), playerColour: () => _around.playerColour(), close: () => this.open(null), open: id => this.open(id)})
        _around.shop = () => this._shop
        this.guide = new Guide(_play, _around, this.root)
        this.root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b) _around.sounds.play('button-sound') }, true)
        const map = make('canvas') as HTMLCanvasElement
        map.width = map.height = 260
        map.setAttribute('aria-label', 'The map: tap to look there')
        map.addEventListener('pointerdown', e => { const r = map.getBoundingClientRect(), s = this._land?.size ?? 256; this._around.look((0.5 - (e.clientX - r.left) / r.width) * s, (0.5 - (e.clientY - r.top) / r.height) * s) })
        this._of.get('map-panel')!.append(map)
    }

    /** the land has another shape */
    forget() { this._land = null }

    /** Which panels are seen; `alone`: one by itself, large, in the middle of its page */
    show(which: PanelId[], alone = false) {
        if (alone || !which.includes('start-panel')) { this.sheet = null; this._menu = false }
        const sheet = (id: PanelId) => (SHEETS as readonly string[]).includes(id)
        for (const [id, e] of this._of) { e.hidden = !which.includes(id) || !alone && sheet(id) && id !== this.sheet; if (alone && sheet(id) && which.includes(id)) this._sheets.draw(id as SheetId, e, true) }
        this.root.classList.toggle('alone', alone)
        this._shown = which
        this._alone = alone
        this._shop = false
        this._drawn = ''
        this.look()
        this.draw()
    }

    /** a sheet over the game, or none */
    open(id: SheetId | null) {
        this.sheet = id && this._shown.includes(id) ? id : null
        this._menu = false
        this._yield = false
        for (const s of SHEETS) this._of.get(s)!.hidden = s !== this.sheet
        this._sheets.opened()
        if (this.sheet) this._sheets.draw(this.sheet, this._of.get(this.sheet)!, false)
        this.root.classList.toggle('covered', !!this.sheet)
        this._around.covered(!!this.sheet)
        this._drawn = ''
        this.draw()
    }

    /** the colours, the corners and the size of the letters, as the table says */
    look() {
        const t = this._table, s = this.root.style
        for (const k of ['paper', 'ink', 'accent']) s.setProperty('--' + k, t.colour('panel-colour', k))
        s.setProperty('--round', t.number('panel-shape', 'round') + 'px')
        s.setProperty('--text', t.number('panel-shape', 'text') + 'px')
        s.setProperty('--clear', String(t.number('panel-shape', 'solid')))
        s.setProperty('--line', t.number('icon-shape', 'line') + 'px')
        s.setProperty('--icon', t.number('icon-shape', 'size') + 'px')
        this._drawn = ''
    }

    draw() {
        if (this._sure !== this._play.state.pickedHouse) this._sure = -1
        const table = this._table, s = this._play.state, picked = this._play.chosen, room = s.room, q = s.town?.queue ?? [], placing = this._around.placing(), house = s.houses.find(h => h.id === s.pickedHouse), idle = this._play.idle, kinds = this._play.kinds
        this._map()
        // (only when what they say has changed: a button must not be swapped under a finger)
        const now = JSON.stringify([s.stock, s.people.length, room, picked.map(p => [p.id, doing(p, this._play), p.carrying, Math.round(p.health * 20)]), s.queue.map(o => [o.kind, Math.ceil(o.left)]), house && this._play.recruits(house.id).map(r => r.no), house?.inside, s.horn, s.people.filter(p => isSoldier(p.kind)).length, s.townPicked, q.map(o => [o.kind, Math.ceil(o.left)]), s.time - s.saidAt < 6 && s.said, this._play.cannot('villager'), this._play.cannot('scout'), this._shop, placing && [placing.type, placing.fit.no], house && [house.id, house.type, Math.round(house.progress * 100), Math.round(house.health * 100), house.food, house.workers], house && this._play.lessons(house.id).map(l => [l.id, l.no, l.going && Math.round(l.going * 50)]), this._menu, this._yield, this._around.sounds.loud.on, this.guide.now(), !!this.guide.away, !!s.over, s.rivals.map(r => [r.alive, r.age]), s.homeless && Math.ceil(s.homeless), s.lit && [s.lit.owner, Math.ceil(s.lit.left)], s.age, idle.length, this._sure, kinds.map(k => this._play.cannotBuild(k)), s.prices])
        if (now === this._drawn) return
        this._drawn = now
        const put = (id: PanelId, ...of: (Node | string)[]) => this._of.get(id)!.replaceChildren(...of)
        put('stock-panel', ...(['food', 'wood', 'stone', 'ore'] as What[]).map(w => { const e = make('span', 'g-stock', sign(w), make('b', '', String(s.stock[w]))); e.title = NAMES[w]; return e }), make('span', 'g-stock', sign('pop'), make('b', '', room === null ? String(s.people.length) : `${s.people.length} / ${room}`)), ...this._around.on('advancing-rule') ? [make('span', 'g-stock g-age', sign('age'), make('b', '', table.get(AGE_ITEMS[s.age]).name))] : [])
        const what: (Node | string)[] = []
        if (placing) what.push(make('div', 'g-who', sign(placing.type), make('div', '', make('b', '', high(this._play.nameOf(placing.type))), make('small', '', placing.fit.no ?? (placing.type === 'wall' ? `${price(this._play.costOf('wall'))} for each step. Draw it on the ground; ${matchMedia('(pointer: coarse)').matches ? 'two fingers move' : 'the wheel, the keys and the right button move'} the land.` : `${price(this._play.costOf(placing.type))}. Say where it should stand.`)))))
        else if (s.townPicked) what.push(make('div', 'g-who', sign('hall'), make('div', '', make('b', '', 'Town centre'), make('small', '', q.length ? `Training: ${q[0].kind}, ${Math.ceil(q[0].left)} s${q.length > 1 ? `, ${q.length - 1} more waiting` : ''}` : 'Nobody in training'))))
        else if (house) {
            const says = !house.done ? `Being built: ${Math.round(house.progress * 100)}%` : house.type === 'farm' ? house.food > 0 ? `${house.food} food in it, ${house.workers} at work` : 'Empty' : s.queue.length ? `Training: ${s.queue[0].kind.replace(/-/g, ' ')}, ${Math.ceil(s.queue[0].left)} s${s.queue.length > 1 ? `, ${s.queue.length - 1} more waiting` : ''}` : house.inside ? `${house.inside} of ${house.holds} in shelter` : house.type === 'house' ? `Room for ${this._table.number(house.item === 'cottage-plot' ? 'family-house' : house.item, 'room')}` : table.get(house.item).says
            what.push(make('div', 'g-who', sign(house.type), make('div', '', make('b', '', table.get(house.item).name), make('small', '', says + (house.health < 0.99 && house.done ? `, damaged: ${Math.round(house.health * 100)}%` : '')))))
        } else if (picked.length === 1) { const p = picked[0]; what.push(make('div', 'g-who', sign(SIGN[p.kind]), make('div', '', make('b', '', table.get(p.kind).name), make('small', '', doing(p, this._play) + (p.health < 0.995 ? `, health ${Math.round(p.health * 100)}%` : '') + (p.carrying ? `, carrying ${p.carrying.amount} ${p.carrying.what}` : ''))))) } else if (picked.length) {
            const by = new Map<Kind, number>()
            for (const p of picked) by.set(p.kind, (by.get(p.kind) ?? 0) + 1)
            what.push(make('div', 'g-who', sign('army'), make('div', '', make('b', '', [...by].map(([k, n]) => PLURAL(k, n)).join(', ')), make('small', '', [...new Set(picked.map(p => doing(p, this._play)))].slice(0, 2).join(', ')))))
        } else what.push(make('small', '', 'Tap a villager, the scout or a building.'))
        put('picked-panel', ...what)
        const button = (name: string, text: string, no: string | null, f: () => void) => { const b = make('button', 'g-button', sign(name), make('span', '', text)) as HTMLButtonElement; b.disabled = !!no; b.title = no ?? text; b.dataset.sign = name; if (no) b.append(make('small', '', no)); b.onclick = f; return b }
        const n = (k: string) => this._table.number('training-rule', k), after = (f: () => void) => () => { f(); this.draw() }
        const shop = this._shown.includes('building-panel') && this._around.on('building-rule') && kinds.length ? [button('build', this._shop ? 'Close' : 'Build', null, after(() => { this._shop = !this._shop }))] : []
        const list = this._alone ? kinds.length ? kinds : BUILT : kinds
        put('building-panel', ...list.map(k => { const no = this._alone ? null : this._play.cannotBuild(k), b = button(k, high(this._play.nameOf(k)), null, after(() => { if (this._alone) return; this._shop = false; this._around.place(k) })); b.append(make('small', '', no ?? price(this._play.costOf(k)))); b.title = table.get(ITEM_OF[k]).says; b.disabled = !!no; return b }))
        this._of.get('building-panel')!.classList.toggle('empty', !this._alone && (!this._shop || !!placing || !shop.length))
        const lessons: Lesson[] = this._alone ? (['fellingaxes', 'handcarts', 'ironpicks', 'heavyplough'] as const).map(id => ({id, item: TECH_OF[id], cost: this._play.world.numbers.TECHS[id].cost, no: null, going: null})) : house ? this._play.lessons(house.id) : []
        put('research-panel', ...lessons.map(l => {
            const i = table.get(l.item), up = l.id.startsWith('age'), b = button(l.going !== null ? 'cancel' : up ? 'age' : 'tech', up ? `On to the ${i.name.toLowerCase()}` : i.name.replace(/ technology$/, ''), null, after(() => { if (this._alone || !house) return; if (l.going !== null) this._play.forget(l.id); else this._play.learn(house.id, l.id) }))
            b.append(make('small', '', l.going !== null ? `${Math.round(l.going * 100)}%: take it back` : l.no ?? price(l.cost)))
            b.title = i.says
            b.disabled = l.going === null && !!l.no
            return b
        }))
        this._of.get('research-panel')!.classList.toggle('empty', !lessons.length || !!placing)
        const market = this._alone || house?.type === 'market' && house.done
        put('trading-panel', ...(['food', 'wood', 'stone'] as const).flatMap(r => [button('buy', `Buy 100 ${r}`, !this._alone && s.stock.ore < s.prices[r].buy ? `${s.prices[r].buy} ore needed` : null, after(() => this._play.trade(r, true))), button('sell', `Sell 100 ${r}`, !this._alone && s.stock[r] < 100 ? `Not enough ${r}` : null, after(() => this._play.trade(r, false)))].map((b, i) => { if (!b.disabled) b.append(make('small', '', `${i ? 'for' : 'costs'} ${i ? s.prices[r].sell : s.prices[r].buy} ore`)); return b })))
        this._of.get('trading-panel')!.classList.toggle('empty', !market)
        const recruits = house ? this._play.recruits(house.id).map(r => button(SIGN[r.kind], `New ${r.kind.replace(/-/g, ' ')}, ${price(r.cost)}`, r.no, after(() => this._play.train(r.kind, house.id)))) : []
        const horn = this._around.on('sheltering-rule') ? [button('alert', s.horn ? 'All clear' : 'Sound the horn', null, after(() => this._play.sound()))] : []
        if (placing) {
            const {fit} = placing
            if (placing.type === 'wall') put('order-panel', button('cancel', 'Not now', null, after(() => this._around.place(null))))
            else put('order-panel', button('confirm', 'Build here', fit.no, after(() => this._around.here())), button('back', 'Turn', null, after(() => this._around.turn())), button('cancel', 'Not now', null, after(() => this._around.place(null))))
        } else put('order-panel', ...house && !s.townPicked ? house.item === 'cottage-plot' ? [button('dismiss', 'Let go', null, after(() => this._play.pick([])))] : [...recruits, button('demolish', this._sure === house.id ? 'Sure? Take it down' : house.done ? 'Take it down' : 'Give it up', null, after(() => { if (house.done && this._sure !== house.id) { this._sure = house.id; return } this._sure = -1; this._play.giveUp(house.id) })), button('dismiss', 'Let go', null, after(() => this._play.pick([])))] : s.townPicked ? [button('folk', `New villager, ${n('villager')} food`, this._play.cannot('villager'), () => { this._play.train('villager'); this.draw() }), button('pathfinder', `New scout, ${n('scout')} food`, this._play.cannot('scout'), () => { this._play.train('scout'); this.draw() }), ...horn]
            : picked.length ? [...picked.some(p => p.kind === 'villager') ? shop : [], button('stop', 'Stop', null, () => { this._play.stop(); this.draw() }), button('dismiss', 'Let go', null, () => { this._play.pick([]); this.draw() })]
                : [...idle.length ? [button('idle', `Idle: ${idle.length}`, null, after(() => { const p = idle[this._idle++ % idle.length]; this._play.pick([p.id]); this._around.look(p.x, p.z) }))] : [], ...shop, ...s.people.some(p => isSoldier(p.kind)) ? [button('army', 'Soldiers', null, after(() => this._around.soldiers()))] : [], button('folk', 'All villagers', s.people.some(p => p.kind === 'villager') ? null : 'There are none', () => { this._play.pick(s.people.filter(p => p.kind === 'villager').map(p => p.id)); this.draw() })])
        const clock = (left: number) => `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`
        const said = s.over ? '' : s.homeless !== null ? `Your town centre is gone. Build another one: ${clock(s.homeless)} left.` : s.time - s.saidAt < 6 ? s.said : s.lit ? `${s.lit.owner ? `The spire of ${s.rivals.find(r => r.id === s.lit!.owner)?.name}` : 'Your spire'} is lit: ${clock(s.lit.left)}` : ''
        put('message-panel', said || (this.root.classList.contains('alone') ? 'What the game has to say stands here for six seconds.' : ''))
        this._of.get('message-panel')!.classList.toggle('empty', !said && !this.root.classList.contains('alone'))
        const can = (id: SheetId) => this._shown.includes(id) && !this._alone
        this.root.classList.toggle('menued', this._menu)
        put('menu-panel', button('menu', this._menu ? 'Close' : 'Menu', null, after(() => { this._menu = !this._menu; this._yield = false })), ...this._menu || this._alone ? [
            button('play', 'A new game', can('start-panel') || this._alone ? null : 'The Start panel is in scratch', () => { if (!this._alone) this.open('start-panel') }),
            ...s.over && can('ending-panel') ? [button('age', 'How it went', null, () => this.open('ending-panel'))] : [],
            ...can('saves-panel') && this._around.on('saving-rule') || this._alone ? [button('sites', 'Games kept', null, () => { if (!this._alone) this.open('saves-panel') })] : [],
            ...can('settings-panel') || this._alone ? [button('speed', 'Settings', null, () => { if (!this._alone) this.open('settings-panel') })] : [],
            button('alert', this._around.sounds.loud.on ? 'Sound off' : 'Sound on', null, after(() => this._around.sounds.set({on: !this._around.sounds.loud.on}))),
            ...this._shown.includes('guide-panel') && !this.guide.on ? [button('help', 'First steps', null, after(() => { this._menu = false; this.guide.begin() }))] : [],
            ...s.rivals.length && !s.over ? [button('dismiss', this._yield ? 'Sure? Give up' : 'Give up', null, after(() => { if (this._yield) this._play.resign(); this._yield = !this._yield }))] : [],
        ] : [])
        const g = this._alone ? {title: 'Wood', says: 'Now tap a tree. They cut it and bring the wood home, again and again.', k: 3, of: 12, waits: true} : this.guide.now()
        put('guide-panel', ...g ? [make('div', 'g-head', make('b', '', g.title), make('small', '', `${g.k} of ${g.of}`)), make('p', '', g.says), make('div', 'g-row', ...!this._alone && this.guide.away ? [button('eye', 'Show me', null, after(() => { const w = this.guide.away; if (w) this._around.look(w.x, w.z) }))] : [], button(g.waits ? 'back' : 'confirm', g.waits ? 'Skip' : 'Go on', null, after(() => this.guide.next())), ...g.k < g.of ? [button('cancel', 'End', null, after(() => this.guide.end()))] : [])] : [])
        this._of.get('guide-panel')!.classList.toggle('empty', !g)
        if (s.over && this._ended !== s.over && can('ending-panel')) { this._ended = s.over; setTimeout(() => this.open('ending-panel'), 1800) }
    }

    private _map() {
        const e = this._of.get('map-panel')!
        if (e.hidden) return
        const c = e.querySelector('canvas')!, g = c.getContext('2d')!, L = this._land ??= this._around.land(), W = c.width, s = this._play.state
        const at = (x: number, z: number): [number, number] => [(0.5 - x / L.size) * W, (0.5 - z / L.size) * W]
        g.imageSmoothingEnabled = true
        g.drawImage(L.picture, 0, 0, W, W)
        if (this._around.on('sight-rule')) { const n = 52, k = W / n; g.fillStyle = 'rgba(24, 28, 48, .72)'; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!this._around.seen((0.5 - (i + 0.5) / n) * L.size, (0.5 - (j + 0.5) / n) * L.size)) g.fillRect(i * k - 0.3, j * k - 0.3, k + 0.6, k + 0.6) }
        const dot = (x: number, z: number, r: number, colour: string, square = false) => { const [a, b] = at(x, z); g.fillStyle = colour; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); if (square) g.rect(a - r, b - r, r * 2, r * 2); else g.arc(a, b, r, 0, 7); g.fill(); g.stroke() }
        const colours: Record<string, string> = {tree: '#2f6b35', berry: '#d8364f', stone: '#a9a4bd', ore: '#b4633f', deer: '#7a4a28'}
        g.save()
        for (const o of s.sources) if (o.left > 0) { const [a, b] = at(o.x, o.z); g.fillStyle = colours[o.kind]; if (o.index < 0 && o.kind === 'tree') g.fillRect(a - 1, b - 1, 2.2, 2.2); else { g.beginPath(); g.arc(a, b, 2.4, 0, 7); g.fill() } }
        g.restore()
        for (const h of s.houses) if (h.type !== 'hall') dot(h.x, h.z, Math.max(2.6, h.wide / L.size * W / 2), h.done ? this._around.playerColour() : '#dfe6f5', true)
        for (const h of s.theirs) dot(h.x, h.z, h.type === 'hall' ? 6 : Math.max(2.6, h.wide / L.size * W / 2), h.colour ?? '#e0362c', true)
        for (const f of s.foes) dot(f.x, f.z, 3.6, f.colour ?? '#e0362c')
        if (s.alarm && s.time - s.alarm.at < 6) { const [a, b] = at(s.alarm.x, s.alarm.z); g.strokeStyle = '#ff4a3c'; g.lineWidth = 3; g.beginPath(); g.arc(a, b, 6 + (s.time - s.alarm.at) * 9 % 18, 0, 7); g.stroke() }
        if (s.town) dot(s.town.x, s.town.z, 6, this._around.playerColour(), true)
        for (const p of s.people) if (p.why !== 'sheltering-rule.2') dot(p.x, p.z, p.kind === 'scout' ? 4.5 : 3.4, s.picked.includes(p.id) ? '#ffd94a' : this._around.playerColour())
        const v = this._around.view()
        if (v.length > 2) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); v.forEach(([x, z], k) => { const [a, b] = at(x, z); if (k) g.lineTo(a, b); else g.moveTo(a, b) }); g.closePath(); g.stroke() }
    }
}
