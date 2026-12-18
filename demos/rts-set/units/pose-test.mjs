// pose-test: the militia turned about its joints the way a game animates it (each part about its own origin, the
// children carried along): sword arm raised, shield arm forward, head turned, a stride. Not an asset: it proves the
// pivots sit on the joints (nothing comes apart). Uses only the parts' own origins (inspect), no hard-coded joints.
import {must} from '../lib.mjs'
import {militia} from './units.mjs'
import {finishUnit, deg} from './body.mjs'
const CHILDREN = {
    'arm-upper-r': ['arm-lower-r', 'hand-r', 'weapon'], 'arm-lower-r': ['hand-r', 'weapon'],
    'arm-upper-l': ['arm-lower-l', 'hand-l', 'shield'], 'arm-lower-l': ['hand-l', 'shield'],
    'head': ['helmet'], 'leg-upper-l': ['leg-lower-l', 'foot-l'], 'leg-upper-r': ['leg-lower-r', 'foot-r'], 'leg-lower-r': ['foot-r'],
}
export default async s => {
    const U = 'militia'
    await militia(s, U)
    const origin = async n => (await must(s, {op: 'inspect', object: `${U}-${n}`})).data.position
    const turn = async(part, axis, angle) => {
        const pivot = await origin(part)
        await must(s, {op: 'transform', object: [part, ...(CHILDREN[part] ?? [])].map(n => `${U}-${n}`), axis, angle, pivot})
    }
    await turn('arm-upper-r', 'x', deg(-120)); await turn('arm-lower-r', 'x', deg(-40))
    await turn('arm-upper-l', 'x', deg(-45)); await turn('arm-lower-l', 'x', deg(-50))
    await turn('head', 'y', deg(25))
    await turn('leg-upper-l', 'x', deg(-30)); await turn('leg-upper-r', 'x', deg(20)); await turn('leg-lower-r', 'x', deg(35))
    await finishUnit(s)
}
