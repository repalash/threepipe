/**
 * garage-door: a 9 x 7 ft sectional overhead door with its tracks and spring (farm-set.spec.md 1.10; builder
 * farm/sectional.mjs). Origin: centred on the opening, on the floor, z = 0 the host wall's inside face.
 * Params: width, height (m), open (0..1), ceiling (the y the rear hangers reach), color.
 */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildSectional, R} from '../farm/sectional.mjs'

const POSES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1].map(o => ({label: `open ${o}`, params: {open: o}}))
export const meta = {id: 'garage-door', label: 'Garage door (sectional, 9 x 7 ft)', colors: {}, origin: 'wall', poses: POSES}

export function buildDoor(b, defaults) {
    const p = {...defaults, ...b.params}
    const d = buildSectional(b, p)
    if (b.params.place) return d // placed in a building: the building checks the fit
    const H = p.height, W = p.width
    if (!p.open) {
        for (let j = 0; j < d.n; j++) b.landmark(`section ${j}: ${(d.hs / IN).toFixed(0)} in less the seal and joints`, `section-${j}`, 'size', 'y', d.hs - (j === 0 ? 12 * MM + 1 * MM : j === d.n - 1 ? 1 * MM : 2 * MM))
        b.landmark('leaf = opening width', 'section-0', 'size', 'x', W)
        b.landmark('leaf top at the opening head', `section-${d.n - 1}`, 'max', 'y', H)
        b.landmark('track radius 12 in: the curve tops out at y1 + R + flange', 'track-r-web', 'max', 'y', H - 50 * MM + R + 27 * MM)
        b.landmark('headroom used <= 12 in (the track\'s top)', 'track-r-web', 'max', 'y', H + d.headroom)
        b.landmark('side room 75 mm (< 3 3/4 in)', 'flag-r', 'max', 'x', W / 2 + d.sideRoom)
        b.landmark('backroom: the track\'s rear end', 'track-r-web', 'min', 'z', -d.backroom)
    }
    b.budget([W > 4 ? 4000 : 3500, 1600, 400][b.lod])
    return b
}
export const build = b => buildDoor(b, {width: 9 * FT, height: 7 * FT})
