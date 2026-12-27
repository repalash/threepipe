/** The picture of a fight: grey boxes on a flat map, drawn with threepipe. It reads the state and never changes it. */
import {
    BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight2, DynamicDrawUsage, HemisphereLight2,
    InstancedMesh2, Matrix4, Mesh, Object3D, OrthographicCamera2, PhysicalMaterial, PlaneGeometry, Quaternion, RingGeometry, ThreeViewer,
    UnlitMaterial, Vector3,
} from 'threepipe'
import {Crowd, CROWD_RADIUS, CROWD_USERS, Fight, FULL_SHARE, HALF_H, HALF_W, Kind, KINDS, Side, Unit} from './sim.js'

export const TEAM = ['#0f8a8d', '#f0502f']
const GREY = '#a9aba6', PALE = '#d3d3cc', DARK = '#3a4144', CARD = '#c79a5c'
const MAX = 48
const mm = 0.001

type Part = [geometry: BufferGeometry, color: string, x: number, y: number, z: number, rx?: number]
const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d)

/** Boxes of several colours as one geometry (vertex colours), so that a kind is one draw call */
function build(parts: Part[], scale: number): BufferGeometry {
    const position: number[] = [], normal: number[] = [], color: number[] = [], c = new Color()
    for (const [g0, col, x, y, z, rx] of parts) {
        const g = g0.index ? g0.toNonIndexed() : g0
        if (rx) g.rotateX(rx)
        g.translate(x, y, z)
        g.scale(scale, scale, scale)
        position.push(...g.attributes.position.array)
        normal.push(...g.attributes.normal.array)
        c.set(col)
        for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b)
    }
    const out = new BufferGeometry()
    out.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    out.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
    out.setAttribute('color', new BufferAttribute(new Float32Array(color), 3))
    return out
}

/** Every unit looks along +z. One body, one prop: it has to read from its outline */
function unitParts(kind: Kind, team: string): Part[] {
    // grey, with a little of the side in it: in a brawl the bodies are what shows
    const body = '#' + new Color(GREY).lerp(new Color(team), 0.4).getHexString()
    const person = (y: number): Part[] => [[box(0.62, 0.85, 0.42), body, 0, y + 0.72, 0], [box(0.44, 0.42, 0.42), PALE, 0, y + 1.4, 0.02]]
    if (kind === 'sales') return [
        ...person(0.42), [box(0.6, 0.34, 1.9), team, 0, 0.5, 0], [box(0.66, 0.75, 0.2), team, 0, 0.95, 0.82],
        [box(0.16, 0.56, 0.56), DARK, 0, 0.28, 0.85], [box(0.16, 0.56, 0.56), DARK, 0, 0.28, -0.8], [box(0.2, 0.42, 0.62), DARK, 0.55, 0.85, -0.1],
    ]
    if (kind === 'ads') return [
        ...person(0), [box(0.26, 0.3, 0.26), DARK, -0.17, 0.15, 0], [box(0.26, 0.3, 0.26), DARK, 0.17, 0.15, 0],
        [new CylinderGeometry(0.62, 0.14, 1.15, 4), team, 0, 1.15, 0.85, Math.PI / 2],
    ]
    return [
        ...person(0), [box(0.26, 0.3, 0.26), DARK, -0.17, 0.15, 0], [box(0.26, 0.3, 0.26), DARK, 0.17, 0.15, 0],
        [box(0.09, 2.9, 0.09), DARK, 0.48, 1.45, 0.3], [box(0.07, 0.6, 0.8), team, 0.48, 2.5, -0.15],
    ]
}

interface Seen {unit: Unit, x: number, y: number, px: number, py: number, angle: number, flash: number, lunge: number, born: number}
interface Leaver {x: number, y: number, side: Side, t: number}

export class FightView {
    readonly viewer: ThreeViewer
    private _root = new Object3D()
    private _units: InstancedMesh2[][] = []
    private _leaver: InstancedMesh2
    private _rings: InstancedMesh2
    private _bars: InstancedMesh2
    private _fills: InstancedMesh2
    private _shots: InstancedMesh2
    private _users: InstancedMesh2
    private _marks: InstancedMesh2
    private _discs: Mesh[] = []
    private _seen = new Map<number, Seen>()
    private _leavers: Leaver[] = []
    private _spots: {x: number, y: number, t: number, color: string}[] = []
    private _hops = new Float32Array(3 * CROWD_USERS)
    private _userSide = new Int8Array(3 * CROWD_USERS)
    private _time = 0
    private _shake = 0
    private _m = new Matrix4()
    private _p = new Vector3()
    private _q = new Quaternion()
    private _s = new Vector3()
    private _c = new Color()
    private _up = new Vector3(0, 1, 0)

