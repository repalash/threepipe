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
 */
export function createEyeTissueGeometry(radius: number, nose: 1 | -1, segments = 48) {
    const unit = radius / 11.6, position: number[] = [], color: number[] = [], index: number[] = []
    const cap = (center: number[], size: number[], rough: number) => {
        const first = position.length / 3
        const add = (a: number, b: number) => {
            const r = 1 + rough * Math.sin(3 * b + 5 * a) * Math.sin(4 * a)
            const p = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]
            const at = p.map((v, k) => center[k] + v * r * size[k])
            position.push(...at.map(v => v * unit))
            // pink at the nose, like the white of the eye on the other side, dark where it goes under the lids
            const white = center[0] ? 0 : MathUtils.smoothstep(-at[0] * nose, -9, 6), light = 1 - 0.75 * MathUtils.smoothstep(Math.sin(a), 0.75, 1)
            color.push(...[0.26, 0.085, 0.07].map((v, k) => light * MathUtils.lerp(v, [0.2, 0.135, 0.115][k], white)))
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
    cap([13 * nose, -1.3, 5.2], [2.9, 1.5, 2.2], 0.06)
    const g = new BufferGeometry2()
    g.setAttribute('position', new Float32BufferAttribute(position, 3))
    g.setAttribute('color', new Float32BufferAttribute(color, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
}
