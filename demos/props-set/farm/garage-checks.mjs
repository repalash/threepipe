/** The garage's checks (farm-set.spec.md 2): the outside size, the door's opening, side room, headroom and backroom. */
import {MM, IN} from '../lib.mjs'
import {T, STOREY} from '../kit/kit.mjs'
import {HOUSE_D} from '../roof/roof.mjs'
import {SLAB} from './garage.mjs'

export function checkGarage(b, g) {
    if (b.params.open) return
    b.landmark('outside width: the side walls\' siding faces', 'left-0/siding', 'min', 'x', -(g.SX + T / 2))
    b.landmark('outside depth 6.0 m: the back wall\'s siding face', 'back-0/siding', 'min', 'z', -HOUSE_D / 2)
    b.landmark('the door leaf = the opening width', 'garage-door/section-0', 'size', 'x', g.DW)
    b.landmark('the door\'s top at the opening head (7 ft)', `garage-door/section-3`, 'max', 'y', SLAB + g.DH)
    // side room: the jamb angle's outer edge, 75 mm past the opening; the side wall's inner face is far beyond (> 95 mm)
    b.landmark('side room used 75 mm (≤ 3 3/4 in = 95)', 'garage-door/flag-r', 'max', 'x', g.DW / 2 + 75 * MM)
    // headroom: the track's top (H + 282 mm) under the ceiling (H + 12 in or more)
    b.landmark('the track tops out H + 282 mm (12 in headroom needed)', 'garage-door/track-r-web', 'max', 'y', SLAB + g.DH + 282.25 * MM, 1 * MM)
    b.landmark(`ceiling at H + ${((g.yc - SLAB - g.DH) / MM).toFixed(0)} mm (≥ 305)`, 'ceiling', 'min', 'y', g.yc)
    // backroom: the track's rear end, door height + 15 in from the wall (Clopay: + 16 to 18 in)
    b.landmark('backroom: the track ends H + 392 mm (15.4 in) behind the wall', 'garage-door/track-r-web', 'min', 'z', g.FZ - T / 2 - (g.DH + 0.392), 1 * MM)
}
