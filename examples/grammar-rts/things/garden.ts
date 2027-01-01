import type {BufferGeometry, Material, Mesh} from 'threepipe'
import {Kit, type Rand, stream, type V3, vary} from './kit.js'
import {barrel, OUTDOOR} from './outdoor.js'

// What stands between the houses: in yards, kitchen gardens, along fences and before them. Where each of it stands is said by the rules of a
// plot (items/between.ts); here is what it is made of. All that does not move is one material, all that lives another (life.ts), so a whole
// garden is two drawings. Each has a few looks, each look its shape from near and a plain one from half way out, made once for all gardens.
// Each draws in the kit's frame, standing on y = 0 with its front to +z; what leans on a wall has the wall behind it.

const WOOD = '#8a6a48', DARK = '#5c432f', SOIL = '#7a5138', STONE = '#9a92a0', IRON = '#3c4048', CLAY = '#b8603c', TAU = Math.PI * 2
const LEAVES = ['#4f9a4a', '#6fae42', '#3f8a52', '#86b83c'], PETALS = ['#ffd23a', '#f2664a', '#f7f3ea', '#e0578f', '#5c7df0', '#b06fe0', '#ff9a2e']
/** so many of them; from half way out fewer */
const some = (kit: Kit, n: number, less = 0.4) => kit.coarse ? Math.max(1, Math.round(n * less)) : n
/** and as much larger */
const big = (kit: Kit, less = 0.4) => kit.coarse ? 1 / Math.sqrt(less) : 1

/** leaves round a stalk's foot, the inner ones up */
function rosette(kit: Kit, r: Rand, x: number, z: number, foot: number, {n, long, wide, lean, colour, inner = colour}: {n: number, long: number, wide: number, lean: number, colour: string, inner?: string}) {
    const m = some(kit, n, 0.45), k = big(kit, 0.45), turn = r.range(0, TAU)
    kit.lives({foot}, () => { for (let i = 0; i < m; i++) { const t = i / m, s = r.range(0.85, 1.15); kit.add('leaf', 'life', [x, foot, z], [wide * s * k, long * s * (1 - 0.35 * t), long * 0.5], vary(r, t > 0.55 ? inner : colour, 0.14), [lean * (1.1 - 0.75 * t), turn + i * 2.4, 0]) } })
}
/** leaves and flowers in a mound */
function mound(kit: Kit, r: Rand, [x, y, z]: V3, [w, h, d]: V3, n: number, leaf: number, colour: string, foot: number, petals?: string[], share = 0.35, petal = 0.07) {
    const m = some(kit, n), k = big(kit)
    for (let i = 0; i < m; i++) {
        const a = i * 2.39996 + r.around(0.3), up = (i + 0.5) / m, q = Math.sqrt(1 - up * up * 0.9), at: V3 = [x + Math.sin(a) * q * w / 2, y + up * h, z + Math.cos(a) * q * d / 2], s = leaf * r.range(0.75, 1.25) * k
        kit.lives({foot}, () => kit.add('leaf', 'life', at, [s, s * 1.15, s], vary(r, colour, 0.2), [1.1 - up * 0.85, a, r.around(0.4)]))
        if (petals && r.next() < share) { const c = vary(r, r.pick(petals), 0.08), b = petal * r.range(0.8, 1.25) * k; kit.lives('flower', () => kit.add('berry', 'life', [at[0], at[1] + leaf * 0.55, at[2]], [b, b, b], c)) }
    }
}
/** stalks with a flower at the top of each */
function stalks(kit: Kit, r: Rand, n: number, at: () => [x: number, z: number], high: [number, number], foot: number, petals: string[], petal: number, leaf = '#4f9a4a') {
    const m = some(kit, n, 0.5), k = big(kit, 0.5)
    for (let i = 0; i < m; i++) {
        const [x, z] = at(), h = r.range(...high), c = vary(r, r.pick(petals), 0.08), b = petal * r.range(0.8, 1.2) * k, lean = r.around(0.1)
        kit.lives({foot}, () => { kit.add('leaf', 'life', [x, foot, z], [0.09 * k, h * 1.02, 0.05], vary(r, leaf, 0.15), [lean, r.range(0, TAU), 0]); kit.add('leaf', 'life', [x, foot, z], [0.16 * k, h * 0.55, 0.2], vary(r, leaf, 0.2), [0.5, r.range(0, TAU), 0]) })
        kit.lives('flower', () => kit.add('berry', 'life', [x, foot + h * 0.96, z], [b, b, b], c))
    }
}
/** turned earth in a ridge */
const ridge = (kit: Kit, r: Rand, x: number, z: number, long: number, wide: number, high = 0.14) => kit.add('cylinder', 'wood', [x, high * 0.15, z], [high * 1.7, long, wide], vary(r, SOIL, 0.12), [0, 0, Math.PI / 2])

