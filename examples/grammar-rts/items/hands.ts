import {type ICamera, Ray, Vector3} from 'threepipe'
import type {MapControls} from '../board/map-controls.js'
import type {Field} from '../field/field.js'
import {type Fit, type House, isSoldier, type Kind, type Person, type Source} from '../play/match.js'
import type {BuildingType} from '../sim/defs.js'
import {faceRot} from '../sim/world.js'
import {TOUCH} from '../ui/touch.js'
import type {Game} from './game.js'
import type {Interface} from './interface.js'
import {meant} from './pick.js'
import type {Sounds} from './sounds.js'
import type {Table} from './table.js'

// Mouse, keys and fingers in the game, as the older game has them (input.ts). Mouse: left picks (a click, with Shift one more, a box, twice
// all of a kind), a click on open ground lets go; right orders (go, gather, attack, build, mend; Shift: after what they do). The camera
// is board/map-controls.ts: a right, middle or Space drag, a trackpad's two fingers, the wheel, the keys, the picture's edge. Fingers:
// one moves the land, two come closer and turn; a tap picks, or orders those picked to what it meets; held still it orders; dragged
// from someone picked it sends them; two fingers tapped let go. What a click means is pick.ts's.

export interface Desk {
    canvas: HTMLCanvasElement
    cam: ICamera
    controls: MapControls
    field: Field
    game: Game
    face(): Interface
    sounds: Sounds
    table: Table
    /** the game is on show, nothing lies over it, and the page itself waits for no tap */
    playing(): boolean
    /** a new picture, its shadows too */
    again(): void
}
/** the canvas hears of this pointer until it is let go (one that is played by a program, together/, cannot be held) */
export const capture = (c: HTMLElement, id: number) => { try { c.setPointerCapture(id) } catch (e) { if ((e as Error).name !== 'NotFoundError') throw e } }
export interface Site {type: BuildingType, x: number, z: number, rot: number, turned: boolean, fit: Fit, /** (a finger) it was put somewhere, and waits for a yes */ put: boolean}
type Met = {person: Person} | {source: Source} | {house: House} | null
/** how long a finger is held still for an order (ms) */
const HELD = 380
/** a click that moved so far is a drag (pixels) */
const MOVED = 6

export class Hands {
    /** what is about to be built */
    site: Site | null = null
    /** the next click sends to fight (A) */
    attacking = false
    /** (fingers) the next drag is a box */
    boxing = false
    private _groups = new Map<number, {people: number[], houses: number[]}>()
    private _lastGroup = {n: -1, t: 0}
    private _down: {x: number, y: number, button: number} | null = null
    private _last = {id: -1, t: 0}
    private _box: {x: number, y: number, el: HTMLElement} | null = null
    /** a wall as it is drawn; whose finger or button draws it */
    private _points: [x: number, z: number][] = []
    private _drawing: {id: number, x: number, y: number, /** begun with a click: the next one ends it */ open?: boolean} | null = null
    private _finger: {id: number, x: number, y: number, t: number, moved: boolean, /** it began on someone picked: they are sent */ order: boolean, /** it began on what is being placed: from the finger to its middle */ drags?: [number, number]} | null = null
    private _count = 0
    private _two: {t: number, moved: boolean, x: number, y: number} | null = null
    private _held = 0
    private _tapped = {t: 0, x: 0, y: 0}
    private _hovered = 0

