/**
 * units: weapons, shields and worn gear. Each weapon/shield builder makes one object with its grip at the origin
 * (weapons point +Y, a crossbow's muzzle +Z, a shield's face +Z), the same mesh the standalone GLBs export, so a unit
 * holds a copy placed in its fist (body.mjs `place`). Worn gear (helmets, hoods, quivers) is built in the local frame
 * of the part it rides on (its joint at the origin) and given that joint as its pivot.
 */
import {must} from '../lib.mjs'
import {rbox, cyl, lathe, ball, tube, prism, tmp, group, bake} from './body.mjs'

const turnTo = async(s, name, axis, angle) => { await must(s, {op: 'transform', object: name, angle, axis, pivot: [0, 0, 0]}); await bake(s, name) }

/** Arming sword, 1.0 m: diamond blade, bar guard, leather grip, round pommel. Grip centre at the origin. */
export async function sword(s, name, {blade = 'steel', fittings = 'iron', grip = 'leather', length = 0.78} = {}) {
    const p = []
    const b0 = 0.1, b1 = b0 + length
    const bl = await lathe(s, tmp(), {profile: [[0, b0], [0.046, b0 + 0.02], [0.04, b1 - 0.16], [0, b1]], seg: 4, sz: 0.48, mat: blade})
    p.push(bl)
    p.push(await rbox(s, tmp(), {size: [0.28, 0.05, 0.065], at: [0, 0.085, 0], bevel: 0.016, mat: fittings}))
    p.push(await cyl(s, tmp(), {r0: 0.026, r1: 0.022, y0: -0.1, y1: 0.07, seg: 6, mat: grip}))
    p.push(await ball(s, tmp(), {r: 0.045, at: [0, -0.125, 0], seg: 8, rings: 5, scale: [1, 0.9, 0.7], mat: fittings}))
    return group(s, name, p)
}

/** Bearded axe, 0.85 m: timber haft, iron head with the edge towards +Z. Grip at the origin (low on the haft). */
export async function axe(s, name, {haft = 'timber', head = 'iron', edge = 'steel', scale = 1} = {}) {
    const p = []
    const k = scale
    p.push(await cyl(s, tmp(), {r0: 0.028, r1: 0.032, y0: -0.16, y1: 0.68 * k, seg: 6, mat: haft}))
    p.push(await rbox(s, tmp(), {size: [0.075, 0.12, 0.1], at: [0, 0.58 * k, 0.0], bevel: 0.015, mat: head}))
    // the blade: a side-view outline (z forward, y up), extruded across x, then turned so the outline's x is +Z
    const sec = [[0.04, 0.53], [0.13, 0.46], [0.22, 0.41], [0.25, 0.52], [0.25, 0.68], [0.2, 0.74], [0.04, 0.64]].map(([z, y]) => [z, y * k + (1 - k) * 0.6])
    const bl = await prism(s, tmp(), {section: sec, z0: -0.022, z1: 0.022, mat: head})
    await turnTo(s, bl, 'y', -Math.PI / 2)
    p.push(bl)
    const ed = await prism(s, tmp(), {section: [[0.215, 0.42], [0.245, 0.4], [0.27, 0.52], [0.27, 0.69], [0.22, 0.77], [0.2, 0.74], [0.25, 0.68], [0.25, 0.52]].map(([z, y]) => [z, y * k + (1 - k) * 0.6]), z0: -0.012, z1: 0.012, mat: edge})
    await turnTo(s, ed, 'y', -Math.PI / 2)
    p.push(ed)
    return group(s, name, p)
}

/** Pick, 0.85 m: haft and a curved two-pointed iron head across Z. */
export async function pick(s, name, {haft = 'timber', head = 'iron'} = {}) {
    const p = []
    p.push(await cyl(s, tmp(), {r0: 0.028, r1: 0.032, y0: -0.16, y1: 0.68, seg: 6, mat: haft}))
    p.push(await tube(s, tmp(), {path: [[0, 0.5, -0.3], [0, 0.6, -0.15], [0, 0.64, 0], [0, 0.6, 0.15], [0, 0.5, 0.3]], r: 0.04, radii: [0.25, 0.8, 1.1, 0.8, 0.25], steps: 6, mat: head}))
    return group(s, name, p)
}

