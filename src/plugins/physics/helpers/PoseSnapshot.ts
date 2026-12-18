import {Object3D, Quaternion, Vector3} from 'three'
import type {IObject3D} from '../../../core'

interface SavedPose {
    position: Vector3
    quaternion: Quaternion
    scale: Vector3
}

/**
 * The objects' local poses saved when a play starts, restored when it stops (or on a reset), so the scene comes back to
 * where it was edited. An object is saved once (the first save wins until it is restored or deleted).
 */
export class PoseSnapshot {
    private readonly _poses = new Map<Object3D, SavedPose>()

    /** Saves the object's pose unless it is saved already. */
    save(object: Object3D) {
        if (this._poses.has(object)) return
        this._poses.set(object, {position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone()})
    }

    has(object: Object3D) { return this._poses.has(object) }
    get size() { return this._poses.size }

    /**
     * Puts the object back at its saved pose (writing `matrix` and `matrixWorld`) and tells it once with `setDirty`
     * (the transform UI, listeners). Returns whether it had one.
     * @param keep - keep the saved pose (a reset: the same play goes on), else forget it
     */
    restore(object: Object3D, keep = false, source = 'PoseSnapshot'): boolean {
        const p = this._poses.get(object)
        if (!p) return false
        if (!keep) this._poses.delete(object)
        object.position.copy(p.position)
        object.quaternion.copy(p.quaternion)
        object.scale.copy(p.scale)
        object.updateMatrix()
        object.updateMatrixWorld(true)
        ;(object as IObject3D).setDirty?.({change: 'transform', source})
        return true
    }

    /** Restores every saved object, in the order they were saved. */
    restoreAll(keep = false, source?: string) {
        for (const o of [...this._poses.keys()]) this.restore(o, keep, source)
    }

    delete(object: Object3D) { return this._poses.delete(object) }
    clear() { this._poses.clear() }
}
