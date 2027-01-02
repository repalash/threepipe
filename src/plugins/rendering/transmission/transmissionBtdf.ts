import {Vector3} from 'three'

// The mirror of transmissionBtdf.glsl, for the tests (the sampling and the density must agree). Same conventions:
// directions point away from the surface, v on n's side, eta = index on v's side / index on l's side (GLSL refract).

/** GGX normal distribution D(h) for the alpha `a` */
export function transmissionGgxD(NoH: number, a: number): number {
    const a2 = a * a
    const d = NoH * NoH * (a2 - 1) + 1
    return a2 / (Math.PI * d * d)
}

/** Smith masking G1 of the GGX distribution */
export function transmissionGgxG1(NoX: number, a: number): number {
    const c2 = Math.max(NoX * NoX, 1e-8)
    return 2 / (1 + Math.sqrt(1 + a * a * (1 / c2 - 1)))
}

function tangentFrame(n: Vector3, v: Vector3): [Vector3, Vector3] {
    const t = v.clone().addScaledVector(n, -n.dot(v))
    if (t.lengthSq() < 1e-10) t.crossVectors(Math.abs(n.z) < 0.999 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0), n)
    t.normalize()
    return [t, new Vector3().crossVectors(n, t)]
}

/**
 * A visible GGX normal for `v` (spherical caps, Dupuy and Benyoub 2023); `bias` maps the second number to [bias, 1]
 * as the shader does (0 for the exact distribution).
 */
export function transmissionSampleVndf(v: Vector3, n: Vector3, a: number, u: [number, number], bias = 0): Vector3 {
    const [tx, ty] = tangentFrame(n, v)
    const vh = new Vector3(a * v.dot(tx), a * v.dot(ty), v.dot(n)).normalize()
    const phi = 2 * Math.PI * u[0]
    const k = 1 - (1 - bias) * u[1]
    const z = -vh.z + (1 + vh.z) * k
    const s = Math.sqrt(Math.min(1, Math.max(0, 1 - z * z)))
    const h = new Vector3(s * Math.cos(phi), s * Math.sin(phi), z).add(vh)
    const hl = new Vector3(a * h.x, a * h.y, Math.max(0, h.z)).normalize()
    return tx.clone().multiplyScalar(hl.x).addScaledVector(ty, hl.y).addScaledVector(n, hl.z)
}

/** GLSL refract(i, n, eta); undefined beyond the critical angle */
export function transmissionRefract(i: Vector3, n: Vector3, eta: number): Vector3 | undefined {
    const c = n.dot(i)
    const k = 1 - eta * eta * (1 - c * c)
    if (k < 0) return undefined
    return i.clone().multiplyScalar(eta).addScaledVector(n, -(eta * c + Math.sqrt(k)))
}

/** The density per solid angle of the refracted direction `l` (see transmissionBtdf.glsl) */
export function transmissionRefractionPdf(v: Vector3, n: Vector3, l: Vector3, a: number, eta: number): number {
    const NoV = n.dot(v)
    if (NoV <= 0 || n.dot(l) >= 0) return 0
    const h = v.clone().multiplyScalar(eta).add(l).negate()
    if (h.lengthSq() < 1e-12) return 0
    h.normalize()
    if (h.dot(n) < 0) h.negate()
    const VoH = v.dot(h), LoH = l.dot(h)
    if (VoH <= 0 || LoH >= 0) return 0
    const pdfH = transmissionGgxG1(NoV, a) * VoH * transmissionGgxD(Math.max(n.dot(h), 1e-8), a) / NoV
    const denom = eta * VoH + LoH
    return pdfH * Math.abs(LoH) / Math.max(denom * denom, 1e-12)
}

/** EEVEE's perceived roughness of a refraction */
export function transmissionPerceivedRoughness(roughness: number, ior: number): number {
    return roughness * Math.sqrt(ior > 1 ? 1 - 1 / ior : Math.min(1, Math.max(0, 1 - ior)) * 0.64)
}
