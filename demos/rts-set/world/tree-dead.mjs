/**
 * tree-dead: a leaning dead tree, 6-7 m. A twisted flared trunk snapped at the top (light heartwood splinters in the
 * break), four bare limbs that fork once and curl up, roots, and a fallen branch on the ground beside it.
 */
import {paint, must} from '../lib.mjs'
import {rng, tube, bez, variants, TAU} from './kit.mjs'

async function dead(s, {seed, h = 6.5}, name) {
    const r = rng(seed)
    const la = r() * TAU, lean = 0.7
    const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean
    // the trunk wobbles (a twisted dead trunk), snapped at 0.8 h
    const pts = [[0, -0.15, 0], [0, 0.35, 0]]
    for (let i = 1; i <= 4; i++) {
        const t = i / 4
        pts.push([lx * t * t + r.range(-0.08, 0.08), 0.35 + t * (h * 0.78 - 0.35), lz * t * t + r.range(-0.08, 0.08)])
    }
    await tube(s, `${name}-trunk`, pts, 0.42, [1.75, 1.15, 0.95, 0.8, 0.65, 0.55], 7)
    const top = pts.at(-1)
    // splinters in the break: three light wedges
    for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU + r() * 0.5, o = 0.12
        const b = [top[0] + Math.cos(a) * o, top[1] - 0.25, top[2] + Math.sin(a) * o]
        await tube(s, `${name}-splinter${i}`, [b, [b[0] + Math.cos(a) * 0.04, top[1] + r.range(0.35, 0.7), b[2] + Math.sin(a) * 0.04]], 0.13, [1, 0.15], 4)
    }
    for (let i = 0; i < 4; i++) {
        const a = la + i / 4 * TAU + r.range(-0.4, 0.4), c = Math.cos(a), sn = Math.sin(a), d = r.range(0.9, 1.15)
        await tube(s, `${name}-root${i}`, bez([c * 0.12, 0.8, sn * 0.12], [c * d * 0.6, 0.25, sn * d * 0.6], [c * d, -0.12, sn * d], 3), 0.26, [1, 0.75, 0.5, 0.3], 6)
    }
    // limbs: up and out, each forking once near its end
    for (let i = 0; i < 4; i++) {
        const t = 0.45 + i * 0.12, k = Math.floor(t * 4) + 1
        const p0 = pts[Math.min(k + 1, pts.length - 1)]
        const a = la + i * 2.1 + r.range(-0.3, 0.3), c = Math.cos(a), sn = Math.sin(a), L = r.range(1.6, 2.3) * (1 - i * 0.1)
        const mid = [p0[0] + c * L * 0.55, p0[1] + L * 0.25, p0[2] + sn * L * 0.55]
        const end = [p0[0] + c * L, p0[1] + L * 0.75, p0[2] + sn * L]
        await tube(s, `${name}-limb${i}`, [[p0[0] - c * 0.1, p0[1] - 0.15, p0[2] - sn * 0.1], mid, end], 0.21, [1, 0.65, 0.3], 6)
        const fa = a + r.sign() * 0.9
        await tube(s, `${name}-twig${i}`, [mid, [mid[0] + Math.cos(fa) * 0.7, mid[1] + 0.55, mid[2] + Math.sin(fa) * 0.7], [mid[0] + Math.cos(fa) * 0.95, mid[1] + 1.05, mid[2] + Math.sin(fa) * 0.95]], 0.13, [1, 0.6, 0.25], 5)
    }
    // a fallen branch on the ground
    const fa = la + Math.PI * 0.7, fc = Math.cos(fa), fs = Math.sin(fa)
    const f0 = [fc * 1.3, 0.12, fs * 1.3], f1 = [fc * 3.0 - fs * 0.6, 0.1, fs * 3.0 + fc * 0.6]
    await tube(s, `${name}-fallen`, [f0, [(f0[0] + f1[0]) / 2, 0.16, (f0[2] + f1[2]) / 2], f1], 0.14, [1, 0.85, 0.6], 6)
    await tube(s, `${name}-fallen-twig`, [[(f0[0] + f1[0]) / 2, 0.15, (f0[2] + f1[2]) / 2], [(f0[0] + f1[0]) / 2 + fc * 0.6, 0.35, (f0[2] + f1[2]) / 2 + fs * 0.6]], 0.07, [1, 0.4], 5)
    await paint(s, `${name}-trunk`, 'bark')
    await paint(s, `${name}-root*`, 'bark')
    await paint(s, `${name}-limb*`, 'bark')
    await paint(s, `${name}-twig*`, 'bark')
    await paint(s, `${name}-fallen*`, 'bark')
    await paint(s, `${name}-splinter*`, 'timber-light')
}

export default async s => {
    await variants(s, 'tree-dead', [['', {seed: 41, h: 6.6}]], dead)
}