const CROPS: ((kit: Kit, r: Rand, x: number, z: number, foot: number) => void)[] = [
    // cabbages, lettuces, carrots, onions, strawberries
    (k, r, x, z, f) => rosette(k, r, x, z, f, {n: 12, long: 0.42, wide: 0.44, lean: 1.2, colour: '#3f8a72', inner: '#9ccf8a'}),
    (k, r, x, z, f) => rosette(k, r, x, z, f, {n: 12, long: 0.34, wide: 0.36, lean: 1.0, colour: '#6fb52e', inner: '#b4dc4e'}),
    (k, r, x, z, f) => rosette(k, r, x, z, f, {n: 11, long: 0.5, wide: 0.17, lean: 0.62, colour: '#3f9a34', inner: '#62b845'}),
    (k, r, x, z, f) => rosette(k, r, x, z, f, {n: 8, long: 0.5, wide: 0.1, lean: 0.42, colour: '#5aa458', inner: '#8cc878'}),
    (k, r, x, z, f) => { mound(k, r, [x, f, z], [0.42, 0.16, 0.4], 12, 0.13, '#4b9440', f); for (let i = 0; i < some(k, 4); i++) { const b = 0.075 * big(k); k.lives('fruit', () => k.add('berry', 'life', [x + r.around(0.2), f + 0.07, z + r.around(0.2)], [b, b, b], '#e8303a')) } },
]
const STEP = [0.46, 0.4, 0.27, 0.22, 0.42]
/** rows along x of one crop */
function rows(kit: Kit, r: Rand, crop: number, long: number, zs: number[], foot: number) {
    for (const z of zs) for (let x = -long / 2 + STEP[crop] / 2; x < long / 2; x += STEP[crop] * (kit.coarse ? 1.5 : 1)) CROPS[crop](kit, r, x + r.around(0.03), z + r.around(0.03), foot)
}

