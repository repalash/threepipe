/** The picture of the game, drawn with threepipe. It reads the state and never changes it. */
import {
    BoxGeometry, BufferGeometry, Color, ConeGeometry, DataTexture, DirectionalLight2, DynamicDrawUsage, HemisphereLight2, InstancedMesh2, LinearFilter,
    Matrix4, Mesh, Object3D, OrthographicCamera2, PhysicalMaterial, PlaneGeometry, Quaternion, RGBAFormat, RingGeometry, SRGBColorSpace, ThreeViewer,
    UnlitMaterial, Vector3,
} from 'threepipe'
import {unitGeometry} from './models.js'
import {Building, BUILDINGS, BuildingKind, canPlace, Game, isSeen, Res, SIZE, Thing, Town, Unit, UnitKind} from './sim.js'

const FILES = 'https://files.threepipe.org/p/age-of-internet/'
const TEAM = '#0f8a8d', OFFLINE = '#0b5c5f'
const mm = 0.001
/** The camera looks from the south-east, down: it moves and zooms, and never turns */
const YAW = 0.62, PITCH = 0.72
export const RES_COLOR: Record<Res, string> = {users: '#d9793a', silicon: '#1f8a5f', cash: '#ffcf1a'}
const UNIT_KINDS: UnitKind[] = ['intern', 'courier']

interface SeenUnit {unit: Unit, x: number, y: number, px: number, py: number, angle: number, born: number, walked: number}
interface Shown {building: Building, mesh: Mesh, name: string, /** 0–1 of its triangles */ part: number, next?: string, hop: number, wait: number}
interface ShownTown {town: Town, dark: Mesh, light: Mesh, part: number, cable: Mesh[], length: number, run: number}

