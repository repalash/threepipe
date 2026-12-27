import {Color, type Object3D, Vector2, Vector3} from 'threepipe'
import {TOUCH} from './ui/touch.js'
import {BUILDINGS, type BuildingType, TILE, UNITS} from './sim/defs.js'
import {heightAt} from './sim/map.js'
import {type Entity, faceRot, lineTiles, type Unit} from './sim/world.js'
import type {Game} from './game.js'
import {UnitsView} from './view/units.js'
import {Outliner, type P2, PaintGrid} from '../grammar-draw/outline.js'
import {spinePath, WALL_SPINE} from '../grammar-draw/spine.js'
import type {DrawCheck} from './sim/world.js'

// Mouse, keyboard and touch: select (click, shift-click, box, double-click for all of a type on screen), command
// (right-click: move, gather, attack, build, repair, rally; shift queues), place buildings (a ghost that shows where it
// fits, R turns it, walls by dragging a line), control groups (Ctrl+1..9, then 1..9; twice centres), the camera
// (right-, middle- or space-drag and a trackpad's two-finger scroll pan, a pinch or the wheel zooms, Alt-drag turns), and on a touch screen: drag pans, tap selects, a long press commands,
// two fingers zoom and turn.

export interface Placing {
    type: BuildingType, rot: number, from?: [number, number], manual?: boolean
    /** on a touch screen: where a tap put the preview (screen point), waiting for ✓ (or a second tap on it) */
    pending?: {x: number, y: number}
}

/**
 * A drawing with the placement tool (the grammar-draw example's strokes, examples/grammar-draw): a field or a house lot
 * painted as an island (its outline snapped and filleted; its tiles those inside it), a wall along a stroke (snapped to
 * the 8 directions, its tiles along the path); checked by the world's rules as it is drawn
 */
interface Drawing {
    type: BuildingType
    points: P2[]
    grid?: PaintGrid
    cells: number[]
    outline?: P2[]
    path?: [number, number][]
    check?: DrawCheck
    moved: boolean
}

/** Whether a point is inside a polygon (even-odd) */
function inside(p: P2, poly: P2[]) {
    let c = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j]
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c
    }
    return c
}

/** The lots' brush (m) */
const BRUSH = 2.4

const HOVER = new Color('#e8e4d8'), GREEN = new Color('#7be07b'), RED = new Color('#ff5a4a'), YELLOW = new Color('#ffd24a'), WHITE = new Color('#ffffff'), BLUE = new Color('#7ab8ff')

export class Input {
    selection = new Set<number>()
    groups = new Map<number, number[]>()
    placing: Placing | null = null
    /** a drawing under way (a drag with the placement tool) */
    drawing: Drawing | null = null
    private _outliner = new Outliner({directions: 8, turnCost: 4.5, fillet: 0.6, minArea: 4, step: 0.25})
    private _drawTip = Object.assign(document.createElement('div'), {id: 'gc-drawtip'})
    /** the next left click is an attack-move (A) */
    attackMove = false
    hover: Entity | undefined
    ground: Vector3 | null = null
    onChange: () => void = () => {}
    onHotkey: (key: string, e: KeyboardEvent) => boolean = () => false
    private _down: {x: number, y: number, button: number, t: number, panning: boolean, rotating: boolean} | null = null
    private _boxEl: HTMLDivElement
    private _lastClick = {t: 0, type: '' as string}
    private _lastGroup = {n: -1, t: 0}
    private _touches = new Map<number, {x: number, y: number}>()
    private _touchStart: {x: number, y: number, t: number, moved: boolean} | null = null
    private _longPress: ReturnType<typeof setTimeout> | null = null
    private _pinch: {d: number, a: number, cx: number, cy: number, twist: number, turning: boolean} | null = null
    private _pointer = new Vector2(-1, -1)
    boxMode = false
    private _preview?: Object3D
    private _previewKey = ''

    constructor(private _game: Game, private _canvas: HTMLCanvasElement) {
        this._boxEl = document.createElement('div')
        this._boxEl.id = 'gc-box'
        document.body.appendChild(this._boxEl)
        _canvas.addEventListener('contextmenu', e => e.preventDefault())
        _canvas.addEventListener('pointerdown', this._onDown)
        window.addEventListener('pointermove', this._onMove)
        window.addEventListener('pointerup', this._onUp)
        window.addEventListener('keydown', this._onKey)
        window.addEventListener('keyup', this._onKeyUp)
        _canvas.addEventListener('touchstart', e => e.preventDefault(), {passive: false})
    }

    dispose() {
        this._canvas.removeEventListener('pointerdown', this._onDown)
        window.removeEventListener('pointermove', this._onMove)
        window.removeEventListener('pointerup', this._onUp)
        window.removeEventListener('keydown', this._onKey)
        window.removeEventListener('keyup', this._onKeyUp)
        this._boxEl.remove()
    }

    get world() {
        return this._game.world
    }

    // ── Picking

    /** The ground point under a screen point (a march along the ray over the heights, then a bisection) */
    groundAt(cx: number, cy: number): Vector3 | null {
        const rect = this._canvas.getBoundingClientRect()
        const cam = this._game.viewer.scene.mainCamera
        const ndc = new Vector3((cx - rect.left) / rect.width * 2 - 1, -(cy - rect.top) / rect.height * 2 + 1, 0.5)
        const o = cam.position.clone()
        const d = ndc.unproject(cam).sub(o).normalize()
        const m = this.world.map
        const h = (p: Vector3) => p.y - Math.max(m.waterLevel - 0.15, heightAt(m, p.x, p.z))
        const prev = o.clone(), p = o.clone()
        for (let t = 0; t < 900; t += 1) {
            p.copy(o).addScaledVector(d, t)
            if (h(p) < 0) {
                let a = Math.max(0, t - 1), b = t
                for (let k = 0; k < 12; k++) {
                    const mid = (a + b) / 2
                    if (h(prev.copy(o).addScaledVector(d, mid)) < 0) b = mid
                    else a = mid
                }
                return o.clone().addScaledVector(d, b)
            }
        }
        return null
    }

    private _screenOf(x: number, y: number, z: number): [number, number] {
        const rect = this._canvas.getBoundingClientRect()
        const v = new Vector3(x, y, z).project(this._game.viewer.scene.mainCamera)
        return [(v.x + 1) / 2 * rect.width + rect.left, (1 - v.y) / 2 * rect.height + rect.top]
    }

