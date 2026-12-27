/** The picture of the game, drawn with threepipe. It reads the state and never changes it. */
import {
    BufferGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight2, HemisphereLight2, InstancedMesh2, Matrix4, Mesh, Object3D, OrthographicCamera2,
    PhysicalMaterial, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, SRGBColorSpace, ThreeViewer, UnlitMaterial, Vector3,
} from 'threepipe'
import {
    ageGeometry, alongWire, appleGeometry, benchGeometry, buildingGeometry, closedGeometry, coinsGeometry, crateGeometry, FLOOR, flowerGeometry, garageGeometry, garageLightGeometry, gardenGeometry, glowGeometry, heapGeometry, inYours, lampGeometry, lookOf, officeGeometry,
    personGeometry, pieceGeometry, planksGeometry, Pose, STAND_TOP, standGeometries, tableGeometry, thingGeometry, treeGeometry, tuftGeometry, tvGeometry, windowsGeometry, wireGeometry, woodGeometry, workGeometry, YOU,
} from './models.js'
import {
    AGES, count, craftOf, Desk, EACH, eyes, FIELD, FLOWS, Game, GARAGE, GARDENS, HAS_TABLE, HEAPS, HOMES, hourOf, IN, isConnected, inOffice, isBuilt, isFound, isOpen, isResting, isSeen, lifeOf, Make, MakeId, NPCS, OFFICE, onPath, OUT, owns, packs, PATHS, Person, PIECES, PLACES, Point, POSTS, RACK, Rect,
    ResourceId, ROUTES, SEEN, sees, SHELF, SQUARE, spotOf, STAND, TABLES, team, things, TradeId, trait, TREES, waresOf, WIRES, WOOD,
} from './sim.js'

const mm = 0.001, GRASS = '#a7bd68'
/** Land that you have not seen yet is blank paper, by day and at night */
const PAPER = new Color('#eee5cf'), PAPER_NIGHT = new Color('#46505f')
/** How much of the paper lies on what you have seen, but do not see now */
const FAINT = 0.3
/** The camera looks from the south-east, down: it moves and zooms, and never turns */
export const YAW = 0.62
const PITCH = 0.72
const TALL = 0.78, BENCH_TOP = 1.02 + FLOOR
const WALKS: Pose[] = ['stand', 'stepLeft', 'stepRight', 'carry', 'carryLeft', 'carryRight']

/** A computer with its pieces to show one by one */
interface Computer {all: Object3D, pieces: Mesh[], glow: Mesh}

/** Somebody, with what they hold */
/** A place for a thing: shows any resource */
interface Spot {at: Object3D, things: Map<ResourceId, Object3D>, size: number}
interface Figure {all: Object3D, poses: Map<Pose, Mesh>, hands: Spot, coins: Mesh, angle: number, from: Point, to: Point}

/** Somebody of the houses, what they do it with, and the computer that takes its place */
interface Shown {figure: Figure, table?: {thing: Mesh, computer: Computer, /** the disk that they have bought */ disk: Spot, /** the better computer */ better: Spot, /** finished pieces beside the table */ goods: Mesh[], lamp: Object3D}}
/** A table in the office: what is made there, and the computer that somebody keeps on it */
interface Bench {tv: Mesh, lies: Spot[], loose: Mesh[], making: Computer, own: Spot, lamp: Object3D, /** when the newest piece went in: it drops into its place */ dropped: number, pieces: number}
/** You, or somebody who works for you: their place in `npcs` */
export type Mine = 'you' | number
/** How fast hands move at the table: typing, thinking about a move, sums */
const HASTE: Partial<Record<TradeId, number>> = {writer: 13, puzzler: 1.1, mapper: 6}

/** Pieces of a computer that are in: the first step takes the television apart, the last one switches it on */
const piecesIn = (t: Desk) => t.ready === 'computer' ? PIECES.length : t.work?.flow === 'build' ? Math.max(0, t.work.step - 1) : 0

