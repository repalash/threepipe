import {AS_MADE} from './homes.js'
import {
    CircleGeometry,
    BoxGeometry, BufferGeometry, Color, DataUtils, DirectionalLight, DoubleSide, Float32BufferAttribute, HalfFloatType, HemisphereLight, type IMaterial, LinearFilter, type MaterialExtension, Mesh, Object3D,
    PerspectiveCamera, PhysicalMaterial, Scene, SphereGeometry, type Texture, type ThreeViewer, Vector3, WebGLRenderTarget, Box3,
} from 'threepipe'
import {borderOf, borderUniforms, both, box, circle, type Outline, Shares, way, without} from '../field/border.js'
import {type Edge, Land, landLike, SAND_AT} from '../field/land.js'
import {GEAR, HATS, LOADS, People, piece, scout, TOOLS, villager, WORKS} from '../field/people.js'
import {grainLike, grainMesh, scatter} from '../field/sand.js'
import {heights, pond, pondLike, waterMaterial, waterUniforms} from '../field/water.js'
import {bit} from '../view/figure-rig.js'
import {placeNames, seenBox} from './names.js'
import type {Field} from '../field/field.js'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND, type Surface, UNDER} from '../looklab/style.js'
import {Held} from '../motion/hand.js'
import {Coming} from '../motion/pieces.js'
import {Puffs} from '../motion/puffs.js'
import {soldier} from './older.js'
import {preview} from './preview.js'
import type {Item, Table} from './table.js'

// An item by itself, nothing round it: the object of it, for the page's big view (script.ts), and its small picture for the
// grid, drawn by the page's own renderer into a small target.

const SIZE = 360

/** three's Khronos PBR Neutral curve and the screen's own, for one pixel (the look's picture: looklab/picture.ts) */
function develop(c: Float32Array, exposure: number, contrast: number) {
    for (let k = 0; k < 3; k++) c[k] *= exposure
    const x = Math.min(c[0], c[1], c[2]), off = x < 0.08 ? x - 6.25 * x * x : 0.04
    for (let k = 0; k < 3; k++) c[k] -= off
    const peak = Math.max(c[0], c[1], c[2]), start = 0.8 - 0.04
    if (peak >= start) {
        const d = 1 - start, to = 1 - d * d / (peak + d - start), g = 1 - 1 / (0.15 * (peak - to) + 1)
        for (let k = 0; k < 3; k++) { c[k] *= to / peak; c[k] = c[k] * (1 - g) + to * g }
    }
    for (let k = 0; k < 3; k++) { const v = Math.max(0, (c[k] - 0.5) * contrast + 0.5); c[k] = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055 }
}

/** how much higher than it is the whole land is drawn, to be seen from so far */
const TALLER = 5
/** cells a side of the piece of ground that is shown */
export const GROUND_PIECE = 10

export class Alone {
    private _canvas = document.createElement('canvas')
    private _scene = new Scene()
    private _camera = new PerspectiveCamera(24, 1, 0.01, 2000)
    private _sun = new DirectionalLight('#fff3e2', 5)
    private _sky = new HemisphereLight('#b4c0ff', '#a89cd8', 1.9)
    private _target: WebGLRenderTarget
    private _raw = new Uint16Array(SIZE * SIZE * 4)
    private _image = new ImageData(SIZE, SIZE)
    /** the cells behind the picture, when it is of ground: the part shown, from which cell and how many a side */
    piece: {land: Land, from: number, cells: number, mark?: [number, number]} | null = null
    /** parts of it to be named in the picture, and where */
    tags: {id: string, at: Vector3, /** its name beside the thing, to the left or the right of it */ side?: -1 | 1}[] = []
    /** what it shows now */
    get object() { return this._object }
    get frame() { return {middle: this._middle, reach: this._reach, turn: this._turn, tilt: this._tilt} }
    private _object?: Object3D
    private _own?: Object3D
    private _box = new Box3()
    /** the frame it is seen in: its middle, how far round it reaches */
    private _middle = new Vector3()
    private _reach = 1
    private _id = ''
    private _turn = 0.6
    private _tilt = 0.42
    private _mats = new Map<string, PhysicalMaterial>()

    constructor(private _viewer: ThreeViewer, private _field: Field, private _table: Table) {
        this._canvas.width = this._canvas.height = SIZE
        this._target = new WebGLRenderTarget(SIZE, SIZE, {type: HalfFloatType, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter})
        this._scene.matrixWorldAutoUpdate = false
    }

