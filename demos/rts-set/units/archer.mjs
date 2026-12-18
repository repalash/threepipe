// archer: the segmented body with its gear (units.mjs archer); every part and piece of gear a separate object.
import {archer} from './units.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await archer(s)
    await finishUnit(s)
}
