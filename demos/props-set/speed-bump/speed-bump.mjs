/**
 * speed-bump: modular 50 mm rubber speed bump, props-set.spec.md section 1.4.
 * Sections run along x (across the road); the bump is 350 wide along z (the direction of travel).
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.4): Pittman 50 mm kit, NBS Source ----
const W = 350 * MM, H = 50 * MM, MID = 500 * MM, CAP = 175 * MM
const SCREWS_MID = 4, SCREWS_CAP = 2
// (chosen) below
const SECTION = [[-175, 0], [175, 0], [175, 4], [60, 48], [45, 50], [-45, 50], [-60, 48], [-175, 4]].map(([z, y]) => [z * MM, y * MM])
const EYE = [60 * MM, 20 * MM, 1.5 * MM] // cat's eye: along x, along the slope, proud
const BORE_R = 15 * MM, BORE_D = 15 * MM, HEAD_R = 12 * MM, HEAD_T = 4 * MM

export const meta = {id: 'speed-bump', label: 'Speed bump (50 mm modular)', size: null, colors: {}}

export function build(b) {
    const lod = b.lod
    const n = b.params.sections ?? 4
    const L = n * MID + 2 * CAP
    const x0 = -L / 2 + CAP

    const screws = [] // [object, x, z, topY]
    for (let i = 0; i < n; i++) {
        const name = `section-${i}`
        const a = x0 + i * MID
        b.prismX(name, i % 2 ? 'rubber-yellow' : 'rubber', SECTION, a, a + MID)
        if (i > 0) b.contact(name, `section-${i - 1}`, 'x')
        for (let k = 0; k < SCREWS_MID; k++) screws.push([name, a + (k + 0.5) * MID / SCREWS_MID, 0, H])
        // cat's eyes, one on each slope at the section's middle
        if (lod < 2) for (const side of [1, -1]) {
            const [z1, y1] = [175 * MM, 4 * MM], [z2, y2] = [60 * MM, 48 * MM]
            const t = 0.5, z = (z1 + (z2 - z1) * t) * side, y = y1 + (y2 - y1) * t
            const ang = Math.atan2(y2 - y1, z1 - z2) // slope angle from horizontal (44 over 115: 20.9°)
            const nrm = [0, Math.cos(ang), Math.sin(ang) * side]
            const c = [a + MID / 2, y + nrm[1] * EYE[2] / 2, z + nrm[2] * EYE[2] / 2]
            const eye = `eye-${i}-${side > 0 ? 'f' : 'b'}`
            b.run({op: 'primitive', type: 'cube', name: eye, width: EYE[0], height: EYE[2], depth: EYE[1], position: c, rotation: [ang * side, 0, 0]})
            b.add(eye, 'reflective')
            b.touches(eye, name, "the cat's eye sits on the slope")
        }
    }

    // end caps: the section swept 175 mm with its scale falling on a quarter circle, so the nose is rounded
    const steps = [8, 4, 2][lod]
    for (const [k, dir] of [[0, -1], [1, 1]]) {
        const start = dir < 0 ? x0 : x0 + n * MID
        const path = [], radii = []
        for (let i = 0; i <= steps; i++) {
            const t = i / steps
            path.push([start + dir * CAP * t, 0, 0])
            radii.push(Math.max(0.12, Math.cos(Math.asin(Math.min(t, 0.999)))))
        }
        const name = `cap-${k}`
        // sweep maps profile [z, -y] along +x; along -x it mirrors z, which a symmetric section does not mind
        b.run({op: 'sweep', name, path, radii, profile: SECTION.map(([z, y]) => [z, -y]).reverse(), capEnds: true})
        b.add(name, 'rubber')
        b.contact(dir < 0 ? 'section-0' : name, dir < 0 ? name : `section-${n - 1}`, 'x')
        for (let s = 0; s < SCREWS_CAP; s++) {
            const t = 0.3, r = Math.cos(Math.asin(t))
            screws.push([name, start + dir * CAP * t, (s ? 1 : -1) * 25 * MM * r, H * r])
        }
    }

    // coach screws in counterbores (heads to LOD 1, bores to LOD 1)
    if (lod < 2) {
        const bores = new Map()
        screws.forEach(([obj, x, z, top], i) => {
            const bore = `bore-${i}`
            b.run({op: 'primitive', type: 'cylinder', name: bore, radius: BORE_R, height: BORE_D + 2 * MM, axis: 'y', segments: [16, 8][lod], position: [x, top - BORE_D + (BORE_D + 2 * MM) / 2, z]})
            if (!bores.has(obj)) bores.set(obj, [])
            bores.get(obj).push(bore)
            if (lod === 0) {
                b.cyl(`screw-${i}`, 'steel-dark', [x, top - BORE_D, z], HEAD_R, HEAD_T, {segments: 12})
                b.touches(`screw-${i}`, obj, 'the head sits in its counterbore')
            }
        })
        for (const [obj, list] of bores) b.cut(obj, list)
        if (lod === 1) b.dropSlot('steel-dark', 'a dark head 15 mm down a dark bore: the bore carries the read at 7 m')
    } else {
        b.dropSlot('steel-dark', 'Ø24 heads in Ø30 bores are about 1.5 px at the LOD 2 distance (18 m)')
        b.dropSlot('reflective', "60 x 20 cat's eyes are about 3 x 1 px at the LOD 2 distance")
    }

    b.envelope([L, H, W])
    b.landmark('height 50', 'section-0', 'size', 'y', H)
    b.landmark('width across travel 350', 'section-0', 'size', 'z', W)
    b.landmark('mid-section 500', 'section-1', 'size', 'x', MID)
    b.landmark('end cap 175', 'cap-0', 'size', 'x', CAP)
    b.budget([4000, 1200, 300][lod])
    return b
}
