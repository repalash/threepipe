// spear: a separate weapon GLB, grip at the origin (gear.mjs spear); units hold the same mesh.
import {spear} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await spear(s, 'spear')
    await finishUnit(s)
}
