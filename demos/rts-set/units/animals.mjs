/**
 * units: the segmented horse (a warhorse, 1.6 m at the withers) with saddle and team caparison. Like the body, every
 * moving part is its own object with its origin on its joint and identity rotation:
 *   `<h>` (static: barrel, saddle, stirrups, caparison), `<h>-neck` > `<h>-head`, `<h>-tail`,
 *   `<h>-leg-upper-fl|fr|bl|br` > `<h>-leg-lower-*` (hoof included).
 * Metres, +Y up, origin on the ground under the barrel's middle, facing +Z. Returns the seat point for a rider.
 */
import {must} from '../lib.mjs'
import {rbox, cyl, lathe, tube, tmp, group, bake, deg, rotX, add} from './body.mjs'

const spin = async(s, n, axis, angle) => { await must(s, {op: 'transform', object: n, angle, axis, pivot: [0, 0, 0]}); await bake(s, n) }

export async function horse(s, H = 'horse', {coat = 'timber-light', mane = 'leather', hoof = 'iron', cloth = 'team', trim = 'gold', saddle = 'leather', metal = 'iron', caparison = true} = {}) {
    const joint = {}
    const st = []
    // ---- barrel: a lathe along z (built along y, turned), narrower than it is tall
    const body = await lathe(s, tmp(), {profile: [[0, -0.76], [0.2, -0.74], [0.31, -0.6], [0.345, -0.32], [0.34, 0.22], [0.31, 0.5], [0.22, 0.7], [0, 0.74]], seg: 12, sx: 0.78, mat: coat})
    await spin(s, body, 'x', Math.PI / 2)
    await must(s, {op: 'transform', object: body, move: [0, 1.12, -0.02]}); await bake(s, body)
    st.push(body)
    // ---- saddle: seat, cantle, pommel; stirrup leathers and irons
    st.push(await rbox(s, tmp(), {size: [0.36, 0.08, 0.5], at: [0, 1.47, -0.06], bevel: 0.03, mat: saddle}))
    st.push(await rbox(s, tmp(), {size: [0.32, 0.14, 0.08], at: [0, 1.54, -0.3], bevel: 0.03, taper: [1.1, 1], mat: saddle}))
    st.push(await rbox(s, tmp(), {size: [0.2, 0.12, 0.08], at: [0, 1.53, 0.18], bevel: 0.03, mat: saddle}))
    for (const sd of [1, -1]) {
        st.push(await rbox(s, tmp(), {size: [0.045, 0.5, 0.06], at: [sd * 0.4, 1.2, -0.04], bevel: 0, mat: saddle}))
        st.push(await tube(s, tmp(), {path: [[sd * 0.41, 0.98, -0.1], [sd * 0.42, 0.88, -0.11], [sd * 0.42, 0.88, 0.03], [sd * 0.41, 0.98, 0.02]], r: 0.022, steps: 4, mat: metal}))
    }
    // ---- caparison: an oval skirt from the back to below the barrel, with a gold hem
    if (caparison) {
        st.push(await lathe(s, tmp(), {profile: [[0.2, 0.15], [0.31, 0.12], [0.4, 0.0], [0.44, -0.3], [0.475, -0.6], [0.435, -0.6], [0.4, -0.3], [0.36, -0.02], [0.28, 0.09], [0.19, 0.11]], closed: true, seg: 16, sx: 0.84, sz: 1.95, at: [0, 1.32, -0.02], mat: cloth}))
        st.push(await lathe(s, tmp(), {profile: [[0.47, -0.55], [0.485, -0.58], [0.485, -0.63], [0.432, -0.63], [0.432, -0.57]], closed: true, seg: 16, sx: 0.84, sz: 1.95, at: [0, 1.32, -0.02], mat: trim}))
    }
    await group(s, H, st)

    // ---- neck: a tapering lathe raked forward, the mane along its back
    joint.neck = [0, 1.3, 0.47]
    const nRot = deg(28)
    {
        const p = []
        p.push(await lathe(s, tmp(), {profile: [[0, -0.12], [0.2, -0.1], [0.175, 0.32], [0.14, 0.64], [0, 0.71]], seg: 10, sx: 0.72, mat: coat}))
        p.push(await rbox(s, tmp(), {size: [0.08, 0.76, 0.14], at: [0, 0.31, -0.125], bevel: 0.025, taper: [0.8, 0.8], mat: mane}))
        await group(s, `${H}-neck`, p, {pivot: joint.neck, rot: [nRot, 0, 0]})
    }
    // ---- head: a long tapered block pointing forward and down from the poll, ears, eyes, forelock, noseband
    joint.head = add(joint.neck, rotX([0, 0.64, 0], nRot))
    {
        const p = []
        const skull = await rbox(s, tmp(), {size: [0.23, 0.58, 0.29], at: [0, 0.21, 0], bevel: 0.05, taper: [0.82, 0.78], mat: coat})
        await spin(s, skull, 'x', deg(125)) // +y (the muzzle) now points forward and down
        p.push(skull)
        for (const sd of [1, -1]) {
            p.push(await rbox(s, tmp(), {size: [0.055, 0.15, 0.05], at: [sd * 0.065, 0.12, -0.04], bevel: 0.012, taper: [0.4, 0.5], mat: coat}))
            p.push(await rbox(s, tmp(), {size: [0.03, 0.05, 0.05], at: [sd * 0.112, -0.06, 0.1], bevel: 0, mat: mane}))
        }
        p.push(await rbox(s, tmp(), {size: [0.07, 0.1, 0.08], at: [0, 0.08, 0.06], bevel: 0.02, mat: mane}))
        // noseband: a ring round the muzzle, square to the head's axis
        const nb = await lathe(s, tmp(), {profile: [[0.085, 0.27], [0.108, 0.27], [0.108, 0.31], [0.085, 0.31]], closed: true, seg: 8, sx: 1.05, sz: 1.15, mat: saddle})
        await spin(s, nb, 'x', deg(125))
        p.push(nb)
        await group(s, `${H}-head`, p, {pivot: joint.head})
    }
    // ---- tail
    joint.tail = [0, 1.3, -0.74]
    await group(s, `${H}-tail`, [await tube(s, tmp(), {path: [[0, 0, 0.04], [0, 0.03, -0.1], [0, -0.2, -0.25], [0, -0.62, -0.25]], r: 0.09, radii: [0.6, 1, 1.05, 0.55], steps: 6, mat: mane})], {pivot: joint.tail})
    // ---- legs: upper (shoulder or hip to knee or hock), lower (cannon, fetlock and hoof)
    for (const [k, x, z, top] of [['fl', 0.16, 0.44, 0.96], ['fr', -0.16, 0.44, 0.96], ['bl', 0.16, -0.46, 0.98], ['br', -0.16, -0.46, 0.98]]) {
        joint['leg-upper-' + k] = [x, top, z]
        joint['leg-lower-' + k] = [x, 0.5, z]
        await group(s, `${H}-leg-upper-${k}`, [await cyl(s, tmp(), {r0: 0.085, r1: 0.105, y0: 0.5 - top - 0.04, y1: 0.05, seg: 10, mat: coat})], {pivot: joint['leg-upper-' + k]})
        const lp = []
        lp.push(await cyl(s, tmp(), {r0: 0.068, r1: 0.082, y0: -0.4, y1: 0.04, seg: 8, mat: coat}))
        lp.push(await cyl(s, tmp(), {r0: 0.1, r1: 0.082, y0: -0.5, y1: -0.38, seg: 8, mat: hoof}))
        await group(s, `${H}-leg-lower-${k}`, lp, {pivot: joint['leg-lower-' + k]})
    }
    return {joint, seat: [0, 1.51, -0.06]}
}
