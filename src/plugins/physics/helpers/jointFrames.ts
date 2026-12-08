import {Quaternion, Vector3} from 'three'
import type {PhysicsJointComponent} from '../components/PhysicsJointComponent'
import type {Q4Like, V3Like} from '../types'

/** A joint frame in a body's frame. */
export interface PhysicsJointFrame {
    position: Vector3
    quaternion: Quaternion
}

/** A body's pose for {@link physicsJointFrames} (its simulated pose: its object is drawn behind it). */
export interface PhysicsBodyPose {
    position: V3Like
    quaternion: Q4Like
}

/**
 * A joint's frames in its two bodies' frames: frame A from the component; frame B from the component, or with
 * `autoFrameB` where frame A is now in body B's frame (null: the world), computed once and kept in `state.frameB` (so a
 * rebuilt joint keeps it). Use the bodies' simulated poses, not their objects' (drawn between the last two steps).
 */
export function physicsJointFrames(c: PhysicsJointComponent, state: {frameB: PhysicsJointFrame | null}, poseA: PhysicsBodyPose, poseB: PhysicsBodyPose | null) {
    const fa = c.frameAPosition, fr = c.frameARotation
    const frameA: PhysicsJointFrame = {position: new Vector3(fa[0] ?? 0, fa[1] ?? 0, fa[2] ?? 0), quaternion: new Quaternion(fr[0] ?? 0, fr[1] ?? 0, fr[2] ?? 0, fr[3] ?? 1).normalize()}
    let frameB: PhysicsJointFrame
    if (c.autoFrameB) {
        if (!state.frameB) {
            const qa = new Quaternion(poseA.quaternion.x, poseA.quaternion.y, poseA.quaternion.z, poseA.quaternion.w)
            const worldPos = frameA.position.clone().applyQuaternion(qa).add(poseA.position as Vector3)
            const worldRot = qa.multiply(frameA.quaternion)
            const pb = poseB ?? {position: {x: 0, y: 0, z: 0}, quaternion: {x: 0, y: 0, z: 0, w: 1}}
            const inv = new Quaternion(pb.quaternion.x, pb.quaternion.y, pb.quaternion.z, pb.quaternion.w).invert()
            state.frameB = {position: worldPos.sub(pb.position as Vector3).applyQuaternion(inv), quaternion: inv.multiply(worldRot)}
        }
        frameB = state.frameB
    } else {
        const fb = c.frameBPosition, fbr = c.frameBRotation
        frameB = {position: new Vector3(fb[0] ?? 0, fb[1] ?? 0, fb[2] ?? 0), quaternion: new Quaternion(fbr[0] ?? 0, fbr[1] ?? 0, fbr[2] ?? 0, fbr[3] ?? 1).normalize()}
    }
    return {frameA, frameB}
}

/**
 * Whether a joint names a target that is not there now: it is then no joint at all (not a joint to the world, whose
 * frame B would be the old target's) until the target is back. A name that never matched is warned about once.
 * @param state - the joint's record: `resolved` is set once its target was found
 */
export function physicsJointTargetMissing(c: PhysicsJointComponent, state: {resolved: boolean}, target: unknown, warnOnce: (key: string, message: string, ...args: unknown[]) => void, pluginName: string) {
    if (!c.namesTarget) return false
    if (target) {
        state.resolved = true
        return false
    }
    if (!state.resolved) warnOnce('jointTarget:' + c.uuid + ':' + c.target, `${pluginName}: the joint's target "${c.target || c.targetObject?.name || ''}" is not in the scene; the joint waits for it`, c.object)
    return true
}