export class GameView {
    readonly viewer: ThreeViewer
    /** Where the camera looks (m), and how much of the map is in its height (m) */
    x = SIZE / 2
    y = SIZE / 2 + 2
    zoom = 34
    private _root = new Object3D()
    private _kit = new Map<string, BufferGeometry>()
    private _solid = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0})
    private _dark = new PhysicalMaterial({color: '#117074', roughness: 1, metalness: 0})
    private _sun = new DirectionalLight2(0xfff1dc, 2.7)
    private _ground!: DataTexture
    private _light = new Float32Array(SIZE * SIZE)
    private _units: Record<string, InstancedMesh2> = {}
    private _props = new Map<string, InstancedMesh2>()
    private _loads!: InstancedMesh2
    private _rings!: InstancedMesh2
    private _marks!: InstancedMesh2
    private _flag!: Mesh
    private _ghost?: {mesh: Mesh, pad: Mesh, name: string}
    private _seen = new Map<number, SeenUnit>()
    private _buildings = new Map<number, Shown>()
    private _towns: ShownTown[] = []
    private _spots: {x: number, y: number, t: number, color: string}[] = []
    private _time = 0
    private _seenCount = -1
    private _nodesCount = -1
    private _m = new Matrix4()
    private _p = new Vector3()
    private _q = new Quaternion()
    private _s = new Vector3()
    private _c = new Color()
    private _up = new Vector3(0, 1, 0)

    constructor(canvas: HTMLCanvasElement) {
        this.viewer = new ThreeViewer({canvas, msaa: true, renderScale: 'auto', tonemap: false, camera: {type: 'orthographic', controlsMode: ''}})
        const scene = this.viewer.scene
        scene.backgroundColor = new Color(OFFLINE)
        scene.addObject(this._root as any)
        this._solid.vertexColors = true
        this._sun.position.set(-20, 40, 18)
        this._sun.lookAt(0, 0, 0)
        this._sun.castShadow = true
        this._sun.shadowMapSize.setScalar(2048)
        scene.addObject(this._sun)
        scene.addObject(new HemisphereLight2(0xf4fbff, 0xb9ab8c, 2))
    }

    /** The models: grammar buildings and props, one mesh each, their triangles in order from the ground up */
    async load() {
        const kit = await this.viewer.assetManager.importer.importSingle<any>(FILES + 'kit-1.glb')
        if (!kit) throw new Error('The models did not load')
        kit.traverse((o: any) => {
            if (o.geometry) this._kit.set(o.name || o.parent?.name, o.geometry)
        })
        // the land: a texel for each metre, dark until somebody was near
        const data = new Uint8Array(SIZE * SIZE * 4)
        this._ground = new DataTexture(data, SIZE, SIZE, RGBAFormat)
        this._ground.magFilter = this._ground.minFilter = LinearFilter
        this._ground.colorSpace = SRGBColorSpace
        const land = new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), new PhysicalMaterial({color: '#ffffff', roughness: 1, metalness: 0, map: this._ground}))
        // the texture's first row is at v = 0, which the turned plane has at its far (+z) edge
        const uv = land.geometry.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
        land.position.set(SIZE / 2, 0, SIZE / 2)
        land.receiveShadow = true
        const sea = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new PhysicalMaterial({color: OFFLINE, roughness: 1, metalness: 0}))
        sea.position.set(SIZE / 2, -0.03, SIZE / 2)
        this._root.add(land, sea)

        for (const k of UNIT_KINDS) this._units[k] = this._instanced(unitGeometry(k, TEAM), this._solid, 80, true)
        const plain = (o: any = {}) => new UnlitMaterial({color: '#ffffff', ...o})
        this._loads = this._instanced(new BoxGeometry(0.5, 0.4, 0.5), new PhysicalMaterial({color: '#ffffff', roughness: 1, metalness: 0}), 80, true)
        this._rings = this._instanced(new RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2), plain({transparent: true, opacity: 0.95}), 90)
        this._marks = this._instanced(new RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2), plain({transparent: true, opacity: 0.9}), 24)
        this._flag = new Mesh(new ConeGeometry(0.4, 1, 4).rotateX(Math.PI), plain({color: '#ffcf1a'}))
        this._flag.visible = false
        this._root.add(this._flag)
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
        if (o.count >= o.instanceMatrix.count) return
        const i = o.count++
        o.setMatrixAt(i, this._m.compose(this._p.set(x, y, z), this._q.setFromAxisAngle(this._up, angle), this._s.set(sx, sy, sz)))
        if (color) o.setColorAt(i, color)
    }

    /** A mesh of a model with triangles of its own to show or hide */
    private _model(name: string, material = this._solid) {
        const from = this._kit.get(name)
        if (!from) throw new Error('No model ' + name)
        const g = new BufferGeometry()
        for (const k of ['position', 'normal', 'color']) if (from.attributes[k]) g.setAttribute(k, from.attributes[k])
        if (from.index) g.setIndex(from.index)
        const m = new Mesh(g, material)
        m.castShadow = m.receiveShadow = true
        return m
    }

    private _part(mesh: Mesh, part: number) {
        const g = mesh.geometry, n = (g.index ?? g.attributes.position).count
        g.setDrawRange(0, Math.floor(n / 3 * Math.min(1, Math.max(0, part))) * 3)
        mesh.visible = part > 0
    }

    private get _camera() {
        return this.viewer.scene.mainCamera as unknown as OrthographicCamera2
    }

    /** Puts the camera over (x, y) */
    aim() {
        this.x = Math.max(4, Math.min(SIZE - 4, this.x))
        this.y = Math.max(4, Math.min(SIZE - 4, this.y))
        this.zoom = Math.max(15, Math.min(62, this.zoom))
        const cam = this._camera, d = 90
        cam.position.set(this.x + Math.sin(YAW) * Math.cos(PITCH) * d, Math.sin(PITCH) * d, this.y + Math.cos(YAW) * Math.cos(PITCH) * d)
        cam.target.set(this.x, 0, this.y)
        cam.near = 1
        cam.far = 260
        cam.frustumSize = this.zoom
        cam.setDirty()
        const canvas = this.viewer.canvas, wide = canvas.clientWidth / Math.max(1, canvas.clientHeight)
        this._sun.position.set(this.x - 24, 48, this.y + 21)
        const f = Math.ceil(this.zoom * Math.max(1.5, wide * 1.15) / 8) * 8
        if (this._sun.shadowFrustum !== f) this._sun.shadowFrustum = f
    }

    /** The point of the map (mm) under a point of the page */
    ground(clientX: number, clientY: number): {x: number, y: number} {
        const r = this.viewer.canvas.getBoundingClientRect(), nx = (clientX - r.left) / r.width * 2 - 1, ny = 1 - (clientY - r.top) / r.height * 2, cam = this._camera as any
        cam.updateMatrixWorld()
        const a = new Vector3(nx, ny, -1).unproject(cam), b = new Vector3(nx, ny, 1).unproject(cam), t = a.y / (a.y - b.y)
        return {x: Math.round((a.x + (b.x - a.x) * t) / mm), y: Math.round((a.z + (b.z - a.z) * t) / mm)}
    }

    /** The point of the page over a point of the map (mm), some metres up */
    page(x: number, y: number, height = 0): {x: number, y: number} {
        const r = this.viewer.canvas.getBoundingClientRect(), v = new Vector3(x * mm, height, y * mm).project(this._camera as any)
        return {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height}
    }

    /** Pixels of a metre */
    get scale() {
        return this.viewer.canvas.clientHeight / this.zoom
    }

    reset(g: Game) {
        for (const s of this._buildings.values()) s.mesh.removeFromParent()
        for (const t of this._towns) for (const m of [t.dark, t.light, ...t.cable]) m.removeFromParent()
        this._buildings.clear()
        this._seen.clear()
        this._spots = []
        this._light.fill(0)
        this._seenCount = this._nodesCount = -1
        this.ghost()
        this.flag()
        this._towns = g.towns.map(town => {
            const name = 'town' + (town.look + 1), dark = this._model(name, this._dark), light = this._model(name)
            const x = town.x + town.w / 2, z = town.y + town.h / 2
            for (const m of [dark, light]) {
                m.position.set(x, 0, z)
                this._root.add(m)
            }
            this._part(light, 0)
            // the yellow cable home: along x, then along z
            const hx = SIZE / 2 + 0.5, hz = SIZE / 2 + 0.5, make = (w: number, d: number, px: number, pz: number) => {
                const m = new Mesh(new BoxGeometry(w, 0.14, d), new PhysicalMaterial({color: '#ffcf1a', roughness: 0.6, metalness: 0}))
                m.position.set(px, 0.07, pz)
                m.receiveShadow = true
                m.visible = false
                this._root.add(m)
                return m
            }
            const w = Math.abs(x - hx), d = Math.abs(z - hz)
            return {town, dark, light, part: 0, run: 0, length: w + d, cable: [make(1, 0.3, x, hz), make(0.3, 1, x, z)]}
        })
        this.x = SIZE / 2
        this.y = SIZE / 2 + 2
    }

    mark(x: number, y: number, color: string) {
        this._spots.push({x, y, t: 0, color})
    }

    /** Where new people of a building go */
    flag(at?: {x: number, y: number}) {
        this._flag.visible = !!at
        if (at) this._flag.position.set(at.x * mm, 1.6, at.y * mm)
    }

    /** The building about to be placed; without one it goes away */
    ghost(g?: Game, kind?: BuildingKind, x = 0, y = 0): boolean {
        if (!g || !kind) {
            this._ghost?.mesh.removeFromParent()
            this._ghost?.pad.removeFromParent()
            this._ghost = undefined
            return false
        }
        const name = kind + g.era, {w, h} = BUILDINGS[kind]
        if (this._ghost?.name !== name) {
            this.ghost()
            const m = new PhysicalMaterial({color: '#ffffff', roughness: 1, metalness: 0, transparent: true, opacity: 0.75})
            m.vertexColors = true
            const mesh = this._model(name, m), pad = new Mesh(new BoxGeometry(w, 0.1, h), new UnlitMaterial({color: '#ffffff', transparent: true, opacity: 0.55}))
            mesh.castShadow = false
            this._root.add(mesh, pad)
            this._ghost = {mesh, pad, name}
        }
        const {mesh, pad} = this._ghost!, fits = canPlace(g, kind, x, y)
        mesh.position.set(x + w / 2, 0.05, y + h / 2)
        pad.position.set(x + w / 2, 0.06, y + h / 2)
        ;((pad.material as any).color as Color).set(fits ? '#7ff0b0' : '#ff6a4a')
        ;((mesh.material as any).color as Color).set(fits ? '#ffffff' : '#ff9a86')
        return fits
    }

    /** After each step */
    stepped(g: Game) {
        for (const u of g.units) {
            const s = this._seen.get(u.id)
            if (s) Object.assign(s, {px: s.x, py: s.y, x: u.x, y: u.y})
            else this._seen.set(u.id, {unit: u, x: u.x, y: u.y, px: u.x, py: u.y, angle: Math.atan2(u.faceX, u.faceY), born: this._time, walked: 0})
        }
        for (const b of g.buildings) {
            const name = b.kind + g.era
            let s = this._buildings.get(b.id)
            if (!s) {
                const mesh = this._model(name)
                mesh.position.set(b.x + b.w / 2, 0, b.y + b.h / 2)
                this._root.add(mesh)
                this._buildings.set(b.id, s = {building: b, mesh, name, part: 0, hop: 0, wait: 0})
            }
            if (s.name !== name && s.next !== name) {
                // the next era spreads from the garage
                s.next = name
                s.wait = Math.hypot(b.x + b.w / 2 - SIZE / 2, b.y + b.h / 2 - SIZE / 2) * 0.09
            }
        }
        for (const e of g.events) if (e.type === 'finished') this._buildings.get(e.building.id)!.hop = 1
    }

    private _land(g: Game, dt: number) {
        const changed = g.seenCount !== this._seenCount
        let moving = changed
        const d = this._ground.image.data as unknown as Uint8Array, base = this._c.set(g.era === 1 ? '#d8b98a' : '#cdc6ae'), dark = new Color(OFFLINE)
        // sRGB bytes: Color holds linear numbers
        base.convertLinearToSRGB()
        dark.convertLinearToSRGB()
        for (let i = 0; i < g.seen.length; i++) {
            if (g.seen[i] && this._light[i] < 1) {
                this._light[i] = Math.min(1, this._light[i] + dt * 2.4)
                moving = true
            }
        }
        if (!moving && this._era === g.era) return
        this._era = g.era
        for (let i = 0; i < g.seen.length; i++) {
            // the mean of a cell and those around it: a soft edge, not steps of a metre
            const cx = i % SIZE, cy = (i - cx) / SIZE
            let l = 0
            for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) l += this._light[Math.max(0, Math.min(SIZE - 1, y)) * SIZE + Math.max(0, Math.min(SIZE - 1, x))] / 9
            const now = this._light[i], flash = now > 0 && now < 1 ? Math.sin(now * Math.PI) * 0.3 : 0
            // land is never quite even
            const grain = 1 + ((i * 7919 ^ i >> 3) % 13 - 6) * 0.004
            for (const [k, a, b] of [[0, dark.r, base.r], [1, dark.g, base.g], [2, dark.b, base.b]]) d[i * 4 + k] = Math.max(0, Math.min(255, ((a + (b - a) * l) * (l ? grain : 1) + flash * (k === 2 ? 0.2 : 1)) * 255))
            d[i * 4 + 3] = 255
        }
        this._ground.needsUpdate = true
    }
    private _era = 0

    /** Trees and what there is to gather, when something of it changed */
    private _things(g: Game) {
        const left = g.nodes.reduce((n, o) => n + Math.ceil(o.left / 10), g.nodes.length * 1000)
        if (g.seenCount === this._seenCount && left === this._nodesCount) return
        this._seenCount = g.seenCount
        this._nodesCount = left
        for (const o of this._props.values()) o.count = 0
        const put = (name: string, x: number, z: number, angle: number, scale: number) => {
            let o = this._props.get(name)
            if (!o) this._props.set(name, o = this._instanced(this._kit.get(name)!, this._solid, 300, true))
            this._put(o, x, 0, z, angle, scale)
        }
        for (const t of g.trees) if (g.seen[t.y * SIZE + t.x]) put(t.look ? 'tree1' : 'tree2', t.x + 0.5, t.y + 0.5, t.x * 1.7 + t.y, 0.85 + (t.x * 13 + t.y * 7) % 10 * 0.04)
        for (const n of g.nodes) {
            if (!isSeen(g, n)) continue
            const name = n.kind === 'chips' ? n.id % 2 ? 'chips' : 'chips2' : n.kind, full = n.kind === 'club' ? 250 : n.kind === 'chips' ? 140 : 300
            put(name, n.x + n.w / 2, n.y + n.h / 2, n.kind === 'club' ? 0.6 : n.id * 1.3 % 0.8, n.kind === 'club' ? 1 : 0.6 + 0.4 * n.left / full)
        }
        for (const o of this._props.values()) {
            o.instanceMatrix.needsUpdate = true
            o.visible = o.count > 0
        }
    }

    draw(g: Game, part: number, dt: number, units: Set<number>, things: Set<number>) {
        this._time += dt
        this.aim()
        this._land(g, dt)
        this._things(g)
        const live = [...Object.values(this._units), this._loads, this._rings, this._marks]
        for (const o of live) o.count = 0

        for (const s of this._seen.values()) {
            const u = s.unit, x = (s.px + (s.x - s.px) * part) * mm, z = (s.py + (s.y - s.py) * part) * mm, moves = s.x !== s.px || s.y !== s.py
            let turn = Math.atan2(u.faceX, u.faceY) - s.angle
            turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
            s.angle += turn * Math.min(1, dt * 12)
            const beat = this._time * 9 + u.id, grow = Math.min(1, (this._time - s.born) * 4)
            const hop = u.kind === 'courier' ? 0 : moves ? Math.abs(Math.sin(beat)) * 0.14 : u.busy ? Math.max(0, Math.sin(beat * 0.8)) * 0.2 : 0
            const lean = u.busy && !moves ? Math.max(0, Math.sin(beat * 0.8)) * 0.16 : 0, scale = 0.78 * grow
            this._put(this._units[u.kind], x + Math.sin(s.angle) * lean, hop, z + Math.cos(s.angle) * lean, s.angle, scale)
            if (u.load) this._put(this._loads, x - Math.sin(s.angle) * 0.42, hop + 1.25, z - Math.cos(s.angle) * 0.42, s.angle, 0.7 + u.load * 0.05, 0.4 + u.load * 0.09, 0.7 + u.load * 0.05, this._c.set(RES_COLOR[u.loadOf]))
            if (units.has(u.id)) this._put(this._rings, x, 0.09, z, 0, 0.85, 1, 0.85, this._c.set('#ffffff'))
        }
        for (const s of this._buildings.values()) this._building(s, dt)
        for (const t of [...g.buildings, ...g.nodes] as Thing[]) if (things.has(t.id)) this._put(this._rings, t.x + t.w / 2, 0.1, t.y + t.h / 2, 0, t.w * 0.68, 1, t.h * 0.68, this._c.set('#ffffff'))
        for (const t of this._towns) this._town(t, dt)
        this._spots = this._spots.filter(s => {
            s.t += dt * 2.2
            if (s.t >= 1) return false
            const r = 1.3 * (1 - s.t) + 0.2
            this._put(this._marks, s.x * mm, 0.12, s.y * mm, 0, r, 1, r, this._c.set(s.color))
            return true
        })
        this._flag.position.y = 1.7 + Math.sin(this._time * 4) * 0.2
        this._flag.rotation.y = this._time
        for (const o of live) {
            o.instanceMatrix.needsUpdate = true
            if (o.instanceColor) o.instanceColor.needsUpdate = true
            o.visible = o.count > 0
        }
        this.viewer.setDirty()
        this.viewer.renderManager.resetShadows()
    }

    private _building(s: Shown, dt: number) {
        const b = s.building
        s.hop = Math.max(0, s.hop - dt * 3)
        const jump = Math.sin(s.hop * Math.PI)
        s.mesh.scale.set(1 + jump * 0.05, 1 + jump * 0.12, 1 + jump * 0.05)
        if (s.next) {
            // the old one goes down piece by piece, the new one comes up in its place
            if ((s.wait -= dt) > 0) return
            s.part -= dt * 1.8
            if (s.part <= 0) {
                const {position} = s.mesh
                s.mesh.removeFromParent()
                s.mesh = this._model(s.next)
                s.mesh.position.copy(position)
                this._root.add(s.mesh)
                s.name = s.next
                s.next = undefined
                s.part = 0
            }
            return this._part(s.mesh, s.part)
        }
        const to = b.done ? 1 : 0.06 + 0.9 * b.built / BUILDINGS[b.kind].work
        s.part = s.part < to ? Math.min(to, s.part + dt * 1.1) : to
        this._part(s.mesh, s.part)
    }

    private _town(t: ShownTown, dt: number) {
        if (!t.town.online || t.part >= 1) return
        t.run = Math.min(1, t.run + dt / 1.3)
        // the cable comes from home; the town lights up when it arrives
        const x = t.town.x + t.town.w / 2, z = t.town.y + t.town.h / 2, h = SIZE / 2 + 0.5, w = Math.abs(x - h), done = t.run * t.length
        const a = Math.min(w, done), b = Math.max(0, done - w), [first, second] = t.cable
        first.visible = a > 0.01
        first.scale.x = a
        first.position.x = h + Math.sign(x - h) * a / 2
        second.visible = b > 0.01
        second.scale.z = b
        second.position.z = h + Math.sign(z - h) * b / 2
        if (t.run < 1) return
        t.part = Math.min(1, t.part + dt * 1.2)
        this._part(t.light, t.part)
        this._part(t.dark, t.part < 1 ? 1 : 0)
        t.dark.scale.setScalar(0.985)
    }
}
