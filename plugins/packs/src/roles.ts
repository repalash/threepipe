/**
 * What a material is for (`material.userData.role`), so that a game can dress a model it has never seen.
 * See https://threepipe.org/guide/asset-rules.html#material-roles
 */
export const MATERIAL_ROLES = ['wall', 'roof', 'frame', 'stone', 'wood', 'bark', 'leaf', 'ground', 'metal', 'glass', 'cloth', 'paint', 'team'] as const
export type MaterialRole = typeof MATERIAL_ROLES[number]

export function isMaterialRole(role: unknown): role is MaterialRole {
    return MATERIAL_ROLES.includes(role as MaterialRole)
}
