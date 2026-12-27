/** The picture of the game, drawn with threepipe. It reads the state and never changes it. */
import {
    BufferGeometry, CircleGeometry, Color, DirectionalLight2, HemisphereLight2, InstancedMesh2, Matrix4, Mesh, Object3D, OrthographicCamera2,
    PhysicalMaterial, PlaneGeometry, Quaternion, RingGeometry, ThreeViewer, UnlitMaterial, Vector3,
} from 'threepipe'
import {
    appleGeometry, benchGeometry, coinsGeometry, crateGeometry, flowerGeometry, garageGeometry, goodsGeometry, glowGeometry, heapGeometry, houseGeometry, lidGeometry, LOOKS, personGeometry,
    pieceGeometry, planksGeometry, Pose, signpostGeometry, STAND_TOP, standGeometries, tableGeometry, TOWNSPEOPLE, tuftGeometry, tvGeometry, woodGeometry, workGeometry, YOU,
} from './models.js'
import {BENCH, Game, GARAGE, Goods, HEAP, HOMES, isInside, Name, Person, PIECES, PLACES, Point, SCRAP, SIZE, STAND, TIME, TOWN, TV_SPOTS, WOOD, YARD} from './sim.js'

const mm = 0.001, GRASS = '#a7bd68'
/** The camera looks from the south-east, down: it moves and zooms, and never turns */
const YAW = 0.62, PITCH = 0.72
const TALL = 0.78, BENCH_TOP = 1.02
const WALKS: Pose[] = ['stand', 'stepLeft', 'stepRight', 'carry', 'carryLeft', 'carryRight']

/** A computer with its pieces to show one by one */
interface Computer {all: Object3D, pieces: Mesh[], glow: Mesh}

/** Somebody, with what they hold */
interface Figure {all: Object3D, poses: Map<Pose, Mesh>, computer: Computer, tv: Mesh, coins: Mesh, goods: Map<string, Mesh>, planks: Mesh, angle: number, from: Point, to: Point}

/** Somebody of the houses, what they do it with, and the computer that takes its place */
interface Shown {figure: Figure, thing: Mesh, computer: Computer, /** finished pieces beside the table */ goods: Mesh[]}
/** How fast hands move at the table: typing, thinking about a move, sums. Omar stands */
const HASTE: Record<Name, number> = {Rosa: 13, Omar: 0, Kenji: 1.1, Ada: 6}