/** Spear, 2.7 m: shaft, a leaf head and a ferrule. Grip 0.85 m above the butt, at the origin. */
export async function spear(s, name, {shaft = 'timber', head = 'steel', ferrule = 'steel', below = 0.85, above = 1.6} = {}) {
    const p = []
    p.push(await cyl(s, tmp(), {r0: 0.026, r1: 0.024, y0: -below, y1: above, seg: 6, mat: shaft}))
    p.push(await lathe(s, tmp(), {profile: [[0, above - 0.04], [0.038, above + 0.02], [0.06, above + 0.12], [0, above + 0.34]], seg: 4, sz: 0.45, mat: head}))
    p.push(await cyl(s, tmp(), {r0: 0.036, r1: 0.032, y0: above - 0.08, y1: above + 0.02, seg: 6, mat: ferrule}))
    return group(s, name, p)
}

/** Flanged mace, 0.7 m: haft, an eight-flanged iron head and a knob. */
export async function mace(s, name, {haft = 'timber', head = 'iron'} = {}) {
    const p = []
    p.push(await cyl(s, tmp(), {r0: 0.027, r1: 0.03, y0: -0.14, y1: 0.48, seg: 6, mat: haft}))
    p.push(await ball(s, tmp(), {r: 0.04, at: [0, -0.16, 0], seg: 6, rings: 4, mat: head}))
    // star section along +z, turned to stand along +y
    const star = []
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 0.055 : 0.11; star.push([r * Math.cos(a), r * Math.sin(a)]) }
    const h = await prism(s, tmp(), {section: star, z0: -0.09, z1: 0.09, mat: head})
    await turnTo(s, h, 'x', -Math.PI / 2)
    await must(s, {op: 'transform', object: h, move: [0, 0.5, 0]}); await bake(s, h)
    p.push(h)
    p.push(await lathe(s, tmp(), {profile: [[0, 0.66], [0.04, 0.62], [0.06, 0.59], [0.06, 0.58], [0, 0.58]], seg: 8, mat: head}))
    return group(s, name, p)
}

/** Longbow, 1.5 m: a bent stave bulging to +Z, a string at -Z, a leather grip at the origin. */
export async function bow(s, name, {stave = 'timber', string = 'cloth', grip = 'leather', half = 0.74, draw = 0.2} = {}) {
    const p = []
    const pts = []
    for (let i = 0; i <= 8; i++) { const y = -half + i * half / 4; pts.push([0, y, -draw * (y / half) ** 2]) }
    p.push(await tube(s, tmp(), {path: pts, r: 0.032, radii: [0.5, 0.7, 0.85, 1, 1.1, 1, 0.85, 0.7, 0.5], steps: 6, mat: stave}))
    p.push(await tube(s, tmp(), {path: [[0, -half + 0.02, -draw + 0.005], [0, half - 0.02, -draw + 0.005]], r: 0.011, steps: 4, mat: string}))
    p.push(await cyl(s, tmp(), {r0: 0.04, y0: -0.07, y1: 0.07, seg: 6, mat: grip}))
    return group(s, name, p)
}

