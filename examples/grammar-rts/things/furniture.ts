import {type Kit, type Rand, type V3, vary} from './kit.js'
import {barrel, crate} from './outdoor.js'
import {foliage, masonry, strut, type Style} from './parts.js'

// Ported from procedural-island-skills (github.com/proyecto26/procedural-island-skills, src/build/furniture.js of version 0.1.1),
// MIT License, Copyright (c) 2026 Proyecto 26: see things/LICENSE. The parts are theirs, one for one; the materials are ours (kit.ts).
// Each stands on y = 0 with its back to -z.

const WOOD = '#7d5a3a', DARK = '#4b3322', PALE = '#a98658', IRON = '#2b2d2e', BRASS = '#9a7b3f', LINEN = '#d8cfbb'
const BOOKS = ['#6b2f25', '#2f4a3e', '#7c6a3a', '#2d3f57', '#8a5a34', '#4a3a2c', '#98885f', '#5a2f45'], GLAZES = ['#d9d2c0', '#6d8a94', '#a05a3c', '#6c7d4c', '#c29a55'], WOOLS = ['#7d3a2e', '#3f5a63', '#b08a45', '#5d6b43', '#c9bda2', '#8a5a4a']

/** Shorthands that take a place, a size, a colour and a turn, and make no two parts of quite the same colour. */
export function hand(kit: Kit, r: Rand) {
    const with_ = (shape: string, surface: string, amount: number) => (at: V3, size: V3, color: string, turn?: number[]) => kit.add(shape, surface, at, size, vary(r, color, amount), turn)
    return {wood: with_('box', 'board', 0.12), pole: with_('cylinder', 'board', 0.12), paint: with_('box', 'lacquer', 0.07), cloth: with_('box', 'cloth', 0.07), iron: with_('box', 'metal', 0.05), rod: with_('cylinder', 'metal', 0.05), clay: with_('jar', 'glaze', 0.08)}
}

export function candle(kit: Kit, _r: Rand, [x, y, z]: V3, h = 0.16) {
    kit.add('cylinder', 'metal', [x, y + 0.008, z], [0.105, 0.016, 0.105], BRASS); kit.add('cylinder', 'metal', [x, y + 0.03, z], [0.036, 0.05, 0.036], BRASS)
    kit.add('cylinder', 'plain', [x, y + 0.045 + h / 2, z], [0.03, h, 0.03], '#e9e0c8'); kit.add('ball', 'wick', [x, y + 0.065 + h, z], [0.017, 0.045, 0.017], '#ffd9a0')
}
/** A vessel of glazed clay, with a handle if it is a jug. */
export function jug(kit: Kit, r: Rand, [x, y, z]: V3, h: number, color = r.pick(GLAZES), handle = true) {
    kit.add('jar', 'glaze', [x, y + h / 2, z], [h * 0.8, h, h * 0.8], vary(r, color, 0.08)); if (handle) { const a = r.range(0, 6.28); kit.add('ring', 'glaze', [x + Math.cos(a) * h * 0.36, y + h * 0.58, z - Math.sin(a) * h * 0.36], [h * 0.42, h * 0.52, h * 0.55], vary(r, color, 0.08), [0, a, 0]) }
}
export function flowers(kit: Kit, r: Rand, [x, y, z]: V3, h = 0.2) { jug(kit, r, [x, y, z], h, undefined, false); foliage(kit, r, [x, y + h * 1.75, z], [h * 1.5, h * 1.5, h * 1.5], 46, h * 0.32, '#5f7f3a', r.pick(['#d9a13a', '#c9566a', '#e8e0d0', '#8a6ab0'])) }
const mug = (kit: Kit, r: Rand, [x, y, z]: V3, color: string) => { const a = r.range(0, 6.28); kit.add('cylinder', 'glaze', [x, y + 0.045, z], [0.075, 0.09, 0.075], vary(r, color, 0.08)); kit.add('cylinder', 'plain', [x, y + 0.0905, z], [0.06, 0.004, 0.06], '#2a1c12'); kit.add('ring', 'glaze', [x + Math.cos(a) * 0.044, y + 0.045, z - Math.sin(a) * 0.044], [0.055, 0.065, 0.08], vary(r, color, 0.08), [0, a, 0]) }
const plate = (kit: Kit, r: Rand, at: V3, size: number, turn: number[], color = '#dcd6c6') => { kit.add('bowl', 'glaze', at, [size, size * 0.12, size], vary(r, color, 0.06), turn) }
const loaf = (kit: Kit, _r: Rand, [x, y, z]: V3, turn: number) => kit.at([x, y, z], [turn], () => { kit.add('ball', 'plain', [0, 0.055, 0], [0.32, 0.15, 0.16], '#a9713a'); for (let i = -1; i < 2; i++) kit.add('box', 'plain', [i * 0.075, 0.122 - Math.abs(i) * 0.012, 0], [0.018, 0.02, 0.1], '#d9b27c', [0, 0.5, 0]) })
const fruitBowl = (kit: Kit, r: Rand, [x, y, z]: V3) => { kit.add('bowl', 'board', [x, y + 0.05, z], [0.3, 0.1, 0.3], WOOD); for (let i = 0; i < 9; i++) { const a = i * 2.4, k = Math.sqrt(i / 9) * 0.1; kit.add('ball', 'glaze', [x + Math.cos(a) * k, y + 0.1 + (0.1 - k) * 0.4, z + Math.sin(a) * k], [0.075, 0.072, 0.075], vary(r, r.pick(['#a8382a', '#c58a2c', '#7f9438']), 0.15)) } }

