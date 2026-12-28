import {BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, Object3D, UnlitMaterial} from 'threepipe'
import type {Course} from '../field/stream.js'
import {type Pond, sheet} from '../field/pond.js'
import type {Terrace} from '../field/roads.js'
import type {Land} from '../field/land.js'

// What a brush will do, shown on the ground before it does it: a ring as wide as it is, what comes in it in its own colour; the way
// a stream will run, with arrows that go along it; a pond's sheet as high as it will stand; a terrace as high as it will be.

const ROUND = 72
type Rgb = [number, number, number]
export class BrushMark {
    readonly root = new Object3D()
    private _ring = this._mesh(0.95, 3)
    private _fill = this._mesh(0.42, 1)
    private _future = this._mesh(0.55, 2)
    private _arrows = this._mesh(0.95, 4)
    private _way: {x: number, y: number, z: number, dx: number, dz: number}[] = []
    private _wide = 1
    private _t = 0

    constructor(private _land: () => Land) { this.root.name = 'Brush'; this.hide() }

    private _mesh(opacity: number, order: number) {
        const m = new UnlitMaterial({transparent: true, opacity, depthTest: false, depthWrite: false, side: DoubleSide}), o = new Mesh(new BufferGeometry(), m as any)
        o.name = 'Brush mark'
        o.renderOrder = 890 + order
        o.frustumCulled = false
        o.castShadow = o.receiveShadow = false
        o.userData.__keepShadowDef = true
        o.userData.userSelectable = false
        this.root.add(o)
        return o
    }
    private _set(o: Mesh, p: number[], colour?: string) {
        o.visible = !!p.length
        if (!p.length) return
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(p, 3))
        o.geometry.dispose()
        o.geometry = g as any
        if (colour) (o.material as unknown as UnlitMaterial).color = new Color(colour)
    }
    private _y(x: number, z: number) { return this._land().height(x, z) + 0.06 }

    hide() { for (const o of this.root.children) o.visible = false; this._way = [] }
    get shown() { return this.root.children.some(o => o.visible) }

    /** the brush itself, `r` from its middle; `lift`: how much higher (or lower) the ground will be in its middle */
    ring(x: number, z: number, r: number, colour: string, fill: string | null = colour, lift = 0) {
        const p: number[] = [], f: number[] = [], w = Math.max(0.05, Math.min(0.16, r * 0.03)), at = (a: number, d: number): Rgb => { const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, k = Math.max(0, 1 - (d / (r * 1.2)) ** 2); return [px, this._y(px, pz) + lift * k * k, pz] }
        for (let k = 0; k < ROUND; k++) {
            const a = k / ROUND * Math.PI * 2, b = (k + 1) / ROUND * Math.PI * 2
            for (const [i, d] of [[a, r - w], [b, r - w], [b, r + w], [a, r - w], [b, r + w], [a, r + w]]) { const q = at(i, d); p.push(q[0], this._y(q[0], q[2]), q[2]) }
            if (fill) for (let s = 0; s < 5; s++) { const d0 = (r - w) * s / 5, d1 = (r - w) * (s + 1) / 5; f.push(...at(a, d0), ...at(b, d1), ...at(a, d1)); if (s) f.push(...at(a, d0), ...at(b, d0), ...at(b, d1)) }
        }
        this._set(this._ring, p, colour)
        this._set(this._fill, f, fill ?? colour)
    }
    noRing() { this._ring.visible = this._fill.visible = false }

    /** nothing is seen to come yet */
    none() { this._future.visible = this._arrows.visible = false; this._way = [] }
    stream(c: Course) {
        const p: number[] = [], e = c.points.map(q => { const w = c.wide / 2 * 0.95; return [q.x - q.dz * w, Math.max(q.level, this._y(q.x, q.z)), q.z + q.dx * w, q.x + q.dz * w, q.z - q.dx * w] })
        for (let k = 1; k < e.length; k++) { const [a, y, b, d, g] = e[k - 1], [h, y1, i, j, l] = e[k]; p.push(a, y, b, h, y1, i, j, y1, l, a, y, b, j, y1, l, d, y, g) }
        this._set(this._future, p, '#38b6e8')
        this._wide = c.wide
        this._way = c.points.map(q => ({x: q.x, y: Math.max(q.level, this._y(q.x, q.z)) + 0.05, z: q.z, dx: q.dx, dz: q.dz}))
        this._run()
    }
    pond(p: Pond) {
        this._way = []
        this._arrows.visible = false
        const g = sheet(p, this._land(), 0, 2), ix = g.index!, at = g.attributes.position, l: number[] = []
        for (let k = 0; k < ix.count; k++) { const i = ix.getX(k), x = at.getX(i), z = at.getZ(i); l.push(x, p.deep ? Math.max(p.level, this._y(x, z)) : p.level + 0.02, z) }
        g.dispose()
        this._set(this._future, l, '#38b6e8')
    }
    terrace({x0, z0, x1, z1, level}: Terrace) {
        this._way = []
        this._arrows.visible = false
        const p: number[] = [], side = (ax: number, az: number, bx: number, bz: number) => { const N = 8; for (let k = 0; k < N; k++) { const [a, b, c, d] = [ax + (bx - ax) * k / N, az + (bz - az) * k / N, ax + (bx - ax) * (k + 1) / N, az + (bz - az) * (k + 1) / N], g = Math.min(level, this._y(a, b)), h = Math.min(level, this._y(c, d)); p.push(a, g, b, c, h, d, c, level, d, a, g, b, c, level, d, a, level, b) } }
        p.push(x0, level, z0, x1, level, z1, x1, level, z0, x0, level, z0, x0, level, z1, x1, level, z1)
        side(x0, z0, x1, z0); side(x1, z0, x1, z1); side(x1, z1, x0, z1); side(x0, z1, x0, z0)
        this._set(this._future, p, '#ffe08a')
    }
    /** arrows that go the way the water will */
    private _run() {
        const p: number[] = [], EACH = 9, n = this._way.length, s = Math.min(1.1, 0.35 + this._wide * 0.14)
        if (n < 4) { this._arrows.visible = false; return }
        for (let k = (this._t * 9) % EACH; k < n - 1; k += EACH) {
            const i = Math.floor(k), a = this._way[i], b = this._way[i + 1], t = k - i, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t, at = (f: number, r: number) => [x + a.dx * f * s - a.dz * r * s, y, z + a.dz * f * s + a.dx * r * s]
            for (const m of [-1, 1]) p.push(...at(0.7, 0), ...at(-0.35, m * 0.8), ...at(-0.75, m * 0.8), ...at(0.7, 0), ...at(-0.75, m * 0.8), ...at(0.3, 0))
        }
        this._set(this._arrows, p, '#ffffff')
    }
    /** a moment on; whether anything moves */
    step(dt: number): boolean { if (!this._way.length) return false; this._t += dt; this._run(); return true }
}