    constructor(private _d: Desk) {
        const {canvas, controls} = _d, on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, at: HTMLElement | Window = canvas) => at.addEventListener(k, f as EventListener)
        controls.game = () => _d.playing()
        controls.yields = e => this._yields(e)
        on('pointerdown', e => this._press(e))
        on('pointermove', e => this._move(e), window)
        on('pointerup', e => this._up(e), window)
        on('pointercancel', e => { this._count = Math.max(0, this._count - 1); this._drop(); void e }, window)
        on('contextmenu', e => e.preventDefault())
        // (before the camera and the page hear it: a key means one thing)
        addEventListener('keydown', e => {
            if ((e.target as HTMLElement).closest?.('input, textarea, select') || !_d.playing()) return
            if (e.key === ' ') { e.preventDefault(); return }
            if (this._typed(e)) { e.preventDefault(); e.stopImmediatePropagation() }
        }, {capture: true})
    }

    // ── what lies under a point of the page
    private _screen(x: number, y: number, z: number): [number, number] { const c = this._d.canvas.getBoundingClientRect(), v = new Vector3(x, y, z).project(this._d.cam as any); return [(v.x + 1) / 2 * c.width + c.left, (1 - v.y) / 2 * c.height + c.top] }
    ground(cx: number, cy: number) { const c = this._d.canvas.getBoundingClientRect(); return this._d.field.under((cx - c.left) / c.width * 2 - 1, 1 - (cy - c.top) / c.height * 2) }
    /** what is meant there. `orders`: by those picked, else to be picked (then a tree or a rock counts too, to be looked at) */
    what(cx: number, cy: number, orders: boolean): Met {
        const {canvas, cam, field, game, table} = this._d, c = canvas.getBoundingClientRect(), {play} = game, s = play.state, h = (x: number, z: number) => field.land.height(x, z), reach = table.number('picking-rule', 'reach')
        const near = (x: number, z: number, up: number) => { const [ax, ay] = this._screen(x, h(x, z), z), [bx, by] = this._screen(x, h(x, z) + up, z), dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(cx - ax - dx * t, cy - ay - dy * t) }
        const tall = (k: Kind) => k === 'scout' || k === 'rider' || k === 'stone-thrower' ? 2.5 : 1.7, all = orders ? s.foes : [...s.people.filter(p => p.why !== 'sheltering-rule.2'), ...s.foes]
        const who = all.map(p => ({p, d: near(p.x, p.z, tall(p.kind))})).filter(u => u.d < reach).sort((a, b) => a.d - b.d)[0]?.p
        const ground = this.ground(cx, cy), give = s.sources.filter(o => o.left > 0 && (!ground || Math.abs(o.x - ground.x) < 32 && Math.abs(o.z - ground.z) < 32) && (o.kind !== 'deer' || play.seen(o.x, o.z))).map(o => ({o, d: Math.min(near(o.x, o.z, o.what === 'wood' ? 4 : 1), ground && Math.hypot(ground.x - o.x, ground.z - o.z) < o.wide / 2 + 0.5 ? 0 : Infinity)})).filter(u => u.d < Math.max(20, reach * 0.8)).sort((a, b) => a.d - b.d)[0]
        // (what the ray itself meets, before what is only near it: pick.ts)
        const from = cam.getWorldPosition(new Vector3()), way = new Ray(from, new Vector3((cx - c.left) / c.width * 2 - 1, 1 - (cy - c.top) / c.height * 2, 0.5).unproject(cam as any).sub(from).normalize())
        const met = game.hit(way), away = (o: {x: number, z: number}, up: number) => from.distanceTo(new Vector3(o.x, h(o.x, o.z) + up, o.z))
        const means = meant({person: who && {of: who, off: near(who.x, who.z, tall(who.kind)), far: away(who, 1)}, source: give && {of: give.o, off: give.d, far: away(give.o, 1)}, house: met ? {of: met.house, far: met.far} : undefined}, !orders || play.chosen.some(p => p.kind === 'villager'), reach)
        return means === 'person' ? {person: who} : means === 'source' ? {source: give.o} : means === 'house' ? {house: met!.house} : null
    }
    private _done() { this._d.face().draw(); this._d.again() }

    // ── picking
    /** a click or a tap that picks; `more`: with those picked already */
    pick(cx: number, cy: number, more = false) {
        const {game: {play}, sounds, canvas, field} = this._d, s = play.state, t = this.what(cx, cy, false)
        if (!this._d.game.has('picking-rule')) { play.say('The Picking rule is in scratch.'); this._done(); return }
        const id = t && ('person' in t ? t.person.id : 'house' in t ? t.house.id : -1), twice = id !== null && id >= 0 && this._last.id === id && performance.now() - this._last.t < 320
        this._last = {id: twice ? -1 : id ?? -1, t: performance.now()}
        if (!t) { if (!more) play.pick([]) } else if ('source' in t) play.look({source: t.source.id})
        else if ('person' in t) {
            const p = t.person, c = canvas.getBoundingClientRect(), seen = (x: number, z: number) => { const [a, b] = this._screen(x, field.land.height(x, z) + 1, z); return a > c.left && a < c.right && b > c.top && b < c.bottom }
            if (p.foe) play.look({foe: p.id})
            else if (twice) play.pick([...more ? s.picked : [], ...s.people.filter(q => q.kind === p.kind && seen(q.x, q.z)).map(q => q.id)])
            else if (more && s.picked.includes(p.id)) play.pick(s.picked.filter(q => q !== p.id))
            else play.pick([...more ? s.picked : [], p.id])
            if (!p.foe) sounds.voice('select', p.kind)
        } else if (t.house.owner) play.look({house: t.house.id})
        else {
            const same = s.houses.filter(o => o.type === t.house.type).filter(o => { const c = canvas.getBoundingClientRect(), [a, b] = this._screen(o.x, field.land.height(o.x, o.z), o.z); return a > c.left && a < c.right && b > c.top && b < c.bottom })
            play.pickHouse(t.house.id, twice ? [t.house.id, ...same.map(o => o.id).filter(o => o !== t.house.id)] : undefined)
            sounds.play('picking-sound')
        }
        this._done()
    }
    private _begin(x: number, y: number) { const el = document.createElement('div'); el.className = 'g-box'; this._d.face().root.append(el); this._box = {x, y, el} }
    private _draw(x: number, y: number) { const b = this._box; if (!b) return; const o = b.el.parentElement!.getBoundingClientRect(); Object.assign(b.el.style, {left: Math.min(b.x, x) - o.left + 'px', top: Math.min(b.y, y) - o.top + 'px', width: Math.abs(x - b.x) + 'px', height: Math.abs(y - b.y) + 'px'}) }
    private _end(x: number, y: number, more: boolean) {
        const b = this._box, {play} = this._d.game
        if (!b) return
        b.el.remove()
        this._box = null
        const all = play.state.people.filter(p => { if (p.why === 'sheltering-rule.2') return false; const [a, c] = this._screen(p.x, this._d.field.land.height(p.x, p.z) + 1, p.z); return a >= Math.min(b.x, x) && a <= Math.max(b.x, x) && c >= Math.min(b.y, y) && c <= Math.max(b.y, y) })
        // (soldiers before villagers: a box over an army and a few of the town picks the army)
        const war = all.filter(p => p.kind !== 'villager'), who = war.length ? war : all
        play.pick([...new Set([...more ? play.state.picked : [], ...who.map(p => p.id)])])
        if (who.length) this._d.sounds.voice('select', who[0].kind)
        this._done()
    }

    // ── orders
    /** the right button, a finger held still or a tap on something: what those picked do there */
    order(cx: number, cy: number, queue = false) {
        const {game, sounds} = this._d, {play} = game, p = this.ground(cx, cy), who = play.chosen, first = who[0]?.kind
        const go = (x: number, z: number, colour: string, kind: 'order' | 'attack' = 'order') => { game.flash(x, z, colour); sounds.voice(kind, first); this._done() }
        if (!who.length) {
            // (a building's: where those it trains go)
            const s = play.state, t = p && this.what(cx, cy, false)
            if (!p || !s.pickedHouses.length || !s.pickedHouses.some(id => play.recruits(id).length)) return
            play.rally(p.x, p.z, t && 'source' in t ? t.source.id : undefined)
            game.flash(p.x, p.z, '#ffd24a')
            this._done()
            return
        }
        if (this.attacking) { this.attacking = false; if (p) { play.send(p.x, p.z, true, queue); go(p.x, p.z, '#ff6a4a', 'attack') } return }
        const t = this.what(cx, cy, true), war = who.some(q => isSoldier(q.kind))
        if (t && 'person' in t && war) { play.attack(t.person.id, queue); go(t.person.x, t.person.z, '#ff6a4a', 'attack'); return }
        if (t && 'house' in t && t.house.owner) { if (war) { play.attack(t.house.id, queue); go(t.house.x, t.house.z, '#ff6a4a', 'attack') } else play.attack(t.house.id); return }
        if (t && 'source' in t) { play.gather(t.source.id, queue); go(t.source.x, t.source.z, '#ffd24a'); return }
        if (t && 'house' in t && play.help(t.house.id, queue)) { go(t.house.x, t.house.z, '#ffd24a'); return }
        if (p) { play.send(p.x, p.z, false, queue); go(p.x, p.z, '#7be07b') }
    }

    // ── building: with a mouse it goes along and a click builds it; a finger puts it somewhere, a yes builds it
    choose(type: BuildingType | null) {
        const {game, controls} = this._d
        this._points = []
        this._drawing = null
        this.attacking = false
        game.line(null)
        this.site = type && {type, x: 0, z: 0, rot: 0, turned: false, put: false, fit: {x: 0, z: 0, wide: 2, deep: 2, no: type === 'wall' ? game.play.cannotBuild('wall') : null}}
        if (type && type !== 'wall') {
            // (a finger: it is there at once, at the nearest free place to the middle of the picture, to be dragged)
            const {x, z} = controls.goal
            let [px, pz] = [x, z]
            if (TOUCH && this.site) {
                this.site.put = true
                if (type !== 'gate') out: for (let r = 0; r <= 48; r += 3) for (let k = 0; k < (r ? 12 : 1); k++) { const ax = x + Math.cos(k * 0.5236) * r, az = z + Math.sin(k * 0.5236) * r; if (!game.play.fit(type, ax, az).no) { [px, pz] = [ax, az]; break out } }
            }
            this.siteAt(px, pz)
            if (Math.hypot(px - x, pz - z) > 14) controls.flyTo({x: px, z: pz})
        } else game.site(null)
        this._d.again()
    }
    siteAt(x: number, z: number) {
        const s = this.site, {game} = this._d, {play} = game
        if (!s) return
        // (a wall is drawn: until one begins a step of it hangs there)
        if (s.type === 'wall') { if (!this._drawing) game.site('wall', play.fit('wall', x, z, 0)); return }
        const t = play.state.town, along = s.type === 'gate' ? play.gateAlong(x, z) : null, rot = s.turned || !t ? s.rot : along ?? faceRot(x, z, t.x, t.z)
        Object.assign(s, {x, z, rot, fit: play.fit(s.type, x, z, rot)})
        game.site(s.type, s.fit, rot)
        this._d.again()
    }
    turn() { const s = this.site; if (s && s.type !== 'wall') { s.turned = true; s.rot = (s.rot + 1) % 4; if (!TOUCH || s.put) this.siteAt(s.x, s.z) } }
    /** `more`: another of the same after it */
    here(more = false) { const s = this.site, {play} = this._d.game; if (!s || TOUCH && !s.put) return; if (play.build(s.type, s.x, s.z, s.rot, more, this._d.game.town.seed)) { if (more) this.siteAt(s.x, s.z); else this.choose(null) } this._d.face().draw() }
    /** a wall, on to where the pointer is */
    private _wallTo(cx: number, cy: number) {
        const p = this.ground(cx, cy), end = this._points.at(-1), s = this.site, {game} = this._d
        if (!s || !p || end && Math.hypot(p.x - end[0], p.z - end[1]) < 1.2) return
        if (!this._points.length) game.site(null)
        this._points.push([p.x, p.z])
        const w = game.play.wall(this._points), n = w.steps.filter(q => q.ok).length
        s.fit = {...s.fit, no: w.no}
        game.line(w.steps)
        this._d.face().hint(`${n} · ${Object.entries(w.cost).map(([r, c]) => `${c} ${r}`).join(', ') || 'free'}`, w.no, cx, cy)
        this._d.again()
    }
    /** a straight one, from where it was begun */
    private _line(cx: number, cy: number) { this._points.length = Math.min(1, this._points.length); this._wallTo(cx, cy) }
    private _wallEnd() {
        const {game} = this._d, p = this._points
        this._drawing = null
        this._points = []
        game.line(null)
        this._d.face().hint(null)
        if (p.length && game.play.buildWall(p)) this.choose(null)
        else if (this.site) this.site.fit.no = null
        this._done()
    }

    // ── presses
    /** the camera leaves this press alone */
    private _yields(e: PointerEvent): boolean {
        if (!this._d.playing() || e.pointerType !== 'touch') return false
        if (e.isPrimary) return this.site?.type === 'wall' || this._onSite(e.clientX, e.clientY) || this.boxing || this._onPicked(e.clientX, e.clientY)
        // a second finger: both are the camera's now
        const f = this._drawing ?? this._finger
        if (f && (this._drawing || this._box || this._finger?.order || this._finger?.drags || this.boxing)) this._d.controls.take(f.id, f.x, f.y) // (_press, after this, gives up what was begun)
        return false
    }
    /** on the building that is being placed: a finger drags it */
    private _onSite(x: number, y: number): boolean {
        const s = this.site
        if (!s?.put || s.type === 'wall') return false
        const f = s.fit, p = this.ground(x, y), h = this._d.field.land.height(f.x, f.z), [ax, ay] = this._screen(f.x, h, f.z), [bx, by] = this._screen(f.x, h + 5, f.z), dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        return !!p && Math.abs(p.x - f.x) < f.wide / 2 + 0.5 && Math.abs(p.z - f.z) < f.deep / 2 + 0.5 || Math.hypot(x - ax - dx * t, y - ay - dy * t) < 40
    }
    private _onPicked(x: number, y: number) { const {play} = this._d.game; return !this.site && play.chosen.some(p => { const [a, b] = this._screen(p.x, this._d.field.land.height(p.x, p.z) + 1, p.z); return Math.hypot(a - x, b - y) < 36 }) }
    /** what was begun is given up: a box, a wall, an order */
    private _drop() {
        clearTimeout(this._held)
        this._box?.el.remove()
        this._box = this._down = this._finger = null
        this._d.game.aim = null
        if (this._drawing) { this._drawing = null; this._points = []; this._d.game.line(null); this._d.face().hint(null) }
    }
    private _press(e: PointerEvent) {
        if (!this._d.playing()) return
        const {canvas} = this._d
        if (e.pointerType !== 'touch') {
            if (e.button === 0 && (e.altKey || this._d.controls.holds(' ')) || e.button === 1) return
            capture(canvas, e.pointerId)
            this._down = {x: e.clientX, y: e.clientY, button: e.button}
            if (e.button === 0 && this.site?.type === 'wall') { if (this._drawing?.open) { this._line(e.clientX, e.clientY); return } this._points = []; this._drawing = {id: e.pointerId, x: e.clientX, y: e.clientY}; this._wallTo(e.clientX, e.clientY) }
            return
        }
        this._count++
        clearTimeout(this._held)
        if (!e.isPrimary) {
            // (two fingers down and up again at once: let go)
            const f = this._finger
            this._two = this._count === 2 && f && performance.now() - f.t < 250 && !f.moved ? {t: performance.now(), moved: false, x: e.clientX, y: e.clientY} : null
            this._drop()
            return
        }
        this._two = null
        const order = !this.site && !this.boxing && this._onPicked(e.clientX, e.clientY)
        const at = this._onSite(e.clientX, e.clientY) ? this.ground(e.clientX, e.clientY) : null
        this._finger = {id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, order, ...at && this.site ? {drags: [this.site.fit.x - at.x, this.site.fit.z - at.z]} : {}}
        if (this.site?.type === 'wall') { capture(canvas, e.pointerId); if (this._drawing?.open) { this._drawing.id = e.pointerId; this._line(e.clientX, e.clientY); return } this._points = []; this._drawing = {id: e.pointerId, x: e.clientX, y: e.clientY}; canvas.setPointerCapture(e.pointerId); return }
        this._held = window.setTimeout(() => {
            const f = this._finger
            if (!f || f.moved || this._count !== 1 || this.boxing) return
            this._finger = null
            navigator.vibrate?.(20)
            if (this.site) { if (!f.drags) this._put(f.x, f.y) } else this.order(f.x, f.y)
        }, HELD)
    }
    private _put(x: number, y: number) { const p = this.ground(x, y); if (p && this.site) { this.site.put = true; this.siteAt(p.x, p.z); this._d.face().draw() } }
    private _move(e: PointerEvent) {
        const d = this._down
        if (this._drawing?.open) { this._line(e.clientX, e.clientY); return }
        if (this._drawing?.id === e.pointerId) { Object.assign(this._drawing, {x: e.clientX, y: e.clientY}); if (this._finger) this._finger.moved ||= Math.hypot(e.clientX - this._finger.x, e.clientY - this._finger.y) > MOVED; if (!this._finger || this._finger.moved) this._wallTo(e.clientX, e.clientY); return }
        if (e.pointerType === 'touch') {
            if (this._two && Math.hypot(e.clientX - this._two.x, e.clientY - this._two.y) > 40 && !e.isPrimary) this._two.moved = true
            const f = this._finger
            if (f?.id !== e.pointerId) return
            if (!f.moved && Math.hypot(e.clientX - f.x, e.clientY - f.y) > 10) { f.moved = true; clearTimeout(this._held); if (this.boxing) this._begin(f.x, f.y) }
            if (!f.moved) return
            if (f.drags) { const p = this.ground(e.clientX, e.clientY); if (p && this.site) this.siteAt(p.x + f.drags[0], p.z + f.drags[1]) } else if (this._box) this._draw(e.clientX, e.clientY)
            else if (f.order) { const p = this.ground(e.clientX, e.clientY); this._d.game.aim = p && {x: p.x, z: p.z}; this._d.again() }
            return
        }
        if (d) {
            // (pressed and drawn: it stays there and looks to where one draws)
            if (d.button === 0 && this.site && this.site.type !== 'wall' && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 22) {
                const a = this.ground(d.x, d.y), b = this.ground(e.clientX, e.clientY)
                if (a && b) { this.site.turned = true; this.site.rot = faceRot(a.x, a.z, b.x, b.z); this.siteAt(a.x, a.z) }
            }
            if (d.button === 0 && !this.site && !this.attacking && Math.hypot(e.clientX - d.x, e.clientY - d.y) > MOVED) { if (!this._box) this._begin(d.x, d.y); this._draw(e.clientX, e.clientY) }
            return
        }
        if (e.target !== this._d.canvas || !this._d.playing() || e.buttons) { if (this._d.game.hover) { this._d.game.hover = null; this._d.again() } return }
        if (this.site) { const p = this.ground(e.clientX, e.clientY); if (p) this.siteAt(p.x, p.z); this._d.canvas.style.cursor = 'crosshair'; return }
        // (over something: it is marked, and the pointer tells what an order would do; not at every move)
        if (performance.now() - this._hovered < 60) return
        this._hovered = performance.now()
        this._over(e.clientX, e.clientY)
    }
    private _over(x: number, y: number) {
        const {game, canvas} = this._d, {play} = game, t = this.what(x, y, false), some = play.chosen.length > 0, foe = !!t && ('person' in t ? t.person.foe : 'house' in t && !!t.house.owner), was = JSON.stringify(game.hover)
        game.hover = !t ? null : 'person' in t ? {x: t.person.x, z: t.person.z, wide: 0.75} : 'source' in t ? {x: t.source.x, z: t.source.z, wide: t.source.wide / 2 + 0.4} : {x: t.house.x, z: t.house.z, wide: t.house.wide + 1, deep: t.house.deep + 1}
        canvas.style.cursor = this.attacking || some && foe ? 'crosshair' : some && t && ('source' in t || 'house' in t && (!t.house.done || t.house.health < 0.995)) ? 'pointer' : ''
        if (was !== JSON.stringify(game.hover)) this._d.again()
    }
    private _up(e: PointerEvent) {
        if (e.pointerType === 'touch') { this._lifted(e); return }
        const d = this._down
        this._down = null
        if (!d || !this._d.playing()) { this._drop(); return }
        const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > MOVED
        if (d.button === 2) { if (moved) return; if (this.site || this.attacking) this.back(); else this.order(e.clientX, e.clientY, e.shiftKey); return }
        if (d.button !== 0) return
        if (this._drawing) { if (moved || this._drawing.open) this._wallEnd(); else this._drawing.open = true; return }
        if (this.site) { const p = this.ground(d.x, d.y); if (p) { this.siteAt(p.x, p.z); this.here(e.shiftKey) } return }
        if (this.attacking) { this.order(e.clientX, e.clientY, e.shiftKey); return }
        if (this._box) { this._end(e.clientX, e.clientY, e.shiftKey); return }
        this.pick(e.clientX, e.clientY, e.shiftKey)
    }
    private _lifted(e: PointerEvent) {
        this._count = Math.max(0, this._count - 1)
        clearTimeout(this._held)
        const two = this._two, f = this._finger
        if (two) { this._two = null; if (!two.moved && performance.now() - two.t < 350 && this._d.playing()) { this.back(); navigator.vibrate?.(10) } return }
        if (f?.id !== e.pointerId || !this._d.playing()) return
        this._finger = null
        this._d.game.aim = null
        if (this._drawing) { if (f.moved || this._drawing.open) this._wallEnd(); else { this._wallTo(f.x, f.y); this._drawing.open = true } return }
        if (f.moved) { if (this._box) { this._end(e.clientX, e.clientY, false); this.boxing = false; this._d.face().draw() } else if (f.order) this.order(e.clientX, e.clientY); return }
        this._tap(e.clientX, e.clientY)
    }
    /** the building whose ground is under a finger, behind the one it touches */
    private _behind(x: number, y: number, not: number) { const p = this.ground(x, y); return p && this._d.game.play.state.houses.find(h => h.id !== not && Math.abs(h.x - p.x) < h.wide / 2 && Math.abs(h.z - p.z) < h.deep / 2) }
    /** a finger, short and not moved */
    private _tap(x: number, y: number) {
        const {game, controls} = this._d, {play} = game
        if (this.site) { const s = this.site; if (s.put) { const [a, b] = this._screen(s.fit.x, this._d.field.land.height(s.fit.x, s.fit.z), s.fit.z); if (Math.hypot(a - x, b - y) < 34) return } this._put(x, y); return }
        if (this.attacking) { this.order(x, y); return }
        const twice = performance.now() - this._tapped.t < 320 && Math.hypot(x - this._tapped.x, y - this._tapped.y) < 30, t = this.what(x, y, false), s = play.state
        this._tapped = {t: twice ? 0 : performance.now(), x, y}
        const mine = !!t && ('person' in t && !t.person.foe || 'house' in t && !t.house.owner)
        if (twice && !mine && !play.chosen.length) { const p = this.ground(x, y); if (p) controls.flyTo({x: p.x, z: p.z}); return }
        // (something for those picked to do)
        if (!twice && play.chosen.length && t && ('source' in t || !mine || 'house' in t && (!t.house.done || t.house.health < 0.995 || t.house.type === 'farm'))) { this.order(x, y); return }
        // (open ground: they go there; the X, or two fingers, let them go)
        if (!t && play.chosen.length) { this.order(x, y); return }
        // (a house in the way, of what is behind it: a field for those picked, or the second time one taps it)
        if (!twice && t && 'house' in t && (play.chosen.length || s.pickedHouse === t.house.id)) {
            const b = this._behind(x, y, t.house.id)
            if (b && play.chosen.some(q => q.kind === 'villager') && (b.type === 'farm' || !b.done)) { if (play.help(b.id)) { game.flash(b.x, b.z, '#ffd24a'); this._done(); return } }
            if (b && !play.chosen.length) { play.pickHouse(b.id); this._done(); return }
        }
        // (those picked again: let go; of several, that one)
        if (!twice && t && ('person' in t && s.picked.includes(t.person.id))) { this._last = {id: t.person.id, t: performance.now()}; play.pick(s.picked.filter(q => q !== t.person.id)); this._done(); return }
        if (!twice && t && 'house' in t && s.pickedHouse === t.house.id) { this._last = {id: t.house.id, t: performance.now()}; play.pick([]); this._done(); return }
        this.pick(x, y)
    }

    /** a step back: what is about to be built or attacked, the box, then whom one has picked; whether there was anything */
    back(): boolean {
        const {play} = this._d.game, s = play.state
        if (this.site || this.attacking) { this._drop(); this.choose(null) } else if (this.boxing) this.boxing = false
        else if (s.picked.length || s.pickedHouse !== null || s.looked) play.pick([])
        else return false
        this._done()
        return true
    }
    /** those picked, in the middle of the picture */
    centre() {
        const {game: {play}, controls} = this._d, s = play.state, all: {x: number, z: number}[] = play.chosen.length ? play.chosen : s.houses.filter(h => s.pickedHouses.includes(h.id))
        if (all.length) controls.flyTo({x: all.reduce((a, p) => a + p.x, 0) / all.length, z: all.reduce((a, p) => a + p.z, 0) / all.length})
    }

    /** a group picked again: `more` to those picked; twice at once: looked at too */
    private _group(n: number, more: boolean) {
        const {game: {play}, sounds} = this._d, s = play.state, g = this._groups.get(n), people = (g?.people ?? []).filter(id => s.people.some(p => p.id === id)), houses = (g?.houses ?? []).filter(id => s.houses.some(h => h.id === id))
        if (people.length) play.pick(more ? [...new Set([...s.picked, ...people])] : people)
        else if (houses.length) play.pickHouse(houses[0], houses)
        else return
        if (this._lastGroup.n === n && performance.now() - this._lastGroup.t < 400) this.centre()
        this._lastGroup = {n, t: performance.now()}
        sounds.play('picking-sound')
    }
    /** a key; whether it meant something in the game (else it is the camera's, or the page's) */
    private _typed(e: KeyboardEvent): boolean {
        const {play} = this._d.game, s = play.state, k = e.key.toLowerCase(), n = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)?.[1]
        if (n && !e.altKey) {
            if (e.ctrlKey || e.metaKey) { this._groups.set(Number(n), {people: [...s.picked], houses: [...s.pickedHouses]}); play.tell(`Group ${n} set`) } else this._group(Number(n), e.shiftKey)
            this._done()
            return true
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return false
        if (k === 'r' && this.site) { this.turn(); return true }
        if (k === 'escape' && (this.site || this.attacking)) { this.back(); return true }
        return this._d.face().key(k)
    }
}
