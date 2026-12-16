/**
 * balcony: a cantilevered concrete balcony, 2 m (kit-set.spec.md 1.11), with the kit's railing on its three open sides.
 * Origin: the wall panel's, at the floor line it serves (the slab's top is y = 0, its back on the wall's outside face).
 * The top is flat (spec change: the 1% fall would leave the railing posts 0 to 12 mm off a flat check; it does not read).
 */
import {MM, IN} from '../lib.mjs'
import {PANEL, T, railing} from '../kit/kit.mjs'

const DEPTH = 1.2, SLAB = 0.15, DRIP = [10 * MM, 10 * MM, 25 * MM] // (chosen): depth, thickness; groove w, h, from the edge
const H = 42 * IN, RAIL_D = 60 * MM

// one level: under 1k triangles, and the railing's balusters must not become a panel (it popped at LOD 1)
export const meta = {id: 'balcony', label: 'Balcony (cantilevered, 2 m)', colors: {}, origin: 'wall', lods: [0]}

export function build(b) {
    const lod = b.lod
    const z0 = T / 2, z1 = T / 2 + DEPTH
    b.box('slab', 'concrete', [-PANEL / 2, -SLAB, z0], [PANEL / 2, 0, z1], {round: 3 * MM})
    if (lod === 0) {
        // drip groove under the three free edges, so water drops off before it reaches the wall
        const g = []
        const groove = (n, x0, x1, za, zb) => { b.run({op: 'primitive', type: 'cube', name: n, width: x1 - x0, height: 2 * DRIP[1], depth: zb - za, position: [(x0 + x1) / 2, -SLAB, (za + zb) / 2]}); g.push(n) }
        const e = DRIP[2]
        groove('drip-f', -PANEL / 2 + e, PANEL / 2 - e, z1 - e - DRIP[0], z1 - e)
        groove('drip-l', -PANEL / 2 + e, -PANEL / 2 + e + DRIP[0], z0 + 0.05, z1 - e)
        groove('drip-r', PANEL / 2 - e - DRIP[0], PANEL / 2 - e, z0 + 0.05, z1 - e)
        b.cut('slab', g)
    }
    // the front run along x, posts at both corners
    const zr = z1 - RAIL_D / 2
    const before = new Set(b.objects)
    railing(b, 'front-', {x0: -PANEL / 2, x1: PANEL / 2, z: zr, height: H, posts: [true, true], flatFrom: 1})
    for (const n of b.objects.filter(n => !before.has(n) && /post/.test(n))) b.contact(n, 'slab')
    // the side runs: built along x from the wall to the front post, then turned to run along z
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const prefix = `side-${k}-`, was = new Set(b.objects)
        railing(b, prefix, {x0: z0, x1: zr - RAIL_D / 2, z: 0, height: H, posts: [false, false], flatFrom: 1})
        const parts = b.objects.filter(n => !was.has(n))
        // turn -90° about y (+x becomes +z), then out to the side
        b.run({op: 'transform', object: parts, angle: -Math.PI / 2, axis: 'y', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: parts, move: [s * (PANEL / 2 - RAIL_D / 2), 0, 0]})
        // contacts across the turn are checked as real touches (the bounds checks are along x before the turn)
        b.checks.contacts = b.checks.contacts.filter(c => !parts.includes(c.top) && !parts.includes(c.bottom))
        b.touches(`${prefix}top`, `front-post-${k}`, 'the side rail meets the corner post')
        b.touches(`${prefix}bottom`, `front-post-${k}`, 'the side rail meets the corner post')
        for (const p of parts.filter(n => /baluster|infill/.test(n))) { b.touches(p, `${prefix}top`, 'under the top rail'); b.touches(p, `${prefix}bottom`, 'on the bottom rail') }
    }
    b.envelope([PANEL, SLAB + H, DEPTH], 1 * MM)
    b.landmark('slab 150 mm', 'slab', 'size', 'y', SLAB)
    b.landmark('1.2 m deep', 'slab', 'size', 'z', DEPTH)
    b.landmark('guard 42 in above the slab', 'front-post-0', 'max', 'y', H)
    b.budget(2000)
    return b
}
