import {Matrix4, Object3D, Quaternion, Vector3} from 'three'
import type {Q4Like, V3Like} from '../types'

const _m = new Matrix4(), _inv = new Matrix4(), _p = new Vector3(), _q = new Quaternion(), _s = new Vector3()

/**
 * Moves an object to a world pose (its parent's transform taken out), keeping its scale, and writes its matrices. For
 * code that places a body's object: a teleport, a kinematic target.
 */
export function setObjectWorldPose(object: Object3D, position: V3Like, quaternion?: Q4Like) {
    object.updateWorldMatrix(true, false)
    object.matrixWorld.decompose(_p, _q, _s)
    _p.set(position.x, position.y, position.z)
    if (quaternion) _q.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
    _m.compose(_p, _q, _s)
    if (object.parent) {
        object.parent.updateWorldMatrix(true, false)
        _m.premultiply(_inv.copy(object.parent.matrixWorld).invert())
    }
    _m.decompose(object.position, object.quaternion, object.scale)
    object.updateMatrix()
    object.updateMatrixWorld(true)
}
