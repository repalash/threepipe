// crossbowman: the segmented body with its gear (units.mjs crossbowman); every part and piece of gear a separate object.
import {crossbowman} from './units.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await crossbowman(s)
    await finishUnit(s)
}
