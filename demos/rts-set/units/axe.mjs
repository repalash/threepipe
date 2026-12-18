// axe: a separate weapon GLB, grip at the origin (gear.mjs axe); units hold the same mesh.
import {axe} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await axe(s, 'axe')
    await finishUnit(s)
}
