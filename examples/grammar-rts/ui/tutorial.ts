import {AGES, TILE, UNITS} from '../sim/defs.js'
import {TOUCH} from './touch.js'
import type {Cost} from '../sim/defs.js'
import type {Building, GameEvent, Unit, World} from '../sim/world.js'
import {heightAt} from '../sim/map.js'
import {readJson, writeJson} from '../storage.js'
import type {Game} from '../game.js'
import type {Input} from '../input.js'
import type {Action, Hud} from './hud.js'

// The first match's guide: steps that wait for the player to do each thing, each with a mark on its target (a ring
// round a button, an arrow over a thing in the world); skippable step by step or as a whole, replayed from the menu.
// Then the hints (a line the first time something happens: an idle Folk, the population cap, an enemy in sight, a
// resource used up) and the controls card (?). What was seen is kept in the page's storage (storage.ts).

const SEEN_KEY = 'gablecrown.guide'
const HINTS_KEY = 'gablecrown.hints'

/** Whether the guide was finished or ended once (then a new game starts without it) */
export function guideSeen(): boolean {
    return !!readJson<{seen?: boolean}>(SEEN_KEY, {}).seen
}

export function markGuideSeen() {
    writeJson(SEEN_KEY, {seen: true})
}

/** A world point, a unit or building (followed as it moves), or a button */
type Mark = {x: number, y: number, z: number} | {id: number} | {el: HTMLElement | null} | null

interface Step {
    id: string
    title: string
    /** the text (html), again each frame (it may say what is left) */
    text: (c: Guide) => string
    /** what to do, ticked off as it is done (the step is done when all are) */
    checks?: {label: string, done: (c: Guide) => boolean}[]
    /** a touch screen's step only (its scheme: DESIGN.md, Touch) */
    touch?: boolean
    done?: (c: Guide) => boolean
    /** where the mark goes now */
    mark?: (c: Guide) => Mark
    /** what it costs to try (the guide makes up a shortfall, and says so) */
    cost?: (c: Guide) => Cost | undefined
    /** a button to go on (a step that only tells) */
    next?: string
    start?: (c: Guide) => void
}

const kbd = (k: string) => `<kbd>${k}</kbd>`
/** The words for the mouse and keys, or for touch */
const T = (mouse: string, touch: string) => TOUCH ? touch : mouse

export class Guide {
    readonly el: HTMLDivElement
    readonly mark: HTMLDivElement
    readonly arrow: HTMLDivElement
    onEnd: () => void = () => {}
    /** the step's state: what the camera was at its start, counts at its start */
    at: {x: number, z: number, d: number, yaw: number, houses: number, trained: number, ticks: Set<string>} = {x: 0, z: 0, d: 0, yaw: 0, houses: 0, trained: 0, ticks: new Set()}
    private _i = -1
    private _sig = ''
    private _gift = ''
    private _steps: Step[]

    constructor(readonly game: Game, readonly input: Input, readonly hud: Hud, readonly project: (x: number, y: number, z: number) => [number, number] | null) {
        this.el = document.createElement('div')
        this.el.id = 'gc-tutorial'
        this.mark = document.createElement('div')
        this.mark.id = 'gc-guide-mark'
        this.arrow = document.createElement('div')
        this.arrow.id = 'gc-guide-arrow'
        this.arrow.textContent = '▼'
        document.body.append(this.el, this.mark, this.arrow)
        this._steps = this._makeSteps()
        this.go(0)
    }

    get world(): World { return this.game.world }
    get me(): number { return this.game.me }
    get index() { return this._i }
    get step() { return this._steps[this._i]?.id }
    get count() { return this._steps.length }

    // ── What the steps look at

