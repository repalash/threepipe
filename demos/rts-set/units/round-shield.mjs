// round-shield: a separate weapon GLB, grip at the origin (gear.mjs roundShield); units hold the same mesh.
import {roundShield} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await roundShield(s, 'round-shield')
    await finishUnit(s)
}
