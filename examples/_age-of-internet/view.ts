/** The picture of the game, drawn with threepipe. It reads the state and never changes it. */
import {
    BoxGeometry, BufferGeometry, Color, ConeGeometry, DataTexture, DirectionalLight2, DynamicDrawUsage, HemisphereLight2, InstancedMesh2, LinearFilter,
    Matrix4, Mesh, Object3D, OrthographicCamera2, PhysicalMaterial, PlaneGeometry, Quaternion, RGBAFormat, RingGeometry, SRGBColorSpace, ThreeViewer,
    UnlitMaterial, Vector3,
} from 'threepipe'
import {CITIZEN_LOOKS, citizenGeometry, unitGeometry} from './models.js'
import {Building, BUILDINGS, BuildingKind, canPlace, Citizen, Game, HEAP, isSeen, Place, SIZE, Thing, Unit, UnitKind} from './sim.js'

const FILES = 'https://files.threepipe.org/p/age-of-internet/'
const TEAM = '#0f8a8d', OFFLINE = '#0b5c5f'
const mm = 0.001
/** The camera looks from the south-east, down: it moves and zooms, and never turns */
const YAW = 0.62, PITCH = 0.72
/** Texels a metre of the land has: its streets have edges */
const FINE = 4, LAND = SIZE * FINE
const UNIT_KINDS: UnitKind[] = ['intern', 'courier']

