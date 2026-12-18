// horse: the segmented warhorse with saddle and team caparison (animals.mjs).
import {horse} from './animals.mjs'
import {finishUnit} from './body.mjs'
export default async s => {
    await horse(s, 'horse')
    await finishUnit(s)
}
