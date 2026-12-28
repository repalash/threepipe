import {type BufferGeometry, type Camera, Color, type IMaterial, InstancedMesh, Matrix4, Object3D, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {block} from './block.js'
import {shownIn, sight} from './squares.js'

// The rock of mountains: the blocks of a rocky coast (cliffs.ts) over a whole range. Large ones where it is steep, middle ones in
// the gaps, small ones that are drawn only near by. By squares, so that what is not in the picture costs nothing.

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
    private _material: PhysicalMaterial
    private _shapes: BufferGeometry[]
    private _squares: {x: number, z: number, y: number, mesh: InstancedMesh, seen: number}[] = []

    constructor() {
        this.root.name = 'Crags'
        this._material = new PhysicalMaterial({vertexColors: true, roughness: 0.92})
        this._material.name = 'Mountain rock'
        this._material.userData.disposeOnIdle = false
        dressMaterial(this._material as unknown as IMaterial, {kind: KIND.rock, shore: 0})
        this._shapes = [...Array.from({length: SHAPES}, (_, k) => block(17 + k * 13)), ...Array.from({length: 2}, (_, k) => block(301 + k * 11, true))]
    }
    set(all: Crag[], colours: [string, string]) {
        for (const {mesh} of this._squares) { mesh.removeFromParent(); mesh.dispose() }
        const by = new Map<string, Crag[]>(), m = new Matrix4(), q = new Quaternion(), tip = new Quaternion(), UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), at = new Vector3(), size = new Vector3(), tint = new Color(), a = new Color(colours[0]), b = new Color(colours[1])
        all.forEach((c, n) => { const shape = c.sort > 1 ? SHAPES + n % 2 : n % SHAPES, key = [Math.floor(c.x / SQUARE), Math.floor(c.z / SQUARE), c.sort, shape].join(), l = by.get(key); if (l) l.push(c); else by.set(key, [c]) })
        this._squares = [...by].map(([key, l]) => {
            const [i, j, sort, shape] = key.split(',').map(Number), mesh = new InstancedMesh(this._shapes[shape], this._material, l.length)
            l.forEach((c, n) => {
                q.setFromAxisAngle(UP, c.turn).multiply(tip.setFromAxisAngle(X, c.tip))
                mesh.setMatrixAt(n, m.compose(at.set(c.x, c.y, c.z), q, size.set(c.size * (0.95 + 0.4 * c.tone), c.size * (0.8 + 0.5 * (c.tone * 7 % 1)), c.size)))
                mesh.setColorAt(n, tint.copy(a).lerp(b, c.tone))
            })
            mesh.name = 'Crag'
            mesh.castShadow = mesh.receiveShadow = true
            Object.assign(mesh.userData, {__keepShadowDef: true, userSelectable: false})
            mesh.computeBoundingSphere()
            return {x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE, y: l[0].y, mesh, seen: SIZES[sort].seen}
        })
    }
    /** the small ones only near by; whether that changed */
    update(camera: Camera): boolean {
        const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld)
        const seen = sight(camera)
        let changed = false
        for (const s of this._squares) { const on = Math.hypot(eye.x - s.x, eye.y - s.y, eye.z - s.z) - SQUARE * 0.7 < s.seen && seen(s.x, s.y, s.z, SQUARE * 0.71 + 14); if (on !== !!s.mesh.parent) { shownIn(this.root, s.mesh, on); changed = true } }
        return changed
    }
    get triangles() { return this._squares.reduce((n, {mesh}) => n + (mesh.parent ? mesh.count * mesh.geometry.attributes.position.count / 3 : 0), 0) }
}