/** a hen house's side is this colour */
const PAINT = ['#d9664a', '#5f8fe0', '#f0e6d2', '#6aa88a']
export const GARDEN: Record<string, {/** how wide (along its front) and deep it is, how high (metres) */ size: V3, /** nothing else grows under it */ bare?: boolean, draw(kit: Kit, r: Rand, look: number): void}> = {
    // ── the door's yard
    'pots': {size: [0.8, 0.5, 0.75], draw(kit, r) {
        for (const [x, z, s] of [[-0.2, -0.02, 1], [0.2, 0.08, 0.72]]) {
            kit.add(kit.coarse ? 'rod' : 'jar', 'wood', [x, 0.16 * s, z], [0.34 * s, 0.34 * s, 0.34 * s], vary(r, CLAY, 0.12)); kit.add('cylinder', 'wood', [x, 0.3 * s, z], [0.25 * s, 0.03, 0.25 * s], SOIL)
            mound(kit, r, [x, 0.3 * s, z], [0.36 * s, 0.26 * s, 0.36 * s], 15, 0.15 * s, r.pick(LEAVES), 0.24 * s, [r.pick(PETALS)], 0.7, 0.085)
        }
    }},
    'butt': {size: [0.8, 0.75, 1.05], bare: true, draw(kit, r) {
        for (const x of [-0.2, 0.2]) kit.add('box', 'wood', [x, 0.06, 0], [0.14, 0.14, 0.6], vary(r, STONE, 0.1))
        kit.older(() => barrel(kit, r, [0, 0.12, 0], 0.9, false))
        kit.add('cylinder', 'wood', [0, 0.975, 0], [0.56, 0.03, 0.56], '#6fb0d8')
    }},
    'tools': {size: [1.2, 0.4, 1.5], draw(kit, r) {
        const at = (x: number, lean: number, high: number, draw: () => void) => kit.at([x, 0.02, 0.12], [0, -0.17, lean], () => { kit.add('cylinder', 'wood', [0, high / 2 + 0.1, 0], [0.04, high, 0.04], vary(r, '#b98a58', 0.12)); draw() })
        at(-0.42, 0.06, 1.35, () => { kit.add('box', 'wood', [0, 0.12, 0], [0.2, 0.28, 0.025], IRON); kit.add('box', 'wood', [0, 1.45, 0], [0.16, 0.035, 0.035], WOOD) })
        at(-0.08, -0.05, 1.45, () => { kit.add('box', 'wood', [0, 1.5, 0], [0.42, 0.045, 0.05], WOOD); if (!kit.coarse) for (let i = -3; i < 4; i++) kit.add('box', 'wood', [i * 0.058, 1.5, 0.07], [0.018, 0.018, 0.12], IRON) })
        at(0.28, 0.04, 1.2, () => { kit.add('cone', 'wood', [0, 0.17, 0], [0.26, 0.4, 0.16], '#e0b45a') })
        kit.at([0.52, 0, 0.12], [], () => { kit.add('cylinder', 'wood', [0, 0.15, 0], [0.26, 0.28, 0.26], vary(r, '#8fa0b8', 0.06)); if (!kit.coarse) kit.add('ring', 'wood', [0, 0.3, 0], [0.26, 0.3, 0.2], IRON, [0.3, 0, 0]) })
    }},
    'climber': {size: [1.3, 0.4, 2.3], draw(kit, r, look) {
        const petals = [['#f7f3ea', '#f6c6d4'], ['#e8405a', '#f2664a'], ['#b06fe0', '#8f7df0'], []][look]
        kit.add('cylinder', 'wood', [0.05, 0.9, -0.12], [0.07, 1.9, 0.07], vary(r, DARK), [0, 0, 0.1])
        // (up the wall and wider at its top; leaves of it stay through the winter)
        const n = some(kit, 90), k = big(kit)
        for (let i = 0; i < n; i++) { const t = Math.sqrt(r.next()), x = r.around(0.16 + 0.5 * t), y = 0.1 + 2.1 * t + r.around(0.1), z = -0.1 + 0.2 * r.next(), s = 0.2 * r.range(0.75, 1.25) * k; kit.lives({foot: y}, () => kit.add('leaf', 'life', [x, y, z], [s, s, s], vary(r, '#3f8f48', 0.22), [r.range(1.6, 2.6), r.around(0.7), 0])); if (petals.length && r.chance(0.34)) kit.lives('flower', () => { const b = 0.11 * k; kit.add('berry', 'life', [x, y - 0.02, z + 0.12], [b, b, b], vary(r, r.pick(petals), 0.06)) }) }
    }},
    'ladder': {size: [0.6, 0.9, 2.7], draw(kit, r) { kit.at([0, 0, 0.35], [0, -0.3], () => { for (const s of [-1, 1]) kit.add('box', 'wood', [s * 0.2, 1.38, 0], [0.06, 2.76, 0.07], vary(r, '#b08a5c')); for (let i = 0; i < 8; i++) kit.add(kit.coarse ? 'box' : 'cylinder', 'wood', [0, 0.28 + i * 0.32, 0], [0.04, 0.42, 0.04], vary(r, '#c09a68'), [0, 0, Math.PI / 2]) }) }},
    'table': {size: [2, 1.5, 0.95], bare: true, draw(kit, r, look) {
        const cloth = ['#f4f0e6', '#7fa8e8', '#f09a84', '#f2d478'][look]
        for (const x of [-0.5, 0.5]) for (const z of [-0.26, 0.26]) kit.add('box', 'wood', [x, 0.34, z], [0.07, 0.7, 0.07], vary(r, WOOD))
        for (let i = 0; i < 4; i++) kit.add('box', 'wood', [0, 0.71, -0.3 + i * 0.2], [1.3, 0.045, 0.19], vary(r, WOOD, 0.12))
        kit.add('box', 'wood', [0.05, 0.745, 0], [0.62, 0.014, 0.84], cloth); for (const s of [-1, 1]) kit.add('box', 'wood', [0.05, 0.64, s * 0.425], [0.62, 0.22, 0.014], cloth)
        kit.add(kit.coarse ? 'rod' : 'jar', 'wood', [0.08, 0.88, 0.05], [0.2, 0.26, 0.2], '#5c7df0'); kit.add('bowl', 'wood', [-0.28, 0.79, -0.08], [0.26, 0.1, 0.26], '#e8dcc4')
        for (const [x, z] of [[-0.1, 0.62], [0.3, -0.62], [-0.86, 0]]) kit.at([x, 0, z], [r.range(0, TAU)], () => { kit.add('cylinder', 'wood', [0, 0.42, 0], [0.34, 0.05, 0.34], vary(r, WOOD, 0.14)); for (let i = 0; i < 3; i++) kit.add('box', 'wood', [Math.sin(i * TAU / 3) * 0.11, 0.2, Math.cos(i * TAU / 3) * 0.11], [0.045, 0.42, 0.045], DARK) })
    }},
    // ── work
    'logs': {size: [2.1, 0.75, 1.65], bare: true, draw(kit, r) { kit.older(() => OUTDOOR.woodpile(kit, r)) }},
    'chop': {size: [1.5, 1.3, 0.95], bare: true, draw(kit, r) {
        kit.add('cylinder', 'wood', [0, 0.22, 0], [0.5, 0.46, 0.5], vary(r, DARK)); kit.add('cylinder', 'wood', [0, 0.452, 0], [0.44, 0.01, 0.44], '#d9b27c')
        kit.at([0.05, 0.47, 0], [0.5, 0, 0.62], () => { kit.add('cylinder', 'wood', [0, 0.34, 0], [0.04, 0.72, 0.04], '#c09a68'); kit.add('box', 'wood', [0.06, 0.05, 0], [0.22, 0.13, 0.035], '#a9b4c6') })
        const n = some(kit, 11, 0.6); for (let i = 0; i < n; i++) { const a = i * 2.4, d = 0.42 + 0.3 * r.next(); kit.at([Math.sin(a) * d, 0.07, Math.cos(a) * d * 0.8], [r.range(0, TAU), 0, Math.PI / 2], () => { kit.add('cylinder', 'wood', [0, 0, 0], [0.14, 0.4, 0.13], vary(r, i % 3 ? '#d9b27c' : DARK, 0.12)) }) }
    }},
    'barrow': {size: [0.8, 1.6, 0.8], draw(kit, r, look) {
        kit.at([0, 0.18, 0.62], [Math.PI / 2], () => { kit.add(kit.coarse ? 'rod' : 'ring', 'wood', [0, 0, 0], kit.coarse ? [0.36, 0.05, 0.36] : [0.38, 0.38, 0.6], DARK, kit.coarse ? [Math.PI / 2, 0, 0] : []); kit.add('box', 'wood', [0, 0, 0], [0.05, 0.34, 0.03], WOOD) })
        for (const s of [-1, 1]) { kit.add('box', 'wood', [s * 0.24, 0.36, -0.12], [0.05, 0.05, 1.5], vary(r, WOOD), [-0.1, 0, 0]); kit.add('box', 'wood', [s * 0.24, 0.17, -0.34], [0.05, 0.38, 0.05], DARK); kit.add('box', 'wood', [s * 0.31, 0.52, 0.06], [0.03, 0.26, 0.78], vary(r, '#6aa88a', 0.1), [0, 0, -s * 0.2]) }
        kit.add('box', 'wood', [0, 0.41, 0.06], [0.58, 0.03, 0.78], vary(r, WOOD)); for (const e of [-1, 1]) kit.add('box', 'wood', [0, 0.52, 0.06 + e * 0.4], [0.6, 0.26, 0.03], '#6aa88a')
        if (look % 2) kit.add('ball', 'wood', [0, 0.52, 0.06], [0.56, 0.36, 0.74], SOIL); else for (let i = 0; i < 5; i++) { const b = r.range(0.2, 0.28); kit.add('ball', 'wood', [r.around(0.15), 0.52 + (i > 3 ? 0.16 : 0), -0.18 + i * 0.13], [b, b * 0.78, b], vary(r, '#f0862e', 0.1)) }
    }},
    'heap': {size: [1.5, 1.3, 0.85], bare: true, draw(kit, r) {
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) kit.add('box', 'wood', [s * 0.68, 0.14 + i * 0.22, 0], [0.04, 0.18, 1.15], vary(r, WOOD, 0.18)); for (let i = 0; i < 3; i++) kit.add('box', 'wood', [0, 0.14 + i * 0.22, -0.56], [1.36, 0.18, 0.04], vary(r, WOOD, 0.18))
        kit.add('ball', 'wood', [0, 0.12, 0], [1.25, 1.05, 1.1], '#7a5a3a'); const n = some(kit, 26); for (let i = 0; i < n; i++) { const a = i * 2.4, q = Math.sqrt((i + 0.5) / n); kit.lives({foot: 0.6}, () => kit.add('leaf', 'life', [Math.sin(a) * q * 0.55, 0.64 - q * q * 0.28, Math.cos(a) * q * 0.48], [0.16 * big(kit), 0.26, 0.1], vary(r, r.pick(['#86a83c', '#c9a34a', '#5f8a3c']), 0.15), [1.3, r.range(0, TAU), 0])) }
    }},
    'cart': {size: [1.5, 3.4, 1.4], draw(kit, r) { kit.older(() => OUTDOOR.cart(kit, r)) }},
    'churns': {size: [1, 0.5, 0.8], draw(kit, r) { for (const [x, z, s] of [[-0.25, 0, 1], [0.1, 0.05, 1], [0.4, -0.06, 0.75]]) { kit.add('cylinder', 'wood', [x, 0.27 * s, z], [0.3 * s, 0.54 * s, 0.3 * s], vary(r, '#c9d2e0', 0.05)); kit.add('cylinder', 'wood', [x, 0.61 * s, z], [0.19 * s, 0.16 * s, 0.19 * s], '#b4c0d2'); kit.add('cylinder', 'wood', [x, 0.7 * s, z], [0.23 * s, 0.05, 0.23 * s], '#dfe6f0') } }},
    'trough': {size: [1.6, 0.7, 0.55], bare: true, draw(kit, r) { for (const s of [-1, 1]) { kit.add('box', 'wood', [0, 0.27, s * 0.27], [1.5, 0.42, 0.08], vary(r, STONE, 0.08)); kit.add('box', 'wood', [s * 0.72, 0.27, 0], [0.08, 0.42, 0.5], vary(r, STONE, 0.08)) } kit.add('box', 'wood', [0, 0.1, 0], [1.4, 0.18, 0.5], STONE); kit.add('box', 'wood', [0, 0.38, 0], [1.38, 0.03, 0.48], '#6fb0d8') }},
    // ── washing and beasts
    'line': {size: [3.7, 0.9, 2.1], draw(kit, r, look) {
        const top = (t: number) => 1.95 - Math.sin(t * Math.PI) * 0.16, COLOURS = [['#f7f4ec', '#8fb4ee', '#f7f4ec'], ['#f7f4ec', '#f0907c', '#f2d478'], ['#f7f4ec', '#9ecf9a', '#8fb4ee'], ['#f7f4ec', '#d9a6e0', '#f0907c']][look]
        for (const s of [-1, 1]) { kit.add('cylinder', 'wood', [s * 1.7, 0.98, 0], [0.09, 2.05, 0.09], vary(r, WOOD)); kit.add('box', 'wood', [s * 1.7, 1.96, 0], [0.07, 0.07, 0.5], WOOD) }
        const n = kit.coarse ? 3 : 8; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, dy = top(b) - top(a), long = 3.4 / n; kit.add('rod', 'wood', [(a + b) * 1.7 - 1.7, (top(a) + top(b)) / 2, 0], [0.018, long + 0.01, 0.018], '#d9cba8', [0, 0, Math.atan2(dy, long) - Math.PI / 2]) }
        for (let x = -1.5; x < 1.3;) { const w = r.range(0.4, 0.85), h = r.range(0.55, 1.15), y = top((x + w / 2 + 1.7) / 3.4); if (x + w > 1.58) break; kit.lives({line: y}, () => kit.add('sheet', 'life', [x + w / 2, y, 0], [w, h, 0.1], vary(r, r.pick(COLOURS), 0.04))); x += w + r.range(0.07, 0.18) }
        // (the basket under it)
        kit.add(kit.coarse ? 'rod' : 'bowl', 'wood', [0.9, 0.16, 0.3], [0.52, 0.3, 0.4], '#d0a468')
    }},
    'hives': {size: [2.1, 0.8, 1.2], draw(kit, r, look) {
        const n = 2 + look % 2; kit.add('box', 'wood', [0, 0.2, 0], [n * 0.68, 0.06, 0.5], WOOD); for (const s of [-1, 1]) kit.add('box', 'wood', [s * n * 0.28, 0.1, 0], [0.1, 0.2, 0.44], DARK)
        for (let i = 0; i < n; i++) kit.at([(i - (n - 1) / 2) * 0.66, 0.23, 0], [r.around(0.08)], () => { const c = ['#f4ecd8', '#a9c6f2', '#f6d78a'][(i + look) % 3]; kit.add('box', 'wood', [0, 0.16, 0], [0.48, 0.32, 0.44], vary(r, c, 0.03)); kit.add('box', 'wood', [0, 0.44, 0], [0.46, 0.24, 0.42], vary(r, c, 0.03)); kit.add('box', 'wood', [0, 0.05, 0.25], [0.3, 0.03, 0.1], WOOD); kit.add('box', 'wood', [0, 0.09, 0.222], [0.22, 0.04, 0.01], IRON); for (const s of [-1, 1]) kit.add('box', 'wood', [s * 0.14, 0.64, 0], [0.34, 0.04, 0.54], vary(r, '#9aa4bc', 0.06), [0, 0, -s * 0.42]) })
    }},
    'coop': {size: [1.9, 2.2, 1.9], bare: true, draw(kit, r, look) {
        const c = PAINT[look]; kit.at([0, 0, -0.35], [], () => {
            for (const x of [-0.6, 0.6]) for (const z of [-0.45, 0.45]) kit.add('box', 'wood', [x, 0.3, z], [0.09, 0.62, 0.09], DARK)
            kit.add('box', 'wood', [0, 0.52, 0], [1.4, 0.07, 1.1], WOOD)
            for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { kit.add('box', 'wood', [s * 0.64, 0.68 + i * 0.25, 0], [0.04, 0.235, 1], vary(r, c, 0.07)); kit.add('box', 'wood', [0, 0.68 + i * 0.25, s * 0.48], [1.28, 0.235, 0.04], vary(r, c, 0.07)) }
            kit.add('box', 'wood', [0, 0.78, 0.51], [0.34, 0.4, 0.03], '#3a3048'); for (const s of [-1, 1]) kit.add('box', 'wood', [s * 0.2, 0.78, 0.52], [0.05, 0.48, 0.05], '#f4ecd8'); kit.add('box', 'wood', [0, 1.0, 0.52], [0.46, 0.05, 0.05], '#f4ecd8')
            // (a small roof of boards, its gables to the sides)
            for (const s of [-1, 1]) for (let i = 0; i < 3; i++) kit.at([0, 1.72, 0], [s > 0 ? 0 : Math.PI, 0.72], () => kit.add('box', 'wood', [0, 0.02 + i * 0.014, 0.14 + (2 - i) * 0.27], [1.62, 0.035, 0.31], vary(r, look === 0 ? '#7d84a0' : '#c05a44', 0.1)))
            for (const s of [-1, 1]) kit.add('box', 'wood', [s * 0.62, 1.44, 0], [0.04, 0.34, 0.5], vary(r, c, 0.05))
        })
        kit.at([0, 0.28, 0.62], [0, 0.55], () => { kit.add('box', 'wood', [0, 0, 0], [0.3, 0.035, 1.05], vary(r, WOOD)); if (!kit.coarse) for (let i = 0; i < 5; i++) kit.add('box', 'wood', [0, 0.03, -0.4 + i * 0.2], [0.28, 0.025, 0.035], DARK) })
    }},
    // ── what grows
    'bed': {size: [3.2, 1.9, 0.6], bare: true, draw(kit, r, look) {
        for (const s of [-1, 1]) { kit.add('box', 'wood', [0, 0.13, s * 0.92], [3.2, 0.26, 0.06], vary(r, WOOD, 0.14)); kit.add('box', 'wood', [s * 1.58, 0.13, 0], [0.06, 0.26, 1.86], vary(r, WOOD, 0.14)) } kit.add('box', 'wood', [0, 0.1, 0], [3.1, 0.2, 1.8], SOIL)
        if (look === 3) { stalks(kit, r, 70, () => [r.around(1.48), r.around(0.8)], [0.25, 0.5], 0.2, [r.pick(PETALS), r.pick(PETALS), r.pick(PETALS)], 0.12); mound(kit, r, [0, 0.2, 0], [3, 0.14, 1.75], 70, 0.2, '#5aa04a', 0.2); return }
        rows(kit, r, look, 3, [-0.58, 0, 0.58], 0.2)
    }},
    'rows': {size: [3, 2.1, 0.55], bare: true, draw(kit, r, look) { for (const [i, z] of [-0.72, 0, 0.72].entries()) { ridge(kit, r, 0, z, 2.9, 0.56); rows(kit, r, [[0, 3, 1], [2, 1, 4], [3, 2, 0], [4, 0, 2]][look][i], 2.7, [z], 0.13) } }},
    'pumpkins': {size: [2.4, 2, 0.5], bare: true, draw(kit, r) {
        for (let i = 0; i < 3; i++) kit.add('ball', 'wood', [-0.75 + i * 0.75, 0, r.around(0.25)], [0.95, 0.2, 1.3], SOIL)
        mound(kit, r, [0, 0.08, 0], [2.3, 0.28, 1.9], 54, 0.32, '#4f9a44', 0.04, ['#ffc62e'], 0.12, 0.13)
        for (let i = 0; i < 6; i++) { const a = i * 2.4, b = r.range(0.3, 0.46); kit.lives('fruit', () => kit.add(kit.coarse ? 'berry' : 'ball', 'life', [Math.sin(a) * 0.8 * (0.5 + i / 10), 0.16, Math.cos(a) * 0.62 * (0.5 + i / 10)], [b, b, b], vary(r, '#f58a24', 0.1))) }
    }},
    'beans': {size: [2.6, 1.3, 2], bare: true, draw(kit, r, look) {
        ridge(kit, r, 0, -0.4, 2.5, 0.42); ridge(kit, r, 0, 0.4, 2.5, 0.42)
        for (let x = -1.1; x < 1.2; x += 0.44) for (const s of [-1, 1]) {
            const lean = s * 0.24
            kit.add('rod', 'wood', [x, 0.95, s * 0.2], [0.03, 1.95, 0.03], vary(r, '#c9a468', 0.1), [-lean, 0, 0])
            const n = some(kit, 24), k = big(kit)
            for (let i = 0; i < n; i++) { const y = 0.14 + 1.62 * i / n, z = s * (0.42 - 0.235 * y) + r.around(0.07), q = 0.2 * r.range(0.8, 1.25) * k; kit.lives({foot: 0.06}, () => kit.add('leaf', 'life', [x + r.around(0.13), y, z], [q, q, q], vary(r, '#4b9a3a', 0.22), [r.range(1, 2.2), s > 0 ? r.around(1) : Math.PI + r.around(1), 0])); if (i % 5 === 2) kit.lives('flower', () => { const b = 0.07 * k; kit.add('berry', 'life', [x + r.around(0.1), y + 0.06, z + s * 0.1], [b, b, b], look % 2 ? '#f0453a' : '#fbf6ea') }) }
        }
        kit.add('rod', 'wood', [0, 1.82, 0], [0.035, 2.5, 0.035], '#c9a468', [0, 0, Math.PI / 2])
    }},
    'border': {size: [1.5, 0.7, 0.75], bare: true, draw(kit, r, look) {
        kit.add('ball', 'wood', [0, 0, 0], [1.5, 0.16, 0.72], SOIL); const of = [[0, 2, 3], [4, 2, 5], [1, 6, 0], [3, 2, 5]][look].map(i => PETALS[i])
        mound(kit, r, [0, 0.05, 0.12], [1.45, 0.16, 0.44], 34, 0.19, r.pick(LEAVES), 0.04, [of[0]], 0.6, 0.095)
        stalks(kit, r, 17, () => [r.around(0.66), -0.06 + r.around(0.14)], [0.34, 0.5], 0.04, [of[1], of[2]], 0.13); stalks(kit, r, 8, () => [r.around(0.62), -0.22 + r.around(0.06)], [0.55, 0.78], 0.04, [of[2], of[0]], 0.15)
    }},
    'tall': {size: [1.5, 0.55, 1.9], bare: true, draw(kit, r, look) {
        kit.add('ball', 'wood', [0, 0, 0], [1.5, 0.14, 0.5], SOIL); const n = 5
        for (let i = 0; i < n; i++) {
            const x = -0.6 + i * 0.3 + r.around(0.06), z = r.around(0.08), h = r.range(1.35, 1.8)
            kit.lives({foot: 0.02}, () => {
                kit.add('rod', 'life', [x, h / 2, z], [0.04, h, 0.04], '#5f9a3e'); const m = some(kit, 7, 0.6); for (let j = 0; j < m; j++) kit.add('leaf', 'life', [x, 0.15 + h * 0.7 * j / m, z], [0.28, 0.34, 0.2], vary(r, '#5a9f40', 0.18), [1.1, j * 2.4, 0])
                // sunflowers look one way; hollyhocks have their flowers up the stalk
                if (look % 2 === 0) kit.at([x, h, z + 0.05], [r.around(0.3), 1.05], () => { const p = some(kit, 11, 0.55); for (let j = 0; j < p; j++) kit.add('leaf', 'life', [0, 0.02, 0], [0.16 * big(kit, 0.55), 0.24, 0.05], vary(r, '#ffc81e', 0.08), [Math.PI / 2 - 0.15, j / p * TAU, 0]); kit.add('rod', 'life', [0, 0.02, 0], [0.2, 0.05, 0.2], '#6b3d22'); kit.add('berry', 'life', [0, 0.03, 0], [0.19, 0.07, 0.19], '#7a4826') })
            })
            if (look % 2) { const c = PETALS[[3, 1, 5, 2, 0][(i + look) % 5]], m = some(kit, 9, 0.5); for (let j = 0; j < m; j++) { const t = j / m, b = (0.17 - 0.09 * t) * big(kit, 0.5); kit.lives('flower', () => kit.add('berry', 'life', [x + Math.sin(j * 2.1) * 0.06, h * (0.42 + 0.58 * t), z + Math.cos(j * 2.1) * 0.06], [b, b, b], vary(r, c, 0.07))) } }
        }
    }},
    'canes': {size: [1.5, 0.6, 1.25], bare: true, draw(kit, r) {
        for (const s of [-1, 1]) kit.add('box', 'wood', [s * 0.72, 0.6, 0], [0.07, 1.25, 0.07], vary(r, WOOD)); for (const y of [0.55, 1.05]) kit.add('rod', 'wood', [0, y, 0], [0.02, 1.44, 0.02], '#d9cba8', [0, 0, Math.PI / 2])
        for (let i = 0; i < 6; i++) { const x = -0.6 + i * 0.24; kit.add('rod', 'wood', [x, 0.55, 0], [0.025, 1.1, 0.025], DARK, [r.around(0.1), 0, r.around(0.1)]) }
        mound(kit, r, [0, 0.15, 0], [1.4, 0.95, 0.5], 60, 0.21, '#4f9a4a', 0.03); const n = some(kit, 18, 0.5), b = 0.08 * big(kit, 0.5); for (let i = 0; i < n; i++) kit.lives('fruit', () => kit.add('berry', 'life', [r.around(0.65), r.range(0.4, 1.1), r.around(0.05) + (i % 2 ? 0.2 : -0.2)], [b, b, b], vary(r, '#e0305a', 0.1)))
    }},
    // ── the gate and the verge
    'arch': {size: [2.1, 0.6, 2.5], draw(kit, r, look) {
        for (const s of [-1, 1]) for (const z of [-0.2, 0.2]) kit.add('box', 'wood', [s * 0.98, 1, z], [0.07, 2, 0.07], vary(r, '#f2ead8', 0.05)); for (const z of [-0.2, 0.2]) for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI; kit.add('box', 'wood', [-Math.cos(a) * 0.98, 1.95 + Math.sin(a) * 0.45, z], [0.56 - 0.1 * Math.sin(a), 0.06, 0.05], '#f2ead8', [0, 0, Math.PI / 2 - Math.atan2(Math.sin(a) * 0.98, Math.cos(a) * 0.45)]) }
        const petals = [['#f6c6d4', '#e8405a'], ['#f7f3ea'], ['#f2664a', '#ffd23a'], ['#e0578f']][look], n = some(kit, 130), k = big(kit)
        for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n, side = t < 0.3 || t > 0.7, y = side ? (t < 0.5 ? t : 1 - t) / 0.3 * 1.95 : 1.95 + Math.sin((t - 0.3) / 0.4 * Math.PI) * 0.45, x = side ? Math.sign(t - 0.5) * 0.98 : -Math.cos((t - 0.3) / 0.4 * Math.PI) * 0.98, s = 0.21 * r.range(0.8, 1.25) * k, p: V3 = [x + r.around(0.1), y + r.around(0.06), r.around(0.26)]
            kit.lives({foot: p[1]}, () => kit.add('leaf', 'life', p, [s, s, s], vary(r, '#3f8f48', 0.2), [r.range(0.2, 1.4), r.range(0, TAU), 0])); if (r.chance(0.4)) { const b = 0.11 * k; kit.lives('flower', () => kit.add('berry', 'life', [p[0] * 1.03, p[1] + 0.09, p[2] * 1.3], [b, b, b], vary(r, r.pick(petals), 0.06))) }
        }
    }},
    'wild': {size: [1.6, 0.6, 0.6], draw(kit, r, look) { stalks(kit, r, 20, () => [r.around(0.75), r.around(0.22)], [0.25, 0.6], -0.01, [[PETALS[2], PETALS[0]], [PETALS[4], PETALS[2]], [PETALS[1], PETALS[0]], [PETALS[5], PETALS[3]]][look], 0.085, '#6aa63e') }},
    'hedge': {size: [1.5, 0.7, 1.2], draw(kit, r) {
        // (clipped, and green all year: none of it sinks)
        kit.lives({foot: 1.1}, () => kit.add('box', 'life', [0, 0.52, 0], [1.5, 1.04, 0.5], '#2f6b3c')); const n = some(kit, 170, 0.3), k = big(kit, 0.3)
        for (let i = 0; i < n; i++) { const a = r.next(), x = r.around(0.74), top = a < 0.42, s = a < 0.7 ? -1 : 1, y = top ? 1.06 + r.around(0.03) : 0.05 + r.next(), z = top ? r.around(0.28) : s * 0.27, q = 0.17 * r.range(0.8, 1.25) * k; kit.lives({foot: y + 1}, () => kit.add('leaf', 'life', [x, y, z], [q, q, q], vary(r, top ? '#5fa84a' : '#43904a', 0.2), top ? [r.range(0.2, 1.2), r.range(0, TAU), 0] : [r.range(0.5, 1.3), s > 0 ? r.around(0.8) : Math.PI + r.around(0.8), 0])) }
    }},
    'nest': {size: [1.1, 1.1, 1], draw(kit, r) {
        // (sticks laid round; who lives there is away in winter)
        const n = some(kit, 34, 0.5); for (let i = 0; i < n; i++) { const a = i * 2.4; kit.add('rod', 'wood', [Math.sin(a) * 0.36, 0.1 + 0.16 * (i / n), Math.cos(a) * 0.36], [0.035, 0.62, 0.035], vary(r, '#a88658', 0.2), [Math.PI / 2, a + Math.PI / 2 + r.around(0.4), 0]) } kit.add('cylinder', 'wood', [0, 0.1, 0], [0.8, 0.14, 0.8], '#8a6a48')
        for (const [x, z, s] of [[0.08, 0.05, 1], [-0.16, -0.12, 0.86]]) kit.lives('flower', () => { kit.add('berry', 'life', [x, 0.52 * s, z], [0.34 * s, 0.34 * s, 0.34 * s], '#fbfaf4'); kit.add('berry', 'life', [x + 0.17 * s, 0.56 * s, z], [0.2 * s, 0.2 * s, 0.2 * s], '#2f3346'); kit.add('berry', 'life', [x - 0.15 * s, 0.84 * s, z], [0.16 * s, 0.16 * s, 0.16 * s], '#fbfaf4'); for (let i = 0; i < 4; i++) { kit.add('berry', 'life', [x - (0.24 + i * 0.05) * s, (0.83 - i * 0.012) * s, z], [0.05 * s, 0.05 * s, 0.05 * s], '#f0503a'); kit.add('berry', 'life', [x - 0.13 * s, (0.62 + i * 0.06) * s, z], [0.1 * s, 0.1 * s, 0.1 * s], '#fbfaf4') } })
    }},
}
/** each has so many looks */
export const GARDEN_LOOKS = 4