    mine<T extends Unit | Building>(list: Iterable<T>, f: (e: T) => boolean = () => true): T[] {
        const out: T[] = []
        for (const e of list) if (e.owner === this.me && f(e)) out.push(e)
        return out
    }
    hall() { return this.mine(this.world.buildings.values(), b => b.type === 'hall')[0] }
    folk() { return this.mine(this.world.units.values(), u => u.type === 'folk' && u.inside === undefined) }
    selected(): (Unit | Building)[] {
        const out: (Unit | Building)[] = []
        for (const id of this.input.selection) {
            const e = this.world.entities.get(id)
            if (e && e.kind !== 'node') out.push(e as Unit | Building)
        }
        return out
    }
    selectedFolk() { return this.selected().filter(e => e.kind === 'unit' && e.type === 'folk' && e.owner === this.me) }
    selectedIs(type: string) { const s = this.selected(); return s.length > 0 && s.every(e => e.type === type && e.owner === this.me) }
    /** the nearest resource of a kind to the hall (one in sight first) */
    node(types: string[]) {
        const h = this.hall()
        if (!h) return undefined
        const vis = this.world.players[this.me].visible
        let best, bd = Infinity
        for (const n of this.world.nodes.values()) {
            if (!types.includes(n.type) || n.amount <= 0) continue
            const d = Math.hypot(n.x - h.x, n.z - h.z) + (vis[n.tz * this.world.map.w + n.tx] ? 0 : 200)
            if (d < bd) { bd = d; best = n }
        }
        return best
    }
    nearestFolk() {
        const h = this.hall(), f = this.folk()
        if (!h || !f.length) return undefined
        return f.reduce((a, b) => Math.hypot(a.x - h.x, a.z - h.z) < Math.hypot(b.x - h.x, b.z - h.z) ? a : b)
    }
    /** some Folk sent to (or at) work of these kinds (by the order's target: the kind it carries changes on arrival) */
    gathering(types: string[]) {
        return this.folk().some(u => {
            if (u.order?.kind !== 'gather') return false
            const t = u.order.target !== undefined ? this.world.entities.get(u.order.target) : undefined
            const kind = t?.kind === 'node' ? t.type : t?.kind === 'building' && t.type === 'farm' ? 'farm' : u.gatherType
            return !!kind && types.includes(kind)
        })
    }
    /** a button of the action panel, by what it does */
    button(f: (a: Action) => boolean): Mark {
        return {el: this.hud.actionButton(f)}
    }
    /** a Folk to select first, when none is */
    needFolk(then: () => Mark): Mark {
        if (this.selectedFolk().length) return then()
        const f = this.nearestFolk()
        return f ? {id: f.id} : null
    }

