/** Small vector helpers on plain {x, y, z} objects (no three.js in the Rapier adapter). */
export interface V3 {x: number, y: number, z: number}
export interface Q4 {x: number, y: number, z: number, w: number}

export const cross3 = (a: V3, b: V3): V3 => ({x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x})
export const norm = (a: V3): V3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return {x: a.x / l, y: a.y / l, z: a.z / l} }

export function qmul(a: Q4, b: Q4): Q4 {
    return {x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
        z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z}
}

/** `v` rotated by the unit quaternion `q`. */
export function rotate(q: Q4, v: V3): V3 {
    const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x)
    return {x: v.x + q.w * tx + (q.y * tz - q.z * ty), y: v.y + q.w * ty + (q.z * tx - q.x * tz), z: v.z + q.w * tz + (q.x * ty - q.y * tx)}
}

/**
 * Rapier interaction groups: memberships in the high 16 bits, filter in the low 16 bits (the same encoding as
 * `collisionGroups` of `@threepipe/rapier`, here so the adapter has no runtime import).
 */
export const interactionGroups = (membership: number, filter = 0xffff) => ((membership & 0xffff) << 16) | (filter & 0xffff)
