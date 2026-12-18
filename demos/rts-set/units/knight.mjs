// knight: the segmented body with its gear (units.mjs knight); every part and piece of gear a separate object.
import {knight} from './units.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await knight(s)
    await finishUnit(s)
}