    /** The unit under a screen point (its body's middle within ~22 px), else the building or resource on the tile */
    /** The selected unit of mine nearest the point on the screen within `r` px (where it is drawn now), if any */
    pickSelected(cx: number, cy: number, r: number): Unit | undefined {
        const w = this.world, g = this._game
        let best: Unit | undefined, bd = r * r
        for (const id of this.selection) {
            const u = w.units.get(id)
            if (!u || u.owner !== g.me || u.inside !== undefined) continue
            const [x, z] = UnitsView.at(u, 1)
            const [sx, sy] = this._screenOf(x, heightAt(w.map, x, z) + (UNITS[u.type].cls === 'cavalry' ? 1.6 : 1.0), z)
            const d = (sx - cx) ** 2 + (sy - cy) ** 2
            if (d < bd) { bd = d; best = u }
        }
        return best
    }

    pick(cx: number, cy: number): Entity | undefined {
        const w = this.world, g = this._game
        let best: Unit | undefined, bd = 26 * 26
        const me = w.players[g.me]
        for (const u of w.units.values()) {
            if (u.inside !== undefined) continue
            if (u.owner !== g.me && !g.reveal && !me.visible[Math.floor(u.z / TILE) * w.map.w + Math.floor(u.x / TILE)]) continue
            const [x, z] = UnitsView.at(u, 1)
            const [sx, sy] = this._screenOf(x, heightAt(w.map, x, z) + (UNITS[u.type].cls === 'cavalry' ? 1.6 : 1.0), z)
            const d = (sx - cx) ** 2 + (sy - cy) ** 2
            if (d < bd) { bd = d; best = u }
        }
        if (best) return best
        // deer
        for (const n of w.nodes.values()) {
            if (n.type !== 'deer') continue
            const [sx, sy] = this._screenOf(n.x, heightAt(w.map, n.x, n.z) + 0.8, n.z)
            if ((sx - cx) ** 2 + (sy - cy) ** 2 < 20 * 20) return n
        }
        // a resource by its body on the screen (a click on an outcrop's top or a tree's crown falls on the ground behind it):
        // the nearest within 18 px of its body, near the camera
        let node: Entity | undefined, nd = 18 * 18
        const cam = g.camera
        for (const n of w.nodes.values()) {
            if (n.type === 'deer' || n.amount <= 0 || Math.abs(n.x - cam.x) > cam.distance * 1.4 || Math.abs(n.z - cam.z) > cam.distance * 1.4) continue
            if (!me.explored[n.tz * w.map.w + n.tx] && !g.reveal) continue
            // (along its body, from its foot to its top: the nearest of a few points)
            const y0 = heightAt(w.map, n.x, n.z), top = n.type === 'tree' ? 4.5 : n.type === 'berry' ? 1.4 : 1.8
            for (const f of [0.1, 0.4, 0.7, 1]) {
                const [sx, sy] = this._screenOf(n.x, y0 + top * f, n.z)
                const d = (sx - cx) ** 2 + (sy - cy) ** 2
                if (d < nd) { nd = d; node = n }
            }
        }
        const p = this.groundAt(cx, cy)
        if (!p) return node
        const tx = Math.floor(p.x / TILE), tz = Math.floor(p.z / TILE)
        const onTile = w.entityAtTile(tx, tz)
        if (node && onTile?.kind !== 'building') return node
        const e = onTile
        if (e && e.kind === 'building' && e.owner !== g.me && !me.explored[tz * w.map.w + tx] && !g.reveal) return undefined
        // a tall building: its roof over a tile behind it (look up the column)
        if (!e) {
            for (let k = 1; k < 6; k++) {
                const q = this.groundAt(cx, cy + k * 12)
                if (!q) break
                const b = w.entityAtTile(Math.floor(q.x / TILE), Math.floor(q.z / TILE))
                if (b?.kind === 'building') return b
            }
        }
        return e
    }

    // ── Selection

    selected(): Entity[] {
        const out: Entity[] = []
        for (const id of this.selection) {
            const e = this.world.entities.get(id)
            if (e && !(e.kind === 'unit' && e.inside !== undefined)) out.push(e)
            else this.selection.delete(id)
        }
        return out
    }

    selectedUnits(): Unit[] {
        return this.selected().filter((e): e is Unit => e.kind === 'unit' && e.owner === this._game.me)
    }

    select(ids: number[], add = false) {
        if (!add) this.selection.clear()
        for (const id of ids) this.selection.add(id)
        if (ids.length) {
            this._game.audio?.play('select', undefined, undefined, 0.5)
            const u = this.world.units.get(ids[0])
            if (u && u.owner === this._game.me && UNITS[u.type].cls !== 'siege') this._game.audio?.voice('select', voicePitch(u.type))
        }
        this.onChange()
    }

