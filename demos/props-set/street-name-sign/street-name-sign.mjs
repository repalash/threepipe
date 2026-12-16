/**
 * street-name-sign: two street-name blades crossed at 90° on a round post (street-set.spec.md 1.12): the post, a
 * sleeve bracket over its top with cheeks clamping the lower blade (along x), a hub on that blade with cheeks clamping
 * the upper blade (along z). Blades are 2 mm aluminium, green both faces. The legend is a decal still to come (a Node
 * session has no rasteriser for decal text; issues/open/props-set-catalog.md).
 */
import {MM, IN, roundedRect} from '../lib.mjs'

const POST_R = 2.375 / 2 * IN, BLADE = [36 * IN, 9 * IN], LOW = 7 * 12 * IN // the blades' bottom at 7 ft (chosen)
// (chosen) below
const T = 2 * MM, CORNER = 1.5 * IN, SLEEVE = [38 * MM, 90 * MM], CHEEK = [120 * MM, 40 * MM, 5 * MM], HUB = 40 * MM

export const meta = {id: 'street-name-sign', label: 'Street name sign', colors: {'steel-galv': '#9ea3a6'}, lods: [0, 1]}

export function build(b) {
    const lod = b.lod, seg = [24, 12][lod]
    // the sleeve over the post's top; the lower blade stands on it, between two cheeks rising from it
    b.cyl('post', 'steel-galv', [0, 0, 0], POST_R, LOW - 10 * MM, {segments: seg})
    b.cyl('sleeve', 'aluminium', [0, LOW - SLEEVE[1], 0], SLEEVE[0], SLEEVE[1], {segments: seg})
    b.allowOverlap('post', 'sleeve', 'the post stands up inside the sleeve (set screws)')
    const blade = (name, along, y0) => {
        const sec = roundedRect(BLADE[0], BLADE[1], lod === 0 ? CORNER : 0, 4).map(([u, v]) => [u, v + y0 + BLADE[1] / 2])
        if (along === 'x') b.prismZ(name, 'sign-green', sec, -T / 2, T / 2)
        else b.prismX(name, 'sign-green', sec, -T / 2, T / 2)
    }
    const cheeks = (pre, along, y0, base, top) => { // two plates either side of a blade's edge, from y0 up
        for (const [k, s] of [[0, -1], [1, 1]]) {
            const a = [T / 2, T / 2 + CHEEK[2]].map(v => s * v).sort((p, q) => p - q)
            const min = along === 'x' ? [-CHEEK[0] / 2, y0, a[0]] : [a[0], y0, -CHEEK[0] / 2]
            const max = along === 'x' ? [CHEEK[0] / 2, y0 + CHEEK[1], a[1]] : [a[1], y0 + CHEEK[1], CHEEK[0] / 2]
            b.box(`${pre}-${k}`, 'aluminium', min, max)
            if (base) b.contact(`${pre}-${k}`, base)
            if (top) b.contact(top, `${pre}-${k}`)
        }
    }
    blade('blade-low', 'x', LOW)
    b.contact('blade-low', 'sleeve')
    cheeks('cheek-low', 'x', LOW, 'sleeve')
    // the hub on the lower blade's top edge: cheeks hang from it over the blade; more rise from it round the upper blade
    const yH = LOW + BLADE[1], yU = yH + HUB / 2
    b.box('hub', 'aluminium', [-HUB / 2, yH, -HUB / 2], [HUB / 2, yU, HUB / 2])
    b.contact('hub', 'blade-low')
    cheeks('cheek-mid', 'x', yH - CHEEK[1], null, 'hub')
    blade('blade-up', 'z', yU)
    b.contact('blade-up', 'hub')
    cheeks('cheek-up', 'z', yU, 'hub')
    for (const k of [0, 1]) {
        b.touches(`cheek-low-${k}`, 'blade-low', 'clamps the blade'); b.touches(`cheek-mid-${k}`, 'blade-low', 'clamps the blade')
        b.touches(`cheek-up-${k}`, 'blade-up', 'clamps the blade')
    }
    b.envelope([BLADE[0], yU + BLADE[1], BLADE[0]], 0.5 * MM)
    b.landmark('lower blade\'s bottom at 7 ft', 'blade-low', 'min', 'y', LOW)
    b.landmark('blade 36 in', 'blade-low', 'size', 'x', BLADE[0])
    b.landmark('blade 9 in', 'blade-up', 'size', 'y', BLADE[1])
    b.budget([800, 200][lod])
    return b
}
