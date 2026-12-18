// sword: a separate weapon GLB, grip at the origin (gear.mjs sword); units hold the same mesh.
import {sword} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await sword(s, 'sword')
    await finishUnit(s)
}
