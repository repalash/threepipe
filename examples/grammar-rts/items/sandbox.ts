import {type ICamera, Mesh, Object3D, Ray, SphereGeometry, type ThreeViewer, TorusGeometry, UnlitMaterial, Vector3} from 'threepipe'
import type {MapControls} from '../board/map-controls.js'
import type {Field} from '../field/field.js'
import type {Stroke, Tool} from '../field/state.js'
import {Edit, type Thing} from '../play/edit.js'
import type {Gives} from '../play/made.js'
import {BUILT, ITEM_OF, type Kind} from '../play/match.js'
import type {BuildingType} from '../sim/defs.js'
import {icon} from '../ui/icons.js'
import type {Game} from './game.js'
import type {Table} from './table.js'

// The sandbox: time stands, and all there is can be taken in hand. What one points at is picked up and set down elsewhere; a ring
// lies about it, with a knob on it to turn it by; over it are the few things to do with it, beside it what it is like. Below lies
// all that can be added, and the ground's brushes. Every step can be taken back. "Play on" and the game goes on from there.

type Tab = 'build' | 'nature' | 'people' | 'ground' | 'sky'
const TABS: [Tab, string, string][] = [['build', 'Buildings', 'house'], ['nature', 'Nature', 'wood'], ['people', 'People', 'pop'], ['ground', 'Ground', 'compass'], ['sky', 'Time and stores', 'clock']]
const PEOPLE: [Kind, string][] = [['villager', 'folk'], ['scout', 'pathfinder'], ['axe-fighter', 'hewer'], ['spear-fighter', 'pikeward'], ['archer', 'yewbow'], ['rider', 'outrider'], ['battering-ram', 'gatebreaker'], ['stone-thrower', 'stonecaster']]
const GROUND: [Tool, string][] = [['raise', 'Raise'], ['dig', 'Dig'], ['terrace', 'Terrace'], ['stream', 'Stream'], ['road', 'Road'], ['path', 'Path'], ['sand', 'Sand'], ['grass', 'Grass'], ['sow', 'Wheat'], ['cut', 'Reap']]
const title = (id: string) => id.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())
const make = (tag: string, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const sign = (k: string) => { const s = make('i', 's-sign'); s.innerHTML = icon(k); return s }
type Adds = {type: BuildingType} | {kind: Kind} | {grows: Gives, look?: string}

export interface Desk {viewer: ThreeViewer, canvas: HTMLCanvasElement, camera: ICamera, controls: MapControls, game: Game, field: Field, table: Table, /** the hour and the season, to look at and to set */ time: {get(): [number, number], set(hour: number, season: number): void}, /** its panels go here */ over: HTMLElement, /** opened or left */ turned(on: boolean): void}

export class Sandbox {
    on = false
    private _edit!: Edit
    private _picked: number | null = null
    private _tab: Tab = 'build'
    private _adds: Adds | null = null
    private _tool: Tool | null = null
    private _wide = 4
    private _owner = 0
    private _turn = 0
    private _root = make('div', 's-box')
    private _tips = make('div', 's-tips')
    private _card = make('div', 's-card')
    private _said = make('div', 's-said')
    private _marks = new Object3D()
    private _press: {id: number, x: number, y: number, moved: boolean, what: 'thing' | 'turn' | 'ground' | 'none'} | null = null
    private _line: number[] = []
    private _saidAt = 0
    private _order: {ground: boolean}[] = []

    constructor(private _d: Desk) {
        this._root.hidden = true
        _d.over.append(this._root)
        const yellow = new UnlitMaterial({color: '#ffd94a'}) as any
        this._marks.add(new Mesh(new TorusGeometry(1, 0.045, 6, 64).rotateX(Math.PI / 2), yellow), new Mesh(new SphereGeometry(0.42, 20, 14), new UnlitMaterial({color: '#e4632d'}) as any))
        for (const m of this._marks.children) { m.castShadow = false; m.userData.__keepShadowDef = true; m.userData.userSelectable = false }
        this._marks.visible = false
        _d.game.root.add(this._marks)
        const c = _d.canvas
        c.addEventListener('pointerdown', e => this._down(e), true)
        c.addEventListener('pointermove', e => this._move(e))
        c.addEventListener('pointerup', e => this._up(e))
        c.addEventListener('pointercancel', () => this._drop())
        addEventListener('keydown', e => { if (!this.on || (e.target as HTMLElement).matches('input, textarea, select')) return; const k = e.key.toLowerCase(); if (k === 'escape') { if (this._adds || this._tool) { this._adds = this._tool = null; this._hand(null) } else if (this._picked !== null) this._pick(null); else this.leave() } else if (k === 'z' && (e.metaKey || e.ctrlKey)) this._undo(); else if ((k === 'delete' || k === 'backspace') && this._picked !== null) this._remove(); else if (k === 'd' && this._picked !== null) this._copy(); else if (k === 'r') this._quarter(); else return; e.preventDefault(); e.stopImmediatePropagation(); this._draw() }, true)
    }

    enter() {
        if (this.on) return
        this.on = true
        this._edit = new Edit(this._d.game.play, this._d.game.nature)
        this._order = []
        this._d.game.play.pick([])
        this._d.game.paused = true
        this._d.game.reveal(true)
        this._root.hidden = false
        this._d.turned(true)
        this._draw()
    }
    leave() {
        if (!this.on) return
        this._hand(null)
        this._pick(null)
        this.on = false
        this._adds = this._tool = null
        this._root.hidden = true
        this._d.game.paused = false
        this._d.game.reveal(false)
        this._d.turned(false)
    }

    // ── what the pointer is on
    private _ray(e: {clientX: number, clientY: number}): Ray {
        const r = this._d.canvas.getBoundingClientRect(), from = this._d.camera.getWorldPosition(new Vector3())
        return new Ray(from, new Vector3((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2, 0.5).unproject(this._d.camera as any).sub(from).normalize())
    }
    private _under(e: {clientX: number, clientY: number}) { const r = this._d.canvas.getBoundingClientRect(); return this._d.field.under((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2) }
    private _high(x: number, z: number) { return this._d.field.land.height(x, z) }
    /** a place of the land on the page */
    private _dot(x: number, y: number, z: number): [number, number] { const r = this._d.canvas.getBoundingClientRect(), v = new Vector3(x, y, z).project(this._d.camera as any); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }
    /** the thing there: what the ray meets first; a person or something small also from a little beside it */
    private _at(e: {clientX: number, clientY: number}): number | null {
        const ray = this._ray(e), s = this._d.game.play.state, hit = this._d.game.hit(ray), away = (x: number, up: number, z: number) => ray.origin.distanceTo(new Vector3(x, this._high(x, z) + up, z))
        const off = (x: number, z: number, up: number) => { const [ax, ay] = this._dot(x, this._high(x, z), z), [bx, by] = this._dot(x, this._high(x, z) + up, z), dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((e.clientX - ax) * dx + (e.clientY - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(e.clientX - ax - dx * t, e.clientY - ay - dy * t) }
        const near = [...[...s.people, ...s.foes].map(p => ({id: p.id, off: off(p.x, p.z, 1.7), far: away(p.x, 1, p.z), reach: 20})), ...s.sources.filter(o => o.left > 0).map(o => ({id: o.id, off: off(o.x, o.z, o.kind === 'tree' ? 6 : 1), far: away(o.x, 1, o.z), reach: o.kind === 'tree' ? 26 : 30}))]
            .filter(o => o.off < o.reach && o.far < (hit?.far ?? Infinity) + 0.5).sort((a, b) => a.off - b.off)[0]
        return near && (!hit || near.off < 10) ? near.id : hit?.house.id ?? near?.id ?? null
    }
    /** where a thing is, how far round it reaches, how high it is */
    private _place(id: number): {x: number, z: number, wide: number, up: number, turn: number, t: Thing} | null {
        const t = this._edit.thing(id), h = this._d.field.land.like.size / 2
        if (!t) return null
        if (t.sort === 'building') return {x: t.it.x - h, z: t.it.z - h, wide: Math.hypot(t.it.w, t.it.h) + 0.6, up: t.it.type === 'wall' || t.it.type === 'farm' ? 2.5 : 9, turn: (this._edit.first(t.it)?.place[2] ?? -t.it.rot * Math.PI / 2) + Math.PI, t}
        if (t.sort === 'person') return {x: t.it.x - h, z: t.it.z - h, wide: 1.1, up: 2.3, turn: t.it.angle, t}
        const g = t.as
        return {x: g.x, z: g.z, wide: {tree: 1.7, berry: 1.4, stone: 2.2, ore: 2, deer: 1.3}[g.kind], up: g.kind === 'tree' ? 8 * g.size : 2.2, turn: g.turn, t}
    }

    // ── the pointer
    private _down(e: PointerEvent) {
        if (!this.on || !e.isPrimary || e.button || e.ctrlKey) return
        const take = (what: 'thing' | 'turn' | 'ground') => { this._press = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, what}; this._d.controls.on = false; this._d.canvas.setPointerCapture(e.pointerId); e.stopImmediatePropagation() }
        if (this._tool) { const p = this._under(e); if (p) { take('ground'); this._line = [p.x, p.z]; this._paint(p.x, p.z) } return }
        if (this._adds) { this._press = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, what: 'none'}; return }
        // the knob on the ring, then the thing in it, then anything else
        const at = this._picked === null ? null : this._place(this._picked)
        if (at) { const knob = this._knob(at), [kx, ky] = this._dot(knob.x, knob.y, knob.z); if (Math.hypot(e.clientX - kx, e.clientY - ky) < 24) { take('turn'); this._was = this._angle(at); return } }
        const id = this._at(e)
        if (id === null) { this._press = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, what: 'none'}; return }
        take('thing')
        if (id !== this._picked) this._pick(id)
    }
    private _move(e: PointerEvent) {
        if (!this.on) return
        const p = this._press
        if (!p) { if (this._adds && e.pointerType === 'mouse') this._hover(e); return }
        if (p.id !== e.pointerId) return
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.moved = true
        if (!p.moved || p.what === 'none') return
        const g = this._under(e)
        if (!g) return
        if (p.what === 'ground') { this._line.push(g.x, g.z); this._paint(g.x, g.z); return }
        const at = this._place(this._picked!)
        if (!at) return
        if (p.what === 'turn') { this._spin(at, Math.atan2(g.x - at.x, g.z - at.z)); return }
        // in the hand: a building hangs over its squares, anything small goes along the ground
        if (at.t.sort === 'building') { const b = at.t.it, first = this._edit.first(b), f = first ? this._edit.firstFit(b, first.key, g.x, g.z, first.place[2] ?? 0) : this._edit.fit(b.type, g.x, g.z, b.rot, b.owner, b); this._d.game.site(b.type, f, first ? Math.round((first.place[2] ?? 0) / (-Math.PI / 2)) : b.rot); this._goes = [g.x, g.z]; this._marks.visible = false } else { this._goes = [g.x, g.z]; this._ring(g.x, g.z, at.wide, at.turn) }
    }
    private _goes: [number, number] | null = null
    private _up(e: PointerEvent) {
        if (!this.on) return
        const p = this._press
        if (!p || p.id !== e.pointerId) return
        const g = this._under(e)
        if (p.what === 'none') { this._press = null; if (!p.moved && g) { if (this._adds) this._add(g.x, g.z); else this._pick(null) } return }
        if (p.what === 'ground') this._painted()
        else if (p.what === 'turn' && this._was) this._step(() => this._edit.changed(this._was!))
        else if (p.what === 'thing' && p.moved && this._goes && this._picked !== null) this._did(this._edit.move(this._picked, ...this._goes))
        this._drop()
    }
    private _drop() { this._press = this._was = null; this._goes = null; this._line = []; this._d.controls.on = true; if (!this._adds) this._hand(null); this._draw() }
    /** whether a click here is the sandbox's (the game's own orders wait) */
    get takes() { return this.on }

    // ── doing
    private _did(r: number | string) { if (typeof r === 'string') this._say(r.replace(/^./, c => c.toUpperCase())); else { this._order.push({ground: false}); this._pick(r) } this._stirred() }
    private _stirred() { this._d.viewer.renderManager.resetShadows(); this._d.viewer.setDirty() }
    private _undo() { const o = this._order.pop(); if (!o) return; if (o.ground) { this._d.field.back(); this._d.game.ground() } else this._edit.undo(); if (this._picked !== null && !this._edit.thing(this._picked)) this._picked = null; this._stirred(); this._draw() }
    private _remove() { if (this._picked === null) return; this._edit.remove(this._picked); this._order.push({ground: false}); this._pick(null); this._stirred() }
    private _copy() { if (this._picked !== null) this._did(this._edit.copy(this._picked)) }
    private _was: (() => void) | null = null
    /** back to how it is turned now (a building's turns are steps of their own) */
    private _angle({t}: NonNullable<ReturnType<Sandbox['_place']>>): (() => void) | null {
        if (t.sort === 'building') return null
        if (t.sort === 'person') { const u = t.it, was = u.angle; return () => { u.angle = was } }
        if (t.part < 0) return null
        const g = t.as, was = g.turn
        return () => { g.turn = was; this._d.game.nature.again() }
    }
    /** the thing turned to look that way; a building by quarters */
    private _spin(at: NonNullable<ReturnType<Sandbox['_place']>>, a: number) {
        if (at.t.sort === 'building') { const rot = (Math.round(-(a - Math.PI) / (Math.PI / 2)) % 4 + 4) % 4; if (Math.abs(Math.sin((rot * -Math.PI / 2 + Math.PI - at.turn) / 2)) > 0.1) this._did(this._edit.move(at.t.it.id, at.x, at.z, rot)) } else if (at.t.sort === 'person') { at.t.it.angle = a; this._d.game.play.step(0) } else if (at.t.part < 0) this._did(this._edit.move(at.t.it.id, at.x, at.z, a)); else { at.t.as.turn = a; this._d.game.nature.again() }
        this._stirred()
    }
    private _quarter() { if (this._adds) { this._turn = (this._turn + 1) % 4; return } const at = this._picked === null ? null : this._place(this._picked); if (!at) return; const was = this._angle(at); this._spin(at, at.turn - Math.PI / 2); if (was) { this._edit.changed(was); this._order.push({ground: false}) } }
    private _hand(type: BuildingType | null, x = 0, z = 0) { if (type) this._d.game.site(type, this._edit.fit(type, x, z, this._turn, this._owner), this._turn); else this._d.game.site(null) }
    private _hover(e: PointerEvent) { const g = this._under(e); if (!g || !this._adds) return; if ('type' in this._adds) this._hand(this._adds.type, g.x, g.z); else this._ring(g.x, g.z, 1.2, 0) }
    private _add(x: number, z: number) {
        const a = this._adds!
        if ('type' in a) this._did(this._edit.build(a.type, x, z, this._turn, this._owner))
        else if ('kind' in a) this._did(this._edit.person(a.kind, x, z, this._owner))
        else this._did(this._d.game.nature.grow(this._edit, a.grows, x, z, a.look))
        this._draw()
    }
    private _paint(x: number, z: number) { const t = this._tool!; if (t !== 'stream' && t !== 'terrace') this._d.field.paint(t, this._wide, x, z); this._d.viewer.setDirty() }
    private _painted() {
        const t = this._tool!, l = this._line, s: Stroke = {tool: t, wide: this._wide, at: t === 'terrace' ? [l[0], l[1], l[l.length - 2], l[l.length - 1]] : l}
        if (t === 'stream' || t === 'terrace') { if (!this._d.field.stroke(s)) { this._say(t === 'stream' ? 'A stream needs a longer line.' : 'Draw a longer line for a terrace.'); return } } else this._d.field.lift()
        this._order.push({ground: true})
        this._d.game.ground()
    }

    // ── what is seen
    private _knob(at: {x: number, z: number, wide: number, turn: number}) { const x = at.x + Math.sin(at.turn) * at.wide, z = at.z + Math.cos(at.turn) * at.wide; return {x, y: this._high(x, z) + 0.45, z} }
    private _ring(x: number, z: number, wide: number, turn: number) {
        const [ring, knob] = this._marks.children, y = this._high(x, z), k = this._knob({x, z, wide, turn})
        this._marks.visible = true
        ring.position.set(x, y + 0.16, z)
        // (as thin for a hall as for a person)
        if (wide !== this._ringed) { this._ringed = wide; const m = ring as Mesh; m.geometry.dispose(); m.geometry = new TorusGeometry(wide, 0.05 + wide * 0.006, 6, 96).rotateX(Math.PI / 2) as any }
        knob.position.set(k.x, k.y, k.z)
        this._d.viewer.setDirty()
    }
    private _ringed = 0
    private _pick(id: number | null) { this._picked = id; this._draw() }
    private _say(text: string) { this._said.textContent = text; this._said.hidden = false; this._saidAt = performance.now() }
    /** each frame: the ring and the words stay with the thing */
    step() {
        if (!this.on) return
        if (performance.now() - this._saidAt > 6000) this._said.hidden = true
        const at = this._picked === null || this._adds || this._tool ? null : this._place(this._picked)
        if (!this._goes && !this._adds) { if (at) this._ring(at.x, at.z, at.wide, at.turn); else this._marks.visible = false }
        this._tips.hidden = !at || !!this._goes
        if (at) { const [x, y] = this._dot(at.x, this._high(at.x, at.z) + at.up, at.z), r = this._root.getBoundingClientRect(); this._tips.style.transform = `translate(${Math.round(Math.min(r.width - 110, Math.max(110, x - r.left)))}px, ${Math.round(Math.max(120, y - r.top))}px) translate(-50%, -100%)` }
    }
    /** `name`: its picture (then the words are its tip), or none (then the words) */
    private _button(name: string, text: string, f: () => void, on = false, tip = text) { const b = make('button', 's-button', name ? sign(name) : text) as HTMLButtonElement; b.type = 'button'; b.title = tip; b.setAttribute('aria-label', text); b.setAttribute('aria-pressed', String(on)); b.onclick = () => { f(); this._draw() }; return b }
    private _slide(label: string, v: number, lo: number, hi: number, by: number, f: (v: number) => void, say = (n: number) => String(+n.toFixed(2))) {
        const i = make('input') as HTMLInputElement, o = make('output', '', say(v))
        Object.assign(i, {type: 'range', min: String(lo), max: String(hi), step: String(by), value: String(v)})
        i.oninput = () => { o.textContent = say(+i.value) }
        i.onchange = () => { f(+i.value); this._stirred() }
        return make('label', 's-slide', make('span', '', label), i, o)
    }
    private _choose<T extends string | number>(label: string, now: T, all: [T, string][], f: (v: T) => void) { return make('div', 's-choose', make('span', '', label), make('div', '', ...all.map(([v, n]) => { const b = make('button', '', n) as HTMLButtonElement; b.type = 'button'; b.setAttribute('aria-pressed', String(v === now)); b.onclick = () => { f(v); this._stirred(); this._draw() }; return b }))) }
    private _step(f: () => void) { f(); this._order.push({ground: false}) }

    private _draw() {
        if (!this.on) return
        const d = this._d, play = d.game.play, sides: [number, string][] = [[0, 'Yours'], ...play.state.rivals.map(r => [r.id, r.name] as [number, string])]
        const undo = this._button('back', 'Take back', () => this._undo()) as HTMLButtonElement
        undo.disabled = !this._order.length
        const top = make('div', 's-top', make('b', '', 'Sandbox'), undo, this._button('play', 'Play on', () => this.leave()))
        // over the thing: what to do with it
        const at = this._picked === null ? null : this._place(this._picked), side = make('div', 's-side')
        this._tips.replaceChildren()
        if (at && !this._adds && !this._tool) {
            const t = at.t, id = this._picked!, name = t.sort === 'building' ? title(ITEM_OF[t.it.type]) : t.sort === 'person' ? title(play.kindOf(t.it.type)) : {tree: 'Tree', berry: 'Berry bush', stone: 'Stone', ore: 'Ore', deer: 'Deer'}[t.it.type as Gives]
            this._tips.append(make('div', 's-row', this._button('box', 'Copy', () => this._copy(), false, 'Another one like it (D)'), ...t.sort === 'building' && !this._edit.first(t.it) ? [this._button('reseed', 'Other', () => this._step(() => this._edit.another(id)), false, 'Another one of its kind')] : [], this._button('delete', 'Remove', () => this._remove(), false, 'Take it away (Delete)')))
            // beside it: what it is like
            const first = t.sort === 'building' && !!this._edit.first(t.it), own = t.sort === 'nature' ? null : t.it, looks = t.sort === 'building' ? {...play.world.grammarParams(t.it)} : {}
            this._card.replaceChildren(make('h3', '', name),
                ...own && !first && sides.length > 1 ? [this._choose('Whose', own.owner, sides, v => this._step(() => this._edit.whose(id, v)))] : [],
                ...t.sort === 'building' && !first ? [
                    this._choose('Age', Math.round(looks.Age), [[0, 'Timber'], [1, 'Tile'], [2, 'Glass'], [3, 'Tower']], v => this._step(() => this._edit.look(id, 'Age', v))),
                    this._choose('People', Math.round(looks.Culture), [[0, 'Lowland'], [1, 'Northern'], [2, 'Southern']], v => this._step(() => this._edit.look(id, 'Culture', v))),
                    ...'Level' in looks && !['wall', 'gate', 'farm'].includes(t.it.type) ? [this._slide('Built up', looks.Level, 0, 3, 1, v => this._step(() => this._edit.look(id, 'Level', v)))] : [],
                    this._slide('Wealth', looks.Wealth ?? 0.25, 0, 1, 0.05, v => this._step(() => this._edit.look(id, 'Wealth', v)), n => Math.round(n * 100) + '%')] : [],
                ...own ? [this._slide('Health', own.hp / (own.kind === 'building' ? own.maxHp : play.world.maxHp(own)), 0.05, 1, 0.05, v => this._step(() => this._edit.health(id, v)), n => Math.round(n * 100) + '%')] : [],
                ...t.sort === 'nature' && t.part >= 0 ? [this._slide('Size', t.as.size, 0.3, 2.2, 0.05, v => { const was = d.game.nature.of(t.part).size; d.game.nature.sized(t.part, v); this._step(() => this._edit.changed(() => d.game.nature.sized(t.part, was))) })] : [])
            side.append(this._card)
        }
        // below: what can be added
        const add = (a: Adds, name: string, text: string) => { const same = JSON.stringify(a) === JSON.stringify(this._adds); return this._button(name, text, () => { this._tool = null; this._picked = null; this._adds = same ? null : a; if (same || !('type' in a)) this._hand(null) }, same) }
        const whose = sides.length > 1 ? [this._choose('For', this._owner, sides, v => { this._owner = v })] : [], [hour, season] = d.time.get(), s = play.state.stock
        const body: Record<Tab, () => Node[]> = {
            build: () => [...whose, ...BUILT.map(t => add({type: t}, t, title(ITEM_OF[t])))],
            nature: () => [...d.game.nature.species().map(id => add({grows: 'tree', look: id}, '', title(id.replace(/-tree$/, '')))), add({grows: 'berry'}, '', 'Berries'), add({grows: 'stone'}, '', 'Stone'), add({grows: 'ore'}, '', 'Ore'), add({grows: 'deer'}, '', 'Deer')],
            people: () => [...whose, ...PEOPLE.map(([k, i]) => add({kind: k}, i, title(k)))],
            ground: () => [...GROUND.map(([t, n]) => this._button('', n, () => { this._hand(null); this._adds = this._picked = null; this._tool = this._tool === t ? null : t }, this._tool === t)), this._slide('Width', this._wide, 1, 12, 0.5, v => { this._wide = v }, n => n + ' m')],
            sky: () => [this._slide('Hour', hour, 0, 24, 0.25, v => d.time.set(v, d.time.get()[1]), n => `${Math.floor(n)}:${String(Math.round(n % 1 * 60)).padStart(2, '0')}`), this._slide('Season', season, 0, 4, 0.05, v => d.time.set(d.time.get()[0], v), n => ['Spring', 'Summer', 'Autumn', 'Winter'][Math.floor(n) % 4]),
                ...(['food', 'wood', 'stone', 'ore'] as const).map(k => this._slide(title(k), s[k], 0, 5000, 50, v => this._step(() => this._edit.stock(k, v))))],
        }
        const tabs = make('div', 's-tabs', ...TABS.map(([k, n, i]) => this._button(i, n, () => { this._tab = k; this._adds = this._tool = null; this._hand(null) }, this._tab === k)))
        this._root.replaceChildren(top, side, this._tips, this._said, make('div', 's-foot', tabs, make('div', 's-list', ...body[this._tab]())))
    }
}