    private _makeSteps(): Step[] {
        const camMoved = () => Math.hypot(this.game.camera.goal.x - this.at.x, this.game.camera.goal.z - this.at.z) > 10
        const camZoomed = () => Math.abs(this.game.camera.goal.distance - this.at.d) > 6
        const camTurned = () => Math.abs(this.game.camera.goal.yaw - this.at.yaw) > 0.2
        const sheltering = () => this.mine(this.world.buildings.values()).some(b => b.garrison.length > 0)
        const placing = (t: string) => this.input.placing?.type === t
        const buildMark = (page: string, key: string, type: string): Mark => this.needFolk(() => placing(type) ? null : this.hud.page === page ? this.button(a => a.key === key) : this.button(a => a.key === (page === 'eco' ? 'b' : 'v')))
        const has = (type: string) => this.mine(this.world.buildings.values(), b => b.type === type).length
        let moved = false
        const steps: Step[] = [
            {id: 'camera', title: 'Look round', text: () => T(`Move the view with ${kbd('W')}${kbd('A')}${kbd('S')}${kbd('D')} (or the arrow keys, the screen's edges, a right-drag, or two fingers on a trackpad). Zoom with the <b>wheel</b> or a pinch. Turn with ${kbd('Q')} and ${kbd('E')}.`,
                '<b>Drag</b> one finger to move the view. <b>Pinch</b> two fingers to zoom, and <b>twist</b> them to turn it.'),
            checks: [{label: 'Move', done: camMoved}, {label: 'Zoom', done: camZoomed}, {label: 'Turn', done: camTurned}]},
            {id: 'select', title: 'Your Folk', text: () => 'These are your <b>Folk</b>: they gather, build and fight a little. ' + T('<b>Click</b> one to select it.', '<b>Tap</b> one to select it.'),
                done: () => this.selectedFolk().length > 0, mark: () => { const f = this.nearestFolk(); return f ? {id: f.id} : null }},
            {id: 'orders', touch: true, title: 'Move, and let go', text: () => 'To send it somewhere, <b>hold a finger</b> on open ground there, or <b>drag from the Folk</b> to the spot. A tap on a tree, a rock or an enemy sends it to work or to fight. <b>Tap open ground</b> to let it go (or the <b>Deselect</b> button, or tap with two fingers).',
                checks: [{label: 'Move', done: () => (moved ||= this.folk().some(u => u.order?.kind === 'move'))}, {label: 'Let go', done: () => moved && this.input.selection.size === 0}],
                mark: () => moved ? {el: document.getElementById('gc-deselect')} : this.needFolk(() => null)},
            {id: 'box', title: 'Several at once', text: () => T('<b>Drag a box</b> with the left button round two or more Folk to select them together.',
                'Tap the <b>box button</b> (bottom left), then <b>drag</b> a box round two or more Folk to select them together.'),
            done: () => this.selectedFolk().length >= 2, mark: () => {
                if (TOUCH && !this.input.boxMode) return {el: document.getElementById('gc-boxbtn')}
                const f = this.nearestFolk(); return f ? {id: f.id} : null
            }},
            {id: 'wood', title: 'Wood', text: () => `${this.selectedFolk().length ? '' : T('Select a Folk, then ', 'Tap a Folk, then ')}${T('<b>right-click a tree</b>', '<b>tap a tree</b>')}. Folk chop and carry the wood to the Hearthhall by themselves.`,
                done: () => this.gathering(['tree']), mark: () => this.needFolk(() => { const n = this.node(['tree']); return n ? {x: n.x, y: 3, z: n.z} : null })},
            {id: 'house', title: 'A Homestead', text: () => T(`Your people need houses: each Homestead houses five. With a Folk selected press ${kbd('B')} (Build), then ${kbd('E')} (Homestead), and <b>click open ground</b> near the hall (${kbd('R')} turns it), or drag to paint its lot. ${placing('house') ? '<b>Now click a green spot.</b>' : ''}`,
                `Your people need houses: each Homestead houses five. With a Folk selected tap <b>Build</b>, then the <b>Homestead</b>, then <b>tap open ground</b> near the hall and <b>✓ Place here</b> (or drag a finger to paint its lot; <b>Cancel</b> gives up). ${placing('house') ? '<b>Now tap a green spot, then ✓.</b>' : ''}`),
            done: () => has('house') > this.at.houses, mark: () => buildMark('eco', 'e', 'house'), cost: () => this.world.costOf(this.me, 'house'),
            start: c => { c.at.houses = has('house') }},
            {id: 'train', title: 'More Folk', text: () => T(`<b>Click your Hearthhall</b> and train a Folk: press ${kbd('F')} or its button. Food pays for them.`, '<b>Tap your Hearthhall</b> and train a Folk with its button. Food pays for them.'),
                done: () => this.world.players[this.me].stats.trained > this.at.trained || (this.hall()?.queue.some(j => j.id === 'folk') ?? false),
                mark: () => this.selectedIs('hall') ? this.button(a => a.key === 'f') : (this.hall() ? {id: this.hall()!.id} : null), cost: () => UNITS.folk.cost,
                start: c => { c.at.trained = this.world.players[this.me].stats.trained }},
            {id: 'food', title: 'Food and stone', text: () => '<b>Food</b> comes from berry bushes, deer and fish (later Fields); <b>stone</b> and <b>ore</b> from grey and rusty outcrops. ' + T('Send one Folk to the berries and one to the stone: select, then right-click.', 'Send one Folk to the berries and one to the stone: tap the Folk, then tap the berries or the stone.'),
                checks: [{label: 'Food', done: () => this.gathering(['berry', 'deer', 'fish', 'farm'])}, {label: 'Stone', done: () => this.gathering(['stone'])}],
                mark: () => this.needFolk(() => {
                    const n = this.gathering(['berry', 'deer', 'fish', 'farm']) ? this.node(['stone']) : this.node(['berry'])
                    return n ? {x: n.x, y: 1.5, z: n.z} : null
                })},
            {id: 'age', title: 'The next age', text: () => {
                const p = this.world.players[this.me], prog = this.world.ageProgress(this.me)
                return `The ages make your town grander and bring new soldiers. To advance you need <b>two buildings of this age</b> (${prog.have} built: a Granary, Sawpit, Quarry Lodge or Muster Yard) and the cost. ${this.selectedIs('hall') ? T(`The <b>Advance</b> button (${kbd('U')}) is marked: point at it to see what is missing.`, 'The <b>Advance</b> button is marked: hold a finger on it to see what is missing.') : T('<b>Click the Hearthhall</b>', '<b>Tap the Hearthhall</b>') + ': its Advance button shows what is missing.'} The panel with nothing selected keeps the goal in sight, and when all is there a glowing <b>Advance</b> shows in it and on the age at the top.${p.age > 0 ? ' (You are past the first age already.)' : ''}`
            }, next: 'Got it', done: () => this.world.players[this.me].age > 0,
            mark: () => this.selectedIs('hall') ? this.button(a => a.key === 'u') : (this.hall() ? {id: this.hall()!.id} : null)},
            {id: 'yard', title: 'A Muster Yard', text: () => T(`Soldiers train at a <b>Muster Yard</b> (it counts for the age too). With a Folk selected press ${kbd('V')} (Military), then ${kbd('M')}, and place it. ${placing('barracks') ? '<b>Now click a green spot.</b>' : ''}`,
                `Soldiers train at a <b>Muster Yard</b> (it counts for the age too). With a Folk selected tap <b>Military</b>, then the <b>Muster Yard</b>, tap a spot for it and <b>✓</b>. ${placing('barracks') ? '<b>Now tap a green spot, then ✓.</b>' : ''}`),
            done: () => has('barracks') > 0, mark: () => buildMark('mil', 'm', 'barracks'), cost: () => this.world.costOf(this.me, 'barracks')},
            {id: 'soldier', title: 'A soldier', text: () => {
                const y = this.mine(this.world.buildings.values(), b => b.type === 'barracks')[0]
                const wait = y && !y.done ? ` Your Folk are building it (${Math.round(y.progress * 100)}%): ${T('right-click', 'tap')} it with more Folk to build faster.` : ''
                return T(`When the Muster Yard stands, <b>click it</b> and train a Hewer (${kbd('H')}).${wait} Select soldiers and right-click an enemy to fight; ${kbd('A')} then a click attack-moves.`,
                    `When the Muster Yard stands, <b>tap it</b> and train a Hewer.${wait} Select soldiers and tap an enemy to fight (hold a finger on the ground, or drag from them, to send them there; Attack then a tap attack-moves).`)
            }, done: () => this.mine(this.world.units.values(), u => UNITS[u.type].cls !== 'villager' && u.type !== 'pathfinder').length > 0 || this.mine(this.world.buildings.values(), b => b.type === 'barracks' && b.queue.some(j => j.kind === 'unit')).length > 0,
            mark: () => {
                const y = this.mine(this.world.buildings.values(), b => b.type === 'barracks')[0]
                if (!y) return null
                return this.selectedIs('barracks') && y.done ? this.button(a => a.key === 'h') : {id: y.id}
            }, cost: () => UNITS.hewer.cost},
            {id: 'horn', title: 'The horn', text: () => `When raiders come, <b>sound the horn</b>: ${T(`with nothing selected (${kbd('Esc')}) it is the marked button (or ${kbd('N')} with the hall selected).`, 'with nothing selected (tap empty ground) it is the marked button.')} Folk near a hall, tower or house go in, heal, and the hall shoots more arrows. Then sound the <b>all-clear</b> to send them back to work.`,
                checks: [{label: 'Horn', done: () => this.at.ticks.has('horn') || sheltering()}, {label: 'All clear', done: () => this.at.ticks.has('horn') && !sheltering()}],
                mark: () => this.selected().length && !this.selectedIs('hall') ? null : this.selectedIs('hall') ? this.button(a => a.key === 'n') : this.button(a => a.icon === 'alert')},
            {id: 'win', title: 'How to win', text: () => `Destroy your rival's <b>Hearthhall</b>: they are out if they raise no other within two minutes${(this.world.options.victory ?? 'conquest') === 'lantern' ? ', or keep a lit <b>Lantern Spire</b> standing for eight minutes' : ''}. Your Pathfinder can find them. Grow, advance, build an army. ${T(`Press ${kbd('?')} any time for the controls.`, 'The <b>?</b> at the left shows the controls.')} Good luck!`,
                next: 'Finish'},
        ]
        return steps.filter(st => !st.touch || TOUCH)
    }

