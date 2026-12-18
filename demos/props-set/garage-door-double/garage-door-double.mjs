/** garage-door-double: the 16 x 7 ft sectional door (farm-set.spec.md 1.10; garage-door/garage-door.mjs). */
import {FT} from '../farm/farm.mjs'
import {buildDoor, meta as one} from '../garage-door/garage-door.mjs'
export const meta = {...one, id: 'garage-door-double', label: 'Garage door (sectional, 16 x 7 ft)'}
export const build = b => buildDoor(b, {width: 16 * FT, height: 7 * FT})