export class GameView {
    readonly viewer: ThreeViewer
    /** Where the camera looks (m), and how much of the field is in its height (m) */
    x = SIZE / 2
    y = SIZE / 2
    zoom = 20
    private _root = new Object3D()
    private _solid = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0})
    private _lidMaterial = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0, transparent: true})
    private _bright = new UnlitMaterial({color: '#ffffff'})
    private _sun = new DirectionalLight2(0xfff1dc, 2.7)
    private _lid!: Mesh
    private _open = 0
    private _you!: Figure
    private _neighbours: Shown[] = []
    private _visitors: {figure: Figure, id: number}[] = []
    private _wood!: Mesh
    private _scrap: Mesh[] = []
    private _stand = new Object3D()
    private _standParts: Mesh[] = []
    private _planks!: Mesh
    private _shelf: Computer[] = []
    private _ghost = new Object3D()
    private _ghostMaterial = new UnlitMaterial({color: '#ffffff', transparent: true, opacity: 0.6, depthTest: false})
    private _tvs: Mesh[] = []
    private _benchTv!: Mesh
    private _loose: Mesh[] = []
    private _making!: Computer
    private _yard: Computer[] = []
    private _ring!: Mesh
    private _ringAge = 1
    private _time = 0
    /** When the newest piece went in: it drops into its place */
    private _dropped = -9
    private _pieces = 0

    constructor(canvas: HTMLCanvasElement) {
        this.viewer = new ThreeViewer({canvas, msaa: true, renderScale: 'auto', tonemap: false, camera: {type: 'orthographic', controlsMode: ''}})
        const scene = this.viewer.scene
        scene.backgroundColor = new Color(GRASS)
        scene.addObject(this._root as any)
        this._solid.vertexColors = this._lidMaterial.vertexColors = this._bright.vertexColors = this._ghostMaterial.vertexColors = true
        this._sun.castShadow = true
        this._sun.shadowMapSize.setScalar(2048)
        scene.addObject(this._sun)
        scene.addObject(new HemisphereLight2(0xf4fbff, 0xb9ab8c, 2))
        this._build()
    }

    private _mesh(g: BufferGeometry, to: Object3D = this._root, material: any = this._solid) {
        const m = new Mesh(g, material)
        m.castShadow = m.receiveShadow = true
        to.add(m)
        return m
    }

    private _computer(to: Object3D = this._root): Computer {
        const all = new Object3D(), pieces = PIECES.map(p => this._mesh(pieceGeometry(p), all)), glow = this._mesh(glowGeometry(), all, this._bright)
        glow.castShadow = false
        to.add(all)
        return {all, pieces, glow}
    }

    private _figure(look: typeof YOU, poses: Pose[]): Figure {
        const all = new Object3D(), hands = new Object3D()
        all.scale.setScalar(TALL)
        hands.position.set(0, 1.25, 0.85)
        all.add(hands)
        this._root.add(all)
        const f: Figure = {
            all, poses: new Map(poses.map(p => [p, this._mesh(personGeometry(look, p), all)])), tv: this._mesh(tvGeometry(), hands), computer: this._computer(hands),
            coins: this._mesh(coinsGeometry(), hands), goods: new Map((['book', 'apples', 'puzzles', 'map'] as Goods[]).map(k => [k, this._mesh(goodsGeometry(k), hands)])), planks: this._mesh(planksGeometry(), hands), angle: 0, from: {x: 0, y: 0}, to: {x: 0, y: 0},
        }
        for (const o of [f.tv, f.computer.all, f.planks, ...f.goods.values()]) o.scale.setScalar(1 / TALL)
        f.coins.position.y = 0.2
        return f
    }

    /** Where somebody is, which way they look and what they hold. `busy`: a pose for what they do on the spot */
    private _move(f: Figure, u: Person, part: number, dt: number, busy?: Pose) {
        const moves = f.from.x !== f.to.x || f.from.y !== f.to.y, x = f.from.x + (f.to.x - f.from.x) * part, y = f.from.y + (f.to.y - f.from.y) * part
        let turn = Math.atan2(u.faceX, u.faceY) - f.angle
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
        f.angle += turn * Math.min(1, dt * 12)
        const beat = this._time * 7.5, left = Math.sin(beat) > 0, steps = moves && Math.abs(Math.sin(beat)) > 0.35
        const pose = !moves && busy || (u.carries ? steps ? left ? 'carryLeft' : 'carryRight' : 'carry' : u.lift ? 'carry' : steps ? left ? 'stepLeft' : 'stepRight' : 'stand')
        for (const [p, m] of f.poses) m.visible = p === pose
        f.all.position.set(x * mm, (isInside({x, y}) ? 0.08 : 0) + (moves ? Math.abs(Math.sin(beat)) * 0.07 : 0), y * mm)
        f.all.rotation.y = f.angle
        f.tv.visible = u.carries === 'tv'
        f.computer.all.visible = u.carries === 'computer'
        for (const [k, m] of f.goods) m.visible = u.carries === k
        f.planks.visible = u.carries === 'wood'
        return isInside({x, y})
    }

    private _build() {
        const flat = (color: string) => new PhysicalMaterial({color, roughness: 1, metalness: 0})
        const land = this._mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), this._root, flat(GRASS))
        land.castShadow = false
        // the field: lighter and darker places, grass, a few flowers
        let seed = 7
        const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
        const spread = (g: BufferGeometry, material: any, n: number, size: () => [number, number, number], y = 0, shadow = false) => {
            const o = new InstancedMesh2(g as any, material, n), m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0)
            for (let i = 0; i < n; i++) {
                let x = 0, z = 0
                do {
                    x = -14 + rand() * (SIZE + 28)
                    z = -14 + rand() * (SIZE + 28)
                } while (shadow && [GARAGE, HEAP, ...HOMES.map(h => h.house)].some(b => x > b.x * mm - 0.8 && x < (b.x + b.w) * mm + 0.8 && z > b.y * mm - 0.8 && z < (b.y + b.h) * mm + 3))
                o.setMatrixAt(i, m.compose(new Vector3(x, y + i * 0.00002, z), q.setFromAxisAngle(up, rand() * 6.28), new Vector3(...size())))
            }
            o.frustumCulled = false
            o.receiveShadow = true
            this._root.add(o)
        }
        const disc = () => new CircleGeometry(1, 28).rotateX(-Math.PI / 2)
        const round = (a: number, b: number) => (): [number, number, number] => {
            const s = a + rand() * b
            return [s, 1, s * (0.6 + rand() * 0.4)]
        }
        spread(disc(), flat('#b1c671'), 60, round(2, 4), 0.004)
        spread(disc(), flat('#9fb561'), 60, round(1.5, 3), 0.008)
        const even = (): [number, number, number] => {
            const s = 0.8 + rand() * 0.6
            return [s, s, s]
        }
        spread(tuftGeometry(), this._solid, 420, even, 0, true)
        spread(flowerGeometry(), this._solid, 90, even, 0, true)

        // the path to the town, worn into the grass
        const path = new CircleGeometry(1, 24).rotateX(-Math.PI / 2), earth = flat('#cdbb84')
        for (let i = 0; i < 62; i++) {
            const m = this._mesh(path, this._root, earth), x = -26 + i * 0.64
            m.castShadow = false
            m.position.set(x, 0.012 + i * 0.0002, TOWN.y * mm + Math.sin(x * 0.45) * 0.35)
            m.scale.set(1, 1, 0.75 - Math.max(0, i - 50) * 0.05)
        }
        this._mesh(signpostGeometry()).position.set(10.2, 0, 33.2)

        const mid = {x: (GARAGE.x + GARAGE.w / 2) * mm, y: (GARAGE.y + GARAGE.h / 2) * mm}
        const garage = this._mesh(garageGeometry())
        this._lid = this._mesh(lidGeometry(), this._root, this._lidMaterial)
        for (const m of [garage, this._lid]) m.position.set(mid.x, 0, mid.y)
        const bench = new Object3D(), top = new Object3D()
        bench.position.set((BENCH.x + BENCH.w / 2) * mm, 0, (BENCH.y + BENCH.h / 2) * mm)
        top.position.y = BENCH_TOP
        bench.add(top)
        this._root.add(bench)
        this._mesh(benchGeometry(), bench)
        this._benchTv = this._mesh(tvGeometry(), top)
        this._making = this._computer(top)
        // the pieces wait at both ends of the bench until they go in
        this._loose = PIECES.map((p, i) => {
            const m = this._mesh(pieceGeometry(p), top)
            m.scale.setScalar(0.5)
            m.position.set([-1.05, 1, -1.05, 1.02][i], 0, [0.28, 0.32, -0.3, -0.25][i])
            return m
        })
        for (const s of TV_SPOTS) {
            const m = this._mesh(tvGeometry())
            m.position.set(s.x * mm, 0.08, s.y * mm)
            this._tvs.push(m)
        }
        for (const s of YARD) {
            const c = this._computer()
            c.all.position.set(s.x * mm, 0, s.y * mm)
            this._yard.push(c)
        }

        const heap = new Object3D()
        heap.position.set((HEAP.x + HEAP.w / 2) * mm, 0, (HEAP.y + HEAP.h / 2) * mm)
        this._root.add(heap)
        this._mesh(heapGeometry(), heap)
        // the last of them lie on top, and go first
        this._scrap = ([[-0.7, 0, -0.2, 0.5, 0], [0.55, 0, 0.15, -0.4, 0.1], [0, 0, -0.75, 0.1, 0], [-0.2, 0, 0.55, 0.9, -0.15], [-0.25, 0.85, -0.3, -0.3, 0.12], [0.55, 0.8, -0.35, 0.7, -0.2]] as const).slice(0, SCRAP).map(([x, y, z, turn, lean]) => {
            const m = this._mesh(tvGeometry(), heap)
            m.position.set(x, y + 0.06, z)
            m.rotation.set(lean, turn, lean)
            return m
        })
        this._wood = this._mesh(woodGeometry())
        this._wood.position.set(WOOD.x * mm - 0.25, 0, WOOD.y * mm)
        // the stand, piece by piece, and the picture of it while you choose a place
        const pieces = standGeometries()
        this._root.add(this._stand, this._ghost)
        this._standParts = pieces.map(p => this._mesh(p, this._stand))
        this._planks = this._mesh(planksGeometry(), this._stand)
        this._planks.position.set(0, 0, 0.1)
        for (const p of pieces) {
            // over everything: also where a house would hide it
            const m = this._mesh(p, this._ghost, this._ghostMaterial)
            m.castShadow = false
            m.renderOrder = 10
        }
        for (const x of PLACES) {
            const c = this._computer(this._stand)
            c.all.position.set(x * mm, STAND_TOP, 0.06)
            c.all.scale.setScalar(0.95)
            this._shelf.push(c)
        }
        this._you = this._figure(YOU, [...WALKS, 'workLeft', 'workRight'])
        this._visitors = TOWNSPEOPLE.map(look => ({figure: this._figure(look, WALKS), id: -1}))
        this._neighbours = HOMES.map(({name, house, table, craft}) => {
            const walls = this._mesh(houseGeometry(name)), desk = new Object3D()
            walls.position.set((house.x + house.w / 2) * mm, 0, (house.y + house.h / 2) * mm)
            desk.position.set((table.x + table.w / 2) * mm, 0.06, (table.y + table.h / 2) * mm)
            this._root.add(desk)
            this._mesh(tableGeometry(name), desk)
            // they sit at its right, and what they work on looks at them
            const thing = this._mesh(workGeometry(name), desk), computer = this._computer(desk)
            for (const o of [thing, computer.all]) {
                o.position.set(0, name === 'Omar' ? 0.95 : 0.92, name === 'Omar' ? -0.34 : -0.1)
                o.rotation.y = Math.PI / 2
            }
            computer.all.scale.setScalar(name === 'Omar' ? 0.68 : 0.85)
            // Omar's apples lie on the stand, the others have a box
            const {what, most} = craft, crate = name === 'Omar' ? undefined : this._mesh(crateGeometry(), desk)
            crate?.position.set(-0.1, 0, 1.08)
            const goods = Array.from({length: most}, (_, i) => {
                const m = this._mesh(crate ? goodsGeometry(what) : appleGeometry(), desk)
                if (!crate) m.position.set((i % 4 - 1.5) * 0.21, 0.95, 0.18 + (i >> 2) * 0.2)
                else if (what === 'map') m.position.set(-0.1, 0.47 + (i > 2 ? 0.15 : 0), 0.9 + (i > 2 ? 1 : i) * 0.18)
                else m.position.set(-0.38 + i % 2 * 0.54, 0.47 + (i >> 1) * (what === 'book' ? 0.15 : 0.085), 1.08)
                return m
            })
            return {thing, computer, goods, figure: this._figure(LOOKS[name], name === 'Omar' ? WALKS : [...WALKS, 'sitLeft', 'sitRight'])}
        })

        this._ring = this._mesh(new RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2), this._root, new UnlitMaterial({color: '#ffffff', transparent: true}))
        this._ring.castShadow = this._ring.receiveShadow = false
        this._ring.visible = false
        this.ghost()
    }

    private get _camera() {
        return this.viewer.scene.mainCamera as unknown as OrthographicCamera2
    }

    private _aim() {
        this.x = Math.max(6, Math.min(SIZE - 6, this.x))
        this.y = Math.max(6, Math.min(SIZE - 6, this.y))
        this.zoom = Math.max(9, Math.min(60, this.zoom))
        const cam = this._camera, d = 90
        cam.position.set(this.x + Math.sin(YAW) * Math.cos(PITCH) * d, Math.sin(PITCH) * d, this.y + Math.cos(YAW) * Math.cos(PITCH) * d)
        cam.target.set(this.x, 0, this.y)
        cam.near = 1
        cam.far = 260
        cam.frustumSize = this.zoom
        cam.setDirty()
        const canvas = this.viewer.canvas, wide = canvas.clientWidth / Math.max(1, canvas.clientHeight)
        this._sun.position.set(this.x - 24, 48, this.y + 21)
        this._sun.lookAt(this.x, 0, this.y)
        const f = Math.ceil(this.zoom * Math.max(1.5, wide * 1.15) / 8) * 8
        if (this._sun.shadowFrustum !== f) this._sun.shadowFrustum = f
    }

    /** The point of the field (mm) under a point of the page, some metres up */
    ground(clientX: number, clientY: number, height = 0): Point {
        const r = this.viewer.canvas.getBoundingClientRect(), nx = (clientX - r.left) / r.width * 2 - 1, ny = 1 - (clientY - r.top) / r.height * 2, cam = this._camera as any
        cam.updateMatrixWorld()
        const a = new Vector3(nx, ny, -1).unproject(cam), b = new Vector3(nx, ny, 1).unproject(cam), t = (a.y - height) / (a.y - b.y)
        return {x: Math.round((a.x + (b.x - a.x) * t) / mm), y: Math.round((a.z + (b.z - a.z) * t) / mm)}
    }

    /** The point of the page over a point of the field (mm), some metres up */
    page(x: number, y: number, height = 0): Point {
        const r = this.viewer.canvas.getBoundingClientRect(), v = new Vector3(x * mm, height, y * mm).project(this._camera as any)
        return {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height}
    }

    /** The garage, up to its roof, is under a point of the page */
    onGarage(clientX: number, clientY: number): boolean {
        return this._on(GARAGE, this._open > 0.5 ? 2 : 4.6, clientX, clientY)
    }

    /** Who, or whose house or table, is under a point of the page: a place in `neighbours`, or -1 */
    onNeighbour(clientX: number, clientY: number): number {
        const far = HOMES.map((_, i) => {
                const p = this.over(i, 1.1)
                return Math.hypot(p.x - clientX, p.y - clientY)
            }), near = far.indexOf(Math.min(...far))
        if (far[near] < Math.max(30, 1.2 * this.viewer.canvas.clientHeight / this.zoom)) return near
        // of two houses under it, the one in front
        const all = HOMES.map((h, i) => ({i, front: h.house.x * Math.sin(YAW) + h.house.y * Math.cos(YAW), on: this._on(h.house, 4, clientX, clientY) || this._on(h.table, 1.4, clientX, clientY)}))
        return all.filter(o => o.on).sort((a, b) => b.front - a.front)[0]?.i ?? -1
    }

    /** The scrap heap is under a point of the page */
    onHeap(clientX: number, clientY: number): boolean {
        return this._on(HEAP, 1.8, clientX, clientY)
    }

    /** The stand is under a point of the page */
    onStand(s: Point | undefined, clientX: number, clientY: number): boolean {
        return !!s && this._on({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h}, 3.5, clientX, clientY)
    }

    /** Shows the stand where it might be, red where it does not fit */
    ghost(at?: Point, fits = true) {
        this._ghost.visible = !!at
        if (!at) return
        this._ghost.position.set(at.x * mm, 0.03, at.y * mm)
        this._ghostMaterial.color.set(fits ? '#ffffff' : '#ff6a50')
    }

    private _on(o: typeof GARAGE, top: number, clientX: number, clientY: number) {
        for (let h = 0; h <= top; h += 0.4) {
            const p = this.ground(clientX, clientY, h)
            if (p.x > o.x && p.x < o.x + o.w && p.y > o.y && p.y < o.y + o.h) return true
        }
        return false
    }

    /** The point of the page over somebody, some metres up */
    over(who: 'you' | number | {id: number}, height: number) {
        const f = who === 'you' ? this._you : typeof who === 'number' ? this._neighbours[who].figure : this._visitors.find(o => o.id === who.id)?.figure, p = (f ?? this._you).all.position
        return this.page(p.x / mm, p.z / mm, height)
    }

    /** A ring where somebody was sent */
    mark(p: Point) {
        this._ring.position.set(p.x * mm, 0.05, p.y * mm)
        this._ringAge = 0
    }

    private _everybody(g: Game): [Figure, Person][] {
        const from = g.visitors.flatMap(v => {
            const o = this._visitors.find(a => a.id === v.id)
            return o ? [[o.figure, v] as [Figure, Person]] : []
        })
        return [[this._you, g.you], ...from, ...g.neighbours.map((n, i) => [this._neighbours[i].figure, n] as [Figure, Person])]
    }

    reset(g: Game) {
        for (const [f, u] of this._everybody(g)) {
            f.from = f.to = {x: u.x, y: u.y}
            f.angle = Math.atan2(u.faceX, u.faceY)
        }
        for (const o of this._visitors) o.id = -1
        this._pieces = 0
        this._open = 0
        this._ringAge = 1
    }

    /** After every tick: where you were, and are */
    stepped(g: Game) {
        // somebody new from the town gets a figure that is free
        for (const v of g.visitors) if (!this._visitors.some(o => o.id === v.id)) {
            const o = this._visitors.find(a => !g.visitors.some(b => b.id === a.id))
            if (!o) continue
            o.id = v.id
            o.figure.from = o.figure.to = {x: v.x, y: v.y}
        }
        for (const [f, u] of this._everybody(g)) {
            f.from = f.to
            f.to = {x: u.x, y: u.y}
        }
        if (g.bench.pieces > this._pieces) this._dropped = this._time
        this._pieces = g.bench.pieces
    }

    /** `part`: how much of the next tick has gone by. `dt`: seconds for all that moves by itself */
    draw(g: Game, part: number, dt: number) {
        this._time += dt
        const u = g.you, now = this._time
        const inside = this._move(this._you, u, part, dt, u.busy ? Math.sin(now * 9) > 0 ? 'workLeft' : 'workRight' : undefined)
        this._you.coins.visible = false
        for (const {figure, id} of this._visitors) {
            const v = g.visitors.find(o => o.id === id)
            figure.all.visible = !!v
            if (!v) continue
            this._move(figure, v, part, dt, v.doing === 'buys' ? 'carry' : undefined)
            figure.coins.visible = v.doing === 'buys'
        }
        g.neighbours.forEach((n, i) => {
            const {figure, thing, computer, goods} = this._neighbours[i], pays = n.doing === 'pays' || n.doing === 'buys', busy = n.doing === 'home' && n.name !== 'Omar'
            this._move(figure, n, part, dt, busy ? Math.sin(now * (n.has ? 11 : HASTE[n.name])) > 0 ? 'sitLeft' : 'sitRight' : pays ? 'carry' : undefined)
            if (busy) figure.all.position.y = 0.06
            figure.coins.visible = pays
            thing.visible = !n.has
            goods.forEach((m, k) => m.visible = k < n.goods)
            computer.all.visible = n.has
        })

        // the roof and the near walls go while you are inside
        const open = inside ? 1 : 0
        this._open += Math.max(-dt * 3.5, Math.min(dt * 3.5, open - this._open))
        this._lidMaterial.opacity = 1 - this._open
        this._lid.visible = this._open < 0.98
        this._lid.castShadow = this._open < 0.5

        this._tvs.forEach((m, i) => m.visible = i < g.tvs)
        const s = g.stand
        this._scrap.forEach((m, i) => m.visible = i < g.scrap)
        this._wood.visible = !s?.wood && u.carries !== 'wood'
        this._stand.visible = !!s?.wood
        if (s) {
            this._stand.position.set(s.x * mm, 0, s.y * mm)
            this._standParts.forEach((m, i) => m.visible = s.built >= TIME.stand * (i + 1) / this._standParts.length)
            this._planks.visible = s.built < TIME.stand * 0.6
            this._shelf.forEach((c, i) => c.all.visible = s.shelf[i])
        }
        this._yard.forEach((c, i) => c.all.visible = g.yard[i])
        const b = g.bench
        this._benchTv.visible = b.has === 'tv'
        // it shakes a little as you take it apart
        this._benchTv.rotation.z = u.busy && b.has === 'tv' ? Math.sin(now * 26) * 0.03 * Math.min(1, b.done / TIME.apart * 2) : 0
        this._loose.forEach((m, i) => m.visible = b.has === 'pieces' && i >= b.pieces)
        this._making.pieces.forEach((m, i) => {
            m.visible = b.has === 'computer' || b.has === 'pieces' && i < b.pieces
            const t = i === b.pieces - 1 && b.has === 'pieces' ? Math.min(1, (now - this._dropped) / 0.3) : 1
            m.position.y = (1 - t * t) * 0.9
        })
        // before it is on for good, it flickers
        this._making.glow.visible = b.has === 'computer' || b.has === 'pieces' && b.pieces === PIECES.length && b.done > 6 && Math.sin(b.done * 1.7) > 0

        this._ringAge = Math.min(1, this._ringAge + dt * 2)
        this._ring.visible = this._ringAge < 1
        this._ring.scale.setScalar(0.35 + this._ringAge * 0.5)
        ;(this._ring.material as any).opacity = 1 - this._ringAge
        this._aim()
        this.viewer.renderManager.resetShadows()
        this.viewer.setDirty()
    }
}
