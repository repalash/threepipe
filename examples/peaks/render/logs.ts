import {BufferAttribute, BufferGeometry, Vector3} from 'threepipe'
import {Noise2, smoothstep} from '../kit/noise.js'
import type {Log} from '../track/profile.js'

const n = new Noise2(33)
/** Half the height of a log for its half width: worn flat on top, where the wheels run. */
const FLAT = 0.78

/** A point on a log's bark and its normal: x along the track, a the angle from the top (radians, + toward the camera). */
export function logPoint(log: Log, x: number, a: number) {
    const s = log.slope(x), l = Math.hypot(1, s), up = new Vector3(-s / l, 1 / l, 0), r = logRadius(log, x)
    const c = Math.cos(a), sn = Math.sin(a)
    // a superellipse: flat across the top, round at the sides
    const h = Math.sign(c) * Math.abs(c) ** 0.55 * r * FLAT, z = sn * r
    const p = new Vector3(x, log.y(x), 0).addScaledVector(up, h - r * FLAT)
    p.z += z
    const nn = up.clone().multiplyScalar(c * 1.1).add(new Vector3(0, 0, sn)).normalize()
    return {p, n: nn}
}

/** Its half width at x: swelling and thinning a little, thicker at the foot. */
export function logRadius(log: Log, x: number) {
    const t = (x - log.x0) / (log.x1 - log.x0)
    return log.spec.r * (1.12 - 0.2 * t + 0.07 * n.fbm(x * 0.3, log.x0, 2))
}

/** A fallen trunk along its curve: ridged bark, worn smooth on top; a ramp ends in splinters. uv in metres / tile. */
export function logGeometry(log: Log, tile = 2.2) {
    const sides = 44, len = log.x1 - log.x0, seg = Math.ceil(len / 0.16)
    const pos: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = []
    const ring = (x: number, k: number, v: number, wood: number, spike: (a: number) => number) => {
        for (let j = 0; j <= sides; j++) {
            const a = (j % sides) / sides * Math.PI * 2 - Math.PI, {p, n: nn} = logPoint(log, x, a)
            const top = smoothstep(0.75, 0.3, Math.abs(a))
            // long ridges of bark, none on the worn top; the surface stays at or under the wheels' line there
            const ridge = (0.15 * n.ridged(Math.cos(a) * 3.6 + log.x0, Math.sin(a) * 3.6 + x * 0.16, 3) + 0.08 * n.fbm(Math.cos(a) * 7 + 3, Math.sin(a) * 7 + x * 0.7, 3)) * (1 - 0.8 * top) * (1 - wood)
            const axis = new Vector3(x, log.y(x), 0)
            axis.y -= logRadius(log, x) * FLAT
            p.addScaledVector(nn, ridge - 0.02 * top).lerp(axis, 1 - k)
            const e = spike(a), s = log.slope(x), l = Math.hypot(1, s)
            pos.push(p.x + e / l, p.y + e * s / l, p.z)
            uv.push((j / sides) * Math.round(log.spec.r * 2 * Math.PI / tile), v / tile)
            // dark in the furrows and under the belly
            const shade = (0.55 + 3.2 * Math.max(0, ridge)) * (1 - 0.15 * top) * (1 - 0.35 * smoothstep(1.9, 2.9, Math.abs(a)))
            col.push(shade + wood * 1.5, shade + wood * 1.15, shade + wood * 0.75)
        }
    }
    const zero = () => 0
    for (let i = 0; i <= seg; i++) {
        const t = i / seg, x = log.x0 + len * t
        // the last half metre breaks off along the grain
        const broken = log.spec.ramp ? smoothstep(0.93, 1, t) : 0
        ring(x, 1, len * t, 0, broken ? a => broken * splinter(a) : zero)
    }
    if (log.spec.ramp) for (const [k, back, w] of [[0.86, -0.12, 0.8], [0.62, -0.55, 0.9], [0.3, -0.9, 0.6], [0, -1, 0.4]]) ring(log.x1, k, len - back, w, a => splinter(a * 1.3 + 1) * k + back)
    else ring(log.x1, 0, len, 0.6, zero)
    const rings = pos.length / 3 / (sides + 1)
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < sides; j++) {
        const q = i * (sides + 1) + j
        index.push(q, q + sides + 1, q + 1, q + 1, q + sides + 1, q + sides + 2)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
}

/** How far a splinter sticks out at an angle, metres. */
function splinter(a: number) {
    const s = n.ridged(Math.cos(a) * 5.1 + 9, Math.sin(a) * 5.1, 2), f = Math.abs(n.noise(a * 9, 4))
    return 0.15 + 0.75 * Math.max(0, s) * (0.5 + 0.5 * Math.cos(a)) + 0.5 * f
}
