/**
 * units: the segmented body every unit is built on (battle-simulator style: rigid parts, no skin, each part's pivot
 * at its joint), and the small shape helpers the body and the gear share.
 *
 *     import {body} from './body.mjs'
 *     const J = await body(s, 'militia', {shirt: 'cloth', trousers: 'leather', ...})
 *     // J.grip.r / J.grip.l: world points in the fists where a handle passes, J.joint.<part>: the pivots
 *
 * Coordinates: metres, +Y up, feet on the ground at the origin, facing +Z, the unit's left is +X. Parts are named
 * `<unit>-<part>` (head, torso, pelvis, arm-upper-l, arm-lower-l, hand-l, leg-upper-l, leg-lower-l, foot-l and the
 * -r side); each object's origin is its joint and its rotation is identity, the mesh posed in a relaxed A-pose, so a
 * game animates a unit by rotating parts about their own origins. Parent chain (by name): pelvis > torso > head,
 * torso > arm-upper > arm-lower > hand, pelvis > leg-upper > leg-lower > foot.
 */
import {paint, must} from '../lib.mjs'

// ---------------------------------------------------------------- vectors and rotations (radians, right-handed)
export const add = (a, b) => a.map((v, i) => v + b[i])
export const sub = (a, b) => a.map((v, i) => v - b[i])
export const mul = (a, k) => a.map(v => v * k)
export const rotX = (v, t) => [v[0], v[1] * Math.cos(t) - v[2] * Math.sin(t), v[1] * Math.sin(t) + v[2] * Math.cos(t)]
export const rotY = (v, t) => [v[0] * Math.cos(t) + v[2] * Math.sin(t), v[1], -v[0] * Math.sin(t) + v[2] * Math.cos(t)]
export const rotZ = (v, t) => [v[0] * Math.cos(t) - v[1] * Math.sin(t), v[0] * Math.sin(t) + v[1] * Math.cos(t), v[2]]
export const deg = d => d * Math.PI / 180

/** 3x3 rotation matrices (row-major) and three.js Euler XYZ from one (R = Rx * Ry * Rz). */
const M = {
    x: t => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]],
    y: t => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]],
    z: t => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]],
}
const mm = (a, b) => a.map((r, i) => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]))
/** The rotation that applies `steps` ([axis, angle] pairs) in order, about world axes. */
export const chain = steps => steps.reduce((m, [ax, t]) => mm(M[ax](t), m), [[1, 0, 0], [0, 1, 0], [0, 0, 1]])
export const apply = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
export function euler(m) {
    const y = Math.asin(Math.max(-1, Math.min(1, m[0][2])))
    return Math.abs(m[0][2]) < 0.9999999 ? [Math.atan2(-m[1][2], m[2][2]), y, Math.atan2(-m[0][1], m[0][0])] : [Math.atan2(m[2][1], m[1][1]), y, 0]
}

// ---------------------------------------------------------------- shape helpers: each makes one painted object
let tmpCount = 0
/** A unique scratch name for a piece that will be joined into a part. */
export const tmp = (base = 'p') => `${base}~${++tmpCount}`

/**
 * A bevelled box: `size` [w, h, d] centred at `at`. `taper` [x, z] scales the top face (before the bevel),
 * `shift` [x, z] moves the top face. bevel 0 leaves it sharp.
 */
export async function rbox(s, name, {size, at = [0, 0, 0], bevel = 0.03, mat, taper, shift, segments = 1}) {
    await must(s, {op: 'primitive', type: 'cube', name, width: size[0], height: size[1], depth: size[2], position: at})
    // a fresh cube's +y face is vertices 2, 3, 6, 7 (inspect)
    if (taper) await must(s, {op: 'transform', object: name, verts: [2, 3, 6, 7], scale: [taper[0], 1, taper[1]], pivot: [at[0], at[1] + size[1] / 2, at[2]]})
    if (shift) await must(s, {op: 'transform', object: name, verts: [2, 3, 6, 7], move: [shift[0], 0, shift[1]]})
    if (bevel > 0) await must(s, {op: 'bevel', object: name, edges: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], offset: bevel, segments})
    if (mat) await paint(s, name, mat)
    return name
}

