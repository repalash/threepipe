import {type Kit, type Rand, type V3, vary} from './kit.js'
import {foliage, gableRoof, STORYBOOK, strut} from './parts.js'

// Ported from procedural-island-skills (github.com/proyecto26/procedural-island-skills, src/build/props.js of version 0.1.1),
// MIT License, Copyright (c) 2026 Proyecto 26: see things/LICENSE. The parts are theirs, one for one; the materials are ours (kit.ts).
// Each draws in the kit's frame, standing on y = 0 with its front to +z.

const WOOD = '#7a5c40', DARK = '#553c28', STONE = '#968c7e', IRON = '#2b2d2e', TAU = Math.PI * 2
const each = (n: number, draw: (i: number, a: number) => void) => { for (let i = 0; i < n; i++) draw(i, (i / n) * TAU) }
const ringOf = (kit: Kit, r: Rand, {y, radius, count, h, depth, color = STONE}: {y: number, radius: number, count: number, h: number, depth: number, color?: string}) => each(count, (_i, a) => kit.add('box', 'stone', [Math.sin(a) * radius, y, Math.cos(a) * radius], [(TAU * radius) / count - 0.015, h, depth + r.around(0.03)], vary(r, color, 0.2), [r.around(0.03), a, r.around(0.03)]))

export function barrel(kit: Kit, r: Rand, [x, y, z]: V3, h = 0.85, lid = true) {
    kit.add('barrel', 'wood', [x, y + h / 2, z], [h * 0.72, h, h * 0.72], vary(r, WOOD, 0.2), [0, r.range(0, 6), 0])
    for (const v of [0.14, 0.34, 0.66, 0.86]) { const w = h * (0.735 - Math.abs(v - 0.5) * 0.2); kit.add('cylinder', 'metal', [x, y + h * v, z], [w, 0.045, w], '#46403a') }
    if (!lid) { kit.add('cylinder', 'wood', [x, y + h - 0.05, z], [h * 0.55, 0.11, h * 0.55], '#22303a') }
}

/** An open box of planks with fruit, or closed when `load` is missing. */
export function crate(kit: Kit, r: Rand, [x, y, z]: V3, [w, h, d]: V3, turn: number, load?: string) {
    kit.at([x, y, z], [turn], () => {
        for (const s of [-1, 1]) {
            for (let i = 0; i < 3; i++) { const v = (i + 0.5) / 3; kit.add('box', 'wood', [0, h * v, s * (d / 2 - 0.012)], [w, h / 3 - 0.02, 0.024], vary(r, '#94744f', 0.2)); kit.add('box', 'wood', [s * (w / 2 - 0.012), h * v, 0], [0.024, h / 3 - 0.02, d], vary(r, '#94744f', 0.2)) }
            for (const t of [-1, 1]) kit.add('box', 'wood', [s * (w / 2 - 0.03), h / 2, t * (d / 2 + 0.008)], [0.06, h, 0.024], vary(r, WOOD, 0.16))
        }
        kit.add('box', 'wood', [0, load ? h * 0.55 : h - 0.012, 0], [w - 0.03, 0.03, d - 0.03], load ? '#4a3524' : vary(r, '#94744f', 0.2))
        if (load) for (let i = 0; i < 26; i++) { const s = r.range(0.075, 0.105); kit.add('ball', 'plain', [r.around(w / 2 - 0.07), h * 0.68 + r.range(0, h * 0.34), r.around(d / 2 - 0.07)], [s, s * 0.95, s], vary(r, load, 0.24)) }
    })
}
const FRUIT = ['#b3392a', '#c98a2b', '#7d9a35', '#d0682a', '#7a3c5c']

