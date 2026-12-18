/**
 * meteorite (rocks-set.spec.md 1.10): `small` a 1 kg stony meteorite lying sunk in the ground; `embedded` a 2 t iron
 * buried 40%; `glowing` the 2 t iron as a crust shell round an emissive core, opened by cracks (a game concept; the
 * cracks are real openings). The size follows from the mass and the density (stony 3.4 g/cm³ within Britt &
 * Consolmagno 2003's 3 to 4; iron 7.9, chosen from Fe 7.87 and Ni 8.9): the body is scaled until its volume is
 * mass / density. Regmaglypts are Voronoi basins (Blender's Voronoi texture, as Blender's rock generator displaces with).
 * Deviation from the spec: no flat ground cut, so the whole meteorite is there and its volume is its mass.
 */
import {MM} from '../lib.mjs'
import {rockBody, fit, addBody, embedCheck, volumeCentroid, rng, subSeed, range, norm, cross, add, mul, sub, importCutter} from '../rock-kit/rock-kit.mjs'

const v = (variant, seed) => ({params: {variant, seed}})
export const meta = {
    id: 'meteorite', label: 'Meteorite', ground: false, colors: {},
    variants: {
        small: v('small', 1), 'small-s2': v('small', 2), embedded: v('embedded', 1), 'embedded-s2': v('embedded', 2),
        glowing: v('glowing', 1), 'glowing-s2': v('glowing', 2),
    },
}

// (chosen) masses and buried fractions; the axes 1 : 0.75 : 0.57 (a, b, c)
export const KINDS = {
    small: {mass: 1, density: 3400, embed: 0.15, cell: 0.03, levels: [3, 2, 1]},
    embedded: {mass: 2000, density: 7900, embed: 0.40, cell: 0.09, levels: [4, 3, 2]},
    glowing: {mass: 2000, density: 7900, embed: 0.40, cell: 0.09, levels: [4, 3, 2]},
}
const RATIO = [1, 0.57, 0.75] // x, y, z
const CORE = 0.9 // the glowing core's size, of the body (chosen; a thinner shell so the glow shows)

function bodyAt(kind, seed, level) {
    const k = KINDS[kind]
    // the regmaglypts: Voronoi cells about `cell` across; the body's largest semi-axis is 1 before the fit, about
    // 0.55 x a after it, so the noise scale is (a / 2) / cell
    const a0 = Math.cbrt(k.mass / k.density / (Math.PI / 6 * RATIO[1] * RATIO[2]))
    return rockBody({level, axes: RATIO.map(r => r / 2), seed, scrapes: {count: 2, minDist: 0.9, strength: 0.06, radius: 9, blend: 0.08},
        noise: {scale: 1.3, amp: 0.05, detail: 2}, cups: {scale: a0 / 2 / k.cell, depth: 0.05, radius: 0.75}})
}

/** The box (a, c, b) that gives the LOD 0 body the meteorite's volume. */
function boxFor(kind, seed) {
    const k = KINDS[kind], b0 = bodyAt(kind, seed, k.levels[0])
    const unit = fit(b0, [], [-RATIO[0] / 2, 0, -RATIO[2] / 2], [RATIO[0] / 2, RATIO[1], RATIO[2] / 2])
    const vol = volumeCentroid(unit.pos, unit.faces).volume
    const s = Math.cbrt(k.mass / k.density / vol)
    return RATIO.map(r => r * s)
}

/** A crack: a thin wedge from outside the body in to `depth` of its size, along a seeded plane through the centre. */
function crackWedge(r, centre, size, width, azimuth, step = 1) {
    // cracks open upwards and sideways, one per 120° sector so no two cross and cut a piece of crust loose (seen: two
    // crossing wedges left the crust in 2 pieces)
    const az = azimuth + range(r, -0.4, 0.4), el = range(r, 0.15, 0.45)
    const dir = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]
    const side = norm(cross(dir, [0, 1, 0]).every(x => Math.abs(x) < 1e-6) ? [1, 0, 0] : cross(dir, [0, 1, 0]))
    const along = norm(cross(side, dir))
    const L = size * range(r, 0.2, 0.3), inner = size * 0.30, outer = size * 0.9
    const p = (t, l, w) => add(centre, add(add(mul(dir, t), mul(along, l)), mul(side, w)))
    // a jagged crack (chosen): a zig-zag centre line in 8 steps, its width swelling in the middle and closing at the
    // ends; a ribbon at the outer face, the same ribbon 5% as wide at the sharp inner edge, joined into a closed solid
    // (8 steps drawn at every level; LOD 2 keeps every other one)
    const N = 8, cl = [], hw = []
    for (let i = 0; i <= N; i++) {
        const t = i / N, c = range(r, -0.35, 0.35) * width
        if (i % step) continue
        cl.push(i === 0 || i === N ? 0 : c)
        hw.push(Math.max(0.02, Math.pow(Math.sin(Math.PI * t), 0.6)) * width / 2)
    }
    const n = cl.length - 1
    const pos = [], faces = []
    for (const [dist, k] of [[outer, 1], [inner, 0.05]]) for (let i = 0; i <= n; i++) {
        const l = -L / 2 + L * i / n
        pos.push(p(dist, l, cl[i] - hw[i] * k), p(dist, l, cl[i] + hw[i] * k))
    }
    const o = i => 2 * i, q = i => 2 * (n + 1) + 2 * i // outer and inner ribbons: left = +0, right = +1
    for (let i = 0; i < n; i++) {
        faces.push([o(i), o(i) + 1, o(i + 1) + 1, o(i + 1)], [q(i), q(i + 1), q(i + 1) + 1, q(i) + 1]) // the two ribbons
        faces.push([o(i), o(i + 1), q(i + 1), q(i)], [o(i) + 1, q(i) + 1, q(i + 1) + 1, o(i + 1) + 1]) // the two walls
    }
    faces.push([o(0), q(0), q(0) + 1, o(0) + 1], [o(n), o(n) + 1, q(n) + 1, q(n)]) // the two ends
    return {pos, faces}
}

