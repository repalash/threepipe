// mounted-knight: the knight (units.mjs) with a lance, seated on the horse (animals.mjs). Both keep every part
// separate; the rider's legs are turned about their joints into the seat (the parts' nodes carry the turn).
import {must} from '../lib.mjs'
import {horse} from './animals.mjs'
import {knight, partsOf} from './units.mjs'
import {finishUnit, chain, apply, add, sub, deg} from './body.mjs'
export default async s => {
    const {seat} = await horse(s, 'horse')
    const J = await knight(s, 'knight', {weapon: 'lance', skirtLen: 0.2, arms: {bendR: -50, bendL: -55, spreadL: 8}})
    // sit: the crotch (pelvis bottom) on the seat
    const crotch = [0, J.joint.pelvis[1] - 0.125, 0]
    const d = sub(seat, crotch)
    await must(s, {op: 'transform', object: await partsOf(s, 'knight'), move: d})
    const W = p => add(p, d)
    for (const [side, sd] of [['l', 1], ['r', -1]]) {
        const hip = W(J.joint['leg-upper-' + side]), knee = W(J.joint['leg-lower-' + side])
        // thigh forward and out over the barrel, then the shin back down along the horse's side
        const t1 = [['x', deg(-62)], ['z', sd * deg(58)]]
        for (const [axis, angle] of t1) await must(s, {op: 'transform', object: [`knight-leg-upper-${side}`, `knight-leg-lower-${side}`, `knight-foot-${side}`], axis, angle, pivot: hip})
        const knee2 = add(hip, apply(chain(t1), sub(knee, hip)))
        for (const [axis, angle] of [['z', -sd * deg(48)], ['x', deg(58)]]) await must(s, {op: 'transform', object: [`knight-leg-lower-${side}`, `knight-foot-${side}`], axis, angle, pivot: knee2})
    }
    await finishUnit(s)
}