    private _boxSelect(x0: number, y0: number, x1: number, y1: number, add: boolean) {
        const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)]
        const w = this.world, ids: number[] = []
        for (const u of w.units.values()) {
            if (u.owner !== this._game.me || u.inside !== undefined) continue
            const [sx, sy] = this._screenOf(u.x, heightAt(w.map, u.x, u.z) + 1, u.z)
            if (sx >= ax && sx <= bx && sy >= ay && sy <= by) ids.push(u.id)
        }
        // soldiers before villagers: a box over an army and a few Folk selects the army
        const mil = ids.filter(id => w.units.get(id)!.type !== 'folk')
        this.select(mil.length ? mil : ids, add)
    }

    /** All the player's units of a type on screen */
    private _selectType(type: string, add: boolean) {
        const rect = this._canvas.getBoundingClientRect(), w = this.world, ids: number[] = []
        for (const u of w.units.values()) {
            if (u.owner !== this._game.me || u.type !== type) continue
            const [sx, sy] = this._screenOf(u.x, heightAt(w.map, u.x, u.z) + 1, u.z)
            if (sx >= rect.left && sx <= rect.right && sy >= rect.top && sy <= rect.bottom) ids.push(u.id)
        }
        for (const b of w.buildings.values()) {
            if (b.owner !== this._game.me || b.type !== type) continue
            const [sx, sy] = this._screenOf(b.x, b.y, b.z)
            if (sx >= rect.left && sx <= rect.right && sy >= rect.top && sy <= rect.bottom) ids.push(b.id)
        }
        this.select(ids, add)
    }

    // ── Commands

    /** The right-click: what the selection does with what is under the point */
    command(cx: number, cy: number, queue: boolean) {
        const g = this._game, w = this.world
        const p = this.groundAt(cx, cy)
        if (!p) return
        const target = this.pick(cx, cy)
        const units = this.selectedUnits()
        const sel = this.selected()
        if (!units.length) {
            // buildings: their rally point
            for (const b of sel) if (b.kind === 'building' && b.owner === g.me && BUILDINGS[b.type].trains) {
                w.command({c: 'rally', p: g.me, building: b.id, x: p.x, z: p.z, target: target && target.kind !== 'unit' ? target.id : undefined})
            }
            g.fx.marker(p.x, p.y, p.z, '#ffd24a')
            return
        }
        const ids = units.map(u => u.id)
        if (this.attackMove) {
            w.command({c: 'move', p: g.me, ids, x: p.x, z: p.z, attack: true, queue})
            this.attackMove = false
            g.fx.marker(p.x, p.y, p.z, '#ff6a4a')
            g.audio?.play('order-attack')
            g.audio?.voice('attack', voicePitch(units[0].type))
            return
        }
        w.command({c: 'smart', p: g.me, ids, x: p.x, z: p.z, target: target?.id, queue})
        const hostile = target && target.kind !== 'node' && w.enemies(g.me, target.owner)
        g.fx.marker(target && target.kind !== 'unit' ? target.x : p.x, p.y, target && target.kind !== 'unit' ? target.z : p.z, hostile ? '#ff6a4a' : target ? '#ffd24a' : '#7be07b')
        g.audio?.play(hostile ? 'order-attack' : 'order', undefined, undefined, 0.6)
        if (UNITS[units[0].type].cls !== 'siege') g.audio?.voice(hostile ? 'attack' : 'order', voicePitch(units[0].type))
    }

    startPlacing(type: BuildingType) {
        this.placing = {type, rot: 0}
        this.attackMove = false
    }

    /** The tile the ghost's corner is on for the pointer */
    private _placeTile(p: Vector3): [number, number] {
        // until R turns it by hand, a building faces its front to the nearest hall (the town's centre)
        const pl = this.placing!
        if (!pl.manual && pl.type !== 'wall' && pl.type !== 'farm' && pl.type !== 'hall') {
            let hall: {x: number, z: number} | undefined, bd = Infinity
            for (const b of this.world.buildings.values()) if (b.owner === this._game.me && b.type === 'hall') { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; hall = b } }
            if (hall && bd > 4) pl.rot = faceRot(p.x, p.z, hall.x, hall.z)
        }
        const [fw, fh] = this.world.footprint(pl.type, pl.rot)
        return [Math.round(p.x / TILE - fw / 2), Math.round(p.z / TILE - fh / 2)]
    }

    private _place(cx: number, cy: number, shift: boolean) {
        const p = this.groundAt(cx, cy)
        if (!p || !this.placing) return
        const g = this._game, w = this.world
        const builders = this.selectedUnits().filter(u => u.type === 'folk').map(u => u.id)
        if (this.placing.type === 'wall') return
        const [tx, tz] = this._placeTile(p)
        const check = w.canPlace(g.me, this.placing.type, tx, tz, this.placing.rot)
        const cost = w.costOf(g.me, this.placing.type)
        if (!check.ok) { g.notice(check.reason ?? 'It does not fit there', 'info'); g.audio?.play('error'); return }
        if (!w.canAfford(g.me, cost)) { g.notice('Not enough resources', 'info'); g.audio?.play('error'); return }
        w.command({c: 'build', p: g.me, ids: builders, type: this.placing.type, tx, tz, rot: this.placing.rot, queue: shift})
        if (!shift) this.placing = null
        this.onChange()
    }

    /** A drawing's next point: the island painted (or the stroke extended), its outline, tiles and check again */
    private _drawTo(e: {clientX: number, clientY: number}, d: {x: number, y: number}) {
        const dr = this.drawing!
        if (!dr.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 6) return
        dr.moved = true
        const p = this.groundAt(e.clientX, e.clientY)
        if (!p) return
        const q: P2 = [p.x, p.z], last = dr.points[dr.points.length - 1]
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.3) return
        dr.points.push(q)
        const w = this.world, me = this._game.me
        if (dr.type === 'wall') {
            // the stroke snapped to the 8 directions, its tiles along it in order
            const {path} = spinePath(dr.points, WALL_SPINE)
            const tiles: [number, number][] = [], seen = new Set<number>()
            for (let k = 0; k < path.length - 1; k++) {
                for (const [tx, tz] of lineTiles(Math.floor(path[k][0] / TILE), Math.floor(path[k][1] / TILE), Math.floor(path[k + 1][0] / TILE), Math.floor(path[k + 1][1] / TILE))) {
                    const i = tz * w.map.w + tx
                    if (!seen.has(i)) { seen.add(i); tiles.push([tx, tz]) }
                }
            }
            dr.path = tiles
            dr.check = w.checkWall(me, tiles)
        } else {
            if (!dr.grid) {
                // a window of 80 m round where the drawing began, half-metre cells
                dr.grid = new PaintGrid(160, 160, 0.5, dr.points[0][0] - 40, dr.points[0][1] - 40)
                dr.grid.stamp(dr.points[0], dr.points[0], BRUSH)
            }
            dr.grid.stamp(last, q, BRUSH)
            const islands = this._outliner.islands(dr.grid)
            const is = islands.reduce<typeof islands[number] | undefined>((a, b) => !a || b.area > a.area ? b : a, undefined)
            if (!is) { dr.cells = []; dr.outline = undefined; dr.check = undefined; return }
            dr.outline = is.outline
            // its tiles: those whose centre is inside the outline
            const cells: number[] = []
            const b = is.bounds
            for (let tz = Math.floor(b.z0 / TILE); tz <= Math.floor(b.z1 / TILE); tz++) for (let tx = Math.floor(b.x0 / TILE); tx <= Math.floor(b.x1 / TILE); tx++) {
                if (tx < 0 || tz < 0 || tx >= w.map.w || tz >= w.map.h) continue
                if (inside([(tx + 0.5) * TILE, (tz + 0.5) * TILE], is.outline)) cells.push(tz * w.map.w + tx)
            }
            dr.cells = cells
            dr.check = w.checkLot(me, dr.type as 'farm' | 'house', cells)
        }
        this._showDrawTip(e.clientX, e.clientY)
    }

    private _showDrawTip(x: number, y: number) {
        const dr = this.drawing
        const el = this._drawTip
        if (!el.isConnected) {
            Object.assign(el.style, {position: 'fixed', zIndex: '20', pointerEvents: 'none', padding: '4px 9px', borderRadius: '6px', font: '12px/1.4 system-ui, sans-serif',
                background: 'rgba(30, 26, 20, 0.85)', color: '#f2e8d2', whiteSpace: 'nowrap'})
            document.body.appendChild(el)
        }
        if (!dr?.check) { el.style.display = 'none'; return }
        const c = dr.check, cost = Object.entries(c.cost).map(([r, n]) => `${n} ${r}`).join(', ')
        const what = dr.type === 'wall' ? `Wall · ${c.tiles} pieces` : dr.type === 'farm' ? `Field · ${c.tiles} tiles` : `Homestead lot · ${c.rect ? `${c.rect[2]} × ${c.rect[3]}` : '–'} tiles`
        el.innerHTML = `${what} · ${cost || 'free'}${c.ok ? (c.reason ? ` <span style="color:#ffd24a">(${c.reason}: some skipped)</span>` : '') : ` <span style="color:#ff8a7a">${c.reason}</span>`}`
        el.style.display = 'block'
        el.style.left = x + 16 + 'px'
        el.style.top = y + 14 + 'px'
    }

    /** A drawing let go: its command if it passes (else why not) */
    private _finishDrawing(shift: boolean) {
        const dr = this.drawing!, g = this._game, w = this.world
        this.drawing = null
        this._drawTip.style.display = 'none'
        if (this.placing) this.placing.from = undefined
        const builders = this.selectedUnits().filter(u => u.type === 'folk').map(u => u.id)
        if (!dr.check?.ok) { g.notice(dr.check?.reason ?? 'Draw a larger shape', 'info'); g.audio?.play('error'); return }
        if (dr.type === 'wall') w.command({c: 'wall', p: g.me, ids: builders, from: dr.path![0], to: dr.path![dr.path!.length - 1], path: dr.path, queue: shift})
        else w.command({c: 'lot', p: g.me, ids: builders, type: dr.type as 'farm' | 'house', cells: dr.cells, outline: dr.type === 'farm' ? dr.outline!.map(([x, z]) => [x, z] as [number, number]) : undefined, queue: shift})
        g.audio?.play('place')
        if (!shift) this.placing = null
        this.onChange()
    }

    /** The ghost each frame: the footprint where the building would go, green where it fits, red where not */
    updateGhost() {
        const g = this._game, fx = g.fx
        fx.ghost.visible = false
        if (this._preview) this._preview.visible = false
        if (!this.placing || this._pointer.x < 0) return
        // a touch screen has no hover: the preview stands where a tap put it, and none before
        if (TOUCH && !this.placing.pending && !this.drawing?.moved) return
        const at = TOUCH && this.placing.pending ? this.placing.pending : this._pointer
        const w = this.world
        if (this.drawing?.moved) {
            // a drawing: its tiles (the house's rectangle brighter), green when it passes, red when not
            const dr = this.drawing, colour = dr.check?.ok ? GREEN : RED
            const tiles = dr.type === 'wall' ? (dr.path ?? []).map(([x, z]) => z * w.map.w + x) : dr.cells
            for (const i of tiles) {
                const tx = i % w.map.w, tz = (i - tx) / w.map.w
                const y = heightAt(w.map, (tx + 0.5) * TILE, (tz + 0.5) * TILE)
                fx.frame(fx.ghostEdge, tx * TILE + 0.15, tz * TILE + 0.15, (tx + 1) * TILE - 0.15, (tz + 1) * TILE - 0.15, y + 0.12, colour, dr.type === 'wall' ? 0.3 : 0.12)
            }
            const r = dr.check?.rect
            if (r) fx.frame(fx.ghostEdge, r[0] * TILE, r[1] * TILE, (r[0] + r[2]) * TILE, (r[1] + r[3]) * TILE, heightAt(w.map, (r[0] + r[2] / 2) * TILE, (r[1] + r[3] / 2) * TILE) + 0.2, colour, 0.3)
            // the drawn outline
            // (dots every half metre along it)
            if (dr.outline) for (let k = 0; k < dr.outline.length; k++) {
                const a = dr.outline[k], b = dr.outline[(k + 1) % dr.outline.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5))
                for (let j = 0; j < n; j++) {
                    const x = a[0] + (b[0] - a[0]) * j / n, z = a[1] + (b[1] - a[1]) * j / n
                    fx.ring(x, heightAt(w.map, x, z) + 0.2, z, 0.14, WHITE)
                }
            }
            return
        }
        const p = this.groundAt(at.x, at.y)
        if (!p) return
        const type = this.placing.type
        if (type === 'wall' || this.placing.from) {
            const t1: [number, number] = [Math.floor(p.x / TILE), Math.floor(p.z / TILE)]
            const tiles = this.placing.from ? lineTiles(this.placing.from[0], this.placing.from[1], t1[0], t1[1]).slice(0, 40) : [t1]
            for (const [tx, tz] of tiles) {
                const ok = w.canPlace(g.me, 'wall', tx, tz).ok
                const y = heightAt(w.map, (tx + 0.5) * TILE, (tz + 0.5) * TILE)
                fx.frame(fx.ghostEdge, tx * TILE + 0.1, tz * TILE + 0.1, (tx + 1) * TILE - 0.1, (tz + 1) * TILE - 0.1, y + 0.15, ok ? GREEN : RED, 0.3)
            }
            return
        }
        const [tx, tz] = this._placeTile(p)
        const [fw, fh] = w.footprint(type, this.placing.rot)
        const check = w.canPlace(g.me, type, tx, tz, this.placing.rot)
        const afford = w.canAfford(g.me, w.costOf(g.me, type))
        const colour = check.ok && afford ? GREEN : RED
        let y = 0
        for (let z = tz; z <= tz + fh; z++) for (let x = tx; x <= tx + fw; x++) y = Math.max(y, w.map.heights[Math.min(w.map.h, Math.max(0, z)) * (w.map.w + 1) + Math.min(w.map.w, Math.max(0, x))] ?? 0)
        // the building itself, translucent (once its preview is built), else a box
        const key = type + ':' + this.world.players[g.me].age
        if (this._previewKey !== key) {
            this._previewKey = key
            this._preview?.removeFromParent()
            this._preview = undefined
            g.buildings.preview(type, g.me, fx.ghostMaterial).then(o => {
                if (this._previewKey !== key || !o) return
                this._preview = o
                fx.root.add(o)
            })
        }
        ;(fx.ghostMaterial as any).color.copy(colour)
        if (this._preview) {
            this._preview.visible = true
            this._preview.position.set((tx + fw / 2) * TILE, y, (tz + fh / 2) * TILE)
            this._preview.rotation.set(0, -this.placing.rot * Math.PI / 2, 0)
        } else {
            fx.ghost.visible = true
            const h = type === 'farm' ? 0.3 : type === 'tower' ? 8 : type === 'monument' ? 16 : 3.5
            fx.ghost.position.set((tx + fw / 2) * TILE, y - 0.2, (tz + fh / 2) * TILE)
            fx.ghost.scale.set(fw * TILE - 0.4, h, fh * TILE - 0.4)
            ;(fx.ghost.material as any).color.copy(colour)
        }
        fx.frame(fx.ghostEdge, tx * TILE, tz * TILE, (tx + fw) * TILE, (tz + fh) * TILE, y + 0.1, colour, 0.25)
        // the building's reach: a tower's or the hall's range ring
        const atk = BUILDINGS[type].attack
        if (atk) fx.ring((tx + fw / 2) * TILE, y, (tz + fh / 2) * TILE, atk.range + fw, YELLOW)
    }

    /** Selection rings, bars and outlines each frame */
    drawSelection(alpha: number) {
        const g = this._game, fx = g.fx, w = this.world
        // a move being dragged from the selection (touch): where it will go
        if (this._orderDrag?.to) { const q = this._orderDrag.to; fx.ring(q.x, q.y, q.z, 1.4, GREEN); fx.ring(q.x, q.y, q.z, 0.5, GREEN) }
        for (const e of this.selected()) {
            const own = e.kind !== 'node' && e.owner === g.me
            const enemy = e.kind !== 'node' && w.enemies(g.me, e.owner)
            const c = own ? GREEN : enemy ? RED : YELLOW
            if (e.kind === 'unit') {
                const [x, z] = UnitsView.at(e, alpha)
                const y = heightAt(w.map, x, z)
                fx.ring(x, y, z, UNITS[e.type].radius + 0.35, c)
                fx.bar(x, y + (UNITS[e.type].cls === 'cavalry' ? 3.3 : UNITS[e.type].cls === 'siege' ? 3.4 : 2.5), z, 1.1, e.hp / g.world.maxHp(e), hpColour(e.hp / g.world.maxHp(e)))
            } else if (e.kind === 'building') {
                fx.frame(fx.edges, e.tx * TILE - 0.2, e.tz * TILE - 0.2, (e.tx + e.w) * TILE + 0.2, (e.tz + e.h) * TILE + 0.2, e.y + 0.1, c)
                fx.bar(e.x, e.y + g.buildings.heightOf(e.id) + 1.2, e.z, Math.min(6, e.w * 0.8), e.hp / e.maxHp, hpColour(e.hp / e.maxHp))
                if (e.rally && own) {
                    fx.rally.visible = true
                    fx.rally.position.set(e.rally.x, heightAt(w.map, e.rally.x, e.rally.z), e.rally.z)
                }
                const atk = BUILDINGS[e.type].attack
                if (atk && own) fx.ring(e.x, e.y, e.z, atk.range + e.w, new Color(1, 1, 1).multiplyScalar(0.6))
            } else {
                fx.ring(e.x, heightAt(w.map, e.x, e.z), e.z, 1.3, c)
            }
        }
        // health bars of what was hit lately (own and visible enemies), and the hovered
        const me = w.players[g.me]
        for (const u of w.units.values()) {
            if (this.selection.has(u.id) || w.time - u.hitAt > 3) continue
            if (u.owner !== g.me && !me.visible[Math.floor(u.z / TILE) * w.map.w + Math.floor(u.x / TILE)] && !g.reveal) continue
            const [x, z] = UnitsView.at(u, alpha)
            fx.bar(x, heightAt(w.map, x, z) + 2.5, z, 0.9, u.hp / w.maxHp(u), hpColour(u.hp / w.maxHp(u)))
        }
        for (const b of w.buildings.values()) {
            if (this.selection.has(b.id) || (w.time - b.hitAt > 4 && b.done)) continue
            if (b.owner !== g.me && !me.visible[b.tz * w.map.w + b.tx] && !g.reveal) continue
            if (!b.done && b.owner === g.me) fx.bar(b.x, b.y + g.buildings.heightOf(b.id) * Math.max(0.3, b.progress) + 1.5, b.z, Math.min(5, b.w * 0.7), b.progress, BLUE)
            else if (b.done) fx.bar(b.x, b.y + g.buildings.heightOf(b.id) + 1.2, b.z, Math.min(6, b.w * 0.8), b.hp / b.maxHp, hpColour(b.hp / b.maxHp))
        }
        // the hovered: a ring and its health (a building: its outline and health)
        const h = this.hover
        if (h && !this.selection.has(h.id) && w.entities.has(h.id)) {
            if (h.kind === 'unit') {
                const [x, z] = UnitsView.at(h, alpha)
                const y = heightAt(w.map, x, z)
                fx.ring(x, y, z, UNITS[h.type].radius + 0.3, WHITE)
                fx.bar(x, y + (UNITS[h.type].cls === 'cavalry' ? 3.3 : UNITS[h.type].cls === 'siege' ? 3.4 : 2.5), z, 1.1, h.hp / w.maxHp(h), hpColour(h.hp / w.maxHp(h)))
            } else if (h.kind === 'building') {
                fx.frame(fx.edges, h.tx * TILE - 0.2, h.tz * TILE - 0.2, (h.tx + h.w) * TILE + 0.2, (h.tz + h.h) * TILE + 0.2, h.y + 0.1, HOVER, 0.1)
                fx.bar(h.x, h.y + g.buildings.heightOf(h.id) + 1.2, h.z, Math.min(6, h.w * 0.8), h.hp / h.maxHp, hpColour(h.hp / h.maxHp))
            } else fx.ring(h.x, heightAt(w.map, h.x, h.z), h.z, 1.2, HOVER)
        }
    }

    // ── Events

    private _onDown = (e: PointerEvent) => {
        const g = this._game
        if (e.pointerType === 'touch') return this._touchDown(e)
        this._canvas.setPointerCapture(e.pointerId)
        const panning = e.button === 1 || (e.button === 0 && g.camera.keys.has(' '))
        const rotating = e.button === 0 && e.altKey
        this._down = {x: e.clientX, y: e.clientY, button: e.button, t: performance.now(), panning, rotating}
        if (e.button === 0 && this.placing && !panning && !rotating && ['wall', 'farm', 'house'].includes(this.placing.type)) {
            const p = this.groundAt(e.clientX, e.clientY)
            if (p) {
                if (this.placing.type === 'wall') this.placing.from = [Math.floor(p.x / TILE), Math.floor(p.z / TILE)]
                this.drawing = {type: this.placing.type, points: [[p.x, p.z]], cells: [], moved: false}
            }
        }
    }

    private _onMove = (e: PointerEvent) => {
        this._pointer.set(e.clientX, e.clientY)
        if (e.pointerType === 'touch') return this._touchMove(e)
        const d = this._down
        if (d) {
            if (d.panning) { this._game.camera.panPixels(e.movementX, e.movementY); return }
            // a right-drag pans (past 6 px; a right click without a drag still commands)
            if (d.button === 2 && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
                d.panning = true
                this._game.camera.panPixels(e.clientX - d.x, e.clientY - d.y)
                return
            }
            if (this.drawing && d.button === 0) { this._drawTo(e, d); return }
            if (d.rotating) { this._game.camera.rotate(-e.movementX * 0.006); return }
            if (d.button === 0 && !this.placing && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
                const s = this._boxEl.style
                s.display = 'block'
                s.left = Math.min(d.x, e.clientX) + 'px'
                s.top = Math.min(d.y, e.clientY) + 'px'
                s.width = Math.abs(e.clientX - d.x) + 'px'
                s.height = Math.abs(e.clientY - d.y) + 'px'
            }
        } else if (e.target === this._canvas && (performance.now() % 3) < 1.5) {
            // hover (every other move): the cursor tells what a click would do
            this.hover = this.pick(e.clientX, e.clientY)
            const sel = this.selectedUnits()
            let cursor = ''
            if (this.placing) cursor = 'crosshair'
            else if (this.hover && sel.length) {
                const h = this.hover
                if (h.kind !== 'node' && this.world.enemies(this._game.me, h.owner)) cursor = 'crosshair'
                else if (h.kind === 'node' || (h.kind === 'building' && h.owner === this._game.me && (!h.done || h.hp < h.maxHp))) cursor = 'pointer'
            }
            this._canvas.style.cursor = cursor
        }
    }

    private _onUp = (e: PointerEvent) => {
        if (e.pointerType === 'touch') return this._touchUp(e)
        const d = this._down
        this._down = null
        this._boxEl.style.display = 'none'
        if (!d || d.panning || d.rotating) return
        const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6
        if (d.button === 2) {
            if (this.placing || this.attackMove) { this.cancelPlacing(); return }
            this.command(e.clientX, e.clientY, e.shiftKey)
            return
        }
        if (d.button !== 0) return
        if (this.placing && this.drawing?.moved) {
            this._finishDrawing(e.shiftKey)
            return
        }
        this.drawing = null
        this._drawTip.style.display = 'none'
        if (this.placing) {
            if (this.placing.type === 'wall' && this.placing.from) {
                const p = this.groundAt(e.clientX, e.clientY)
                if (p) {
                    const builders = this.selectedUnits().filter(u => u.type === 'folk').map(u => u.id)
                    this.world.command({c: 'wall', p: this._game.me, ids: builders, from: this.placing.from, to: [Math.floor(p.x / TILE), Math.floor(p.z / TILE)], queue: e.shiftKey})
                    this._game.audio?.play('place')
                }
                this.placing.from = undefined
                if (!e.shiftKey) this.placing = null
                this.onChange()
            } else this._place(e.clientX, e.clientY, e.shiftKey)
            return
        }
        if (this.attackMove) { this.command(e.clientX, e.clientY, e.shiftKey); return }
        if (moved) return this._boxSelect(d.x, d.y, e.clientX, e.clientY, e.shiftKey)
        const t = this.pick(e.clientX, e.clientY)
        const now = performance.now()
        if (t && t.kind !== 'node' && t.owner === this._game.me && now - this._lastClick.t < 320 && this._lastClick.type === t.type) {
            this._selectType(t.type, e.shiftKey)
            this._lastClick.t = 0
            return
        }
        this._lastClick = {t: now, type: t && t.kind !== 'node' ? t.type : ''}
        if (!t) { if (!e.shiftKey) this.select([]); return }
        if (e.shiftKey && this.selection.has(t.id)) { this.selection.delete(t.id); this.onChange(); return }
        this.select([t.id], e.shiftKey && t.kind === 'unit' && t.owner === this._game.me)
    }

    // ── Touch (DESIGN.md, Touch): one finger pans (the ground under it follows it, and glides on after a flick), draws a
    // box in box mode, draws a field, lot or wall while placing one; a tap selects, a long press commands; two fingers
    // pinch (zoom round the point between them), twist (turn, past a dead zone so a pan does not turn) and move
    // together (pan); a quick two-finger tap clears the selection; a double tap on open ground centres the view there

    /** how long a press is a long press (a command), ms */
    static LONG_PRESS = 380
    /** the twist (radians) before two fingers turn the view */
    static TWIST_DEAD = 0.16
    private _samples: {t: number, dt: number, x: number, z: number}[] = []
    private _twoTap: {t: number, moved: boolean} | null = null
    private _lastTap = {t: 0, x: 0, y: 0}
    /** a move order dragged from the selection (touch): where the finger is on the ground */
    private _orderDrag: {to?: Vector3} | null = null

    /** The view's matrices as the camera is now (after a move within an event: the next ground point reads them) */
    private _syncCamera() {
        this._game.camera.apply()
        this._game.viewer.scene.mainCamera.updateMatrixWorld()
    }

    private _touchDown(e: PointerEvent) {
        this._touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
        this._game.camera.hold()
        if (this._touches.size === 1) {
            this._touchStart = {x: e.clientX, y: e.clientY, t: performance.now(), moved: false}
            this._samples = []
            this._twoTap = null
            // a drag that starts on one of the selected units is a move order (to where it ends), not a pan
            this._orderDrag = null
            // (any selected unit of mine within reach of the finger: the nearest unit of all may be a neighbour, and a
            // walking one moves under the finger; the phone runs missed drags from a selected Folk this way)
            if (!this.placing && !this.boxMode && this.pickSelected(e.clientX, e.clientY, 36)) this._orderDrag = {}
            // placing a field, a lot or a wall: one finger draws it (a tap still places the standard one)
            if (this.placing && ['wall', 'farm', 'house'].includes(this.placing.type)) {
                const p = this.groundAt(e.clientX, e.clientY)
                if (p) this.drawing = {type: this.placing.type, points: [[p.x, p.z]], cells: [], moved: false}
            }
            this._longPress = setTimeout(() => {
                if (this._touchStart && !this._touchStart.moved && this._touches.size === 1) {
                    this._touchStart = null
                    this.drawing = null
                    if (this.placing) this._place(e.clientX, e.clientY, false)
                    else this.command(e.clientX, e.clientY, false)
                    navigator.vibrate?.(20)
                }
            }, Input.LONG_PRESS)
        } else if (this._touches.size === 2) {
            if (this._longPress) clearTimeout(this._longPress)
            // (a two-finger tap: both down within a moment, up soon, not moved)
            this._twoTap = this._touchStart && performance.now() - this._touchStart.t < 250 && !this._touchStart.moved ? {t: performance.now(), moved: false} : null
            this._touchStart = null
            this.drawing = null
            this._orderDrag = null
            this._drawTip.style.display = 'none'
            const [a, b] = [...this._touches.values()]
            this._pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, twist: 0, turning: false}
        }
    }

    private _touchMove(e: PointerEvent) {
        const prev = this._touches.get(e.pointerId)
        if (!prev) return
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y
        this._touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
        const cam = this._game.camera
        if (this._touches.size === 2 && this._pinch) {
            const pin = this._pinch
            const [a, b] = [...this._touches.values()]
            const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2
            if (this._twoTap && (Math.abs(d - pin.d) > 8 || Math.hypot(cx - pin.cx, cy - pin.cy) > 8)) this._twoTap.moved = true
            // the ground under the fingers' middle before; zoom and turn round it; then the middle's move pans, so the
            // same ground stays under the fingers
            const g0 = this.groundAt(pin.cx, pin.cy)
            let da = ang - pin.a
            if (da > Math.PI) da -= Math.PI * 2
            if (da < -Math.PI) da += Math.PI * 2
            pin.twist += da
            if (!pin.turning && Math.abs(pin.twist) > Input.TWIST_DEAD) pin.turning = true
            if (g0) {
                cam.zoomAt(pin.d / Math.max(1, d), g0.x, g0.z)
                if (pin.turning) cam.rotateAt(da, g0.x, g0.z)
                this._syncCamera()
                const g1 = this.groundAt(cx, cy)
                if (g1) { cam.panWorld(g0.x - g1.x, g0.z - g1.z); this._syncCamera() }
            } else {
                cam.zoomBy(pin.d / Math.max(1, d))
                if (pin.turning) cam.rotate(da)
                cam.panPixels(cx - pin.cx, cy - pin.cy)
            }
            Object.assign(pin, {d, a: ang, cx, cy})
            return
        }
        if (this._touchStart && Math.hypot(e.clientX - this._touchStart.x, e.clientY - this._touchStart.y) > 10) this._touchStart.moved = true
        if (this.drawing && this._touchStart) {
            if (this._touchStart.moved && this._longPress) clearTimeout(this._longPress)
            this._drawTo(e, this._touchStart)
            return
        }
        if (this._orderDrag && this._touchStart) {
            if (this._touchStart.moved && this._longPress) clearTimeout(this._longPress)
            this._orderDrag.to = this.groundAt(e.clientX, e.clientY) ?? undefined
            return
        }
        if (this._touchStart?.moved || !this._touchStart) {
            if (this.boxMode && this._touchStart) {
                const s = this._boxEl.style
                s.display = 'block'
                s.left = Math.min(this._touchStart.x, e.clientX) + 'px'
                s.top = Math.min(this._touchStart.y, e.clientY) + 'px'
                s.width = Math.abs(e.clientX - this._touchStart.x) + 'px'
                s.height = Math.abs(e.clientY - this._touchStart.y) + 'px'
            } else if (this._touches.size === 1) {
                // the ground under the finger follows it (its speed kept for the glide)
                const g0 = this.groundAt(prev.x, prev.y), g1 = this.groundAt(e.clientX, e.clientY)
                if (g0 && g1 && Math.hypot(g0.x - g1.x, g0.z - g1.z) < cam.distance) {
                    cam.panWorld(g0.x - g1.x, g0.z - g1.z)
                    this._syncCamera()
                    const now = performance.now(), last = this._samples[this._samples.length - 1]
                    this._samples.push({t: now, dt: Math.min(100, now - (last?.t ?? this._touchStart?.t ?? now - 16)), x: g0.x - g1.x, z: g0.z - g1.z})
                    while (this._samples.length > 6) this._samples.shift()
                } else cam.panPixels(dx, dy)
            }
        }
    }

    private _touchUp(e: PointerEvent) {
        const wasTwo = this._touches.size === 2
        this._touches.delete(e.pointerId)
        if (this._longPress) clearTimeout(this._longPress)
        if (this._touches.size < 2) this._pinch = null
        // a two-finger tap: the selection cleared (as the Deselect button), or a placement cancelled
        if (wasTwo && this._twoTap) {
            const tt = this._twoTap
            this._twoTap = null
            if (!tt.moved && performance.now() - tt.t < 350) { this.back(); navigator.vibrate?.(10) }
            return
        }
        const s = this._touchStart
        this._touchStart = null
        this._boxEl.style.display = 'none'
        if (!s) return
        if (this.drawing) {
            if (this.drawing.moved && this.placing) { this._finishDrawing(false); return }
            this.drawing = null
            this._drawTip.style.display = 'none'
        }
        const od = this._orderDrag
        this._orderDrag = null
        if (od && s.moved) { this.command(e.clientX, e.clientY, false); return }
        if (s.moved) {
            if (this.boxMode) { this._boxSelect(s.x, s.y, e.clientX, e.clientY, false); this.boxMode = false; this.onChange(); return }
            // a flick: the view glides on at the ground's speed over the last moves (a finger that stopped before lifting:
            // none)
            const now = performance.now(), sm = this._samples.filter(q => now - q.t < 200)
            if (sm.length && now - sm[sm.length - 1].t < 80) {
                const span = Math.max(16, sm.reduce((a, q) => a + q.dt, 0)) / 1000
                this._game.camera.fling(sm.reduce((a, q) => a + q.x, 0) / span, sm.reduce((a, q) => a + q.z, 0) / span)
            }
            return
        }
        this._tap(e.clientX, e.clientY)
    }

    /**
     * A tap (one finger, not moved, not long), DESIGN.md Touch: while placing, the preview there (a second tap on it,
     * or ✓, places it); with units selected, a tap on a target (a resource, an enemy, a site to build or mend) orders
     * them to it; a tap on one of yours selects it (on the selected one, lets it go); a tap on open ground deselects
     * (a move is a long press there, or a drag from the selection). A double tap: all of a kind on the screen, or on
     * open ground the view centred there
     */
    private _tap(x: number, y: number) {
        if (this.placing) {
            const pend = this.placing.pending
            if (pend && Math.hypot(x - pend.x, y - pend.y) < 34) { this.confirmPlacing(); return }
            this.placing.pending = {x, y}
            this._pointer.set(x, y)
            this.onChange()
            return
        }
        if (this.attackMove) { this.command(x, y, false); return }
        const now = performance.now()
        const double = now - this._lastTap.t < 320 && Math.hypot(x - this._lastTap.x, y - this._lastTap.y) < 30
        this._lastTap = {t: double ? 0 : now, x, y}
        const t = this.pick(x, y)
        const me = this._game.me
        const mine = !!t && t.kind !== 'node' && t.owner === me
        if (double && mine) { this._selectType(t!.type, false); return }
        if (double && !mine) { const p = this.groundAt(x, y); if (p) this._game.camera.lookAt(p.x, p.z); return }
        const sel = this.selectedUnits()
        // a target for the selected: an order
        if (sel.length && t && (t.kind === 'node' || t.owner !== me || (t.kind === 'building' && (!t.done || t.hp < t.maxHp)))) return this.command(x, y, false)
        // the selected again: let go (from a group, that one)
        if (t && this.selection.has(t.id)) {
            this.selection.delete(t.id)
            this.onChange()
            return
        }
        this.select(t ? [t.id] : [])
    }

    /** A touch placement's preview placed (the ✓ button, a second tap on it) */
    confirmPlacing() {
        const pend = this.placing?.pending
        if (!pend) return false
        this.placing!.pending = undefined
        this._place(pend.x, pend.y, false)
        this.onChange()
        return true
    }

    /**
     * Back, as a phone's back: a placement or an attack-move cancelled, else a box mode left, else the selection
     * cleared (the Cancel and Deselect buttons, a two-finger tap, Esc)
     */
    back(): 'placing' | 'box' | 'selection' | null {
        if (this.placing || this.attackMove || this.drawing) { this.cancelPlacing(); return 'placing' }
        if (this.boxMode) { this.boxMode = false; this.onChange(); return 'box' }
        if (this.selection.size) { this.select([]); return 'selection' }
        return null
    }

    /** The placement (or drawing, or attack-move) given up: nothing was paid yet, nothing is kept */
    cancelPlacing() {
        this.placing = null
        this.drawing = null
        this.attackMove = false
        this._drawTip.style.display = 'none'
        this.onChange()
    }

    // ── Keys

    private _onKey = (e: KeyboardEvent) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
        const k = e.key.toLowerCase()
        const g = this._game
        if (/^[0-9]$/.test(k) && !e.altKey) {
            const n = Number(k)
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault()
                this.groups.set(n, [...this.selection])
                g.notice(`Group ${n} set`, 'info')
                return
            }
            const ids = (this.groups.get(n) ?? []).filter(id => this.world.entities.has(id))
            if (ids.length) {
                const now = performance.now()
                if (this._lastGroup.n === n && now - this._lastGroup.t < 400) this.centre()
                this._lastGroup = {n, t: now}
                this.select(ids, e.shiftKey)
            }
            return
        }
        if (this.onHotkey(k, e)) { e.preventDefault(); return }
        if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', '=', '+', '-', ' ', 'shift'].includes(k)) {
            g.camera.keys.add(k)
            if (k === ' ') e.preventDefault()
        }
        if (k === 'r' && this.placing) { this.placing.rot = (this.placing.rot + 1) % 4; this.placing.manual = true; return }
        if (k === 'escape') {
            if (this.placing || this.attackMove) { this.cancelPlacing(); return }
        }
    }

    private _onKeyUp = (e: KeyboardEvent) => {
        this._game.camera.keys.delete(e.key.toLowerCase())
        if (e.key === 'Shift') this._game.camera.keys.delete('shift')
    }

    /** Centres the camera on the selection */
    centre() {
        const s = this.selected()
        if (!s.length) return
        const x = s.reduce((a, e) => a + e.x, 0) / s.length, z = s.reduce((a, e) => a + e.z, 0) / s.length
        this._game.camera.lookAt(x, z)
    }
}

/** The voice of a unit type: Folk higher, riders brisker */
export function voicePitch(t: string): number {
    return t === 'folk' ? 1.35 : t === 'outrider' || t === 'pathfinder' ? 1.15 : t === 'yewbow' ? 1.1 : 0.9
}

export function hpColour(f: number): Color {
    return f > 0.6 ? new Color('#5fd35f') : f > 0.3 ? new Color('#e8c23a') : new Color('#e8483a')
}
