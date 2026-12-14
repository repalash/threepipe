import {Vector2, Vector3} from 'three'

/**
 * Where a transmissive pixel looks through the glass (TransmissionPlugin.refractionModel):
 * - 'fixed': three.js as before: one refraction at the front surface, a step of `thickness` along it, the screen at
 *   the projection of that point (transmission_pars_fragment, getVolumeTransmissionRay).
 * - 'thin': no offset through the glass, the ray goes on in the view direction (windows, sheets).
 * - 'sphere': the glass is the sphere of diameter `thickness` tangent at the pixel; two refractions.
 * - 'slab': the glass is a slab of parallel faces `thickness` apart; the ray is shifted, not bent.
 * - 'backface': the real back surface of the object, from {@link TransmissionBackfacePass} (Wyman 2005); two
 *   refractions.
 * - 'traced': every glass surface the ray meets, ray traced in a BVH of the glass meshes (TransmissionGlassTracer):
 *   hollow glass, thick bottoms, liquids in glass, glass behind glass, total internal reflection.
 * - 'peeled': the same path through every glass surface, found in the depth-peeled layers of the glass on the screen
 *   ({@link TransmissionPeelPass}, depth peeling) instead of a BVH: skinned and morphed glass too,
 *   surfaces off the screen or behind more layers than peeled are missed.
 * Every model but 'fixed' then follows the exit ray to the opaque scene behind (G-buffer depth, transmissionTraceRay in transmissionRefraction.glsl).
 * The GLSL is transmissionRefraction.glsl; the functions here are the same maths, for the unit tests.
 */
export type TransmissionRefractionModel = 'fixed' | 'thin' | 'sphere' | 'slab' | 'backface' | 'traced' | 'peeled'

/**
 * The models, in the order of the TRANSMISSION_MODEL define (0 = 'fixed').
 */
export const TRANSMISSION_REFRACTION_MODELS: TransmissionRefractionModel[] = ['fixed', 'thin', 'sphere', 'slab', 'backface', 'traced', 'peeled']

/**
 * GLSL refract(I, N, eta): I and N normalized, eta the ratio of the indices (from / to); the zero vector on total
 * internal reflection.
 */
export function refractGlsl(i: Vector3, n: Vector3, eta: number): Vector3 {
    const d = n.dot(i)
    const k = 1 - eta * eta * (1 - d * d)
    if (k < 0) return new Vector3()
    return i.clone().multiplyScalar(eta).sub(n.clone().multiplyScalar(eta * d + Math.sqrt(k)))
}

export interface TransmissionExit {
    position: Vector3 // where the ray leaves the glass
    direction: Vector3 // the direction it leaves in
    inside: number // the length of the path inside the glass
    tir: boolean // total internal reflection at the exit (direction clamped, see transmissionRefractOut)
}

/**
 * The refraction at the exit, from inside (index `ior`) to the outside (1). `nIn` is the normal of the exit surface
 * facing into the glass. On total internal reflection the direction is the one of the critical angle, tangent to the
 * exit surface (Wyman 2005, 3.3: "disallows angles greater than the critical angle, and clamps them to it").
 */
export function transmissionRefractOut(t1: Vector3, nIn: Vector3, ior: number): {direction: Vector3, tir: boolean} {
    const t2 = refractGlsl(t1, nIn, ior)
    if (t2.lengthSq() > 0) return {direction: t2, tir: false}
    return {direction: t1.clone().sub(nIn.clone().multiplyScalar(t1.dot(nIn))).normalize(), tir: true}
}

/**
 * 'sphere': ported from Filament refractedRaySolidSphere (https://github.com/google/filament,
 * shaders/src/surface_light_indirect.fs:482-499, Copyright (C) 2015 The Android Open Source Project, Apache License
 * 2.0). The sphere of diameter `thickness` tangent at `position`: the chord along t1 is -dot(n, t1) * thickness, and
 * n1 = normalize(dot(n, t1) * t1 - n / 2) is the exit normal facing into the sphere (towards its centre,
 * position - n * thickness / 2). Unity HDRP and EEVEE Next model a thick object the same way.
 * `n` is the outward normal; `t1` = refract(-v, n, 1 / ior), `v` pointing from the surface to the camera.
 */
