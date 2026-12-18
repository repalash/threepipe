// mace: a separate weapon GLB, grip at the origin (gear.mjs mace); units hold the same mesh.
import {mace} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await mace(s, 'mace')
    await finishUnit(s)
}
