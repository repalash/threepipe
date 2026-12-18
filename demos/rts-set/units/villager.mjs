// villager: the segmented body with its gear (units.mjs villager); every part and piece of gear a separate object.
import {villager} from './units.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await villager(s)
    await finishUnit(s)
}