/** A cylinder or frustum along `axis` (default y) from `y0` to `y1` along it, at [x, z] (or the given centre). */
export async function cyl(s, name, {r0, r1 = r0, y0, y1, at = [0, 0], seg = 10, mat, axis = 'y', caps = true}) {
    const c = (y0 + y1) / 2
    const position = axis === 'y' ? [at[0], c, at[1]] : axis === 'x' ? [c, at[0], at[1]] : [at[0], at[1], c]
    await must(s, {op: 'primitive', type: 'cylinder', name, radiusBottom: r0, radiusTop: r1, height: Math.abs(y1 - y0), segments: seg, position, axis, capEnds: caps})
    if (mat) await paint(s, name, mat)
    return name
}

/** A solid of revolution about +y through `at`: profile [[r, y], ...] (r 0 closes an end), squashed by `sz` in z. */
export async function lathe(s, name, {profile, at = [0, 0, 0], seg = 10, mat, sx = 1, sz = 1, closed = false}) {
    // the faces point outwards when the (r, y) outline runs counter-clockwise (up the outside); a profile written
    // top-down comes out inside-out, so turn it round (README: tool notes)
    let a = 0
    for (let i = 0; i < profile.length; i++) { const p = profile[i], q = profile[(i + 1) % profile.length]; a += p[0] * q[1] - q[0] * p[1] }
    if (a < 0) profile = [...profile].reverse()
    await must(s, {op: 'lathe', name, profile, segments: seg, axis: 'y', position: at, ...(closed ? {closed} : {})})
    if (sx !== 1 || sz !== 1) await must(s, {op: 'transform', object: name, scale: [sx, 1, sz]})
    if (mat) await paint(s, name, mat)
    return name
}

/** A UV sphere at `at`, radius r, scaled by `scale`. */
export async function ball(s, name, {r, at = [0, 0, 0], seg = 10, rings = 7, scale, mat}) {
    await must(s, {op: 'primitive', type: 'sphere', name, radius: r, segments: seg, rings, position: at, ...(scale ? {scale} : {})})
    if (mat) await paint(s, name, mat)
    return name
}

/** A tube along a path (sweep), radius r. */
export async function tube(s, name, {path, r, steps = 6, mat, radii, caps = true, closed = false}) {
    await must(s, {op: 'sweep', name, path, radius: r, steps, capEnds: caps && !closed, closed, ...(radii ? {radii} : {})})
    if (mat) await paint(s, name, mat)
    return name
}

/** A prism: a closed [x, y] section extruded along z from z0 to z1 (front face at z1). */
export async function prism(s, name, {section, z0, z1, mat}) {
    // sweep along +z: profile x -> world -x, profile y -> world -y (demos/props-set/lib.mjs prismZ, measured)
    let profile = section.map(([x, y]) => [-x, -y])
    let a = 0
    for (let i = 0; i < profile.length; i++) { const p = profile[i], q = profile[(i + 1) % profile.length]; a += p[0] * q[1] - q[0] * p[1] }
    if (a < 0) profile = profile.reverse()
    await must(s, {op: 'sweep', name, path: [[0, 0, z0], [0, 0, z1]], profile, capEnds: true})
    if (mat) await paint(s, name, mat)
    return name
}

/** Bake an object's transform into its mesh (origin back at the world origin). */
export const bake = (s, name) => must(s, {op: 'applyTransform', object: name})

/**
 * Join `pieces` (built around the world origin as the joint) into `name`, turn them by `rot` (first about x, then y,
 * then z: [bend, twist, spread]) and put the object's origin on `pivot`. The mesh is posed, the rotation baked.
 */
export async function group(s, name, pieces, {pivot = [0, 0, 0], rot} = {}) {
    if (pieces.length > 1) await must(s, {op: 'join', object: pieces})
    if (pieces[0] !== name) await must(s, {op: 'rename', object: pieces[0], name})
    await bake(s, name)
    if (rot) for (const [i, ax] of ['x', 'y', 'z'].entries()) {
        if (!rot[i]) continue
        await must(s, {op: 'transform', object: name, angle: rot[i], axis: ax, pivot: [0, 0, 0]})
        await bake(s, name)
    }
    await must(s, {op: 'transform', object: name, move: pivot})
    return name
}

