// bow: a separate weapon GLB, grip at the origin (gear.mjs bow); units hold the same mesh.
import {bow} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await bow(s, 'bow')
    await finishUnit(s)
}