    // ── Running it

    go(i: number) {
        this._i = i
        this._sig = ''
        this._gift = ''
        const s = this._steps[i]
        if (!s) { this.end(); return }
        const c = this.game.camera.goal
        this.at = {...this.at, x: c.x, z: c.z, d: c.distance, yaw: c.yaw, ticks: new Set()}
        s.start?.(this)
        // a shortfall made up (a guide that cannot be done for want of wood is no guide)
        const cost = s.cost?.(this)
        if (cost) {
            const p = this.world.players[this.me]
            const gift: string[] = []
            for (const [r, n] of Object.entries(cost) as [keyof typeof p.res, number][]) if (p.res[r] < n) { gift.push(`${Math.ceil(n - p.res[r])} ${r}`); p.res[r] = n }
            if (gift.length) this._gift = `The guide gives you ${gift.join(' and ')} for this.`
        }
        this.el.classList.add('flash')
        setTimeout(() => this.el.classList.remove('flash'), 600)
        this.game.audio?.play('click')
    }

    end() {
        this._i = this._steps.length
        markGuideSeen()
        this.dispose()
        this.onEnd()
    }

    update() {
        const s = this._steps[this._i]
        if (!s || !this.el.isConnected) return
        if (this.step === 'horn' && this.mine(this.world.buildings.values()).some(b => b.garrison.length > 0)) this.at.ticks.add('horn')
        const checks = s.checks?.map(c => c.done(this)) ?? []
        const done = s.checks ? checks.every(Boolean) : s.done?.(this) ?? false
        if (done) { this.go(this._i + 1); return }
        const html = `<div class="head"><b>${s.title}</b><span>${this._i + 1} / ${this._steps.length}</span></div><p>${s.text(this)}</p>
            ${s.checks ? `<ul class="checks">${s.checks.map((c, k) => `<li class="${checks[k] ? 'got' : ''}">${checks[k] ? '✓' : '○'} ${c.label}</li>`).join('')}</ul>` : ''}
            ${this._gift ? `<p class="gift">${this._gift}</p>` : ''}
            <div class="row">${s.next ? `<button class="next primary">${s.next}</button>` : ''}<button class="skip">Skip step</button><button class="end">End guide</button></div>`
        if (html !== this._sig) {
            this._sig = html
            this.el.innerHTML = html
            this.el.querySelector<HTMLButtonElement>('.next')?.addEventListener('click', () => this.go(this._i + 1))
            this.el.querySelector<HTMLButtonElement>('.skip')!.onclick = () => this.go(this._i + 1)
            this.el.querySelector<HTMLButtonElement>('.end')!.onclick = () => this.end()
        }
        this._place(s.mark?.(this) ?? null)
    }

