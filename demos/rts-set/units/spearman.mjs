// spearman: the segmented body with its gear (units.mjs spearman); every part and piece of gear a separate object.
import {spearman} from './units.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await spearman(s)
    await finishUnit(s)
}
