// kite-shield: a separate weapon GLB, grip at the origin (gear.mjs kiteShield); units hold the same mesh.
import {kiteShield} from './gear.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await kiteShield(s, 'kite-shield')
    await finishUnit(s)
}