/** Crossbow, 0.75 m long: stock along +Z with the grip at the origin, a steel prod across X at the front, stirrup. */
export async function crossbow(s, name, {stock = 'timber', prod = 'iron', string = 'cloth'} = {}) {
    const p = []
    // stock: side outline (z forward, y up) extruded across x: a butt that drops behind the grip
    const st = await prism(s, tmp(), {section: [[-0.3, -0.02], [-0.3, -0.12], [-0.16, -0.08], [-0.04, -0.02], [0.5, -0.0], [0.5, 0.07], [-0.12, 0.07], [-0.3, 0.04]], z0: -0.035, z1: 0.035, mat: stock})
    await turnTo(s, st, 'y', -Math.PI / 2)
    // the grip under the stock: the hand closes round it at the origin
    p.push(st)
    p.push(await cyl(s, tmp(), {r0: 0.03, y0: -0.12, y1: 0.0, at: [0, -0.02], seg: 6, mat: stock}))
    // prod: a bent bar across x at the front, its tips swept back
    p.push(await tube(s, tmp(), {path: [[-0.34, 0.06, 0.38], [-0.2, 0.06, 0.45], [0, 0.06, 0.48], [0.2, 0.06, 0.45], [0.34, 0.06, 0.38]], r: 0.03, radii: [0.6, 0.9, 1.1, 0.9, 0.6], steps: 6, mat: prod}))
    p.push(await tube(s, tmp(), {path: [[-0.33, 0.07, 0.375], [0, 0.075, 0.12], [0.33, 0.07, 0.375]], r: 0.009, steps: 4, mat: string}))
    // stirrup at the muzzle
    p.push(await tube(s, tmp(), {path: [[-0.06, 0.03, 0.48], [-0.07, 0.0, 0.58], [0, -0.01, 0.62], [0.07, 0.0, 0.58], [0.06, 0.03, 0.48]], r: 0.017, steps: 5, mat: prod}))
    // trigger lever under the stock
    p.push(await rbox(s, tmp(), {size: [0.025, 0.04, 0.22], at: [0, -0.03, -0.12], bevel: 0, mat: prod}))
    return group(s, name, p)
}

/** Round shield, 0.68 m: a dished team board, an iron rim and boss, a cloth band across, the grip on the back. */
export async function roundShield(s, name, {board = 'team', metal = 'iron', band = 'cloth', grip = 'leather', r = 0.34} = {}) {
    const p = []
    const z = 0.1 // board centre in front of the grip
    const b = await lathe(s, tmp(), {profile: [[0, 0.035], [r, 0.0], [r, -0.03], [0, -0.01]], seg: 12, mat: board})
    await turnTo(s, b, 'x', Math.PI / 2)
    p.push(b)
    const rim = []
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; rim.push([r * Math.cos(a), r * Math.sin(a), -0.012]) }
    p.push(await tube(s, tmp(), {path: rim, closed: true, r: 0.028, steps: 4, mat: metal}))
    p.push(await rbox(s, tmp(), {size: [r * 1.8, 0.1, 0.03], at: [0, 0, 0.035], bevel: 0.01, mat: band}))
    p.push(await lathe(s, tmp(), {profile: [[0, 0.115], [0.06, 0.095], [0.1, 0.045], [0.1, 0.03], [0, 0.03]], seg: 8, mat: metal}))
    const boss = p[p.length - 1]
    await turnTo(s, boss, 'x', Math.PI / 2)
    // grip bar behind the boss
    p.push(await rbox(s, tmp(), {size: [0.05, 0.2, 0.045], at: [0, 0, -0.05], bevel: 0, mat: grip}))
    const n = await group(s, name, p)
    await must(s, {op: 'transform', object: n, move: [0, 0, z]}); await bake(s, n)
    return n
}

/** Kite shield, 0.95 m: a team board in a kite outline with a metal rim and a cloth stripe down it; grip on the back. */
export async function kiteShield(s, name, {board = 'team', metal = 'steel', stripe = 'cloth', grip = 'leather'} = {}) {
    const p = []
    const z = 0.1
    // outline in x/y: a rounded top, tapering to a point; the grip (origin) a third of the way down
    const out = [[0, 0.33], [0.18, 0.3], [0.27, 0.2], [0.28, 0.05], [0.24, -0.15], [0.14, -0.4], [0, -0.62], [-0.14, -0.4], [-0.24, -0.15], [-0.28, 0.05], [-0.27, 0.2], [-0.18, 0.3]]
    p.push(await prism(s, tmp(), {section: out, z0: -0.025, z1: 0.025, mat: board}))
    p.push(await tube(s, tmp(), {path: out.map(([x, y]) => [x, y, 0]), closed: true, r: 0.03, steps: 6, mat: metal}))
    // the stripe: a raised band down the middle
    p.push(await prism(s, tmp(), {section: [[-0.055, 0.3], [0.055, 0.3], [0.055, -0.4], [0, -0.56], [-0.055, -0.4]], z0: 0.02, z1: 0.045, mat: stripe}))
    p.push(await rbox(s, tmp(), {size: [0.05, 0.22, 0.045], at: [0, 0, -0.05], bevel: 0.012, mat: grip}))
    const n = await group(s, name, p)
    await must(s, {op: 'transform', object: n, move: [0, 0, z]}); await bake(s, n)
    return n
}

