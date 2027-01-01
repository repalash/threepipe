import {BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, Quaternion, Vector3} from 'threepipe'
import {type Pose, poseOf} from './motion.js'

/** A line as it is drawn: a thin box that gets longer from one end: lime on the grass, chalk on stone, or a saw through a block */
export interface Mark {pose: Pose, along: 'x' | 'z', from: -1 | 1, start: number, time: number, color: Color, /** gone from this moment on (a cut, once the parts are loose) */ stop?: number}

export const LIME = new Color('#fffdf2'), CHALK = new Color('#5a5145'), SAW = new Color('#4b4237')

const m = new Matrix4(), p = new Vector3(), s = new Vector3(), way = new Vector3()

/** The marks of a step, all in one draw */
export class Marks extends Object3D {
    private _mesh: InstancedMesh
    all: Mark[] = []

    constructor(most = 1200) {
        super()
        const material = new MeshBasicMaterial({color: '#ffffff'})
        material.toneMapped = false
        this._mesh = new InstancedMesh(new BoxGeometry(), material, most)
        this._mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(most * 3), 3)
        this._mesh.frustumCulled = false
        this.add(this._mesh)
    }

    draw(t: number) {
        let k = 0
        for (const {pose, along, from, start, time, color, stop} of this.all) {
            const x = time ? Math.min(1, (t - start) / time) : 1
            if (x <= 0 || stop !== undefined && t >= stop || k >= this._mesh.instanceMatrix.count) continue
            // at an even pace, as a hand draws or a saw goes
            s.copy(pose.s)
            s[along] *= x
            p.copy(pose.p).addScaledVector(way.set(along === 'x' ? 1 : 0, 0, along === 'z' ? 1 : 0).applyQuaternion(pose.q), from * (pose.s[along] - s[along]) / 2)
            this._mesh.setMatrixAt(k, m.compose(p, pose.q, s))
            this._mesh.setColorAt(k++, color)
        }
        this._mesh.count = k
        this._mesh.instanceMatrix.needsUpdate = true
        this._mesh.instanceColor!.needsUpdate = true
    }
}

/** The four lines round a rectangle, drawn one after the other at a walking hand's pace; `y`: the ground it is drawn on */
export function round(o: Pose, y: number, wide: number, color: Color, start: number, pace: number): {marks: Mark[], end: number} {
    const q = new Quaternion().copy(o.q), {x, z} = o.s, marks: Mark[] = []
    let t = start
    const side = (dx: number, dz: number, long: number, along: 'x' | 'z', from: -1 | 1) => {
        const at = new Vector3(dx, 0, dz).applyQuaternion(q).add(o.p)
        at.y = y + 0.012
        marks.push({pose: poseOf(at, q, along === 'x' ? new Vector3(long + wide, 0.012, wide) : new Vector3(wide, 0.012, long + wide)), along, from, start: t, time: long / pace, color})
        t += long / pace
    }
    side(0, z / 2, x, 'x', -1)
    side(x / 2, 0, z, 'z', 1)
    side(0, -z / 2, x, 'x', 1)
    side(-x / 2, 0, z, 'z', -1)
    return {marks, end: t}
}
