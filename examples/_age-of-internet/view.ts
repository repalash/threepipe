/** The picture of the game, drawn with threepipe. It reads the state and never changes it. */
import {
    BufferGeometry, CircleGeometry, Color, DirectionalLight2, HemisphereLight2, InstancedMesh2, Matrix4, Mesh, Object3D, OrthographicCamera2,
    PhysicalMaterial, PlaneGeometry, Quaternion, RingGeometry, ThreeViewer, UnlitMaterial, Vector3,
} from 'threepipe'
import {
    closedGeometry, appleGeometry, benchGeometry, coinsGeometry, cornerGeometry, crateGeometry, flowerGeometry, garageGeometry, gardenGeometry, glowGeometry, heapGeometry, houseGeometry, lampGeometry, lidGeometry, lookOf, personGeometry,
    deskGeometry, pieceGeometry, planksGeometry, Pose, inYours, STAND_TOP, standGeometries, tableGeometry, thingGeometry, tuftGeometry, tvGeometry, windowsGeometry, woodGeometry, workGeometry, YOU,
} from './models.js'
import {
    amount, BED, BENCH, POSTS, Worker, craftOf, EACH, FIELD, count, DESK, ON_DESK, RACK, things, FLOWS, FOOD_BOX, Game, GARAGE, GARDENS, HEAPS, HOMES, hourOf, isInside, isResting, lifeOf, MakeId, NPCS, onPath, owns, packs, PATHS, Person, PIECES,
    PLACES, Point, ResourceId, SHELF, STAND, TradeId, trait, TV_SPOTS, waresOf, WOOD, YARD, Make, isBuilt, isOpen,
} from './sim.js'

const mm = 0.001, GRASS = '#a7bd68'
/** The camera looks from the south-east, down: it moves and zooms, and never turns */
const YAW = 0.62, PITCH = 0.72
const TALL = 0.78, BENCH_TOP = 1.02
const WALKS: Pose[] = ['stand', 'stepLeft', 'stepRight', 'carry', 'carryLeft', 'carryRight']

/** A computer with its pieces to show one by one */
interface Computer {all: Object3D, pieces: Mesh[], glow: Mesh}

/** Somebody, with what they hold */
/** A place for a thing: shows any resource */
interface Spot {at: Object3D, things: Map<ResourceId, Object3D>, size: number}
interface Figure {all: Object3D, poses: Map<Pose, Mesh>, hands: Spot, coins: Mesh, angle: number, from: Point, to: Point}

/** Somebody of the houses, what they do it with, and the computer that takes its place */
interface Shown {figure: Figure, thing: Mesh, computer: Computer, /** the disk that they have bought */ disk: Spot, /** finished pieces beside the table */ goods: Mesh[], windows: Mesh, lamp: Object3D}
/** How fast hands move at the table: typing, thinking about a move, sums */
const HASTE: Partial<Record<TradeId, number>> = {writer: 13, puzzler: 1.1, mapper: 6}

/** Pieces of a computer that are in: the first step takes the television apart, the last one switches it on */
const piecesIn = (g: Game) => g.bench.ready ? PIECES.length : Math.max(0, (g.bench.work?.step ?? 0) - 1)