/** Books in a row from x0 to x1, standing on y. Some lean, and here and there is a gap. */
function books(kit: Kit, r: Rand, x0: number, x1: number, y: number, z: number, room: number) {
    for (let x = x0; x < x1 - 0.03;) {
        if (r.chance(0.07)) { x += r.range(0.05, 0.14); continue }
        const w = r.range(0.022, 0.055), h = room * r.range(0.62, 0.9), d = r.range(0.15, 0.21), lean = r.chance(0.08) ? 0.16 : 0, color = r.pick(BOOKS); if (x + w > x1) break
        kit.add('box', 'cloth', [x + w / 2 + lean * h * 0.3, y + h / 2, z + d / 2], [w, h, d], vary(r, color, 0.14), [0, 0, -lean]); kit.add('box', 'plain', [x + w / 2 + lean * h * 0.3, y + h / 2, z + d / 2 - 0.004], [w - 0.008, h + 0.0015, d - 0.008], '#d8ccb0', [0, 0, -lean])
        if (w > 0.034 && !lean) for (const v of [0.2, 0.8]) kit.add('box', 'metal', [x + w / 2, y + h * v, z + d], [w + 0.001, 0.012, 0.003], BRASS)
        x += w + lean * h * 0.6 + 0.002
    }
}

export function chair(kit: Kit, r: Rand, [x, y, z]: V3, turn: number, color = WOOD) {
    kit.at([x, y, z], [turn], () => {
        const {wood, pole} = hand(kit, r)
        for (const s of [-1, 1]) { pole([s * 0.175, 0.22, 0.16], [0.042, 0.44, 0.042], color); wood([s * 0.18, 0.47, -0.185], [0.042, 0.96, 0.036], color, [-0.06, 0, 0]); pole([s * 0.178, 0.17, -0.01], [0.024, 0.34, 0.024], color, [Math.PI / 2, 0, 0]) }
        for (let i = 0; i < 3; i++) wood([(i - 1) * 0.138, 0.45, 0], [0.135, 0.032, 0.4], color); wood([0, 0.405, 0.17], [0.34, 0.05, 0.025], color)
        for (const [v, h] of [[0.62, 0.055], [0.74, 0.055], [0.87, 0.085]]) wood([0, v, -0.187 - (v - 0.47) * 0.06], [0.34, h, 0.02], color, [-0.06, 0, 0])
    })
}

/** A panelled door or drawer on the front of a cupboard, with a knob. */
function panel(kit: Kit, r: Rand, [x, y, z]: V3, [w, h]: [number, number], surface: string, color: string, knob = 0) {
    kit.add('box', surface, [x, y, z], [w, h, 0.022], vary(r, color, 0.08))
    for (const s of [-1, 1]) { kit.add('box', surface, [x + s * (w / 2 - 0.03), y, z + 0.014], [0.06, h, 0.014], vary(r, color, 0.08)); kit.add('box', surface, [x, y + s * (h / 2 - 0.03), z + 0.014], [w - 0.12, 0.06, 0.014], vary(r, color, 0.08)) }
    kit.add('ball', 'metal', [x + knob * (w / 2 - 0.03), y, z + 0.04], [0.032, 0.032, 0.032], BRASS)
}

