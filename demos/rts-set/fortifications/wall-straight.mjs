/**
 * wall-straight: 4 m of stone curtain wall (2 x 1 tiles), outer face +z. Battered plinth, 1.7 m body, walkway at
 * 4.5 m behind a breastwork on stepped corbels, four merlons at the 1 m pitch, an inner kerb, proud accent stones and
 * a team banner. Joint faces at x = -2 and 2 are square, so runs tile seamlessly.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, W, wallRun, banner, tris} from './fort.mjs'

export async function build(k, {bannered = true} = {}) {
    await wallRun(k, -2, 2, {stones: 3, skip: bannered ? [[-0.55, 0.55]] : []})
    if (bannered) await banner(k, 0, 3.95, W.half, {w: 0.7, h: 1.15, tail: 0.22}) // ends above the string course; pole inside the footprint
}

export default async s => {
    const k = new Kit(s, 'ws-')
    await build(k)
    await k.paintAll()
    await deliver(s, 'wall-straight')
    await finish(s)
    s.log?.(JSON.stringify(await tris(s)))
    console.log('tris', JSON.stringify(await tris(s)))
}