export const OUTDOOR: Record<string, (kit: Kit, r: Rand) => void> = {
    well(kit, r) {
        for (let i = -2; i < 4; i++) ringOf(kit, r, {y: 0.1 + i * 0.2, radius: 0.72, count: 13 + (i & 1), h: 0.19, depth: 0.3})
        ringOf(kit, r, {y: 0.86, radius: 0.74, count: 11, h: 0.11, depth: 0.42, color: '#a89e8e'}); kit.add('cylinder', 'glass', [0, 0.45, 0], [1.2, 0.04, 1.2], '#0e1a1e')
        for (const s of [-1, 1]) { kit.add('box', 'wood', [s * 0.82, 1.35, 0], [0.13, 1.7, 0.13], vary(r, DARK)); for (const t of [-1, 1]) strut(kit, r, s * 0.82, [1.75, 0], [2.12, t * 0.45], 0.08, DARK) }
        kit.add('cylinder', 'wood', [0, 1.62, 0], [0.13, 1.6, 0.13], WOOD, [0, 0, Math.PI / 2]); for (let i = 0; i < 7; i++) kit.add('ring', 'cloth', [-0.14 + i * 0.045, 1.62, 0], [0.19, 0.19, 0.36], '#a08a62', [0, Math.PI / 2, 0])
        kit.add('cylinder', 'cloth', [0.02, 1.3, 0.08], [0.022, 0.62, 0.022], '#a08a62'); kit.add('ring', 'metal', [1.02, 1.62, 0], [0.34, 0.34, 0.4], IRON, [0, Math.PI / 2, 0])
        kit.at([0.02, 0.78, 0.08], [], () => { kit.add('cylinder', 'wood', [0, 0.09, 0], [0.27, 0.26, 0.27], vary(r, WOOD)); for (const y of [0.02, 0.17]) kit.add('cylinder', 'metal', [0, y, 0], [0.285, 0.025, 0.285], IRON); kit.add('ring', 'metal', [0, 0.24, 0], [0.26, 0.3, 0.2], IRON) })
        kit.at([0, 2.12, 0], [], () => gableRoof(kit, r, {w: 1.75, d: 1.35, rise: 0.62, eave: 0.2, size: 0.17, style: STORYBOOK}))
    },
    bench(kit, r) {
        for (const s of [-1, 1]) { kit.add('box', 'wood', [s * 0.62, 0.21, 0], [0.09, 0.5, 0.44], vary(r, DARK)); kit.add('box', 'wood', [s * 0.62, 0.68, -0.22], [0.08, 0.56, 0.07], vary(r, DARK), [-0.16, 0, 0]) }
        for (let i = 0; i < 3; i++) kit.add('box', 'wood', [r.around(0.01), 0.48, -0.15 + i * 0.15], [1.55, 0.05, 0.138], vary(r, WOOD, 0.16)); for (let i = 0; i < 2; i++) kit.add('box', 'wood', [r.around(0.01), 0.68 + i * 0.17, -0.225 - i * 0.03], [1.55, 0.145, 0.04], vary(r, WOOD, 0.16), [-0.16, 0, 0])
    },
    signpost(kit, r) {
        kit.add('box', 'wood', [0, 1.05, 0], [0.13, 2.5, 0.13], vary(r, DARK)); kit.add('cone', 'wood', [0, 2.38, 0], [0.2, 0.18, 0.2], DARK); each(6, (_i, a) => kit.add('box', 'stone', [Math.sin(a) * 0.17, 0.04, Math.cos(a) * 0.17], [0.17, 0.2, 0.15], vary(r, STONE, 0.2), [0, a, 0]))
        for (let i = 0; i < 3; i++) kit.at([0, 2.02 - i * 0.29, 0], [r.range(0, TAU)], () => { kit.add('box', 'paint', [0.32, 0, 0.085], [0.78, 0.2, 0.035], vary(r, ['#c9b48a', '#8c4a35', '#4a6b5a'][i], 0.1)); kit.add('box', 'paint', [0.71, 0, 0.085], [0.145, 0.145, 0.023], vary(r, ['#c9b48a', '#8c4a35', '#4a6b5a'][i], 0.1), [0, 0, Math.PI / 4]); for (let k = 0; k < 9; k++) { const tall = r.chance(0.7); kit.add('box', 'plain', [0.06 + k * 0.066, tall ? 0 : r.around(0.03), 0.108], tall ? [0.013, 0.082, 0.004] : [0.05, 0.013, 0.004], '#2b2119', [0, 0, r.around(0.12)]) } })
    },
    barrels(kit, r) { barrel(kit, r, [-0.34, 0, r.around(0.08) - 0.16]); barrel(kit, r, [0.34, 0, -0.11], 0.78, false); if (r.chance(0.6)) barrel(kit, r, [0.02, 0, 0.4], 0.52) },
    crates(kit, r) { crate(kit, r, [-0.3, 0, 0], [0.62, 0.4, 0.46], r.around(0.15), r.pick(FRUIT)); crate(kit, r, [0.38, 0, 0.04], [0.56, 0.42, 0.46], r.around(0.2)); crate(kit, r, [0.36, 0.42, 0.03], [0.5, 0.3, 0.4], r.around(0.3), r.pick(FRUIT)) },
    woodpile(kit, r) {
        for (const s of [-1, 1]) { kit.add('box', 'wood', [s * 0.86, 0.5, -0.24], [0.09, 1.6, 0.09], vary(r, DARK)); kit.add('box', 'wood', [s * 0.86, 0.38, 0.24], [0.09, 1.34, 0.09], vary(r, DARK)) }
        for (let i = 0; i < 4; i++) kit.add('box', 'wood', [0, 1.29 - i * 0.055, -0.34 + i * 0.22], [2, 0.035, 0.25], vary(r, '#6f5a45', 0.18), [0.25, 0, 0])
        let y = 0.1; for (let row = 0; row < 6; row++) { for (let x = -0.74 + (row % 2) * 0.08; x < 0.76;) { const s = r.range(0.13, 0.2), z = r.around(0.04); kit.add('cylinder', 'wood', [x + s / 2, y, z], [s, 0.52, s], vary(r, '#5b4634', 0.2), [Math.PI / 2, 0, 0]); kit.add('cylinder', 'plain', [x + s / 2, y, z], [s * 0.84, 0.526, s * 0.84], vary(r, '#c09a68', 0.16), [Math.PI / 2, 0, 0]); x += s + 0.004 } y += 0.152 }
    },
    laundry(kit, r) {
        const rope = (t: number) => 1.95 - Math.sin(t * Math.PI) * 0.16
        for (const s of [-1, 1]) { kit.add('cylinder', 'wood', [s * 1.6, 0.83, 0], [0.09, 2.5, 0.09], vary(r, DARK)); kit.add('box', 'wood', [s * 1.6, 1.96, 0], [0.07, 0.07, 0.5], DARK) }
        for (let i = 0; i < 10; i++) { const a = i / 10, b = (i + 1) / 10, dy = rope(b) - rope(a); kit.add('cylinder', 'cloth', [(a + b) * 1.6 - 1.6, (rope(a) + rope(b)) / 2, 0], [0.014, 0.33, 0.014], '#b9a983', [0, 0, Math.atan2(dy, 0.32) - Math.PI / 2]) }
        for (let x = -1.35; x < 1.2;) {
            const w = r.range(0.34, 0.75), h = r.range(0.5, 1.05), top = rope((x + w / 2 + 1.6) / 3.2); if (x + w > 1.52) break; const color = vary(r, r.pick(['#e6e0d2', '#dcd6c8', '#9fb1bd', '#b98e7d', '#d9c79a']), 0.06)
            kit.add('sheet', 'cloth', [x + w / 2, top, 0], [w, h, r.range(0.09, 0.16)], color)
            for (const s of [0.08, 0.92]) kit.add('box', 'wood', [x + w * s, top, 0], [0.02, 0.09, 0.03], '#b3946a'); x += w + r.range(0.08, 0.2)
        }
    },
    garden(kit, r) {
        for (const s of [-1, 1]) kit.at([0, 0, s * 0.68], [r.around(0.04)], () => {
            for (const t of [-1, 1]) { kit.add('box', 'wood', [0, 0.1, t * 0.46], [2.2, 0.3, 0.05], vary(r, WOOD, 0.2)); kit.add('box', 'wood', [t * 1.1, 0.1, 0], [0.05, 0.3, 0.92], vary(r, WOOD, 0.2)); for (const e of [-1, 1]) kit.add('box', 'wood', [t * 1.06, 0.14, e * 0.43], [0.08, 0.4, 0.08], vary(r, DARK)) }
            kit.add('box', 'plain', [0, 0.1, 0], [2.15, 0.22, 0.88], '#3b2a1c')
            const crop = r.int(0, 2)
            for (const z of [-0.22, 0.22]) for (let x = -0.9; x < 1; x += crop === 1 ? 0.24 : 0.36) {
                if (crop === 0) { for (let i = 0; i < 14; i++) { const a = i * 2.4, up = i / 14; kit.add('leaf', 'leaf', [x + Math.sin(a) * 0.03, 0.22, z + Math.cos(a) * 0.03], [0.22, 0.2, 0.2], vary(r, i > 9 ? '#a9bf6a' : '#6f9a4a', 0.15), [1.25 - up * 1.0, a, 0]) } } else if (crop === 1) foliage(kit, r, [x, 0.34, z], [0.16, 0.34, 0.16], 9, 0.17, '#5d8a35')
                else { strut(kit, r, x, [0.15, z], [1.05, z * 0.75], 0.022, '#a08056'); foliage(kit, r, [x, 0.6, z * 0.87], [0.26, 0.8, 0.24], 34, 0.1, '#4f7a2f', '#c33a24') }
            }
        })
    },
    cart(kit, r) {
        const wheel = (x: number) => kit.at([x, 0.44, -0.6], [Math.PI / 2], () => { kit.add('ring', 'wood', [0, 0, 0], [0.98, 0.98, 1.25], DARK); kit.add('ring', 'metal', [0, 0, 0], [1.02, 1.02, 0.7], IRON); each(8, (_i, a) => kit.add('box', 'wood', [Math.sin(a) * 0.21, Math.cos(a) * 0.21, 0], [0.045, 0.42, 0.045], vary(r, WOOD), [0, 0, -a])); kit.add('cylinder', 'wood', [0, 0, 0], [0.16, 0.2, 0.16], DARK, [Math.PI / 2, 0, 0]) })
        wheel(-0.62); wheel(0.62); kit.add('cylinder', 'wood', [0, 0.44, -0.6], [0.08, 1.3, 0.08], DARK, [0, 0, Math.PI / 2])
        kit.at([0, 0.56, -0.6], [0, 0.13], () => {
            for (let i = 0; i < 6; i++) kit.add('box', 'wood', [-0.42 + i * 0.168, 0, 0], [0.16, 0.045, 1.75], vary(r, WOOD, 0.18)); for (const s of [-1, 1]) { for (let k = 0; k < 2; k++) kit.add('box', 'wood', [s * 0.5, 0.12 + k * 0.17, 0], [0.04, 0.155, 1.75], vary(r, WOOD, 0.18)); kit.add('box', 'wood', [s * 0.4, -0.06, 1.14], [0.07, 0.07, 1.88], vary(r, DARK)) } kit.add('box', 'wood', [0, 0.2, -0.86], [1, 0.33, 0.04], vary(r, WOOD, 0.18))
            if (r.chance(0.5)) { kit.add('ball', 'thatch', [0, 0.16, 0], [0.96, 0.62, 1.66], '#97804a'); for (let i = 0; i < 420; i++) { const x = r.around(0.46), z = r.around(0.82), y = 0.16 + 0.31 * Math.sqrt(Math.max(0, 1 - (x / 0.48) ** 2 - (z / 0.83) ** 2)); kit.add('leaf', 'leaf', [x, y, z], [0.05, r.range(0.18, 0.36), 0.05], vary(r, r.pick(['#c4a762', '#b39552', '#d0b673']), 0.2), [1.35 + r.around(0.4), r.range(0, TAU), r.around(0.3)]) } } else { barrel(kit, r, [-0.2, 0.03, -0.45], 0.6); crate(kit, r, [0.2, 0.03, 0.2], [0.5, 0.32, 0.4], 0.2, r.pick(FRUIT)) }
            kit.add('box', 'wood', [0, -0.06, 1.5], [0.86, 0.06, 0.07], vary(r, DARK)); kit.add('box', 'wood', [0, -0.22, 1.5], [0.06, 0.36, 0.06], DARK)
        })
    },
    hay(kit, r) {
        kit.add('ball', 'thatch', [0, 0.45, 0], [1.5, 2.1, 1.5], '#8f7842')
        // Straws that hang over each other all around.
        for (let i = 0; i < 620; i++) { const y = 1.5 * r.next() ** 0.8, a = i * 2.39996, w = 0.75 * Math.sqrt(Math.max(0.02, 1 - ((y - 0.45) / 1.07) ** 2)), l = r.range(0.24, 0.44); kit.add('leaf', 'leaf', [Math.sin(a) * w, y + 0.06, Math.cos(a) * w], [0.06, l, 0.05], vary(r, r.pick(['#c4a762', '#b39552', '#d0b673']), 0.2), [Math.PI - 0.22 - Math.max(0, y - 0.9) * 1.1 + r.around(0.22), a, r.around(0.35)]) }
        kit.add('cylinder', 'wood', [0, 1.05, 0], [0.07, 1.6, 0.07], DARK)
    },
    stall(kit, r) {
        const color = r.pick(['#8f3b2e', '#31586b', '#4c6b3a', '#b0752c']), w = 2.5
        for (const s of [-1, 1]) { kit.add('box', 'wood', [s * w / 2, 1.07, -0.6], [0.09, 2.9, 0.09], vary(r, DARK)); kit.add('box', 'wood', [s * w / 2, 0.87, 0.6], [0.09, 2.5, 0.09], vary(r, DARK)); strut(kit, r, s * w / 2, [2.44, -0.62], [2.08, 0.66], 0.07, DARK); kit.add('box', 'wood', [s * w / 2, 0.78, 0], [0.06, 0.08, 1.2], WOOD) }
        for (let i = 0; i < 4; i++) kit.add('box', 'wood', [r.around(0.015), 0.86, -0.12 + i * 0.22], [w + 0.1, 0.045, 0.21], vary(r, WOOD, 0.18)); for (let i = 0; i < 3; i++) kit.add('box', 'wood', [0, 0.68 - i * 0.2, 0.62], [w, 0.18, 0.03], vary(r, WOOD, 0.18))
        for (let i = 0; i < 4; i++) kit.at([-0.92 + i * 0.61, 0.89, 0.2], [0, 0.28], () => crate(kit, r, [0, 0.03, 0], [0.54, 0.2, 0.62], r.around(0.05), FRUIT[(i + Math.round(w)) % FRUIT.length]))
        kit.at([0, 2.52, -0.66], [0, 0.29], () => { const n = 12; for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * (w + 0.4), c = i % 2 ? '#e6dcc6' : color, sag = -0.05 * Math.cos((x / (w + 0.4)) * Math.PI); kit.add('box', 'cloth', [x, sag, 0.84], [(w + 0.4) / n + 0.006, 0.018, 1.7], c); kit.at([x, sag, 1.69], [0, -0.29], () => { kit.add('box', 'cloth', [0, -0.08, 0], [(w + 0.4) / n, 0.17, 0.018], c); kit.add('cylinder', 'cloth', [0, -0.16, 0], [(w + 0.4) / n, 0.018, 0.14], c, [Math.PI / 2, 0, 0]) }) } })
        crate(kit, r, [-0.7, 0, -0.35], [0.6, 0.4, 0.45], 0.1); barrel(kit, r, [0.75, 0, -0.35], 0.7)
        // (ours: a lantern under its roof)
        kit.add('cylinder', 'cloth', [0, 2.12, 0.1], [0.015, 0.3, 0.015], IRON); kit.add('box', 'metal', [0, 1.98, 0.1], [0.17, 0.03, 0.17], IRON); kit.add('box', 'metal', [0, 1.72, 0.1], [0.17, 0.03, 0.17], IRON); kit.add('box', 'wick', [0, 1.85, 0.1], [0.12, 0.23, 0.12], '#ffd27a')
    },
    campfire(kit, r) {
        // (ours: the flames)
        for (let i = 0; i < 11; i++) { const a = i * 2.4, w = i * 0.022, h = 0.86 - i * 0.05 + r.around(0.08); kit.add('cone', 'fire', [Math.sin(a) * w, 0.12 + h / 2, Math.cos(a) * w], [0.26 - i * 0.01, h, 0.26 - i * 0.01], i % 3 ? '#ff8a2a' : '#ffd668', [r.around(0.2), 0, r.around(0.2)]) }
        each(11, (_i, a) => { const s = r.range(0.2, 0.3); kit.add('ball', 'stone', [Math.sin(a) * 0.52, 0.05, Math.cos(a) * 0.52], [s, s * 0.8, s * 0.9], vary(r, '#77706a', 0.2), [r.around(0.5), a, 0]) }); kit.add('cylinder', 'plain', [0, 0.015, 0], [0.98, 0.05, 0.98], '#1d1917')
        each(6, (_i, a) => kit.at([Math.sin(a) * 0.2, 0.24, Math.cos(a) * 0.2], [a, -0.72 + r.around(0.1)], () => kit.add('cylinder', 'wood', [0, 0, 0], [0.1, 0.72, 0.1], vary(r, '#3a2a1f', 0.2))))
        for (let i = 0; i < 14; i++) kit.add('bud', 'fire', [r.around(0.26), 0.05, r.around(0.26)], [0.09, 0.05, 0.08], '#ff7a30') // embers
        kit.light([0, 0.45, 0], 9); kit.fires.push(kit.place([0, 0.1, 0])); kit.smoke.push(kit.place([0, 0.95, 0]))
        each(3, (_i, a) => kit.at([Math.sin(a + 0.4) * 1.16, 0.15, Math.cos(a + 0.4) * 1.16], [a + 0.4], () => { kit.add('cylinder', 'wood', [0, 0, 0], [0.32, 1.15, 0.32], vary(r, '#66503c', 0.15), [0, 0, Math.PI / 2]); kit.add('cylinder', 'plain', [0, 0, 0], [0.27, 1.156, 0.27], '#b89566', [0, 0, Math.PI / 2]) }))
    },
    boat(kit, r) {
        // Strakes that follow the curve of the hull from bow to stern, overlapping like slates.
        const long = 3.5, half = (t: number, v: number) => 0.68 * (0.42 + 0.58 * v) * Math.max(0, 1 - Math.abs(t) ** 2.4) ** 0.75, height = (t: number, v: number) => -0.22 + v * 0.62 + t * t * 0.24 * (0.4 + v), color = r.pick(['#2f5d6e', '#7f3a2e', '#d8cfbc', '#4d6b4a']), parts = 10
        for (const s of [-1, 1]) for (let k = 0; k < 6; k++) for (let i = 0; i < parts; i++) {
            const v = (k + 0.5) / 6, t0 = (i / parts) * 2 - 1, t1 = ((i + 1) / parts) * 2 - 1, x0 = half(t0, v), x1 = half(t1, v), z0 = (t0 * long) / 2, z1 = (t1 * long) / 2, l = Math.hypot(x1 - x0, z1 - z0), y0 = height(t0, v), y1 = height(t1, v)
            kit.add('box', k > 3 ? 'paint' : 'wood', [s * (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [0.035, 0.125, l + 0.03], vary(r, k > 3 ? color : '#6d543c', 0.1), [-Math.atan2(y1 - y0, l), Math.atan2(s * (x1 - x0), z1 - z0), s * -(0.5 - v * 0.35)])
        }
        for (let x = -0.3; x <= 0.31; x += 0.2) kit.add('box', 'wood', [x, -0.16, 0], [0.19, 0.03, 2.3 - Math.abs(x)], vary(r, WOOD, 0.15)); for (const z of [-0.95, 0.05, 1]) kit.add('box', 'wood', [0, 0.17, z], [half((z * 2) / long, 0.7) * 1.95, 0.045, 0.26], vary(r, '#91714e', 0.12))
        for (const e of [-1, 1]) kit.add('box', 'wood', [0, 0.2, (e * long) / 2], [0.09, 0.95, 0.12], vary(r, DARK), [e * 0.12, 0, 0])
        for (const s of [-1, 1]) { kit.at([s * 0.3, 0.26, 0.1], [s * 0.09], () => { kit.add('cylinder', 'wood', [0, 0, 0], [0.05, 2.3, 0.05], '#a5845a', [Math.PI / 2, 0, 0]); kit.add('box', 'wood', [0, 0, 1.3], [0.15, 0.03, 0.5], '#a5845a') }) }
        each(4, (i) => kit.add('ring', 'cloth', [0, 0.0 + i * 0.03, 1.3], [0.34, 0.34, 0.5], '#b09a70', [Math.PI / 2, 0, 0]))
    },
}