/** Lance, 3.2 m: a painted shaft, a vamplate (hand guard) cone, a steel head; grip at the origin, 0.9 m from the butt. */
export async function lance(s, name, {shaft = 'team', head = 'steel', guard = 'steel', grip = 'leather'} = {}) {
    const p = []
    p.push(await lathe(s, tmp(), {profile: [[0, -0.9], [0.035, -0.88], [0.045, -0.2], [0.05, 0.18], [0.028, 2.3], [0, 2.32]], seg: 8, mat: shaft}))
    p.push(await lathe(s, tmp(), {profile: [[0.04, 0.1], [0.06, 0.12], [0.16, 0.34], [0.14, 0.35], [0.04, 0.2]], seg: 10, mat: guard, closed: true}))
    p.push(await lathe(s, tmp(), {profile: [[0, 2.26], [0.034, 2.3], [0.03, 2.44], [0, 2.6]], seg: 4, sz: 1, mat: head}))
    p.push(await cyl(s, tmp(), {r0: 0.05, y0: -0.09, y1: 0.09, seg: 8, mat: grip}))
    return group(s, name, p)
}

// ---------------------------------------------------------------- worn gear, in the local frame of its part
// head frame: origin at the neck joint, the head a ball of radius 0.205 centred at [0, 0.2, 0], face towards +z

/** A hood with a short cowl over the shoulders and a tail at the back. Head frame. */
export async function hood(s, name, {mat = 'team', pivot}) {
    const p = []
    const h = await ball(s, tmp(), {r: 0.235, at: [0, 0.215, -0.022], seg: 12, rings: 8, mat})
    await bake(s, h)
    await must(s, {op: 'bisect', object: h, planeCo: [0, 0.2, 0.13], planeNo: [0, -0.25, 1], clearOuter: true, fill: true})
    await must(s, {op: 'bisect', object: h, planeCo: [0, 0.04, 0], planeNo: [0, 1, 0], clearInner: true, fill: true})
    p.push(h)
    p.push(await tube(s, tmp(), {path: [[0, 0.36, -0.12], [0, 0.32, -0.25], [0, 0.22, -0.33], [0, 0.1, -0.35]], r: 0.075, radii: [1, 0.75, 0.45, 0.2], steps: 6, mat}))
    p.push(await lathe(s, tmp(), {profile: [[0.1, 0.11], [0.17, 0.04], [0.285, -0.1], [0.275, -0.14], [0.2, -0.08], [0.1, 0.03]], seg: 12, sz: 0.82, mat, closed: true}))
    return group(s, name, p, {pivot})
}

/** A kettle hat: a round crown and a wide, drooping brim. Head frame. */
export async function kettleHat(s, name, {mat = 'steel', band, pivot}) {
    const p = []
    p.push(await lathe(s, tmp(), {profile: [[0, 0.515], [0.1, 0.51], [0.19, 0.46], [0.232, 0.36], [0.236, 0.28], [0.36, 0.22], [0.365, 0.19], [0.33, 0.195], [0.23, 0.24], [0, 0.24]], seg: 12, mat}))
    p.push(await rbox(s, tmp(), {size: [0.03, 0.03, 0.03], at: [0, 0.52, 0], bevel: 0, mat}))
    if (band) p.push(await lathe(s, tmp(), {profile: [[0.24, 0.33], [0.244, 0.31], [0.244, 0.26], [0.235, 0.26]], seg: 12, mat: band, closed: true}))
    return group(s, name, p, {pivot})
}