/** Rotate a vector the way `group` turns a part: about x, then y, then z. */
export const turn = (v, rot = [0, 0, 0]) => rotZ(rotY(rotX(v, rot[0]), rot[1]), rot[2])

/**
 * Put an object built around its own origin (a weapon with its grip there) at `at`, turned by `steps` ([axis, angle]
 * pairs applied in order about world axes). The turn stays on the object (not baked): its node carries the rotation,
 * so its mesh is the same as the standalone GLB's and a game can swap it.
 */
export async function place(s, name, {at, steps = []}) {
    const r = euler(chain(steps))
    if (r.some(v => Math.abs(v) > 1e-9)) await must(s, {op: 'transform', object: name, rotate: r})
    await must(s, {op: 'transform', object: name, move: at})
    return name
}

/** The [axis, angle] steps of a forearm turned by `rot` (group's order: x, then y, then z). */
export const armSteps = rot => [['x', rot[0]], ['y', rot[1]], ['z', rot[2]]]

// ---------------------------------------------------------------- the body

/** The joints of the standard body (before `build` variation): world positions. */
export const SKELETON = {
    ankleY: 0.1, kneeY: 0.42, hipY: 0.77, hipX: 0.11, pelvisY: 0.83, waistY: 0.9, neckY: 1.39,
    shoulder: [0.255, 1.275, 0], armUpper: 0.235, armLower: 0.2,
    spread: deg(15), bend: deg(-18), // A-pose: arms out from the body, forearms a little forward
}

/**
 * Build the body. Options (palette names; null leaves a piece out):
 *   shirt (torso, upper arms), sleeves (forearms: 'skin' rolls them up), trousers (thighs), shins, boots, belt,
 *   skirt (a tunic or coat skirt over the hips and thighs: a palette name, or null), skirtLen (m below the waist),
 *   hair ('bark' etc., or null under a helmet or hood), beard, skin, eyes, bulk (width factor, ~0.95-1.1),
 *   arms: {spreadL, spreadR, bendL, bendR} overrides in degrees, so a hand can meet a weapon.
 * Returns {joint, grip, dir, rot}: joints, fist grip points, and the forearm direction/rotation per side.
 */
