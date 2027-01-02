import {Euler, Quaternion, Vector3} from 'threepipe'
import type {Pose} from '../reference-fit/camera-fit.js'

export const scanFolder = 'https://files.threepipe.org/a/edb2c998a406a85a/'

// Approximate registered reference poses. See the README for the source
// photographs, COLMAP pose IDs and the independent alignment to mesh space.
function camera(f: number, qw: number, qx: number, qy: number, qz: number, x: number, y: number, z: number): Pose {
    const q = new Quaternion(qx, qy, qz, qw).normalize().invert()
    const position = new Vector3(-x, -y, -z).applyQuaternion(q).toArray()
    // COLMAP camera axes are right, down, forward. The mesh stays Z-up.
    const e = new Euler().setFromQuaternion(q.multiply(new Quaternion(1, 0, 0, 0)), 'YXZ')
    return {position, rotation: [e.x, e.y, e.z], fov: Math.atan(240 / f) * 360 / Math.PI}
}

export const photos = [
    {label: 'Photo · Windows', file: '1.jpg',
        pose: camera(438.44143, 0.6431865266, 0.7656868407, 0.0050732807, -0.0030026249, 2.8978305646, -4.4466241898, 26.1464666768)},
    {label: 'Photo · Roof corner', file: '334.jpg',
        pose: camera(436.61559, 0.2004151730, 0.9756778831, -0.0870599587, 0.0175211454, 0.0074227796, -19.5273953706, 14.8496472597)},
    {label: 'Photo · Entrance', file: '926.jpg',
        pose: camera(433.86958, 0.4369793210, 0.8974256241, -0.0526575824, 0.0300582975, -2.1360672959, -11.7833087284, 27.9781547794)},
]
