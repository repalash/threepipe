import {across, isBridge, spanAt, THINGS} from '../things/things.js'
import {Box3, type ICamera, Mesh, Object3D, type PerspectiveCamera, Ray, SphereGeometry, type ThreeViewer, TorusGeometry, UnlitMaterial, Vector3} from 'threepipe'
import type {MapControls} from '../board/map-controls.js'
import type {Field} from '../field/field.js'
import type {Brush, Stroke, Tool} from '../field/state.js'
import {Edit, type Thing} from '../play/edit.js'
import type {Gives} from '../play/made.js'
import {BUILT, ITEM_OF, type Kind} from '../play/match.js'
import type {BuildingType} from '../sim/defs.js'
import {icon} from '../ui/icons.js'
import {BrushMark} from './brush.js'
import type {Game} from './game.js'
import {capture} from './hands.js'
import {Shaper, SHAPINGS} from './shaper.js'
import type {Shaping} from '../field/sculpt.js'
import {children} from './keep-dom.js'
import {WORN} from '../field/wear.js'
import type {Table} from './table.js'
import {Handles} from './handles.js'
import {NAMED} from './between.js'
import {onLand} from './gardens.js'
import {GARDEN} from '../things/garden.js'
import {homeSize, homeTable, HOUSE, isHome, isTown, type Lot, lookOf, lotOf, NOT, PLOT, pulled, townsWith} from './own-home.js'
import {LONGEST, nameFor, townsOf} from './town-names.js'
import {LiveHome} from './live-home.js'
import {layoutNow, type Piece} from './plot.js'
import {plotLike} from './preview.js'

// The sandbox: time stands, and all there is can be taken in hand. What one points at is picked up and set down elsewhere; a ring
// lies about it, with a knob on it to turn it by; over it are the few things to do with it, beside it what it is like. Below lies
// all that can be added, and the ground's brushes. Every step can be taken back. "Play on" and the game goes on from there.