/** A round skullcap with a riveted brow band. Head frame. */
export async function skullcap(s, name, {mat = 'iron', pivot}) {
    const p = []
    p.push(await lathe(s, tmp(), {profile: [[0, 0.465], [0.11, 0.455], [0.19, 0.41], [0.226, 0.32], [0.233, 0.28], [0.245, 0.272], [0.245, 0.252], [0, 0.252]], seg: 12, mat}))
    p.push(await rbox(s, tmp(), {size: [0.04, 0.1, 0.03], at: [0, 0.215, 0.205], bevel: 0.01, mat})) // nasal
    return group(s, name, p, {pivot})
}

/** A sallet: a rounded bowl drawn out into a tail over the nape, a visor slit at the brow. Head frame. */
export async function sallet(s, name, {mat = 'iron', pivot}) {
    const p = []
    p.push(await lathe(s, tmp(), {profile: [[0, 0.53], [0.12, 0.52], [0.2, 0.46], [0.235, 0.36], [0.24, 0.26], [0.25, 0.23], [0, 0.23]], seg: 12, mat}))
    p.push(await rbox(s, tmp(), {size: [0.36, 0.06, 0.22], at: [0, 0.2, -0.2], bevel: 0.02, taper: [1.15, 1], mat})) // tail
    const tail = p[p.length - 1]
    await must(s, {op: 'transform', object: tail, angle: 0.45, axis: 'x', pivot: [0, 0.23, -0.1]}); await bake(s, tail)
    p.push(await lathe(s, tmp(), {profile: [[0, 0.58], [0.035, 0.55], [0.03, 0.51], [0, 0.51]], seg: 6, mat})) // a small finial
    return group(s, name, p, {pivot})
}

/** A great helm: a flat-topped steel pot with an eye slit, a cross of breaths and a team plume. Replaces the head. */
export async function greatHelm(s, name, {mat = 'steel', slit = 'iron', trim = 'gold', plume = 'team', pivot}) {
    const p = []
    p.push(await lathe(s, tmp(), {profile: [[0, 0.47], [0.16, 0.47], [0.22, 0.43], [0.235, 0.32], [0.235, 0.05], [0.22, -0.03], [0.09, -0.04], [0, -0.04]], seg: 12, sz: 0.96, mat}))
    p.push(await rbox(s, tmp(), {size: [0.34, 0.04, 0.06], at: [0, 0.27, 0.205], bevel: 0, mat: slit}))
    p.push(await rbox(s, tmp(), {size: [0.05, 0.22, 0.04], at: [0, 0.135, 0.215], bevel: 0.01, mat: trim}))
    p.push(await rbox(s, tmp(), {size: [0.3, 0.045, 0.04], at: [0, 0.335, 0.212], bevel: 0.01, mat: trim}))
    p.push(await tube(s, tmp(), {path: [[0, 0.44, 0.08], [0, 0.58, 0.04], [0, 0.64, -0.08], [0, 0.6, -0.2], [0, 0.48, -0.3], [0, 0.34, -0.34]], r: 0.07, radii: [0.7, 1, 1.15, 1.05, 0.8, 0.4], steps: 6, mat: plume}))
    return group(s, name, p, {pivot})
}

// torso frame: origin at the waist joint, chest up to y 0.5, the back at z -0.17

