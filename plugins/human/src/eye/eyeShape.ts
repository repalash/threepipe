import {BufferAttribute, BufferGeometry2, Vector3} from 'threepipe'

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
