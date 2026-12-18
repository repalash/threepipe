/**
 * tree-pine: a stylised conifer, 9-12 m. A short flared trunk with roots, then 5-6 drooping tiers whose rims zigzag
 * into branch tips (a star of 10 points, every other one pulled in and lifted), each tier turned and jittered, narrowing
 * to a spike. Variants a/b/c vary height, tier count, lean and width.
 */
import {paint} from '../lib.mjs'
import {rng, tube, bez, moveVerts, variants, TAU} from './kit.mjs'
import {must} from '../lib.mjs'

export async function pine(s, {seed, h = 10, tiers = 6, w = 2.2, lean = 0.2}, name) {
    const r = rng(seed)
    const la = r() * TAU, lx = Math.cos(la) * lean, lz = Math.sin(la) * lean
    const at = y => [lx * y / h, y, lz * y / h] // the axis leans a little, more towards the top
    await tube(s, `${name}-trunk`, [[0, -0.15, 0], [0, 0.3, 0], at(1.4), at(h * 0.55)], 0.34, [1.8, 1.15, 0.9, 0.55], 7)
    for (let i = 0; i < 4; i++) {
        const a = la + i / 4 * TAU + r.range(-0.3, 0.3), c = Math.cos(a), sn = Math.sin(a), d = r.range(0.7, 0.9)
        await tube(s, `${name}-root${i}`, bez([c * 0.1, 0.6, sn * 0.1], [c * d * 0.6, 0.22, sn * d * 0.6], [c * d, -0.1, sn * d], 3), 0.22, [1, 0.75, 0.5, 0.3], 6)
    }
    // tiers, bottom to top: radius shrinks, spacing shrinks a little, each one droops at the rim
    // linear spacing d; each tier is 2.5 d tall at the bottom (2.1 d at the top), so tiers overlap and the last apex is the tip
    const y0 = 1.5, d = (h - y0) / (tiers + 1.1)
    const N = 10
    for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1)
        const R = w * (1 - 0.74 * Math.pow(t, 0.9)) * r.range(0.94, 1.06)
        const yb = y0 + i * d
        const th = i === tiers - 1 ? h - yb : d * (2.9 - 0.5 * t)
        const [cx, , cz] = at(yb)
        // profile: apex, shoulder, rim (drooped), underside back to the axis
        const prof = [[0, yb + th], [R * 0.55, yb + th * 0.4], [R, yb - 0.05], [R * 0.84, yb - 0.36], [R * 0.25, yb + 0.1], [0, yb + 0.25]]
        const nm = `${name}-tier${i}`
        await must(s, {op: 'lathe', name: nm, profile: prof, segments: N})
        // zigzag the rim into branch tips; turn the tier; jitter
        const rot = r() * TAU, jit = rng(seed * 31 + i)
        await moveVerts(s, nm, ([x, y, z]) => {
            const rad = Math.hypot(x, z)
            if (rad < 1e-4) return [cx + x, y, cz + z]
            let a = Math.atan2(z, x)
            const k = Math.round(((a % TAU) + TAU) % TAU / (TAU / N)) % N
            const tip = k % 2 === 0
            const f = rad / R // 0 at the axis, 1 at the rim
            let sc = tip ? 1 : 0.72, dy = tip ? 0 : 0.18 * f
            sc = 1 + (sc - 1) * Math.min(1, f * 1.3)
            sc *= 1 + jit.range(-0.06, 0.06)
            a += rot
            return [cx + Math.cos(a) * rad * sc, y + dy + jit.range(-0.05, 0.05) * f, cz + Math.sin(a) * rad * sc]
        })
    }
    await paint(s, `${name}-trunk`, 'bark')
    await paint(s, `${name}-root*`, 'bark')
    await paint(s, `${name}-tier*`, 'foliage-dark')
    for (let i = tiers - 2; i < tiers; i++) await paint(s, `${name}-tier${i}`, 'foliage')
}

export default async s => {
    await variants(s, 'tree-pine', [
        ['a', {seed: 5, h: 10.5, tiers: 6, w: 2.7, lean: 0.25}],
        ['b', {seed: 17, h: 8.6, tiers: 5, w: 2.5, lean: 0.45}],
        ['c', {seed: 29, h: 12, tiers: 7, w: 2.9, lean: 0.15}],
    ], pine)
}
