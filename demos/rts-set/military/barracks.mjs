/**
 * barracks (military set, README spec): 4x4 tiles (8 x 8 m). A long stone hall with a steep tiled roof and a
 * cross-gabled entrance bay carrying the shield-and-swords crest, a crenellated tower with a flag at its east end, and a
 * palisade-fenced training yard in front: weapon rack, training dummy, pell, hay, team banners and pennants.
 * Moving parts: the two yard gate leaves `barracks-gate-l/r` (pivot at the hinge).
 */
import {finish} from '../lib.mjs'
import {Kit, gableProfile, bannerOutline, heaterOutline} from './kit.mjs'

const PI = Math.PI
const TAN = Math.tan(45 * PI / 180) // roof pitch 45 degrees

export default async s => {
    const k = new Kit(s, 'bk')
    await k.begin()

    // ---- hall --------------------------------------------------------------------------------------------------
    k.label = 'hall'
    const H = {x0: -3.7, x1: 1.5, z0: -3.5, z1: -0.6} // wall outer faces
    const hx = (H.x0 + H.x1) / 2, hz = (H.z0 + H.z1) / 2, hw = H.x1 - H.x0, hd = H.z1 - H.z0
    const plinthY = 0.35, wallTop = 3.0, plateTop = wallTop + 0.22
    await k.box('stone', [hw + 0.5, plinthY, hd + 0.5], [hx, plinthY / 2, hz], {bevel: 0.06})
    await k.box('stone', [hw, wallTop - plinthY, hd], [hx, (plinthY + wallTop) / 2, hz], {bevel: 0.05})
    await k.box('timber', [hw + 0.16, 0.24, hd + 0.16], [hx, wallTop + 0.1, hz], {bevel: 0.04})
    // corner buttresses (low enough to stay under the eaves)
    for (const [x, z] of [[H.x0, H.z1], [H.x0, H.z0], [H.x1 - 0.1, H.z1]]) {
        await k.box('stone', [0.5, 2.0, 0.5], [x, plinthY + 1.0, z], {bevel: 0.06})
        await k.box('stone', [0.4, 0.22, 0.4], [x, plinthY + 2.1, z], {bevel: 0.05})
    }

    // entrance bay: a cross-gabled porch in front of the hall, the door in its gable wall
    const doorX = -1.3, bw = 2.8, bayBack = H.z1 - 0.3, bayFront = H.z1 + 1.1
    const bayZ = (bayBack + bayFront) / 2, bd = bayFront - bayBack
    await k.box('stone', [bw + 0.5, plinthY, bd + 0.25], [doorX, plinthY / 2, bayZ + 0.12], {bevel: 0.06})
    await k.box('stone', [bw, wallTop - plinthY, bd], [doorX, (plinthY + wallTop) / 2, bayZ], {bevel: 0.05, name: 'bk-bay'})
    await k.box('timber', [bw + 0.16, 0.24, bd + 0.08], [doorX, wallTop + 0.1, bayZ + 0.04], {bevel: 0.04})
    const doorW = 1.6, doorH = 2.4, spring = plinthY + doorH - doorW / 2
    await k.run({op: 'primitive', type: 'cube', name: 'cut-door', width: doorW, height: spring - plinthY + 0.01, depth: 0.5,
        position: [doorX, (plinthY + spring) / 2, bayFront]})
    await k.run({op: 'primitive', type: 'cylinder', name: 'cut-arch', radius: doorW / 2, depth: 0.5, axis: 'z', segments: 12,
        position: [doorX, spring, bayFront]})
    await k.run({op: 'boolean', object: 'bk-bay', with: ['cut-door', 'cut-arch']})
    // door leaves set back in the opening, iron straps, a ring of voussoirs proud of the wall, a step
    const doorZ = bayFront - 0.16
    await k.plate('timber', [[-doorW / 2, 0], [doorW / 2, 0], [doorW / 2, doorH - doorW / 2],
        ...Array.from({length: 5}, (_, i) => { const a = PI * (i + 1) / 6; return [doorW / 2 * Math.cos(a), doorH - doorW / 2 + doorW / 2 * Math.sin(a)] }),
        [-doorW / 2, doorH - doorW / 2]], 0.12, [doorX, plinthY, doorZ], {bevel: 0.02})
    for (const y of [0.55, 1.55]) await k.box('iron', [doorW - 0.1, 0.1, 0.05], [doorX, plinthY + y, doorZ + 0.08], {bevel: 0})
    await k.box('iron', [0.06, doorH - 0.15, 0.05], [doorX, plinthY + (doorH - 0.15) / 2, doorZ + 0.08], {bevel: 0})
    const ringR = doorW / 2 + 0.15
    for (let i = 0; i <= 6; i++) {
        const a = PI * i / 6
        await k.box('stone', [0.34, 0.3, 0.16], [doorX + ringR * Math.cos(a), spring + ringR * Math.sin(a), bayFront + 0.05],
            {rot: [0, 0, a + PI / 2], bevel: 0.035})
    }
    for (const sx of [-1, 1]) await k.box('stone', [0.32, spring - plinthY, 0.16], [doorX + sx * ringR, (plinthY + spring) / 2, bayFront + 0.05], {bevel: 0.035})
    await k.box('stone', [doorW + 0.8, 0.18, 0.6], [doorX, 0.09, bayFront + 0.35], {bevel: 0.04})

    // ---- roofs: steep tile gables with stepped courses, seated on the wall plates ---------------------------------
    k.label = 'roof'
    const t = 0.24, tv = t / Math.cos(Math.atan(TAN))
    // a roof whose underside passes the wall plate's outer edge at `wallHalf + 0.08`, overhang `over`
    const roofFor = (wallHalf, over) => {
        const half = wallHalf + over
        const eaveY = plateTop + tv - (over - 0.08) * TAN
        return {half, eaveY, ridgeY: eaveY + half * TAN, under: d => eaveY - tv + (half - d) * TAN}
    }
    const M = roofFor(hd / 2, 0.45)
    const roofX0 = H.x0 - 0.28, roofX1 = H.x1 + 0.3
    await k.prism('roof-tile', gableProfile(M.half, M.eaveY, M.ridgeY, t, {courses: 5, step: 0.07}).map(([z, y]) => [z + hz, y]), roofX0, roofX1)
    await k.box('timber', [roofX1 - roofX0 + 0.15, 0.22, 0.3], [(roofX0 + roofX1) / 2, M.ridgeY + 0.02, hz], {bevel: 0.05})
    for (const sz of [-1, 1]) await k.beam('timber', [roofX0 + 0.05, M.eaveY - 0.1, hz + sz * M.half], [roofX0 + 0.05, M.ridgeY - 0.06, hz], 0.12, {h: 0.24})
    // west gable infill (stone) with a round vent
    await k.prism('stone', [[hz - hd / 2, wallTop], [hz + hd / 2, wallTop], [hz + hd / 2, M.under(hd / 2) - 0.03], [hz, M.under(0) - 0.03],
        [hz - hd / 2, M.under(hd / 2) - 0.03]], H.x0, H.x0 + 0.3)
    await k.post('timber', 0.34, 0.1, [H.x0 + 0.04, wallTop + 0.85, hz], {segments: 10, rot: [0, 0, PI / 2], chamfer: 0.03})
    await k.post('iron', 0.24, 0.06, [H.x0 - 0.0, wallTop + 0.85, hz], {segments: 10, rot: [0, 0, PI / 2], chamfer: 0})
    // bay roof, ridge along z, running back into the main roof
    const B = roofFor(bw / 2, 0.4)
    const bz0 = hz + 0.1, bz1 = bayFront + 0.45
    await k.prism('roof-tile', gableProfile(B.half, B.eaveY, B.ridgeY, t, {courses: 4, step: 0.07}), -bz1, -bz0,
        {rotY: PI / 2, pos: [doorX, 0, 0]})
    await k.box('timber', [0.3, 0.22, bz1 - bz0 + 0.1], [doorX, B.ridgeY + 0.02, (bz0 + bz1) / 2 + 0.05], {bevel: 0.05})
    for (const sx of [-1, 1]) await k.beam('timber', [doorX + sx * B.half, B.eaveY - 0.1, bz1 + 0.02], [doorX, B.ridgeY - 0.06, bz1 + 0.02], 0.12, {h: 0.24})
    // bay gable infill
    await k.plate('stone', [[-bw / 2, wallTop - 0.05], [bw / 2, wallTop - 0.05], [bw / 2, B.under(bw / 2) - 0.03], [0, B.under(0) - 0.03],
        [-bw / 2, B.under(bw / 2) - 0.03]], 0.3, [doorX, 0, bayFront - 0.15])

    // ---- facade: crest on the bay gable, banners either side of the bay -------------------------------------------
    k.label = 'facade'
    // timber truss in the bay gable: tie beam, king post, two struts
    await k.box('timber', [bw - 0.1, 0.2, 0.14], [doorX, wallTop + 0.3, bayFront + 0.04], {bevel: 0.03})
    await k.box('timber', [0.18, B.under(0) - wallTop - 0.45, 0.14], [doorX, (wallTop + 0.4 + B.under(0) - 0.05) / 2, bayFront + 0.04], {bevel: 0.03})
    for (const sx of [-1, 1]) await k.beam('timber', [doorX + sx * 0.08, wallTop + 0.45, bayFront + 0.04], [doorX + sx * 0.75, B.under(0.75) - 0.12, bayFront + 0.04], 0.14, {h: 0.14, bevel: 0})
    for (const x of [-3.07, 0.72]) {
        await k.rod('timber', [x - 0.4, 2.85, H.z1 + 0.12], [x + 0.4, 2.85, H.z1 + 0.12], 0.04, {segments: 5})
        await k.plate('team', bannerOutline(0.6, 1.7, 0.28), 0.05, [x, 2.85, H.z1 + 0.08])
    }

    // ---- tower ---------------------------------------------------------------------------------------------------
    k.label = 'tower'
    const T = {x: 2.55, z: -2.45, w: 2.4, top: 6.0}
    await k.box('stone', [T.w + 0.3, plinthY, T.w + 0.3], [T.x, plinthY / 2, T.z], {bevel: 0.06})
    await k.box('stone', [T.w + 0.2, 0.9, T.w + 0.2], [T.x, plinthY + 0.45, T.z], {bevel: 0.06})
    await k.box('stone', [T.w, T.top - plinthY, T.w], [T.x, (T.top + plinthY) / 2, T.z], {bevel: 0.05, name: 'bk-tower'})
    const slit = (i, pos, along) => k.run({op: 'primitive', type: 'cube', name: `cut-tslit-${i}`,
        width: along === 'x' ? 0.5 : 0.3, height: 1.1, depth: along === 'x' ? 0.3 : 0.5, position: pos})
    await slit(1, [T.x, 2.3, T.z + T.w / 2], 'z')
    await slit(2, [T.x + T.w / 2, 4.5, T.z], 'x')
    await slit(3, [T.x + T.w / 2, 2.3, T.z], 'x')
    await k.run({op: 'boolean', object: 'bk-tower', with: ['cut-tslit-1', 'cut-tslit-2', 'cut-tslit-3']})
    // the crest on the tower's yard face: a team heater shield over crossed swords
    const crestY = 4.75, cz = T.z + T.w / 2
    for (const sx of [-1, 1]) {
        await k.box('iron', [1.5, 0.12, 0.06], [T.x, crestY - 0.35, cz + 0.04], {rot: [0, 0, sx * PI / 4], bevel: 0})
        await k.box('iron', [0.1, 0.34, 0.08], [T.x + sx * 0.44, crestY - 0.35 - 0.44, cz + 0.05], {rot: [0, 0, -sx * PI / 4], bevel: 0})
        await k.box('timber', [0.1, 0.3, 0.08], [T.x + sx * 0.6, crestY - 0.35 - 0.6, cz + 0.05], {rot: [0, 0, sx * PI / 4], bevel: 0})
    }
    await k.plate('team', heaterOutline(0.9, 1.1), 0.12, [T.x, crestY + 0.15, cz + 0.1], {bevel: 0.025})
    await k.plate('iron', heaterOutline(0.34, 0.42), 0.05, [T.x, crestY - 0.1, cz + 0.18], {bevel: 0})
    // quoins on the three corners the camera sees, and a string course
    for (const [cx, cz] of [[1, 1], [-1, 1], [1, -1]]) for (let i = 0; i < 5; i++) {
        const y = plinthY + 1.2 + i * 0.85
        const big = i % 2 === 0
        await k.box('stone', big ? [0.62, 0.4, 0.3] : [0.3, 0.4, 0.62],
            [T.x + cx * (T.w / 2 - (big ? 0.31 : 0.15) + 0.04), y, T.z + cz * (T.w / 2 - (big ? 0.15 : 0.31) + 0.04)], {bevel: 0})
    }
    await k.box('stone', [T.w + 0.14, 0.16, T.w + 0.14], [T.x, 3.55, T.z], {bevel: 0.03})
    // corbels, parapet and merlons
    const P = T.w + 0.5
    for (let side = 0; side < 4; side++) for (let i = 0; i < 3; i++) {
        const u = -T.w / 2 + 0.35 + i * (T.w - 0.7) / 2
        const [cx, cz] = [[u, T.w / 2], [T.w / 2, u], [u, -T.w / 2], [-T.w / 2, u]][side]
        await k.box('stone', side % 2 ? [0.36, 0.34, 0.24] : [0.24, 0.34, 0.36], [T.x + cx, T.top - 0.12, T.z + cz], {bevel: 0})
    }
    await k.box('stone', [P, 0.55, P], [T.x, T.top + 0.275, T.z], {bevel: 0.06})
    const m = P / 2 - 0.25
    for (const [cx, cz] of [[-m, -m], [0, -m], [m, -m], [m, 0], [m, m], [0, m], [-m, m], [-m, 0]]) {
        await k.box('stone', [0.5, 0.6, 0.5], [T.x + cx, T.top + 0.55 + 0.3, T.z + cz], {bevel: 0.05})
    }
    const poleTop = T.top + 2.9
    await k.rod('timber', [T.x, T.top + 0.5, T.z], [T.x, poleTop, T.z], 0.06, {segments: 6})
    await k.lathe('iron', [[0, 0], [0.1, 0], [0.1, 0.05], [0, 0.18]], [T.x, poleTop, T.z], {segments: 6})
    await k.plate('team', [[0, 0], [1.25, -0.3], [1.02, -0.45], [1.25, -0.62], [0, -0.85]], 0.05, [T.x + 0.05, poleTop - 0.08, T.z], {bevel: 0.015})

    // ---- yard: palisade fence with a gate ------------------------------------------------------------------------
    k.label = 'fence'
    const F = {x: 3.75, zf: 3.7, zb: -0.75, h: 1.35}
    const gateHalf = 1.15
    const postAt = (x, z, h = F.h) => k.lathe('timber', [[0, 0], [0.11, 0], [0.11, h - 0.18], [0, h]], [x, 0, z], {segments: 4, rot: [0, PI / 4, 0]})
    const fenceRun = async(a, b, n) => {
        for (let i = 0; i <= n; i++) await postAt(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
        for (const y of [0.42, 0.95]) await k.beam('timber', [a[0], y, a[1]], [b[0], y, b[1]], 0.08, {h: 0.13, extend: 0.08, bevel: 0})
    }
    await fenceRun([-F.x, F.zf], [-gateHalf - 0.1, F.zf], 2)
    await fenceRun([gateHalf + 0.1, F.zf], [F.x, F.zf], 2)
    await fenceRun([-F.x, F.zb], [-F.x, F.zf], 3)
    await fenceRun([F.x, T.z + T.w / 2 + 0.25], [F.x, F.zf], 3)
    for (const sx of [-1, 1]) {
        const x = sx * gateHalf
        await k.box('stone', [0.55, 0.3, 0.55], [x, 0.15, F.zf], {bevel: 0.05})
        await k.box('timber', [0.26, 3.1, 0.26], [x, 0.3 + 1.55, F.zf], {bevel: 0.04})
        await k.lathe('timber', [[0, 0], [0.2, 0], [0.2, 0.06], [0, 0.32]], [x, 3.4, F.zf], {segments: 4, rot: [0, PI / 4, 0]})
        await k.beam('timber', [x, 3.05, F.zf], [x + sx * 0.75, 3.05, F.zf], 0.1, {h: 0.12, bevel: 0})
        await k.plate('team', bannerOutline(0.5, 1.35, 0.25), 0.05, [x + sx * 0.45, 3.0, F.zf])
    }
    // gate leaves (moving): plank leaves hinged on the gate posts, standing open into the yard
    const leaf = async sx => {
        const hinge = [sx * (gateHalf - 0.13), 0, F.zf]
        const w = gateHalf - 0.15
        const parts = []
        for (let i = 0; i < 3; i++) {
            const x = hinge[0] - sx * (w / 6 + i * w / 3)
            parts.push(await k.lathe('timber', [[0, 0], [0.13, 0], [0.13, 1.25], [0, 1.42]], [x, 0.05, F.zf], {segments: 4, rot: [0, PI / 4, 0]}))
        }
        for (const y of [0.35, 1.0]) parts.push(await k.box('timber', [w, 0.14, 0.08], [hinge[0] - sx * w / 2, y, F.zf - 0.1], {bevel: 0.025}))
        parts.push(await k.beam('timber', [hinge[0] - sx * 0.08, 0.38, F.zf - 0.1], [hinge[0] - sx * (w - 0.08), 0.98, F.zf - 0.1], 0.08, {h: 0.12, bevel: 0}))
        const name = `barracks-gate-${sx < 0 ? 'l' : 'r'}`
        await k.group(name, parts, hinge)
        await k.run({op: 'transform', object: name, rotate: [0, -sx * 100 * PI / 180, 0], pivot: hinge})
    }
    await leaf(-1)
    await leaf(1)

    // ---- yard props ----------------------------------------------------------------------------------------------
    // weapon rack along the west fence: A-frame ends, rails, spears and swords, shields at its foot
    k.label = 'rack'
    const R = {x: -3.05, z0: 0.6, z1: 2.4}
    for (const z of [R.z0, R.z1]) for (const sx of [-1, 1]) await k.beam('timber', [R.x + sx * 0.35, 0, z], [R.x, 1.6, z], 0.1, {h: 0.12, bevel: 0.02})
    await k.beam('timber', [R.x, 1.5, R.z0 - 0.1], [R.x, 1.5, R.z1 + 0.1], 0.1, {h: 0.12, bevel: 0.02})
    await k.beam('timber', [R.x + 0.2, 0.55, R.z0], [R.x + 0.2, 0.55, R.z1], 0.08, {h: 0.1, bevel: 0})
    for (let i = 0; i < 4; i++) {
        const z = R.z0 + 0.3 + i * 0.4
        const foot = [R.x + 0.45, 0, z], top = [R.x - 0.1, 2.35, z]
        await k.rod('timber', foot, top, 0.035, {segments: 4})
        const u = [top[0] - foot[0], top[1] - foot[1]], L = Math.hypot(...u)
        await k.rod('iron', top, [top[0] + u[0] / L * 0.32, top[1] + u[1] / L * 0.32, z], 0.07, {segments: 4, r2: 0.005})
    }
    for (const z of [R.z0 + 0.5, R.z1 - 0.5]) {
        await k.box('iron', [0.1, 0.95, 0.04], [R.x + 0.28, 0.6, z], {bevel: 0, rot: [0, PI / 2, 0.12]})
        await k.box('iron', [0.08, 0.06, 0.32], [R.x + 0.22, 1.1, z], {bevel: 0})
        await k.box('timber', [0.06, 0.22, 0.06], [R.x + 0.2, 1.25, z], {bevel: 0})
    }
    for (const z of [R.z0 + 0.45, R.z0 + 1.35]) {
        const lean = -PI / 2 + 0.25
        await k.lathe('team', [[0, 0], [0.4, 0], [0.4, 0.06], [0.3, 0.1], [0, 0.1]], [R.x + 0.62, 0.42, z], {segments: 10, rot: [0, 0, lean]})
        await k.lathe('iron', [[0, 0], [0.11, 0], [0, 0.09]], [R.x + 0.62 + 0.1 * Math.cos(0.25), 0.42 + 0.1 * Math.sin(0.25), z], {segments: 6, rot: [0, 0, lean]})
    }

    // training dummy: cross foot, post, straw body and head, arm with a team shield and a wooden sword, iron pot helm
    k.label = 'dummy'
    const Dm = {x: 1.0, z: 1.7}
    await k.box('timber', [1.1, 0.16, 0.18], [Dm.x, 0.08, Dm.z], {bevel: 0.03})
    await k.box('timber', [0.18, 0.16, 1.1], [Dm.x, 0.08, Dm.z], {bevel: 0.03})
    await k.post('timber', 0.09, 1.75, [Dm.x, 0.1, Dm.z], {segments: 6})
    await k.lathe('thatch', [[0, 0], [0.22, 0], [0.33, 0.2], [0.33, 0.45], [0.24, 0.64], [0, 0.7]], [Dm.x, 0.78, Dm.z], {segments: 8})
    for (const y of [0.98, 1.3]) await k.lathe('timber', [[0, 0], [0.35, 0], [0.35, 0.06], [0, 0.06]], [Dm.x, y, Dm.z], {segments: 8})
    await k.lathe('thatch', [[0, 0], [0.13, 0], [0.19, 0.1], [0.17, 0.24], [0, 0.32]], [Dm.x, 1.5, Dm.z], {segments: 8})
    await k.lathe('iron', [[0, 0], [0.27, 0], [0.27, 0.04], [0.2, 0.07], [0.19, 0.16], [0, 0.25]], [Dm.x, 1.66, Dm.z], {segments: 8})
    await k.beam('timber', [Dm.x - 0.6, 1.35, Dm.z], [Dm.x + 0.6, 1.35, Dm.z], 0.08, {h: 0.1, bevel: 0})
    await k.plate('team', heaterOutline(0.5, 0.62), 0.06, [Dm.x + 0.55, 1.5, Dm.z + 0.12], {rotY: 0.5})
    await k.box('timber', [0.07, 0.85, 0.05], [Dm.x - 0.6, 1.25, Dm.z + 0.1], {bevel: 0, rot: [0, 0, 0.3]})
    // practice pell on a stone, two iron bands
    k.label = 'pell'
    const Pl = {x: 2.6, z: 0.9}
    await k.box('stone', [0.5, 0.2, 0.5], [Pl.x, 0.1, Pl.z], {bevel: 0.05})
    await k.post('timber', 0.15, 1.55, [Pl.x, 0.2, Pl.z], {segments: 8, r2: 0.13})
    for (const y of [0.55, 1.3]) await k.lathe('iron', [[0, 0], [0.165, 0], [0.165, 0.06], [0, 0.06]], [Pl.x, y, Pl.z], {segments: 8})
    // a hay bale
    await k.box('thatch', [1.0, 0.5, 0.6], [2.6, 0.25, 2.9], {bevel: 0.08, rot: [0, 0.3, 0]})
    for (const dx of [-0.25, 0.25]) await k.box('timber', [0.05, 0.52, 0.62], [2.6 + dx * Math.cos(0.3), 0.25, 2.9 - dx * Math.sin(0.3)], {bevel: 0, rot: [0, 0.3, 0]})

    // ---- deliver -------------------------------------------------------------------------------------------------
    await k.checkSolids()
    await k.paintAll()
    await k.deliver('barracks', ['barracks-gate-*'])
    await finish(s)
}
