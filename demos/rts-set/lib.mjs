/**
 * rts-set: shared helpers for every set (ART.md). A build script default-exports `async session => {...}` like any
 * CLI session script and uses these:
 *
 *     import {paint, deliver, finish} from '../lib.mjs'
 *     export default async s => {
 *         await s.run({op: 'primitive', type: 'cube', name: 'wall', ...})
 *         await paint(s, 'wall', 'plaster')
 *         await deliver(s, 'house', {keep: ['house-door']})
 *         await finish(s)
 *     }
 *
 * Run one asset with `bash demos/rts-set/run.sh <set> <asset>`: it writes tmp/rts-set/<set>/<asset>.glb.
 */

// The palette: library material names and their looks (base colour, roughness, metalness). Values tuned on the
// GPU sheet (2026-12-18, round 2): stone and plaster were near white under the sun, fire tone-mapped to cream. `team*` is drawn in the
// player's colour by the game (and by the sheet); its value here is a neutral blue.
export const PALETTE = {
    'stone': {color: '#8a877f', roughness: 0.85, metalness: 0},
    'stone-dark': {color: '#5e5c57', roughness: 0.9, metalness: 0},
    'plaster': {color: '#dccfb2', roughness: 0.9, metalness: 0},
    'timber': {color: '#7a4a2a', roughness: 0.75, metalness: 0},
    'timber-light': {color: '#b07c4c', roughness: 0.75, metalness: 0},
    'thatch': {color: '#b48a3c', roughness: 1, metalness: 0},
    'roof-tile': {color: '#a0482f', roughness: 0.8, metalness: 0},
    'iron': {color: '#4b4d52', roughness: 0.45, metalness: 0.8},
    'steel': {color: '#b9bcc1', roughness: 0.3, metalness: 1},
    'gold': {color: '#dcaa45', roughness: 0.35, metalness: 1},
    'leather': {color: '#6b4428', roughness: 0.7, metalness: 0},
    'cloth': {color: '#d2c6aa', roughness: 0.95, metalness: 0},
    'rope': {color: '#b79c6a', roughness: 0.95, metalness: 0},
    'foliage': {color: '#5a8a3c', roughness: 0.9, metalness: 0},
    'foliage-dark': {color: '#3b6530', roughness: 0.9, metalness: 0},
    'bark': {color: '#5e4330', roughness: 0.95, metalness: 0},
    'grass': {color: '#86a453', roughness: 1, metalness: 0},
    'dirt': {color: '#8c6b49', roughness: 1, metalness: 0},
    'water': {color: '#3f7894', roughness: 0.1, metalness: 0},
    'fire': {color: '#ff7a1a', roughness: 0.6, metalness: 0, emissive: '#ff4d00', emissiveIntensity: 1},
    'skin': {color: '#d9a27c', roughness: 0.7, metalness: 0},
    'team': {color: '#2e62c9', roughness: 0.8, metalness: 0},
    'team-dark': {color: '#1d3f86', roughness: 0.8, metalness: 0},
}

const must = async(s, cmd) => {
    const r = await s.run(cmd)
    if (!r.ok) throw new Error(`${cmd.op} ${cmd.name ?? cmd.object ?? ''}: ${r.error}`)
    return r
}

/** Give objects (`name`, `prefix*` or a list) a palette material, by its library name. */
export async function paint(s, objects, key) {
    const look = PALETTE[key]
    if (!look) throw new Error(`"${key}" is not in the palette: ${Object.keys(PALETTE).join(', ')}`)
    return must(s, {op: 'material', object: objects, name: key, ...look})
}

/** Every object's name in the document. */
export async function names(s) {
    return (await must(s, {op: 'inspect'})).data.names
}

/**
 * Delivery: join every object except the moving parts in `keep` (names or `prefix*`) into one object named `asset`,
 * one draw per material. Call it last, after the checks you want on separate parts.
 */
export async function deliver(s, asset, {keep = []} = {}) {
    const all = await names(s)
    const kept = n => keep.some(k => k.endsWith('*') ? n.startsWith(k.slice(0, -1)) : n === k)
    const parts = all.filter(n => !kept(n))
    if (!parts.length) throw new Error('nothing to deliver')
    // bake every static part's transform first: `join` keeps the first part's origin, which is rarely the ground
    // centre the asset's origin must be (ART.md conventions). Moving parts keep their pivots.
    await must(s, {op: 'applyTransform', object: parts})
    if (parts.length > 1) await must(s, {op: 'join', object: parts})
    await must(s, {op: 'rename', object: parts[0], name: asset})
    return asset
}

/** Shade everything by angle and export the GLB to $OUT (run.sh sets it). Returns the inspect totals. */
export async function finish(s, {angle = 35} = {}) {
    await must(s, {op: 'shade', object: '*', mode: 'byAngle', angle})
    const out = process.env.OUT
    if (!out) throw new Error('OUT is not set: run through run.sh')
    await must(s, {op: 'export', format: 'glb', path: out, viewerConfig: false, uuids: false})
    const info = (await must(s, {op: 'inspect'})).data
    s.log?.(`exported ${out}: ${info.objects} objects, ${info.totals.faces} faces, materials ${info.materials.map(m => m.name).join(', ')}`)
    return info
}

export {must}
