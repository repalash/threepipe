import {BufferAttribute, BufferGeometry2, Float32BufferAttribute, MathUtils, Vector3} from 'threepipe'

/**
 * Measures of a grown-up human eye, in mm. The sclera is a sphere, the cornea an ellipsoid in front of it, joined softly
 * at the limbus. The shape and its numbers are from "nobody" by Ediz Ege Mercan (MIT, see NOTICE).
 */
export const EYE = {
    /** Radius of the sclera */
    radius: 11.6,
    /** Radius of curvature at the tip of the cornea */
    corneaRadius: 7.8,
    /** Asphericity of the cornea */
    corneaQ: -0.2,
    /** From the middle of the sclera to the tip of the cornea */
    tip: 12.6,
    irisRadius: 5.9,
    /** From the tip of the cornea to the edge of the pupil */
    irisDepth: 3.1,
    /** Refractive index of the cornea and the water behind it */
    ior: 1.336,
} as const

/** Distance (mm) from the surface of the eye, negative inside. The normal goes to `normal`. The eye looks along +z. */
export function eyeDistance(p: Vector3, normal?: Vector3) {
    const {radius: R, corneaRadius: K, corneaQ: Q, tip} = EYE
    const b = p.length(), a = b - R, s = tip - p.z
    const c = (p.x * p.x + p.y * p.y + (1 + Q) * s * s - 2 * K * s) / (2 * K)
    const h = Math.min(1, Math.max(0, 0.5 + 0.5 * (a - c) / 0.25))
    if (normal) {
        normal.set(p.x / b * (1 - h) + p.x / K * h, p.y / b * (1 - h) + p.y / K * h, p.z / b * (1 - h) + (K - (1 + Q) * s) / K * h).normalize()
    }
    return a * (1 - h) + c * h - 0.25 * h * (1 - h)
}

/** The eyeball. `radius`: of the sclera, in the unit of the scene. The eye looks along +z. */
export function createEyeGeometry(radius: number, segments = 96) {
    const rings = segments, scale = radius / EYE.radius, position = [], normals = [], uvs = [], index = []
    const p = new Vector3(), n = new Vector3(), d = new Vector3()
    for (let i = 0; i <= rings; i++) {
        // closer rings in front, on the cornea
        const t = i / rings, angle = Math.PI * (0.45 * t + 0.55 * t * t)
        for (let j = 0; j <= segments; j++) {
            const phi = j / segments * 2 * Math.PI
            d.set(Math.sin(angle) * Math.cos(phi), Math.sin(angle) * Math.sin(phi), Math.cos(angle))
            let r = EYE.tip
            for (let k = 0; k < 12; k++) {
                p.copy(d).multiplyScalar(r)
                const e = eyeDistance(p, n)
                r -= e / Math.max(0.3, n.dot(d))
            }
            p.copy(d).multiplyScalar(r)
            eyeDistance(p, n)
            position.push(p.x * scale, p.y * scale, p.z * scale)
            normals.push(n.x, n.y, n.z)
            uvs.push(j / segments, 1 - angle / Math.PI)
            if (i < rings && j < segments) {
                const a = i * (segments + 1) + j, b = a + segments + 1
                index.push(a, b, b + 1, a, b + 1, a + 1)
            }
        }
    }
    const g = new BufferGeometry2()
    g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
    g.setIndex(index)
    return g
}

/**
 * What is seen between the lids beside the eyeball: the wet skin behind them, and the small pink bump at the nose. The front
 * of a flat ellipsoid that is wider than the ball. It does not turn with the eye.
 * @param nose where the nose is: -1 or 1, along x
 * @param corner where the corner of this head is, from {@link eyeCorner}: then the tissue fills it
 */
export function createEyeTissueGeometry(radius: number, nose: 1 | -1, segments = 48, corner?: number[]) {
    const unit = radius / 11.6, position: number[] = [], color: number[] = [], index: number[] = []
    const cap = (center: number[], size: number[], rough: number) => {
        const first = position.length / 3
        const add = (a: number, b: number) => {
            const r = 1 + rough * Math.sin(4 * a) * (Math.sin(3 * b + 5 * a) + 0.8 * Math.sin(7 * b - 9 * a + 1) * Math.sin(5 * b + 8 * a))
            const p = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]
            const at = p.map((v, k) => center[k] + v * r * size[k])
            position.push(...at.map(v => v * unit))
            // like the white of the eye where it leaves the ball, then pink, and red in the corner at the nose
            const to = at[0] * nose, red = MathUtils.smoothstep(Math.abs(at[0]), 9.5, to > 0 ? 13 : 14.5), light = 0.9 - 0.55 * MathUtils.smoothstep(Math.abs(at[0]), 10, 14) - 0.3 * Math.min(1, Math.abs(at[1]) / 3)
            color.push(...(center[0] ? [0.42, 0.17, 0.15] : [0.42, 0.22, 0.165].map((v, k) => light * MathUtils.lerp(v, [0.34, 0.125, 0.1][k], red))))
        }
        add(0, 0)
        for (let i = 1; i <= segments; i++) for (let j = 0; j < segments; j++) add(0.5 * Math.PI * i / segments, 2 * Math.PI * j / segments)
        for (let j = 0; j < segments; j++) {
            const next = (j + 1) % segments
            index.push(first, first + 1 + j, first + 1 + next)
            for (let i = 1; i < segments; i++) {
                const a = first + 1 + (i - 1) * segments, b = a + segments
                index.push(a + j, b + j, a + next, b + j, b + next, a + next)
            }
        }
    }
    cap([0, 0, 0], [14.8, 7.5, 8.2], 0)
    if (corner) {
        // a strip along the corner that bends down to its sides, with the small bump in its middle. Small waves make the light on it break
        const first = position.length / 3, across = 14, columns = corner.length / 3, long = 3 * (columns - 1)
        for (let i = 0; i <= long; i++) {
            const c = Math.min(columns - 2, Math.floor(i / 3)), f = i / 3 - c, x = 8.4 + i / 6, [y, z, more] = [0, 1, 2].map(k => MathUtils.lerp(corner[3 * c + k], corner[3 * c + 3 + k], f))
            for (let j = 0; j <= across; j++) {
                const v = 2 * j / across - 1, bump = Math.exp(-(((x - 12.6) / 1.5) ** 2)) * Math.max(0, 1 - 3 * v * v)
                const wave = 0.09 * Math.sin(2.1 * x + 3 * v) * Math.sin(5 * v + 1.3 * x) + 0.02 * Math.sin(5.3 * x - 7 * v + 1) * Math.sin(3.1 * x + 9 * v)
                position.push(...[x * nose, y + 3.1 * v, z - 1.1 * v * v + more * bump + (0.3 + more) * wave * MathUtils.smoothstep(x, 9.4, 11)].map(p => p * unit))
                const red = MathUtils.smoothstep(x, 9.2, 11.6), dark = 1 - 0.35 * MathUtils.smoothstep(x, 13.5, 16.5)
                color.push(...[0.42, 0.24, 0.185].map((p, k) => dark * MathUtils.lerp(p, [0.3, 0.085, 0.075][k], red)))
            }
        }
        for (let i = 0; i < long; i++) {
            for (let j = 0; j < across; j++) {
                const a = first + i * (across + 1) + j, b = a + across + 1
                index.push(...nose > 0 ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1])
            }
        }
    } else cap([12.7 * nose, -1.1, 4.3], [1.6, 1.2, 1.35], 0.03)
    const g = new BufferGeometry2()
    g.setAttribute('position', new Float32BufferAttribute(position, 3))
    g.setAttribute('color', new Float32BufferAttribute(color, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
}
