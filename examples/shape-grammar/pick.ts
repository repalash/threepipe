import {BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, Quaternion, Vector3} from 'threepipe'
import type {Node} from './blocks.js'
import type {Pose} from './motion.js'

// A piece one clicks: which it is, and the boxes it came from, the smallest first.

const p = new Vector3(), d = new Vector3(), q = new Quaternion()
/** How far along a ray a turned box is hit; Infinity: it is not */
export function hit(from: Vector3, way: Vector3, o: Pose): number {
    q.copy(o.q).invert()
    p.copy(from).sub(o.p).applyQuaternion(q)
    d.copy(way).applyQuaternion(q)
    let near = 0, far = Infinity
    for (const k of ['x', 'y', 'z'] as const) {
        const half = o.s[k] / 2
        if (Math.abs(d[k]) < 1e-9) { if (Math.abs(p[k]) > half) return Infinity; continue }
        const a = (-half - p[k]) / d[k], b = (half - p[k]) / d[k]
        near = Math.max(near, Math.min(a, b))
        far = Math.min(far, Math.max(a, b))
    }
    return near <= far ? near : Infinity
}

/** The rules a piece came from, the last one first, each with the box it was given */
export function lineage(n: Node): {rule: string, branch: number, node: Node}[] {
    const out: {rule: string, branch: number, node: Node}[] = []
    for (let o: Node | null = n; o; o = o.up) for (const u of o.uses) out.push({...u, node: o})
    return out
}

const m = new Matrix4(), at = new Vector3(), size = new Vector3(), plain = new Quaternion()
/** The edges of a box, over everything */
export class Outline extends Object3D {
    private _mesh: InstancedMesh

    constructor() {
        super()
        const material = new MeshBasicMaterial({color: new Color('#ffcf70'), depthTest: false, transparent: true})
        material.toneMapped = false
        this._mesh = new InstancedMesh(new BoxGeometry(), material, 12)
        this._mesh.frustumCulled = false
        this._mesh.renderOrder = 10
        this.add(this._mesh)
        this.visible = false
    }

    /** `thick`: of a line, in metres */
    show(o: Pose | null, thick = 0.05) {
        this.visible = !!o
        if (!o) return
        this.position.copy(o.p)
        this.quaternion.copy(o.q)
        let k = 0
        for (const [a, b, c] of [['x', 'y', 'z'], ['x', 'z', 'y'], ['y', 'z', 'x']] as const) for (const u of [-1, 1]) for (const v of [-1, 1]) {
            at.set(0, 0, 0)
            at[a] = u * o.s[a] / 2
            at[b] = v * o.s[b] / 2
            size.setScalar(thick)
            size[c] = o.s[c] + thick
            this._mesh.setMatrixAt(k++, m.compose(at, plain, size))
        }
        this._mesh.instanceMatrix.needsUpdate = true
    }
}