export function transmissionExitSphere(position: Vector3, n: Vector3, t1: Vector3, ior: number, thickness: number): TransmissionExit {
    const noR = n.dot(t1)
    const inside = thickness * -noR
    const n1 = t1.clone().multiplyScalar(noR).sub(n.clone().multiplyScalar(0.5)).normalize()
    const out = transmissionRefractOut(t1, n1, ior)
    return {position: position.clone().add(t1.clone().multiplyScalar(inside)), direction: out.direction, inside, tir: out.tir}
}

/**
 * 'slab': ported from Filament refractionSolidBox (surface_light_indirect.fs:512-525, Apache License 2.0). The far face
 * is parallel to the near one at `thickness`: the path is thickness / cos(theta_t), and the ray refracts out through
 * it, whose normal facing into the glass is `n`, so it leaves in the view direction (-v). `v` is not used: it is the
 * signature of the shader, which refracts the same way.
 */
export function transmissionExitSlab(position: Vector3, n: Vector3, _v: Vector3, t1: Vector3, ior: number, thickness: number): TransmissionExit {
    const inside = thickness / Math.max(-n.dot(t1), 0.001)
    const out = transmissionRefractOut(t1, n, ior)
    return {position: position.clone().add(t1.clone().multiplyScalar(inside)), direction: out.direction, inside, tir: out.tir}
}

/**
 * 'backface': the distance from the entry point to the exit point along t1, Chris Wyman 2005, "An Approximate
 * Image-Space Approach for Interactive Refraction", 3.1:
 *   d = (theta_t / theta_i) * dV + (1 - theta_t / theta_i) * dN
 * dV is the distance to the back face along the view ray (from the depth of the back faces at the pixel), dN the
 * distance along -N (Wyman: precomputed per vertex; here the material's thickness, KHR_materials_volume's "thickness of
 * the volume beneath the surface"). At normal incidence theta_t / theta_i tends to 1 / ior (Snell for small angles).
 */
export function wymanDistance(n: Vector3, v: Vector3, t1: Vector3, ior: number, dV: number, dN: number): number {
    return wymanRatio(n, v, t1, ior) * dV + (1 - wymanRatio(n, v, t1, ior)) * dN
}

export function wymanRatio(n: Vector3, v: Vector3, t1: Vector3, ior: number): number {
    const thetaI = Math.acos(Math.min(1, Math.max(0, n.dot(v))))
    const thetaT = Math.acos(Math.min(1, Math.max(0, -n.dot(t1))))
    return thetaI > 1e-3 ? thetaT / thetaI : 1 / ior
}

/**
 * Octahedral encoding of a unit vector (Cigolle et al. 2014, "A Survey of Efficient Representations for Independent
 * Unit Vectors", JCGT 3(2), listing 1), as TransmissionBackfacePass stores the normals of the back faces.
 */
export function octEncode(v: Vector3): Vector2 {
    const s = Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z)
    const p = new Vector2(v.x / s, v.y / s)
    if (v.z > 0) return p
    return new Vector2((1 - Math.abs(p.y)) * signNotZero(p.x), (1 - Math.abs(p.x)) * signNotZero(p.y))
}

export function octDecode(e: Vector2): Vector3 {
    const v = new Vector3(e.x, e.y, 1 - Math.abs(e.x) - Math.abs(e.y))
    if (v.z < 0) {
        const x = v.x
        v.x = (1 - Math.abs(v.y)) * signNotZero(x)
        v.y = (1 - Math.abs(x)) * signNotZero(v.y)
    }
    return v.normalize()
}

function signNotZero(x: number) {
    return x >= 0 ? 1 : -1
}