export async function body(s, unit, o = {}) {
    const {
        skin = 'skin', shirt = 'cloth', sleeves = 'skin', trousers = 'leather', shins = trousers, boots = 'leather',
        belt = 'leather', skirt = null, upper = shirt, hands = skin, skirtLen = 0.3, hair = 'bark', beard = null, eyes = hair ?? 'leather', bulk = 1,
        arms = {}, collar = null, shoulderPads = null, head = true, gorget = 'steel', extra = {},
    } = o
    const K = SKELETON, b = bulk
    const P = n => `${unit}-${n}`
    const joint = {}

    // ---- pelvis (root): hips block and belt, an optional tunic skirt
    joint.pelvis = [0, K.pelvisY, 0]
    {
        const p = []
        // hips: an oval block; the belt an oval ring round it (and round a skirt's top), so no corner pokes through
        p.push(await lathe(s, tmp(), {profile: [[0, -0.125], [0.13 * b, -0.125], [0.165 * b, -0.08], [0.172 * b, 0.05], [0.15 * b, 0.085], [0, 0.085]], seg: 12, sz: 0.74, mat: trousers}))
        if (belt) p.push(await lathe(s, tmp(), {profile: [[0.16 * b, 0.1], [0.2 * b, 0.095], [0.207 * b, 0.03], [0.175 * b, 0.022]], seg: 12, sz: 0.8, closed: true, mat: belt}))
        if (skirt) {
            // a flared skirt: a frustum from the waist to skirtLen below it, open at the bottom
            const top = 0.075, bot = top - skirtLen
            p.push(await lathe(s, tmp(), {profile: [[0.165 * b, top], [0.198 * b, top - 0.06], [0.235 * b, bot], [0.19 * b, bot + 0.01], [0.16 * b, top - 0.06]], seg: 12, sz: 0.8, mat: skirt, closed: true}))
        }
        if (extra.pelvis) p.push(...await extra.pelvis())
        await group(s, P('pelvis'), p, {pivot: joint.pelvis})
    }

    // ---- torso: a barrel chest, squashed front to back
    joint.torso = [0, K.waistY, 0]
    {
        const p = []
        p.push(await lathe(s, tmp(), {profile: [[0, -0.02], [0.17 * b, -0.02], [0.2 * b, 0.1], [0.228 * b, 0.27], [0.228 * b, 0.37], [0.2 * b, 0.44], [0.11, 0.49], [0, 0.5]], seg: 12, sz: 0.74, mat: shirt}))
        if (collar) p.push(await lathe(s, tmp(), {profile: [[0.085, 0.53], [0.12, 0.53], [0.15, 0.47], [0.1, 0.44]], seg: 12, sz: 0.85, mat: collar, closed: true}))
        if (shoulderPads) for (const sd of [1, -1]) p.push(await ball(s, tmp(), {r: 0.11, at: [sd * (K.shoulder[0] - 0.01), K.shoulder[1] - K.waistY + 0.03, 0], seg: 10, rings: 6, scale: [1, 0.8, 1], mat: shoulderPads}))
        if (extra.torso) p.push(...await extra.torso())
        await group(s, P('torso'), p, {pivot: joint.torso})
    }

    // ---- head: neck, a big round head, nose, ears, eyes, hair
    joint.head = [0, K.neckY, 0]
    {
        const p = []
        const hc = [0, 0.2, 0], hr = 0.205
        if (!head) {
            // under a great helm: only the gorget, the helm is the head (a separate object with the same pivot)
            p.push(await cyl(s, tmp(), {r0: 0.12, r1: 0.085, y0: -0.05, y1: 0.06, seg: 10, mat: gorget}))
            await group(s, P('head'), p, {pivot: joint.head})
        } else {
        p.push(await cyl(s, tmp(), {r0: 0.075, y0: -0.05, y1: 0.08, seg: 10, mat: skin, caps: false}))
        p.push(await ball(s, tmp(), {r: hr, at: hc, seg: 12, rings: 8, scale: [1, 1, 0.94], mat: skin}))
        p.push(await rbox(s, tmp(), {size: [0.06, 0.07, 0.06], at: [0, 0.165, hr * 0.94 - 0.002], bevel: 0.022, mat: skin}))
        for (const sd of [1, -1]) p.push(await rbox(s, tmp(), {size: [0.045, 0.085, 0.06], at: [sd * (hr - 0.005), 0.18, -0.01], bevel: 0.015, mat: skin}))
        for (const sd of [1, -1]) p.push(await rbox(s, tmp(), {size: [0.036, 0.052, 0.03], at: [sd * 0.072, 0.215, hr * 0.94 - 0.024], bevel: 0, mat: eyes}))
        if (hair) {
            const h = await ball(s, tmp(), {r: hr + 0.02, at: [0, hc[1] + 0.012, -0.012], seg: 12, rings: 8, mat: hair})
            // keep the crown and the back: cut away the face side under a tilted plane, close the cut
            await bake(s, h)
            await must(s, {op: 'bisect', object: h, planeCo: [0, 0.27, 0.06], planeNo: [0, 0.62, -0.78], clearInner: true, fill: true})
            await must(s, {op: 'bisect', object: h, planeCo: [0, 0.07, 0], planeNo: [0, 1, 0], clearInner: true, fill: true})
            p.push(h)
        }
        if (beard) {
            const bd = await ball(s, tmp(), {r: 0.15, at: [0, 0.11, 0.08], seg: 10, rings: 6, scale: [1, 0.9, 0.85], mat: beard})
            await bake(s, bd)
            await must(s, {op: 'bisect', object: bd, planeCo: [0, 0.13, 0], planeNo: [0, 1, 0], clearOuter: true, fill: true})
            p.push(bd)
        }
        await group(s, P('head'), p, {pivot: joint.head})
        }
    }

    // ---- arms: upper (shoulder ball and sleeve), lower (forearm), hand (a big mitten with a thumb)
    const grip = {}, dir = {}, rot = {}
    for (const [side, sd] of [['l', 1], ['r', -1]]) {
        const spread = arms['spread' + side.toUpperCase()] !== undefined ? deg(arms['spread' + side.toUpperCase()]) : K.spread
        const bend = arms['bend' + side.toUpperCase()] !== undefined ? deg(arms['bend' + side.toUpperCase()]) : K.bend
        const rUp = [0, 0, sd * spread], rLo = [bend, 0, sd * spread]
        joint['arm-upper-' + side] = [sd * K.shoulder[0] * b, K.shoulder[1], 0]
        joint['arm-lower-' + side] = add(joint['arm-upper-' + side], turn([0, -K.armUpper, 0], rUp))
        joint['hand-' + side] = add(joint['arm-lower-' + side], turn([0, -K.armLower, 0], rLo))
        await group(s, P('arm-upper-' + side), [await lathe(s, tmp(), {profile: [[0, 0.07], [0.06, 0.06], [0.09, 0.02], [0.088, -0.08], [0.076, -0.22], [0, -0.24]], seg: 10, mat: upper})], {pivot: joint['arm-upper-' + side], rot: rUp})
        await group(s, P('arm-lower-' + side), [await lathe(s, tmp(), {profile: [[0, 0.03], [0.068, 0.02], [0.07, -0.1], [0.06, -0.2], [0, -0.215]], seg: 10, mat: sleeves})], {pivot: joint['arm-lower-' + side], rot: rLo})
        const hp = []
        hp.push(await rbox(s, tmp(), {size: [0.125, 0.15, 0.145], at: [0, -0.085, 0], bevel: 0.04, mat: hands}))
        hp.push(await rbox(s, tmp(), {size: [0.05, 0.075, 0.055], at: [-sd * 0.05, -0.05, 0.065], bevel: 0.018, mat: hands}))
        await group(s, P('hand-' + side), hp, {pivot: joint['hand-' + side], rot: rLo})
        dir[side] = turn([0, -1, 0], rLo)
        rot[side] = rLo
        grip[side] = add(joint['hand-' + side], turn([0, -0.085, 0], rLo))
    }

    // ---- legs: thigh, shin, foot (a boot with its shaft)
    for (const [side, sd] of [['l', 1], ['r', -1]]) {
        const x = sd * K.hipX * b
        joint['leg-upper-' + side] = [x, K.hipY, 0]
        joint['leg-lower-' + side] = [x, K.kneeY, 0]
        joint['foot-' + side] = [x, K.ankleY, 0]
        await group(s, P('leg-upper-' + side), [await cyl(s, tmp(), {r0: 0.09 * b, r1: 0.112 * b, y0: K.kneeY - K.hipY - 0.03, y1: 0.05, seg: 10, mat: trousers})], {pivot: joint['leg-upper-' + side]})
        await group(s, P('leg-lower-' + side), [await cyl(s, tmp(), {r0: 0.074 * b, r1: 0.088 * b, y0: K.ankleY - K.kneeY + 0.02, y1: 0.03, seg: 10, mat: shins})], {pivot: joint['leg-lower-' + side]})
        const fp = []
        fp.push(await rbox(s, tmp(), {size: [0.16 * b, 0.12, 0.29], at: [0, -K.ankleY + 0.06, 0.05], bevel: 0.04, taper: [0.92, 0.8], shift: [0, -0.03], mat: boots}))
        fp.push(await cyl(s, tmp(), {r0: 0.094 * b, r1: 0.1 * b, y0: -0.04, y1: 0.13, seg: 10, mat: boots}))
        await group(s, P('foot-' + side), fp, {pivot: joint['foot-' + side]})
    }
    return {joint, grip, dir, rot, P}
}

/** Shade every object by angle and export the GLB to $OUT (as lib.mjs finish, but with the units' smoothing angle). */
export async function finishUnit(s, {angle = 50} = {}) {
    await must(s, {op: 'shade', object: '*', mode: 'byAngle', angle, keepSharpEdges: false})
    const out = process.env.OUT
    if (!out) throw new Error('OUT is not set: run through run.sh')
    await must(s, {op: 'export', format: 'glb', path: out, viewerConfig: false, uuids: false})
    const info = (await must(s, {op: 'inspect'})).data
    s.log?.(`exported ${out}: ${info.objects} objects, ${info.totals.faces} faces, materials ${info.materials.map(m => m.name).join(', ')}`)
    return info
}
