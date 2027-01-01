import {type Camera, Frustum, Matrix4, type Object3D, Sphere, Vector3} from 'threepipe'

// What stands on the land in great numbers is drawn by squares. All that is in the scene is gone through several times for every
// picture, seen or not: so only the squares that are in the picture, or whose shadow may be, are in it.

/** in the scene, or not */
export const shownIn = (root: Object3D, o: Object3D, on: boolean) => { if (on === (o.parent === root)) return; if (on) root.add(o); else o.removeFromParent() }

const frustum = new Frustum(), all = new Matrix4(), ball = new Sphere(), at = new Vector3()
/** metres past the picture's edge from where a shadow may still fall into it */
const SHADOW = 26
/** whether a round of the land may be in this camera's picture: its middle, how far it reaches */
export function sight(camera: Camera, /** how far past the edge */ more = SHADOW): (x: number, y: number, z: number, r: number) => boolean {
    frustum.setFromProjectionMatrix(all.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    return (x, y, z, r) => frustum.intersectsSphere(ball.set(at.set(x, y, z), r + more))
}
