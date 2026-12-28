import {isSoldier, type Match} from '../play/match.js'
import {readJson, writeJson} from '../storage.js'
import type {Around} from './interface.js'

// The first steps of a game, one after another: each says what to do, shows where, and is done when it is done. It only looks at
// the state; nothing waits for it.

/** where a step is to be seen: a place of the land (metres, so high), or a button by its sign */
type Mark = {x: number, z: number, up: number, /** half as wide as it (metres) */ wide?: number} | {button: string} | null
interface Step {title: string, says: string, done?(): boolean, mark?(): Mark}
const SEEN = 'gablecrown-guide-seen'
export const guideSeen = () => readJson(SEEN, false)
const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
const say = (mouse: string, finger: string) => TOUCH ? finger : mouse

export class Guide {
    private _steps: Step[] = []
    private _k = -1
    private _from = {x: 0, z: 0, dist: 0, people: 0}
    private _ring = document.createElement('div')

    constructor(private _play: Match, private _around: Around, over: HTMLElement) { this._ring.className = 'g-mark'; this._ring.hidden = true; over.append(this._ring) }
    /** the place is out of the picture (or under a panel): where to look */
    away: {x: number, z: number} | null = null
    /** what is pointed at on the land */
    at: {x: number, z: number, up: number, wide?: number} | null = null
    get on() { return this._k >= 0 && this._k < this._steps.length }
    begin() { this._steps = this._make(); this._go(0) }
    end() { this._k = -1; this._ring.hidden = true; this.at = null; writeJson(SEEN, true) }
    private _go(k: number) { this._k = k; this._from = {...this._around.camera(), people: this._play.state.people.length}; if (k >= this._steps.length) this.end() }
    next() { this._go(this._k + 1) }

    /** a look at how far one is; what the panel says now, null: nothing */
    now(): {title: string, says: string, k: number, of: number, waits: boolean} | null {
        while (this.on && this._steps[this._k].done?.()) this.next()
        if (!this.on) return null
        const s = this._steps[this._k]
        return {title: s.title, says: s.says, k: this._k + 1, of: this._steps.length, waits: !!s.done}
    }
    /** the ring where it is to be done (each frame: the land moves under it) */
    show(on: boolean) {
        const m = on && this.on ? this._steps[this._k].mark?.() ?? null : null, r = this._ring
        let box: {x: number, y: number, w: number, h: number} | null = null
        const over = r.parentElement!.getBoundingClientRect()
        if (m && 'button' in m) {
            const b = [...r.parentElement!.querySelectorAll<HTMLElement>(`[data-sign="${m.button}"]`)].find(e => e.offsetWidth)
            if (b) { const c = b.getBoundingClientRect(); box = {x: c.left - over.left - 5, y: c.top - over.top - 5, w: c.width + 10, h: c.height + 10} }
        } else if (m) { const p = this._around.dot(m.x, m.up, m.z); if (p && p[0] > 0 && p[1] > 0 && p[0] < over.width && p[1] < over.height && !document.elementFromPoint(p[0] + over.left, p[1] + over.top)?.closest('.g-panel')) box = {x: p[0] - 26, y: p[1] - 26, w: 52, h: 52} }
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
        const build = (type: string): Mark => a.placing() ? {button: 'confirm'} : a.shop() ? {button: type} : {button: 'build'}, can = (type: string) => p.kinds.includes(type as 'house') && a.on('building-rule')
        const steps: (Step | false)[] = [
            {title: 'Look round', says: say('Drag the land to move, turn the wheel to come closer, drag with the right button to turn. Or use the arrow keys, + and −.', 'Move the land with one finger. Two fingers come closer and turn.'), done: () => { const c = a.camera(), f = this._from; return Math.hypot(c.x - f.x, c.z - f.z) > 8 || Math.abs(c.dist / f.dist - 1) > 0.12 }},
            a.on('picking-rule') && {title: 'Your villagers', says: `They gather and build. ${say('Click', 'Tap')} one of them.`, done: picked, mark: someone},
            a.on('gathering-rule') && {title: 'Wood', says: `Now ${say('click', 'tap')} a tree. They cut it and bring the wood home, again and again.`, done: () => at('wood') > 0, mark: () => picked() ? near('wood') : someone()},
            a.on('gathering-rule') && {title: 'Food', says: `Send two of them to the berries. ${say('Click one twice', 'Tap one twice')} to pick all of them; ${say('drag with Shift held', 'hold a finger still, then draw,')} to pick those in a box.`, done: () => at('food') > 1, mark: () => picked() ? near('food') : someone()},
            can('house') && {title: 'A family house', says: 'More people need room. Press Build, then Family house, and say where: green means it can stand there.', done: () => stands('house'), mark: () => build('house')},
            a.on('training-rule') && {title: 'More villagers', says: `${say('Click', 'Tap')} the town centre and order a villager. They cost food.`, done: () => s().people.length > this._from.people || !!s().town?.queue.length, mark: () => s().townPicked ? {button: 'folk'} : s().town ? {...town(), up: 5} : null},
            can('lumber') && {title: 'A shorter way', says: 'A sawmill beside the trees, a granary beside the berries or fields: they bring it there, and have more time to work.', done: () => ['lumber', 'granary', 'quarry'].some(stands), mark: () => build('lumber')},
            can('farm') && {title: 'Fields', says: 'Berries come to an end. A farm field feeds the town for good: two work in it.', done: () => stands('farm'), mark: () => build('farm')},
            a.on('advancing-rule') && {title: 'The next age', says: 'With two kinds of workplaces and enough food, the town centre leads on to the next age: new buildings, and the old ones grander.', mark: () => s().townPicked ? {button: 'age'} : null},
            can('barracks') && (a.on('raiding-rule') || !!s().rivals.length) && {title: 'Soldiers', says: `${s().rivals.length ? 'The others will come' : `From minute ${a.minute()} on outlaws come out of the wilds`}. Build a training yard and train a few axe fighters there.`, done: () => stands('barracks') || s().people.some(q => isSoldier(q.kind)), mark: () => build('barracks')},
            a.on('sheltering-rule') && {title: 'The horn', says: 'When it is too much: pick the town centre and sound the horn. The villagers run for shelter, and more arrows fly.', mark: () => s().townPicked ? {button: 'alert'} : null},
            {title: 'Now it is yours', says: s().rivals.length ? 'Bring down the town centres of the others before they bring down yours. Or build a lantern spire in the last age, and keep it standing.' : 'There is no end: let the town grow as you like. In the menu you can keep the game.'},
        ]
        return steps.filter((x): x is Step => !!x)
    }
}