    constructor(canvas: HTMLCanvasElement) {
        this.viewer = new ThreeViewer({canvas, msaa: true, renderScale: 'auto', tonemap: false, camera: {type: 'orthographic', controlsMode: ''}})
        const scene = this.viewer.scene
        scene.backgroundColor = new Color('#0b5c5f')
        scene.addObject(this._root as any)
        const sun = new DirectionalLight2(0xfff1dc, 2.6)
        sun.position.set(-14, 26, 12)
        sun.lookAt(0, 0, 0)
        sun.castShadow = true
        sun.shadowMapSize.setScalar(2048)
        sun.shadowFrustum = 52
        scene.addObject(sun)
        scene.addObject(new HemisphereLight2(0xf4fbff, 0xb9ab8c, 2.1))

        // the map: a slab, a line at each side's start, the light grid of a test
        const flat = (color: string) => new PhysicalMaterial({color, roughness: 1, metalness: 0})
        const slab = new Mesh(new BoxGeometry(HALF_W * 2 * mm + 1.4, 1.2, HALF_H * 2 * mm + 1.4), flat('#cfccc2'))
        slab.position.y = -0.6
        slab.receiveShadow = true
        this._root.add(slab)
        const line = (w: number, d: number, x: number, z: number, color: string) => {
            const m = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), flat(color))
            m.position.set(x, 0.012, z)
            m.receiveShadow = true
            this._root.add(m)
        }
        for (let x = -20; x <= 20; x += 4) line(0.05, HALF_H * 2 * mm, x, 0, '#bfbbae')
        for (let z = -12; z <= 12; z += 4) line(HALF_W * 2 * mm, 0.05, 0, z, '#bfbbae')
        line(0.35, HALF_H * 2 * mm, -HALF_W * mm - 0.3, 0, TEAM[0])
        line(0.35, HALF_H * 2 * mm, HALF_W * mm + 0.3, 0, TEAM[1])
        for (let i = 0; i < 3; i++) {
            const m = new Mesh(new CircleGeometry(CROWD_RADIUS * mm, 40).rotateX(-Math.PI / 2), flat('#bdb9ad'))
            m.receiveShadow = true
            this._root.add(m)
            this._discs.push(m)
        }

        const solid = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0})
        solid.vertexColors = true
        const plain = (o: any = {}) => new UnlitMaterial({color: '#ffffff', ...o})
        for (const team of TEAM) this._units.push(KINDS.map(k => this._instanced(build(unitParts(k, team), 1.28), solid, MAX, true)))
        this._leaver = this._instanced(build([
            [box(0.62, 0.85, 0.42), '#c4c4bd', 0, 0.72, 0], [box(0.44, 0.42, 0.42), PALE, 0, 1.4, 0], [box(0.5, 0.3, 0.3), DARK, 0, 0.15, 0], [box(0.75, 0.5, 0.55), CARD, 0, 0.9, 0.5],
        ], 1.2), solid, 80, true)
        this._rings = this._instanced(new RingGeometry(0.78, 0.95, 28).rotateX(-Math.PI / 2), plain({transparent: true, opacity: 0.95}), MAX * 2)
        this._marks = this._instanced(new RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2), plain({transparent: true, opacity: 0.9}), 24)
        this._bars = this._instanced(new PlaneGeometry(1.5, 0.22), plain({depthTest: false, transparent: true}), MAX * 2)
        this._fills = this._instanced(new PlaneGeometry(1, 0.14), plain({depthTest: false, transparent: true}), MAX * 2)
        this._bars.renderOrder = 5
        this._fills.renderOrder = 6
        this._shots = this._instanced(box(0.26, 0.26, 0.5), plain(), 160)
        this._users = this._instanced(new CylinderGeometry(0.17, 0.24, 0.72, 8).translate(0, 0.36, 0), flat('#ffffff'), 3 * CROWD_USERS, true)
        this.fit()
    }

    private _instanced(g: BufferGeometry, m: any, n: number, shadow = false) {
        const o = new InstancedMesh2(g as any, m, n)
        o.instanceMatrix.setUsage(DynamicDrawUsage)
        o.count = 0
        o.frustumCulled = false
        o.castShadow = o.receiveShadow = shadow
        this._root.add(o)
        return o
    }

    private _put(o: InstancedMesh2, x: number, y: number, z: number, angle: number, sx: number, sy = sx, sz = sx, color?: Color) {
        const i = o.count++
        o.setMatrixAt(i, this._m.compose(this._p.set(x, y, z), this._q.setFromAxisAngle(this._up, angle), this._s.set(sx, sy, sz)))
        if (color) o.setColorAt(i, color)
    }

    private get _camera() {
        return this.viewer.scene.mainCamera as unknown as OrthographicCamera2
    }

    /** The whole map in the window, whatever its shape, with room above and below for the controls */
    fit(shakeX = 0) {
        const cam = this._camera, canvas = this.viewer.canvas, aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight)
        const el = 1.02
        // a little up the page: the row of buttons below is taller than the bar above
        cam.position.set(shakeX, Math.sin(el) * 60, Math.cos(el) * 60 + 1.6)
        cam.target.set(shakeX, 0, 1.6)
        cam.near = 1
        cam.far = 200
        cam.frustumSize = Math.max((HALF_W * 2 * mm + 3) / aspect, HALF_H * 2 * mm * Math.sin(el) + 10.5)
        cam.setDirty()
    }

    /** The point of the map (mm) under a point of the page */
    ground(clientX: number, clientY: number): {x: number, y: number} {
        const r = this.viewer.canvas.getBoundingClientRect(), nx = (clientX - r.left) / r.width * 2 - 1, ny = 1 - (clientY - r.top) / r.height * 2
        const cam = this._camera as any
        cam.updateMatrixWorld()
        const a = new Vector3(nx, ny, -1).unproject(cam), b = new Vector3(nx, ny, 1).unproject(cam)
        const t = a.y / (a.y - b.y)
        return {x: Math.round((a.x + (b.x - a.x) * t) / mm), y: Math.round((a.z + (b.z - a.z) * t) / mm)}
    }

    /** The point of the page over a point of the map */
    page(x: number, y: number, height = 0): {x: number, y: number} {
        const r = this.viewer.canvas.getBoundingClientRect(), v = new Vector3(x * mm, height, y * mm).project(this._camera as any)
        return {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height}
    }

    reset(f: Fight) {
        this._seen.clear()
        this._leavers = []
        this._spots = []
        this._userSide.fill(-1)
        this._hops.fill(0)
        f.crowds.forEach((c, i) => this._discs[i].position.set(c.x * mm, 0.02, c.y * mm))
    }

    mark(x: number, y: number, color: string) {
        this._spots.push({x, y, t: 0, color})
    }

    /** After each step of the fight */
    stepped(f: Fight) {
        for (const u of f.units) {
            const s = this._seen.get(u.id)
            if (s) Object.assign(s, {px: s.x, py: s.y, x: u.x, y: u.y})
            else this._seen.set(u.id, {unit: u, x: u.x, y: u.y, px: u.x, py: u.y, angle: Math.atan2(u.faceX, u.faceY), flash: 0, lunge: 0, born: this._time})
        }
        for (const e of f.events) {
            if (e.type === 'hit') {
                const to = this._seen.get(e.to), by = this._seen.get(e.by)
                if (to) to.flash = 1
                if (by) by.lunge = 1
                if (e.charge) this._shake = 1
            } else if (e.type === 'quit') {
                this._seen.delete(e.unit.id)
                this._leavers.push({x: e.unit.x, y: e.unit.y, side: e.unit.side, t: 0})
            }
        }
    }

    /** Draws the fight `part` of the way from the step before the last to the last */
    draw(f: Fight, part: number, dt: number, selected: Set<number>) {
        this._time += dt
        this._shake = Math.max(0, this._shake - dt * 7)
        this.fit(Math.sin(this._time * 90) * this._shake * 0.09)
        const all = [...this._units.flat(), this._leaver, this._rings, this._bars, this._fills, this._shots, this._users, this._marks]
        for (const o of all) o.count = 0

        for (const s of this._seen.values()) {
            const u = s.unit, x = (s.px + (s.x - s.px) * part) * mm, z = (s.py + (s.y - s.py) * part) * mm
            const speed = Math.abs(s.x - s.px) + Math.abs(s.y - s.py)
            let turn = Math.atan2(u.faceX, u.faceY) - s.angle
            turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
            s.angle += turn * Math.min(1, dt * 14)
            s.flash = Math.max(0, s.flash - dt * 6)
            s.lunge = Math.max(0, s.lunge - dt * 6)
            const hop = u.kind === 'sales' ? 0 : speed > 40 ? Math.abs(Math.sin(this._time * 11 + u.id)) * 0.16 : 0
            const lunge = Math.sin(s.lunge * Math.PI) * 0.5, grow = Math.min(1, (this._time - s.born) * 5) * (1 + s.flash * 0.12)
            const c = this._c.setScalar(1 + s.flash * 1.6)
            this._put(this._units[u.side][KINDS.indexOf(u.kind)], x + Math.sin(s.angle) * lunge, hop, z + Math.cos(s.angle) * lunge, s.angle, grow, grow, grow, c)
            const size = u.kind === 'sales' ? 1.3 : 1.05
            if (selected.has(u.id)) this._put(this._rings, x, 0.05, z, 0, size, 1, size, this._c.set('#ffffff'))
            const full = f.stats[u.kind].health, left = Math.max(0, Math.min(1, u.health / full))
            if (left < 1 || selected.has(u.id)) {
                // the bars face the camera, which never turns
                const y = u.kind === 'open' ? 3.9 : 2.9
                this._bar(this._bars, x, y, z, 1, this._c.set('#10201f'))
                this._bar(this._fills, x - (1 - left) * 0.7, y, z, left * 1.4, this._c.set(TEAM[u.side]))
            }
        }
        this._leavers = this._leavers.filter(l => {
            l.t += dt
            // out by the near edge, box in hand
            const dir = l.side ? 0.5 : -0.5
            l.x += dir * 2600 * dt
            l.y += 2600 * dt
            const s = Math.min(1, (3.2 - l.t) * 1.5)
            if (s <= 0) return false
            this._put(this._leaver, l.x * mm, Math.abs(Math.sin(l.t * 9)) * 0.14, l.y * mm, Math.atan2(dir, 1), s)
            return true
        })
        for (const s of f.shots) this._put(this._shots, (s.x - s.dx * (1 - part)) * mm, 1.35, (s.y - s.dy * (1 - part)) * mm, Math.atan2(s.dx, s.dy), 1, 1, 1, this._c.set('#ffcf1a'))
        f.crowds.forEach((c, i) => this._crowd(c, i, dt))
        this._spots = this._spots.filter(s => {
            s.t += dt * 2.4
            if (s.t >= 1) return false
            this._put(this._marks, s.x * mm, 0.07, s.y * mm, 0, 1.7 * (1 - s.t) + 0.3, 1, 1.7 * (1 - s.t) + 0.3, this._c.set(s.color))
            return true
        })
        for (const o of all) {
            o.instanceMatrix.needsUpdate = true
            if (o.instanceColor) o.instanceColor.needsUpdate = true
            o.visible = o.count > 0
        }
        this.viewer.setDirty()
        this.viewer.renderManager.resetShadows()
    }

    private _bar(o: InstancedMesh2, x: number, y: number, z: number, w: number, color: Color) {
        o.setMatrixAt(o.count, this._m.compose(this._p.set(x, y, z), (this._camera as any).quaternion, this._s.set(w, 1, 1)))
        o.setColorAt(o.count++, color)
    }

    private _crowd(c: Crowd, index: number, dt: number) {
        const won = Math.round(Math.abs(c.share) * CROWD_USERS / FULL_SHARE), side = c.share < 0 ? 0 : 1
        const color = c.owner === -1 ? '#bdb9ad' : c.owner ? '#eeb29f' : '#9cc7c3'
        ;((this._discs[index].material as any).color as Color).lerp(this._c.set(color), Math.min(1, dt * 5))
        for (let k = 0; k < CROWD_USERS; k++) {
            const i = index * CROWD_USERS + k, now = k < won ? side : -1
            if (now !== this._userSide[i]) {
                this._userSide[i] = now
                this._hops[i] = 1
            }
            this._hops[i] = Math.max(0, this._hops[i] - dt * 2.6)
            // a sunflower: evenly spread, the middle ones first
            const a = k * 2.39996, r = 0.34 + Math.sqrt(k) * 0.42, hop = Math.sin(this._hops[i] * Math.PI)
            this._put(this._users, c.x * mm + Math.cos(a) * r, hop * 0.9, c.y * mm + Math.sin(a) * r, 0, 1, 1 + hop * 0.3, 1, this._c.set(now === -1 ? '#8f918b' : TEAM[now]))
        }
    }
}