export class GameView {
    readonly viewer: ThreeViewer
    /** Where the camera looks (m), and how much of the field is in its height (m) */
    x = 24
    y = 24
    zoom = 20
    private _root = new Object3D()
    private _solid = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0})
    private _lidMaterial = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0, transparent: true})
    private _bright = new UnlitMaterial({color: '#ffffff'})
    private _sun = new DirectionalLight2(0xfff1dc, 2.7)
    private _lid!: Mesh
    private _open = 0
    private _you!: Figure
    private _npcs: Shown[] = []
    private _hemi = new HemisphereLight2(0xf4fbff, 0xb9ab8c, 2)
    private _glow = new UnlitMaterial({color: '#ffe08a', transparent: true, opacity: 0.32, depthWrite: false})
    private _meals: Mesh[] = []
    private _lamp = new Object3D()
    private _night = new Color('#7f9dff')
    private _day = new Color('#fff1dc')
    /** Those who work for you, in your colour, by their place in `npcs`: made when somebody is hired for the first time */
    private _workers = new Map<number, Figure>()
    /** Grass and flowers: too small to see from far away */
    private _grass = new Object3D()
    /** Shapes that are used more than once */
    private _shapes = new Map<string, BufferGeometry>()
    private _posts: Spot[] = []
    private _chosen!: Mesh
    /** The worker that you give a task to: a ring lies under them */
    selected?: number
    private _wood!: Mesh
    private _scrap: Mesh[] = []
    private _stand = new Object3D()
    private _standParts: Mesh[] = []
    private _closed!: Mesh
    private _planks!: Mesh
    private _shelf: Spot[] = []
    private _rack: Spot[] = []
    private _own!: Spot
    private _disks: Spot[] = []
    private _ghost = new Object3D()
    private _ghostMaterial = new UnlitMaterial({color: '#ffffff', transparent: true, opacity: 0.6, depthTest: false})
    private _tvs: Spot[] = []
    private _benchTv!: Mesh
    private _onBench: Spot[] = []
    private _loose: Mesh[] = []
    private _making!: Computer
    private _yard: Spot[] = []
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
        scene.addObject(this._hemi)
        this._build()
    }

    private _shape(key: string, make: () => BufferGeometry): BufferGeometry {
        let g = this._shapes.get(key)
        if (!g) this._shapes.set(key, g = make())
        return g
    }

    private _mesh(g: BufferGeometry, to: Object3D = this._root, material: any = this._solid) {
        const m = new Mesh(g, material)
        m.castShadow = m.receiveShadow = true
        to.add(m)
        return m
    }

    private _computer(to: Object3D = this._root): Computer {
        const all = new Object3D(), pieces = PIECES.map(p => this._mesh(this._shape(p, () => pieceGeometry(p)), all)), glow = this._mesh(this._shape('glow', glowGeometry), all, this._bright)
        glow.castShadow = false
        to.add(all)
        return {all, pieces, glow}
    }

    private _spot(to: Object3D, x: number, y: number, z: number, size = 1): Spot {
        const at = new Object3D()
        at.position.set(x, y, z)
        to.add(at)
        return {at, things: new Map(), size}
    }

    /** What lies in a spot, or is held: made when it is there for the first time */
    private _put(spot: Spot, what?: ResourceId) {
        if (what && !spot.things.has(what)) {
            const o = what === 'computer' ? this._computer(spot.at).all : this._mesh(this._shape(what, () => thingGeometry(what, trait(what, 'color'))), spot.at)
            o.scale.setScalar(spot.size)
            spot.things.set(what, o)
        }
        for (const [k, o] of spot.things) o.visible = k === what
    }

    private _figure(look: typeof YOU, poses: Pose[]): Figure {
        const all = new Object3D(), hands = new Object3D()
        all.scale.setScalar(TALL)
        hands.position.set(0, 1.25, 0.85)
        all.add(hands)
        this._root.add(all)
        const f: Figure = {
            all, poses: new Map(poses.map(p => [p, this._mesh(this._shape(p + Object.values(look).join(), () => personGeometry(look, p)), all)])), hands: {at: hands, things: new Map(), size: 1 / TALL}, coins: this._mesh(this._shape('coins', coinsGeometry), hands),
            angle: 0, from: {x: 0, y: 0}, to: {x: 0, y: 0},
        }
        f.coins.position.y = 0.2
        return f
    }

    /** Where somebody is, which way they look and what they hold. `busy`: a pose for what they do on the spot */
    private _move(f: Figure, u: Person, part: number, dt: number, busy?: Pose, holds: ResourceId | undefined = u.holds?.what) {
        const moves = f.from.x !== f.to.x || f.from.y !== f.to.y, x = f.from.x + (f.to.x - f.from.x) * part, y = f.from.y + (f.to.y - f.from.y) * part
        let turn = Math.atan2(u.faceX, u.faceY) - f.angle
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
        f.angle += turn * Math.min(1, dt * 12)
        const beat = this._time * 7.5, left = Math.sin(beat) > 0, steps = moves && Math.abs(Math.sin(beat)) > 0.35
        const pose = !moves && busy || (u.holds ? steps ? left ? 'carryLeft' : 'carryRight' : 'carry' : u.lift ? 'carry' : steps ? left ? 'stepLeft' : 'stepRight' : 'stand')
        for (const [p, m] of f.poses) m.visible = p === pose
        f.all.position.set(x * mm, (isInside({x, y}) ? 0.08 : 0) + (moves ? Math.abs(Math.sin(beat)) * 0.07 : 0), y * mm)
        f.all.rotation.set(0, f.angle, 0)
        this._put(f.hands, holds)
        return isInside({x, y})
    }

    /** Many of the same, in squares of the field: only the squares in the picture are drawn */
    private _many(g: BufferGeometry, material: any, all: Matrix4[], into = this._root) {
        const squares = new Map<string, Matrix4[]>(), size = 26
        for (const m of all) {
            const key = Math.floor(m.elements[12] / size) + ',' + Math.floor(m.elements[14] / size), list = squares.get(key)
            if (list) list.push(m)
            else squares.set(key, [m])
        }
        for (const list of squares.values()) {
            const o = new InstancedMesh2(g as any, material, list.length)
            list.forEach((m, i) => o.setMatrixAt(i, m))
            o.computeBoundingSphere()
            o.receiveShadow = true
            into.add(o)
        }
    }

    private _build() {
        this._root.add(this._grass)
        const flat = (color: string) => new PhysicalMaterial({color, roughness: 1, metalness: 0})
        const land = this._mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), this._root, flat(GRASS))
        land.castShadow = false
        // the field: lighter and darker places, grass, a few flowers
        let seed = 7
        const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
        const spread = (g: BufferGeometry, material: any, n: number, size: () => [number, number, number], y = 0, shadow = false) => {
            const all: Matrix4[] = [], q = new Quaternion(), up = new Vector3(0, 1, 0)
            for (let i = 0; i < n; i++) {
                let x = 0, z = 0
                do {
                    x = FIELD.x * mm - 14 + rand() * (FIELD.w * mm + 28)
                    z = FIELD.y * mm - 14 + rand() * (FIELD.h * mm + 28)
                } while (shadow && onPath({x: x / mm, y: z / mm}) || shadow && [GARAGE, ...HEAPS, ...GARDENS, ...HOMES.flatMap(h => [h.house, {...h.table, h: h.table.h + 1200}])].some(b => x > b.x * mm - 0.8 && x < (b.x + b.w) * mm + 0.8 && z > b.y * mm - 0.8 && z < (b.y + b.h) * mm + 3))
                all.push(new Matrix4().compose(new Vector3(x, y + i % 40 * 0.00005, z), q.setFromAxisAngle(up, rand() * 6.28), new Vector3(...size())))
            }
            this._many(g, material, all, shadow ? this._grass : this._root)
        }
        const disc = () => new CircleGeometry(1, 28).rotateX(-Math.PI / 2)
        const round = (a: number, b: number) => (): [number, number, number] => {
            const s = a + rand() * b
            return [s, 1, s * (0.6 + rand() * 0.4)]
        }
        spread(disc(), flat('#b1c671'), 420, round(2, 4), 0.004)
        spread(disc(), flat('#9fb561'), 420, round(1.5, 3), 0.008)
        const even = (): [number, number, number] => {
            const s = 0.8 + rand() * 0.6
            return [s, s, s]
        }
        spread(tuftGeometry(), this._solid, 2600, even, 0, true)
        spread(flowerGeometry(), this._solid, 560, even, 0, true)

        // the paths, worn into the grass: discs along each line
        const spots = PATHS.flatMap(line => line.slice(1).flatMap(([x1, y1], i) => {
            const [x0, y0] = line[i], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 450)
            return Array.from({length: n + 1}, (_, k) => [x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n])
        }))
        this._many(new CircleGeometry(1, 18).rotateX(-Math.PI / 2) as any, flat('#d3c18b'), spots.map(([x, y], i) => {
            const size = 0.8 + Math.sin(i * 1.7) * 0.07
            return new Matrix4().compose(new Vector3(x * mm, 0.012 + i % 40 * 0.0002, y * mm), new Quaternion(), new Vector3(size, 1, size))
        }))
        GARDENS.forEach((o, i) => this._mesh(gardenGeometry(i)).position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm))

        const mid = {x: (GARAGE.x + GARAGE.w / 2) * mm, y: (GARAGE.y + GARAGE.h / 2) * mm}
        const garage = this._mesh(garageGeometry())
        this._lid = this._mesh(lidGeometry(), this._root, this._lidMaterial)
        // a lamp over your bench, for the night
        const over = this._mesh(new CircleGeometry(2.6, 40).rotateX(-Math.PI / 2), this._lamp, this._glow), bulb = this._mesh(lampGeometry(), this._lamp, this._bright)
        over.castShadow = over.receiveShadow = bulb.castShadow = false
        over.position.y = 0.12
        bulb.position.set(1.15, 1.02, -0.35)
        this._lamp.position.set((BENCH.x + BENCH.w / 2) * mm, 0, (BENCH.y + BENCH.h / 2) * mm)
        this._root.add(this._lamp)
        const corner = this._mesh(cornerGeometry())
        for (let i = 0; i < 12; i++) {
            // meals you have, on your box
            const m = this._mesh(appleGeometry())
            m.position.set(FOOD_BOX.x * mm + (i % 4 - 1.5) * 0.23, 0.56 + (i / 8 | 0) * 0.16, FOOD_BOX.y * mm + ((i >> 2) % 2 - 0.5) * 0.25)
            m.scale.setScalar(1.15)
            this._meals.push(m)
        }
        for (const m of [garage, corner, this._lid]) m.position.set(mid.x, 0, mid.y)
        const bench = new Object3D(), top = new Object3D()
        bench.position.set((BENCH.x + BENCH.w / 2) * mm, 0, (BENCH.y + BENCH.h / 2) * mm)
        top.position.y = BENCH_TOP
        bench.add(top)
        this._root.add(bench)
        this._mesh(benchGeometry(), bench)
        this._benchTv = this._mesh(tvGeometry(), top)
        this._onBench = [-0.9, 0, 0.9].map(x => this._spot(top, x, 0, 0, 0.7))
        this._making = this._computer(top)
        // the pieces wait at both ends of the bench until they go in
        this._loose = PIECES.map((p, i) => {
            const m = this._mesh(pieceGeometry(p), top)
            m.scale.setScalar(0.5)
            m.position.set([-1.05, 1, -1.05, 1.02][i], 0, [0.28, 0.32, -0.3, -0.25][i])
            return m
        })
        const yours = 'desk' in PLACES ? this._mesh(deskGeometry()) : new Object3D(), middle = {x: (DESK.x + DESK.w / 2) * mm, z: (DESK.y + DESK.h / 2) * mm}
        yours.position.set(middle.x, 0.02, middle.z)
        this._own = this._spot(this._root, middle.x + ON_DESK.computer * mm, 0.94, middle.z, 0.8)
        this._disks = ON_DESK.disks.map(x => this._spot(this._root, middle.x + x * mm, 0.94, middle.z))
        this._tvs = TV_SPOTS.map(o => this._spot(this._root, o.x * mm, 0.08, o.y * mm))
        this._yard = YARD.map(o => this._spot(this._root, o.x * mm, 0, o.y * mm))
        // the last of them lie on top, and go first
        const lies = [...[[-0.95, -0.35], [-0.1, -0.65], [0.8, -0.45], [-0.75, 0.55], [0.15, 0.4], [1.0, 0.5], [-1.4, 0.2]].map(o => [...o, 0]), ...[[-0.5, -0.3], [0.4, -0.3], [-0.35, 0.35], [0.55, 0.3], [-1.0, 0.1]].map(o => [...o, 0.78]), ...[[0.05, -0.05], [-0.55, 0.1]].map(o => [...o, 1.5])]
        this._scrap = HEAPS.flatMap((o, k) => {
            const heap = new Object3D()
            heap.position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm)
            this._root.add(heap)
            this._mesh(this._shape('heap', heapGeometry), heap)
            return Array.from({length: EACH}, (_, i) => {
                const [x, z, y] = lies[i % lies.length], m = this._mesh(this._shape('tv', tvGeometry), heap), turn = (i * 2.4 + k) % 6.28, lean = y ? Math.sin(i * 3 + k) * 0.2 : 0
                m.position.set(x, y + 0.06, z)
                m.rotation.set(lean, turn, lean)
                return m
            })
        })
        this._wood = this._mesh(woodGeometry())
        this._wood.position.set(WOOD.x * mm - 0.25, 0, WOOD.y * mm)
        // the stand, piece by piece, and the picture of it while you choose a place
        const pieces = standGeometries()
        this._root.add(this._stand, this._ghost)
        this._standParts = pieces.map(p => this._mesh(p, this._stand))
        this._closed = this._mesh(closedGeometry(), this._stand)
        this._planks = this._mesh(planksGeometry(), this._stand)
        this._planks.position.set(0, 0, 0.1)
        for (const p of pieces) {
            // over everything: also where a house would hide it
            const m = this._mesh(p, this._ghost, this._ghostMaterial)
            m.castShadow = false
            m.renderOrder = 10
        }
        this._shelf = SHELF.map(x => this._spot(this._stand, x * mm, STAND_TOP, 0.06, 0.95))
        this._rack = RACK.map(x => this._spot(this._stand, x * mm, STAND_TOP, 0.3, 1.05))
        this._you = this._figure(YOU, [...WALKS, 'workLeft', 'workRight'])
        this._posts = POSTS.map(o => this._spot(this._root, o.x * mm, 0, o.y * mm))
        this._chosen = this._mesh(new RingGeometry(0.62, 0.8, 36).rotateX(-Math.PI / 2), this._root, new UnlitMaterial({color: '#ffcf1a'}))
        this._chosen.castShadow = this._chosen.receiveShadow = false
        this._chosen.visible = false
        this._npcs = HOMES.map(({house, table}, id) => {
            const {trade, seat, craft} = NPCS[id], stands = seat === 'stands'
            const walls = this._mesh(this._shape('house' + id % 7, () => houseGeometry(id))), desk = new Object3D()
            walls.position.set((house.x + house.w / 2) * mm, 0, (house.y + house.h / 2) * mm)
            desk.position.set((table.x + table.w / 2) * mm, 0.06, (table.y + table.h / 2) * mm)
            this._root.add(desk)
            this._mesh(this._shape('table' + trade, () => tableGeometry(trade)), desk)
            // they sit at its right, and what they work on looks at them
            const thing = this._mesh(this._shape('work' + trade, () => workGeometry(trade)), desk), computer = this._computer(desk)
            for (const o of [thing, computer.all]) {
                o.position.set(0, stands ? 0.95 : 0.92, stands ? -0.34 : -0.1)
                o.rotation.y = Math.PI / 2
            }
            computer.all.scale.setScalar(stands ? 0.68 : 0.85)
            const disk = this._spot(desk, 0.1, 0.92, stands ? 0.2 : 0.45, 0.8)
            disk.at.rotation.y = Math.PI / 2
            // Omar's apples lie on the stand, the others have a box
            const {gives = {}, most = 0} = (craft ? FLOWS[craft as MakeId] : {}) as Make, what = Object.keys(gives)[0] as ResourceId, crate = stands || !craft ? undefined : this._mesh(this._shape('crate', crateGeometry), desk)
            crate?.position.set(-0.1, 0, 1.08)
            const goods = Array.from({length: most}, (_, i) => {
                const m = this._mesh(what === 'apples' ? this._shape('apple', appleGeometry) : this._shape(what, () => thingGeometry(what, trait(what, 'color'))), desk)
                if (!crate) m.position.set((i % 4 - 1.5) * 0.21, 0.95, 0.18 + (i >> 2) * 0.2)
                else if (what === 'map') m.position.set(-0.1, 0.47 + (i > 2 ? 0.15 : 0), 0.9 + (i > 2 ? 1 : i) * 0.18)
                else m.position.set(-0.38 + i % 2 * 0.54, 0.47 + (i >> 1) * (what === 'book' ? 0.15 : 0.085), 1.08)
                return m
            })
            // after dark: light in the windows, and a lamp on the table
            const windows = this._mesh(this._shape('windows', windowsGeometry), this._root, this._bright), lamp = new Object3D(), pool = this._mesh(this._shape('pool', () => new CircleGeometry(1.9, 32).rotateX(-Math.PI / 2) as any), lamp, this._glow)
            windows.position.copy(walls.position)
            windows.castShadow = false
            pool.castShadow = pool.receiveShadow = false
            pool.position.set(0.5, 0.05, 0.1)
            const light = this._mesh(this._shape('lamp', lampGeometry), lamp, this._bright)
            light.castShadow = false
            light.position.set(-0.3, 0.92, -0.55)
            desk.add(lamp)
            return {thing, computer, disk, goods, windows, lamp, figure: this._figure(lookOf(id), [...WALKS, 'sitLeft', 'sitRight'])}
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
        this.x = Math.max(FIELD.x * mm + 6, Math.min((FIELD.x + FIELD.w) * mm - 6, this.x))
        this.y = Math.max(FIELD.y * mm + 6, Math.min((FIELD.y + FIELD.h) * mm - 6, this.y))
        this.zoom = Math.max(9, Math.min(130, this.zoom))
        this._grass.visible = this.zoom < 80
        const cam = this._camera, d = 150
        cam.position.set(this.x + Math.sin(YAW) * Math.cos(PITCH) * d, Math.sin(PITCH) * d, this.y + Math.cos(YAW) * Math.cos(PITCH) * d)
        cam.target.set(this.x, 0, this.y)
        cam.near = 1
        cam.far = 420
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

    /** Who, or whose house or table, is under a point of the page: a place in `npcs`, or -1 */
    onNeighbour(clientX: number, clientY: number): number {
        const far = HOMES.map((_, i) => {
                const p = this.over(i, 1.1)
                return this._npcs[i].figure.all.visible ? Math.hypot(p.x - clientX, p.y - clientY) : Infinity
            }), near = far.indexOf(Math.min(...far))
        if (far[near] < Math.max(30, 1.2 * this.viewer.canvas.clientHeight / this.zoom)) return near
        // of two houses under it, the one in front
        const all = HOMES.map((h, i) => ({i, front: h.house.x * Math.sin(YAW) + h.house.y * Math.cos(YAW), on: this._on(h.house, 4, clientX, clientY) || this._on(h.table, 1.4, clientX, clientY)}))
        return all.filter(o => o.on).sort((a, b) => b.front - a.front)[0]?.i ?? -1
    }

    /** A scrap heap is under a point of the page */
    onHeap(clientX: number, clientY: number): boolean {
        return HEAPS.some(o => this._on(o, 1.8, clientX, clientY))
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
        const f = who === 'you' ? this._you : typeof who === 'number' ? this._npcs[who].figure : this._workers.get(who.id), p = (f ?? this._you).all.position
        return this.page(p.x / mm, p.z / mm, height)
    }

    /** A ring where somebody was sent */
    mark(p: Point) {
        this._ring.position.set(p.x * mm, 0.05, p.y * mm)
        this._ringAge = 0
    }

    /** Who works for you, under a point of the page */
    onWorker(g: Game, clientX: number, clientY: number): Worker | undefined {
        const reach = Math.max(26, 1.1 * this.viewer.canvas.clientHeight / this.zoom), far = (w: Worker) => {
            const p = this.over(w, 1.1)
            return Math.hypot(p.x - clientX, p.y - clientY)
        }
        // not through the roof
        return g.workers.filter(w => !w.away && this._workers.has(w.id) && (this._open > 0.5 || !isInside(w)) && far(w) < reach).sort((a, b) => far(a) - far(b))[0]
    }
    private _everybody(g: Game): [Figure, Person][] {
        const work = g.workers.flatMap(w => {
            const f = this._workers.get(w.id)
            return f ? [[f, w] as [Figure, Person]] : []
        })
        return [[this._you, g.you], ...work, ...g.npcs.map((n, i) => [this._npcs[i].figure, n] as [Figure, Person])]
    }

    reset(g: Game) {
        for (const [f, u] of this._everybody(g)) {
            f.from = f.to = {x: u.x, y: u.y}
            f.angle = Math.atan2(u.faceX, u.faceY)
        }
        for (const f of this._workers.values()) f.all.visible = false
        this.selected = undefined
        this._pieces = 0
        this._open = 0
        this._ringAge = 1
    }

    /** After every tick: where you were, and are */
    stepped(g: Game) {
        // who takes a job gets a shirt in your colour
        for (const w of g.workers) {
            let f = this._workers.get(w.id)
            if (f?.all.visible || w.away) continue
            if (!f) this._workers.set(w.id, f = this._figure(inYours(lookOf(w.id)), [...WALKS, 'workLeft', 'workRight']))
            f.from = f.to = {x: w.x, y: w.y}
        }
        for (const [f, u] of this._everybody(g)) {
            f.from = f.to
            f.to = {x: u.x, y: u.y}
        }
        const pieces = piecesIn(g)
        if (pieces > this._pieces) this._dropped = this._time
        this._pieces = pieces
    }

    /** `part`: how much of the next tick has gone by. `dt`: seconds for all that moves by itself */
    draw(g: Game, part: number, dt: number) {
        this._time += dt
        const u = g.you, now = this._time
        // the light of the hour: full by day, blue at night, never so dark that one sees nothing
        const hour = hourOf(g), sunny = Math.max(0, Math.min(1, (hour - 5) / 2, (20.5 - hour) / 2)), dark = sunny < 0.45
        this._sun.intensity = 0.75 + 1.95 * sunny
        this._sun.color.copy(this._night).lerp(this._day, sunny)
        this._hemi.intensity = 0.75 + 1.25 * sunny
        this._hemi.color.copy(this._night).lerp(this._day, sunny)
        const inside = this._move(this._you, u, part, dt, u.busy ? Math.sin(now * 9) > 0 ? 'workLeft' : 'workRight' : undefined, u.job === 'eat' && u.lift > 0 ? 'apples' : u.holds?.what)
        if (u.asleep) {
            // on the back, the head on the pillow
            this._you.all.position.set((BED.x + BED.w / 2) * mm, 0.92, (BED.y + BED.h - 250) * mm)
            this._you.all.rotation.set(-Math.PI / 2, 0, 0)
        }
        this._meals.forEach((m, i) => m.visible = i < amount(u.has, 'food'))
        this._you.coins.visible = false
        // who works in there while you look at them: the roof goes too
        let look = false
        for (const [id, figure] of this._workers) {
            const w = g.workers.find(o => o.id === id), {all, coins} = figure
            all.visible = !!w && !w.away
            if (!w || w.away) continue
            const works = w.busy ? Math.sin(now * 9 + id) > 0 ? 'workLeft' : 'workRight' : undefined, within = this._move(figure, w, part, dt, works, w.job === 'lunch' ? 'apples' : w.holds?.what)
            coins.visible = w.job === 'shop' && w.wait > 0 && !w.path.length
            if (w.id === this.selected && within) look = true
        }
        const chosen = g.workers.find(w => w.id === this.selected && !w.away), under = chosen && this._workers.get(chosen.id)?.all.position
        this._chosen.visible = !!under
        if (under) this._chosen.position.set(under.x, under.y + 0.06, under.z)
        this._posts.forEach((o, i) => this._put(o, g.places.posts[i]))
        g.npcs.forEach((n, i) => {
            const {figure, thing, computer, disk, goods, windows, lamp} = this._npcs[i], pays = n.doing === 'pays' || n.doing === 'buys', eats = n.doing === 'eats', sits = (n.doing === 'home' || eats) && NPCS[i].seat === 'sits', rests = isResting(lifeOf(n), hour), own = owns(n, 'computers')
            this._move(figure, n, part, dt, sits ? Math.sin(now * (eats ? 5 : rests ? 0.6 : own ? 11 : HASTE[NPCS[i].trade] ?? 7)) > 0 ? 'sitLeft' : 'sitRight' : pays || eats ? 'carry' : undefined, eats ? 'apples' : n.holds?.what)
            // on a bench: back onto it, and still
            const bench = n.doing === 'strolls' && n.goal?.what === 'garden' && !n.path.length && n.x === n.goal.x && n.y === n.goal.y
            if (bench) {
                for (const [p, m] of figure.poses) m.visible = p === 'sitLeft'
                figure.all.position.x -= n.goal!.looks.x * mm * 0.4
                figure.all.position.z -= n.goal!.looks.y * mm * 0.4
            }
            if (sits) figure.all.position.y = 0.06
            figure.coins.visible = pays
            figure.all.visible = n.doing !== 'sleeps' && n.doing !== 'works'
            windows.visible = dark && n.doing !== 'sleeps' && (n.doing !== 'works' || !!g.workers.find(w => w.id === i)?.away && hour < 22 && hour > 6)
            lamp.visible = dark && (n.doing === 'home' || eats)
            thing.visible = !own
            const lies = craftOf(n) ? packs(n, waresOf(n)) : 0
            goods.forEach((m, k) => m.visible = k < lies)
            computer.all.visible = own
            this._put(disk, things('programs').find(k => owns(n, k)))
        })

        // the roof and the near walls go while you are inside
        const open = inside || look ? 1 : 0
        this._open += Math.max(-dt * 3.5, Math.min(dt * 3.5, open - this._open))
        this._lidMaterial.opacity = 1 - this._open
        this._lid.visible = this._open < 0.98
        this._lid.castShadow = this._open < 0.5

        this._tvs.forEach((o, i) => this._put(o, g.places.garage[i]))
        const s = g.stand
        this._scrap.forEach((m, i) => m.visible = !!g.places.heap[i])
        // planks against the wall would be in the way when one looks in
        this._wood.visible = count(g.places.woodpile) > 0 && this._open < 0.5
        this._lamp.visible = dark && this._open > 0.5 && !u.asleep
        this._stand.visible = !!s?.work || !!s?.open
        if (s) {
            this._stand.position.set(s.x * mm, 0, s.y * mm)
            this._standParts.forEach((m, i) => m.visible = s.open || i < (s.work?.step ?? 0))
            // the last part is what the sign says
            this._closed.visible = isBuilt(g) && !isOpen(g)
            if (this._closed.visible) this._standParts[this._standParts.length - 1].visible = false
            this._planks.visible = !s.open && (s.work?.step ?? 0) < 3
            this._shelf.forEach((o, i) => this._put(o, g.places.stand[i]))
            this._rack.forEach((o, i) => this._put(o, g.places.rack?.[i]))
        }
        this._yard.forEach((o, i) => this._put(o, g.places.grass[i]))
        this._put(this._own, g.places.desk?.[0])
        this._disks.forEach((o, i) => this._put(o, g.places.disks?.[i]))
        // on the bench: a television that is taken apart, its pieces, and the computer they become
        const {work: w, ready} = g.bench, apart = !!w && w.step === 0, pieces = piecesIn(g)
        this._benchTv.visible = apart
        // goods that wait there for the others
        const lies = (Object.entries(g.bench.lies) as [ResourceId, number][]).flatMap(([k, m]) => Array.from({length: m}, () => k))
        this._onBench.forEach((o, i) => this._put(o, lies[i]))
        // it shakes a little as you take it apart
        this._benchTv.rotation.z = u.busy && apart ? Math.sin(now * 26) * 0.03 * Math.min(1, w.done / 28) : 0
        this._loose.forEach((m, i) => m.visible = !!w && !apart && i >= pieces)
        this._making.pieces.forEach((m, i) => {
            m.visible = i < pieces
            const t = i === pieces - 1 && !ready ? Math.min(1, (now - this._dropped) / 0.3) : 1
            m.position.y = (1 - t * t) * 0.9
        })
        // before it is on for good, it flickers
        this._making.glow.visible = !!ready || !!w && pieces === PIECES.length && w.done > 6 && Math.sin(w.done * 1.7) > 0

        this._ringAge = Math.min(1, this._ringAge + dt * 2)
        this._ring.visible = this._ringAge < 1
        this._ring.scale.setScalar(0.35 + this._ringAge * 0.5)
        ;(this._ring.material as any).opacity = 1 - this._ringAge
        this._aim()
        this.viewer.renderManager.resetShadows()
        this.viewer.setDirty()
    }
}
