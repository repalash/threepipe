import {type Kit, type Rand, vary} from './kit.js'

// Ported from procedural-island-skills (github.com/proyecto26/procedural-island-skills, src/build/bridges.js of version 0.1.1),
// MIT License, Copyright (c) 2026 Proyecto 26: see things/LICENSE. The parts are theirs, one for one; the materials are ours (kit.ts).

/** a bridge along z about its middle: how long and wide, how high its two ends lie, how much it rises between them, and the water */
export interface Span {length: number, width: number, from: number, to: number, rise: number, water: number}
/** how high its floor is, `z` metres along it */
export const deckAt = (b: Span, z: number) => { const t = Math.min(1, Math.max(0, z / b.length + 0.5)); return b.from + (b.to - b.from) * t + b.rise * 4 * t * (1 - t) }
/** a stone arch with parapets, or beams, planks and rails */
export function bridge(kit: Kit, r: Rand, kind: 'stone' | 'timber', b: Span) {
    const floor = (z: number) => deckAt(b, z), lean = (z: number) => -Math.atan((floor(z + 0.05) - floor(z - 0.05)) / 0.1)
    const draw = kind === 'stone' ? stoneArch : timberSpan
    draw(kit, r, b, floor, lean)
}

function stoneArch(kit: Kit, r: Rand, {length, width, water}: Span, floor: (z: number) => number, lean: (z: number) => number) {
    const end = length / 2, open = end - 0.95, crown = floor(0) - 0.42, foot = water - 0.35, stone = '#8f8778', sides = [-1, 1], face = width / 2 + 0.1
    const under = (z: number) => (Math.abs(z) < open ? foot + (crown - foot) * Math.sqrt(1 - (z / open) ** 2) : water - 1.6)
    // The ring of the arch runs through the whole width, so it also makes the vault.
    const ring = Math.max(13, Math.round(open * 5) | 1)
    for (let i = 0; i < ring; i++) {
        const a = Math.PI * (i + 0.5) / ring, z = Math.cos(a) * open, y = foot + Math.sin(a) * (crown - foot), turn = Math.atan2(Math.sin(a) / (crown - foot), Math.cos(a) / open)
        const arc = Math.PI * Math.hypot(Math.sin(a) * open, Math.cos(a) * (crown - foot)) / ring
        kit.add('box', 'stone', [0, y + Math.sin(turn) * 0.15, z + Math.cos(turn) * 0.15], [width + 0.32 + r.around(0.03), arc + 0.015, 0.32], vary(r, stone, 0.14), [-turn, 0, 0])
    }
    // Side walls: courses of stones, cut away above the ring and below the deck.
    const course = 0.23, bottom = water - 1.2
    for (const s of sides) for (let y = bottom, row = 0; y < floor(0); y += course, row++) for (let z = -end - 0.1 - (row % 2) * 0.2; z < end + 0.1;) {
        const w = r.range(0.32, 0.62), mid = z + w / 2; z += w
        if (Math.abs(mid) > end + 0.1 || y + course * 0.4 > floor(mid) || y + course < under(mid) + 0.2) continue
        kit.add('box', 'stone', [s * (face - 0.12), Math.min(y + course / 2, floor(mid) - 0.08), mid], [0.24 + r.around(0.02), course - 0.016, w - 0.016], vary(r, stone, 0.17), [r.around(0.012), 0, r.around(0.012)])
    }
    // Rubble behind the side walls, so no light comes through the joints.
    for (let z = -end + 0.12; z < end; z += 0.24) { const low = under(z) + (Math.abs(z) < open ? 0.22 : 0), high = floor(z) - 0.2; if (high > low) for (const s of sides) kit.add('box', 'stone', [s * (face - 0.27), (low + high) / 2, z], [0.2, high - low, 0.26], '#4f493f') }
    // Floor of worn slabs, on a bed that closes the joints.
    for (let z = -end; z < end; z += 0.34) {
        const mid = Math.min(z + 0.17, end - 0.12), tilt = lean(mid)
        kit.add('box', 'stone', [0, floor(mid) - 0.17, mid], [width, 0.24, 0.4], '#5d564b', [tilt, 0, 0])
        for (let x = -width / 2 + 0.1; x < width / 2 - 0.12;) { let w = r.range(0.3, 0.6); if (width / 2 - 0.1 - x - w < 0.2) w = width / 2 - 0.1 - x; kit.add('box', 'stone', [x + w / 2, floor(mid) - 0.05 + r.around(0.008), mid], [w - 0.02, 0.1, 0.325], vary(r, '#8b8376', 0.16), [tilt, r.around(0.02), 0]); x += w }
    }
    // Parapets with coping stones, and a pillar at each corner.
    for (const s of sides) {
        for (let row = 0; row < 2; row++) for (let z = -end - row * 0.2; z < end;) { const w = r.range(0.36, 0.6), mid = z + w / 2; z += w; if (Math.abs(mid) < end - 0.05) kit.add('box', 'stone', [s * (face - 0.03), floor(mid) + 0.12 + row * 0.22, mid], [0.24 + r.around(0.02), 0.21, w - 0.014], vary(r, stone, 0.17), [lean(mid), 0, 0]) }
        for (let z = -end; z < end; z += 0.62) { const mid = Math.min(z + 0.31, end - 0.2); kit.add('box', 'stone', [s * (face - 0.03), floor(mid) + 0.5, mid], [0.34, 0.12, 0.61], vary(r, '#a39a89', 0.12), [lean(mid), r.around(0.01), 0]) }
        for (const e of [-1, 1]) { const y = floor(e * end); kit.add('box', 'stone', [s * (face + 0.02), y + 0.1, e * end], [0.44, 1.5, 0.44], vary(r, stone, 0.1)); kit.add('box', 'stone', [s * (face + 0.02), y + 0.91, e * end], [0.56, 0.13, 0.56], vary(r, '#a39a89', 0.1)) }
    }
}