    /** Shows an item: made for this, or the object the page has of it. False: it is nothing by itself */
    show(i: Item, object?: Object3D): boolean {
        // (the one made before is done with: its shape, not its material)
        this.tags = []
        this.piece = null
        const old = this._own, made = this._make(i)
        this._own = made ?? undefined
        old?.removeFromParent()
        if (old !== made && !old?.userData.tick) old?.traverse(o => { (o as Mesh).geometry?.dispose() })
        this._object = made === undefined ? object : made ?? undefined
        if (!this._object) return false
        if (made) made.updateMatrixWorld(true)
        seenBox(this._object, this._box)
        if (this._box.isEmpty()) return false
        const reach = this._box.getSize(new Vector3()).length() / 2, again = this._id === i.id
        this._reach = reach
        this._box.getCenter(this._middle)
        this._id = i.id
        if (!again) {
            // (a block of ground from the sunny side, an edge from its low side)
            const land = ['ground', 'map-shape', 'ground-cell', 'soil-border', 'pond', 'water'].includes(i.id)
            this._turn = land || i.id.endsWith('-edge') ? -0.6 : 0.6
            this._tilt = i.id === 'soil-border' ? 0.95 : land ? 0.62 : 0.42
        }
        if (!this.tags.length) { const l = i.id === 'map-shape' ? this.piece!.land : null; this.tags = placeNames(i.id, this._object, this._box, l ? (x, z) => l.surface(x, z)[0] * TALLER : undefined) }
        this._sun.intensity = i.id === 'sky-light' ? 0.0001 : this._table.number('sun-light', 'strength')
        this._sky.intensity = i.id === 'sun-light' ? 0.0001 : this._table.number('sky-light', 'strength') * 1.4
        return true
    }

    /** what is drawn, on its paper, as a small picture (tools/pictures.mjs) */
    picture(size = 240): string {
        this._draw()
        const c = document.createElement('canvas'), g = c.getContext('2d')!
        c.width = c.height = size
        g.fillStyle = '#f2f1e4'
        g.fillRect(0, 0, size, size)
        g.imageSmoothingQuality = 'high'
        g.drawImage(this._canvas, 0, 0, size, size)
        return c.toDataURL('image/jpeg', 0.86)
    }

