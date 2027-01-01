/** sofa: a three-seat sofa, 2000 x 850 x 900, variant `loveseat` (two seats, 1460) (interior-set.spec.md 1.10; interior/sofa.mjs). */
import {buildSofa} from '../interior/sofa.mjs'
export const meta = {id: 'sofa', label: 'Sofa (three seats)', colors: {}, variants: {loveseat: {params: {seats: 2}}}}
export function build(b) {
    const seats = b.params.seats ?? 3
    buildSofa(b, seats)
    b.budget((seats === 3 ? [30000, 8000, 2500] : [22000, 6000, 2000])[b.lod])
    return b
}