export class GameView {
    readonly viewer: ThreeViewer
    /** Where the camera looks (m), and how much of the field is in its height (m) */
    x = 24
    y = 24
    zoom = 20
    private _root = new Object3D()
    private _solid = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0})
    private _bright = new UnlitMaterial({color: '#ffffff'})
    private _sun = new DirectionalLight2(0xfff1dc, 2.7)
    private _you!: Figure
    private _npcs: Shown[] = []
    private _hemi = new HemisphereLight2(0xf4fbff, 0xb9ab8c, 2)
    private _glow = new UnlitMaterial({color: '#ffe08a', transparent: true, opacity: 0.32, depthWrite: false})
    private _light!: Mesh
    /** What each age adds to your land */
    private _ages: Mesh[] = []
    private _wires: Mesh[] = []
    /** What runs through the cables to the homes that are connected */
    private _pulses: {mesh: Mesh, way: Vector3[], long: number}[] = []
    private _cables: Spot[] = []
    /** The lit windows of each family */
    private _windows: {mesh: Mesh, people: number[], house: Rect}[] = []
    private _night = new Color('#7f9dff')
    private _day = new Color('#fff1dc')
    /** Those who work for you, in your colour, by their place in `npcs`: made when somebody is hired for the first time */
    private _workers = new Map<number, Figure>()
    /** Grass and flowers: too small to see from far away */
    private _grass = new Object3D()
    /** Shapes that are used more than once */
    private _shapes = new Map<string, BufferGeometry>()
    private _posts: Spot[] = []
    private _rings: Mesh[] = []
    /** What stands somewhere for good: it is there from the time that you have seen the place */
    private _places: {o: Object3D, rect: Rect}[] = []
    private _tiles: {o: InstancedMesh2, all: Matrix4[]}[] = []
    private _paper = Object.assign(document.createElement('canvas'), {width: SEEN.cols, height: SEEN.rows})
    private _paperTexture = new CanvasTexture(this._paper)
    private _paperMaterial = new UnlitMaterial({color: '#ffffff', transparent: true, depthWrite: false})
    private _game?: Game
    /** All that you have seen (m): the picture stays there, so that nobody gets lost on blank paper */
    private _box = {left: FIELD.x * mm, right: (FIELD.x + FIELD.w) * mm, top: FIELD.y * mm, bottom: (FIELD.y + FIELD.h) * mm}
    private _drawn = -9
    /** Who you give orders to: a ring lies under each */
    selected = new Set<Mine>()
    private _wood!: Mesh
    private _scrap: Mesh[] = []
    private _stand = new Object3D()
    private _standParts: Mesh[] = []
    private _closed!: Mesh
    private _planks!: Mesh
    private _shelf: Spot[] = []
    private _rack: Spot[] = []
    private _disks: Spot[] = []
    private _ghost = new Object3D()
    private _ghostMaterial = new UnlitMaterial({color: '#ffffff', transparent: true, opacity: 0.6, depthTest: false})
    private _tvs: Spot[] = []
    private _benches: Bench[] = []
    private _yard: Spot[] = []
    private _ring!: Mesh
    private _ringAge = 1
    private _time = 0

    constructor(canvas: HTMLCanvasElement) {
        this.viewer = new ThreeViewer({canvas, msaa: true, renderScale: 'auto', tonemap: false, camera: {type: 'orthographic', controlsMode: ''}})
        const scene = this.viewer.scene
        scene.backgroundColor = new Color(GRASS)
        scene.addObject(this._root as any)
        this._solid.vertexColors = this._bright.vertexColors = this._ghostMaterial.vertexColors = true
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
        f.all.position.set(x * mm, (inOffice({x, y}) && x > OFFICE.x && y < OFFICE.y + OFFICE.h ? FLOOR : 0) + (moves ? Math.abs(Math.sin(beat)) * 0.07 : 0), y * mm)
        f.all.rotation.set(0, f.angle, 0)
        this._put(f.hands, holds)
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
            this._tiles.push({o, all: list})
        }
    }

    /** From the time that you have seen the place it is there */
    private _at<T extends Object3D>(o: T, rect: Rect): T {
        this._places.push({o, rect})
        return o
    }

    /** Paper over what you have not seen, and nothing stands there. Not in every picture: people are not that fast */
    private _uncover(g: Game) {
        const now = performance.now() / 1000
        if (now - this._drawn < 0.12) return
        this._drawn = now
        for (const {o, rect} of this._places) o.visible = isFound(g, rect)
        const box = {left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity}
        const look = eyes(g), pen = this._paper.getContext('2d')!, image = pen.createImageData(SEEN.cols, SEEN.rows)
        for (let i = 0; i < g.seen.length; i++) {
            const at = {x: FIELD.x + (i % SEEN.cols + 0.5) * SQUARE, y: FIELD.y + (Math.floor(i / SEEN.cols) + 0.5) * SQUARE}
            image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = 255
            if (g.seen[i]) {
                box.left = Math.min(box.left, at.x * mm)
                box.right = Math.max(box.right, at.x * mm)
                box.top = Math.min(box.top, at.y * mm)
                box.bottom = Math.max(box.bottom, at.y * mm)
            }
            image.data[i * 4 + 3] = !g.seen[i] ? 255 : sees(look, at) ? 0 : FAINT * 255
        }
        this._box = box
        pen.putImageData(image, 0, 0)
        this._paperTexture.needsUpdate = true
        for (const {o, all} of this._tiles) {
            const there = all.filter(m => isSeen(g, {x: m.elements[12] / mm, y: m.elements[14] / mm}))
            o.visible = there.length > 0
            if (o.count === there.length) continue
            there.forEach((m, i) => o.setMatrixAt(i, m))
            o.count = there.length
            o.instanceMatrix.needsUpdate = true
        }
    }
    /** The paper as a picture, a dot for each square of the field */
    get paper() {
        return this._paper
    }

    private _build() {
        this._root.add(this._grass)
        const flat = (color: string) => new PhysicalMaterial({color, roughness: 1, metalness: 0})
        const middle = [(FIELD.x + FIELD.w / 2) * mm, (FIELD.y + FIELD.h / 2) * mm] as const, land = this._mesh(new PlaneGeometry(800, 800).rotateX(-Math.PI / 2), this._root, flat(GRASS))
        land.castShadow = false
        land.position.set(middle[0], 0, middle[1])
        // the paper lies on the ground: its picture fits the field, and goes on around it
        const sheet = new PlaneGeometry(800, 800).rotateX(-Math.PI / 2), {position, uv} = sheet.attributes as any
        for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / (FIELD.w * mm) + 0.5, 0.5 - position.getZ(i) / (FIELD.h * mm))
        this._paperTexture.colorSpace = SRGBColorSpace
        this._paperMaterial.map = this._paperTexture as any
        const paper = this._mesh(sheet, this._root, this._paperMaterial)
        paper.castShadow = paper.receiveShadow = false
        paper.position.set(middle[0], 0.035, middle[1])
        paper.renderOrder = 1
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
                } while (shadow && onPath({x: x / mm, y: z / mm}) || shadow && [GARAGE, OFFICE, ...HEAPS, ...GARDENS, ...HOMES.flatMap(h => [h.house, {x: h.table.x - 600, y: h.house.y + h.house.h, w: 3500, h: 3000}])].some(b => x > b.x * mm - 0.8 && x < (b.x + b.w) * mm + 0.8 && z > b.y * mm - 0.8 && z < (b.y + b.h) * mm + 3))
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
        GARDENS.forEach((o, i) => this._at(this._mesh(gardenGeometry(i)), o).position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm))

        const mid = {x: (GARAGE.x + GARAGE.w / 2) * mm, y: (GARAGE.y + GARAGE.h / 2) * mm}
        this._light = this._mesh(garageLightGeometry(), this._root, this._bright)
        for (const m of [this._mesh(garageGeometry()), this._light]) m.position.set(mid.x, 0, mid.y)
        this._light.castShadow = false
        this._ages = AGES.map((_, i) => {
            const m = this._mesh(ageGeometry(i))
            m.position.set(mid.x, 0, mid.y)
            return m
        })
        this._wires = WIRES.map(w => this._mesh(wireGeometry(w)))
        const shines = new UnlitMaterial({color: '#ffcf1a'})
        this._pulses = ROUTES.map(({wires}) => {
            // from pole to pole, whichever way round a piece was given
            const way: Vector3[] = []
            for (const i of wires) {
                const points = alongWire(WIRES[i]).map(p => new Vector3(p[0], p[1] + 0.14, p[2])), last = way[way.length - 1]
                if (last && last.distanceTo(points[0]) > last.distanceTo(points[points.length - 1])) points.reverse()
                way.push(...points)
            }
            const mesh = this._mesh(this._shape('pulse', () => new SphereGeometry(0.2, 10, 8) as any), this._root, shines)
            mesh.castShadow = mesh.receiveShadow = false
            return {mesh, way, long: way.slice(1).reduce((n, p, i) => n + p.distanceTo(way[i]), 0)}
        })
        this._cables = Array.from({length: PLACES.cables.room}, (_, i) => {
            const p = spotOf({} as Game, 'cables', i)
            return this._spot(this._root, p.x * mm, FLOOR, p.y * mm, 1.1)
        })
        // the office: a floor, and a table for everybody
        this._mesh(officeGeometry()).position.set(OFFICE.x * mm, 0, OFFICE.y * mm)
        this._benches = TABLES.map(at => {
            const bench = new Object3D(), top = new Object3D(), lamp = new Object3D()
            bench.position.set(at.x * mm, 0, at.y * mm)
            // work on the left, and room for a computer to keep on the right
            top.position.set(-0.42, BENCH_TOP, 0)
            top.scale.setScalar(0.9)
            bench.add(top, lamp)
            this._root.add(bench)
            this._mesh(this._shape('bench', benchGeometry), bench).position.y = FLOOR
            const over = this._mesh(this._shape('over', () => new CircleGeometry(2.2, 40).rotateX(-Math.PI / 2) as any), lamp, this._glow), bulb = this._mesh(this._shape('lamp', lampGeometry), lamp, this._bright)
            over.castShadow = over.receiveShadow = bulb.castShadow = false
            over.position.y = 0.1
            bulb.position.set(-1.08, BENCH_TOP, -0.32)
            return {
                tv: this._mesh(this._shape('tv', tvGeometry), top), lies: [-0.4, 0.4].map(x => this._spot(top, x, 0, 0, 0.7)), making: this._computer(top), own: this._spot(bench, 0.78, BENCH_TOP, 0, 0.72), lamp, dropped: -9, pieces: 0,
                // the pieces wait at both ends until they go in
                loose: PIECES.map((p, i) => {
                    const m = this._mesh(this._shape(p, () => pieceGeometry(p)), top)
                    m.scale.setScalar(0.45)
                    m.position.set([-0.72, 0.72, -0.72, 0.72][i], 0, [0.28, 0.32, -0.3, -0.25][i])
                    return m
                }),
            }
        })
        this._disks = 'disks' in PLACES ? Array.from({length: PLACES.disks.room}, (_, i) => {
            const p = spotOf({} as Game, 'disks', i)
            return this._spot(this._root, p.x * mm, 0.88, p.y * mm)
        }) : []
        this._tvs = IN.map(o => this._spot(this._root, o.x * mm, FLOOR + 0.13, o.y * mm))
        this._yard = OUT.map(o => this._spot(this._root, o.x * mm, FLOOR + 0.13, o.y * mm))
        this._many(treeGeometry(), this._solid, TREES.map(({x, y, size}, i) => new Matrix4().compose(new Vector3(x * mm, 0, y * mm), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), i * 2.4), new Vector3(size, size, size))))
        // the last of them lie on top, and go first
        const lies = [...[[-0.95, -0.35], [-0.1, -0.65], [0.8, -0.45], [-0.75, 0.55], [0.15, 0.4], [1.0, 0.5], [-1.4, 0.2]].map(o => [...o, 0]), ...[[-0.5, -0.3], [0.4, -0.3], [-0.35, 0.35], [0.55, 0.3], [-1.0, 0.1]].map(o => [...o, 0.78]), ...[[0.05, -0.05], [-0.55, 0.1]].map(o => [...o, 1.5])]
        this._scrap = HEAPS.flatMap((o, k) => {
            const heap = new Object3D()
            heap.position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm)
            this._root.add(this._at(heap, o))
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
        const yellow = new UnlitMaterial({color: '#ffcf1a'})
        this._rings = TABLES.map(() => {
            const m = this._mesh(this._shape('under', () => new RingGeometry(0.62, 0.8, 36).rotateX(-Math.PI / 2) as any), this._root, yellow)
            m.castShadow = m.receiveShadow = m.visible = false
            return m
        })
        // every building once, and light on each floor for the family there
        const built = new Map<string, number>()
        HOMES.forEach(({house}, id) => {
            const {house: {col, row}, building, floor, family} = NPCS[id], key = col + ',' + row, at = [(house.x + house.w / 2) * mm, 0, (house.y + house.h / 2) * mm] as const
            if (!built.has(key)) {
                const paint = built.size, tables = NPCS.filter((n, k) => n.house.col === col && n.house.row === row && HAS_TABLE[k] && !n.place).length
                built.set(key, paint)
                this._at(this._mesh(buildingGeometry(building, paint, tables)), house).position.set(...at)
            }
            const known = this._windows[family]
            if (known) return void known.people.push(id)
            const mesh = this._mesh(this._shape(`windows ${building} ${floor}`, () => windowsGeometry(building, floor)), this._root, this._bright)
            mesh.position.set(...at)
            mesh.castShadow = false
            this._windows[family] = {mesh, people: [id], house}
        })
        this._npcs = HOMES.map(({table}, id) => {
            const {trade, seat, craft} = NPCS[id], stands = seat === 'stands', figure = this._figure(lookOf(id), [...WALKS, 'sitLeft', 'sitRight'])
            if (!HAS_TABLE[id]) return {figure}
            const desk = new Object3D()
            desk.position.set((table.x + table.w / 2) * mm, 0.06, (table.y + table.h / 2) * mm)
            this._root.add(this._at(desk, table))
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
            const better = this._spot(desk, 0, stands ? 0.95 : 0.92, stands ? -0.34 : -0.1, stands ? 0.75 : 0.95)
            better.at.rotation.y = Math.PI / 2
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
            // after dark a lamp on the table
            const lamp = new Object3D(), pool = this._mesh(this._shape('pool', () => new CircleGeometry(1.9, 32).rotateX(-Math.PI / 2) as any), lamp, this._glow)
            pool.castShadow = pool.receiveShadow = false
            pool.position.set(0.5, 0.05, 0.1)
            const light = this._mesh(this._shape('lamp', lampGeometry), lamp, this._bright)
            light.castShadow = false
            light.position.set(-0.3, 0.92, -0.55)
            desk.add(lamp)
            return {figure, table: {thing, computer, disk, better, goods, lamp}}
        })

        this._ring = this._mesh(new RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2), this._root, new UnlitMaterial({color: '#ffffff', transparent: true}))
        this._ring.castShadow = this._ring.receiveShadow = false
        this._ring.visible = false
        this.ghost()
    }

    private get _camera() {
        return this.viewer.scene.mainCamera as unknown as OrthographicCamera2
    }

    aim() {
        this.x = Math.max(this._box.left, Math.min(this._box.right, this.x))
        this.y = Math.max(this._box.top, Math.min(this._box.bottom, this.y))
        this.zoom = Math.max(9, Math.min(170, this.zoom))
        this._grass.visible = this.zoom < 80
        const cam = this._camera, d = 210
        cam.position.set(this.x + Math.sin(YAW) * Math.cos(PITCH) * d, Math.sin(PITCH) * d, this.y + Math.cos(YAW) * Math.cos(PITCH) * d)
        cam.target.set(this.x, 0, this.y)
        cam.near = 1
        cam.far = 560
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
        return this._on(GARAGE, 4.6, clientX, clientY)
    }

    /** The office is under a point of the page */
    onOffice(clientX: number, clientY: number): boolean {
        return this._on(OFFICE, 1.2, clientX, clientY)
    }

    /** Who, or whose house or table, is under a point of the page: a place in `npcs`, or -1 */
    onNeighbour(clientX: number, clientY: number): number {
        const far = HOMES.map((_, i) => {
                const p = this.over(i, 1.1)
                return this._npcs[i].figure.all.visible ? Math.hypot(p.x - clientX, p.y - clientY) : Infinity
            }), near = far.indexOf(Math.min(...far))
        if (far[near] < Math.max(30, 1.2 * this.viewer.canvas.clientHeight / this.zoom)) return near
        // of two houses under it, the one in front
        const all = HOMES.map((h, i) => ({i, front: h.house.x * Math.sin(YAW) + h.house.y * Math.cos(YAW), on: this._on(h.house, NPCS[i].building === 'block' ? 11 : 4, clientX, clientY) || HAS_TABLE[i] && this._on(h.table, 1.4, clientX, clientY)}))
        return all.filter(o => o.on && isFound(this._game!, HOMES[o.i].house)).sort((a, b) => b.front - a.front)[0]?.i ?? -1
    }

    /** A scrap heap is under a point of the page */
    onHeap(clientX: number, clientY: number): boolean {
        return HEAPS.some(o => isFound(this._game!, o) && this._on(o, 1.8, clientX, clientY))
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

    private _on(o: Rect, top: number, clientX: number, clientY: number) {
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

    /** One sees them: not when they are indoors, or work for you */
    shows = (i: number) => this._npcs[i].figure.all.visible

    /** A ring where somebody was sent */
    mark(p: Point) {
        this._ring.position.set(p.x * mm, 0.05, p.y * mm)
        this._ringAge = 0
    }

    /** You and all who work for you, as far as one sees them, and where on the page they are */
    private _mine(g: Game): {who: Mine, at: Point}[] {
        return team(g).flatMap(u => {
            const w = g.workers.find(o => o === u)
            if (w ? w.away || !this._workers.has(w.id) : u.asleep) return []
            return [{who: w ? w.id : 'you', at: this.over(w ?? 'you', 1.1)}]
        })
    }
    /** You, or who works for you, under a point of the page */
    onMine(g: Game, clientX: number, clientY: number): Mine | undefined {
        const reach = Math.max(26, 1.1 * this.viewer.canvas.clientHeight / this.zoom), far = ({at}: {at: Point}) => Math.hypot(at.x - clientX, at.y - clientY)
        return this._mine(g).filter(o => far(o) < reach).sort((a, b) => far(a) - far(b))[0]?.who
    }
    /** The same for all in a box on the page */
    within(g: Game, a: Point, b: Point): Mine[] {
        return this._mine(g).filter(({at}) => at.x > Math.min(a.x, b.x) && at.x < Math.max(a.x, b.x) && at.y > Math.min(a.y, b.y) && at.y < Math.max(a.y, b.y)).map(o => o.who)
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
        this.selected = new Set()
        for (const b of this._benches) b.pieces = 0
        this._drawn = -9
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
        this._benches.forEach((b, i) => {
            const pieces = piecesIn(g.tables[i])
            if (pieces > b.pieces) b.dropped = this._time
            b.pieces = pieces
        })
    }

    /** `part`: how much of the next tick has gone by. `dt`: seconds for all that moves by itself */
    draw(g: Game, part: number, dt: number) {
        this._time += dt
        this._game = g
        this._uncover(g)
        const u = g.you, now = this._time, look = eyes(g)
        // the light of the hour: full by day, blue at night, never so dark that one sees nothing
        const hour = hourOf(g), sunny = Math.max(0, Math.min(1, (hour - 5) / 2, (20.5 - hour) / 2)), dark = sunny < 0.45
        this._sun.intensity = 0.75 + 1.95 * sunny
        this._sun.color.copy(this._night).lerp(this._day, sunny)
        this._hemi.intensity = 0.75 + 1.25 * sunny
        this._hemi.color.copy(this._night).lerp(this._day, sunny)
        this._paperMaterial.color.copy(PAPER_NIGHT).lerp(PAPER, sunny)
        this._move(this._you, u, part, dt, u.busy ? Math.sin(now * 9) > 0 ? 'workLeft' : 'workRight' : undefined, u.job === 'eat' && u.lift > 0 ? 'apples' : u.holds?.what)
        // in bed, behind the closed door
        this._you.all.visible = !u.asleep
        this._light.visible = dark && !u.asleep
        this._ages.forEach((m, i) => m.visible = i > 0 && i <= g.age)
        this._you.coins.visible = false
        for (const [id, figure] of this._workers) {
            const w = g.workers.find(o => o.id === id), {all, coins} = figure
            all.visible = !!w && !w.away
            if (!w || w.away) continue
            const works = w.busy ? Math.sin(now * 9 + id) > 0 ? 'workLeft' : 'workRight' : undefined
            this._move(figure, w, part, dt, works, w.job === 'lunch' ? 'apples' : w.holds?.what)
            coins.visible = w.job === 'shop' && w.wait > 0 && !w.path.length
        }
        const under = [...this.selected].map(k => k === 'you' ? this._you : this._workers.get(k)).filter(f => f?.all.visible)
        this._rings.forEach((m, i) => {
            const at = under[i]?.all.position
            m.visible = !!at
            if (at) m.position.set(at.x, at.y + 0.05, at.z)
        })
        for (const {mesh, people, house} of this._windows) mesh.visible = dark && isFound(g, house) && people.some(i => g.npcs[i].doing !== 'sleeps' && (g.npcs[i].doing !== 'works' || !!g.workers.find(w => w.id === i)?.away && hour < 22 && hour > 6))
        this._posts.forEach((o, i) => this._put(o, g.places.posts[i]))
        g.npcs.forEach((n, i) => {
            const {figure, table} = this._npcs[i], pays = n.doing === 'pays' || n.doing === 'buys', eats = n.doing === 'eats', sits = (n.doing === 'home' || eats) && NPCS[i].seat === 'sits' && !!table, rests = isResting(lifeOf(n), hour), own = owns(n, 'computers')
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
            // who has no table is indoors at home
            figure.all.visible = n.doing !== 'sleeps' && n.doing !== 'works' && (!!table || n.doing !== 'home' && !eats) && sees(look, n)
            if (!table) return
            const {thing, computer, disk, better, goods, lamp} = table, best = things('desktops').find(k => owns(n, k))
            lamp.visible = dark && (n.doing === 'home' || eats)
            thing.visible = !own
            const lies = craftOf(n) ? packs(n, waresOf(n)) : 0
            goods.forEach((m, k) => m.visible = k < lies)
            computer.all.visible = own && !best
            this._put(better, best)
            this._put(disk, things('programs').find(k => owns(n, k)))
        })

        this._tvs.forEach((o, i) => this._put(o, g.places.parts[i]))
        const s = g.stand
        this._scrap.forEach((m, i) => m.visible = !!g.places.heap[i])
        this._wood.visible = count(g.places.woodpile) > 0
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
        this._yard.forEach((o, i) => this._put(o, g.places.done[i]))
        this._cables.forEach((o, i) => this._put(o, g.places.cables[i]))
        this._wires.forEach((m, i) => m.visible = g.wires[i])
        this._pulses.forEach(({mesh, way, long}, i) => {
            mesh.visible = isConnected(g, i)
            if (!mesh.visible) return
            let left = (now * 14 + i * 17) % long
            for (let k = 1; k < way.length; k++) {
                const d = way[k].distanceTo(way[k - 1])
                if (left <= d || k === way.length - 1) {
                    mesh.position.lerpVectors(way[k - 1], way[k], Math.min(1, left / Math.max(d, 0.01)))
                    break
                }
                left -= d
            }
        })
        this._disks.forEach((o, i) => this._put(o, g.places.disks?.[i]))
        const all = team(g)
        // on each table: a television that is taken apart, its pieces, and the computer they become
        this._benches.forEach(({tv, lies, loose, making, own, lamp, dropped}, k) => {
            const t = g.tables[k], {work: w, ready} = t, old = w?.flow === 'build', apart = old && w!.step === 0, pieces = piecesIn(t), who = all.find(o => o.table === k), rests = (Object.entries(t.lies) as [ResourceId, number][]).flatMap(([what, n]) => Array.from({length: n}, () => what))
            tv.visible = apart
            this._put(own, g.places.desk?.[k])
            // goods that wait there for the others
            // a computer and its program, and then the better one that they become
            const joins = w?.flow === 'desktop' ? w.step < 2 ? ['computer', ...w.step ? [] : ['program']] : ['desktop'] : ready === 'desktop' ? ['desktop'] : rests
            lies.forEach((o, i) => this._put(o, joins[i] as ResourceId | undefined))
            // it shakes a little as somebody takes it apart
            tv.rotation.z = who?.busy && apart ? Math.sin(now * 26) * 0.03 * Math.min(1, w!.done / 28) : 0
            loose.forEach((m, i) => m.visible = old && !apart && i >= pieces)
            making.pieces.forEach((m, i) => {
                m.visible = i < pieces
                const drop = i === pieces - 1 && !ready ? Math.min(1, (now - dropped) / 0.3) : 1
                m.position.y = (1 - drop * drop) * 0.9
            })
            // before it is on for good, it flickers
            making.glow.visible = ready === 'computer' || old && pieces === PIECES.length && w!.done > 6 && Math.sin(w!.done * 1.7) > 0
            lamp.visible = dark && !!who?.busy
        })

        this._ringAge = Math.min(1, this._ringAge + dt * 2)
        this._ring.visible = this._ringAge < 1
        this._ring.scale.setScalar(0.35 + this._ringAge * 0.5)
        ;(this._ring.material as any).opacity = 1 - this._ringAge
        this.aim()
        this.viewer.renderManager.resetShadows()
        this.viewer.setDirty()
    }
}
