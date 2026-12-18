// crossbow: a separate weapon GLB, grip at the origin (gear.mjs crossbow); units hold the same mesh.
import {crossbow} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await crossbow(s, 'crossbow')
    await finishUnit(s)
}
