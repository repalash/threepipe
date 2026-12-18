/** storage-sphere: a spherical pressure tank on legs, 12.4 m (1000 m³), a stair tower and a top platform (farm-set.spec.md 1.8; farm/sphere.mjs). */
import {MM, IN} from '../lib.mjs'
import {buildSphere, D, CLEAR} from '../farm/sphere.mjs'

export const meta = {id: 'storage-sphere', label: 'Storage sphere (12.4 m, on legs)', colors: {}, originPart: 'shell'}

export function build(b) {
    const g = buildSphere(b)
    b.landmark('the shell 12.4 m', 'shell', 'size', 'y', D, 1 * MM)
    b.landmark('its bottom 2.0 m over the grade', 'shell', 'min', 'y', CLEAR, 1 * MM)
    b.landmark('a leg reaches the equator', 'leg-0', 'max', 'y', CLEAR + D / 2)
    b.landmark(`stair risers ${(g.rise / MM).toFixed(0)} mm, runs 250 (${(Math.atan2(g.rise, g.run) * 180 / Math.PI).toFixed(0)}°, 30 to 50°)`, 'landing-7', 'max', 'y', g.H)
    b.budget([12000, 5000, 2000][b.lod])
    return b
}