    private _draw() {
        const o = this._object
        if (!o) return
        const c = this._middle, r = this._reach, d = r / Math.sin(12 * Math.PI / 180) * 0.96, cam = this._camera, t = this._turn, p = this._tilt
        cam.position.set(c.x + Math.sin(t) * Math.cos(p) * d, c.y + Math.sin(p) * d, c.z - Math.cos(t) * Math.cos(p) * d)
        cam.near = d * 0.05
        cam.far = d * 4
        cam.lookAt(c)
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
        // (the light stays with the one who looks: always over the left shoulder)
        this._sun.position.copy(c).add(new Vector3(Math.sin(t - 1.1), 0.95, -Math.cos(t - 1.1)).multiplyScalar(d))
        this._sun.target.position.copy(c)
        for (const l of [this._sun, this._sun.target, this._sky]) l.updateMatrixWorld()
        // the object is not taken out of the page's scene: only drawn from here too
        this._scene.children = [this._sun, this._sky, o]
        this._scene.environment = this._viewer.scene.environment as Texture | null
        const own = !!o.userData.asMade, light = [this._sun.intensity, this._sky.intensity]
        this._scene.environmentIntensity = own ? AS_MADE.around : 0.12
        if (own) { this._sun.intensity = AS_MADE.strength; this._sky.intensity = 0.0001 }
        const gl = this._viewer.renderManager.webglRenderer, was = {target: gl.getRenderTarget(), auto: gl.autoClear, shadows: gl.shadowMap.autoUpdate, need: gl.shadowMap.needsUpdate, colour: gl.getClearColor(new Color()), alpha: gl.getClearAlpha()}, seen = o.visible
        o.visible = true
        gl.shadowMap.autoUpdate = gl.shadowMap.needsUpdate = false
        gl.autoClear = true
        gl.setClearColor(0, 0)
        gl.setRenderTarget(this._target)
        try {
            gl.render(this._scene, cam)
            gl.readRenderTargetPixels(this._target, 0, 0, SIZE, SIZE, this._raw)
        } finally {
            o.visible = seen
            gl.setRenderTarget(was.target)
            gl.setClearColor(was.colour, was.alpha)
            gl.autoClear = was.auto
            gl.shadowMap.autoUpdate = was.shadows
            gl.shadowMap.needsUpdate = was.need
            this._scene.children = []
            ;[this._sun.intensity, this._sky.intensity] = light
        }
        const raw = this._raw, out = this._image.data, px = new Float32Array(3), half = DataUtils.fromHalfFloat
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
            const a = ((SIZE - 1 - y) * SIZE + x) * 4, b = (y * SIZE + x) * 4, alpha = Math.min(1, half(raw[a + 3]))
            if (alpha <= 0) { out[b + 3] = 0; continue }
            for (let k = 0; k < 3; k++) px[k] = half(raw[a + k]) / alpha
            develop(px, 1.08, 1.04)
            out[b] = px[0] * 255; out[b + 1] = px[1] * 255; out[b + 2] = px[2] * 255; out[b + 3] = alpha * 255
        }
        this._canvas.getContext('2d')!.putImageData(this._image, 0, 0)
    }

    // ── what the field has no object of
    private _mat(key: string, o: ConstructorParameters<typeof PhysicalMaterial>[0], s: Surface, before?: MaterialExtension) {
        const k = key + JSON.stringify([s, (o as {color?: string}).color, before?.computeCacheKey])
        let m = this._mats.get(k)
        if (!m) {
            // (one of a kind is enough: the one before had another colour)
            for (const [o0, old] of this._mats) if (o0.startsWith(key + '{') || o0.startsWith(key + '[')) { this._mats.delete(o0); old.dispose() }
            this._mats.set(k, m = new PhysicalMaterial({roughness: 0.95, side: DoubleSide, ...o}))
            m.name = 'Alone ' + key
            m.userData.disposeOnIdle = false
            if (before) (m as unknown as IMaterial).registerMaterialExtensions([before])
            dressMaterial(m as unknown as IMaterial, s)
        }
        return m
    }
    private _greens(): [string, string, string] { const t = this._table; return [t.colour('grass-colour', 'deep'), t.colour('grass-colour', 'sunny'), t.colour('grass-colour', 'shade')] }

    /** a flat piece and a ball of a material; its images in metres */
    private _swatch(m: PhysicalMaterial, across = 1.6) {
        const inMetres = (g: BoxGeometry | SphereGeometry, u: number, v: number) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); return g }
        const o = new Object3D(), flat = new Mesh(inMetres(new BoxGeometry(across, 0.1, across), across, across), m), ball = new Mesh(inMetres(new SphereGeometry(across * 0.27, 48, 32), across * 1.7, across * 0.85), m)
        ball.position.set(0, across * 0.27 + 0.05, 0)
        o.add(flat, ball)
        return o
    }

    /** blades of grass on a square: as many as grow there */
    private _blades(side: number, count: number, whole = 1) {
        const t = this._table, low = t.number('grass-blade-shape', 'low'), high = Math.max(low, t.number('grass-blade-shape', 'high')), width = t.number('grass-blade-shape', 'width'), lean = t.number('grass-blade-shape', 'lean'), r = random(5), p: number[] = [], c: number[] = [], n: number[] = []
        for (let i = 0; i < count; i++) {
            const one = count === 1, x = one ? 0 : (r() - 0.5) * side, z = one ? 0 : (r() - 0.5) * side, a = one ? 0 : r() * 6.283, w = width * (one ? 0.5 : 0.353 + r() * 0.294) * whole, h = (one ? (low + high) / 2 : low + r() * (high - low)) * whole, k = one ? 1 : 0.72 + r() * 0.5
            const lx = (one ? 0.25 : r() - 0.5) * h * lean, lz = (one ? 0 : r() - 0.5) * h * lean
            p.push(x - Math.cos(a) * w, 0, z - Math.sin(a) * w, x + Math.cos(a) * w, 0, z + Math.sin(a) * w, x + lx, h, z + lz)
            for (const v of [0.45, 0.45, 1]) { const tip = v === 1; c.push((tip ? 0.18 : 0.04) * k, (tip ? 0.3 : 0.07) * k, (tip ? 0.075 : 0.02) * k); n.push(0, 1, 0) }
        }
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(p, 3))
        g.setAttribute('normal', new Float32BufferAttribute(n, 3))
        g.setAttribute('color', new Float32BufferAttribute(c, 3))
        return new Mesh(g, this._mat('blades', {vertexColors: true}, {kind: KIND.green, ref: 0.17, greens: this._greens()}))
    }

    private _earth() {
        const c = new Color(this._table.colour('bare-soil', 'colour'))
        return this._mat('earth', {color: '#ffffff'}, {kind: KIND.green, ref: 0.15}, {
            parsFragmentSnippet: '', isCompatible: () => true, computeCacheKey: 'alone-earth-' + c.getHexString(), priority: -10,
            shaderExtender: (s: {fragmentShader: string}) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\nlabGrass = 0.0; labBare = vec3(${[c.r, c.g, c.b].map(v => v.toFixed(5)).join(', ')});`) },
        } as MaterialExtension)
    }
    /** how much sand each cell of the border's picture has, along x first: a diagonal, until they are changed on the page */
    cells = Float32Array.from({length: GROUND_PIECE ** 2}, (_, k) => k % GROUND_PIECE + Math.floor(k / GROUND_PIECE) < GROUND_PIECE - 1 ? 1 : 0)
    /** exact shapes laid over the cells there, by name */
    readonly exact = new Set<string>()
    /** (in a square of 1 a side: places and sizes are times that) */
    static readonly EXACT: Record<string, (s: number) => Outline> = {
        'Circle': s => circle(s * 0.5, s * 0.5, s * 0.27),
        'Ring': s => without(circle(s * 0.5, s * 0.5, s * 0.42), circle(s * 0.5, s * 0.5, s * 0.35)),
        'Box': s => box(s * 0.3, s * 0.32, s * 0.36, s * 0.24),
        'Path': s => way(Array.from({length: 33}, (_, k) => [s * k / 32, s * (0.5 + 0.16 * Math.sin(k / 32 * Math.PI * 2))]), s * 0.09),
    }
    private _border = borderUniforms()
    private _sand() {
        this._border.borderSand.value.set(this._table.colour('sand-soil', 'colour'))
        this._border.sandRipple.value = this._table.number('sand-soil', 'ripple')
        this._border.sandApart.value = this._table.number('sand-soil', 'apart')
        const map = this._lawn().map
        return this._mat('border', {color: this._table.colour('grass-soil', 'colour'), map}, {kind: KIND.green, ref: 0.15, greens: this._greens()}, borderOf(this._border))
    }
    private _wet = waterUniforms()
    private _waterMat?: PhysicalMaterial
    /** a sheet of water so many metres a side at a level, over ground of those heights */
    private _water(bed: Outline, side: number, level: number) {
        const t = this._table, u = this._wet
        u.waterBed.value?.dispose()
        u.waterBed.value = heights(bed, [-side / 2, -side / 2], side, 256)
        u.waterFrom.value.setScalar(-side / 2)
        u.waterSize.value = side
        u.waterLevel.value = level
        u.waterDeep.value.set(t.colour('water', 'deep'))
        u.waterPale.value.set(t.colour('water', 'pale'))
        u.waterSand.value.set(t.colour('sand-soil', 'colour'))
        u.waterClear.value = t.number('water', 'clear')
        u.waterFoam.value = t.number('water', 'foam')
        u.waterOwn.value = 1
        UNDER.labUnderPale.value.set(t.colour('water', 'pale'))
        UNDER.labUnderDeep.value.set(t.colour('water', 'deep'))
        UNDER.labUnderClear.value = Math.max(0.05, t.number('water', 'clear'))
        this._waterMat ??= waterMaterial(u)
        return new Mesh(new BoxGeometry(side, 0.001, side).translate(0, level, 0), this._waterMat)
    }
    /** the border by its cells, or sand all over */
    private _meet(shares: Shares, over?: Outline, from?: [x: number, z: number]) {
        const t = this._table, u = this._border, side = shares.n * shares.cell
        u.borderMap.value?.dispose()
        u.borderMap.value = shares.texture(Math.min(shares.cell > 2 ? 6 : 8, 512 / side), over)
        u.borderFrom.value.set(...from ?? [-side / 2, -side / 2] as [number, number])
        u.borderSize.value = side
        u.borderFade.value = t.number('soil-border', 'fade')
        u.borderRough.value = t.number('soil-border', 'rough')
        u.borderWave.value = t.number('soil-border', 'wave')
        return this._sand()
    }
    private _lawn() {
        const f = this._field, map = f.soilMap
        // (the field's own image: it is given the same when it is next shown)
        map.repeat.setScalar(1 / this._table.number('grass-soil', 'repeat'))
        return this._mat('lawn', {color: this._table.colour('grass-soil', 'colour'), map}, {kind: KIND.green, ref: 0.15, greens: this._greens()})
    }

    /** a block cut out of a land: its top lawn, its steep parts and its sides earth */
    private _block(land: {surface(x: number, z: number): ArrayLike<number>}, x0: number, z0: number, x1: number, z1: number, n: number, under: number, up = 1, top = this._lawn()) {
        const p: number[] = [], uv: number[] = [], tops: number[] = [], sides: number[] = [], h = (x: number, z: number) => land.surface(x, z)[0] * up, at = (i: number, j: number) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * j / n]
        let low = Infinity
        for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const [x, z] = at(i, j), y = h(x, z); low = Math.min(low, y); p.push(x, y, z); uv.push(x, z) }
        const q = (j: number, i: number) => j * (n + 1) + i
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const a = q(j, i), b = q(j, i + 1), c = q(j + 1, i), d = q(j + 1, i + 1), steep = Math.max(...[a, b, c, d].map(k => p[k * 3 + 1])) - Math.min(...[a, b, c, d].map(k => p[k * 3 + 1])) > (x1 - x0) / n * 1.2 * up
            ;(steep ? sides : tops).push(a, c, b, b, c, d)
        }
        const wall = (i0: number, j0: number, i1: number, j1: number) => { const b = p.length / 3; for (const [i, j] of [[i0, j0], [i1, j1]]) { const [x, z] = at(i, j), y = p[q(j, i) * 3 + 1]; p.push(x, y, z, x, low - under, z); uv.push(x + z, y, x + z, low - under) } sides.push(b, b + 1, b + 2, b + 2, b + 1, b + 3) }
        for (let k = 0; k < n; k++) { /* (each facing out) */ wall(k + 1, 0, k, 0); wall(k, n, k + 1, n); wall(0, k, 0, k + 1); wall(n, k + 1, n, k) }
        const o = new Object3D()
        for (const [idx, m] of [[tops, top], [sides, this._earth()]] as const) {
            if (!idx.length) continue
            const g = new BufferGeometry()
            g.setAttribute('position', new Float32BufferAttribute(p, 3))
            g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
            g.setIndex([...idx])
            g.computeVertexNormals()
            o.add(new Mesh(g, m))
        }
        return o
    }

    /** where the land goes down by one step or bank, cut out: so far to each side of the line, so wide */
    private _down(edge: Edge, far: number, wide: number, top?: PhysicalMaterial) {
        const l = new Land({...landLike(this._table), /* (an even number of whole cells: the line is in the middle) */ size: 16 * this._table.number('ground-cell', 'size'), edge: 'smooth', rolling: 0, hill: 0, terrace: 0, hollow: 0}, false), up = []
        for (let z = 0; z < l.n; z++) for (let x = l.n / 2; x < l.n; x++) up.push({x, z, height: l.like.step, edge})
        l.change(up)
        return this._block(l, -far, -wide, far, wide, 84, 0.5, 1, top)
    }

    /** the cells of a piece of ground as thin lines on it, one cell marked */
    private _lines(l: Land, half: number, mark = true) {
        const p: number[] = [], c = l.like.cell, w = c * 0.018, lift = c * 0.02, up = (x: number, z: number) => l.surface(x, z)[0] + lift
        const line = (x0: number, z0: number, x1: number, z1: number, wide: number) => {
            const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / c * 10), ax = x1 === x0 ? wide : 0, az = x1 === x0 ? 0 : wide
            for (let k = 0; k < n; k++) {
                const q = [k / n, (k + 1) / n].map(t => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]), [a, b, d, e] = [[q[0][0] - ax, q[0][1] - az], [q[0][0] + ax, q[0][1] + az], [q[1][0] - ax, q[1][1] - az], [q[1][0] + ax, q[1][1] + az]].map(([x, z]) => [x, up(x, z), z])
                // (its face up, whichever way it runs)
                if (ax) p.push(...a, ...d, ...b, ...b, ...d, ...e); else p.push(...a, ...b, ...d, ...b, ...e, ...d)
            }
        }
        for (let v = -half + c; v < half - c / 2; v += c) { line(v, -half, v, half, w); line(-half, v, half, v, w) }
        const [x, z] = [-2 * c, -4 * c]
        if (mark) for (const [a, b, d, e] of [[x, z, x + c, z], [x, z + c, x + c, z + c], [x, z, x, z + c], [x + c, z, x + c, z + c]]) line(a, b, d, e, w * 4)
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(p, 3))
        g.setAttribute('normal', new Float32BufferAttribute(p.map((_, k) => k % 3 === 1 ? 1 : 0), 3))
        return new Mesh(g, this._mat('lines', {color: '#ffffff'}, {kind: KIND.plain}))
    }

    /** what movements are shown on: a cottage, taken into its pieces once (it takes the kit a moment) */
    private _home?: Promise<Coming>
    private _homeNow?: Coming
    private _cottage(id: string): Object3D {
        const o = new Object3D(), t = this._table, dust = new Puffs(), held = new Held(() => 0), ground = new Mesh(new CircleGeometry(6.5, 64).rotateX(-Math.PI / 2), this._mat('ground', {color: '#cfd8b4'}, {kind: KIND.plain}))
        ground.position.y = -0.02
        o.add(ground, dust.mesh, held.root)
        o.userData.seen = new Box3(new Vector3(-4.6, 0, -4.2), new Vector3(4.6, 6.4, 4.2))
        let from = 0, was = 0, late = 0, it: Coming | null = null
        this._home ??= preview(t.get('cottage'), t).then(p => { return this._homeNow = new Coming(p.object!) })
        const begin = (first: Coming) => { it = new Coming(first); it.at(id === 'piece-movement' ? 0.45 : 1.01); if (id === 'piece-movement') o.add(it.root); else { held.root.add(it.root); held.take(-1, 0) } o.traverse(c => { (c as Mesh).castShadow = (c as Mesh).isMesh && c !== ground; c.receiveShadow = true }); from = 0 }
        // (one after the first is there at once)
        if (this._homeNow) begin(this._homeNow); else void this._home.then(begin)
        o.userData.tick = (now: number) => {
            const dt = Math.min(0.05, Math.max(0, now - late))
            late = now
            dust.step(dt)
            if (!it) return
            // (it begins half built: there is something to see at once)
            if (!from) { was = id === 'piece-movement' ? 0.42 : 0; from = now - was * t.number('piece-movement', 'time') }
            if (id === 'piece-movement') {
                // up in so many seconds, a rest, and again
                const long = t.number(id, 'time'), k = ((now - from) % (long + 1.8)) / long
                it.at(Math.min(1.01, k))
                if (k > was) for (const l of it.between(was, k)) if (l.wide > 0.25 && Math.random() < 0.3) dust.add(l.x, l.y + 0.05, l.z, 0.08 + Math.min(0.2, l.wide * 0.1), (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, '#f3e6cd', {life: 0.42, vy: 0.3})
                was = k
                return
            }
            Object.assign(held.like, {lift: t.number(id, 'lift'), pull: t.number(id, 'pull'), calm: 1.6 * Math.sqrt(t.number(id, 'pull')), swing: t.number(id, 'swing') / 100})
            // to one side, to the other, let go; a rest, and again
            const k = (now - from) % 6.4
            if (k < was) held.take(...held.at)
            was = k
            if (k < 4) held.to(k < 1.1 ? -1.4 : k < 2.2 ? 1.4 : k < 3 ? -0.8 : 0, 0)
            else if (held.state === 'held') held.down(0, 0, () => dust.ring(0, 0, 0, it!.floor.wide, it!.floor.deep))
            held.step(dt)
        }
        return o
    }

    private _people?: People
    /** the horse is there to be drawn (tools/pictures.mjs waits for it) */
    get ready() { return this._home ?? this._people?.ready }
    /** people that move: `each` puts them there at a moment; so wide to each side, so tall */
    private _moving(wide: number, tall: number, each: (p: People, now: number) => void): Object3D {
        const p = this._people ??= new People(this._viewer), o = p.root
        o.userData.seen = new Box3(new Vector3(-wide, 0, -0.8), new Vector3(wide, tall, 0.8))
        o.userData.tick = (now: number) => { each(p, now); p.flush() }
        o.userData.tick(performance.now() / 1000)
        return o
    }

    /** undefined: the page's own object will do; null: nothing to see by itself */
    private _make(i: Item): Object3D | null | undefined {
        const t = this._table
        switch (i.id) {
        case 'grass-soil': return this._swatch(this._lawn(), 3.2)
        case 'bare-soil': return this._swatch(this._earth())
        case 'sand-soil': return this._swatch(this._meet(new Shares([1, 1, 1, 1], 2, 2)))
        // ── the people: `tick` moves them, from the page's own clock
        case 'person-body-shape': return piece(villager(t, 1, t.choice(i.id, 'shown') === 'woman'), 0)
        case 'scout-body-shape': return piece(scout(t, 0), 0)
        case 'person-hat-shape': { const k = t.choice(i.id, 'shown'); return piece(villager(t, 1, k === 'bonnet'), HATS[k]) }
        case 'person-gear-shape': { const k = t.choice(i.id, 'shown'); return piece(villager(t, 1, k === 'apron'), GEAR[k]) }
        case 'villager-tool-shape': return piece(villager(t, 1, false), TOOLS[t.choice(i.id, 'shown')])
        case 'villager-load-shape': return piece(villager(t, 1, false), LOADS[t.choice(i.id, 'shown')])
        case 'skin-colour': case 'hair-colour': return this._moving(2.6, 1.8, (p, now) => { for (let k = 0; k < 5; k++) { const v = villager(t, 1, false), of = new Color(t.colour(i.id, ['first', 'second', 'third', 'fourth', 'fifth'][k])); if (i.id === 'skin-colour') v.skin = of; else v.hair = of; v.mask = i.id === 'hair-colour' ? bit(GEAR.beard) : 0; p.person(v, (2 - k) * 1.1, 0, 0, Math.PI, 'idle', now + k * 2) } })
        case 'coat-fabric': case 'trouser-fabric': return this._moving(1.1, 1.8, (p, now) => { for (const w of [0, 1]) { const v = villager(t, 1, !!w); v.mask = 0; p.person(v, w ? -0.6 : 0.6, 0, 0, Math.PI, 'idle', now + w * 3) } })
        case 'stand-movement': case 'walk-movement': case 'carry-movement': case 'fall-movement': case 'work-movement': {
            const work = i.id === 'work-movement' ? WORKS[t.choice(i.id, 'shown')] : null, clip = work?.[0] ?? ({'stand-movement': 'idle', 'walk-movement': 'walk', 'carry-movement': 'carry', 'fall-movement': 'die'} as Record<string, string>)[i.id], v = villager(t, 1, false)
            v.mask = bit(work ? TOOLS[work[1]] : i.id === 'carry-movement' ? LOADS.wood : 0)
            return this._moving(0.9, 2, (p, now) => { const at = now * t.number(i.id, 'pace'); p.person(v, clip === 'die' ? -0.8 : 0, 0, 0, Math.PI + 0.5, clip, clip === 'die' ? at % 3.2 : at) })
        }
        case 'piece-movement': case 'holding-movement': return this._cottage(i.id)
        case 'person': {
            const man = villager(t, 1, false), woman = villager(t, 2, true), size = t.number('person-body-shape', 'height')
            man.mask = bit(HATS.felt) | bit(GEAR.beard) | bit(GEAR.satchel)
            woman.mask = bit(HATS.bonnet) | bit(GEAR.apron)
            const tag = (id: string, x: number, y: number, z = 0) => this.tags.push({id, at: new Vector3(x, y * size, z), side: x > 0 ? -1 : 1})
            tag('person-hat-shape', 0.75, 1.68); tag('hair-colour', 0.75, 1.45, -0.12); tag('coat-fabric', 0.8, 1.15, -0.15); tag('trouser-fabric', 0.8, 0.6, -0.1); tag('stand-movement', 0.75, 0.1)
            tag('skin-colour', -0.75, 1.5, -0.12); tag('person-body-shape', -0.6, 1.2); tag('person-gear-shape', -0.75, 0.75, -0.2); tag('walk-movement', -0.75, 0.08)
            return this._moving(1.3, 1.9 * size, (p, now) => { p.person(man, 0.75, 0, 0, Math.PI, 'idle', now * t.number('stand-movement', 'pace'), size); p.person(woman, -0.75, 0, 0, Math.PI, 'walk', now * 1.4 * t.number('walk-movement', 'pace'), size) })
        }
        case 'villager': {
            const man = villager(t, 1, false), woman = villager(t, 2, true), size = t.number('person-body-shape', 'height')
            man.mask = bit(HATS.felt) | bit(GEAR.beard) | bit(LOADS.wood)
            woman.mask = bit(HATS.bonnet) | bit(GEAR.apron) | bit(TOOLS.hoe)
            const steps = () => t.number('villager', 'speed') / 1.264 / size
            const tag = (id: string, x: number, y: number, z = 0) => this.tags.push({id, at: new Vector3(x, y * size, z), side: x > 0 ? -1 : 1})
            tag('person', 0.75, 1.2, -0.15); tag('villager-load-shape', 1, 1.5); tag('carry-movement', 0.75, 0.1); tag('villager-tool-shape', -0.98, 1.3, -0.1); tag('work-movement', -0.8, 0.7, -0.2)
            return this._moving(1.3, 1.9 * size, (p, now) => { p.person(man, 0.75, 0, 0, Math.PI, 'carry', now * steps() * t.number('carry-movement', 'pace'), size); p.person(woman, -0.75, 0, 0, Math.PI, 'walk', now * steps() * t.number('walk-movement', 'pace') + 0.4, size) })
        }
        case 'soldier': case 'axe-fighter': case 'spear-fighter': case 'archer': case 'rider': {
            const s = soldier(t, i.id), tag = (id: string, x: number, y: number, z = 0) => this.tags.push({id, at: new Vector3(x, y, z), side: x > 0 ? -1 : 1})
            tag(i.of ?? 'person', 0.1, s.mounted ? 2.4 : 1.3, -0.15)
            if (i.id === 'rider') tag('horse-shape', -0.9, 1.9, -0.7)
            return this._moving(s.mounted ? 1.7 : 0.9, s.mounted ? 2.9 : 2, (p, now) => s.draw(p, now))
        }
        case 'horse-shape': return this._moving(1.7, 2.3, (p, now) => p.horse(null, 0, 0, 0, Math.PI + 0.9, 'idle', now))
        case 'horse-movement': return this._moving(1.7, 2.6, (p, now) => p.horse(null, 0, 0, 0, Math.PI + 0.9, t.choice(i.id, 'shown'), now * t.number(i.id, 'pace')))
        case 'scout': {
            const s = scout(t, 0), ride = () => t.number('scout', 'speed')
            this.tags.push({id: 'scout-body-shape', at: new Vector3(-0.2, 2.6, -0.15), side: -1}, {id: 'person', at: new Vector3(-0.35, 2.3, -0.3), side: 1}, {id: 'horse-shape', at: new Vector3(-0.9, 1.9, -0.7)}, {id: 'horse-movement', at: new Vector3(0.6, 0.2, 0.6)})
            return this._moving(1.7, 2.9, (p, now) => p.horse(s, 0, 0, 0, Math.PI + 0.9, ride() > 3 ? 'run' : ride() > 1.6 ? 'trot' : 'walk', now * (0.5 + ride() / 6.8) * t.number('horse-movement', 'pace'), 'ride', t.number('scout-body-shape', 'height')))
        }
        case 'sand-grains': { const l = grainLike(t); return grainMesh(scatter(l, 1), l) }
        // (a worn one, ten times its size; and one of each colour)
        case 'sand-grain-shape': { const l = grainLike(t); return grainMesh([{x: 0, z: 0, across: l.large * 10, colour: 0}, {x: l.large * 8, z: 0, across: l.small * 10, colour: 0}], l) }
        case 'sand-grain-colour': { const l = grainLike(t); return grainMesh([0, 1, 2].map(k => ({x: (1 - k) * 0.6, z: 0, across: 0.5, colour: k})), l) }
        case 'water': {
            // a square of it, from the shore on one side to deep on the other
            const m = this._water(x => -Math.max(0, (2 - x) * 0.6), 4, 0)
            return m
        }
        case 'pond': {
            const w = t.number('pond', 'across'), side = w * 1.5, {bed, sandy, level, inside} = pond(pondLike(t)), half = side / 2, o = this._block({surface: (x, z) => [bed(x, z)]}, -half, -half, half, half, 150, w * 0.05, 1, this._meet(new Shares([0, 0, 0, 0], 2, half), t.number('pond', 'sand') > 0 ? (x, z) => sandy(x - half, z - half) : undefined))
            // (the sheet ends inside the block: the ground is over it there)
            const sheet = this._water(bed, side * 0.94, level), at = new Vector3(0, level, 0)
            o.add(sheet)
            for (let x = -half, far = 0; x < half; x += w / 20) for (let z = -half; z < half; z += w / 20) if (inside(x, z) > far) { far = inside(x, z); at.set(x, level, z) }
            // (along a line toward the one who looks: where its sand is, and where that ends)
            const edge = (of: Outline) => { let r = half; while (r > 0 && of(-r * 0.56, -r * 0.83) < 0) r -= side / 200; return r }, rim = edge(sandy), dry = edge((x, z) => level - bed(x, z)), mid = (rim + dry) / 2, on = (r: number) => new Vector3(-r * 0.56, bed(-r * 0.56, -r * 0.83), -r * 0.83)
            this.tags.push({id: 'water', at}, {id: 'grass-soil', at: new Vector3(half * 0.8, 0, half * 0.8)}, {id: 'bare-soil', at: new Vector3(-half * 0.1, -w * 0.05, -half)})
            if (t.number('pond', 'sand') > 0) this.tags.push({id: 'sand-soil', at: on(mid)}, {id: 'soil-border', at: on(rim)})
            return o
        }
        case 'soil-border': {
            const c = t.number('ground-cell', 'size'), half = GROUND_PIECE / 2 * c, l = new Land({...landLike(t), size: 20 * c, rolling: 0, hill: 0, terrace: 0, hollow: 0}, false)
            const shares = new Shares(this.cells, GROUND_PIECE, c), over = this.exact.size ? [...this.exact].map(k => Alone.EXACT[k](GROUND_PIECE * c)).reduce(both) : undefined, top = this._meet(shares, over), o = this._block(l, -half, -half, half, half, 20, c * 0.2, 1, top)
            o.add(this._lines(l, half, false))
            // (each named well inside its own side; not at all where there is none of it)
            const inside = {'sand-soil': {far: 0.1, at: new Vector3()}, 'grass-soil': {far: 0.1, at: new Vector3()}}
            for (let z = 1; z < GROUND_PIECE; z++) for (let x = 1; x < GROUND_PIECE; x++) {
                const m = Math.max(shares.at(x * c, z * c)[1], over?.(x * c, z * c) ?? -Infinity), rim = Math.min(x, z, GROUND_PIECE - x, GROUND_PIECE - z) * c, s = inside[m > 0 ? 'sand-soil' : 'grass-soil'], far = Math.min(Math.abs(m), rim)
                if (far > s.far) { s.far = far; s.at.set(x * c - half, 0, z * c - half) }
            }
            for (const [id, s] of Object.entries(inside)) if (s.far > 0.1) this.tags.push({id, at: s.at})
            return o
        }
        case 'grass-colour': return this._swatch(this._mat('green', {color: '#6a7d4c'}, {kind: KIND.green, ref: 0.17, greens: this._greens()}))
        case 'grass-blade-shape': return this._blades(0, 1)
        case 'grass-blades': return this._blades(1, Math.round(t.number('grass-blades', 'perMetre')))
        case 'sun-light': case 'sky-light': return new Mesh(new SphereGeometry(1, 64, 40), this._mat('white', {color: '#f3efe8', roughness: 1}, {kind: KIND.plain}))
        case 'smooth-edge': case 'bank-edge': case 'step-edge': return this._down(i.id.slice(0, -5) as Edge, 3.5, 1.5)
        case 'ground-cell': {
            // a cell and a lower neighbour, for each of its ways down (alone it would have none), the step in front
            const c = t.number('ground-cell', 'size'), o = new Object3D(), high = t.number('ground-cell', 'step')
            // (the lower end of the last one is sand)
            const sandy = this._meet(new Shares(Array.from({length: 64}, (_, k) => k % 8 < 4 ? 1 : 0), 8, c / 2), undefined, [-2 * c, -0.3 * c])
            ;(['step', 'bank', 'smooth'] as const).forEach((e, k) => { const b = this._down(e, c, c / 2, k === 2 ? sandy : undefined); b.position.z = (k - 1) * c * 1.7; o.add(b); this.tags.push({id: e + '-edge', at: new Vector3(c * 0.55, high + c * 0.12, b.position.z)}) })
            this.tags.push({id: 'grass-soil', at: new Vector3(-c * 0.7, 0, -c * 1.7)}, {id: 'bare-soil', at: new Vector3(0, high / 2, -c * 1.9)}, {id: 'sand-soil', at: new Vector3(-c * 0.7, 0, c * 1.7)}, {id: 'soil-border', at: new Vector3(0, high * 0.5, c * 1.25)})
            return o
        }
        case 'ground': {
            // a piece of it with its cells drawn on: one part higher by a step, one lower by a bank, one higher as the table has it
            const like = landLike(t), c = like.cell, half = GROUND_PIECE / 2 * c, l = new Land({...like, size: 20 * c, rolling: 0, hill: 0, terrace: 0, hollow: 0}, false), up = []
            for (let z = 0; z < 20; z++) for (let x = 0; x < 20; x++) {
                const [a, b] = [x - 10, z - 10]
                if (a >= 1 && b >= 1) up.push({x, z, height: like.step, edge: 'step' as const})
                else if (a < -2 && b >= 1) up.push({x, z, height: -like.step, edge: 'bank' as const})
                else if (a >= 1 && b < -3) up.push({x, z, height: like.step})
                else if (a < -2 && b < 0) up.push({x, z, cover: 'sand' as const})
            }
            l.change(up)
            this.piece = {land: l, from: 10 - GROUND_PIECE / 2, cells: GROUND_PIECE, mark: [8, 6]}
            const sandy = this._meet(new Shares(Array.from(l.cover, v => v === 2 ? 1 : 0), 20, c))
            const o = this._block(l, -half, -half, half, half, 120, c * 0.4, 1, sandy), lines = this._lines(l, half)
            o.add(lines)
            this.tags.push({id: 'ground-cell', at: new Vector3(-c * 1.5, l.surface(-c * 1.5, -c * 3.5)[0], -c * 3.5)})
            return o
        }
        case 'map-shape': { const s = t.number('map-shape', 'size') / 2; const l = new Land(landLike(t), false); this.piece = {land: l, from: 0, cells: l.n}; return this._block(l, -s, -s, s, s, 128, 6, TALLER, this._meet(new Shares([0, 0, 0, 0], 2, s), l.like.sand > 0 ? circle(SAND_AT[0] + s, SAND_AT[1] + s, l.like.sand) : undefined)) }
        case 'field': case 'world': case 'camera-view': case 'day-movement': case 'year-movement': case 'wind-movement': case 'gablecrown': case 'game-rules': case 'game-interface': return null
        default: return undefined
        }
    }
}
