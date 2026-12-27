/** The picture of the game, drawn with threepipe. It reads the state and never changes it. */
import {
    BufferGeometry, CircleGeometry, Color, DirectionalLight2, HemisphereLight2, InstancedMesh2, Matrix4, Mesh, Object3D, OrthographicCamera2,
    PhysicalMaterial, PlaneGeometry, Quaternion, RingGeometry, ThreeViewer, UnlitMaterial, Vector3,
} from 'threepipe'
import {benchGeometry, flowerGeometry, garageGeometry, glowGeometry, lidGeometry, pieceGeometry, Pose, tuftGeometry, tvGeometry, youGeometry} from './models.js'
import {BENCH, Game, GARAGE, isInside, PIECES, Point, SIZE, TIME, TV_SPOTS, YARD} from './sim.js'

const mm = 0.001, GRASS = '#a7bd68'
/** The camera looks from the south-east, down: it moves and zooms, and never turns */
const YAW = 0.62, PITCH = 0.72
const TALL = 0.78, BENCH_TOP = 1.02
const POSES: Pose[] = ['stand', 'stepLeft', 'stepRight', 'carry', 'carryLeft', 'carryRight', 'workLeft', 'workRight']

/** A computer with its pieces to show one by one */
interface Computer {all: Object3D, pieces: Mesh[], glow: Mesh}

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
    private _you = new Object3D()
    private _poses = new Map<Pose, Mesh>()
    private _angle = 0
    private _tvs: Mesh[] = []
    private _benchTv!: Mesh
    private _loose: Mesh[] = []
    private _making!: Computer
    private _yard: Computer[] = []
    private _carriedTv!: Mesh
    private _carried!: Computer
    private _ring!: Mesh
    private _ringAge = 1
    private _time = 0
    private _from: Point = {x: 0, y: 0}
    private _to: Point = {x: 0, y: 0}
    /** When the newest piece went in: it drops into its place */
    private _dropped = -9
    private _pieces = 0

    constructor(canvas: HTMLCanvasElement) {
        this.viewer = new ThreeViewer({canvas, msaa: true, renderScale: 'auto', tonemap: false, camera: {type: 'orthographic', controlsMode: ''}})
        const scene = this.viewer.scene
        scene.backgroundColor = new Color(GRASS)
        scene.addObject(this._root as any)
        this._solid.vertexColors = this._lidMaterial.vertexColors = this._bright.vertexColors = true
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
                } while (shadow && x > GARAGE.x * mm - 0.8 && x < (GARAGE.x + GARAGE.w) * mm + 0.8 && z > GARAGE.y * mm - 0.8 && z < (GARAGE.y + GARAGE.h) * mm + 3)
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

        this._root.add(this._you)
        for (const p of POSES) this._poses.set(p, this._mesh(youGeometry(p), this._you))
        this._you.scale.setScalar(TALL)
        const hands = new Object3D()
        hands.position.set(0, 1.25, 0.85)
        this._you.add(hands)
        this._carriedTv = this._mesh(tvGeometry(), hands)
        this._carried = this._computer(hands)
        for (const o of [this._carriedTv, this._carried.all]) o.scale.setScalar(1 / TALL)

        this._ring = this._mesh(new RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2), this._root, new UnlitMaterial({color: '#ffffff', transparent: true}))
        this._ring.castShadow = this._ring.receiveShadow = false
        this._ring.visible = false
    }

    private get _camera() {
        return this.viewer.scene.mainCamera as unknown as OrthographicCamera2
    }

    private _aim() {
        this.x = Math.max(6, Math.min(SIZE - 6, this.x))
        this.y = Math.max(6, Math.min(SIZE - 6, this.y))
        this.zoom = Math.max(9, Math.min(36, this.zoom))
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
        const top = this._open > 0.5 ? 2 : 4.6
        for (let h = 0; h <= top; h += 0.4) if (isInside(this.ground(clientX, clientY, h))) return true
        return false
    }

    /** Where you are on the page, some metres up */
    you(height: number) {
        return this.page(this._you.position.x / mm, this._you.position.z / mm, height)
    }

    /** A ring where somebody was sent */
    mark(p: Point) {
        this._ring.position.set(p.x * mm, 0.05, p.y * mm)
        this._ringAge = 0
    }

    reset(g: Game) {
        this._from = this._to = {x: g.you.x, y: g.you.y}
        this._pieces = 0
        this._open = 0
        this._ringAge = 1
    }

    /** After every tick: where you were, and are */
    stepped(g: Game) {
        this._from = this._to
        this._to = {x: g.you.x, y: g.you.y}
        if (g.bench.pieces > this._pieces) this._dropped = this._time
        this._pieces = g.bench.pieces
    }

    /** `part`: how much of the next tick has gone by */
    draw(g: Game, part: number, dt: number) {
        this._time += dt
        const u = g.you, moves = this._from.x !== this._to.x || this._from.y !== this._to.y, now = this._time
        const x = (this._from.x + (this._to.x - this._from.x) * part) * mm, z = (this._from.y + (this._to.y - this._from.y) * part) * mm
        let turn = Math.atan2(u.faceX, u.faceY) - this._angle
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
        this._angle += turn * Math.min(1, dt * 12)
        const beat = now * 7.5, left = Math.sin(beat) > 0, steps = moves && Math.abs(Math.sin(beat)) > 0.35
        const pose: Pose = u.busy ? Math.sin(now * 9) > 0 ? 'workLeft' : 'workRight' : u.carries ? steps ? left ? 'carryLeft' : 'carryRight' : 'carry' : u.lift ? 'carry' : steps ? left ? 'stepLeft' : 'stepRight' : 'stand'
        for (const [p, m] of this._poses) m.visible = p === pose
        this._you.position.set(x, isInside({x: x / mm, y: z / mm}) ? 0.08 : 0, z)
        this._you.position.y += moves ? Math.abs(Math.sin(beat)) * 0.07 : 0
        this._you.rotation.y = this._angle

        // the roof and the near walls go while you are inside
        const open = isInside({x: x / mm, y: z / mm}) ? 1 : 0
        this._open += Math.max(-dt * 3.5, Math.min(dt * 3.5, open - this._open))
        this._lidMaterial.opacity = 1 - this._open
        this._lid.visible = this._open < 0.98
        this._lid.castShadow = this._open < 0.5

        this._tvs.forEach((m, i) => m.visible = i < g.tvs)
        this._yard.forEach((c, i) => c.all.visible = i < g.computers)
        this._carriedTv.visible = u.carries === 'tv'
        this._carried.all.visible = u.carries === 'computer'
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