/** A quiver on the back over the right shoulder, with arrows, and its strap across the chest. Torso frame. */
export async function quiver(s, name, {mat = 'leather', shafts = 'timber', fletch = 'cloth', pivot}) {
    const p = []
    const a = [0.07, 0.02, -0.22], b = [-0.11, 0.5, -0.22]
    p.push(await tube(s, tmp(), {path: [a, b], r: 0.075, steps: 8, mat}))
    p.push(await tube(s, tmp(), {path: [[0.075, 0.0, -0.22], [0.07, 0.02, -0.22]], r: 0.08, steps: 8, mat}))
    for (const [dx, dz, h] of [[0, 0.02, 0.2], [-0.035, -0.02, 0.16], [0.03, -0.025, 0.18]]) {
        const top = [b[0] - 0.42 * h + dx, b[1] + h, b[2] + dz]
        p.push(await tube(s, tmp(), {path: [[b[0] + dx * 0.5, b[1] - 0.02, b[2] + dz], top], r: 0.012, steps: 4, mat: shafts}))
        p.push(await rbox(s, tmp(), {size: [0.05, 0.1, 0.05], at: [top[0] + 0.02, top[1] - 0.04, top[2]], bevel: 0, mat: fletch}))
    }
    // strap: from the quiver's top over the right shoulder, across the chest to the left hip, round the back
    p.push(await tube(s, tmp(), {path: [[-0.12, 0.42, -0.19], [-0.17, 0.47, -0.05], [-0.15, 0.45, 0.12], [0.0, 0.26, 0.18], [0.16, 0.06, 0.16], [0.21, 0.02, 0.0], [0.1, 0.03, -0.19]], r: 0.022, steps: 4, mat}))
    return group(s, name, p, {pivot})
}

/** A pavise slung on the back: a tall team board with a raised centre ridge and an iron rim at the top. Torso frame. */
export async function pavise(s, name, {mat = 'team', ridge = 'cloth', metal = 'iron', pivot}) {
    const p = []
    p.push(await rbox(s, tmp(), {size: [0.56, 0.92, 0.06], at: [0, 0.12, -0.27], bevel: 0.02, taper: [0.86, 1], mat}))
    p.push(await rbox(s, tmp(), {size: [0.13, 0.92, 0.06], at: [0, 0.12, -0.31], bevel: 0.02, taper: [0.9, 1], mat: ridge}))
    p.push(await rbox(s, tmp(), {size: [0.52, 0.06, 0.08], at: [0, 0.57, -0.28], bevel: 0.015, mat: metal}))
    p.push(await rbox(s, tmp(), {size: [0.58, 0.06, 0.08], at: [0, -0.33, -0.28], bevel: 0.015, mat: metal}))
    // strap across the chest
    p.push(await tube(s, tmp(), {path: [[0.2, 0.46, -0.2], [0.18, 0.48, 0.0], [0.05, 0.33, 0.18], [-0.12, 0.12, 0.17], [-0.2, 0.05, 0.0], [-0.2, 0.0, -0.2]], r: 0.022, steps: 4, mat: 'leather'}))
    const n = await group(s, name, p, {})
    await must(s, {op: 'transform', object: n, angle: -0.12, axis: 'x', pivot: [0, 0.12, -0.2]}); await bake(s, n)
    await must(s, {op: 'transform', object: n, move: pivot})
    return n
}

// arm frame: origin at the shoulder joint

/** A pauldron: a domed shoulder plate with a second lame under it. Arm frame; `side` 1 left, -1 right. */
export async function pauldron(s, name, {mat = 'steel', trim = 'gold', side = 1, spread = 0, pivot}) {
    const p = []
    const d = await ball(s, tmp(), {r: 0.135, at: [side * 0.02, 0.01, 0], seg: 10, rings: 6, scale: [1, 0.85, 1.05], mat})
    await bake(s, d)
    await must(s, {op: 'bisect', object: d, planeCo: [0, -0.02, 0], planeNo: [0, 1, 0], clearInner: true, fill: true})
    p.push(d)
    p.push(await lathe(s, tmp(), {profile: [[0.125, -0.015], [0.13, -0.035], [0.12, -0.08], [0.095, -0.08], [0.095, -0.015]], seg: 10, sz: 1.05, at: [side * 0.015, 0, 0], mat, closed: true}))
    p.push(await lathe(s, tmp(), {profile: [[0.128, -0.005], [0.137, -0.02], [0.13, -0.03], [0.12, -0.02]], seg: 10, sz: 1.05, at: [side * 0.02, 0, 0], mat: trim, closed: true}))
    return group(s, name, p, {pivot, rot: [0, 0, side * spread]})
}
