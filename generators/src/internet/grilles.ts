import type {PieceBuilder, V3} from '../lib/grammar/pieces-mesh.js'
import type {Finish, Parts} from './parts.js'

export const taper = (y: number) => 1 - (y - 0.03) * 0.22
export const ventX = (i: number, count: number) =>
    (i < count / 2 ? -0.089 : 0.089) + (i % (count / 2) - (count / 2 - 1) / 2) * 0.019

// Panel coordinates run counterclockwise as seen from outside. Depth is positive into the case.
type Panel = (u: number, v: number, depth: number) => V3
type Rect = [left: number, bottom: number, right: number, top: number]

function rectangle(place: Panel, [l, b, r, t]: Rect, d = 0): V3[] {
    return [place(l, b, d), place(r, b, d), place(r, t, d), place(l, t, d)]
}

function quad(mesh: PieceBuilder, axis: number, [a, b, c, d]: V3[]) {
    mesh.flatTriangle(a, b, c, axis, 0)
    mesh.flatTriangle(a, c, d, axis, 0)
}

// One cell fills the space between neighbouring slots. Chamfer, throat and dark
// backing are separate surfaces so the visible depth changes with viewing angle.
function slot(p: Parts, shell: Finish, place: Panel, axis: number, boundary: V3[], opening: Rect) {
    const skin = p.batch(shell)
    const [l, b, r, t] = opening
    const lip = 0.0009
    const mouth = rectangle(place, [l - lip, b - lip, r + lip, t + lip])
    const throat = rectangle(place, opening, lip)
    const base = rectangle(place, opening, 0.007)
    const shadow = p.batch(['paint', '#654733'])
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        quad(skin, axis, [boundary[i], boundary[j], mouth[j], mouth[i]])
        quad(skin, axis, [mouth[i], mouth[j], throat[j], throat[i]])
        quad(shadow, axis, [throat[i], throat[j], base[j], base[i]])
    }
    quad(p.batch(['paint', '#170f0c']), axis, base)
}

const top: Panel = (x, v, d) => [x, 0.4 - d, -v]
const topEdge = 0.208 * taper(0.4)
const rear: Panel = (u, y, d) => [-u * taper(y), y, -0.26 + d]

// Replace only the two flat centre quads of the rounded box. Skipping an entire
// box face also removes its share of the bevel. Coordinates include the 25 mm radius.
export function grilles(p: Parts, shell: Finish, count: number, firstIndex: number) {
    const skin = p.batch(shell)
    const {indices, positions, edges} = skin
    const onPanel = (i: number, axis: number, value: number) =>
        edges[i] === 0 && Math.abs(positions[i][axis] - value) < 1e-6
    for (let i = indices.length - 3; i >= firstIndex; i -= 3) {
        const tri = indices.slice(i, i + 3)
        if (tri.every(j => onPanel(j, 1, 0.4)) || tri.every(j => onPanel(j, 2, -0.26))) indices.splice(i, 3)
    }
    for (let i = 0; i < count; i++) {
        const x = ventX(i, count)
        const l = i === 0 ? -topEdge : (ventX(i - 1, count) + x) / 2
        const r = i === count - 1 ? topEdge : (ventX(i + 1, count) + x) / 2
        slot(p, shell, top, 1, rectangle(top, [l, -0.032, r, 0.235]), [x - 0.004, 0.076, x + 0.004, 0.182])
    }
    for (let i = 0; i < 10; i++) {
        const y = 0.178 + i * 0.018
        const b = i === 0 ? 0.055 : y - 0.009
        const t = i === 9 ? 0.375 : y + 0.009
        for (const sign of [-1, 1]) {
            const u = 0.104 * sign, x = 0.092 * sign
            slot(p, shell, rear, 2, rectangle(rear, [u - 0.104, b, u + 0.104, t]), [x - 0.081, y - 0.004, x + 0.081, y + 0.004])
        }
    }
}

// The right edge of the display surround and the outer shell have different
// heights. Interpolate the first and last boundaries to join those four corners.
export function speaker(p: Parts, shell: Finish, face: Panel) {
    for (let i = 0; i < 4; i++) {
        const y = 0.128 + i * 0.012
        const b = y - 0.0035, t = y + 0.0085
        const boundary = [
            face(0.132, i === 0 ? 0.122 : b, 0), face(0.224, i === 0 ? 0.055 : b, 0),
            face(0.224, i === 3 ? 0.375 : t, 0), face(0.132, i === 3 ? 0.352 : t, 0),
        ]
        slot(p, shell, face, 2, boundary, [0.153, y, 0.198, y + 0.005])
    }
}
