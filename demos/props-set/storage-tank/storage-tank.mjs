/** storage-tank: a vertical welded tank, 30 ft Ø x 32 ft, API 650 practice (farm-set.spec.md 1.7; farm/tank.mjs). */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildTank, D, H, COURSE} from '../farm/tank.mjs'

export const meta = {id: 'storage-tank', label: 'Storage tank (API 650, 30 ft x 32 ft)', colors: {}, originPart: 'ringwall'}

export function build(b) {
    const g = buildTank(b)
    b.landmark('diameter 30 ft (the shell\'s outside)', 'course-0', 'size', 'x', D)
    b.landmark('shell 32 ft: four 96 in courses', 'course-3', 'max', 'y', g.yb + H)
    b.landmark('a course is 96 in', 'course-1', 'size', 'y', COURSE)
    b.landmark('the cone at 9.5°: its apex over the angle\'s edge', 'roof', 'max', 'y', g.yU(0.1) + 5 * MM / Math.cos(9.5 * Math.PI / 180), 2 * MM) // at the vent's hole (r 0.1 m; the hole's polygon at LOD 2)
    b.landmark(`stair: ${g.N} risers of ${(g.Rs / MM).toFixed(1)} mm, run ${(g.run / MM).toFixed(1)} (2R + r = 610; ${(Math.atan2(g.Rs, g.run) * 180 / Math.PI).toFixed(1)}° ≤ 50)`, 'landing', 'max', 'y', 0.3 + g.N * g.Rs)
    if (b.lod < 2) b.landmark('the first tread one riser up', 'tread-0', 'max', 'y', 0.3 + g.Rs, 1 * MM)
    if (b.lod < 2) b.landmark('the landing\'s top rail at 42 in', 'landing-rail', 'max', 'y', g.Yt + 42 * IN + 42.4 * MM / 2, 1 * MM)
    b.budget([18000, 8000, 3000][b.lod])
    return b
}
