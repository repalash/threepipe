// town-hall: the faction's centre. A long hall (stone ground storey, jettied timber-framed plaster upper storey, steep
// tile roof, ridge along x) with a cross-wing gable over a timber porch and the main doors; a square stone bell tower
// at the front left with an open belfry, a bell, a pyramid roof and a team flag; team banners and a team crest.
// 5x5 tiles (10 x 10 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    const P = 0.5 // plinth top
    // the hall
    const X0 = -2.4, X1 = 4.15, Z0 = -3.6, Z1 = 2.0
    const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, W = X1 - X0, D = Z1 - Z0
    const G = 3.6 // ground storey top
    const J = 0.35 // jetty
    const EAVE = 6.5, RIDGE = 10.2
    // the tower
    const TX = -2.85, TZ = 0.6, TS = 3.2, TTOP = 10.6
    // the cross wing over the porch
    const WX = 1.1, WW = 3.0, WZ1 = Z1 + J + 0.95

    // ---- plinth, porch floor and steps
    await k.box('stone', [9.8, P, 6.7], [0, 0, -0.75], {bevel: 0.07})
    await k.box('stone', [WW + 0.6, P, WZ1 - Z1 + 0.2], [WX, 0, (Z1 + WZ1) / 2 + 0.1], {bevel: 0.06})
    await k.box('stone', [WW - 0.2, P * 0.66, 0.45], [WX, 0, WZ1 + 0.42], {bevel: 0.05})
    await k.box('stone', [WW - 0.2, P * 0.33, 0.45], [WX, 0, WZ1 + 0.84], {bevel: 0.05})

    // ---- ground storey: stone, a plinth course, corner quoins
    await k.box('stone', [W, G - P, D], [cx, P, cz], {bevel: 0.05})
    await k.box('stone', [W + 0.24, 0.35, D + 0.24], [cx, P, cz], {bevel: 0.06})
    for (const [x, z] of [[X1, Z1], [X1, Z0]])
        for (let i = 0; i < 3; i++)
            await k.box('stone', [0.62, 0.5, 0.62], [x - 0.27, P + 0.5 + i * 0.95, z + (z > 0 ? -0.27 : 0.27)], {bevel: 0.05})

    // ---- upper storey: jettied plaster with its gable ends, jetty beams, frame
    await k.gableWall('plaster', {w: W + J, d: D + 2 * J, y0: G, eave: EAVE, ridge: RIDGE - 0.4, at: [cx + J / 2, 0, cz]})
    const zf = Z1 + J, zb = Z0 - J, xr = X1 + J
    await k.box('timber', [W + J + 0.1, 0.3, 0.3], [cx + J / 2, G - 0.05, zf - 0.1], {bevel: 0.04})
    await k.box('timber', [W + J + 0.1, 0.3, 0.3], [cx + J / 2, G - 0.05, zb + 0.1], {bevel: 0.04})
    await k.box('timber', [0.3, 0.3, D + 2 * J + 0.1], [xr - 0.1, G - 0.05, cz], {bevel: 0.04})
    // joist ends under the jetty, front and right
    for (let x = X0 + 2.6; x < X1; x += 0.55) if (x < WX - WW / 2 - 0.2 || x > WX + WW / 2 + 0.2)
        await k.box('timber', [0.16, 0.16, J + 0.1], [x, G - 0.2, Z1 + J / 2], {bevel: 0})
    for (let z = Z0 + 0.3; z < Z1; z += 0.55) await k.box('timber', [J + 0.1, 0.16, 0.16], [X1 + J / 2, G - 0.2, z], {bevel: 0})
    // posts, top plates and braces on the faces the camera sees (front and right), and a few at the back
    const T = 0.24
    for (const [x, z] of [[xr, zf], [xr, zb], [X0 + 1.0, zf]])
        await k.box('timber', [T + 0.04, EAVE - G, T + 0.04], [x - 0.08, G + 0.2, z + (z > 0 ? -0.08 : 0.08)], {bevel: 0.03})
    await k.box('timber', [W + J + 0.1, T, T], [cx + J / 2, EAVE - T, zf - 0.06], {bevel: 0.03})
    await k.box('timber', [T, T, D + 2 * J + 0.1], [xr - 0.06, EAVE - T, cz], {bevel: 0.03})
    await k.box('timber', [W + J, 0.2, 0.2], [cx + J / 2, 4.95, zf + 0.0], {bevel: 0})
    await k.box('timber', [0.2, 0.2, D + 2 * J], [xr + 0.0, 4.95, cz], {bevel: 0})
    for (const x of [WX + WW / 2 + 0.25, xr - 1.3]) await k.box('timber', [0.2, EAVE - G - 0.2, 0.2], [x, G + 0.2, zf + 0.02], {bevel: 0})
    for (const z of [zf - 1.7, cz, zb + 1.7]) await k.box('timber', [0.2, EAVE - G - 0.2, 0.2], [xr + 0.02, G + 0.2, z], {bevel: 0})
    // braces (a K under the mid rail) on the right end
    for (const [z0, z1] of [[zf - 0.2, zf - 1.6], [zb + 0.2, zb + 1.6]]) await k.beam('timber', [xr + 0.03, G + 0.3, z0], [xr + 0.03, 4.9, z1], 0.18, {bevel: 0})
    // gable of the right end: a collar, a king post and two struts
    await k.box('timber', [0.22, 0.22, D * 0.75], [xr + 0.03, 7.6, cz], {bevel: 0.02})
    await k.box('timber', [0.22, RIDGE - EAVE - 0.7, 0.22], [xr + 0.03, EAVE, cz], {bevel: 0})
    for (const sg of [-1, 1]) await k.beam('timber', [xr + 0.03, 7.7, cz + sg * 0.15], [xr + 0.03, 8.9, cz + sg * 1.0], 0.18, {bevel: 0})

    // ---- windows
    await k.window({at: [X1 - 1.0, 1.35, Z1], w: 0.8, h: 1.3, frame: 'stone', sill: 'stone', cross: false})
    await k.window({at: [X1, 1.35, cz - 1.4], face: 'x', w: 0.8, h: 1.3, frame: 'stone', sill: 'stone', cross: false})
    await k.window({at: [X1, 1.35, cz + 1.4], face: 'x', w: 0.8, h: 1.3, frame: 'stone', sill: 'stone', cross: false})
    await k.window({at: [xr - 0.65, 4.3, zf], w: 0.85, h: 1.25, shutters: 'team'})
    for (const z of [cz - 1.65, cz + 1.65]) await k.window({at: [xr, 4.3, z], face: 'x', w: 0.85, h: 1.25})
    await k.window({at: [xr, 7.85, cz], face: 'x', w: 0.6, h: 0.75, cross: false})
    await k.window({at: [X0 + 0.3, 4.3, zf], w: 0.7, h: 1.25})

    // ---- main roof: tile slab, courses, a ridge, and a chimney at the back right
    const roof = {w: W + J, d: D + 2 * J, eave: EAVE + 0.15, ridge: RIDGE, over: 0.6, at: [cx + J / 2, 0, cz]}
    await k.gableRoof('roof-tile', {...roof, t: 0.32, bevel: 0.05})
    await k.roofCourses('roof-tile', {...roof, n: 4, tb: 0.13, bevel: 0.025})
    await k.beam('team', [X0 - 0.5, RIDGE + 0.04, cz], [xr + 0.6 * 0.8 + 0.05, RIDGE + 0.04, cz], 0.42, {bevel: 0.06})
    await k.box('stone', [1.0, RIDGE + 1.3 - G, 1.0], [X1 - 1.2, G, Z0 + 0.9], {bevel: 0.05})
    await k.box('stone', [1.2, 0.22, 1.2], [X1 - 1.2, RIDGE + 1.3, Z0 + 0.9], {bevel: 0.05})

    // ---- cross wing over the porch: plaster gable on the upper storey, its own roof, a team crest
    const wcz = (Z1 - 0.6 + WZ1) / 2, wlen = WZ1 - (Z1 - 0.6)
    const WEAVE = EAVE, WRIDGE = 9.2
    await k.gableWall('plaster', {axis: 'z', w: wlen, d: WW, y0: G, eave: WEAVE, ridge: WRIDGE - 0.4, at: [WX, 0, wcz]})
    await k.box('timber', [WW + 0.15, 0.34, 0.34], [WX, G - 0.1, WZ1 - 0.12], {bevel: 0.04})
    for (const sg of [-1, 1]) {
        await k.box('timber', [0.3, WEAVE - G, 0.3], [WX + sg * (WW / 2 - 0.1), G, WZ1 - 0.1], {bevel: 0.03})
        await k.box('timber', [0.26, 0.3, wlen - 0.2], [WX + sg * (WW / 2 - 0.1), G - 0.05, wcz + 0.1], {bevel: 0.03})
    }
    await k.box('timber', [WW + 0.1, T, T], [WX, WEAVE - T, WZ1 - 0.06], {bevel: 0.03})
    const wroof = {axis: 'z', w: wlen, d: WW, eave: WEAVE + 0.15, ridge: WRIDGE, over: 0.5, at: [WX, 0, wcz]}
    await k.gableRoof('roof-tile', {...wroof, t: 0.3, bevel: 0.05})
    await k.roofCourses('roof-tile', {...wroof, n: 3, tb: 0.12, bevel: 0.025})
    await k.beam('roof-tile', [WX, WRIDGE + 0.03, Z1 - 0.6], [WX, WRIDGE + 0.03, WZ1 + 0.45], 0.32, {bevel: 0.05})
    // the crest: a team shield on an iron-rimmed board in the gable, and a window under it
    const shield = [[-0.55, 0.0], [0.55, 0.0], [0.55, -0.7], [0.0, -1.25], [-0.55, -0.7]].map(([x, y]) => [x, y + 8.15])
    await k.prism('iron', 'z', shield.map(([x, y]) => [x * 1.18, 8.15 + (y - 8.15) * 1.14 + 0.08]), WZ1 - 0.01, WZ1 + 0.07, {at: [WX, 0, 0], bevel: 0.02})
    await k.prism('team', 'z', shield, WZ1 + 0.05, WZ1 + 0.15, {at: [WX, 0, 0], bevel: 0.025})
    await k.box('iron', [0.16, 0.55, 0.06], [WX, 7.35, WZ1 + 0.16], {bevel: 0})
    await k.box('iron', [0.55, 0.16, 0.06], [WX, 7.55, WZ1 + 0.16], {bevel: 0})
    await k.window({at: [WX, 4.35, WZ1], w: 1.2, h: 1.2, shutters: 'team'})

    // ---- porch: two big posts with knee braces carry the wing; the double doors in the hall wall
    for (const sg of [-1, 1]) {
        const x = WX + sg * (WW / 2 - 0.1)
        await k.box('timber', [0.34, G - P - 0.1, 0.34], [x, P, WZ1 - 0.1], {bevel: 0.04})
        await k.box('stone', [0.5, 0.3, 0.5], [x, P, WZ1 - 0.1], {bevel: 0.04})
        await k.beam('timber', [x, G - 1.0, WZ1 - 0.1], [x - sg * 0.8, G - 0.1, WZ1 - 0.1], 0.2, {bevel: 0.02})
    }
    await k.door({x: WX, y0: P, z: Z1 + 0.02, w: 1.8, h: 2.6, leaf: 'timber', frame: 'stone'})
    await k.box('timber', [0.06, 2.5, 0.06], [WX, P, Z1 + 0.11], {bevel: 0}) // the leaves' meeting line

    // ---- tower
    const tf = TZ + TS / 2, tr = TX + TS / 2
    await k.box('stone', [TS + 0.5, 1.2, TS + 0.5], [TX, P, TZ], {bevel: 0.08})
    await k.box('stone', [TS, TTOP - P, TS], [TX, P, TZ], {bevel: 0.06})
    for (const y of [G, 7.3]) await k.box('stone', [TS + 0.24, 0.28, TS + 0.24], [TX, y, TZ], {bevel: 0.05})
    await k.box('stone', [TS + 0.5, 0.36, TS + 0.5], [TX, TTOP - 0.1, TZ], {bevel: 0.06})
    // corbels under the cornice on the faces the camera sees
    for (let i = -2; i <= 2; i++) {
        await k.box('stone', [0.26, 0.42, 0.3], [TX + i * 0.62, TTOP - 0.55, tf + 0.1], {bevel: 0.04})
        await k.box('stone', [0.3, 0.42, 0.26], [tr + 0.1, TTOP - 0.55, TZ + i * 0.62], {bevel: 0.04})
    }
    // tower windows: slits on the front, a doorway at the foot
    for (const y of [4.6]) await k.window({at: [TX, y, tf], w: 0.42, h: 1.2, frame: 'stone', sill: 'stone', cross: false, ft: 0.16})
    await k.window({at: [tr + 0.0, 7.9, TZ + 0.35], face: 'x', w: 0.42, h: 1.2, frame: 'stone', sill: 'stone', cross: false, ft: 0.16})
    // belfry: four corner piers, a band, the bell on its beam
    const BF0 = TTOP + 0.26, BF1 = BF0 + 2.1
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
        await k.box('stone', [0.62, BF1 - BF0, 0.62], [TX + sx * (TS / 2 - 0.31), BF0, TZ + sz * (TS / 2 - 0.31)], {bevel: 0.05})
    await k.box('stone', [TS + 0.3, 0.38, TS + 0.3], [TX, BF1, TZ], {bevel: 0.06})
    await k.box('timber', [TS - 0.4, 0.26, 0.26], [TX, BF1 - 0.5, TZ], {bevel: 0.03})
    await k.lathe('iron', [[0, 0], [0.62, 0], [0.6, 0.12], [0.46, 0.4], [0.38, 0.85], [0.3, 1.0], [0.1, 1.08], [0, 1.08]], [TX, BF1 - 1.62, TZ], {seg: 12})
    // a low timber rail between the piers, front and right
    await k.box('timber', [TS - 1.2, 0.18, 0.18], [TX, BF0 + 0.75, tf - 0.2], {bevel: 0.02})
    await k.box('timber', [0.18, 0.18, TS - 1.2], [tr - 0.2, BF0 + 0.75, TZ], {bevel: 0.02})
    // the roof: a tiled pyramid with an overhang, a finial and a flag
    const RT = BF1 + 0.38
    {
        const hw0 = TS / 2 + 0.55, Hh = 3.3, n = 3
        for (let i = 0; i < n; i++) {
            const r0 = hw0 * (1 - i / n) + (i ? 0.12 : 0), r1 = hw0 * (1 - (i + 1) / n)
            await k.pyramid('roof-tile', r0, Hh / n + (i < n - 1 ? 0.08 : 0), [TX, RT - 0.05 + i * Hh / n, TZ], {rTop: i < n - 1 ? r1 * Math.SQRT2 : 0})
        }
    }
    await k.box('roof-tile', [TS + 1.1, 0.24, TS + 1.1], [TX, RT - 0.2, TZ], {bevel: 0.05})
    await k.beam('timber', [TX, RT + 2.4, TZ], [TX, RT + 4.9, TZ], 0.1, {bevel: 0})
    await k.banner('team', {at: [TX, RT + 4.75, TZ + 0.66], w: 1.15, h: 0.75, rotY: Math.PI / 2, bar: null, t: 0.06})
    // long team banners on the tower front and on the hall's right end
    await k.banner('team', {at: [TX, TTOP - 0.5, tf + 0.08], w: 1.05, h: 2.8, trim: 'iron', t: 0.06})
    await k.banner('team', {at: [X1 + 0.08, G - 0.35, cz], w: 0.95, h: 2.2, rotY: Math.PI / 2, trim: 'iron', t: 0.06})

    // ---- props: a notice board left of the porch, barrels and a crate right of it
    const nx = -0.9, nz = Z1 + 1.1
    for (const sg of [-1, 1]) await k.box('timber', [0.14, 2.5, 0.14], [nx + sg * 0.5, 0, nz], {bevel: 0.02})
    await k.box('timber', [1.2, 0.8, 0.08], [nx, 1.25, nz + 0.08], {bevel: 0.02})
    for (const [x, y] of [[-0.25, 1.62], [0.2, 1.45], [-0.1, 1.35]]) await k.box('plaster', [0.3, 0.36, 0.04], [nx + x, y - 0.12, nz + 0.14], {bevel: 0, rot: [0, 0, x * 0.3]})
    await k.prism('roof-tile', 'x', [[-0.3, 2.45], [0, 2.7], [0.3, 2.45], [0.3, 2.33], [0, 2.56], [-0.3, 2.33]], nx - 0.75, nx + 0.75, {at: [0, 0, nz], bevel: 0.02})
    await k.barrel([WX + WW / 2 + 0.6, P, Z1 + 0.25], {r: 0.3, h: 0.8, wood: 'timber', seg: 9})
    await k.barrel([WX + WW / 2 + 1.25, P, Z1 + 0.2], {r: 0.3, h: 0.8, wood: 'timber', seg: 9})
    await k.crate([X1 - 0.15, 0, Z1 + 1.15], {s: 0.6, mat: 'timber', frame: 'timber', rotY: 0.3})

    await k.done('town-hall')
}
