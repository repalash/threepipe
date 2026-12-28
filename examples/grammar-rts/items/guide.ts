import {isSoldier, type Match} from '../play/match.js'
import {readJson, writeJson} from '../storage.js'
import {TOUCH} from '../ui/touch.js'
import type {BuildingType} from '../sim/defs.js'
import type {Around} from './interface.js'

// The first steps of a game, one after another: each says what to do, shows where, and is done when it is done. It only looks at
// the state; nothing waits for it.

/** where a step is to be seen: a place of the land (metres, so high), or a button by its sign */
type Mark = {x: number, z: number, up: number, /** half as wide as it (metres) */ wide?: number} | {button: string} | null
interface Step {/** a few words; `how`: more of it, for who points at them */ says: string, how?: string, done?(): boolean, /** several things to do, each ticked off once it was done */ checks?: {label: string, done(): boolean}[], mark?(): Mark}
const SEEN = 'gablecrown-guide-seen'
export const guideSeen = () => readJson(SEEN, false)
const say = (mouse: string, finger: string) => TOUCH ? finger : mouse, kbd = (k: string) => `<kbd>${k}</kbd>`

export class Guide {
    private _steps: Step[] = []
    private _k = -1
    private _from = {x: 0, z: 0, dist: 0, yaw: 0, people: 0, houses: 0}
    /** what was ticked off in this step */
    private _got = new Set<string>()
    private _ring = document.createElement('div')

    constructor(private _play: Match, private _around: Around, over: HTMLElement) { this._ring.className = 'g-mark'; this._ring.hidden = true; over.append(this._ring) }
    /** the place is out of the picture (or under a panel): where to look */
    away: {x: number, z: number} | null = null
    /** what is pointed at on the land */
    at: {x: number, z: number, up: number, wide?: number} | null = null
    get on() { return this._k >= 0 && this._k < this._steps.length }
    begin() { this._steps = this._make(); this._go(0) }
    end() { this._k = -1; this._ring.hidden = true; this.at = null; writeJson(SEEN, true) }
    private _go(k: number) { this._k = k; this._got.clear(); this._from = {...this._around.camera(), people: this._play.state.people.length, houses: this._play.state.houses.filter(h => h.type === 'house').length}; if (k >= this._steps.length) this.end() }
    next() { this._go(this._k + 1) }

