/**
 * barrels-and-crates: 1 tile of camp supplies. Two hooped barrels (one standing, one on its side), three plank crates
 * (one stacked, their faces framed by an inset border) and a tied grain sack.
 */
import {paint, must} from '../lib.mjs'
import {blob, place, variants} from './kit.mjs'

async function barrel(s, nm, H = 0.9, R = 0.3) {
    const B = R * 1.18
    await must(s, {op: 'lathe', name: nm, segments: 8, profile: [[0, 0.03], [R, 0.0], [B, H * 0.5], [R, H], [0, H - 0.04]]})
    for (const [i, y] of [[0, 0.17], [1, H - 0.17]]) {
        const r = R + (B - R) * (1 - Math.pow((y - H / 2) / (H / 2), 2)) + 0.012
        await must(s, {op: 'lathe', name: `${nm}-hoop${i}`, segments: 8, profile: [[r - 0.01, y - 0.045], [r + 0.03, y], [r - 0.01, y + 0.045]], closed: true})
    }
}

async function crate(s, nm, size, framed = true) {
    await must(s, {op: 'primitive', type: 'cube', name: nm, width: size, height: size, depth: size})
    if (!framed) return
    // the six big faces: inset a frame and sink the panels
    const d = await s.inspect(nm, true)
    const big = d.faceVerts.map((f, i) => [f.length, i]).filter(([n]) => n === 4).map(([, i]) => i)
        .filter(i => { const f = d.faceVerts[i]; const p = f.map(v => d.vertices[v]); return !p.every(q => q[1] < -size / 2 + 1e-4) })
    await must(s, {op: 'inset', object: nm, faces: big, thickness: 0.07, individual: true})
    await must(s, {op: 'extrude', object: nm, faces: big, distance: -0.025})
}

export default async s => {
    await variants(s, 'barrels-and-crates', [['', {}]], async(s, _, name) => {
        await barrel(s, `${name}-barrel0`)
        await place(s, [`${name}-barrel0`, `${name}-barrel0-hoop*`], {move: [-0.55, 0, -0.35]})
        await barrel(s, `${name}-barrel1`, 0.8, 0.27)
        await place(s, [`${name}-barrel1`, `${name}-barrel1-hoop*`], {rot: [Math.PI / 2, 0.6, 0], move: [-0.55 + 0.0, 0.33, 0.55]})
        await crate(s, `${name}-crate0`, 0.65)
        await place(s, `${name}-crate0`, {rot: [0, 0.15, 0], move: [0.45, 0.325, -0.3]})
        await crate(s, `${name}-crate1`, 0.55)
        await place(s, `${name}-crate1`, {rot: [0, -0.35, 0], move: [0.5, 0.65 + 0.275, -0.32]})
        await crate(s, `${name}-crate2`, 0.5, false)
        await place(s, `${name}-crate2`, {rot: [0, 0.6, 0], move: [0.6, 0.25, 0.45]})
        // a grain sack slumped against the crate
        await blob(s, `${name}-sack`, {at: [0.05, 0.3, 0.3], r: 0.3, scale: [0.85, 1.05, 0.75], sub: 2, amp: 0.1, seed: 4, floor: 0, floorSquash: 0.1})
        await blob(s, `${name}-sack-neck`, {at: [0.02, 0.66, 0.28], r: 0.1, scale: [1, 0.9, 1], sub: 1, amp: 0.1, seed: 5})
        await paint(s, `${name}-barrel0`, 'timber-light')
        await paint(s, `${name}-barrel1`, 'timber-light')
        await paint(s, `${name}-barrel0-hoop*`, 'iron')
        await paint(s, `${name}-barrel1-hoop*`, 'iron')
        await paint(s, `${name}-crate*`, 'timber')
        await paint(s, `${name}-sack`, 'cloth')
        await paint(s, `${name}-sack-neck`, 'rope')
    })
}