type Tab = 'build' | 'things' | 'nature' | 'people' | 'ground' | 'sky'
const TABS: [Tab, string, string][] = [['build', 'Buildings', 'house'], ['things', 'Things', 'things'], ['nature', 'Nature', 'wood'], ['people', 'People', 'pop'], ['ground', 'Ground', 'compass'], ['sky', 'Time', 'clock']]
const PEOPLE: Kind[] = ['villager', 'scout', 'axe-fighter', 'spear-fighter', 'archer', 'rider', 'battering-ram', 'stone-thrower']
/** the ground's brushes, and the colour of what each brings */
type BrushTool = Exclude<Tool, 'rock' | 'shape'>
const GROUND: [BrushTool, string][][] = [[['terrace', 'Terrace']], [['pond', 'Pond'], ['stream', 'Stream']], [['grass', 'Grass'], ['sand', 'Sand'], ['path', 'Path'], ['road', 'Road']], [['wear', 'Tread'], ['ruts', 'Ruts'], ['wipe', 'Wipe']], [['sow', 'Wheat'], ['cut', 'Reap']]]
/** each brush drawn: what the ground is like after it */
const DRAWING: Record<BrushTool | Shaping, string> = {
    raise: '<path d="M2 25c6 0 8-13 14-13s8 13 14 13v5H2z" fill="#6fae3f"/><path d="M16 9V2m-3.5 3.5L16 2l3.5 3.5" class="l"/>',
    dig: '<path d="M2 15h6c3 0 4 10 8 10s5-10 8-10h6v15H2z" fill="#a9713f"/><path d="M2 15h6l1.500 2.500H2zM30 15h-6l-1.500 2.500H30z" fill="#6fae3f"/><path d="M16 3v12m-3.500-3.500L16 15l3.500-3.500" class="l"/>',
    terrace: '<path d="M2 30V22h9v-7h9V8h10v22z" fill="#a9713f"/><path d="M2 20h9v3H2zM11 13h9v3h-9zM20 6h10v3H20z" fill="#6fae3f"/>',
    lower: '<path d="M2 15h6c3 0 4 10 8 10s5-10 8-10h6v15H2z" fill="#a9713f"/><path d="M2 15h6l1.500 2.500H2zM30 15h-6l-1.500 2.500H30z" fill="#6fae3f"/><path d="M16 3v12m-3.500-3.500L16 15l3.500-3.500" class="l"/>',
    push: '<path d="M2 24c5 0 7-1 10-7s8-6 9 0 2 7 9 7v6H2z" fill="#6fae3f"/><path d="M5 9h16m-4.500-4L21 9l-4.500 4" class="l"/>',
    smooth: '<path d="M2 22c6-7 9-7 14-3s9 3 14-1v12H2z" fill="#6fae3f"/><path d="M5 11c4-4 7-4 11-1s7 3 11-1" class="l"/>',
    flatten: '<path d="M2 18h28v12H2z" fill="#6fae3f"/><path d="M6 13h20M16 2v7m-3-3l3 3 3-3" class="l"/>',
    cliff: '<path d="M2 25h9V9h19v21H2z" fill="#b8a58c"/><path d="M11 14h19M11 20h19M18 9v5M24 14v6M16 20v10" stroke="#8d7b64" stroke-width="1.200" fill="none"/><path d="M10 7h20v4H10z" fill="#6fae3f"/>',
    roughen: '<path d="M2 24l4-7 4 5 5-9 5 8 4-5 6 8v6H2z" fill="#6fae3f"/><path d="M5 8l3-3 4 4 4-5 4 5 4-4 3 3" class="l"/>',
    pond: '<path d="M2 12h28v18H2z" fill="#6fae3f"/><ellipse cx="16" cy="20.500" rx="11" ry="6.500" fill="#e9d3a0"/><ellipse cx="16" cy="20.500" rx="9" ry="5" fill="#38a9dc"/><path d="M11 20c1.500-1 3-1 4.500 0s3 1 4.500 0" class="w"/>',
    stream: '<path d="M2 4h28v26H2z" fill="#6fae3f"/><path d="M20 4c-9 6 7 9-1 15-4 3-9 5-9 11h9c0-4 5-5 8-9 5-8-9-9 1-17z" fill="#38a9dc"/><path d="M20 9c-1 3 4 5 3 9M17 23c-2 2-3 3-3 5" class="w"/>',
    road: '<path d="M2 4h28v26H2z" fill="#6fae3f"/><path d="M12 4h8l5 26H7z" fill="#8f8a80"/><path d="M12.500 5h3v5h-3.600zM17 5h2.600l.8 5H17zM11.200 11.500h5.600v6H10zM18.300 11.500h2.500l1.100 6h-3.600zM9.700 19h4l-.3 9H8zM15.200 19h7l1.700 9h-9z" fill="#dcd8ce"/>',
    path: '<path d="M2 4h28v26H2z" fill="#6fae3f"/><path d="M19 4c3 7-9 8-7 15 1 4-2 7-4 11h9c1-4 4-6 3-11-1-6 8-8 5-15z" fill="#b98a55"/>',
    sand: '<path d="M2 4h28v26H2z" fill="#6fae3f"/><path d="M6 11c5-5 9 0 14-2s8 4 7 9 1 9-6 9-8-1-13-1-6-10-2-15z" fill="#f0d592"/><path d="M10 15c2-1 4-1 6 0M15 21c2-1 5-1 7 0M9 21h.01M21 14h.01" stroke="#c9a55a" stroke-width="1.600" stroke-linecap="round" fill="none"/>',
    grass: '<path d="M2 23h28v7H2z" fill="#6fae3f"/><path d="M6 24c0-6-1-9-3-12 5 2 6 7 6 12zM13 24c-1-8 0-13 3-19 2 7 2 13 0 19zM22 24c0-6 2-10 6-13-1 5-2 9-2 13z" fill="#4f9430"/>',
    sow: '<path d="M2 25h28v5H2z" fill="#a9713f"/><path d="M8 26V13M16 26V9M24 26V13" stroke="#c99a22" stroke-width="1.800" fill="none"/><path d="M8 5l2.600 4.500L8 16 5.400 9.500zM16 2l2.800 5L16 14l-2.800-7zM24 5l2.600 4.500L24 16l-2.600-6.500z" fill="#f2c230"/>',
    wear: '<path d="M2 4h28v26H2z" fill="#6fae3f"/><path d="M18 4c4 8-9 9-7 16 1 4-1 7-3 10h9c1-4 3-6 2-10-2-7 7-9 5-16z" fill="#9fae4c"/><g fill="#8a5f38"><ellipse cx="18.500" cy="9" rx="2" ry="3.200" transform="rotate(18 18.500 9)"/><ellipse cx="13" cy="16.500" rx="2" ry="3.200" transform="rotate(14 13 16.500)"/><ellipse cx="16.500" cy="24" rx="2" ry="3.200" transform="rotate(-4 16.500 24)"/></g>',
    ruts: '<path d="M2 4h28v26H2z" fill="#a9713f"/><path d="M12 4c2 9-5 14-4 26M22 4c2 9-5 14-4 26" stroke="#6b4426" stroke-width="3.400" fill="none"/><path d="M14.300 4c2 9-5 14-4 26M24.300 4c2 9-5 14-4 26" stroke="#d3a26c" stroke-width="1" fill="none"/>',
    wipe: '<path d="M2 4h28v26H2z" fill="#a9713f"/><path d="M2 4h17c-5 6 4 13-3 26H2z" fill="#6fae3f"/><path d="M29 7L18 18" stroke="#7a4a26" stroke-width="2.600" stroke-linecap="round"/><path d="M19.500 14.500l4 4c-3 5-7 7-12 7.500 1-5 3-9 8-11.500z" fill="#f2c230"/>',
    cut: '<path d="M2 25h28v5H2z" fill="#a9713f"/><path d="M4 25v-4M8 25v-5M12 25v-4" stroke="#d9b548" stroke-width="1.800" fill="none"/><path d="M27 13C24 4 13 2 7 9c6-3 13-2 15 6z" fill="#8d979c"/><path d="M23.500 14l4 9" stroke="#7a4a26" stroke-width="3" stroke-linecap="round" fill="none"/>',
}
const title = (id: string) => id.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())
const make = (tag: string, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const sign = (k: string) => { const s = make('i', 's-sign'); s.innerHTML = icon(k); return s }
const COLOURS: Record<Tool, string> = {shape: '#fbf4e3', rock: '#d9d4dc', raise: '#ffd94a', dig: '#c98a4a', terrace: '#ffe08a', pond: '#38b6e8', stream: '#38b6e8', road: '#c9c4b8', path: '#b98a55', sand: '#f3d88a', grass: '#7ed957', sow: '#f2c230', cut: '#e8d9a0', wear: '#c98a4a', ruts: '#c98a4a', wipe: '#7ed957'}
/** drawn as a line, and made when it is finished */
const DRAWN: Tool[] = ['stream', 'pond', 'terrace']
const LANDS = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 6l6-2.500 6 2.500 6-2.500v14.500L15 20.500 9 18l-6 2.500z"/><path d="M9 3.500V18M15 6v14.500"/></svg>'
const picture = (id: string) => new URL(`pictures/${id}.jpg`, import.meta.url).href
/** `looks`: kinds of trees, or ways a stone lies (formations.ts); more than one are mixed */
type Adds = {puts: string} | {type: BuildingType, /** the detailed home, with numbers of its own */ home?: true, /** another town: its hall on its plot */ town?: true} | {kind: Kind} | {grows: Gives, looks: string[]}
/** the next plant, as it hangs there and as it will stand */
interface Next {look: string, shape: number, size: number, turn: number}
/** what grows and lies there, and a small drawing of each */
const NATURE: [Gives, string, string][] = [
    ['tree', 'Trees', '<path d="M14.500 20h3v9h-3z" fill="#8a5a33"/><circle cx="16" cy="13" r="9.500" fill="#5da03a"/><circle cx="12.500" cy="10.500" r="4" fill="#7fc04f"/>'],
    ['stone', 'Rock and ore', '<path d="M3 26l4-11 7-6 8 2 6 8 1 7z" fill="#aaa3a8"/><path d="M7 15l7-6 8 2-6 5z" fill="#d3ced2"/>'],
    ['berry', 'Berries', '<path d="M4 24c0-10 5-14 12-14s12 4 12 14z" fill="#5da03a"/><g fill="#e0364f"><circle cx="11" cy="17" r="2.600"/><circle cx="18" cy="14" r="2.600"/><circle cx="21" cy="20" r="2.600"/><circle cx="14.500" cy="21.500" r="2.600"/></g>'],
    ['deer', 'Deer', '<path d="M7 27V17l3-3h9l3-5 5 2-2 4-3 2v10h-2.500v-7h-9v7z" fill="#a8713f"/><path d="M22 9c-3-1-4-3-4-6M23 9c1-2 3-3 3-6" stroke="#8a6a45" stroke-width="1.600" fill="none"/>'],
]
/** what is painted as one body (items/rocks.ts) */
const PAINTED: Partial<Record<Gives, [string, string][]>> = {
    stone: [['layered', 'Layered rock'], ['crag', 'Crag'], ['granite', 'Granite'], ['basalt', 'Basalt columns'], ['pavement', 'Flat limestone'], ['rubble', 'Scree']],
    berry: [['thicket', 'Thicket'], ['bramble', 'Bramble'], ['heath', 'Bilberries'], ['strawberries', 'Strawberries']],
}
/** so near to each other they are painted (metres), at the thickest */
const APART: Record<Gives, number> = {tree: 2.6, berry: 2.4, stone: 4, ore: 4, deer: 4}

export interface Desk {viewer: ThreeViewer, canvas: HTMLCanvasElement, camera: ICamera, controls: MapControls, game: Game, field: Field, table: Table, /** the hour and the season, to look at and to set */ time: {get(): [number, number], set(hour: number, season: number): void, /** how much it rains */ rain: number}, /** its panels go here */ over: HTMLElement, /** opened or left */ turned(on: boolean): void, /** the maps, which one this is, and another one (what is on this one is kept) */ lands: {all: readonly {id: string, name: string}[], now(): {land: string, seed: number}, go(land: string, seed?: number): Promise<void>}}

interface Done {ground: boolean, both?: boolean, stroke?: Stroke}

export class Sandbox {
    on = false
    private _edit!: Edit
    private _picked: number | null = null
    private _tab: Tab = 'build'
    private _adds: Adds | null = null
    private _tool: Tool | null = null
    private _wide = 4
    private _shaper: Shaper
    /** how wide trees are painted (under 2: one by one), how thick */
    private _spread = 8
    private _thick = 0.6
    /** what kind of rock or thicket (`none`: all that the brush goes over is taken away), how wide, how much ore is in it */
    private _like = 'layered'
    private _broad = 6
    private _ore = 0
    private _drew = 0
    private _next: Next | null = null
    /** which of nature's things are shown */
    private _kind: Gives = 'tree'
    /** where the pointer is on the ground */
    private _on: {x: number, z: number} | null = null
    private _brush: BrushMark
    private _then = 0
    /** people and plants look any way */
    private _angle0 = 0
    private _owner = 0
    private _turn = 0
    private _root = make('div', 's-box')
    private _tips = make('div', 's-tips')
    private _card = make('div', 's-card')
    private _said = make('div', 's-said')
    private _marks = new Object3D()
    private _press: {id: number, x: number, y: number, moved: boolean, what: 'thing' | 'turn' | 'ground' | 'add' | 'plant' | 'shape' | 'none', /** (put down) where, and whether it was turned since */ at?: {x: number, z: number}, turned?: boolean, /** (thing) it was picked already */ again?: boolean, /** (none) what a finger came down on */ on?: number | null} | null = null
    private _line: number[] = []
    private _saidAt = 0
    /** what was done, to be taken back: the ground, a thing; `both`: what stood in the water went with it */
    private _order: Done[] = []
    /** what was taken back, to be done again */
    private _again: Done[] = []
    private _ordered(o: Done) { this._order.push(o); this._again = [] }

    constructor(private _d: Desk) {
        this._root.hidden = true
        _d.over.append(this._root)
        const yellow = new UnlitMaterial({color: '#ffd94a'}) as any
        this._marks.add(new Mesh(new TorusGeometry(1, 0.045, 6, 64).rotateX(Math.PI / 2), yellow), new Mesh(new SphereGeometry(0.42, 20, 14), new UnlitMaterial({color: '#e4632d'}) as any))
        for (const m of this._marks.children) { m.castShadow = false; m.userData.__keepShadowDef = true; m.userData.userSelectable = false }
        this._marks.visible = false
        this._live = new LiveHome(_d.table)
        this._live.room = p => { const g = this._gripped, at = g && this._place(g.id), {houses, theirs} = _d.game.play.state; return at?.t.sort === 'building' ? _d.game.gardens.aside(p, {x: at.x, z: at.z, rot: at.t.it.rot}, [...houses, ...theirs].filter(h => h.looks && h.id !== g!.id && Math.hypot(h.x - at.x, h.z - at.z) < 60)) : [] }
        // (what springs up is heard, softly: not all of a row at once)
        this._live.sprung = name => { const now = performance.now(), h = this._gripped?.at.position; if (h && now - this._sprungAt > 90) { this._sprungAt = now; _d.game.town.heard(['Tree', 'Apple tree', 'Bush', 'Bed', 'Kitchen bed', 'Haystack'].includes(name) ? 'rustling-sound' : 'laying-sound', h.x, h.z) } }
        this._grips = this._held()
        this._rollHome()
        this._brush = new BrushMark(() => _d.field.land, (x, y, z) => 2 * _d.camera.getWorldPosition(new Vector3()).distanceTo(new Vector3(x, y, z)) * Math.tan((_d.camera as unknown as PerspectiveCamera).fov * Math.PI / 360) / Math.max(1, _d.canvas.clientHeight))
        this._shaper = new Shaper({canvas: _d.canvas, camera: _d.camera, field: _d.field, far: () => _d.controls.distance, over: _d.over, stir: () => { _d.viewer.setDirty() }})
        _d.game.root.add(this._marks, this._brush.root, this._shaper.pen.root)
        _d.controls.dives = e => { const p = this.on && !this._adds && !this._tool && !this._shaper.how ? this._under(e) : null; return p && [p.x, p.z] }
        const c = _d.canvas
        c.addEventListener('pointerdown', e => this._down(e), true)
        c.addEventListener('pointermove', e => this._move(e))
        c.addEventListener('pointerup', e => this._up(e))
        c.addEventListener('pointercancel', () => this._drop())
        c.addEventListener('wheel', e => { const by = e.deltaY || e.deltaX, held = !!this._goes || !!this._adds && e.altKey; if (!this.on || !held && !(e.altKey && this._shaper.how)) return; e.preventDefault(); e.stopImmediatePropagation(); if (held) this._wheeled(by); else this._sized(-by * 0.0012) }, {passive: false, capture: true})
        addEventListener('keyup', e => { if (e.key === 'Shift') this._shaper.shift(false) })
        c.addEventListener('pointerleave', () => { this._shaper.leave(); if (!this._press) { this._on = null; this._brush.hide() } })
        addEventListener('keydown', e => { if (!this.on || (e.target as HTMLElement).matches('input, textarea, select')) return; const k = e.key.toLowerCase(); if (k === 'escape') { if (this._mapping) { this._mapping = false; this._draw() } else if (this._adds || this._tool || this._shaper.how) { this._adds = this._tool = null; this._shaper.stop(); this._hand(null) } else if (this._inner) { this._inner = null; this._draw() } else if (this._picked !== null) this._pick(null); else this.leave() } else if (k === 'z' && (e.metaKey || e.ctrlKey)) { if (e.shiftKey) this._redo(); else this._undo() } else if (k === 'y' && (e.metaKey || e.ctrlKey)) this._redo(); else if ((k === 'delete' || k === 'backspace') && this._picked !== null) { if (this._inner) this._weed(); else this._remove() } else if (k === 'd' && this._picked !== null) this._copy(); else if (k === 'r') this._quarter(); else if (k === 'shift') { this._shaper.shift(true); return } else if (this._shaper.how && (k === '[' || k === ']')) { this._sized(k === ']' ? 0.04 : -0.04); return } else if (this._tab === 'ground' && !e.metaKey && !e.ctrlKey && Object.values(SHAPINGS).some(o => o.key === k)) this._shapes((Object.keys(SHAPINGS) as Shaping[]).find(o => SHAPINGS[o].key === k)!); else return; e.preventDefault(); e.stopImmediatePropagation(); this._draw() }, true)
    }

    enter() {
        if (this.on) return
        this.on = true
        this._edit = new Edit(this._d.game.play, this._d.game.nature, this._d.game.things)
        this._order = []
        this._again = []
        this._d.game.play.pick([])
        this._d.game.paused = true
        this._d.game.reveal(true)
        this._root.hidden = false
        this._d.turned(true)
        this._d.game.town.whole = true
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
        this._d.game.town.whole = false
        this._brush.hide()
        this._grip(null)
        this._shaper.stop()
        this._d.field.settle()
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
        const near = [...this._d.game.things.all.map(o => { const w = THINGS[o.item]; return {id: o.id, off: off(o.x, o.z, Math.min(w.up, 1.6)), far: away(o.x, 1, o.z), reach: Math.max(22, w.wide * 0.8 * this._metre(o.x, o.z))} }), ...[...s.people, ...s.foes].map(p => ({id: p.id, off: off(p.x, p.z, 1.7), far: away(p.x, 1, p.z), reach: 20})), ...s.sources.filter(o => o.left > 0 && !(o.index < 0 && this._d.game.isPainted(o.part))).map(o => ({id: o.id, off: off(o.x, o.z, o.kind === 'tree' ? 6 : 1), far: away(o.x, 1, o.z), reach: o.kind === 'tree' ? 26 : 30}))]
            .filter(o => o.off < o.reach && o.far < (hit?.far ?? Infinity) + 0.5).sort((a, b) => a.off - b.off)[0]
        return near && (!hit || near.off < 10) ? near.id : hit?.house.id ?? near?.id ?? null
    }
    /** a metre there, on the screen */
    private _metre(x: number, z: number) { const y = this._high(x, z), [a, b] = this._dot(x, y, z), [c, d] = this._dot(x, y + 1, z); return Math.hypot(a - c, b - d) }
    /** where a thing is, how far round it reaches, how high it is */
    private _place(id: number): {x: number, z: number, wide: number, up: number, turn: number, t: Thing} | null {
        const t = this._edit.thing(id), h = this._d.field.land.like.size / 2
        if (!t) return null
        if (t.sort === 'set') { const s = THINGS[t.it.item], long = isBridge(t.it.item) ? spanAt(this._waters, t.it.x, t.it.z, t.it.turn).length : 0; return {x: t.it.x, z: t.it.z, wide: long ? long * 0.7 : s.wide * 1.25, up: s.up, turn: t.it.turn, t} }
        if (t.sort === 'building') return {x: t.it.x - h, z: t.it.z - h, wide: Math.hypot(t.it.w, t.it.h) + 0.6, up: t.it.type === 'wall' || t.it.type === 'farm' ? 2.5 : 9, turn: (this._edit.first(t.it)?.place[2] ?? -t.it.rot * Math.PI / 2) + Math.PI, t}
        if (t.sort === 'person') return {x: t.it.x - h, z: t.it.z - h, wide: 1.1, up: 2.3, turn: t.it.angle, t}
        const g = t.as
        return {x: g.x, z: g.z, wide: {tree: 1.7, berry: 1.4, stone: 2.2, ore: 2, deer: 1.3}[g.kind], up: g.kind === 'tree' ? 8 * g.size : 2.2, turn: g.turn, t}
    }

    // ── the pointer
    private _finger = {x: 0, y: 0}
    private _down(e: PointerEvent) {
        // (a second finger: the hand lets go, both move the view)
        if (this.on && !e.isPrimary && e.pointerType === 'touch' && this._press && this._press.what !== 'none') {
            const {id, what} = this._press
            if (what === 'shape') this._shaper.up(some => { if (some) { this._ordered({ground: true}); this._undoable() } }, true); else if (what === 'ground') this._painted()
            this._drop()
            this._d.controls.adopt(id, this._finger.x, this._finger.y)
            return
        }
        // (two fingers on the view are no tap)
        if (!e.isPrimary && this._press?.what === 'none') this._press.moved = true
        if (e.isPrimary) this._finger = {x: e.clientX, y: e.clientY}
        // (a name being written is written)
        const writes = document.activeElement as HTMLElement | null
        if (writes?.classList.contains('s-name')) writes.blur()
        if (!this.on || !e.isPrimary || e.button || e.ctrlKey) return
        const take = (what: 'thing' | 'turn' | 'ground' | 'add' | 'plant' | 'shape') => { this._press = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, what}; this._d.controls.on = false; capture(this._d.canvas, e.pointerId); e.stopImmediatePropagation() }
        if (this._shaper.how) { if (this._shaper.down(e)) take('shape'); return }
        if (this._tool) { const p = this._under(e); if (p) { take('ground'); this._line = [p.x, p.z]; if (this._tool === 'rock') this._edit.begin(); this._paint(p.x, p.z); this._shows(p.x, p.z) } return }
        if (this._adds) {
            const p = this._under(e)
            if (!p) return
            if (this._paints) { take('plant'); this._edit.begin(); this._on = p; this._then = 0; this._plant(); return }
            take('add')
            if (this._walls) { this._line = [p.x, p.z]; this._hand(null); this._wall(); return }
            this._press!.at = {x: p.x, z: p.z}
            this._hover(p)
            return
        }
        // the knob on the ring, then the thing in it, then anything else
        const at = this._picked === null ? null : this._place(this._picked)
        if (at) { const knob = this._knob(at), [kx, ky] = this._dot(knob.x, knob.y, knob.z); if (Math.hypot(e.clientX - kx, e.clientY - ky) < 24) { take('turn'); this._was = this._angle(at); return } }
        // (a finger that drags moves the land, whatever it came down on; a tap chooses, and only what is chosen goes along with it)
        const id = this._at(e), finger = e.pointerType !== 'mouse'
        if (id === null || finger && id !== this._picked) { this._press = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, what: 'none', on: id}; return }
        take('thing')
        if (id !== this._picked) this._pick(id); else this._press!.again = true
    }
    private _move(e: PointerEvent) {
        if (!this.on) return
        if (e.isPrimary) this._finger = {x: e.clientX, y: e.clientY}
        const p = this._press
        if (this._shaper.how && (p?.what === 'shape' ? p.id === e.pointerId : !p && e.pointerType === 'mouse')) { this._shaper.track(e); return }
        if (!p) { if ((this._adds || this._tool) && e.pointerType === 'mouse') { const g = this._under(e); if (g) { this._on = g; if (this._tool) this._shows(g.x, g.z); else this._hover(g) } } return }
        if (p.id !== e.pointerId) return
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.moved = true
        if (!p.moved || p.what === 'none') return
        const g = this._under(e)
        if (!g) return
        this._on = g
        if (p.what === 'ground') { this._line.push(g.x, g.z); this._paint(g.x, g.z); this._shows(g.x, g.z); return }
        if (p.what === 'plant') { this._hover(g); return }
        if (p.what === 'add' && this._walls) { this._line.push(g.x, g.z); this._wall(); return }
        if (p.what === 'add') {
            // with a mouse it stays where one pressed and looks to where one draws; a finger takes it along
            if (e.pointerType !== 'mouse') { p.at = {x: g.x, z: g.z}; this._hover(g); return }
            const {x, z} = p.at!, a = Math.atan2(g.x - x, g.z - z)
            if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 22) return
            p.turned = true
            if ('type' in this._adds!) this._turn = (Math.round(-(a - Math.PI) / (Math.PI / 2)) % 4 + 4) % 4
            else if (this._next) this._next.turn = a
            else { this._angle0 = a; this._lies = false }
            this._hover(p.at!)
            return
        }
        const at = this._place(this._picked!)
        if (!at) return
        if (p.what === 'turn') { this._spin(at, Math.atan2(g.x - at.x, g.z - at.z)); return }
        this._takes(g.x, g.z)
    }
    /** in the hand: a building hangs over its squares, anything small goes along the ground */
    private _takes(x: number, z: number) {
        const at = this._place(this._picked!)
        if (!at) return
        this._goes = [x, z]
        if (at.t.sort === 'building') {
            const b = at.t.it, first = this._edit.first(b), rot = this._rot(at)!, f = first ? this._edit.firstFit(b, first.key, x, z, rot * -Math.PI / 2) : this._edit.fit(b.type, x, z, rot, b.owner, b)
            const [id, k] = first?.key.split(':') ?? [], of = id ? this._d.game.one(id, +k!) : null
            this._d.game.town.own = isHome(b.look) ? b.look! : null
            this._d.game.town.stood = of && {of, x: Math.round(x) - f.x, z: Math.round(z) - f.z}
            this._d.game.site(b.type, f, rot)
            this._marks.visible = false
        } else {
            this._carry(at, x, z)
            this._ring(x, z, at.wide, at.turn + this._spun)
        }
    }
    /** how it will stand, turned as it is in the hand (none: as it did) */
    private _rot({t}: NonNullable<ReturnType<Sandbox['_place']>>): number | undefined {
        if (t.sort !== 'building') return this._spun ? (t.sort === 'person' ? t.it.angle : t.sort === 'set' ? t.it.turn : t.as.turn) + this._spun : undefined
        const first = this._edit.first(t.it)
        return ((first ? Math.round((first.place[2] ?? 0) / (-Math.PI / 2)) : t.it.rot) + this._quarters + 8) % 4
    }
    private _goes: [number, number] | null = null
    /** clicked twice: the view goes down to the thing, and back */
    private _tap = {t: 0, x: 0, y: 0}
    private _twice(e: PointerEvent) {
        const now = performance.now(), t = this._tap, at = this._picked === null ? null : this._place(this._picked)
        if (at && now - t.t < 360 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 24) { this._d.controls.dive(at.x, at.z, 4 + at.up * 1.7); t.t = 0 } else this._tap = {t: now, x: e.clientX, y: e.clientY}
    }
    private _up(e: PointerEvent) {
        if (!this.on) return
        const p = this._press
        if (!p || p.id !== e.pointerId) return
        const g = this._under(e)
        if (p.what === 'thing' && !p.moved) { this._twice(e); if (p.again) { const inner = this._within(e); this._inner = inner === this._inner ? null : inner; this._draw() } }
        if (p.what === 'none') { this._press = null; if (!p.moved && (g || typeof p.on === 'number')) { this._pick(p.on ?? null); if (typeof p.on === 'number') this._tap = {t: performance.now(), x: e.clientX, y: e.clientY} } return }
        if (p.what === 'shape') { this._shaper.up(some => { if (some) { this._ordered({ground: true}); this._undoable() } }); this._press = null; this._d.controls.on = true; return }
        if (p.what === 'ground') this._painted()
        else if (p.what === 'add') {
            this._press = null
            if (this._walls) this._walled(); else this._add(p.at!.x, p.at!.z)
            // (a finger that is lifted holds nothing any more)
            if (e.pointerType === 'touch') { this._hand(null); this._brush.hide() }
        } else if (p.what === 'plant') {
            if (this._edit.end()) this._ordered({ground: false})
            this._edit.refresh()
        } else if (p.what === 'turn' && this._was) this._step(() => this._edit.changed(this._was!, this._angle(this._place(this._picked!)!)!))
        else if (p.what === 'thing' && p.moved && this._goes && this._picked !== null) {
            const was = this._place(this._picked), r = was?.t.sort === 'person' && this._edit.room(...this._goes, 0, true) || was?.t.sort === 'set' && this._edit.free(was.t.it.item, ...this._goes, THINGS[was.t.it.item].wet) || this._edit.move(this._picked, ...this._goes, was && (this._spun || was.t.sort === 'building') ? this._rot(was) : undefined)
            this._did(r)
            if (was && was.t.sort !== 'building') { if (typeof r === 'number') this._letGo(r, ...this._goes); else { this._d.game.hanging.hold(null); if (this._d.game.things.air) { this._d.game.things.air = 0; this._d.game.things.draw() } this._d.game.landed() } }
        }
        this._drop()
    }
    private _drop() {
        if (this._press?.what === 'plant' || this._press?.what === 'ground' && this._tool === 'rock') this._edit.end()
        this._drew = 0
        this._press = this._was = null
        this._goes = null
        this._spun = 0
        this._line = []
        this._d.controls.on = true
        if (!this._adds) this._hand(null)
        if (!this._tool && !this._paints) this._brush.hide(); else this._brush.none()
        this._draw()
    }
    /** something was done in it since it was opened (and not taken back) */
    get changed() { return this.on && this._order.length > 0 }
    /** whether a click here is the sandbox's (the game's own orders wait) */
    get takes() { return this.on }

    // ── shaping the ground
    private _shapes(how: Shaping) {
        const same = this._shaper.how === how
        this._shaper.stop()
        this._adds = this._tool = null
        this._picked = null
        this._hand(null)
        this._brush.hide()
        if (same) return
        this._shaper.how = how
        this._d.field.ready()
    }
    private _sized(by: number) { const s = this._shaper; s.size = Math.min(1, Math.max(0, s.size + by)); const l = [...this._root.querySelectorAll<HTMLElement>('.s-slide')].find(o => o.dataset.of === 'size'); if (l) { l.querySelector('input')!.value = String(s.size); l.querySelector('output')!.textContent = this._across() } }
    private _across() { const w = this._shaper.radius * 2; return `${w.toFixed(w < 10 ? 1 : 0)} m` }

    // ── doing
    private _did(r: number | string) { if (typeof r === 'string') this._say(r.replace(/^./, c => c.toUpperCase())); else { this._said.hidden = true; this._ordered({ground: false}); this._pick(r) } this._stirred() }
    private _stirred() { this._d.viewer.renderManager.resetShadows(); this._d.viewer.setDirty() }
    private _undo() {
        this._d.field.settle()
        const o = this._order.pop()
        if (!o) return
        if (o.ground) { o.stroke = this._d.field.strokes.at(-1); if (!this._d.field.back()) this._d.game.ground(); if (o.both) this._edit.undo() } else this._edit.undo()
        this._again.push(o)
        this._changed_()
    }
    private _redo() {
        const o = this._again.pop()
        if (!o) return
        if (o.stroke) { this._d.field.redo(o.stroke); if (o.stroke.tool !== 'shape' && !WORN.includes(o.stroke.tool)) this._d.game.ground() }
        if (o.both || !o.ground) this._edit.redo()
        this._order.push(o)
        this._changed_()
    }
    private _changed_() { if (this._picked !== null && !this._edit.thing(this._picked)) this._picked = null; this._stirred(); this._draw() }
    private _remove() { if (this._picked === null) return; this._edit.remove(this._picked); this._ordered({ground: false}); this._pick(null); this._stirred() }
    private _copy() { if (this._picked !== null) this._did(this._edit.copy(this._picked)) }
    private _was: (() => void) | null = null
    /** back to how it is turned now (a building's turns are steps of their own) */
    private _angle({t}: NonNullable<ReturnType<Sandbox['_place']>>): (() => void) | null {
        if (t.sort === 'building') return null
        if (t.sort === 'person') { const u = t.it, was = u.angle; return () => { u.angle = was } }
        if (t.sort === 'set') { const {id, turn} = t.it, {things} = this._d.game; return () => { const o = things.get(id); if (o) { o.turn = turn; things.draw() } } }
        if (t.part < 0) return null
        const g = t.as, was = g.turn
        return () => { g.turn = was; this._d.game.nature.again() }
    }
    /** the thing turned to look that way; a building by quarters */
    private _spin(at: NonNullable<ReturnType<Sandbox['_place']>>, a: number) {
        if (at.t.sort === 'building') { const rot = (Math.round(-(a - Math.PI) / (Math.PI / 2)) % 4 + 4) % 4; if (Math.abs(Math.sin((rot * -Math.PI / 2 + Math.PI - at.turn) / 2)) > 0.1) this._did(this._edit.move(at.t.it.id, at.x, at.z, rot)) } else if (at.t.sort === 'person') { at.t.it.angle = a; this._d.game.play.step(0) } else if (at.t.sort === 'set') { at.t.it.turn = a; this._d.game.things.draw() } else if (at.t.part < 0) this._did(this._edit.move(at.t.it.id, at.x, at.z, a)); else { at.t.as.turn = a; this._d.game.nature.again() }
        this._stirred()
    }
    /** what is in the hand turns with the wheel: a building by quarters, anything else as far as one likes */
    private _spun = 0
    private _wheeled(by: number) {
        this._spun += Math.max(-60, Math.min(60, by)) / 60 * 0.26
        if (this._goes) { this._takes(...this._goes); return }
        if (!this._adds || !this._on) return
        if ('type' in this._adds) { const q = Math.trunc(this._spun / 0.8); this._turn = ((this._turn + q) % 4 + 4) % 4; this._spun -= q * 0.8 } else { if (this._next) this._next.turn += this._spun; else { this._angle0 += this._spun; this._lies = false } this._spun = 0 }
        this._hover(this._on)
    }
    private get _quarters() { return Math.round(this._spun / 0.8) }
    private _quarter() { if (this._adds) { if ('type' in this._adds) this._turn = (this._turn + 1) % 4; else if (this._next) this._next.turn += Math.PI / 4; else { this._angle0 += Math.PI / 4; this._lies = false } if (this._on) this._hover(this._on); return } const at = this._picked === null ? null : this._place(this._picked); if (!at) return; const was = this._angle(at); this._spin(at, at.turn - Math.PI / 2); if (was) { this._edit.changed(was, this._angle(this._place(this._picked!)!)!); this._ordered({ground: false}) } }
    /** the next home's numbers: another garden and other timbers each time */
    private _home: Record<string, number> = {Home: 1}
    /** the next home to be put down is not as the last one: its looks, how deep its front garden is, who lives there */
    private _rollHome() { const t = this._d.table, any = (id: string) => { const q = t.get(id).settings!.seed as {min: number, max: number}; return q.min + Math.floor(Math.random() * (q.max - q.min + 1)) }; const some = (lo: number, hi: number, by: number) => +(lo + Math.round(Math.random() * (hi - lo) / by) * by).toFixed(2); this._home = {Home: 1, seed: any(PLOT), 'h.seed': any(HOUSE), front: some(0.7, 2, 0.1), beds: some(0.45, 1, 0.05), work: some(0.4, 1, 0.05), green: some(0.5, 1, 0.05), 'h.wealth': some(0.1, 0.95, 0.05), 'h.age': some(5, 300, 5), ...Math.random() < 0.2 ? {fence: 2} : {}} }
    /** the next town: its plot, and its name */
    private _town = 1 + Math.floor(Math.random() * 60)
    private get _towns() { return townsOf(this._d.game.play.state.houses, this._d.lands.now().seed) }
    /** the numbers of what is put down there, where it has its own; a town with as large a square as there is room for */
    private _ownAt(x: number, z: number) {
        const a = this._adds, t = this._d.table
        if (!a || !('type' in a)) return undefined
        if (a.town) {
            const all = townsWith(t, this._town).map(look => ({look, size: homeSize(t, look), name: nameFor(this._town, this._towns.map(o => o.name))}))
            return all.find(o => !this._edit.fit(a.type, x, z, this._turn, this._owner, undefined, false, o.size).no) ?? all[0]
        }
        return a.home ? {look: this._home, size: homeSize(t, this._home)} : undefined
    }
    private _hand(type: BuildingType | null, x = 0, z = 0) {
        const {game} = this._d
        if (!type) { game.site(null); game.hanging.hold(null); return }
        game.town.colour = game.play.colourOf(this._owner)
        const own = this._ownAt(x, z)
        game.town.own = own?.look ?? null
        game.town.stood = null
        game.site(type, this._edit.fit(type, x, z, this._turn, this._owner, undefined, false, own?.size), this._turn)
    }
    /** trees and the like are painted, not put down one by one */
    private get _paints() { return !!this._adds && 'grows' in this._adds && this._spread >= 2 }
    /** the next one: its kind, its shape, how large, turned any way */
    private _roll(): Next | null {
        const a = this._adds
        if (!a || !('grows' in a)) return null
        const r = Math.random(), look = a.looks[Math.floor(Math.random() * a.looks.length)] ?? '', kind = a.grows === 'tree' ? r < 0.14 ? 0 : r > 0.88 ? 3 : r < 0.5 ? 1 : 2 : Math.floor(r * 3)
        return {look, shape: kind, size: +(a.grows !== 'tree' ? 0.85 + Math.random() * 0.4 : kind === 0 ? 0.36 + Math.random() * 0.26 : kind === 3 ? 1.12 + Math.random() * 0.18 : 0.82 + Math.random() * 0.36).toFixed(2), turn: +(Math.random() * 6.28).toFixed(2)}
    }
    private _looked(n: Next) { const a = this._adds as {grows: Gives}; return n.look ? `${a.grows}.${n.look}.${n.shape}` : `${a.grows}.${n.shape}` }
    /** what one is about to put down hangs from the pointer there */
    private _hover({x, z}: {x: number, z: number}) {
        const a = this._adds, {game} = this._d
        if (!a) return
        if ('type' in a) { this._hand(a.type, x, z); return }
        // (a bridge lies across by itself, until one turns it)
        if ('puts' in a) { if (this._lies && isBridge(a.puts)) this._angle0 = across(this._waters, x, z) ?? this._angle0; this._holds(a.puts, this._put, x, z, this._angle0, 'new'); return }
        if ('kind' in a) { game.hanging.hold({kind: a.kind, owner: this._owner}, a.kind + this._owner + this._put, x, z, this._angle0, !this._edit.room(x, z, 0, true)); return }
        if (this._paints) { game.hanging.hold(null); this._brush.ring(x, z, Math.max(1.5, this._spread / 2), '#7ed957'); return }
        const n = this._next ??= this._roll()!, key = this._looked(n), what = a.grows === 'deer' ? null : game.plant(key, n.size)
        if (what) game.hanging.hold(what, key + n.size, x, z, n.turn, !this._edit.room(x, z, 1.2)); else game.hanging.hold(null)
        this._brush.ring(x, z, 1.1, this._edit.room(x, z, 1.2) ? '#f0483a' : '#7ed957')
    }
    /** how many were put down: the next one is another person */
    private _put = 0
    private _lies = false
    private get _waters() { const {field} = this._d; return {height: (x: number, z: number) => field.land.height(x, z), water: (x: number, z: number) => field.waterOver(x, z)} }
    /** a thing hangs from the pointer: one of its looks, as it will stand there */
    private _holds(item: string, seed: number, x: number, z: number, turn: number, key: string) {
        const {game} = this._d, made = game.things.of(item, seed, x, z, turn), bad = !!this._edit.free(item, x, z, THINGS[item].wet)
        // (a bridge is another one wherever it reaches from bank to bank)
        game.hanging.hold({parts: made.parts, size: 1}, key + item + seed + (isBridge(item) ? made.parts[0]?.geometry.uuid : ''), x, z, turn, !bad)
        this._brush.ring(x, z, THINGS[item].wide, bad ? '#f0483a' : '#7ed957')
    }
    /** one that stands there already, taken up */
    private _carry(at: NonNullable<ReturnType<Sandbox['_place']>>, x: number, z: number) {
        const {game} = this._d, t = at.t
        if (t.sort === 'set') { if (game.things.air !== t.it.id) { game.things.air = t.it.id; game.things.draw() } this._holds(t.it.item, t.it.seed, x, z, t.it.turn + this._spun, 's' + t.it.id); return }
        if (t.sort === 'person') game.hanging.hold({kind: game.play.kindOf(t.it.type), owner: t.it.owner, id: t.it.id}, 'p' + t.it.id, x, z, t.it.angle + this._spun, !this._edit.room(x, z, 0, true))
        else if (t.sort === 'nature' && t.part >= 0 && t.as.kind !== 'deer') { const what = game.plant(game.lookOf(t.part), t.as.size, t.part), first = !game.hanging.parts.has(t.part); if (what) game.hanging.hold(what, 'n' + t.part, x, z, t.as.turn + this._spun); if (first) game.landed() }
    }
    /** let go: it is that one now */
    private _letGo(id: number, x: number, z: number) {
        const t = this._edit.thing(id), {game} = this._d
        if (t?.sort === 'person') game.hanging.letGo(x, z, {id}, () => { this._d.viewer.setDirty() })
        else if (t?.sort === 'set') { const {things} = game; things.air = id; things.draw(); game.hanging.letGo(x, z, {part: -2 - id}, () => { if (things.air === id) things.air = 0; things.draw(); game.town.heard('laying-sound', x, z) }) } else if (t?.sort === 'nature') { game.hanging.letGo(x, z, {part: t.part}, () => { game.landed() }); game.landed() }
    }
    /** a wall is drawn, from where one presses to where one lets go */
    private get _walls() { return !!this._adds && 'type' in this._adds && this._adds.type === 'wall' }
    private _steps() { const l = this._line; return this._d.game.play.along(Array.from({length: l.length / 2}, (_, k) => [l[k * 2], l[k * 2 + 1]] as [number, number])).map(([x, z]) => ({x, z, ok: !this._edit.fit('wall', x, z, 0, this._owner).no})) }
    private _wall() { this._d.game.line(this._steps()); this._d.viewer.setDirty() }
    private _walled() {
        const {game} = this._d, made: number[] = []
        this._edit.begin()
        for (const s of this._steps()) if (s.ok) { const r = this._edit.build('wall', s.x, s.z, 0, this._owner); if (typeof r === 'number') made.push(r) }
        if (this._edit.end()) this._ordered({ground: false})
        this._edit.refresh()
        game.town.rise(made)
        game.line(null)
        this._stirred()
    }
    private _add(x: number, z: number) {
        const a = this._adds!, {game} = this._d
        let r: number | string
        if ('type' in a) {
            r = this._edit.build(a.type, x, z, this._turn, this._owner, game.town.seed, this._ownAt(x, z))
            if (a.home && typeof r === 'number') this._rollHome()
            if (a.town && typeof r === 'number') { this._town = 1 + Math.floor(Math.random() * 60); game.founds() }
        } else if ('puts' in a) { r = this._edit.free(a.puts, x, z, THINGS[a.puts].wet) ?? this._edit.put(a.puts, x, z, this._angle0, this._put) } else if ('kind' in a) r = this._edit.person(a.kind, x, z, this._owner, this._angle0)
        else { const n = this._next ?? this._roll()!; r = this._edit.room(x, z, 1.2) ?? this._edit.grow(a.grows, x, z, n.shape, n.look ? n.look + '.' + n.shape : undefined, n.size, n.turn); if (typeof r === 'number') this._next = null }
        this._did(r)
        // (the next one hangs there once the pointer goes on)
        if (typeof r === 'number') { this._put++; if ('type' in a) game.site(null); else this._letGo(r, x, z) }
        // (one goes on putting them down)
        this._picked = null
    }
    /** a moment of the brush: some more of them within it, or all in it gone */
    private _plant() {
        const a = this._adds, on = this._on, {game} = this._d
        if (!a || !('grows' in a) || !on) return
        const r = Math.max(1.5, this._spread / 2)
        const apart = APART[a.grows] / (0.35 + 0.65 * this._thick)
        let n = 0
        for (let k = 0; k < 24 && n < 2; k++) {
            const w = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, x = on.x + Math.cos(w) * d, z = on.z + Math.sin(w) * d
            if (this._edit.room(x, z, apart) || !this._d.field.open(x, z)) continue
            const next = this._roll()!, key = this._looked(next), id = this._edit.grow(a.grows, x, z, next.shape, next.look ? next.look + '.' + next.shape : undefined, next.size, next.turn), t = this._edit.thing(id)
            this._edit.refresh()
            n++
            const what = t?.sort === 'nature' && a.grows !== 'deer' ? game.plant(key, next.size, t.part) : null
            if (what) game.hanging.fall(what, x, z, next.turn, 2.2 + Math.random() * 1.4, () => { game.landed() })
        }
        if (n) this._stirred()
    }
    private _paint(x: number, z: number) {
        const t = this._tool!, {game, field} = this._d
        if (t === 'rock') {
            const r = Math.max(0.8, this._broad / 2)
            if (this._like === 'none') { let some = false; for (const o of [...game.play.state.sources]) if (o.left > 0 && !game.isPainted(o.part) && Math.hypot(o.x - x, o.z - z) < r) { game.fells(o.part, o.index); this._edit.remove(o.id); some = true } if (some) this._edit.refresh() }
            // (no rock through a house)
            if (this._like === 'none' || [...game.play.state.houses, ...game.play.state.theirs].every(h => Math.max(Math.abs(x - h.x) - h.wide / 2, Math.abs(z - h.z) - h.deep / 2) > r * 0.6)) field.paint('rock', this._broad, x, z, false, this._like + (this._ore && this._kind === 'stone' && this._like !== 'none' ? ':' + this._ore : ''))
        } else if (!DRAWN.includes(t)) field.paint(t as Brush, this._wide, x, z)
        this._d.viewer.setDirty()
    }
    /** rock was painted, or taken away: the places to gather at that are in it now; what stood there before is gone */
    private _settled() {
        const {game, field} = this._d, s = game.play.state, going = field.going
        const by = (x: number, z: number) => { if (!going) return false; for (let k = 0; k < going.at.length; k += 2) if (Math.hypot(going.at[k] - x, going.at[k + 1] - z) < going.wide / 2 + 1) return true; return false }
        field.lift()
        game.painting()
        const all = game.painted, want = all?.places() ?? [], near = (o: {x: number, z: number}, p: {x: number, z: number}) => Math.abs(o.x - p.x) < 1 && Math.abs(o.z - p.z) < 1
        for (const o of [...s.sources]) if (o.left > 0) {
            if (o.index < 0 && game.isPainted(o.part) ? !want.some(p => p.kind === o.kind && near(o, p)) : o.kind !== 'deer' && all?.under(o.x, o.z)) this._edit.remove(o.id)
        }
        // (what villagers have dug away stays so, unless one paints over it)
        for (const p of want) if (!s.sources.some(o => o.index < 0 && game.isPainted(o.part) && near(o, p) && (o.left > 0 || !by(o.x, o.z)))) this._edit.grow(p.kind, p.x, p.z, 0, 'painted.0', 1, 0)
        const both = this._edit.end()
        if (going) this._ordered({ground: true, both}); else if (both) this._ordered({ground: false})
        this._edit.refresh()
        game.ground()
    }
    /** what the ground's brush will do there, and what the line drawn so far will be */
    private _shows(x: number, z: number) {
        const t = this._tool!, b = this._brush, r = Math.max(0.5, (t === 'rock' ? this._broad : this._wide) / 2), away = t === 'rock' && this._like === 'none'
        b.ring(x, z, t === 'terrace' ? 0.6 : t === 'ruts' ? 0.85 : r, away ? '#f0483a' : COLOURS[t])
        const at = this._press ? this._stroke() : t === 'pond' ? {tool: t, wide: this._wide, at: [x, z]} : null, f = at && DRAWN.includes(t) ? this._d.field.future(at) : null
        if (!f) b.none(); else if ('stream' in f) b.stream(f.stream); else if ('pond' in f) b.pond(f.pond); else b.terrace(f.terrace)
        this._d.viewer.setDirty()
    }
    private _stroke(): Stroke { const l = this._line, t = this._tool!; return {tool: t, wide: this._wide, at: t === 'terrace' ? [l[0], l[1], l[l.length - 2], l[l.length - 1]] : l} }
    private _painted() {
        const t = this._tool!
        if (t === 'rock') { this._settled(); return }
        // (what feet and wheels do moves nothing that stands there)
        if (WORN.includes(t)) { this._d.field.lift(); this._ordered({ground: true}); this._undoable(); return }
        if (DRAWN.includes(t)) { if (!this._d.field.stroke(this._stroke())) { this._say(t === 'terrace' ? 'Draw a longer line for a terrace.' : 'Draw a longer line.'); return } } else this._d.field.lift()
        // (what stood where there is water now is gone)
        this._edit.begin()
        if (t === 'stream' || t === 'pond') for (const o of [...this._d.game.play.state.sources]) if (o.left > 0 && this._d.field.state.waterAt(o.x, o.z) !== null) this._edit.remove(o.id)
        const both = this._edit.end()
        this._ordered({ground: true, both})
        this._edit.refresh()
        this._d.game.ground()
    }

    // ── a home's grips: those of its own page (handles.ts), on the home where it stands
    private _grips: Handles
    private readonly _live: LiveHome
    private _sprungAt = 0
    private _lot: Lot | null = null
    private _gripped: {id: number, own: Table, /** the numbers it is made by */ of: Record<string, number> | undefined, at: Object3D, /** it has other numbers now and is still being made: blocks stand there */ waits: boolean} | null = null
    private _held() {
        const d = this._d
        return new Handles(d.viewer, d.camera, d.canvas, d.table, {
            // (the real one, changing; before all of it is made, plain blocks)
            stand: () => this._live.ready ? this._live.root : null,
            begin: () => { this._live.calm = false; this._lot = lotOf(this._gripped!.own) }, live: () => { /* blocks follow it */ },
            put: (of, key, v) => { pulled(this._gripped!.own, this._lot!, of, key, v) },
            pieces: id => layoutNow(plotLike(this._gripped?.own ?? d.table, id)),
            done: changed => { if (changed) this._pulled() },
            // (on a phone the card lies over the foot, as wide: no grip under it)
            frame: () => { const o = this._root.getBoundingClientRect(), f = this._root.querySelector('.s-foot')?.getBoundingClientRect(), c = this._card.getBoundingClientRect(), low = c.height && c.width > o.width * 0.6 ? c.top : Infinity, t = this._tips.hidden ? null : this._tips.getBoundingClientRect(); return {left: 0, right: o.width, top: 64, bottom: Math.min(f ? f.top : o.bottom, low) - o.top, ...t?.width ? {over: {left: t.left - o.left, right: t.right - o.left, top: t.top - o.top, bottom: t.bottom - o.top}} : {}} },
        }, d.over)
    }
    /** let go: it is built so, or, where there is no room for that, as it was */
    private _pulled() {
        const g = this._gripped!, look = lookOf(this._d.table, g.own), was = this._edit.thing(g.id), seeds = was?.sort === 'building' ? was.it.look : null
        const r = this._edit.reshape(g.id, {...look, ...seeds?.seed === undefined ? {} : {seed: look.seed ?? seeds.seed}}, homeSize(this._d.table, look))
        if (typeof r === 'string') { this._say(r); this._gripped = null; return }
        this._ordered({ground: false})
        this._picked = r
        this._d.game.town.stays(r)
        Object.assign(g, {id: r, waits: true})
        this._stirred()
        this._draw()
    }
    private _otherHome(id: number) {
        const t = this._edit.thing(id)
        if (t?.sort !== 'building') return
        this._rollHome()
        // (another one by its looks: how large it is, who lives there and how full its garden is stay as they are)
        const {Home, seed, front, 'h.seed': other} = this._home, kept = Object.fromEntries(Object.entries(t.it.look ?? {}).filter(([k]) => !k.startsWith(NOT))), look = {...kept, ...isTown(t.it.look) ? {seed: 1 + ((t.it.look?.seed ?? 0) + 6) % 60} : {Home, seed, front, 'h.seed': other}}, r = this._edit.reshape(id, look, homeSize(this._d.table, look))
        if (typeof r === 'number') { this._ordered({ground: false}); this._picked = r; this._d.game.town.stays(r) }
    }
    /** each frame: they are on what is picked, if it is a home; and its blocks stay until it is built */
    private _tends = false
    private _grip(at: ReturnType<Sandbox['_place']>, dt = 0) {
        const {game, table} = this._d, b = at?.t.sort === 'building' && isHome(at.t.it.look) && !this._goes ? at.t.it : null, g = this._gripped
        if (!b) { if (!g) return; this._gripped = null; this._grips.show(null) } else if (!g || g.id !== b.id) {
            const o = new Object3D(), seen = new Object3D(), own = homeTable(table, b.look!), [w, d] = b.rot % 2 ? [b.h, b.w] : [b.w, b.h]
            seen.userData.seen = new Box3(new Vector3(-w, 0, -d), new Vector3(w, 7, d))
            o.add(seen)
            o.position.set(at!.x, this._high(at!.x, at!.z), at!.z)
            o.rotation.y = -b.rot * Math.PI / 2
            this._gripped = {id: b.id, own, of: b.look, at: o, waits: false}
            void this._live.take(own)
            this._grips.use(own)
            this._grips.show(own.get(PLOT), o)
        } else if (g.of !== b.look && !g.waits) {
            // (something was taken out of its garden, or came back: the same home, and the rest of it stays)
            g.of = b.look
            g.own = homeTable(table, b.look!)
            this._grips.use(g.own)
            this._grips.show(g.own.get(PLOT), g.at)
        } else if (g.waits) { const h = game.play.state.houses.find(q => q.id === b.id) ?? game.play.state.theirs.find(q => q.id === b.id); if (h && game.town.has(h)) { g.waits = false; g.of = b.look; this._grips.show(g.own.get(PLOT), g.at) } }
        const hide = this._gripped && this._grips.shown ? this._gripped.id : null
        if (hide !== null && this._live.ready) { this._live.update(this._gripped!.own, dt); game.tend({x: at!.x, z: at!.z, rot: b!.rot, wide: this._gripped!.own.number(PLOT, 'wide'), deep: this._gripped!.own.number(PLOT, 'deep'), pieces: this._live.pieces}); this._stirred() } else if (this._tends) game.tend(null)
        this._tends = hide !== null && this._live.ready
        if (game.town.without !== hide) { game.town.without = hide; game.town.changed(); this._stirred() }
    }

    // ── what is seen
    private _knob(at: {x: number, z: number, wide: number, turn: number}) { const x = at.x + Math.sin(at.turn) * at.wide, z = at.z + Math.cos(at.turn) * at.wide; return {x, y: this._high(x, z) + 0.45, z} }
    private _ring(x: number, z: number, wide: number, /** null: it cannot be turned */ turn: number | null) {
        const [ring, knob] = this._marks.children, y = this._high(x, z), k = this._knob({x, z, wide, turn: turn ?? 0})
        this._marks.visible = true
        ring.position.set(x, y + 0.16, z)
        // (as thin for a hall as for a person)
        if (wide !== this._ringed) { this._ringed = wide; const m = ring as Mesh; m.geometry.dispose(); m.geometry = new TorusGeometry(wide, 0.05 + wide * 0.006, 6, 96).rotateX(Math.PI / 2) as any }
        knob.visible = turn !== null
        knob.position.set(k.x, k.y, k.z)
        this._d.viewer.setDirty()
    }
    private _ringed = 0
    private _stepped = 0
    private _warmed = false
    private _began = performance.now()
    private _pick(id: number | null) { this._picked = id; this._inner = null; this._draw() }
    // ── one thing in the garden of the home that is picked: by a tap on it
    private _inner: string | null = null
    /** what stands on its plot now */
    private _pieces(): Piece[] { const g = this._gripped; if (!g) return []; if (this._grips.shown) return this._live.pieces; const all = layoutNow(plotLike(g.own, PLOT)), not = this._live.room(all); return not.length ? all.filter(p => !not.includes(p.id!)) : all }
    private _piece(id: string | null) { return id === null ? undefined : this._pieces().find(p => p.id === id) }
    /** how wide and deep it is, of the room the rules gave it */
    private _reach(p: Piece): [number, number] { const most = p.look === undefined && p.name !== 'Fence' ? /^(Bed|Kitchen)/.test(p.name) ? 3.2 : 2 : 99; return [Math.min(p.wide, most), Math.min(p.deep, most)] }
    /** the thing of the garden the ray meets first (the house hides what is behind it) */
    private _within(e: {clientX: number, clientY: number}): string | null {
        const g = this._gripped, ray = this._ray(e), hit = new Vector3(), box = new Box3()
        if (!g) return null
        g.at.updateWorldMatrix(true, false)
        ray.applyMatrix4(g.at.matrixWorld.clone().invert())
        let best: string | null = null, far = Infinity
        for (const p of this._pieces()) {
            if (['Path', 'Corn', 'Square'].includes(p.name)) continue
            const up = p.name === 'House' ? this._place(g.id)!.up * 0.7 : p.name === 'Barn' ? 5 : p.name === 'Fence' ? 0.9 : p.name === 'Bed' || p.name === 'Kitchen bed' ? 0.5 : p.name === 'Tree' || p.name === 'Apple tree' || p.name === 'fruit' ? 3.2 : GARDEN[p.name]?.size[2] ?? 1, [w, d] = p.name === 'House' ? [p.wide - 1, p.deep - 1] : this._reach(p), y = p.y ?? 0
            box.min.set(p.x - w / 2, y, p.z - d / 2)
            box.max.set(p.x + w / 2, y + up, p.z + d / 2)
            if (!ray.intersectBox(box, hit)) continue
            const off = hit.distanceTo(ray.origin)
            if (off < far) { far = off; best = p.name === 'House' || p.name === 'Barn' ? null : p.id ?? null }
        }
        return best
    }
    /** it is taken out of the garden; its place stays free */
    private _weed() { const id = this._inner; this._inner = null; if (id && this._picked !== null) { this._step(() => this._edit.look(this._picked!, NOT + id, 1)); this._d.game.town.stays(this._picked); this._draw() } }
    private _say(text: string) { this._said.textContent = text; this._said.hidden = false; this._saidAt = performance.now() }
    /** each frame: the ring and the words stay with the thing */
    step() {
        if (!this.on) return
        const now = performance.now(), dt = Math.min(0.1, (now - this._stepped) / 1000), p = this._press
        this._stepped = now
        if (now - this._saidAt > 6000) this._said.hidden = true
        // (held still the brush goes on: more trees, higher ground)
        if (p?.what === 'plant' && now - this._then > 45) { this._then = now; this._plant() }
        if (p?.what === 'ground' && this._on && (this._tool === 'raise' || this._tool === 'dig') && now - this._then > 90) { this._then = now; this._d.field.paint(this._tool, this._wide, this._on.x + (Math.random() - 0.5) * 0.01, this._on.z, true); this._shows(this._on.x, this._on.z) }
        // (the rock grows under the brush)
        if (p?.what === 'ground' && this._tool === 'rock' && this._line.length !== this._drew && now - this._then > 80) { this._then = now; this._drew = this._line.length; this._d.game.painting() }
        this._shaper.step(dt)
        if (this._brush.step(dt)) this._d.viewer.setDirty()
        const at = this._picked === null || this._adds || this._tool ? null : this._place(this._picked)
        // (while nobody does anything)
        if (!p && !this._gripped && now - this._began > 2500 && !this._warmed) { const {x, z} = this._d.camera.target; this._warmed = this._live.warms(this._d.game.root, x, this._high(x, z) - 1, z); this._stirred() }
        this._grip(at, dt)
        if (!this._goes && !this._adds) { const q = this._piece(this._inner); if (at && q) { const [x, z] = onLand({x: at.x, z: at.z, rot: at.t.sort === 'building' ? at.t.it.rot : 0}, q.x, q.z); this._ring(x, z, Math.max(...this._reach(q)) / 2 + 0.35, null) } else if (at && !this._gripped) this._ring(at.x, at.z, at.wide, at.turn); else this._marks.visible = false }
        this._tips.hidden = !at || !!this._goes
        if (at) { const q = this._piece(this._inner), [qx, qz] = q ? onLand({x: at.x, z: at.z, rot: at.t.sort === 'building' ? at.t.it.rot : 0}, q.x, q.z) : [at.x, at.z], [x, y] = this._dot(qx, this._high(at.x, at.z) + (q ? (q.y ?? 0) + Math.min(2.6, GARDEN[q.name]?.size[2] ?? 1.2) + 0.4 : at.up), qz), r = this._root.getBoundingClientRect(); this._tips.style.transform = `translate(${Math.round(Math.min(r.width - 110, Math.max(110, x - r.left)))}px, ${Math.round(Math.max(120, y - r.top))}px) translate(-50%, -100%)` }
    }
    /** `name`: its picture (then the words are its tip), or none (then the words) */
    private _button(name: string, text: string, f: () => void, on = false, tip = text) { const b = make('button', 's-button', name ? sign(name) : text) as HTMLButtonElement; b.type = 'button'; b.title = tip; b.setAttribute('aria-label', text); b.setAttribute('aria-pressed', String(on)); b.onclick = () => { f(); this._draw() }; return b }
    private _slide(label: string | Node, v: number, lo: number, hi: number, by: number, f: (v: number) => void, say = (n: number) => String(+n.toFixed(2)), done?: () => void) {
        const i = make('input') as HTMLInputElement, o = make('output', '', say(v))
        Object.assign(i, {type: 'range', min: String(lo), max: String(hi), step: String(by), value: String(v)})
        // (at once while it is moved, and all of it one step to take back)
        let mine = false
        // (the slider that is seen may be an older one that took this one's place: keep-dom.ts)
        i.oninput = e => {
            const el = e.currentTarget as HTMLInputElement, to = +el.value
            el.parentElement!.querySelector('output')!.textContent = say(to)
            if (mine) { this._order.pop(); this._edit.undo() }
            const n = this._order.length
            f(to)
            el.parentElement!.querySelector('output')!.textContent = say(to)
            mine = this._order.length > n
            this._stirred()
        }
        i.onchange = () => { mine = false; this._undoable(); done?.() }
        return make('label', 's-slide', make('span', '', label), i, o)
    }
    private _choose<T extends string | number>(label: string, now: T, all: [T, string][], f: (v: T) => void) { return make('div', 's-choose', make('span', '', label), make('div', '', ...all.map(([v, n]) => { const b = make('button', '', n) as HTMLButtonElement; b.type = 'button'; b.setAttribute('aria-pressed', String(v === now)); b.onclick = () => { f(v); this._stirred(); this._draw() }; return b }))) }
    private _back: HTMLButtonElement | null = null
    private _mapping = false
    private _going = false
    /** all the maps, each its picture; and this one in another shape */
    private _maps(): HTMLElement {
        const {all, now} = this._d.lands, at = now(), go = async(land: string, seed?: number) => {
            if (this._going) return
            this._going = true
            this._root.classList.add('wait')
            try { await this._d.lands.go(land, seed) } catch (e) { console.error(e); this._say('That map could not be opened.') } finally { this._going = false; this._root.classList.remove('wait'); this._draw() }
        }
        const shape = (text: string, seed: number, tip: string) => { const b = this._button('', text, () => { void go(at.land, seed) }, false, tip) as HTMLButtonElement; b.disabled = seed < 1; return b }
        return make('div', 's-maps', make('div', 's-lands', ...all.map(m => { const b = this._tile('land-' + m.id, m.name, () => { if (m.id === at.land) this._mapping = false; else { void go(m.id).then(() => { this._mapping = false; this._draw() }) } }, m.id === at.land); b.append(make('span', '', m.name)); return b })),
            make('div', 's-row', make('span', '', 'Shape ' + at.seed), shape('◀', at.seed - 1, 'The shape before'), shape('Another shape ▶', at.seed + 1, 'The same map, made another way')))
    }
    /** a town's name, to be written over; empty: its first one again */
    private _named({id, name}: {id: number, name: string}) {
        const i = make('input', 's-name') as HTMLInputElement
        Object.assign(i, {type: 'text', value: name, maxLength: LONGEST, spellcheck: false, autocomplete: 'off'})
        i.setAttribute('aria-label', 'Name of the town')
        i.onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') (e.currentTarget as HTMLInputElement).blur() }
        i.onchange = e => { const own = e.currentTarget as HTMLInputElement, to = own.value.trim().slice(0, LONGEST); if (to !== name) { this._step(() => this._edit.name(id, to || undefined)); own.value = this._towns.find(t => t.id === id)?.name ?? to; this._undoable() } }
        return i
    }
    private _undoable() { if (this._back) this._back.disabled = !this._order.length; const again = this._root.querySelector<HTMLButtonElement>('.s-redo'); if (again) again.disabled = !this._again.length }
    /** a picture of the thing itself; its name over it when one points at it */
    private _tile(id: string, text: string, f: (e: MouseEvent) => void, on = false) {
        const b = make('button', 's-tile') as HTMLButtonElement, i = make('img') as HTMLImageElement
        Object.assign(i, {src: picture(id), alt: '', draggable: false, loading: 'lazy'})
        b.type = 'button'
        b.setAttribute('aria-label', text)
        b.setAttribute('aria-pressed', String(on))
        b.append(i)
        b.onclick = e => { f(e); this._tip.hidden = true; this._draw() }
        b.onpointerenter = e => { if (e.pointerType !== 'mouse') return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), o = this._root.getBoundingClientRect(); this._tip.textContent = text; this._tip.hidden = false; this._tip.style.transform = `translate(${Math.round(r.left - o.left + r.width / 2)}px, ${Math.round(r.top - o.top - 8)}px) translate(-50%, -100%)` }
        b.onpointerleave = () => { this._tip.hidden = true }
        return b
    }
    /** a brush: its drawing, its name under it */
    private _tool_(t: BrushTool | Shaping, name: string, on: boolean, f: () => void) {
        const b = make('button', 's-brush') as HTMLButtonElement
        b.type = 'button'
        b.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">${DRAWING[t]}</svg>`
        b.append(make('span', '', name))
        b.setAttribute('aria-pressed', String(on))
        b.onclick = () => { f(); this._draw() }
        return b
    }
    private _kindTile(text: string, svg: string, f: () => void, on: boolean) { const b = this._button('', text, f, on); b.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">${svg}</svg>`; return b }
    private _tip = make('div', 's-tip')
    private _step(f: () => void) { f(); this._ordered({ground: false}) }

    private _draw() {
        if (!this.on) return
        const d = this._d, play = d.game.play, sides: [number, string][] = [[0, 'Yours'], ...play.state.rivals.map(r => [r.id, r.name] as [number, string])]
        const undo = this._back = this._button('back', 'Take back', () => this._undo()) as HTMLButtonElement
        const redo = this._button('back', 'Again', () => this._redo(), false, 'Do it again (Shift+Ctrl+Z)')
        redo.classList.add('s-redo')
        this._undoable()
        const lands = this._button('', 'Maps', () => { this._mapping = !this._mapping }, this._mapping, 'Another map')
        lands.innerHTML = LANDS
        const top = make('div', 's-top', make('b', '', 'Sandbox'), lands, undo, redo, this._button('play', 'Play on', () => this.leave()))
        // over the thing: what to do with it
        const at = this._picked === null ? null : this._place(this._picked), side = make('div', 's-side')
        this._tips.replaceChildren()
        if (at && !this._adds && !this._tool) {
            const t = at.t, id = this._picked!, home = t.sort === 'building' && isHome(t.it.look), town = t.sort === 'building' && t.it.type === 'hall' && !t.it.owner ? this._towns.find(q => q.id === id) : undefined, name = home ? 'Cottage' : t.sort === 'building' ? title(ITEM_OF[t.it.type]) : t.sort === 'person' ? title(play.kindOf(t.it.type)) : t.sort === 'set' ? THINGS[t.it.item].name : {tree: 'Tree', berry: 'Berry bush', stone: 'Stone', ore: 'Ore', deer: 'Deer'}[t.it.type as Gives]
            const inner = this._piece(this._inner)
            if (inner) this._tips.append(make('div', 's-row', this._button('delete', 'Take away', () => this._weed(), false, `Take away: ${(NAMED[inner.name] ?? inner.name).toLowerCase()} (Delete)`)))
            else this._tips.append(make('div', 's-row', this._button('box', 'Copy', () => this._copy(), false, 'Another one like it (D)'), ...t.sort === 'set' ? [this._button('reseed', 'Other', () => this._step(() => this._edit.reset(id, {seed: t.it.seed + 1})), false, 'Another one of its kind')] : t.sort === 'building' && !this._edit.first(t.it) ? [this._button('reseed', 'Other', () => { if (home) this._otherHome(id); else this._step(() => this._edit.another(id)) }, false, 'Another one of its kind')] : [], this._button('delete', 'Remove', () => this._remove(), false, 'Take it away (Delete)')))
            // beside it: what it is like
            const first = t.sort === 'building' && !!this._edit.first(t.it), own = t.sort === 'nature' || t.sort === 'set' ? null : t.it, looks = t.sort === 'building' ? {...play.world.grammarParams(t.it)} : {}
            this._card.replaceChildren(town ? this._named(town) : make('h3', '', name),
                ...own && !first && sides.length > 1 ? [this._choose('Whose', own.owner, sides, v => this._step(() => this._edit.whose(id, v)))] : [],
                ...t.sort === 'building' && !first && !home ? [
                    this._choose('Age', Math.round(looks.Age), [[0, 'Timber'], [1, 'Tile'], [2, 'Glass'], [3, 'Tower']], v => this._step(() => this._edit.look(id, 'Age', v))),
                    this._choose('People', Math.round(looks.Culture), [[0, 'Lowland'], [1, 'Northern'], [2, 'Southern']], v => this._step(() => this._edit.look(id, 'Culture', v))),
                    ...'Level' in looks && !['wall', 'gate', 'farm'].includes(t.it.type) ? [this._slide('Built up', looks.Level, 0, 3, 1, v => this._step(() => this._edit.look(id, 'Level', v)))] : [],
                    this._slide('Wealth', looks.Riches ?? 0.4, 0, 1, 0.1, v => this._step(() => this._edit.look(id, 'Riches', v)), n => Math.round(n * 100) + '%')] : [],
                ...own ? [this._slide('Health', own.hp / (own.kind === 'building' ? own.maxHp : play.world.maxHp(own)), 0.05, 1, 0.05, v => this._step(() => this._edit.health(id, v)), n => Math.round(n * 100) + '%')] : [],
                ...t.sort === 'nature' && t.part >= 0 ? [this._slide('Size', t.as.size, 0.3, 2.2, 0.05, v => { const was = d.game.nature.of(t.part).size; d.game.nature.sized(t.part, v); this._step(() => this._edit.changed(() => d.game.nature.sized(t.part, was), () => d.game.nature.sized(t.part, v))) })] : [])
            side.append(this._card)
        }
        // below: what can be added
        const take = (a: Adds | null) => { this._shaper.stop(); this._tool = null; this._picked = null; this._next = null; this._adds = a; this._hand(null); this._brush.hide() }
        const add = (a: Adds, id: string, text: string) => { const same = JSON.stringify(a) === JSON.stringify(this._adds); return this._tile(id, text, () => take(same ? null : a), same) }
        // (kinds of trees: with Shift or Ctrl held, or once the mix is on, more than one)
        const kind = this._kind, kinds = kind === 'tree' ? d.game.nature.species() : [], paints = PAINTED[kind], now = this._adds && 'grows' in this._adds && this._adds.grows === kind ? this._adds.looks : []
        const rock = (id: string, name: string) => { const on = this._tool === 'rock' && this._like === id; return this._tile('painted-' + id, name, () => { take(null); if (!on) { this._tool = 'rock'; this._like = id } }, on) }, clears = this._tool === 'rock' && this._like === 'none'
        const one = (id: string) => this._tile(id, title(id.replace(/-tree$/, '')), e => {
            const more = e.shiftKey || e.ctrlKey || e.metaKey || now.length > 1, looks = more ? now.includes(id) ? now.filter(l => l !== id) : [...now, id] : now.includes(id) ? [] : [id]
            void d.game.nature.ready(looks, kind)
            take(looks.length ? {grows: kind, looks} : null)
        }, now.includes(id))
        const whose = sides.length > 1 ? [this._choose('For', this._owner, sides, v => { this._owner = v })] : [], [hour, season] = d.time.get(), s = play.state.stock
        const body: Record<Tab, () => Node[]> = {
            build: () => [...whose, add({type: 'hall', town: true}, 'town-centre', 'Another town'), add({type: 'house', home: true}, PLOT, 'Cottage'), ...BUILT.map(t => add({type: t}, ITEM_OF[t], title(ITEM_OF[t])))],
            nature: () => [
                ...paints || clears ? [this._slide('Brush', this._broad, 2, 20, 0.5, v => { this._broad = v }, n => n + ' m')] : [this._slide('Brush', this._spread, 0, 30, 1, v => { this._spread = v; this._next = null; this._hand(null); this._brush.hide() }, n => n < 2 ? 'one' : n + ' m', () => { this._draw() }),
                    ...this._spread >= 2 ? [this._slide('Thick', this._thick, 0, 1, 0.05, v => { this._thick = v }, n => Math.round(n * 100) + '%')] : []],
                ...kind === 'stone' && !clears ? [this._slide(make('span', 's-of', sign('ore'), 'Ore in it'), this._ore, 0, 0.6, 0.05, v => { this._ore = v }, n => Math.round(n * 100) + '%')] : [],
                make('div', 's-kinds', ...NATURE.map(([k, n, svg]) => this._kindTile(n, svg, () => { this._kind = k; take(null) }, k === kind && !clears)), this._button('delete', 'Clear', () => { take(null); if (!clears) { this._tool = 'rock'; this._like = 'none' } }, clears, 'Take away what the brush goes over')), make('i', 's-gap'),
                ...kinds.length ? [this._tile('tree-grove', 'All kinds mixed', () => { void d.game.nature.ready(kinds, kind); take(now.length === kinds.length ? null : {grows: kind, looks: [...kinds]}) }, now.length > 0 && now.length === kinds.length)] : [],
                ...kinds.map(one), ...paints?.map(([id, n]) => rock(id, n)) ?? [], ...kind === 'deer' ? [add({grows: 'deer', looks: []}, 'deer', 'Deer')] : []],
            things: () => (['way', 'yard', 'room'] as const).flatMap((of, k) => [...k ? [make('i', 's-gap')] : [], ...Object.entries(THINGS).filter(([, w]) => w.of === of).map(([id, w]) => this._tile('thing-' + id, w.name, () => { const same = !!this._adds && 'puts' in this._adds && this._adds.puts === id; take(same ? null : {puts: id}); /* (its front to the one who looks) */ this._angle0 = Math.PI - this._d.controls.goal.yaw; this._lies = true }, !!this._adds && 'puts' in this._adds && this._adds.puts === id))]),
            people: () => [...whose, ...PEOPLE.map(k => add({kind: k}, k, title(k)))],
            ground: () => {
                const h = this._shaper, sized = this._slide('Size', h.size, 0, 1, 0.01, v => { h.size = v }, () => this._across())
                sized.dataset.of = 'size'
                return [...(Object.keys(SHAPINGS) as Shaping[]).map(k => { const b = this._tool_(k, SHAPINGS[k].name, h.how === k, () => { this._shapes(k) }); b.title = `${SHAPINGS[k].does} (${SHAPINGS[k].key}; Shift: ${SHAPINGS[SHAPINGS[k].other].name.toLowerCase()})`; return b }), make('i', 's-gap'),
                    ...GROUND.flatMap((g, k) => [...k ? [make('i', 's-gap')] : [], ...g.map(([t, n]) => this._tool_(t, n, this._tool === t, () => { const same = this._tool === t; take(null); this._tool = same ? null : t }))]),
                    ...h.how ? [sized, h.how === 'cliff' ? this._slide('Height', h.high, 1, 20, 0.5, v => { h.high = v }, n => n + ' m') : this._slide('Strength', h.strength, 0.05, 1, 0.05, v => { h.strength = v }, n => Math.round(n * 100) + '%')] : [this._slide('Width', this._wide, 1, 24, 0.5, v => { this._wide = v }, n => n + ' m')]]
            },
            sky: () => [this._slide('Hour', hour, 0, 24, 0.25, v => d.time.set(v, d.time.get()[1]), n => `${Math.floor(n)}:${String(Math.round(n % 1 * 60)).padStart(2, '0')}`), this._slide('Season', season, 0, 4, 0.05, v => d.time.set(d.time.get()[0], v), n => ['Spring', 'Summer', 'Autumn', 'Winter'][Math.floor(n) % 4]), this._slide('Rain', d.time.rain, 0, 1, 0.05, v => { d.time.rain = v }, n => n ? Math.round(n * 100) + '%' : 'none'),
                make('div', 's-stores', make('b', '', 'Your stores'), ...(['food', 'wood', 'stone', 'ore'] as const).map(k => this._slide(make('span', 's-of', sign(k), title(k)), s[k], 0, 5000, 50, v => this._step(() => this._edit.stock(k, v)))))],
        }
        // (what is in the hand can be turned: drawn while it is put down, or by this)
        const turn = this._tab === 'build' || this._tab === 'things' || this._tab === 'people' || this._tab === 'nature' && !paints && !clears && this._spread < 2 ? [this._button('turn', 'Turn', () => this._quarter(), false, 'Turn it (R), or draw as you put it down') as HTMLButtonElement] : []
        for (const b of turn) { b.append(' Turn'); b.disabled = !this._adds }
        if (this._mapping) side.replaceChildren(this._maps())
        const scrolled = this._root.querySelector('.s-list')?.scrollLeft ?? 0
        const tabs = make('div', 's-tabs', ...TABS.map(([k, n, i]) => this._button(i, n, () => { this._tab = k; take(null) }, this._tab === k)))
        // (sliders and choices apart from the things themselves: on a phone they have a row of their own)
        const all = body[this._tab](), sets = (e: Node) => /\bs-(slide|choose)\b/.test((e as HTMLElement).className)
        tabs.style.setProperty('--at', String(TABS.findIndex(([k]) => k === this._tab)))
        // (what is there stays and changes: so it can move)
        const list_ = make('div', 's-list', ...all.filter(e => !sets(e)))
        list_.dataset.k = 'list ' + this._tab
        children(this._root, [top, side, this._tips, this._said, make('div', 's-foot', tabs, list_, make('div', 's-set', ...all.filter(sets), ...turn)), this._tip])
        this._back = this._root.querySelector<HTMLButtonElement>('.s-top [aria-label="Take back"]')
        this._undoable()
        this._tip.hidden = true
        // (a wheel goes along it; where it goes on it fades)
        const list = this._root.querySelector<HTMLElement>('.s-list')!, ends = () => { list.classList.toggle('before', list.scrollLeft > 4); list.classList.toggle('after', list.scrollLeft < list.scrollWidth - list.clientWidth - 4) }
        list.scrollLeft = scrolled
        list.onscroll = ends
        list.onwheel = e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { list.scrollLeft += e.deltaY; e.preventDefault() } }
        ends()
    }
}
