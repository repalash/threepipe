/**
 * tree-oak: a broad stylised oak, 7-9 m. A flared trunk with roots running into the ground, 3 thick limbs, and a
 * crown of lumpy noise blobs in two greens (dark under, light on top). Variants a/b/c vary height, lean and blobs.
 */
import {paint} from '../lib.mjs'
import {rng, blob, tube, bez, variants, TAU} from './kit.mjs'

export async function oak(s, {seed, h = 1, lean = 0.4, blobs = 5, spread = 1}, name) {
    const r = rng(seed)
    const la = r() * TAU, lx = Math.cos(la) * lean * h, lz = Math.sin(la) * lean * h
    const top = [lx, 4.2 * h, lz]
    // trunk: flare at the ground, a slight S bend, into the crown
    await tube(s, `${name}-trunk`, [[0, -0.15, 0], [0, 0.35, 0], [lx * 0.25, 1.6 * h, lz * 0.25], [lx * 0.7, 3.0 * h, lz * 0.7], top],
        0.5 * h, [1.75, 1.2, 0.95, 0.8, 0.55], 8)
    // roots: 5 buttresses, out and down into the ground
    const r0 = r() * TAU
    for (let i = 0; i < 4; i++) {
        const a = r0 + i / 4 * TAU + r.range(-0.3, 0.3), c = Math.cos(a), sn = Math.sin(a), d = r.range(0.95, 1.2) * h
        await tube(s, `${name}-root${i}`, bez([c * 0.15, 0.85 * h, sn * 0.15], [c * d * 0.65, 0.3, sn * d * 0.65], [c * d, -0.12, sn * d], 3),
            0.3 * h, [1.0, 0.75, 0.5, 0.3], 6)
    }
    // limbs from the upper trunk out to the crown blobs
    const cy = 5.9 * h, R = 2.6 * h * spread
    const sats = []
    for (let i = 0; i < blobs; i++) {
        const a = la + i / blobs * TAU + r.range(-0.35, 0.35), d = R * r.range(0.78, 0.95)
        sats.push([lx + Math.cos(a) * d, cy - r.range(0.6, 1.1) * h, lz + Math.sin(a) * d, r.range(1.35, 1.7) * h])
    }
    for (let i = 0; i < 3; i++) {
        const t = sats[Math.floor(i * blobs / 3)], y0 = (2.6 + i * 0.4) * h
        const f = y0 / (4.2 * h)
        const p0 = [lx * f * 0.7, y0, lz * f * 0.7]
        const p1 = [t[0] * 0.8 + lx * 0.2, t[1] - 0.2, t[2] * 0.8 + lz * 0.2]
        await tube(s, `${name}-limb${i}`, bez(p0, [(p0[0] * 2 + p1[0]) / 3, (p0[1] + p1[1]) / 2 + 0.2, (p0[2] * 2 + p1[2]) / 3], p1, 4), 0.3 * h, [1, 0.8, 0.6, 0.5, 0.4], 6)
    }
    // crown: a big core, the satellites around and under it, a cap on top
    await blob(s, `${name}-leaf-core`, {at: [lx, cy + 0.2 * h, lz], r: 2.4 * h, scale: [1.2 * spread, 0.78, 1.2 * spread], amp: 0.2, freq: 1.6, seed: seed + 1, floor: cy - 1.2 * h, floorSquash: 0.35})
    for (let i = 0; i < sats.length; i++) {
        const [x, y, z, rr] = sats[i]
        await blob(s, `${name}-leaf-sat${i}`, {at: [x, y, z], r: rr, scale: [1, 0.85, 1], amp: 0.22, freq: 1.7, seed: seed + 10 + i, floor: y - rr * 0.5, floorSquash: 0.4})
    }
    const capA = r() * TAU
    await blob(s, `${name}-leaf-cap`, {at: [lx + Math.cos(capA) * 1.0, cy + 1.15 * h, lz + Math.sin(capA) * 1.0], r: 1.6 * h, scale: [1, 0.85, 1], amp: 0.24, freq: 1.8, seed: seed + 30})
    await blob(s, `${name}-leaf-cap2`, {at: [lx - Math.cos(capA) * 1.2 * spread, cy + 0.85 * h, lz - Math.sin(capA) * 1.2 * spread], r: 1.2 * h, scale: [1, 0.85, 1], amp: 0.24, freq: 1.9, seed: seed + 31})
    await paint(s, `${name}-trunk`, 'bark')
    await paint(s, `${name}-root*`, 'bark')
    await paint(s, `${name}-limb*`, 'bark')
    await paint(s, `${name}-leaf-sat*`, 'foliage-dark')
    await paint(s, `${name}-leaf-core`, 'foliage')
    await paint(s, `${name}-leaf-cap*`, 'foliage')
}

export default async s => {
    await variants(s, 'tree-oak', [
        ['a', {seed: 11, h: 1.0, lean: 0.3, blobs: 5}],
        ['b', {seed: 23, h: 0.88, lean: 0.55, blobs: 4, spread: 0.85}],
        ['c', {seed: 37, h: 1.1, lean: 0.15, blobs: 6, spread: 1.15}],
    ], oak)
}