export const FURNITURE: Record<string, (kit: Kit, r: Rand, look: {style: Style, height: number}) => void> = {
    hearth(kit, r, {style, height}) {
        const {wood, iron, rod} = hand(kit, r), above = height - 1.44
        for (const s of [-1, 1]) kit.at([s * 0.72, 0, 0], [], () => masonry(kit, r, {length: 0.46, height: 1.14, depth: 0.62, course: 0.19, stone: 0.34, color: style.stone, z: -0.09, rough: 0.02}))
        // The back and the roof of the fireplace are black with soot.
        masonry(kit, r, {length: 1.02, height: 1.16, depth: 0.1, course: 0.13, stone: 0.24, color: '#3c332d', z: -0.35, rough: 0.012}); kit.add('box', 'plain', [0, 1.14, -0.09], [1.1, 0.05, 0.6], '#141110')
        kit.add('box', 'flag', [0, 0.03, -0.1], [1.04, 0.09, 0.62], '#4a423b'); for (const [x, w] of [[-0.68, 0.7], [0.0, 0.64], [0.66, 0.66]]) kit.add('box', 'flag', [x, 0.015, 0.35], [w, 0.055, 0.34], vary(r, style.stone, 0.12))
        wood([0, 1.265, 0.05], [1.98, 0.27, 0.36], DARK); wood([0, 1.425, 0.03], [2.06, 0.055, 0.48], WOOD)
        if (style.breast === 'stone') kit.at([0, 1.45, 0], [], () => masonry(kit, r, {length: 1.42, height: above, depth: 0.5, course: 0.2, stone: 0.4, color: style.stone, z: -0.15, rough: 0.02}))
        else kit.add('box', style.breast, [0, 1.45 + above / 2, -0.15], [1.42, above, 0.5], style.breast === 'brick' ? style.wall : style.inside.wall)
        // Logs on two iron dogs, embers under them, and a pot on a swinging arm.
        for (const s of [-1, 1]) { iron([s * 0.2, 0.15, -0.08], [0.025, 0.03, 0.42], IRON); iron([s * 0.2, 0.2, 0.13], [0.03, 0.26, 0.03], IRON); kit.add('ball', 'metal', [s * 0.2, 0.34, 0.13], [0.05, 0.05, 0.05], BRASS) }
        [[0.21, -0.17, 0.04, 0.12], [0.2, 0.0, -0.05, 0.11], [0.3, -0.08, 0.1, 0.1], [0.125, 0.03, -0.12, 0.07]].forEach(([y, z, turn, t]) => kit.add('cylinder', 'wood', [r.around(0.03), y, z], [t, r.range(0.56, 0.7), t], vary(r, '#33251b', 0.2), [0, turn, Math.PI / 2 + r.around(0.05)]))
        for (let i = 0; i < 26; i++) kit.add('bud', 'fire', [r.around(0.26), 0.09, -0.08 + r.around(0.15)], [r.range(0.04, 0.09), 0.04, r.range(0.04, 0.08)], '#ff7a30'); kit.add('ball', 'plain', [0, 0.07, -0.08], [0.76, 0.06, 0.46], '#5b5551')
        iron([-0.24, 1.0, -0.1], [0.5, 0.03, 0.03], IRON); iron([-0.47, 0.72, -0.1], [0.03, 0.62, 0.03], IRON); strut(kit, r, -0.3, [0.99, -0.1], [0.98, -0.099], 0.02, IRON); rod([-0.02, 0.86, -0.1], [0.014, 0.28, 0.014], IRON)
        kit.add('bowl', 'metal', [-0.02, 0.63, -0.1], [0.36, 0.25, 0.36], IRON); kit.add('ring', 'metal', [-0.02, 0.755, -0.1], [0.39, 0.39, 0.4], IRON, [Math.PI / 2, 0, 0]); kit.add('cylinder', 'plain', [-0.02, 0.72, -0.1], [0.3, 0.01, 0.3], '#5a3d22'); kit.add('ring', 'metal', [-0.02, 0.79, -0.1], [0.32, 0.34, 0.12], IRON)
        kit.fires.push({...kit.place([0, 0.14, -0.08]), size: 0.62})
        // Tools beside it, and what people keep on the shelf.
        for (const [x, h] of [[0.86, 0.72], [0.93, 0.66]]) { rod([x, h / 2 + 0.02, 0.27], [0.016, h, 0.016], IRON, [-0.1, 0, 0]); kit.add('ball', 'metal', [x, h + 0.02, 0.235], [0.035, 0.05, 0.035], BRASS) }
        candle(kit, r, [-0.82, 1.4525, 0.1]); candle(kit, r, [0.84, 1.4525, 0.1], 0.12); jug(kit, r, [-0.52, 1.4525, 0.14], 0.17); jug(kit, r, [0.6, 1.4525, 0.13], 0.22, undefined, false); plate(kit, r, [0.24, 1.565, 0.125], 0.23, [1.32, 0, 0], r.pick(GLAZES)); books(kit, r, -0.38, -0.12, 1.4525, 0.0, 0.2)
    },
    fireplace(kit, r, {style, height}) {
        // The chimney of the hearth below, with a small fire of its own.
        const {iron} = hand(kit, r), rough = style.breast === 'stone', wide = 1.24, hole = 0.62, tall = 0.68, side = (wide - hole) / 2, above = height - tall, body = (at: V3, [w, h, d]: V3) => (rough ? kit.at([at[0], at[1] - h / 2, 0], [], () => masonry(kit, r, {length: w, height: h, depth: d, course: 0.17, stone: 0.3, color: style.stone, z: at[2], rough: 0.012})) : kit.add('box', style.breast, at, [w, h, d], style.breast === 'brick' ? style.wall : style.inside.wall))
        for (const s of [-1, 1]) body([s * (hole + side) / 2, tall / 2, -0.06], [side, tall, 0.4]); body([0, tall + above / 2, -0.06], [wide, above, 0.4])
        kit.add('box', 'plain', [0, tall / 2, -0.235], [hole + 0.04, tall, 0.04], '#1d1713'); for (const s of [-1, 1]) kit.add('box', 'plain', [s * (hole / 2 - 0.004), tall / 2, -0.07], [0.016, tall, 0.36], '#2a221c'); kit.add('box', 'plain', [0, tall - 0.004, -0.07], [hole, 0.016, 0.36], '#15110e')
        kit.add('box', 'flag', [0, 0.02, 0.06], [wide + 0.06, 0.05, 0.4], vary(r, style.stone, 0.1)); kit.add('box', 'flag', [0, 0.022, -0.06], [hole, 0.05, 0.36], '#4a423b')
        // A frame of wood around it, and a shelf.
        const frame = style.framed || style.boards ? ['board', DARK] : ['lacquer', style.trim], put = (at: V3, size: V3) => kit.add('box', frame[0], at, size, vary(r, frame[1], 0.05))
        for (const s of [-1, 1]) { put([s * (hole / 2 + 0.1), 0.5, 0.152], [0.13, 0.92, 0.035]); put([s * (hole / 2 + 0.1), 0.07, 0.156], [0.16, 0.14, 0.045]) } put([0, 0.89, 0.152], [hole + 0.36, 0.2, 0.04]); put([0, 1.02, 0.16], [hole + 0.5, 0.06, 0.12]); put([0, 1.07, 0.18], [wide + 0.06, 0.045, 0.2])
        for (const s of [-1, 1]) { iron([s * 0.15, 0.1, 0.0], [0.02, 0.025, 0.26], IRON); iron([s * 0.15, 0.13, 0.12], [0.022, 0.18, 0.022], IRON); kit.add('ball', 'metal', [s * 0.15, 0.24, 0.12], [0.036, 0.036, 0.036], BRASS) }
        [[0.145, -0.05, 0.05, 0.075], [0.14, 0.05, -0.06, 0.07], [0.205, 0.0, 0.12, 0.065]].forEach(([y, z, turn, t]) => kit.add('cylinder', 'wood', [r.around(0.02), y, z], [t, r.range(0.34, 0.42), t], vary(r, '#33251b', 0.2), [0, turn, Math.PI / 2 + r.around(0.05)]))
        for (let i = 0; i < 16; i++) kit.add('bud', 'fire', [r.around(0.15), 0.07, r.around(0.09)], [r.range(0.035, 0.06), 0.03, r.range(0.035, 0.06)], '#ff7a30'); kit.add('ball', 'plain', [0, 0.05, 0.0], [0.46, 0.045, 0.28], '#5b5551')
        kit.fires.push({...kit.place([0, 0.1, 0]), size: 0.36})
        candle(kit, r, [-0.5, 1.0925, 0.21], 0.13); candle(kit, r, [0.5, 1.0925, 0.21]); r.pick([() => flowers(kit, r, [0.05, 1.0925, 0.215], 0.13), () => plate(kit, r, [0, 1.202, 0.172], 0.22, [1.35, 0, 0], r.pick(GLAZES)), () => { jug(kit, r, [-0.12, 1.0925, 0.21], 0.15); jug(kit, r, [0.1, 1.0925, 0.21], 0.12, undefined, false) }])()
    },
    bed(kit, r) {
        const {wood, cloth} = hand(kit, r), a = r.pick(WOOLS), b = r.pick(WOOLS), c = r.pick(['#d8cbb0', '#c4b08a'])
        for (const s of [-1, 1]) { wood([s * 0.575, 0.47, -0.99], [0.09, 0.94, 0.08], DARK); wood([s * 0.575, 0.34, 0.99], [0.09, 0.68, 0.08], DARK); for (const [z, h] of [[-0.99, 0.965], [0.99, 0.705]]) kit.add('ball', 'board', [s * 0.575, h, z], [0.1, 0.08, 0.1], DARK); wood([s * 0.575, 0.31, 0], [0.05, 0.18, 1.92], WOOD) }
        for (let i = 0; i < 5; i++) { wood([(i - 2) * 0.212, 0.6, -1.0], [0.206, 0.5, 0.03], WOOD); wood([(i - 2) * 0.212, 0.38, 1.0], [0.206, 0.34, 0.03], WOOD) } wood([0, 0.87, -1.0], [1.1, 0.08, 0.05], DARK); wood([0, 0.57, 1.0], [1.1, 0.07, 0.05], DARK)
        cloth([0, 0.45, 0], [1.1, 0.2, 1.93], LINEN); cloth([0, 0.565, -0.42], [1.13, 0.035, 0.3], '#e8e1d2')
        for (const s of [-1, 1]) kit.add('ball', 'cloth', [s * 0.27, 0.63, -0.74], [0.54, 0.2, 0.38], vary(r, '#e6dfcf', 0.04), [0.12, r.around(0.12), 0])
        // A quilt of squares, sewn together, that hangs down at the sides.
        for (let j = 0; j < 6; j++) for (let i = -1; i < 6; i++) { const side = i < 0 || i > 4, color = (i + j) % 2 ? c : (i + j * 3) % 4 ? a : b; cloth(side ? [(i < 0 ? -1 : 1) * 0.598, 0.45, -0.2 + j * 0.205] : [(i - 2) * 0.235, 0.6 + r.around(0.004), -0.2 + j * 0.205], side ? [0.05, 0.27, 0.202] : [0.232, 0.075, 0.202], color) }
    },
    nightstand(kit, r) {
        const {wood, cloth} = hand(kit, r), color = r.pick([WOOD, DARK])
        for (const x of [-1, 1]) for (const z of [-1, 1]) wood([x * 0.185, 0.28, z * 0.165], [0.045, 0.56, 0.045], color); wood([0, 0.47, 0], [0.38, 0.15, 0.34], color); panel(kit, r, [0, 0.47, 0.18], [0.31, 0.12], 'board', color); wood([0, 0.17, 0], [0.38, 0.025, 0.34], color); wood([0, 0.575, 0], [0.46, 0.03, 0.42], WOOD)
        kit.add('box', 'cloth', [-0.02, 0.2, 0], [0.28, 0.045, 0.2], vary(r, r.pick(BOOKS), 0.1), [0, r.around(0.3), 0]); candle(kit, r, [0.11, 0.59, -0.08], 0.12); cloth([-0.07, 0.607, 0.03], [0.15, 0.032, 0.2], r.pick(BOOKS), [0, r.around(0.4), 0]); if (r.chance(0.5)) mug(kit, r, [-0.12, 0.59, -0.13], r.pick(GLAZES))
    },
    wardrobe(kit, r, {style}) {
        const {wood, cloth} = hand(kit, r), color = r.pick([WOOD, style.inside.boards, '#6f7f78', '#7a4a3a']), face = color === WOOD ? 'board' : 'lacquer', box = (at: V3, size: V3) => kit.add('box', face, at, size, vary(r, color, 0.06))
        box([0, 1.02, -0.02], [1.2, 1.84, 0.52]); wood([0, 0.05, -0.02], [1.22, 0.1, 0.54], DARK); box([0, 1.975, 0], [1.3, 0.07, 0.6]); box([0, 1.925, -0.005], [1.25, 0.05, 0.56])
        for (const s of [-1, 1]) { panel(kit, r, [s * 0.29, 1.37, 0.25], [0.55, 1.0], face, color, -s); panel(kit, r, [s * 0.29, 0.58, 0.25], [0.55, 0.52], face, color); box([s * 0.585, 1.02, 0.25], [0.035, 1.82, 0.03]); panel(kit, r, [s * 0.29, 0.21, 0.25], [0.55, 0.18], face, color) }
        // Hat boxes and a folded blanket on top.
        kit.add('cylinder', 'cloth', [-0.33, 2.055, -0.02], [0.34, 0.09, 0.34], vary(r, r.pick(WOOLS), 0.08)); cloth([0.28, 2.035, -0.02], [0.44, 0.05, 0.34], r.pick(WOOLS), [0, r.around(0.12), 0])
    },
    washstand(kit, r, {style}) {
        const {wood, cloth, rod} = hand(kit, r), color = r.pick([WOOD, style.inside.boards]), face = color === WOOD ? 'board' : 'lacquer', clay = r.pick(['#dcd6c6', '#c9d6d8', '#e2d3bd'])
        kit.add('box', face, [0, 0.62, -0.01], [0.84, 0.2, 0.42], vary(r, color, 0.06)); for (const s of [-1, 1]) { panel(kit, r, [s * 0.205, 0.62, 0.205], [0.38, 0.15], face, color); for (const z of [-0.18, 0.16]) wood([s * 0.39, 0.27, z], [0.055, 0.54, 0.055], DARK) } wood([0, 0.16, -0.01], [0.8, 0.03, 0.36], WOOD)
        kit.add('box', 'flag', [0, 0.74, 0], [0.9, 0.035, 0.48], vary(r, '#cfc8bb', 0.04)); kit.add('box', 'flag', [0, 0.83, -0.222], [0.9, 0.15, 0.025], vary(r, '#cfc8bb', 0.04))
        kit.add('bowl', 'glaze', [-0.1, 0.825, 0.02], [0.4, 0.14, 0.4], vary(r, clay, 0.04)); kit.add('cylinder', 'plain', [-0.1, 0.852, 0.02], [0.32, 0.006, 0.32], '#7f979c'); jug(kit, r, [0.27, 0.7575, -0.04], 0.27, clay); cloth([0.26, 0.77, 0.15], [0.1, 0.03, 0.07], '#e6d9b8')
        // A mirror in a frame, and a towel over the rail at the side.
        kit.add('box', 'glass', [-0.02, 1.26, -0.21], [0.42, 0.6, 0.012], '#8b979b'); for (const s of [-1, 1]) { wood([-0.02 + s * 0.23, 1.26, -0.205], [0.05, 0.7, 0.035], DARK); wood([-0.02, 1.26 + s * 0.325, -0.205], [0.42, 0.05, 0.035], DARK) }
        rod([-0.435, 0.6, 0.0], [0.016, 0.34, 0.016], BRASS, [Math.PI / 2, 0, 0]); cloth([-0.442, 0.46, 0.0], [0.014, 0.3, 0.24], LINEN); jug(kit, r, [0.02, 0.175, 0], 0.24, undefined, false)
    },
    easel(kit, r) {
        const {wood, pole} = hand(kit, r), sky = r.pick(['#a9bcc4', '#d9b98a', '#8fa3b8']), land = r.pick(['#5f6f43', '#6d6238', '#4f6350'])
        kit.at([-0.06, 0, -0.1], [r.around(0.2)], () => {
            for (const s of [-1, 1]) wood([s * 0.24, 0.84, 0.03], [0.04, 1.7, 0.03], PALE, [-0.14, 0, s * 0.09]); wood([0, 0.78, -0.17], [0.035, 1.6, 0.03], PALE, [0.18, 0, 0]); wood([0, 0.76, 0.075], [0.62, 0.035, 0.08], PALE); wood([0, 1.44, -0.05], [0.34, 0.03, 0.035], PALE)
            kit.at([0, 1.05, 0.055], [0, -0.14], () => { kit.add('box', 'plain', [0, 0, 0], [0.6, 0.5, 0.025], '#d9cfb8'); kit.add('box', 'cloth', [0, 0.06, 0.014], [0.55, 0.33, 0.006], sky); kit.add('box', 'cloth', [0, -0.14, 0.0145], [0.55, 0.17, 0.007], land); for (let i = 0; i < 4; i++) kit.add('cone', 'cloth', [r.around(0.2), 0.0, 0.0155], [r.range(0.08, 0.16), r.range(0.1, 0.2), 0.008], vary(r, '#6f7a80', 0.2)); kit.add('ball', 'cloth', [r.around(0.18), 0.15, 0.016], [0.045, 0.045, 0.008], '#ecd9a6') })
        })
        // A stool with jars of brushes and paint.
        for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; pole([0.24 + Math.cos(a) * 0.1, 0.24, 0.25 + Math.sin(a) * 0.1], [0.028, 0.48, 0.028], WOOD, [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]) } kit.add('cylinder', 'board', [0.24, 0.49, 0.25], [0.31, 0.035, 0.31], vary(r, WOOD, 0.1))
        kit.add('cylinder', 'glaze', [0.18, 0.555, 0.2], [0.08, 0.1, 0.08], vary(r, r.pick(GLAZES), 0.06)); for (let i = 0; i < 5; i++) pole([0.18 + r.around(0.02), 0.65, 0.2 + r.around(0.02)], [0.01, 0.2, 0.01], PALE, [r.around(0.2), 0, r.around(0.2)]); for (let i = 0; i < 5; i++) kit.add('cylinder', 'glaze', [0.24 + Math.cos(i * 1.1) * 0.085, 0.53, 0.29 + Math.sin(i * 1.1) * 0.05], [0.05, 0.045, 0.05], ['#a8382a', '#c58a2c', '#3f6a8a', '#5f7f3a', '#e8e0d0'][i])
    },
    dresser(kit, r, {style}) {
        const {wood} = hand(kit, r), color = r.pick([WOOD, style.inside.boards, '#6f7f78']), painted = color !== WOOD, face = painted ? 'lacquer' : 'board', box = (at: V3, size: V3) => kit.add('box', face, at, size, vary(r, color, 0.08))
        box([0, 0.45, -0.02], [1.38, 0.82, 0.44]); wood([0, 0.02, -0.02], [1.34, 0.08, 0.4], DARK); wood([0, 0.885, 0], [1.46, 0.045, 0.52], PALE)
        for (const s of [-1, 1]) { panel(kit, r, [s * 0.34, 0.36, 0.205], [0.63, 0.54], face, color, -s); panel(kit, r, [s * 0.34, 0.75, 0.205], [0.63, 0.17], face, color); box([s * 0.68, 1.46, -0.12], [0.035, 1.12, 0.25]) }
        for (let i = 0; i < 7; i++) box([(i - 3) * 0.19, 1.46, -0.238], [0.187, 1.12, 0.02]); box([0, 2.02, -0.1], [1.48, 0.07, 0.32])
        const levels = [0.91, 1.28, 1.63]
        levels.forEach((y, k) => {
            if (k) box([0, y - 0.015, -0.12], [1.34, 0.028, 0.24])
            if (k) for (let i = 0; i < 5; i++) { if (r.chance(0.12)) continue; plate(kit, r, [(i - 2) * 0.255 + r.around(0.01), y + 0.125, -0.165], 0.23, [1.33, 0, 0], k === 1 ? '#dcd6c6' : r.pick(GLAZES)) }
            if (k) for (let i = 0; i < 6; i++) { kit.add('cylinder', 'glaze', [(i - 2.5) * 0.21, y - 0.085, -0.03], [0.07, 0.075, 0.07], vary(r, i % 2 ? '#dcd6c6' : '#6d8a94', 0.08)); kit.add('ring', 'glaze', [(i - 2.5) * 0.21 + 0.04, y - 0.08, -0.03], [0.05, 0.055, 0.07], '#cfc8b6') }
        })
        jug(kit, r, [-0.5, 0.908, 0.02], 0.27); jug(kit, r, [-0.24, 0.908, 0.0], 0.19); fruitBowl(kit, r, [0.16, 0.908, 0.04]); candle(kit, r, [0.52, 0.908, 0.03])
    },
    shelf(kit, r) {
        const {wood} = hand(kit, r), color = r.pick([WOOD, DARK, '#8a6743'])
        for (const s of [-1, 1]) wood([s * 0.53, 1.02, 0], [0.036, 2.04, 0.32], color); for (let i = 0; i < 5; i++) wood([(i - 2) * 0.208, 1.02, -0.155], [0.205, 1.98, 0.018], color); wood([0, 2.03, 0.01], [1.14, 0.045, 0.36], color); wood([0, 0.05, 0.0], [1.03, 0.1, 0.3], color)
        for (let k = 0; k < 5; k++) {
            const y = 0.115 + k * 0.385; if (k) wood([0, y - 0.0125, 0], [1.03, 0.025, 0.3], color); if (k === 4) { crateOf(kit, r, [-0.26, y, 0]); jug(kit, r, [0.2, y, 0], 0.24); jug(kit, r, [0.41, y, 0.02], 0.17, undefined, false); continue }
            const cut = r.range(-0.15, 0.3), left = r.chance(0.5); books(kit, r, left ? -0.5 : cut + 0.02, left ? cut : 0.5, y, -0.13, 0.34)
            const x = left ? (cut + 0.5) / 2 : (cut - 0.5) / 2, wide = left ? 0.5 - cut : cut + 0.5; if (wide > 0.3) r.pick([() => jug(kit, r, [x, y, 0], 0.22), () => flowers(kit, r, [x, y, 0.02], 0.13), () => { for (let i = 0; i < 3; i++) kit.add('box', 'cloth', [x + r.around(0.01), y + 0.022 + i * 0.043, -0.01], [0.24, 0.04, 0.18], vary(r, r.pick(BOOKS), 0.12), [0, r.around(0.2), 0]) }])()
        }
    },
    counter(kit, r, {style}) {
        const {wood, iron} = hand(kit, r), color = style.inside.boards
        kit.add('box', 'lacquer', [0, 0.44, -0.02], [1.72, 0.76, 0.5], vary(r, color, 0.05)); wood([0, 0.03, -0.03], [1.68, 0.1, 0.44], DARK)
        for (let i = 0; i < 3; i++) { panel(kit, r, [(i - 1) * 0.57, 0.35, 0.235], [0.54, 0.52], 'lacquer', color, i ? -1 : 1); panel(kit, r, [(i - 1) * 0.57, 0.73, 0.235], [0.54, 0.16], 'lacquer', color) }
        for (let i = 0; i < 3; i++) wood([0, 0.85, -0.19 + i * 0.2], [1.8, 0.05, 0.198], PALE)
        // Bread on a board, a stone sink with a jug, bowls and a jar of spoons.
        wood([-0.5, 0.886, 0.04], [0.46, 0.022, 0.28], WOOD, [0, r.around(0.15), 0]); loaf(kit, r, [-0.55, 0.897, 0.03], r.around(0.4)); iron([-0.33, 0.902, 0.05], [0.03, 0.006, 0.2], '#8d9092', [0, 0.3, 0]); kit.add('box', 'board', [-0.29, 0.904, 0.18], [0.028, 0.018, 0.1], DARK, [0, 0.3, 0])
        kit.add('box', 'flag', [0.2, 0.9, 0.01], [0.56, 0.1, 0.42], vary(r, '#a39c90', 0.05)); kit.add('box', 'plain', [0.2, 0.949, 0.01], [0.46, 0.006, 0.32], '#3c4a4c'); jug(kit, r, [0.62, 0.876, -0.06], 0.26)
        kit.add('cylinder', 'glaze', [-0.12, 0.95, -0.14], [0.12, 0.15, 0.12], vary(r, r.pick(GLAZES), 0.06)); for (let i = 0; i < 5; i++) kit.add('cylinder', 'board', [-0.12 + r.around(0.03), 1.07, -0.14 + r.around(0.03)], [0.012, 0.26, 0.012], PALE, [r.around(0.2), 0, r.around(0.2)])
        for (let i = 0; i < 3; i++) kit.add('bowl', 'glaze', [0.77, 0.905 + i * 0.022, 0.12], [0.17, 0.07, 0.17], vary(r, r.pick(GLAZES), 0.06))
    },
    chest(kit, r) {
        const {wood, iron} = hand(kit, r), color = r.pick([WOOD, '#6a4428', '#5c5139'])
        for (let i = 0; i < 3; i++) { for (const s of [-1, 1]) wood([0, 0.09 + i * 0.12, s * 0.235], [0.9, 0.117, 0.03], color); for (const s of [-1, 1]) wood([s * 0.445, 0.09 + i * 0.12, 0], [0.03, 0.117, 0.46], color) } wood([0, 0.02, 0], [0.95, 0.05, 0.52], DARK)
        kit.add('cap', 'board', [0, 0.385, 0], [0.94, 0.4, 0.5], vary(r, color, 0.1)); wood([0, 0.385, 0], [0.92, 0.03, 0.49], DARK)
        for (const x of [-0.3, 0.3]) { kit.add('cap', 'metal', [x, 0.387, 0], [0.05, 0.42, 0.515], IRON); iron([x, 0.19, 0.252], [0.05, 0.38, 0.008], IRON) } iron([0, 0.36, 0.256], [0.11, 0.14, 0.012], BRASS); kit.add('ring', 'metal', [0, 0.32, 0.27], [0.06, 0.07, 0.1], IRON)
        for (const s of [-1, 1]) kit.add('ring', 'metal', [s * 0.475, 0.24, 0], [0.13, 0.11, 0.12], IRON, [0, Math.PI / 2, 0])
    },
    barrels(kit, r) { barrel(kit, r, [-0.28, 0, 0], 0.8); barrel(kit, r, [0.27, 0, 0.0], 0.62, false); jug(kit, r, [-0.28, 0.8, 0.02], 0.2) },
    settle(kit, r) {
        const {wood, cloth} = hand(kit, r), wool = r.pick(WOOLS)
        for (let i = 0; i < 6; i++) wood([(i - 2.5) * 0.215, 0.76, -0.245], [0.211, 0.86, 0.028], WOOD, [-0.05, 0, 0]); wood([0, 1.18, -0.265], [1.35, 0.07, 0.06], DARK)
        for (const s of [-1, 1]) { wood([s * 0.655, 0.36, 0.0], [0.045, 0.72, 0.52], WOOD); wood([s * 0.655, 0.74, 0.02], [0.075, 0.045, 0.56], DARK); wood([s * 0.655, 0.95, -0.22], [0.045, 0.5, 0.1], WOOD) }
        for (let i = 0; i < 3; i++) wood([0, 0.43, -0.13 + i * 0.145], [1.28, 0.035, 0.142], WOOD); for (let i = 0; i < 4; i++) wood([(i - 1.5) * 0.32, 0.21, 0.19], [0.314, 0.4, 0.025], WOOD)
        for (const s of [-1, 1]) cloth([s * 0.32, 0.49, 0.03], [0.6, 0.09, 0.42], wool); kit.add('ball', 'cloth', [-0.44, 0.66, -0.12], [0.38, 0.36, 0.17], vary(r, r.pick(WOOLS), 0.08), [-0.25, 0.2, 0.1])
        // A blanket thrown over the arm.
        const plaid = r.pick(WOOLS); cloth([0.655, 0.775, 0.06], [0.13, 0.025, 0.34], plaid); cloth([0.73, 0.6, 0.06], [0.022, 0.36, 0.34], plaid); cloth([0.6, 0.67, 0.06], [0.022, 0.22, 0.34], plaid)
    },
    desk(kit, r) {
        const {wood, pole} = hand(kit, r)
        for (let i = 0; i < 3; i++) wood([0, 0.745, -0.42 + i * 0.195], [1.22, 0.04, 0.192], WOOD); for (const s of [-1, 1]) for (const z of [-0.45, 0.0]) wood([s * 0.55, 0.36, z], [0.06, 0.73, 0.06], DARK); wood([0, 0.67, 0.02], [1.06, 0.12, 0.03], DARK); panel(kit, r, [0, 0.67, 0.04], [0.46, 0.1], 'wood', WOOD)
        for (const s of [-1, 1]) { kit.add('box', 'cloth', [s * 0.105 - 0.12, 0.779, -0.16], [0.205, 0.018, 0.28], '#5a2f25', [0, 0, s * 0.09]); kit.add('box', 'plain', [s * 0.1 - 0.12, 0.79, -0.16], [0.19, 0.016, 0.26], '#e2d8bd', [0, 0, s * 0.09]); for (let i = 0; i < 8; i++) kit.add('box', 'plain', [s * 0.1 - 0.12, 0.7995 + 0.0, -0.26 + i * 0.027], [r.range(0.1, 0.15), 0.002, 0.004], '#6b5f4e', [0, 0, s * 0.09]) }
        for (let i = 0; i < 4; i++) kit.add('box', 'plain', [0.3 + r.around(0.03), 0.768 + i * 0.002, -0.2 + r.around(0.03)], [0.2, 0.002, 0.28], '#ddd3b8', [0, r.around(0.4), 0])
        kit.add('cylinder', 'glaze', [0.46, 0.79, -0.4], [0.055, 0.05, 0.055], '#1f2a33'); kit.add('leaf', 'leaf', [0.46, 0.8, -0.4], [0.1, 0.24, 0.06], '#e6e1d4', [0.35, 0.8, 0.2]); candle(kit, r, [-0.48, 0.765, -0.38], 0.13); books(kit, r, 0.05, 0.36, 0.765, -0.5, 0.26)
        chair(kit, r, [r.around(0.1), 0, 0.24], Math.PI + r.around(0.25)); pole([0, 0.2, -0.45], [0.035, 1.06, 0.035], DARK, [0, 0, Math.PI / 2])
    },
    table(kit, r) {
        const {wood, cloth} = hand(kit, r), top = r.pick([WOOD, '#8a6743', '#6f4c30'])
        for (let i = 0; i < 4; i++) wood([r.around(0.006), 0.735, -0.315 + i * 0.21], [1.46, 0.05, 0.206], top)
        for (const s of [-1, 1]) { for (const z of [-0.29, 0.29]) { wood([s * 0.58, 0.63, z], [0.09, 0.17, 0.09], DARK); kit.add('barrel', 'wood', [s * 0.58, 0.36, z], [0.1, 0.4, 0.1], vary(r, DARK, 0.1)); wood([s * 0.58, 0.09, z], [0.08, 0.18, 0.08], DARK) } wood([s * 0.58, 0.15, 0], [0.05, 0.06, 0.5], DARK); wood([0, 0.665, s * 0.3], [1.08, 0.09, 0.03], DARK) } wood([0, 0.15, 0], [1.12, 0.06, 0.06], DARK)
        cloth([0, 0.764, 0], [0.42, 0.006, 0.86], LINEN); for (const s of [-1, 1]) cloth([0, 0.68, s * 0.432], [0.42, 0.17, 0.008], LINEN)
        flowers(kit, r, [0.02, 0.768, 0.02], 0.17); loaf(kit, r, [-0.3, 0.76, 0.14], r.around(0.8)); candle(kit, r, [0.3, 0.76, -0.05]); fruitBowl(kit, r, [-0.36, 0.76, -0.16])
        for (const [x, z] of [[-0.36, 0.62], [0.36, 0.64], [-0.38, -0.63], [0.36, -0.62]]) { if (r.chance(0.12)) continue; chair(kit, r, [x + r.around(0.05), 0, z + Math.sign(z) * r.range(-0.04, 0.05)], (z > 0 ? Math.PI : 0) + r.around(0.2)); if (r.chance(0.7)) { plate(kit, r, [x, 0.773, Math.sign(z) * 0.29], 0.22, [0, 0, 0]); mug(kit, r, [x + 0.17, 0.76, Math.sign(z) * 0.24], r.pick(GLAZES)) } }
    },
    sacks(kit, r) {
        const sack = (x: number, z: number, h: number, lean: number) => { kit.add('sack', 'cloth', [x, h * 0.49, z], [h * 0.82, h, h * 0.76], vary(r, '#a08860', 0.1), [r.around(0.05), r.range(0, 6), lean]); kit.at([x - lean * h * 0.36, h * 0.86, z], [], () => kit.add('ring', 'cloth', [0, 0, 0], [h * 0.26, h * 0.26, h * 0.3], '#6d5636', [Math.PI / 2, 0, 0])) }
        sack(-0.24, -0.05, 0.6, 0.06); sack(0.22, -0.06, 0.54, -0.08); kit.add('barrel', 'cloth', [0.02, 0.16, 0.16], [0.36, 0.32, 0.34], '#a9916a'); kit.add('ball', 'plain', [0.02, 0.31, 0.16], [0.27, 0.09, 0.25], '#c9a764')
    },
    goods(kit, r, {style}) {
        const {wood, cloth} = hand(kit, r), color = style.inside.boards
        for (const s of [-1, 0, 1]) kit.add('box', 'lacquer', [s * 0.83, 1.07, 0], [0.036, 2.13, 0.35], vary(r, color, 0.05)); kit.add('box', 'lacquer', [0, 1.07, -0.175], [1.66, 2.1, 0.02], vary(r, color, 0.05)); kit.add('box', 'lacquer', [0, 2.14, 0.01], [1.76, 0.09, 0.42], vary(r, color, 0.05))
        for (let k = 0; k < 6; k++) {
            const y = 0.12 + k * 0.345; wood([0, y - 0.014, 0], [1.63, 0.028, 0.33], PALE)
            for (const s of [-1, 1]) r.pick([
                () => { for (let i = 0; i < 6; i++) { const h = r.range(0.18, 0.27); kit.add('cylinder', 'glaze', [s * 0.415 + (i - 2.5) * 0.12, y + h * 0.35, r.around(0.03)], [0.085, h * 0.7, 0.085], vary(r, r.pick(['#3f5a45', '#6a4a2c', '#40566b', '#7c3a2e']), 0.12)); kit.add('cylinder', 'glaze', [s * 0.415 + (i - 2.5) * 0.12, y + h * 0.85, 0], [0.034, h * 0.34, 0.034], vary(r, '#4b4a3c', 0.12)) } },
                () => { for (let i = 0; i < 4; i++) { const h = r.range(0.18, 0.26); jug(kit, r, [s * 0.415 + (i - 1.5) * 0.19, y, 0], h, undefined, false); kit.add('cylinder', 'cloth', [s * 0.415 + (i - 1.5) * 0.19, y + h, 0], [h * 0.5, 0.03, h * 0.5], LINEN) } },
                () => { for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) cloth([s * 0.415 + (i - 1) * 0.25, y + 0.03 + j * 0.058, 0], [0.235, 0.055, 0.27], r.pick(WOOLS)) },
                () => crate(kit, r, [s * 0.415, y, 0.0], [0.66, 0.2, 0.28], 0, r.pick(['#b3392a', '#c98a2b', '#7d9a35', '#d0682a'])),
                () => { for (let i = 0; i < 3; i++) { kit.add('box', 'plain', [s * 0.415 + (i - 1) * 0.25, y + 0.09, 0], [0.22, 0.18, 0.24], vary(r, '#a98a5e', 0.15), [0, r.around(0.08), 0]); kit.add('box', 'cloth', [s * 0.415 + (i - 1) * 0.25, y + 0.09, 0], [0.222, 0.182, 0.02], '#d9ccb0', [0, r.around(0.02), 0]) } },
            ])()
        }
    },
    till(kit, r, {style}) {
        const {wood, rod, iron} = hand(kit, r), color = style.inside.boards
        kit.add('box', 'lacquer', [0, 0.5, 0], [2.22, 0.94, 0.56], vary(r, color, 0.05)); wood([0, 0.04, 0], [2.26, 0.1, 0.6], DARK); for (let i = 0; i < 2; i++) wood([0, 0.99, -0.16 + i * 0.33], [2.34, 0.055, 0.328], WOOD)
        for (let i = 0; i < 4; i++) panel(kit, r, [(i - 1.5) * 0.55, 0.53, 0.285], [0.51, 0.74], 'lacquer', color); kit.add('box', 'lacquer', [0, 0.93, 0.3], [2.26, 0.06, 0.05], vary(r, color, 0.05))
        // Scales, a jar of sweets, a ledger and a bell.
        rod([-0.62, 1.2, 0], [0.024, 0.36, 0.024], BRASS); rod([-0.62, 1.03, 0], [0.16, 0.025, 0.16], BRASS); iron([-0.62, 1.37, 0], [0.46, 0.016, 0.02], BRASS); for (const s of [-1, 1]) { rod([-0.62 + s * 0.215, 1.27, 0], [0.006, 0.2, 0.006], BRASS); kit.add('bowl', 'metal', [-0.62 + s * 0.215, 1.165, 0], [0.18, 0.035, 0.18], BRASS) } for (let i = 0; i < 5; i++) kit.add('ball', 'glaze', [-0.405 + r.around(0.04), 1.185, r.around(0.04)], [0.05, 0.05, 0.05], vary(r, '#b3392a', 0.2))
        for (const [x, c] of [[0.1, '#b85a4a'], [0.28, '#c9a24a']] as [number, string][]) { kit.add('cylinder', 'glaze', [x, 1.11, -0.08], [0.14, 0.19, 0.14], vary(r, c, 0.1)); kit.add('cylinder', 'wood', [x, 1.215, -0.08], [0.11, 0.03, 0.11], DARK) }
        kit.add('box', 'cloth', [0.62, 1.035, 0.03], [0.3, 0.035, 0.22], '#5a2f25', [0, 0.2, 0]); kit.add('box', 'plain', [0.62, 1.055, 0.03], [0.28, 0.008, 0.2], '#e2d8bd', [0, 0.2, 0]); kit.add('ball', 'metal', [0.94, 1.05, 0.08], [0.11, 0.09, 0.11], BRASS); kit.add('ball', 'metal', [0.94, 1.1, 0.08], [0.02, 0.03, 0.02], BRASS); candle(kit, r, [-0.98, 1.0175, 0.02])
    },
}
function crateOf(kit: Kit, r: Rand, at: V3) { crate(kit, r, at, [0.4, 0.2, 0.24], 0) }

