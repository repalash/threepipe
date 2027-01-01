/** armchair: the sofa builder with one seat, 900 x 850 x 900 (interior-set.spec.md 1.10; interior/sofa.mjs). */
import {buildSofa} from '../interior/sofa.mjs'
export const meta = {id: 'armchair', label: 'Armchair', colors: {}}
export function build(b) {
    buildSofa(b, 1)
    b.budget([14000, 4000, 1200][b.lod])
    return b
}