export interface GardenPart {geometry: BufferGeometry, material: Material}
/** What is drawn so: a shape for each of the two materials. From half way out it is `geometry.userData.far` */
function shapes(name: string, draw: (kit: Kit) => void): GardenPart[] {
    const made = (coarse: boolean) => { const kit = new Kit(coarse, true); kit.bright = true; draw(kit); return kit.build().children as Mesh[] }, far = new Map(made(true).map(c => [c.name, c.geometry]))
    return made(false).map(({name: of, geometry: g, material}) => {
        const f = far.get(of)
        g.name = name
        // (many gardens have the same: drawn as what there is many of)
        Object.assign(g.userData, {disposeOnIdle: false, many: true, far: f})
        if (f) f.userData.disposeOnIdle = false
        return {geometry: g, material: material as Material}
    })
}
const made = new Map<string, GardenPart[]>()
/** what one of them is made of */
export function gardenThing(sort: string, look: number): GardenPart[] {
    const n = (look % GARDEN_LOOKS + GARDEN_LOOKS) % GARDEN_LOOKS, key = sort + n
    let m = made.get(key)
    if (!m) made.set(key, m = shapes(sort, kit => GARDEN[sort].draw(kit, stream(5 + n * 11, sort), n)))
    return m
}
/** apples at these places, as one */
export const apples = (at: {x: number, y: number, z: number}[], seed: number): GardenPart[] => shapes('apples', kit => { const r = stream(seed, 'apples'); kit.lives('fruit', () => { for (const [i, {x, y, z}] of at.entries()) if (!kit.coarse || i % 2) { const s = kit.coarse ? 0.27 : 0.2; kit.add('apple', 'life', [x, y, z], [s, s, s], vary(r, '#ee3a30', 0.12)) } }) })
