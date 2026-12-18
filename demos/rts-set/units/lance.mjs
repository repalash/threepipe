// lance: a separate weapon GLB, grip at the origin (gear.mjs lance); the mounted knight holds the same mesh.
import {lance} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await lance(s, 'lance')
    await finishUnit(s)
}
