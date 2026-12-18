// pick: a separate weapon GLB, grip at the origin (gear.mjs pick); units hold the same mesh.
import {pick} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await pick(s, 'pick')
    await finishUnit(s)
}
