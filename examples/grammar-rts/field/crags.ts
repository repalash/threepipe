import {Color, type IMaterial, Matrix4, Object3D, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {block} from './block.js'
import type {Kind, Layer, Many, One} from './many.js'

// The rock of mountains: the blocks of a rocky coast (cliffs.ts) over a whole range. Large ones where it is steep, middle ones in
// the gaps, small ones that are drawn only near by (many.ts).

const SQUARE = 60, SHAPES = 3
/** each size: metres across, one on so many steep tiles, how much room it keeps, how far off it is still seen */
const SIZES = [{from: 4.6, to: 8.4, share: 0.2, room: 0.56, seen: Infinity}, {from: 2.1, to: 3.8, share: 0.3, room: 0.62, seen: 230}, {from: 0.8, to: 1.6, share: 0.3, room: 0.72, seen: 105}]
export interface Crag {x: number, y: number, z: number, size: number, sort: number, turn: number, tip: number, tone: number}

/** Where they stand on a land: `steep` how much it rises a metre along x and along z */
export function crags(size: number, height: (x: number, z: number) => number, rock: (x: number, z: number) => boolean, seed: number): Crag[] {
    const r = random(seed * 13 + 3), out: Crag[] = [], cells = new Map<number, Crag[]>(), C = 8, key = (i: number, j: number) => i * 4096 + j, half = size / 2, steep: [number, number][] = []
    for (let z = 1 - half; z < half; z += 2) for (let x = 1 - half; x < half; x += 2) if (rock(x, z)) steep.push([x, z])
    SIZES.forEach(({from, to, share, room}, sort) => {
        for (const [a, b] of steep) {
            if (r() > share) continue
            const x = a + (r() - 0.5) * 2, z = b + (r() - 0.5) * 2, s = from + (to - from) * r() ** 1.6, i = Math.floor(x / C), j = Math.floor(z / C)
            let free = true
            for (let q = -1; q <= 1 && free; q++) for (let p = -1; p <= 1 && free; p++) for (const o of cells.get(key(i + p, j + q)) ?? []) if (Math.hypot(o.x - x, o.z - z) < (o.size + s) / 2 * room) { free = false; break }
            if (!free) continue
            // (they look out of the slope, along the joints that run one way through all of it)
            const dx = height(x + 2, z) - height(x - 2, z), dz = height(x, z + 2) - height(x, z - 2), out_ = Math.atan2(-dx, -dz), joint = Math.round(out_ / 0.7) * 0.7
            const c: Crag = {x, z, y: height(x, z) - s * (0.16 + 0.2 * r()), size: s, sort, turn: out_ * 0.6 + joint * 0.4 + (r() - 0.5) * 0.4, tip: (r() - 0.5) * 0.3, tone: r()}, l = cells.get(key(i, j))
            out.push(c)
            if (l) l.push(c); else cells.set(key(i, j), [c])
        }
    })
    return out
}

export class Crags {
    readonly root = new Object3D()
    private _kinds: Kind[]
    private _layer: Layer
    private _told = new Set<string>()

    constructor(many: Many) {
        this.root.name = 'Crags'
        this._layer = many.layer('Crags')
        const material = new PhysicalMaterial({vertexColors: true, roughness: 0.92})
        material.name = 'Mountain rock'
        material.userData.disposeOnIdle = false
        dressMaterial(material as unknown as IMaterial, {kind: KIND.rock, shore: 0})
        this._kinds = [...Array.from({length: SHAPES}, (_, k) => block(17 + k * 13)), ...Array.from({length: 2}, (_, k) => block(301 + k * 11, true))].map(geometry => many.kind([[{geometry, material}]])!)
    }
    set(all: Crag[], colours: [string, string]) {
        const by = new Map<string, One[]>(), m = new Matrix4(), q = new Quaternion(), tip = new Quaternion(), UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), at = new Vector3(), size = new Vector3(), tint = new Color(), a = new Color(colours[0]), b = new Color(colours[1])
        all.forEach((c, n) => {
            q.setFromAxisAngle(UP, c.turn).multiply(tip.setFromAxisAngle(X, c.tip))
            tint.copy(a).lerp(b, c.tone)
            const one: One = {kind: this._kinds[c.sort > 1 ? SHAPES + n % 2 : n % SHAPES], at: m.compose(at.set(c.x, c.y, c.z), q, size.set(c.size * (0.95 + 0.4 * c.tone), c.size * (0.8 + 0.5 * (c.tone * 7 % 1)), c.size)).toArray(), tint: [tint.r, tint.g, tint.b], most: SIZES[c.sort].seen}, key = Math.floor(c.x / SQUARE) + ',' + Math.floor(c.z / SQUARE), l = by.get(key)
            if (l) l.push(one); else by.set(key, [one])
        })
        for (const key of this._told) if (!by.has(key)) this._layer.set(key, [], [])
        for (const [key, l] of by) this._layer.set(key, l, [Infinity])
        this._told = new Set(by.keys())
    }
    /** whether they are there at all */
    update(on: boolean) { this._layer.on = on && !!this.root.parent }
    get triangles() { return this._layer.triangles }
}
