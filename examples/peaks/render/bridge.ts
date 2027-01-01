import {BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, InstancedMesh, Matrix4, Quaternion, ThreeViewer, Vector3} from 'threepipe'
import {Batch, palette, rgb} from '../vehicle/geo.js'
import type {Sim} from '../physics/sim.js'

const WOOD = '#8a5a30', ROPE = '#c7a46c', POST = '#6b4526'
const HALF_WIDTH = 1.8

/** Colours a geometry per vertex: a base colour with darker streaks across x (wood grain), a little noise. */
function grain(g: BufferGeometry, base: string, seed: number) {
    const [r, gg, b] = rgb(base)
    const p = g.attributes.position, n = p.count
    const c = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
        const z = p.getZ(i), x = p.getX(i)
        const k = 0.82 + 0.18 * Math.sin(z * 7.3 + seed + Math.sin(x * 13) * 0.6) * Math.sin(z * 2.1 + seed * 3)
        c.set([r * k, gg * k, b * k], i * 3)
    }
    g.setAttribute('color', new BufferAttribute(c, 3))
    return g
}

/**
 * Plank bridges (physics/bridge.ts) in 3D: each plank one instance of a deck plank with two rope stringers, a hanger
 * at its start and a stretch of hand rope on each side, so the rails sway with the deck; a stout post at each corner
 * of each bridge. Two draws per pass, and none while no bridge is near.
 */
export class BridgeView {
    private _planks: InstancedMesh
    private _posts: InstancedMesh
    private _m = new Matrix4()
    private _q = new Quaternion()
    private _p = new Vector3()
    private _s = new Vector3()
    private _z = new Vector3(0, 0, 1)
    private _c = new Color()
    private _pose = {x: 0, y: 0, angle: 0}

    constructor(readonly viewer: ThreeViewer) {
        const pal = palette()
        const rope = {mat: pal.matte, color: ROPE}
        // one plank, 1 m along x, its centre at the origin (the physics plank's centre line); scaled to each plank's length
        const b = new Batch()
        b.add(grain(new BoxGeometry(0.93, 0.14, 2 * HALF_WIDTH, 2, 1, 10), WOOD, 1.7), pal.matte)
        for (const zs of [-1, 1]) {
            const z = zs * (HALF_WIDTH - 0.18)
            b.add(new CylinderGeometry(0.028, 0.028, 1.0, 6), rope, [0, 0.085, z], [0, 0, Math.PI / 2])
            const zr = zs * (HALF_WIDTH + 0.02)
            b.add(new CylinderGeometry(0.022, 0.022, 0.92, 5), rope, [-0.5, 0.48, zr])
            b.add(new CylinderGeometry(0.032, 0.032, 1.02, 6), rope, [0, 0.94, zr], [0, 0, Math.PI / 2])
        }
        this._planks = this._instanced(b, pal.matte, 160, 'Bridge planks')
        const pb = new Batch()
        pb.add(grain(new CylinderGeometry(0.11, 0.13, 1.7, 10), POST, 4.1), pal.matte, [0, 0.85, 0])
        pb.add(new CylinderGeometry(0.135, 0.135, 0.12, 10), rope, [0, 1.12, 0])
        pb.add(new CylinderGeometry(0.135, 0.135, 0.1, 10), rope, [0, 0.5, 0])
        this._posts = this._instanced(pb, pal.matte, 32, 'Bridge posts')
    }

    private _instanced(b: Batch, mat: any, n: number, name: string) {
        const g = b.geometries().get(mat)!
        const mesh = new InstancedMesh(g, mat, n)
        mesh.count = 0
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
        mesh.visible = false
        mesh.name = name
        mesh.setColorAt(0, new Color())
        this.viewer.scene.addObject(mesh as any)
        return mesh
    }

    /** Places the planks of the bridges near the camera from the sim's interpolated poses. */
    update(sim: Sim, camX: number) {
        let n = 0, np = 0
        for (const br of sim.bridges) {
            if (br.x1 < camX - 40 || br.x0 > camX + 50) continue
            for (let i = 0; i < br.planks.length && n < this._planks.instanceMatrix.count; i++) {
                const ps = sim.pose(br.planks[i], this._pose)
                this._q.setFromAxisAngle(this._z, ps.angle)
                this._p.set(ps.x, ps.y, 0)
                this._s.set(br.lengths[i], 1, 1)
                this._planks.setMatrixAt(n, this._m.compose(this._p, this._q, this._s))
                // a little variation in the wood, fixed per plank
                const h = Math.sin(i * 12.9898 + br.x0 * 78.233) * 43758.5453
                this._planks.setColorAt(n, this._c.setScalar(0.85 + 0.25 * (h - Math.floor(h))))
                n++
            }
            this._q.identity()
            this._s.set(1, 1, 1)
            for (const [x, y] of [[br.x0, br.y0], [br.x1, br.y1]]) for (const zs of [-1, 1]) {
                if (np >= this._posts.instanceMatrix.count) break
                this._p.set(x, y - 0.35, zs * (HALF_WIDTH + 0.05))
                this._posts.setMatrixAt(np, this._m.compose(this._p, this._q, this._s))
                this._posts.setColorAt(np++, this._c.setScalar(1))
            }
        }
        for (const [mesh, k] of [[this._planks, n], [this._posts, np]] as const) {
            mesh.count = k
            mesh.visible = k > 0
            if (k) {
                mesh.instanceMatrix.needsUpdate = true
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
            }
        }
    }

    clear() {
        this._planks.count = this._posts.count = 0
        this._planks.visible = this._posts.visible = false
    }
}
