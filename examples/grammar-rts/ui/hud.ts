import {Vector3} from 'threepipe'
import {
    AGES, BUILDINGS, type BuildingType, type Cost, FOLK, RESOURCES, type Res, TEAM_COLOURS, TECHS, type TechId, TILE, UNITS, type UnitType,
} from '../sim/defs.js'
import {Ground} from '../sim/map.js'
import type {AgeStatus, Building, Entity, Unit} from '../sim/world.js'
import type {Game, Notice} from '../game.js'
import type {Input} from '../input.js'
import {icon} from './icons.js'
import {TOUCH} from './touch.js'

// The in-game interface: the top bar (resources, population, age, clock, speed, menu), the minimap (click or drag to
// look, right-click to send the selection), the selection panel (what is selected, its health and numbers, a
// building's queue), the actions (build, train, research, trade, stop, delete) with their hotkeys and tooltips, the
// notices (click one to look there), and the idle-villager button.

export interface Action {
    key: string, icon: string, label: string, cost?: Cost, enabled: boolean, reason?: string, blurb?: string, run: () => void, count?: number, active?: boolean
    /** the word under its icon on a touch screen (else the label's first word) */
    short?: string
    /** marked to be seen (the Advance when it can start) */
    ready?: boolean
}

/** The word under an action's icon on a touch screen */
export const shortLabel = (a: Action) => a.short ?? a.label.split(/[\s(:,]/)[0]
/** A blurb's first sentence (a tooltip's line) */
const firstSentence = (t: string) => { const m = t.match(/^.*?[.!?](\s|$)/); return (m ? m[0] : t).trim() }

const AGE_NAMES = AGES.map(a => a.short)
const fmt = (n: number) => Math.floor(n).toLocaleString()
const costHtml = (c: Cost, res?: Record<Res, number>) => RESOURCES.filter(r => c[r]).map(r => `<span class="cost ${res && res[r] < (c[r] ?? 0) ? 'short' : ''}">${icon(r)}${Math.ceil(c[r]!)}</span>`).join(' ')

export class Hud {
    readonly el: HTMLDivElement
    private _top: HTMLDivElement
    private _panel: HTMLDivElement
    private _actionsEl: HTMLDivElement
    private _noticesEl: HTMLDivElement
    private _tip: HTMLDivElement
    private _minimap: HTMLCanvasElement
    private _mm: CanvasRenderingContext2D
    private _base?: ImageData
    private _idleBtn: HTMLButtonElement
    private _cancelBtn!: HTMLButtonElement
    private _deselectBtn!: HTMLButtonElement
    private _confirmBtn!: HTMLButtonElement
    private _page: 'main' | 'eco' | 'mil' = 'main'
    private _actions: Action[] = []
    private _lastSig = ''
    private _lastDraw = 0
    onMenu: () => void = () => {}
    onControls: () => void = () => {}
    private _lastNotice = -1
    onSpeed: (s: number) => void = () => {}

    constructor(private _game: Game, private _input: Input) {
        this.el = document.createElement('div')
        this.el.id = 'gc-hud'
        this.el.innerHTML = `
            <div id="gc-top"></div>
            <div id="gc-notices"></div>
            <button id="gc-idle" title="Idle Folk (.)">${icon('idle')}<b>0</b></button>
            <button id="gc-boxbtn" title="Touch: drag a box to select">${icon('box')}</button>
            <button id="gc-resetview" title="Reset the view (turn and zoom)">${icon('compass')}</button>
            <button id="gc-confirm" title="Place it here">${icon('confirm')}<b>Place here</b></button>
            <button id="gc-cancel" title="Cancel (Esc, right-click)">${icon('cancel')}<b>Cancel</b></button>
            <button id="gc-deselect" title="Deselect (Esc; two-finger tap)">${icon('cancel')}<b>Deselect</b></button>
            <div id="gc-bottom">
                <div id="gc-mapbox"><canvas id="gc-minimap" width="200" height="200"></canvas></div>
                <div id="gc-panel"></div>
                <div id="gc-actions"></div>
            </div>
            <div id="gc-tip"></div>
            <div id="gc-age"><small></small><b></b><span></span></div>`
        document.body.appendChild(this.el)
        const $ = <T extends HTMLElement>(id: string) => this.el.querySelector('#' + id) as T
        this._top = $('gc-top')
        this._panel = $('gc-panel')
        this._actionsEl = $('gc-actions')
        this._noticesEl = $('gc-notices')
        this._tip = $('gc-tip')
        this._idleBtn = $('gc-idle')
        this._minimap = $('gc-minimap')
        this._mm = this._minimap.getContext('2d')!
        this._idleBtn.onclick = () => this._nextIdle()
        const box = this.el.querySelector<HTMLButtonElement>('#gc-boxbtn')!
        box.onclick = () => { this._input.boxMode = !this._input.boxMode; box.classList.toggle('on', this._input.boxMode) }
        $('gc-resetview').onclick = () => { this._game.camera.reset(); this._game.audio?.play('click') }
        this._cancelBtn = $('gc-cancel')
        this._deselectBtn = $('gc-deselect')
        this._confirmBtn = $('gc-confirm')
        this._confirmBtn.onclick = () => { this._input.confirmPlacing(); this._lastSig = ''; this._syncButtons() }
        this._cancelBtn.onclick = () => { this._input.cancelPlacing(); this._page = 'main'; this._lastSig = ''; this._game.audio?.play('click'); this._syncButtons() }
        this._deselectBtn.onclick = () => { this._input.back(); this._lastSig = ''; this._game.audio?.play('click'); this._syncButtons() }
        this._bindMinimap()
        this._renderTop(true)
        _game.onNotice = n => this._showNotice(n)
        _game.onAge = a => this.ageBanner(a)
        _input.onChange = () => { this._page = 'main'; this._lastSig = ''; this._syncButtons() }
        _input.onHotkey = (k, e) => this._hotkey(k, e)
    }

    dispose() {
        this.el.remove()
    }

    // ── The top bar

    private _renderTop(first = false) {
        const g = this._game, w = g.world, p = w.players[g.me]
        if (first) {
            this._top.innerHTML = `
                ${RESOURCES.map(r => `<span class="res" data-r="${r}" title="${r[0].toUpperCase() + r.slice(1)}">${icon(r)}<b>0</b></span>`).join('')}
                <span class="res pop" title="Population / housing">${icon('pop')}<b>0</b></span>
                <button class="age" title="Age: the way to the next (tap: the Hearthhall)">${icon('age')}<b></b><i class="bar"><i></i></i></button>
                <span class="clock" title="Game time">${icon('clock')}<b>0:00</b></span>
                <span class="speed" title="Game speed (+ / −)"><button data-s="-">−</button><b>1×</b><button data-s="+">+</button><button data-s="p" title="Pause (P)">${icon('pause')}</button></span>
                <button class="menu" title="Menu (Esc)">${icon('menu')}</button>`
            this._top.querySelector<HTMLButtonElement>('.menu')!.onclick = () => this.onMenu()
            this._top.querySelector<HTMLButtonElement>('.age')!.onclick = () => this.openAdvance()
            for (const b of this._top.querySelectorAll<HTMLButtonElement>('.speed button')) b.onclick = () => this.speedKey(b.dataset.s!)
        }
        for (const el of this._top.querySelectorAll<HTMLSpanElement>('.res[data-r]')) el.querySelector('b')!.textContent = fmt(p.res[el.dataset.r as Res])
        this._top.querySelector('.pop b')!.textContent = `${p.pop} / ${p.popCap}`
        this._top.querySelector('.pop')!.classList.toggle('short', p.pop >= p.popCap)
        const hall = [...w.buildings.values()].find(b => b.owner === g.me && b.type === 'hall' && b.queue[0]?.id.startsWith('age'))
        const job = hall?.queue[0]
        this._top.querySelector('.age b')!.textContent = `${AGE_NAMES[p.age]} Age` + (job ? ` → ${AGE_NAMES[p.age + 1]}` : '')
        ;(this._top.querySelector('.age .bar') as HTMLElement).style.display = job ? '' : 'none'
        if (job) (this._top.querySelector('.age .bar i') as HTMLElement).style.width = (job.t / job.total * 100).toFixed(0) + '%'
        this._top.querySelector('.age')!.classList.toggle('ready', !!w.ageStatus(g.me)?.ready)
        const t = Math.floor(w.time)
        this._top.querySelector('.clock b')!.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
        this._top.querySelector('.speed b')!.textContent = g.paused ? 'paused' : g.speed + '×'
        const idle = w.idleFolk(g.me).length
        this._idleBtn.querySelector('b')!.textContent = String(idle)
        this._idleBtn.classList.toggle('none', idle === 0)
    }

    speedKey(s: string) {
        const g = this._game
        const steps = [0.5, 1, 1.5, 2, 3, 4, 8]
        if (s === 'p') g.paused = !g.paused
        else {
            const i = steps.indexOf(g.speed)
            g.speed = steps[Math.max(0, Math.min(steps.length - 1, (i < 0 ? 1 : i) + (s === '+' ? 1 : -1)))]
            this.onSpeed(g.speed)
        }
        this._game.audio?.play('click')
    }

    /**
     * The way to the next age shown: the Hearthhall that leads it selected (its Advance action among its actions, marked
     * when it can start) and looked at; the goal panel's and the age chip's tap
     */
    openAdvance() {
        const g = this._game, st = g.world.ageStatus(g.me)
        const hall = st?.hall !== undefined ? g.world.buildings.get(st.hall) : [...g.world.buildings.values()].find(b => b.owner === g.me && b.type === 'hall')
        if (!hall) return
        this._input.select([hall.id])
        g.camera.lookAt(hall.x, hall.z)
        this._page = 'main'
        this._lastSig = ''
        g.audio?.play('click')
    }

    /** Starts the advance now (the goal panel's button when it can) */
    advance() {
        const g = this._game, st = g.world.ageStatus(g.me)
        if (!st?.ready || st.hall === undefined) { this.openAdvance(); return false }
        g.world.command({c: 'research', p: g.me, building: st.hall, tech: st.tech})
        g.audio?.play('click')
        this._lastSig = ''
        return true
    }

    /** The Cancel and Deselect buttons: shown while placing, and (on a touch screen) with a selection */
    private _syncButtons() {
        // the floating buttons just above the bottom panels (their height changes with the screen and the actions)
        const top = (this.el.querySelector('#gc-bottom') as HTMLElement).getBoundingClientRect().top
        const above = Math.round(window.innerHeight - top + 8) + 'px'
        for (const id of ['gc-idle', 'gc-boxbtn', 'gc-resetview', 'gc-cancel', 'gc-deselect', 'gc-confirm']) (this.el.querySelector('#' + id) as HTMLElement).style.bottom = above
        const hint = document.getElementById('gc-controls-hint')
        if (hint) hint.style.bottom = Math.round(window.innerHeight - top + 58) + 'px'
        const i = this._input
        const placing = !!(i.placing || i.drawing || i.attackMove)
        this._cancelBtn.style.display = placing ? 'flex' : 'none'
        this._confirmBtn.style.display = i.placing?.pending ? 'flex' : 'none'
        // ✓ left of Cancel, Cancel at the right
        if (i.placing?.pending) this._confirmBtn.style.right = (12 + this._cancelBtn.offsetWidth + 10) + 'px'
        this._cancelBtn.querySelector('b')!.textContent = i.attackMove && window.innerWidth > 600 ? 'Cancel attack-move' : i.placing && window.innerWidth > 600 ? `Cancel ${BUILDINGS[i.placing.type].name}` : 'Cancel'
        this._deselectBtn.style.display = !placing && (TOUCH || document.body.classList.contains('touch')) && (i.selection.size > 0 || i.boxMode) ? 'flex' : 'none'
        this._deselectBtn.querySelector('b')!.textContent = i.boxMode ? 'Leave box mode' : 'Deselect'
    }

    private _nextIdle() {
        const idle = this._game.world.idleFolk(this._game.me)
        if (!idle.length) return
        const cur = [...this._input.selection][0]
        const i = idle.findIndex(u => u.id === cur)
        const u = idle[(i + 1) % idle.length]
        this._input.select([u.id])
        this._game.camera.lookAt(u.x, u.z)
    }

    /** The dawn of an age: its name across the screen for a few seconds */
    ageBanner(age: number) {
        const el = this.el.querySelector<HTMLDivElement>('#gc-age')!
        el.querySelector('small')!.textContent = 'A new age dawns'
        el.querySelector('b')!.textContent = AGES[age].name
        el.querySelector('span')!.textContent = AGES[age].blurb
        el.classList.remove('show')
        void el.offsetWidth
        el.classList.add('show')
    }

    // ── Notices

    /**
     * The notices' column: under the top bar (its height changes with the screen), left of the guide, above the idle
     * button and the controls hint; the oldest are dropped when it is full, so a notice never covers the interface
     */
    private _placeNotices() {
        const top = this._top.getBoundingClientRect(), idle = (this.el.querySelector('#gc-idle') as HTMLElement).getBoundingClientRect()
        const guide = document.getElementById('gc-tutorial')?.getBoundingClientRect()
        const hint = document.getElementById('gc-controls-hint')?.getBoundingClientRect()
        let y0 = Math.round(top.bottom + 10)
        const y1 = Math.min(idle.top, hint?.top ?? idle.top) - 10
        const el = this._noticesEl
        // a guide too wide to sit beside (a phone): the notices under it
        const beside = guide && guide.width && guide.left - 24 >= 200
        if (guide && guide.width && !beside) y0 = Math.round(guide.bottom + 8)
        el.style.top = y0 + 'px'
        el.style.maxHeight = Math.max(40, y1 - y0) + 'px'
        el.style.maxWidth = Math.max(200, Math.min(420, (beside ? guide!.left : window.innerWidth) - 24)) + 'px'
        // what does not fit goes, the oldest first (they are added at the top)
        while (el.children.length > 1 && el.scrollHeight > el.clientHeight + 1) el.lastElementChild!.remove()
    }

    private _showNotice(n: Notice) {
        // (Backspace goes to the newest first again)
        if (n.x !== undefined) this._lastNotice = -1
        const el = document.createElement('div')
        el.className = 'notice ' + n.kind
        el.textContent = n.text
        if (n.x !== undefined) { el.classList.add('go'); el.onclick = () => this._game.camera.lookAt(n.x!, n.z!) }
        this._noticesEl.prepend(el)
        setTimeout(() => el.classList.add('fade'), 6500)
        setTimeout(() => el.remove(), 7500)
        while (this._noticesEl.children.length > 6) this._noticesEl.lastElementChild!.remove()
    }

    // ── The selection: its panel and its actions

    private _signature(): string {
        const sel = this._input.selected()
        const w = this._game.world, p = w.players[this._game.me]
        const parts = sel.slice(0, 40).map(e => e.kind === 'building' ? `${e.id}:${e.done}:${e.queue.length}:${e.queue[0]?.id}:${e.level}:${e.food > 0}` : `${e.id}`)
        // with nothing selected the overview: idle Folk, the army, the sites being built and how far, the horn
        let overview = ''
        if (!sel.length) {
            const me = this._game.me
            let sites = 0, army = 0, shelter = 0
            for (const b of w.buildings.values()) if (b.owner === me) { if (!b.done) sites += 1 + Math.floor(b.progress * 10) * 100; shelter += b.garrison.length }
            for (const u of w.units.values()) if (u.owner === me && u.type !== 'folk') army++
            overview = `${w.idleFolk(me).length}:${army}:${sites}:${shelter > 0}`
        }
        return `${this._page}|${p.age}|${RESOURCES.map(r => Math.floor(p.res[r] / 25)).join(',')}|${p.pop}/${p.popCap}|${parts.join(';')}|${Object.keys(p.techs).length}|${this._input.placing?.type}|${w.ageProgress(this._game.me).have}|${overview}`
    }

    private _computeActions(sel: Entity[]): Action[] {
        const g = this._game, w = g.world, me = g.me, p = w.players[me]
        const acts: Action[] = []
        const own = sel.filter(e => e.kind !== 'node' && e.owner === me)
        const units = own.filter((e): e is Unit => e.kind === 'unit')
        const buildings = own.filter((e): e is Building => e.kind === 'building')
        const folk = units.filter(u => u.type === 'folk')
        if (!sel.length) return this._overviewActions()
        const place = (t: BuildingType): Action => {
            const d = BUILDINGS[t], cost = w.costOf(me, t)
            const ageOk = w.buildable(me, t)
            // (the drawn ones: a field or a homestead's lot painted any shape, a wall along a stroke; their cost by the size)
            const drawn = t === 'farm' ? ' Click to place one, or drag to paint a field of any shape (its cost by its area).'
                : t === 'house' ? ' Click to place one, or drag to paint its lot (the largest rectangle in it; its cost by its area).'
                    : t === 'wall' ? ' Drag along the line it should follow (snapped to 8 directions; a piece\'s cost each).' : ''
            return {key: d.hotkey.toLowerCase(), icon: t, label: d.name, short: d.name.split(' ')[0], cost, blurb: d.blurb + drawn, enabled: ageOk && w.canAfford(me, cost),
                reason: !ageOk ? (d.age > p.age ? `Needs the ${AGES[d.age].name}` : 'Only one') : !w.canAfford(me, cost) ? 'Not enough resources' : undefined,
                run: () => { this._input.startPlacing(t); this._page = 'main' }, active: this._input.placing?.type === t}
        }
        if (folk.length && units.length === folk.length) {
            if (this._page === 'eco') {
                for (const t of ['house', 'farm', 'granary', 'lumber', 'quarry', 'market', 'hall', 'wall', 'gate'] as BuildingType[]) acts.push(place(t))
                acts.push({key: 'escape', icon: 'back', label: 'Back', short: 'Back', enabled: true, run: () => { this._page = 'main'; this._lastSig = '' }})
                return acts
            }
            if (this._page === 'mil') {
                for (const t of ['barracks', 'range', 'stable', 'workshop', 'smithy', 'tower', 'monument'] as BuildingType[]) acts.push(place(t))
                acts.push({key: 'escape', icon: 'back', label: 'Back', short: 'Back', enabled: true, run: () => { this._page = 'main'; this._lastSig = '' }})
                return acts
            }
            acts.push({key: 'b', icon: 'build', label: 'Build (homes, fields, stores)', short: 'Build', blurb: 'Homesteads, Fields, stores, the Market, walls.', enabled: true, run: () => { this._page = 'eco'; this._lastSig = '' }})
            acts.push({key: 'v', icon: 'buildMil', label: 'Build (military, towers, the Spire)', short: 'Military', blurb: 'The Muster Yard, Archery Range, Stable, Siegeworks, Forge, towers, the Lantern Spire.', enabled: true, run: () => { this._page = 'mil'; this._lastSig = '' }})
        }
        if (units.length) {
            if (units.some(u => u.type !== 'folk')) acts.push({key: 'a', icon: 'attack', label: 'Attack-move (A, then click)', short: 'Attack', blurb: TOUCH ? 'Then tap: they go there and fight what they meet.' : 'Then click: they go there and fight what they meet.', enabled: true, run: () => { this._input.attackMove = true }})
            acts.push({key: 'x', icon: 'stop', label: 'Stop (X)', short: 'Stop', blurb: 'They stop what they are doing.', enabled: true, run: () => w.command({c: 'stop', p: me, ids: units.map(u => u.id)})})
            acts.push({key: 'g', icon: 'shelter', label: 'Shelter in the nearest hall, tower or house (G)', short: 'Shelter', blurb: 'Inside they heal, and the hall and towers shoot more.', enabled: true, run: () => {
                for (const u of units) { const b = w.shelterFor(u); if (b) w.command({c: 'garrison', p: me, ids: [u.id], target: b.id}) }
            }})
            acts.push({key: 'delete', icon: 'dismiss', label: 'Dismiss (Delete)', short: 'Dismiss', blurb: 'Sends them away for good.', enabled: true, run: () => w.command({c: 'delete', p: me, ids: units.map(u => u.id)})})
            return acts
        }
        if (buildings.length) {
            const b = buildings[0]
            const def = BUILDINGS[b.type]
            const same = buildings.filter(o => o.type === b.type && o.done)
            if (!b.done) {
                acts.push({key: 'delete', icon: 'cancel', label: b.progress <= 0 ? 'Cancel the foundation (all paid back)' : 'Cancel the foundation (¾ of the rest back)', short: 'Cancel', enabled: true, run: () => w.command({c: 'cancel', p: me, building: b.id, index: -1})})
                return acts
            }
            // the least busy of the selected to train in
            const pick = () => same.reduce((a, o) => o.queue.length < a.queue.length ? o : a, same[0])
            for (const t of def.trains ?? []) {
                const d = UNITS[t]
                const ok = d.age <= p.age
                const n = same.reduce((s, o) => s + o.queue.filter(j => j.id === t).length, 0)
                acts.push({key: d.hotkey.toLowerCase(), icon: t, label: d.name, short: d.name, cost: d.cost, blurb: d.blurb, count: n || undefined,
                    enabled: ok && w.canAfford(me, d.cost) && pick().queue.length < 5,
                    reason: !ok ? `Needs the ${AGES[d.age].name}` : !w.canAfford(me, d.cost) ? 'Not enough resources' : pick().queue.length >= 5 ? 'The queue is full' : undefined,
                    run: () => w.command({c: 'train', p: me, building: pick().id, unit: t, n: 1})})
            }
            for (const id of def.techs ?? []) {
                const t = TECHS[id]
                if (p.techs[id]) continue
                if (id.startsWith('age') && Number(id.slice(3)) !== p.age + 1) continue
                const queued = [...w.buildings.values()].some(o => o.owner === me && o.queue.some(j => j.id === id))
                if (queued) continue
                const ok = w.canResearch(me, b, id)
                let reason: string | undefined
                if (!ok) {
                    if (id.startsWith('age')) {
                        const prog = w.ageProgress(me)
                        reason = prog.have < AGES[p.age + 1].needs ? `Needs ${AGES[p.age + 1].needs} buildings of the ${AGES[p.age].name} (${prog.have} built: granary, sawpit, quarry, muster yard…)` : 'Not enough resources'
                    } else if (t.age > p.age) reason = `Needs the ${AGES[t.age].name}`
                    else if (t.needs && !p.techs[t.needs]) reason = `Needs ${TECHS[t.needs].name}`
                    else reason = b.queue.length >= 5 ? 'The queue is full' : 'Not enough resources'
                }
                const age = id.startsWith('age')
                if (!ok && age) reason = this._missing(w.ageStatus(me)!).join('; ')
                acts.push({key: age ? 'u' : '', icon: age ? 'age' : 'tech', label: t.name, short: age ? 'Advance' : t.name.split(' ')[0], cost: t.cost, blurb: t.blurb, enabled: ok, reason, ready: age && ok,
                    run: () => w.command({c: 'research', p: me, building: b.id, tech: id})})
            }
            if (b.type === 'hall') {
                const sheltering = [...w.buildings.values()].some(o => o.owner === me && o.garrison.length)
                acts.push({key: 'n', icon: 'alert', label: sheltering ? 'All clear: everyone back to work (N)' : 'Sound the horn: Folk near shelter go in (N)', short: sheltering ? 'All clear' : 'Horn',
                    blurb: 'Sheltering Folk heal, and the hall and towers shoot an arrow more for every four inside (four more at most).', enabled: true, run: () => w.command({c: 'horn', p: me, on: !sheltering})})
            } else if (b.garrison.length) acts.push({key: 'n', icon: 'unshelter', label: 'Send them out (N)', short: 'Out', enabled: true, run: () => w.command({c: 'ungarrison', p: me, building: b.id})})
            if (b.type === 'farm' && b.food <= 0) acts.push({key: 'r', icon: 'reseed', label: 'Reseed (40 wood)', short: 'Reseed', cost: {wood: 40}, enabled: w.canAfford(me, {wood: 40}), run: () => w.command({c: 'reseed', p: me, building: b.id})})
            if (b.type === 'market') {
                for (const r of ['food', 'wood', 'stone'] as Res[]) {
                    const buy = w.tradeQuote(me, r, true), sell = w.tradeQuote(me, r, false)
                    acts.push({key: '', icon: 'buy', label: `Buy 100 ${r} for ${buy} ore`, short: `Buy ${r}`, cost: {ore: buy}, enabled: p.res.ore >= buy, run: () => w.command({c: 'trade', p: me, res: r, buy: true})})
                    acts.push({key: '', icon: 'sell', label: `Sell 100 ${r} for ${sell} ore`, short: `Sell ${r}`, cost: {[r]: 100}, enabled: p.res[r] >= 100, run: () => w.command({c: 'trade', p: me, res: r, buy: false})})
                }
            }
            if (def.trains) acts.push({key: '', icon: 'rally', short: 'Rally', label: TOUCH ? 'Rally point: tap the ground (or a resource)' : 'Rally point: right-click the ground (or a resource)', enabled: false, run: () => {}})
            acts.push({key: 'delete', icon: 'demolish', label: 'Demolish (Delete)', short: 'Demolish', blurb: 'Pulls it down (nothing paid back).', enabled: true, run: () => { if (confirm(`Demolish this ${def.name}?`)) w.command({c: 'delete', p: me, ids: buildings.map(o => o.id)}) }})
        }
        return acts
    }

    /** With nothing selected: the town at a glance (idle Folk, the army, the hall, what is being built, the horn) */
    private _overviewActions(): Action[] {
        const g = this._game, w = g.world, me = g.me
        const mine = [...w.units.values()].filter(u => u.owner === me && u.inside === undefined)
        const idle = w.idleFolk(me), army = mine.filter(u => u.type !== 'folk' && u.type !== 'pathfinder')
        const hall = [...w.buildings.values()].find(b => b.owner === me && b.type === 'hall')
        const sites = [...w.buildings.values()].filter(b => b.owner === me && !b.done)
        const sheltering = [...w.buildings.values()].some(b => b.owner === me && b.garrison.length)
        const acts: Action[] = [
            {key: '', icon: 'idle', short: 'Idle', label: `Idle Folk: ${idle.length} (.)`, count: idle.length || undefined, enabled: idle.length > 0, reason: 'Everyone is at work', run: () => this._nextIdle()},
            {key: '', icon: 'army', short: 'Army', label: `Your army: ${army.length} (select them all)`, count: army.length || undefined, enabled: army.length > 0, reason: 'No soldiers yet: train them at a Muster Yard',
                run: () => { this._input.select(army.map(u => u.id)); this._input.centre() }},
            {key: '', icon: 'hall', short: 'Hall', label: 'The Hearthhall (H)', enabled: !!hall, run: () => { if (hall) { this._input.select([hall.id]); g.camera.lookAt(hall.x, hall.z) } }},
            {key: '', icon: 'sites', short: 'Sites', label: sites.length ? `Being built: ${sites.map(b => `${BUILDINGS[b.type].name} ${Math.round(b.progress * 100)}%`).join(', ')}` : 'Nothing being built',
                count: sites.length || undefined, enabled: sites.length > 0, run: () => { const b = sites[Math.floor(performance.now() / 1000) % sites.length]; this._input.select([b.id]); g.camera.lookAt(b.x, b.z) }},
            {key: '', icon: 'alert', label: sheltering ? 'All clear: everyone back to work' : 'Sound the horn: Folk near shelter go in', short: sheltering ? 'All clear' : 'Horn', enabled: !!hall, run: () => w.command({c: 'horn', p: me, on: !sheltering})},
        ]
        const st = w.ageStatus(me)
        if (st && !st.queued) acts.push({key: 'u', icon: 'age', label: TECHS[st.tech].name, short: 'Advance', cost: st.cost, blurb: AGES[st.next].blurb, enabled: st.ready, ready: st.ready,
            reason: st.ready ? undefined : this._missing(st).join('; '), run: () => this.advance()})
        return acts
    }

    private _renderActions() {
        const p = this._game.world.players[this._game.me]
        const html = this._actions.map((a, i) => `<button class="act ${a.enabled ? '' : 'off'} ${a.active ? 'on' : ''} ${a.ready ? 'ready' : ''}" data-i="${i}" aria-label="${a.label}">
            <span class="ico">${icon(a.icon)}</span>${a.count ? `<span class="n">${a.count}</span>` : ''}${a.key && a.key.length === 1 ? `<span class="k">${a.key.toUpperCase()}</span>` : ''}<span class="lbl">${shortLabel(a)}</span></button>`).join('')
        // the same buttons as drawn: kept (the actions behind them are looked up at the click). Drawing them again
        // whenever the resources change replaced a button between its press and release, and the click was lost
        if (html === this._actionsHtml) return
        this._actionsHtml = html
        this._actionsEl.innerHTML = html
        for (const b of this._actionsEl.querySelectorAll<HTMLButtonElement>('.act')) {
            const i = Number(b.dataset.i)
            // a touch: a quick tap acts; a press held a quarter second shows what it is (its line and cost) and does
            // not act; a tap on one that cannot act shows why
            let held: ReturnType<typeof setTimeout> | null = null, shown = false
            b.onpointerdown = e => {
                if (e.pointerType !== 'touch') return
                shown = false
                held = setTimeout(() => { const a = this._actions[i]; if (a) { this._showTip(b, a, p.res); shown = true; navigator.vibrate?.(8) } }, 250)
            }
            const release = () => { if (held) clearTimeout(held); held = null }
            b.onpointerup = release
            b.onpointercancel = () => { release(); this._hideTip() }
            b.oncontextmenu = e => e.preventDefault()
            b.onclick = () => {
                const a = this._actions[i]
                if (!a) return
                if (shown) { shown = false; this._hideTip(1500); return }
                if (a.enabled) { a.run(); this._game.audio?.play('click'); this._lastSig = ''; if (TOUCH) this._hideTip() } else {
                    this._game.audio?.play('error')
                    if (TOUCH) { this._showTip(b, a, p.res); this._hideTip(2500) }
                }
                this._syncButtons()
            }
            b.onpointerenter = e => { if (e.pointerType === 'touch') return; const a = this._actions[i]; if (a) this._showTip(b, a, p.res) }
            b.onpointerleave = e => { if (e.pointerType === 'touch') return; this._hideTip() }
        }
    }
    private _tipTimer: ReturnType<typeof setTimeout> | null = null
    /** The tooltip hidden (after `ms`) */
    private _hideTip(ms = 0) {
        if (this._tipTimer) clearTimeout(this._tipTimer)
        this._tipTimer = null
        if (ms) this._tipTimer = setTimeout(() => { this._tip.style.display = 'none' }, ms)
        else this._tip.style.display = 'none'
    }
    private _actionsHtml = ''

    /** The page of the actions (the guide marks the build buttons) */
    get page() { return this._page }

    /** The button of the first action that `f` picks, as drawn now (the guide marks it) */
    actionButton(f: (a: Action) => boolean): HTMLElement | null {
        this._refreshActions()
        const i = this._actions.findIndex(f)
        return i < 0 ? null : this._actionsEl.querySelector<HTMLElement>(`.act[data-i="${i}"]`)
    }

    /** An action's tooltip: its name and key, its cost, one line of what it does, and why it cannot act (if so) */
    private _showTip(el: HTMLElement, a: Action, res: Record<Res, number>) {
        if (this._tipTimer) { clearTimeout(this._tipTimer); this._tipTimer = null }
        this._tip.innerHTML = `<b>${a.label}</b>${a.key && a.key.length === 1 && !TOUCH ? ` <kbd>${a.key.toUpperCase()}</kbd>` : ''}${a.cost ? `<div>${costHtml(a.cost, res)}</div>` : ''}${a.blurb ? `<p>${firstSentence(a.blurb)}</p>` : ''}${a.reason ? `<p class="why">${a.reason}</p>` : ''}`
        const r = el.getBoundingClientRect()
        this._tip.style.display = 'block'
        this._tip.style.left = Math.max(6, Math.min(window.innerWidth - this._tip.offsetWidth - 6, r.left - 40)) + 'px'
        this._tip.style.top = Math.max(6, r.top - this._tip.offsetHeight - 8) + 'px'
    }

    private _hotkey(k: string, e: KeyboardEvent): boolean {
        const g = this._game
        if (k === '?' || (k === '/' && !e.ctrlKey)) { this.onControls(); return true }
        if (k === 'escape' && this._page !== 'main') { this._page = 'main'; this._lastSig = ''; return true }
        if (k === 'escape' && !this._input.placing && !this._input.attackMove) { if (this._input.selection.size) { this._input.select([]); return true } this.onMenu(); return true }
        if (k === 'p' && !e.ctrlKey) { this.speedKey('p'); return true }
        if (k === '.' ) { this._nextIdle(); return true }
        // to the last notice with a place (an attack, a building lost, outlaws), older ones on each press
        if (k === 'backspace') {
            const placed = g.notices.filter(n => n.x !== undefined && g.world.time - n.t < 120)
            if (!placed.length) { g.audio?.play('error'); return true }
            this._lastNotice = (this._lastNotice + 1) % placed.length
            const n = placed[placed.length - 1 - this._lastNotice]
            g.camera.lookAt(n.x!, n.z!)
            return true
        }
        if (k === 'f1') { this.onMenu(); return true }
        if (k === 'home' || (k === 'h' && this._input.selection.size === 0)) {
            const hall = [...g.world.buildings.values()].find(b => b.owner === g.me && b.type === 'hall')
            if (hall) { this._input.select([hall.id]); g.camera.lookAt(hall.x, hall.z) }
            return true
        }
        if (k === 'pageup' || k === ']') { this.speedKey('+'); return true }
        if (k === 'pagedown' || k === '[') { this.speedKey('-'); return true }
        // the actions' keys, before the camera's (for the selection as it is now: a key right after a click)
        this._refreshActions()
        const a = this._actions.find(x => x.key === k)
        if (a) { if (a.enabled) { a.run(); this._lastSig = '' } else g.audio?.play('error'); return true }
        return false
    }

    /** What the next age still needs, each in words: "350 food (you have 120)", "a Granary or a Sawpit (1 of 2 built)" */
    private _missing(st: AgeStatus): string[] {
        const out = st.short.map(x => `${x.need} ${x.res} (you have ${x.have})`)
        if (st.have < st.need) {
            const names = st.missing.map(t => BUILDINGS[t].name)
            const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1] : names[0] ?? ''
            out.push(`${st.need - st.have === 1 ? 'one more building' : `${st.need - st.have} more buildings`} of this age: build a ${list} (${st.have} of ${st.need})`)
        }
        if (st.hall === undefined) out.push('a Hearthhall')
        return out
    }

    /** The goal panel's way to the next age: the Advance button when it can start, how far when under way, else what is missing */
    private _goalHtml(): string {
        const g = this._game, w = g.world, p = w.players[g.me], st = w.ageStatus(g.me)
        if (!st) return '<p>The Crown Age: the highest. Raise the Lantern Spire, or break your rivals.</p>'
        const name = AGES[st.next].name
        if (st.queued) return `<button class="goal advancing" data-goal="open"><b>Advancing to the ${name}</b><i class="bar"><i style="width:${(st.progress * 100).toFixed(0)}%"></i></i></button>`
        if (st.ready) return `<button class="goal advance ready" data-goal="advance">${icon('age')}<b>Advance to the ${name}</b><span>${costHtml(st.cost, p.res)}</span></button>`
        return `<button class="goal" data-goal="open"><b>Next: the ${name}.</b> Needs ${this._missing(st).map(m => `<span class="miss">${m}</span>`).join(' · ')} <span class="dim">(tap: the Hearthhall)</span></button>`
    }

    /**
     * The panel's content, drawn again only when it changed (a button redrawn between its press and its release lost
     * the tap: the goal's Advance on a phone)
     */
    private _panelHtml = ''
    private set _panelView(html: string) {
        if (html === this._panelHtml) return
        this._panelHtml = html
        this._panel.innerHTML = html
    }

    private _renderPanel(sel: Entity[]) {
        const g = this._game, w = g.world
        if (!sel.length) {
            const p = w.players[g.me]
            const goal = this._goalHtml()
            const busy = [...w.buildings.values()].filter(b => b.owner === g.me && b.queue.length).map(b => `${BUILDINGS[b.type].name}: ${b.queue.map(j => j.kind === 'unit' ? UNITS[j.id as UnitType].name : TECHS[j.id as TechId].name).slice(0, 3).join(', ')}`)
            this._panelView = `<div class="who"><h3>${p.name} <small>${FOLK[p.folk].name} · ${AGES[p.age].name}</small></h3>${goal}
                ${busy.length ? `<p class="dim">${busy.slice(0, 3).join(' · ')}</p>` : `<p class="dim">${TOUCH ? 'Tap to select, the box button then a drag for several, tap or hold the ground to command. Build with Folk selected.' : 'Click to select, drag a box, right-click to command. B builds with Folk selected.'}</p>`}</div>`
            const gb = this._panel.querySelector<HTMLButtonElement>('[data-goal]')
            if (gb) gb.onclick = () => { if (gb.dataset.goal === 'advance') this.advance(); else this.openAdvance() }
            return
        }
        if (sel.length > 1) {
            const counts = new Map<string, Entity[]>()
            for (const e of sel) {
                const k = e.kind === 'node' ? e.type : e.type
                if (!counts.has(k)) counts.set(k, [])
                counts.get(k)!.push(e)
            }
            this._panelView = `<div class="multi">${[...counts].map(([k, list]) => `<button class="grp" data-k="${k}" title="${(UNITS as any)[k]?.plural ?? (BUILDINGS as any)[k]?.name ?? k}">${icon(k)}<b>${list.length}</b><i class="hp"><i style="width:${(list.reduce((s, e) => s + (e.kind === 'node' ? 1 : e.kind === 'unit' ? e.hp / w.maxHp(e) : e.hp / e.maxHp), 0) / list.length * 100).toFixed(0)}%"></i></i></button>`).join('')}</div>`
            for (const b of this._panel.querySelectorAll<HTMLButtonElement>('.grp')) b.onclick = () => this._input.select(counts.get(b.dataset.k!)!.map(e => e.id))
            return
        }
        const e = sel[0]
        const owner = e.kind !== 'node' ? w.players[e.owner] : undefined
        const ownerTag = owner ? `<span class="owner" style="--c:${TEAM_COLOURS[owner.colour]}">${owner.name}</span>` : ''
        if (e.kind === 'unit') {
            const d = UNITS[e.type], [m, pr] = w.armourOf(e)
            const task = e.order ? ({move: 'Walking', gather: e.gatherType ? `Gathering ${e.gatherType === 'farm' ? 'grain' : e.gatherType === 'tree' ? 'wood' : e.gatherType}` : 'Gathering', build: 'Building', attack: 'Attacking', drop: 'Carrying to store'} as Record<string, string>)[e.order.kind] : 'Idle'
            const bonus = Object.entries(d.bonus).map(([k, v]) => `+${v} vs ${k}`).join(', ')
            this._panelView = `<div class="one"><div class="big">${icon(e.type)}</div><div>
                <h3>${d.name} ${ownerTag}</h3>
                <i class="hp big"><i style="width:${(e.hp / w.maxHp(e) * 100).toFixed(0)}%"></i></i><small>${Math.ceil(e.hp)} / ${w.maxHp(e)}</small>
                <p class="stats"><span title="Attack">${icon('swords')}${w.attackOf(e).toFixed(0)}${d.kind === 'pierce' ? ' (ranged)' : ''}</span>
                <span title="Armour (melee / ranged)">${icon('shield')}${m}/${pr}</span>
                <span title="Range">${icon('range')}${d.range > 2 ? w.rangeOf(e).toFixed(0) + ' m' : 'melee'}</span>
                <span title="Sight">${icon('eye')}${w.sightOf(e)} m</span></p>
                <p class="dim">${task}${e.carryN > 0.5 ? ` · carrying ${Math.floor(e.carryN)} ${e.carry}` : ''}${bonus ? ` · ${bonus}` : ''}</p></div></div>`
            return
        }
        if (e.kind === 'building') {
            const d = BUILDINGS[e.type]
            const params = w.grammarParams(e)
            const look = `${AGES[params.Age].short} Age look · Level ${params.Level} · wear ${Math.round(params.Wear * 100)}%${e.type === 'farm' ? ` · crop ${Math.round((params.Growth ?? 0) * 100)}%` : ''}`
            const queue = e.queue.map((j, i) => `<button class="q" data-i="${i}" title="${j.kind === 'unit' ? UNITS[j.id as UnitType].name : TECHS[j.id as TechId].name} (click to cancel)">${icon(j.kind === 'unit' ? j.id : j.id.startsWith('age') ? 'age' : 'tech')}${i === 0 ? `<i class="prog" style="height:${(j.t / j.total * 100).toFixed(0)}%"></i>` : ''}</button>`).join('')
            let info = d.blurb
            if (!e.done) info = `Being built: ${Math.round(e.progress * 100)}%`
            else if (e.type === 'farm') info = `${Math.floor(e.food)} food left · ${w.farmers(e)} / 2 farmers`
            else if (d.drop) info = `Takes ${d.drop.join(', ')}`
            else if (d.pop) info = `Houses ${d.pop}`
            if (e.garrison.length) info += ` · ${e.garrison.length} sheltering inside`
            else if (e.type === 'market') info = `Prices (ore per 100): food ${Math.round(w.prices.food)}, wood ${Math.round(w.prices.wood)}, stone ${Math.round(w.prices.stone)}`
            else if (e.type === 'monument' && e.litAt !== undefined) info = `Lit: ${Math.max(0, Math.ceil(((w.options.lanternTime ?? 480) - (w.time - e.litAt)) / 60))} min to glory`
            this._panelView = `<div class="one"><div class="big">${icon(e.type)}</div><div>
                <h3>${d.name} ${ownerTag}</h3>
                <i class="hp big"><i style="width:${(e.hp / e.maxHp * 100).toFixed(0)}%"></i></i><small>${Math.ceil(e.hp)} / ${e.maxHp}</small>
                <p>${info}</p><p class="dim">${look}</p>
                ${queue ? `<div class="queue">${queue}</div>` : ''}</div></div>`
            for (const b of this._panel.querySelectorAll<HTMLButtonElement>('.q')) b.onclick = () => { w.command({c: 'cancel', p: g.me, building: e.id, index: Number(b.dataset.i)}); this._lastSig = '' }
            return
        }
        const label = {tree: 'Tree', berry: 'Berry thicket', deer: 'Deer', fish: 'Fish shoal', stone: 'Stone outcrop', ore: 'Ore outcrop'}[e.type]
        this._panelView = `<div class="one"><div class="big">${icon(e.type === 'tree' ? 'wood' : e.type === 'berry' || e.type === 'deer' || e.type === 'fish' ? 'food' : e.type)}</div><div>
            <h3>${label}</h3><p>${Math.ceil(e.amount)} ${e.type === 'tree' ? 'wood' : e.type === 'stone' ? 'stone' : e.type === 'ore' ? 'ore' : 'food'} left</p>
            <p class="dim">${TOUCH ? 'Tap it' : 'Right-click it'} with Folk selected to gather.</p></div></div>`
    }

    // ── The minimap

    private _bindMinimap() {
        const c = this._minimap
        const toWorld = (e: PointerEvent): [number, number] => {
            const r = c.getBoundingClientRect(), size = this._game.world.map.w * TILE
            // the map is drawn turned with the camera's yaw? No: north up, fixed
            return [(e.clientX - r.left) / r.width * size, (e.clientY - r.top) / r.height * size]
        }
        let dragging = false
        c.addEventListener('contextmenu', e => e.preventDefault())
        c.addEventListener('pointerdown', e => {
            const [x, z] = toWorld(e)
            if (e.button === 2) {
                const ids = this._input.selectedUnits().map(u => u.id)
                if (ids.length) this._game.world.command({c: 'move', p: this._game.me, ids, x, z, queue: e.shiftKey})
                return
            }
            dragging = true
            c.setPointerCapture(e.pointerId)
            this._game.camera.lookAt(x, z)
        })
        c.addEventListener('pointermove', e => { if (dragging) { const [x, z] = toWorld(e); this._game.camera.lookAt(x, z) } })
        c.addEventListener('pointerup', () => { dragging = false })
    }

    /** The minimap's ground: water, sand, grass by height, rock */
    private _drawBase() {
        const m = this._game.world.map
        const img = this._mm.createImageData(m.w, m.h)
        for (let z = 0; z < m.h; z++) for (let x = 0; x < m.w; x++) {
            const i = z * m.w + x, g = m.ground[i]
            const h = m.heights[z * (m.w + 1) + x]
            let c = [118, 178, 84]
            if (g === Ground.Water) c = [74, 146, 204]
            else if (g === Ground.Ford) c = [150, 196, 214]
            else if (g === Ground.Sand) c = [232, 206, 158]
            else if (g === Ground.Rock) c = [178, 170, 188]
            else { const k = Math.max(-20, Math.min(30, (h - 3) * 4)); c = [118 + k, 178 + k * 0.6, 84 + k * 0.5] }
            img.data.set([c[0], c[1], c[2], 255], i * 4)
        }
        this._base = img
    }

    private _drawMinimap() {
        const g = this._game, w = g.world, m = w.map, me = w.players[g.me]
        if (!this._base) this._drawBase()
        const ctx = this._mm
        const img = new ImageData(new Uint8ClampedArray(this._base!.data), m.w, m.h)
        const d = img.data
        const reveal = g.reveal
        // resources
        for (const n of w.nodes.values()) {
            const i = n.tz * m.w + n.tx
            if (!reveal && !me.explored[i]) continue
            const c = n.type === 'tree' ? [52, 122, 72] : n.type === 'stone' ? [190, 190, 186] : n.type === 'ore' ? [214, 140, 64] : n.type === 'fish' ? [140, 200, 230] : [210, 90, 140]
            d.set(c, i * 4)
        }
        // fog
        if (!reveal) for (let i = 0; i < m.w * m.h; i++) {
            if (me.visible[i]) continue
            // (the mist's colours: seen before, through it; never seen, the mist itself)
            const k = me.explored[i] ? 0.55 : 0
            d[i * 4] = d[i * 4] * k + 142 * (1 - k); d[i * 4 + 1] = d[i * 4 + 1] * k + 166 * (1 - k); d[i * 4 + 2] = d[i * 4 + 2] * k + 200 * (1 - k)
        }
        const tmp = document.createElement('canvas')
        tmp.width = m.w; tmp.height = m.h
        tmp.getContext('2d')!.putImageData(img, 0, 0)
        const S = this._minimap.width
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(tmp, 0, 0, S, S)
        const k = S / (m.w * TILE)
        // the buildings as known: one's own, the others as last seen
        for (const b of g.buildings.known()) {
            if (!w.players[b.owner]) continue
            ctx.fillStyle = TEAM_COLOURS[w.players[b.owner].colour]
            ctx.fillRect(b.tx * TILE * k, b.tz * TILE * k, Math.max(2, b.w * TILE * k), Math.max(2, b.h * TILE * k))
            if (b.type === 'hall' || b.type === 'monument') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(b.tx * TILE * k, b.tz * TILE * k, b.w * TILE * k, b.h * TILE * k) }
        }
        for (const u of w.units.values()) {
            if (u.owner !== g.me && !reveal && !me.visible[Math.floor(u.z / TILE) * m.w + Math.floor(u.x / TILE)]) continue
            ctx.fillStyle = TEAM_COLOURS[w.players[u.owner].colour]
            const s = u.type === 'folk' ? 2 : 3
            ctx.fillRect(u.x * k - s / 2, u.z * k - s / 2, s, s)
        }
        // pings where we are attacked
        for (const n of g.notices) {
            if (n.kind !== 'alert' || n.x === undefined || w.time - n.t > 6) continue
            const r = 4 + ((w.time - n.t) % 1) * 10
            ctx.strokeStyle = 'rgba(255,80,60,0.9)'
            ctx.beginPath(); ctx.arc(n.x * k, n.z! * k, r, 0, Math.PI * 2); ctx.stroke()
        }
        // the camera's view on the ground
        const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => this._input.groundAt(u * window.innerWidth, v * (window.innerHeight - 170)) ?? new Vector3(g.camera.x, 0, g.camera.z))
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        corners.forEach((p, i) => i ? ctx.lineTo(p.x * k, p.z * k) : ctx.moveTo(p.x * k, p.z * k))
        ctx.closePath()
        ctx.stroke()
    }

    /** The actions again when the selection, the resources or the page changed */
    private _refreshActions() {
        const sig = this._signature()
        if (sig === this._lastSig) return
        this._lastSig = sig
        this._actions = this._computeActions(this._input.selected())
        this._renderActions()
    }

    /** Each frame (the DOM a few times a second) */
    update() {
        const now = performance.now()
        if (now - this._lastDraw < 200) return
        this._lastDraw = now
        this._renderTop()
        this._placeNotices()
        this._refreshActions()
        this._renderPanel(this._input.selected())
        this._syncButtons()
        this._drawMinimap()
    }
}