    /** a look at how far one is; what the panel says now, null: nothing */
    now(): {says: string, how: string, k: number, of: number, checks: {label: string, got: boolean}[]} | null {
        const past = (s: Step) => { for (const c of s.checks ?? []) if (c.done()) this._got.add(c.label); return s.done?.() || !!s.checks && s.checks.every(c => this._got.has(c.label)) }
        while (this.on && past(this._steps[this._k])) this.next()
        if (!this.on) return null
        const s = this._steps[this._k]
        return {says: s.says, how: s.how ?? '', k: this._k + 1, of: this._steps.length, checks: (s.checks ?? []).map(c => ({label: c.label, got: this._got.has(c.label)}))}
    }
    /** the ring where it is to be done (each frame: the land moves under it) */
    show(on: boolean) {
        const m = on && this.on ? this._steps[this._k].mark?.() ?? null : null, r = this._ring
        let box: {x: number, y: number, w: number, h: number} | null = null
        const over = r.parentElement!.getBoundingClientRect()
        if (m && 'button' in m) {
            const b = [...r.parentElement!.querySelectorAll<HTMLElement>(`[data-sign="${m.button}"]`)].find(e => e.offsetWidth)
            if (b) { const c = b.getBoundingClientRect(); box = {x: c.left - over.left - 5, y: c.top - over.top - 5, w: c.width + 10, h: c.height + 10} }
        } else if (m) { const p = this._around.dot(m.x, m.up, m.z); if (p && p[0] > 0 && p[1] > 0 && p[0] < over.width && p[1] < over.height && !document.elementFromPoint(p[0] + over.left, p[1] + over.top)?.closest('.g-panels > :not(.g-mark)')) box = {x: p[0] - 26, y: p[1] - 26, w: 52, h: 52} }
        this.away = m && !box && !('button' in m) ? {x: m.x, z: m.z} : null
        // (on the land it is no circle on the screen: it lies there, about the thing itself)
        this.at = m && !('button' in m) ? m : null
        if (this.at) box = null
        r.hidden = !box
        if (box) { Object.assign(r.style, {left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px'}) }
    }

    private _make(): Step[] {
        const p = this._play, a = this._around, s = () => p.state, town = () => s().town ?? {x: 0, z: 0}, folk = () => s().people.filter(q => q.kind === 'villager'), at = (what: string) => folk().filter(q => q.job && q.job !== 'stay' && q.job.what === what).length
        const near = (what: string): Mark => { const t = town(), o = s().sources.filter(q => q.what === what && q.left > 0 && q.kind !== 'deer' && p.seen(q.x, q.z)).sort((u, v) => Math.hypot(u.x - t.x, u.z - t.z) - Math.hypot(v.x - t.x, v.z - t.z))[0]; return o ? {x: o.x, z: o.z, up: what === 'wood' ? 5.4 : 1.8, wide: what === 'wood' ? 1.4 : 1.3} : null }
        const picked = () => p.chosen.some(q => q.kind === 'villager'), someone = (): Mark => { const q = p.idle[0] ?? folk()[0]; return q ? {x: q.x, z: q.z, up: 1.9, wide: 0.75} : null }, stands = (type: string) => s().houses.some(h => h.type === type && h.looks)
        const with_ = (m: () => Mark): Mark => picked() ? m() : someone(), hall = (): Mark => s().town ? {...town(), up: 5} : null
        // (the button that builds it: on its page, or the one that opens the page; chosen, it is for the land)
        const build = (type: BuildingType, war = false): Mark => with_(() => a.placing()?.put ? {button: 'confirm'} : a.placing() ? null : a.page() === (war ? 'war' : 'town') ? {button: type} : {button: war ? 'buildMil' : 'build'}), can = (type: BuildingType) => p.kinds.includes(type) && a.on('building-rule'), key = (type: BuildingType) => kbd(p.world.numbers.BUILDINGS[type].hotkey.toUpperCase())
        const c = () => a.camera(), f = () => this._from, war = !!s().rivals.length, outlaws = a.on('raiding-rule')
        let moved = false
        const click = say('Click', 'Tap'), pick = {says: `<b>${click} a villager</b>`, mark: someone}
        const steps: (Step | false)[] = [
            {says: 'Look round', how: say('W A S D, the edges or a right-drag move; the wheel zooms; Q and E turn', 'Drag, pinch, twist'),
                checks: [{label: 'Move', done: () => Math.hypot(c().x - f().x, c().z - f().z) > 5}, {label: 'Zoom', done: () => Math.abs(c().dist / f().dist - 1) > 0.1}, {label: 'Turn', done: () => Math.abs(c().yaw - f().yaw) > 0.2}]},
            a.on('picking-rule') && {...pick, how: 'They gather and build', done: picked},
            a.on('sending-rule') && {says: '', how: say('Right-click the land: they go there. Click it: you let them go', 'Hold a finger on the land: they go there. Tap it: you let them go'),
                checks: [{label: say('Right-click the land', 'Hold on the land'), done: () => (moved ||= folk().some(q => q.why.startsWith('sending-rule')))}, {label: `${click} it: let go`, done: () => moved && !p.chosen.length}], mark: () => moved || picked() ? null : someone()},
            a.on('picking-rule') && {says: say('<b>Drag a box</b> round several', '<b>Box button</b>, then drag'), done: () => p.chosen.filter(q => q.kind === 'villager').length > 1, mark: () => TOUCH && !a.boxing() ? {button: 'box'} : someone()},
            a.on('gathering-rule') && {says: `Wood: <b>${say('right-click', 'tap')} a tree</b>`, how: 'With villagers picked', done: () => at('wood') > 0, mark: () => with_(() => near('wood'))},
            can('house') && {says: say(`Family house: ${kbd('B')}, ${key('house')}, click`, 'Family house: tap, then ✓'), how: 'With a villager picked: more people need room', done: () => s().houses.filter(h => h.type === 'house').length > f().houses, mark: () => build('house')},
            a.on('training-rule') && {says: 'Town centre: <b>train a villager</b>', how: 'Food pays for them', done: () => s().people.length > f().people || !!s().town?.queue.length, mark: () => s().townPicked ? {button: 'folk'} : hall()},
            a.on('gathering-rule') && {says: '', how: 'Berries, deer and fields give food; grey rocks stone, rusty ones ore', checks: [{label: 'Gather food', done: () => at('food') > 0}, {label: 'Gather stone', done: () => at('stone') > 0}], mark: () => with_(() => at('food') ? near('stone') : near('food'))},
            a.on('advancing-rule') && {says: 'Next age: <b>two workplaces, and food</b>', how: 'A granary, a sawmill, a quarry shed or a training yard; then the button at the town centre', done: () => s().age > 0, mark: () => s().townPicked ? {button: 'age'} : hall()},
            can('barracks') && (war || outlaws) && {says: say(`Training yard: ${kbd('V')}, ${key('barracks')}, click`, 'Training yard: tap, then ✓'), how: 'With a villager picked: soldiers train there', done: () => s().houses.some(h => h.type === 'barracks'), mark: () => build('barracks', true)},
            can('barracks') && (war || outlaws) && {says: 'Yard: <b>train an axe fighter</b>', done: () => s().people.some(q => isSoldier(q.kind)) || s().houses.some(h => h.type === 'barracks' && p.jobs(h.id).length > 0), mark: () => { const y = s().houses.find(h => h.type === 'barracks'); return !y ? null : s().pickedHouse === y.id && stands('barracks') ? {button: 'hewer'} : {x: y.x, z: y.z, up: 3} }},
            a.on('sheltering-rule') && {says: '', how: 'With nothing picked. Villagers near a shelter go in and heal', checks: [{label: 'Sound the horn', done: () => s().horn}, {label: 'All clear', done: () => this._got.has('Sound the horn') && !s().horn}], mark: () => p.chosen.length || s().pickedHouse !== null && !s().townPicked ? null : {button: 'alert'}},
            {says: war ? 'Bring down their <b>town centres</b>' : outlaws ? `Outlaws come from minute ${a.minute()}` : 'Now it is yours', how: say('? shows the controls', '')},
        ]
        return steps.filter((x): x is Step => !!x)
    }
}
