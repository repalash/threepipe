/**
 * railing: a 2 m guard section (kit-set.spec.md 1.10): one end post (the next section brings the other), top and bottom
 * rails, square balusters under the 4 in sphere rule. 42 in high (the commercial guard; 36 in is the residential one).
 */
import {MM, IN} from '../lib.mjs'
import {PANEL, railing} from '../kit/kit.mjs'

// one level: about 300 triangles; a flat infill at LOD 1 popped (the gaps are ~15 px where LOD 1 takes over)
export const meta = {id: 'railing', label: 'Railing (guard, 2 m)', colors: {}, lods: [0]}

export function build(b) {
    const lod = b.lod, H = 42 * IN
    const {names} = railing(b, '', {x0: -PANEL / 2, x1: PANEL / 2, height: H, posts: [true, false], flatFrom: 1})
    b.envelope([PANEL, H, 60 * MM])
    b.landmark('guard 42 in', 'post-0', 'max', 'y', H)
    if (lod === 0) b.gapsUnder('no gap passes a 4 in sphere (balusters)', ['post-0', ...names], 'x', 4 * IN)
    b.landmark('the bottom rail leaves under 4 in at the floor', 'bottom', 'min', 'y', 50 * MM, 1 * MM)
    b.budget(1500)
    b.tile = {step: [PANEL, 0, 0]}
    return b
}