function timberSpan(kit: Kit, r: Rand, {length, width, water}: Span, floor: (z: number) => number, lean: (z: number) => number) {
    const end = length / 2, wood = '#7d6146', dark = '#5e4833', parts = 8
    const along = (x: number, lift: number, w: number, h: number, color: string) => { for (let i = 0; i < parts; i++) { const z = -end + (length * (i + 0.5)) / parts; kit.add('box', 'wood', [x, floor(z) + lift, z], [w, h, length / parts + 0.04], vary(r, color, 0.08), [lean(z), 0, 0]) } }
    for (const s of [-1, 1]) {
        along(s * (width / 2 - 0.25), -0.2, 0.2, 0.26, dark); along(s * (width / 2 + 0.02), 0.96, 0.11, 0.1, wood); along(s * (width / 2 + 0.02), 0.52, 0.06, 0.1, wood)
        const posts = Math.max(4, Math.round(length / 1.5))
        for (let i = 0; i <= posts; i++) { const z = -end + 0.08 + ((length - 0.16) * i) / posts; kit.add('box', 'wood', [s * (width / 2 + 0.02), floor(z) + 0.4, z], [0.14, 1.36, 0.14], vary(r, dark, 0.12), [0, r.around(0.05), 0]); kit.add('box', 'wood', [s * (width / 2 + 0.02), floor(z) + 1.1, z], [0.19, 0.06, 0.19], vary(r, wood, 0.1)) }
        // Struts from the banks up to the beams.
        for (const e of [-1, 1]) { const z0 = e * (end - 0.7), z1 = e * end * 0.3, y0 = water - 0.2, y1 = floor(z1) - 0.32, l = Math.hypot(z1 - z0, y1 - y0); kit.add('box', 'wood', [s * (width / 2 - 0.25), (y0 + y1) / 2, (z0 + z1) / 2], [0.17, 0.17, l], vary(r, dark, 0.1), [-Math.atan2(y1 - y0, z1 - z0), 0, 0]) }
    }
    for (let z = -end + 0.11; z < end; z += 0.225) kit.add('box', 'wood', [r.around(0.03), floor(z) - 0.035 + r.around(0.006), z], [width + 0.12 + r.around(0.06), 0.07, 0.205], vary(r, wood, 0.2), [lean(z), r.around(0.012), 0])
    // Stone blocks that carry the beams on each bank.
    for (const e of [-1, 1]) for (let y = water - 0.9; y < floor(e * end) - 0.36; y += 0.3) for (let x = -width / 2; x < width / 2; x += 0.56) kit.add('box', 'stone', [x + 0.28 + r.around(0.02), y + 0.15, e * (end - 0.25)], [0.55, 0.29, 0.6 + r.around(0.05)], vary(r, '#857d70', 0.16), [0, r.around(0.03), 0])
}
