/** farm-silo: a concrete stave tower silo, 20 ft x 60 ft, hoops, a chute and a dome (farm-set.spec.md 1.5; farm/silo.mjs). */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildSilo, DI, COURSES, COURSE, STAVE_T, FOOT} from '../farm/silo.mjs'

export const meta = {id: 'farm-silo', label: 'Silo (concrete stave, 20 x 60 ft)', colors: {'steel-galv': '#a9adaf'}, originPart: 'footing'}

export function build(b) {
    const g = buildSilo(b)
    b.landmark('the wall 60 ft (72 courses of 10 in) over the footing', b.lod === 0 ? `course-${COURSES - 1}` : b.lod === 1 ? 'course-60' : 'course-0', 'max', 'y', FOOT + COURSES * COURSE)
    if (b.lod === 0) b.landmark('a course is 10 in', 'course-1', 'size', 'y', COURSE)
    b.landmark('the dome a quarter of the diameter high', 'dome', 'size', 'y', DI / 4, 1 * MM)
    b.landmark('20 ft inside + 3 5/8 in staves: the faces\' distance from the axis (the chute\'s side on a face)', 'chute-f', 'min', 'z', g.zIn + 0.45, 0.5 * MM) // its back edge off the faces by a hoop
    b.budget([50000, 4000, 1000][b.lod])
    return b
}