interface Walker {of: Unit | Citizen, x: number, y: number, px: number, py: number, angle: number, born: number, walked: number}
interface Shown {building: Building, mesh: Mesh, name: string, /** 0–1 of its triangles */ part: number, next?: string, hop: number, wait: number}
interface ShownPlace {place: Place, dark: Mesh, light: Mesh, part: number}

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
    private _parts!: InstancedMesh2
    /** Small things that are carried or stand about: a computer, a pizza box, coins */
    private _small: Record<'computer' | 'boxpizza' | 'cash', InstancedMesh2> = {} as any
    private _citizens: InstancedMesh2[] = []
    private _rings!: InstancedMesh2
    private _marks!: InstancedMesh2
    private _flag!: Mesh
    private _ghost?: {mesh: Mesh, pad: Mesh, name: string}
    private _walkers = new Map<number, Walker>()
    private _buildings = new Map<number, Shown>()
    private _places: ShownPlace[] = []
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
        const kit = await this.viewer.assetManager.importer.importSingle<any>(FILES + 'kit-2.glb')
        if (!kit) throw new Error('The models did not load')
        kit.traverse((o: any) => {
            if (o.geometry) this._kit.set(o.name || o.parent?.name, o.geometry)
        })
        // the land: some texels a metre, dark until somebody was near
        const data = new Uint8Array(LAND * LAND * 4)
        this._ground = new DataTexture(data, LAND, LAND, RGBAFormat)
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
        for (let i = 0; i < CITIZEN_LOOKS; i++) this._citizens.push(this._instanced(citizenGeometry(i), this._solid, 60, true))
        this._parts = this._instanced(new BoxGeometry(0.5, 0.4, 0.5), new PhysicalMaterial({color: '#ffffff', roughness: 1, metalness: 0}), 60, true)
        for (const k of ['computer', 'boxpizza', 'cash'] as const) this._small[k] = this._instanced(this._kit.get(k)!, this._solid, 160, true)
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
        for (const t of this._places) for (const m of [t.dark, t.light]) m.removeFromParent()
        this._buildings.clear()
        this._walkers.clear()
        this._spots = []
        this._light.fill(0)
        this._seenCount = this._nodesCount = -1
        this.ghost()
        this.flag()
        this._places = g.places.map(place => {
            const name = place.kind === 'house' ? 'house' + (place.look + 1) : place.kind, dark = this._model(name, this._dark), light = this._model(name)
            for (const m of [dark, light]) {
                m.position.set(place.x + place.w / 2, 0, place.y + place.h / 2)
                this._root.add(m)
            }
            this._part(light, 0)
            return {place, dark, light, part: 0}
        })
        const home = g.buildings[0]
        this.x = home.x + home.w / 2 + 2
        this.y = home.y + home.h / 2 + 4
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
        const name = kind + (kind === 'oven' ? 1 : g.era), {w, h} = BUILDINGS[kind]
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
        for (const u of [...g.units, ...g.citizens]) {
            const s = this._walkers.get(u.id)
            if (s) Object.assign(s, {px: s.x, py: s.y, x: u.x, y: u.y})
            else this._walkers.set(u.id, {of: u, x: u.x, y: u.y, px: u.x, py: u.y, angle: Math.atan2(u.faceX, u.faceY), born: this._time, walked: 0})
        }
        for (const id of this._walkers.keys()) if (!g.units.some(u => u.id === id) && !g.citizens.some(c => c.id === id)) this._walkers.delete(id)
        for (const b of g.buildings) {
            const name = b.kind + (b.kind === 'oven' ? 1 : g.era)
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
                s.wait = Math.hypot(b.x + b.w / 2 - g.buildings[0].x, b.y + b.h / 2 - g.buildings[0].y) * 0.09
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
        const street = new Color(g.era === 1 ? '#a89c8a' : '#94959a').convertLinearToSRGB(), line = new Color('#e9dfc4').convertLinearToSRGB(), n = SIZE * SIZE
        const at = (x: number, y: number) => Math.max(0, Math.min(SIZE - 1, y)) * SIZE + Math.max(0, Math.min(SIZE - 1, x))
        // the mean of a cell and those around it: a soft edge, not steps of a metre
        const soft = this._soft, now = this._now
        for (let i = 0; i < n; i++) {
            const cx = i % SIZE, cy = (i - cx) / SIZE, v = this._light[i]
            let l = 0
            for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) l += this._light[at(x, y)] / 9
            soft[i] = l
            now[i] = v > 0 && v < 1 ? Math.sin(v * Math.PI) * 0.3 : 0
        }
        for (let ty = 0; ty < LAND; ty++) {
            const fy = (ty + 0.5) / FINE - 0.5, y0 = Math.floor(fy), ky = fy - y0, cy = ty / FINE | 0
            for (let tx = 0; tx < LAND; tx++) {
                const fx = (tx + 0.5) / FINE - 0.5, x0 = Math.floor(fx), kx = fx - x0, cx = tx / FINE | 0, c = cy * SIZE + cx, i = (ty * LAND + tx) * 4
                const l = (soft[at(x0, y0)] * (1 - kx) + soft[at(x0 + 1, y0)] * kx) * (1 - ky) + (soft[at(x0, y0 + 1)] * (1 - kx) + soft[at(x0 + 1, y0 + 1)] * kx) * ky
                // land is never quite even; a street has a dashed line in its middle
                const road = g.road[c], mid = road && (cx % 20 === 1 && cy % 20 > 2 && tx % FINE > 0 && tx % FINE < 3 && ty % 16 < 8 || cy % 20 === 1 && cx % 20 > 2 && ty % FINE > 0 && ty % FINE < 3 && tx % 16 < 8)
                const to = road ? mid ? line : street : base, grain = 1 + ((c * 7919 ^ c >> 3) % 13 - 6) * (road ? 0.002 : 0.004), f = now[c]
                d[i] = Math.min(255, ((dark.r + (to.r * grain - dark.r) * l) + f) * 255)
                d[i + 1] = Math.min(255, ((dark.g + (to.g * grain - dark.g) * l) + f) * 255)
                d[i + 2] = Math.min(255, ((dark.b + (to.b * grain - dark.b) * l) + f * 0.2) * 255)
                d[i + 3] = 255
            }
        }
        this._ground.needsUpdate = true
    }
    private _era = 0
    private _soft = new Float32Array(SIZE * SIZE)
    private _now = new Float32Array(SIZE * SIZE)

    /** Trees and what there is to gather, when something of it changed */
    private _things(g: Game) {
        const left = g.heaps.reduce((n, o) => n + Math.ceil(o.left / 10), g.heaps.length * 1000) + g.investors.filter(i => !i.found).length * 1e6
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
        for (const h of g.heaps) if (isSeen(g, h)) put(h.id % 2 ? 'heap1' : 'heap2', h.x + h.w / 2, h.y + h.h / 2, h.id * 1.3, 0.6 + 0.4 * h.left / HEAP.left)
        for (const i of g.investors) if (!i.found && isSeen(g, i)) put('investor', i.x + 0.5, i.y + 0.5, 0.6, 0.85)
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
        const live = [...Object.values(this._units), ...this._citizens, ...Object.values(this._small), this._parts, this._rings, this._marks]
        for (const o of live) o.count = 0

        for (const s of this._walkers.values()) {
            const u = s.of, x = (s.px + (s.x - s.px) * part) * mm, z = (s.py + (s.y - s.py) * part) * mm, moves = s.x !== s.px || s.y !== s.py
            let turn = Math.atan2(u.faceX, u.faceY) - s.angle
            turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
            s.angle += turn * Math.min(1, dt * 12)
            const beat = this._time * 9 + u.id
            if (!('kind' in u)) {
                // people of the city are out of sight at home, at work and in the dark
                if (u.doing === 'home' || u.doing === 'work' || !g.seen[(z | 0) * SIZE + (x | 0)]) continue
                const hop = moves ? Math.abs(Math.sin(beat)) * 0.12 : 0
                this._put(this._citizens[u.look % CITIZEN_LOOKS], x, hop, z, s.angle, 0.68)
                if (u.computer) this._put(this._small.computer, x, hop + 2.1, z, s.angle, 0.72)
                continue
            }
            const grow = Math.min(1, (this._time - s.born) * 4)
            const hop = u.kind === 'courier' ? 0 : moves ? Math.abs(Math.sin(beat)) * 0.14 : u.busy ? Math.max(0, Math.sin(beat * 0.8)) * 0.2 : 0
            const lean = u.busy && !moves ? Math.max(0, Math.sin(beat * 0.8)) * 0.16 : 0
            this._put(this._units[u.kind], x + Math.sin(s.angle) * lean, hop, z + Math.cos(s.angle) * lean, s.angle, 0.78 * grow)
            // what they carry is over their heads, so that one sees it from here
            const top = hop + (u.kind === 'courier' ? 2.75 : 2.35)
            if (u.computers) for (let k = 0; k < u.computers; k++) this._put(this._small.computer, x, top + k * 0.85, z, s.angle, 0.8)
            else if (u.cash) this._put(this._small.cash, x, top, z, s.angle, 1)
            else if (u.load && u.loadOf === 'pizza') for (let k = 0; k < u.load; k += 4) this._put(this._small.boxpizza, x, top + k * 0.075, z, s.angle + k, 1.05)
            else if (u.load) this._put(this._parts, x, top + 0.2, z, s.angle, 0.8 + u.load * 0.05, 0.5 + u.load * 0.09, 0.8 + u.load * 0.05, this._c.set('#8f9a94'))
            if (units.has(u.id)) this._put(this._rings, x, 0.09, z, 0, 0.85, 1, 0.85, this._c.set('#ffffff'))
        }
        for (const s of this._buildings.values()) this._building(s, dt)
        for (const t of [...g.buildings, ...g.heaps, ...g.places] as Thing[]) if (things.has(t.id)) this._put(this._rings, t.x + t.w / 2, 0.1, t.y + t.h / 2, 0, t.w * 0.68, 1, t.h * 0.68, this._c.set('#ffffff'))
        for (const p of this._places) this._place(g, p, dt)
        // your shelf: finished computers beside the garage
        const home = g.buildings[0]
        for (let i = 0; i < Math.min(12, g.computers); i++) this._put(this._small.computer, home.x + home.w + 0.5, i % 3 * 0.85, home.y + 1 + (i / 3 | 0) * 1.1, 0.6, 0.8)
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

    private _place(g: Game, s: ShownPlace, dt: number) {
        const p = s.place
        if (s.part < 1 && isSeen(g, p)) {
            // from the ground up, as the dark goes
            s.part = Math.min(1, s.part + dt * 1.4)
            this._part(s.light, s.part)
            s.dark.visible = s.part < 1
            s.dark.scale.setScalar(0.985)
        }
        // what it owns stands in front of it, beside the door
        if (s.part >= 1) for (let i = 0; i < p.computers; i++) this._put(this._small.computer, p.x + p.w / 2 + (i % 2 ? 1 : -1) * (1.5 + (i >> 1) * 1.05), 0.02, p.y + p.h - 0.15, 0.2, 0.72)
    }
}
