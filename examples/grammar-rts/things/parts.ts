import {type Kit, type Rand, type V3, vary} from './kit.js'

// Ported from procedural-island-skills (github.com/proyecto26/procedural-island-skills, src/build/parts.js of version 0.1.1),
// MIT License, Copyright (c) 2026 Proyecto 26: see things/LICENSE. The parts are theirs, one for one; the materials are ours (kit.ts).

/** what a house's things take from its style */
export interface Style {timber: string, trim: string, eaves?: string, roof: string[], cover?: string, tile?: number, thick?: number, stone: string, wall: string, breast: string, framed?: boolean, boards?: boolean, inside: {wall: string, floor: string, boards: string, high: number}}
export const STORYBOOK: Style = {timber: '#442a18', trim: '#5e3c22', eaves: '#8a5d38', roof: ['#a3604a', '#8c4b3a', '#b2745a', '#7c4a40', '#a77762', '#93584a'], stone: '#a39a8c', wall: '#e6d3b0', breast: 'stone', framed: true, tile: 0.29, inside: {wall: '#e6d6b8', floor: '#80603f', boards: '#4f6f63', high: 0.17}}

/** What is left of the span [a, b] beside a hole [c, d], on the side where most of it lies. */
export const beside = ([a, b]: number[], [c, d]: number[]) => (a + b < c + d ? [a, Math.min(b, c)] : [Math.max(a, d), b])

/** Stones in staggered courses along x, on the plane z = 0 and `depth` thick. They are cut to fit around `holes`, { x, y, w, h }. */
export function masonry(kit: Kit, random: Rand, {length, height, depth = 0.34, course = 0.24, stone = 0.55, color, z = 0, rough = 0.03, holes = []}: {length: number, height: number, depth?: number, course?: number, stone?: number, color: string, z?: number, rough?: number, holes?: {x: number, y: number, w: number, h: number}[]}) {
    const rows = Math.max(1, Math.round(height / course))
    for (let row = 0; row < rows; row++) {
        const h = height / rows
        for (let x = -length / 2; x < length / 2 - 0.01;) {
            let w = stone * random.range(0.55, 1.45)
            if (length / 2 - x - w < stone * 0.45) w = length / 2 - x
            const y = (row + 0.5) * h; let span = [x, x + w]
            for (const o of holes) if (y > o.y && y < o.y + o.h) span = beside(span, [o.x - o.w / 2, o.x + o.w / 2])
            const l = span[1] - span[0]; if (l > 0.07) kit.add('box', 'stone', [span[0] + l / 2, y, z + random.around(rough)], [l - 0.014, h - 0.014, depth], vary(random, color, 0.2), [random.around(0.014), random.around(0.014), random.around(0.012)])
            x += w
        }
    }
}

/** A beam between two points of the plane x = `x`, given as [y, z]. */
export function strut(kit: Kit, random: Rand, x: number, [y0, z0]: number[], [y1, z1]: number[], thick: number, color: string) {
    kit.add('box', 'wood', [x, (y0 + y1) / 2, (z0 + z1) / 2], [thick, thick, Math.hypot(y1 - y0, z1 - z0)], vary(random, color, 0.12), [-Math.atan2(y1 - y0, z1 - z0), 0, 0])
}

/** Leaves around a point, pointing out: bushes and flower boxes. */
export function foliage(kit: Kit, random: Rand, [x, y, z]: V3, [w, h, d]: V3, count: number, leaf: number, color: string, flowers?: string) {
    for (let i = 0; i < count; i++) {
        const a = random.range(0, Math.PI * 2), up = random.range(-0.25, 1), r = Math.sqrt(1 - Math.min(1, up * up)) * random.range(0.6, 1)
        const at: V3 = [x + Math.cos(a) * r * w / 2, y + up * h / 2, z + Math.sin(a) * r * d / 2]
        const s = leaf * random.range(0.7, 1.3)
        kit.add('leaf', 'leaf', at, [s, s, s], vary(random, color, 0.25), [random.range(0.3, 1.3), Math.PI / 2 - a, random.around(0.5)])
        if (flowers && random.chance(0.2)) kit.add('bud', 'leaf', [at[0], at[1] + leaf * 0.5, at[2]], [leaf * 0.7, leaf * 0.5, leaf * 0.7], vary(random, flowers, 0.15))
    }
}