    private _place(m: Mark) {
        this.mark.style.display = 'none'
        this.arrow.style.display = 'none'
        if (!m) return
        if ('el' in m) {
            if (!m.el) return
            const r = m.el.getBoundingClientRect()
            if (!r.width) return
            Object.assign(this.mark.style, {display: 'block', left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px'})
            return
        }
        let x: number, y: number, z: number
        if ('id' in m) {
            const e = this.world.entities.get(m.id)
            if (!e) return
            x = e.x; z = e.z
            y = e.kind === 'building' ? (e as Building).y + 7 : heightAt(this.world.map, x, z) + 2.4
        } else {
            ({x, z} = m)
            y = m.y + heightAt(this.world.map, x, z)
        }
        const p = this.project(x, y, z)
        if (!p || p[0] < 0 || p[1] < 0 || p[0] > window.innerWidth || p[1] > window.innerHeight) {
            // off the screen: the arrow at the edge, pointing that way
            const h = this.project(this.game.camera.x, 0, this.game.camera.z)
            if (!p || !h) return
            const a = Math.atan2(p[1] - h[1], p[0] - h[0])
            const ex = Math.min(window.innerWidth - 30, Math.max(30, window.innerWidth / 2 + Math.cos(a) * window.innerWidth * 0.42))
            const ey = Math.min(window.innerHeight - 220, Math.max(70, window.innerHeight / 2 + Math.sin(a) * window.innerHeight * 0.38))
            Object.assign(this.arrow.style, {display: 'block', left: ex + 'px', top: ey + 'px', transform: `translate(-50%, -50%) rotate(${a - Math.PI / 2}rad)`})
            this.arrow.classList.add('edge')
            return
        }
        this.arrow.classList.remove('edge')
        Object.assign(this.arrow.style, {display: 'block', left: p[0] + 'px', top: p[1] + 'px', transform: 'translate(-50%, -100%)'})
    }

    dispose() {
        this.el.remove()
        this.mark.remove()
        this.arrow.remove()
    }
}

// ── The hints: one line the first time something happens (kept once seen)

export class Hints {
    private _seen: Set<string>
    private _t = 0
    private _start: number
    /** held while the guide runs: what happens meanwhile waits in a queue and shows after, one every few seconds */
    held = false
    private _queue: {id: string, text: string, x?: number, z?: number}[] = []
    private _nextAt = 0

    constructor(readonly game: Game, readonly show: (text: string, x?: number, z?: number) => void) {
        this._seen = new Set(readJson<string[]>(HINTS_KEY, []))
        this._start = game.world.time
    }

    get seen() { return [...this._seen] }

    /** hints waiting for the guide to end */
    get queued() { return this._queue.map(q => q.id) }

    private _hint(id: string, text: string, x?: number, z?: number) {
        if (this._seen.has(id) || this._queue.some(q => q.id === id)) return
        if (this.held) { this._queue.push({id, text, x, z}); return }
        this._show(id, text, x, z)
    }

    private _show(id: string, text: string, x?: number, z?: number) {
        this._seen.add(id)
        writeJson(HINTS_KEY, [...this._seen])
        this.show(text, x, z)
    }

    onEvent(e: GameEvent) {
        const me = this.game.me
        if (e.e === 'housing' && e.owner === me) this._hint('housing', TOUCH ? 'Population cap reached: build Homesteads (a Folk, then Build, Homestead): each houses five.' : 'Population cap reached: build Homesteads (a Folk, then B, E): each houses five.')
        if (e.e === 'depleted') {
            const w = this.game.world
            const near = [...w.units.values()].some(u => u.owner === me && u.type === 'folk' && u.gatherType === e.type && u.order?.target === e.id)
            const n = w.nodes.get(e.id)
            if (near || (n && w.players[me].visible[n.tz * w.map.w + n.tx])) this._hint('depleted', 'A resource is used up: its Folk go on to the nearest of its kind. A store (Granary, Sawpit, Quarry Lodge) near new work saves them the walk.', n?.x, n?.z)
        }
        if (e.e === 'fallow' && e.owner === me) this._hint('fallow', 'A Field has gone fallow: select it and reseed it (R, 40 wood).')
    }

    /** twice a second */
    update() {
        const now = performance.now()
        if (now - this._t < 500) return
        this._t = now
        const g = this.game, w = g.world, me = g.me, p = w.players[me]
        // the guide over: what waited, one at a time
        if (!this.held && this._queue.length && w.time >= this._nextAt) {
            const q = this._queue.shift()!
            this._show(q.id, q.text, q.x, q.z)
            this._nextAt = w.time + 5
        }
        if (w.time - this._start > 25 && !this._seen.has('idle')) {
            const idle = w.idleFolk(me)
            if (idle.length) this._hint('idle', TOUCH ? 'A Folk is idle: tap the idle button (bottom left) to find them, then tap work for them.' : 'A Folk is idle: press . (or the button bottom left) to find them, then right-click work for them.', idle[0].x, idle[0].z)
        }
        if (!this._seen.has('enemy')) {
            for (const u of w.units.values()) {
                if (u.owner === me || !w.enemies(me, u.owner) || u.inside !== undefined) continue
                if (!p.visible[Math.floor(u.z / TILE) * w.map.w + Math.floor(u.x / TILE)]) continue
                this._hint('enemy', `Enemy in sight (${w.players[u.owner].name}): select soldiers and ${TOUCH ? 'tap' : 'right-click'} them; Folk can sound the horn (nothing selected, the horn button).`, u.x, u.z)
                break
            }
        }
        if (!this._seen.has('housing') && p.pop >= p.popCap && p.popCap > 0 && p.popCap < 200) this._hint('housing', TOUCH ? 'Population cap reached: build Homesteads (a Folk, then Build, Homestead): each houses five.' : 'Population cap reached: build Homesteads (a Folk, then B, E): each houses five.')
        // the next age can start: where its button is (once per age)
        const st = w.ageStatus(me)
        if (st?.ready && !this._seen.has('advance' + st.next)) {
            this._hint('advance' + st.next, `You can advance to the ${AGES[st.next].name}: ${TOUCH ? 'tap' : 'click'} the glowing Advance (in the panel with nothing selected, the age at the top, or the Hearthhall's actions).`)
        }
    }
}

/** The touch scheme at a glance (DESIGN.md, Touch) */
const TOUCH_ROWS = `
            <tr><td>Camera</td><td>drag: move (a flick glides) · pinch: zoom · twist: turn · double tap open ground: look there · the compass: reset</td></tr>
            <tr><td>Select</td><td>tap one · tap it again or open ground: let go (or Deselect, or a two-finger tap) · double tap: all of a kind · the box button, then drag: several</td></tr>
            <tr><td>Command</td><td>tap a tree, rock, enemy or site: work, fight, build · hold a finger on open ground, or drag from the selected: move · Attack, then a tap: attack-move</td></tr>
            <tr><td>Build</td><td>Folk, then Build or Military, then the building · tap a spot, then ✓ Place here · drag to paint a field, a lot or a wall · Cancel gives up</td></tr>
            <tr><td>Buttons</td><td>a tap acts · hold a moment: what it is and costs, without acting</td></tr>
            <tr><td>Game</td><td>the menu (top right): save, download a save, settings, the guide</td></tr>`

/** The controls at a glance: ? opens and closes it */
export class ControlsCard {
    readonly el: HTMLDivElement
    readonly corner: HTMLDivElement

    constructor() {
        this.el = document.createElement('div')
        this.el.id = 'gc-controls'
        this.el.innerHTML = `<div class="head"><b>Controls</b><button class="x" title="Close (?)">×</button></div><table>${TOUCH ? TOUCH_ROWS : `
            <tr><td>Camera</td><td>${kbd('W')}${kbd('A')}${kbd('S')}${kbd('D')} or arrows, screen edges, right- or middle-drag, two-finger scroll · wheel or pinch: zoom · ${kbd('Q')} ${kbd('E')} or Alt-drag: turn</td></tr>
            <tr><td>Select</td><td>click · drag a box · shift-click adds · double-click: all of a kind · ${kbd('.')} next idle Folk · ${kbd('H')} the hall</td></tr>
            <tr><td>Command</td><td>right-click: move, gather, build, attack, repair · shift queues · ${kbd('A')} + click: attack-move · ${kbd('X')} stop</td></tr>
            <tr><td>Build</td><td>select Folk, ${kbd('B')} homes and stores or ${kbd('V')} military, then the letter · click to place · ${kbd('R')} turns · drag for walls</td></tr>
            <tr><td>Train</td><td>select a building, the letter on its button (Folk ${kbd('F')} at the hall, ${kbd('U')} advance an age) · right-click the ground: rally point</td></tr>
            <tr><td>Defend</td><td>the horn: nothing selected, its button (or ${kbd('N')} at the hall) · sound it again for the all-clear</td></tr>
            <tr><td>Groups</td><td>${kbd('Ctrl')}+${kbd('1')}..${kbd('9')} set · ${kbd('1')}..${kbd('9')} select · twice: look</td></tr>
            <tr><td>Alerts</td><td>${kbd('Backspace')} to the last attack or loss (again: the one before) · click a notice to go there</td></tr>
            <tr><td>Game</td><td>${kbd('P')} pause · ${kbd('[')} ${kbd(']')} speed · ${kbd('Esc')} menu (save, settings, the guide)</td></tr>
            `}</table>`
        this.el.querySelector<HTMLButtonElement>('.x')!.onclick = () => this.toggle(false)
        this.corner = document.createElement('div')
        this.corner.id = 'gc-controls-hint'
        this.corner.innerHTML = `${kbd('?')} controls`
        this.corner.onclick = () => this.toggle()
        document.body.append(this.el, this.corner)
    }

    get open() { return this.el.style.display === 'block' }

    toggle(on = !this.open) {
        this.el.style.display = on ? 'block' : 'none'
    }

    dispose() {
        this.el.remove()
        this.corner.remove()
    }
}
