import {BatchedMesh, type BufferGeometry, type Material, Matrix4, Object3D} from 'threepipe'
import {shadowOf} from '../things/life.js'

// Many small things that move each by itself, drawn as one for each material: the garden of a home while it is pulled (live-home.ts). Each shape
// is laid into one long list the first time it is needed; where each thing is, is one matrix.

export interface BunchPart {geometry: BufferGeometry, material: Material}
/** room for so many things, and so many corners at first */
const MOST = 320, CORNERS = 90000
class One {
    mesh!: BatchedMesh
    private _shapes = new Map<BufferGeometry, number>()
    /** places that are free again, by their shape, and how many were ever given out */
    private _free = new Map<number, number[]>()
    private _given = 0
    private _room = 0
    private _used = 0
    constructor(private _root: Object3D, private _material: Material, least: number) { this._make(Math.max(CORNERS, least)) }
    private _make(room: number) {
        this.mesh?.removeFromParent()
        this.mesh?.dispose()
        this._shapes.clear()
        this._free.clear()
        this._used = this._given = 0
        const m = this.mesh = new BatchedMesh(MOST, this._room = room, 0, this._material)
        m.name = 'Garden'
        m.sortObjects = m.perObjectFrustumCulled = m.frustumCulled = false
        m.castShadow = m.receiveShadow = true
        Object.assign(m.userData, {__keepShadowDef: true, userSelectable: false})
        const shadow = shadowOf(this._material)
        if (shadow) m.customDepthMaterial = shadow
        this._root.add(m)
    }
    /** its number; null: the list was full and is begun anew, all others have to come again */
    add(g: BufferGeometry): number | null {
        let s = this._shapes.get(g)
        if (s === undefined) {
            const n = g.attributes.position.count
            if (this._used + n > this._room) { this._make(Math.max(this._room * 2, n * 2)); return null }
            this._shapes.set(g, s = this.mesh.addGeometry(g))
            this._used += n
        }
        const was = this._free.get(s)?.pop()
        if (was !== undefined) { this.mesh.setVisibleAt(was, true); return was }
        if (this._given >= MOST) { this._make(this._room); return null }
        this._given++
        return this.mesh.addInstance(s)
    }
    take(id: number, g: BufferGeometry) { this.mesh.setVisibleAt(id, false); const s = this._shapes.get(g)!, l = this._free.get(s); if (l) l.push(id); else this._free.set(s, [id]) }
}
export class Bunch {
    readonly root = new Object3D()
    private _of = new Map<Material, One>()
    private _all = new Map<string, {parts: BunchPart[], ids: number[], at: Matrix4}>()
    /** it is there, or there now */
    set(id: string, parts: BunchPart[], at: Matrix4) {
        const was = this._all.get(id)
        if (was && was.parts === parts) {
            if (was.at.equals(at)) return
            was.at.copy(at)
            parts.forEach((p, k) => this._of.get(p.material)!.mesh.setMatrixAt(was.ids[k], at))
            return
        }
        if (was) this.take(id)
        const one = {parts, ids: [] as number[], at: at.clone()}
        this._all.set(id, one)
        for (const p of parts) this._add(one, p)
    }
    private _add(one: {parts: BunchPart[], ids: number[], at: Matrix4}, p: BunchPart) {
        let o = this._of.get(p.material)
        if (!o) this._of.set(p.material, o = new One(this.root, p.material, p.geometry.attributes.position.count))
        const lay = (a: typeof one, k: number) => { const n = o.add(a.parts[k].geometry); if (n === null) return false; a.ids[k] = n; o.mesh.setMatrixAt(n, a.at); return true }
        if (lay(one, one.parts.indexOf(p))) return
        // (it was full and is begun anew: all that are there, this one among them)
        const all = [...this._all.values()].flatMap(a => a.parts.flatMap((q, k) => q.material === p.material ? [[a, k] as const] : []))
        for (let n = 0; n < all.length; n++) if (!lay(...all[n])) n = -1
    }
    take(id: string) { const a = this._all.get(id); if (!a) return; this._all.delete(id); a.parts.forEach((p, k) => this._of.get(p.material)!.take(a.ids[k], p.geometry)) }
    clear() { for (const k of [...this._all.keys()]) this.take(k) }
}