/** Tiles, slates or straw on a slope: x along the eave, z from 0 at the ridge down to `run`, y out of the roof. */
export function tiles(kit: Kit, random: Rand, {span, run, style, size = style.tile ?? 0.27, lift = () => 0, skip}: {span: number, run: number, style: Style, size?: number, lift?: (x: number, z: number) => number, skip?: (x: number, z: number) => boolean}) {
    const row = size * 0.82, thick = size * (style.thick ?? 0.2), cover = style.cover ?? 'tile', straw = cover === 'thatch'
    // Straw is as thick as a hand is long. Its body fills the space between the boards and the bundles on top.
    if (straw) for (let i = 0; i < 7; i++) { const x = ((i + 0.5) / 7 - 0.5) * (span + 0.06); kit.add('box', cover, [x, 0.075 + lift(x, run / 2), run / 2 + 0.02], [(span + 0.06) / 7 + 0.01, 0.15, run + 0.05], vary(random, style.roof[1], 0.06)) }
    for (let i = 0; i * row < run - 0.06; i++) {
        const z = run + 0.05 - i * row, n = Math.max(1, Math.round(span / size)), off = (i % 2) * 0.5
        for (let j = 0; j <= n - (off ? 1 : 0); j++) {
            const edge = span / 2 - size * (straw ? 0.86 : 0.3), x = Math.min(edge, Math.max(-edge, ((j + off) / n - 0.5) * span))
            if (skip?.(x, z)) continue
            // Bundles of straw are wide and lie over each other; tiles lie side by side.
            kit.add('shingle', cover, [x, (straw ? 0.13 : 0.045) + thick / 2 + lift(x, z) + random.range(0, straw ? 0.03 : 0.012), z - size * 0.65 + (straw ? random.around(0.05) : 0)], [size * (straw ? 1.75 : 1), thick, size * 1.36], vary(random, random.pick(style.roof), straw ? 0.08 : 0.16), [-0.1 + random.around(0.025), random.around(0.05), random.around(0.03)])
        }
    }
}

/** A gable roof with its ridge along x, sitting on walls whose top is y = 0. `sag` metres are missing in the middle of an old ridge. */
export function gableRoof(kit: Kit, random: Rand, {w, d, rise, eave = 0.42, style, size, sag = 0, finials = false, cut}: {w: number, d: number, rise: number, eave?: number, style: Style, size?: number, sag?: number, finials?: boolean, cut?: [number, number]}) {
    const pitch = Math.atan2(rise, d / 2), run = Math.hypot(rise, d / 2) + eave, span = w + eave * 1.7, dip = (x: number) => -sag * Math.cos(pitch) * (1 - (x / (span / 2)) ** 2), bays = sag ? 7 : 1, dark = style.eaves ?? '#6b4a30'
    for (const side of [0, Math.PI]) kit.at([0, rise + 0.05, 0], [side, pitch], () => {
        // In front the eave may be missing from cut[0] to cut[1], where another roof covers it.
        const [from, to] = side || !cut ? [span, span] : cut, gone = (x: number) => x > from && x < to
        for (let i = 0; i < bays; i++) {
            const wide = (span - 0.06) / bays, x = (i + 0.5) * wide - (span - 0.06) / 2, a = x - wide / 2 - 0.01, b = x + wide / 2 + 0.01, [c, e] = [from, to].map((v) => Math.min(b, Math.max(a, v)))
            for (const [l, r, long] of [[a, c, run], [c, e, run - eave - 0.04], [e, b, run]]) if (r - l > 0.02) kit.add('box', 'wood', [(l + r) / 2, dip(x), long / 2], [r - l, 0.07, long], dark)
        }
        tiles(kit, random, {span, run, style, size, lift: dip, skip: (x, z) => z > run - eave && gone(x)})
        // Two layers of boards along the gable, the upper one further out, and the ends of the rafters under the eave.
        for (const s of [-1, 1]) {
            kit.add('box', 'wood', [s * (span / 2 - 0.02), -0.08, run / 2 + 0.02], [0.08, 0.28, run + 0.08], vary(random, style.timber, 0.12))
            kit.add('box', 'wood', [s * (span / 2 + 0.035), 0.035, run / 2 + 0.04], [0.07, 0.13, run + 0.14], vary(random, style.trim ?? style.timber, 0.12))
        }
        for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.round(w / 0.55)) if (!gone(x)) kit.add('box', 'wood', [x, -0.09 + dip(x), run - eave / 2 - 0.05], [0.09, 0.12, eave + 0.12], vary(random, dark, 0.2))
    })
    const cap = style.cover === 'thatch' ? 0.5 : 0.34
    for (let x = -span / 2; x < span / 2 - 0.1; x += cap - 0.04) kit.add('cap', style.cover ?? 'tile', [x + cap / 2 - 0.01, rise + 0.09 - sag * (1 - (x / (span / 2)) ** 2), 0], [cap, cap * 0.75, cap * 0.85], vary(random, style.roof[0], 0.18), [0, 0, 0.04])
    if (finials) for (const s of [-1, 1]) { const x = s * (span / 2 - 0.01); kit.add('box', 'wood', [x, rise + 0.02, 0], [0.15, 0.9, 0.15], vary(random, style.trim ?? style.timber)); kit.add('cone', 'wood', [x, rise + 0.64, 0], [0.17, 0.36, 0.17], style.trim ?? style.timber); kit.add('cone', 'wood', [x, rise - 0.52, 0], [0.16, 0.2, 0.16], style.trim ?? style.timber, [Math.PI, 0, 0]) }
}

