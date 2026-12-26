import {Color, type Object3D, Vector2, Vector3} from 'threepipe'
import {BUILDINGS, type BuildingType, TILE, UNITS} from './sim/defs.js'
import {heightAt} from './sim/map.js'
import {type Entity, faceRot, lineTiles, type Unit} from './sim/world.js'
import type {Game} from './game.js'
import {UnitsView} from './view/units.js'

// Mouse, keyboard and touch: select (click, shift-click, box, double-click for all of a type on screen), command
// (right-click: move, gather, attack, build, repair, rally; shift queues), place buildings (a ghost that shows where it
// fits, R turns it, walls by dragging a line), control groups (Ctrl+1..9, then 1..9; twice centres), the camera
// (middle- or space-drag pans, Alt-drag turns), and on a touch screen: drag pans, tap selects, a long press commands,
// two fingers zoom and turn.

export interface Placing {type: BuildingType, rot: number, from?: [number, number], manual?: boolean}

const HOVER = new Color('#e8e4d8'), GREEN = new Color('#7be07b'), RED = new Color('#ff5a4a'), YELLOW = new Color('#ffd24a'), WHITE = new Color('#ffffff'), BLUE = new Color('#7ab8ff')

export class Input {
    selection = new Set<number>()
    groups = new Map<number, number[]>()
    placing: Placing | null = null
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
    private _pinch: {d: number, a: number} | null = null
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

    /** The ghost each frame: the footprint where the building would go, green where it fits, red where not */
    updateGhost() {
        const g = this._game, fx = g.fx
        fx.ghost.visible = false
        if (this._preview) this._preview.visible = false
        if (!this.placing || this._pointer.x < 0) return
        const p = this.groundAt(this._pointer.x, this._pointer.y)
        if (!p) return
        const w = this.world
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
        if (e.button === 0 && this.placing?.type === 'wall' && !panning && !rotating) {
            const p = this.groundAt(e.clientX, e.clientY)
            if (p) this.placing.from = [Math.floor(p.x / TILE), Math.floor(p.z / TILE)]
        }
    }

    private _onMove = (e: PointerEvent) => {
        this._pointer.set(e.clientX, e.clientY)
        if (e.pointerType === 'touch') return this._touchMove(e)
        const d = this._down
        if (d) {
            if (d.panning) { this._game.camera.panPixels(e.movementX, e.movementY); return }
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
            if (this.placing) { this.placing = null; this.onChange(); return }
            if (this.attackMove) { this.attackMove = false; return }
            this.command(e.clientX, e.clientY, e.shiftKey)
            return
        }
        if (d.button !== 0) return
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

    // ── Touch: one finger pans (or draws a box in box mode), a tap selects, a long press commands; two fingers zoom, turn

    private _touchDown(e: PointerEvent) {
        this._touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
        if (this._touches.size === 1) {
            this._touchStart = {x: e.clientX, y: e.clientY, t: performance.now(), moved: false}
            this._longPress = setTimeout(() => {
                if (this._touchStart && !this._touchStart.moved) {
                    this._touchStart = null
                    if (this.placing) this._place(e.clientX, e.clientY, false)
                    else this.command(e.clientX, e.clientY, false)
                    navigator.vibrate?.(20)
                }
            }, 480)
        } else if (this._touches.size === 2) {
            if (this._longPress) clearTimeout(this._longPress)
            this._touchStart = null
            const [a, b] = [...this._touches.values()]
            this._pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x)}
        }
    }

    private _touchMove(e: PointerEvent) {
        const prev = this._touches.get(e.pointerId)
        if (!prev) return
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y
        this._touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
        if (this._touches.size === 2 && this._pinch) {
            const [a, b] = [...this._touches.values()]
            const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x)
            this._game.camera.zoomBy(this._pinch.d / Math.max(1, d))
            this._game.camera.rotate(ang - this._pinch.a)
            this._pinch = {d, a: ang}
            return
        }
        if (this._touchStart && Math.hypot(e.clientX - this._touchStart.x, e.clientY - this._touchStart.y) > 10) this._touchStart.moved = true
        if (this._touchStart?.moved || !this._touchStart) {
            if (this.boxMode && this._touchStart) {
                const s = this._boxEl.style
                s.display = 'block'
                s.left = Math.min(this._touchStart.x, e.clientX) + 'px'
                s.top = Math.min(this._touchStart.y, e.clientY) + 'px'
                s.width = Math.abs(e.clientX - this._touchStart.x) + 'px'
                s.height = Math.abs(e.clientY - this._touchStart.y) + 'px'
            } else this._game.camera.panPixels(dx, dy)
        }
    }

    private _touchUp(e: PointerEvent) {
        this._touches.delete(e.pointerId)
        if (this._longPress) clearTimeout(this._longPress)
        if (this._touches.size < 2) this._pinch = null
        const s = this._touchStart
        this._touchStart = null
        this._boxEl.style.display = 'none'
        if (!s) return
        if (s.moved) {
            if (this.boxMode) { this._boxSelect(s.x, s.y, e.clientX, e.clientY, false); this.boxMode = false; this.onChange() }
            return
        }
        // a tap
        if (this.placing) return this._place(e.clientX, e.clientY, false)
        const t = this.pick(e.clientX, e.clientY)
        const sel = this.selectedUnits()
        if (sel.length && t && (t.kind === 'node' || t.owner !== this._game.me || (t.kind === 'building' && (!t.done || t.hp < t.maxHp)))) return this.command(e.clientX, e.clientY, false)
        if (!t && sel.length) return this.command(e.clientX, e.clientY, false)
        this.select(t ? [t.id] : [])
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
            if (this.placing || this.attackMove) { this.placing = null; this.attackMove = false; this.onChange(); return }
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