export function build(b) {
    const {variant = 'small', seed = 1} = b.params
    const k = KINDS[variant]
    if (!k) throw new Error(`meteorite: unknown variant ${variant}`)
    const L = b.lod
    const [A, C, B] = boxFor(variant, seed)
    const embed = k.embed * C
    const body = fit(bodyAt(variant, seed, k.levels[L]), [], [-A / 2, -embed, -B / 2], [A / 2, C - embed, B / 2])
    if (variant !== 'glowing') {
        addBody(b, 'meteorite', 'fusion-crust', body)
        if (b.lod === 0) b.verify(`mass: volume x ${k.density} kg/m³ = ${k.mass} kg`, [{op: 'measure', mode: 'topology', object: 'meteorite'}], ([res]) => {
            const vol = (Array.isArray(res.data) ? res.data[0] : res.data).volume, m = vol * k.density
            return {got: `${m.toFixed(k.mass < 10 ? 3 : 1)} kg (${(vol * 1e3).toFixed(3)} L)`, want: `${k.mass} kg ±2%`, ok: Math.abs(m / k.mass - 1) <= 0.02}
        })
        embedCheck(b, 'meteorite', embed)
    } else {
        // the core: the same body scaled about its centre (so it lies inside, its surface the shell's cavity)
        const c = body.centre
        // the core and the cavity one icosphere level coarser than the crust: they show only through the cracks
        const inner = fit(bodyAt(variant, seed, Math.max(1, k.levels[L] - 1)), [], [-A / 2, -embed, -B / 2], [A / 2, C - embed, B / 2])
        const core = {...inner, pos: inner.pos.map(p => add(c, mul(sub(p, c), CORE))), planes: []}
        addBody(b, 'core', 'lava-glow', core)
        addBody(b, 'crust', 'fusion-crust', {...body, planes: []}, {star: false})
        importCutter(b, 'cavity', core.pos, core.faces)
        b.run({op: 'boolean', object: 'crust', with: 'cavity', operation: 'DIFFERENCE'})
        const r = rng(subSeed(seed, 9))
        const cuts = []
        const az0 = range(r, 0, 2 * Math.PI)
        for (let i = 0; i < 3; i++) {
            const w = crackWedge(r, c, C, range(r, 0.1, 0.14), az0 + i * 2 * Math.PI / 3, b.lod === 2 ? 2 : 1)
            importCutter(b, `crack-${i}`, w.pos, w.faces)
            cuts.push(`crack-${i}`)
        }
        b.cut('crust', cuts)
        b.touches('core', 'crust', 'the core fills the shell\'s cavity')
        b.verify('glow shows: the cracks open the crust to its cavity (one surface)', [{op: 'measure', mode: 'topology', object: 'crust'}], ([res]) => {
            const t = Array.isArray(res.data) ? res.data[0] : res.data
            // the outer surface and the cavity joined by n openings: one surface of genus n - 1
            return {got: `${t.components} component(s), genus ${t.genus}`, want: `1 component, genus ${cuts.length - 1} (all ${cuts.length} cracks open)`, ok: t.components === 1 && t.genus === cuts.length - 1}
        })
        b.landmark(`crust buried ${(embed / MM).toFixed(0)} mm (min y)`, 'crust', 'min', 'y', -embed)
    }
    b.envelope([A, C, B])
    b.budget({small: [1300, 330, 90], embedded: [5200, 1300, 350], glowing: [9000, 2600, 800]}[variant][L])
    return b
}
