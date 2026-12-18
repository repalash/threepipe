// militia: the segmented body with its gear (units.mjs militia); every part and piece of gear a separate object.
import {militia} from './units.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await militia(s)
    await finishUnit(s)
}
