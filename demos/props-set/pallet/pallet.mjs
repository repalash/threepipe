/**
 * pallet: EUR pallet (EPAL 1), props-set.spec.md section 1.1.
 * 1200 along x, 800 along z, 144 high. Bottom boards and deck boards run along x; stringer boards along z.
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.1) ----
const L = 1200 * MM, W = 800 * MM, H = 144 * MM
const T = 22 * MM // board thickness (EPAL: 22 to 24)
const BLOCK_H = 78 * MM
const DECK_W = [145, 100, 145, 100, 145].map(v => v * MM) // across z, outer to outer
const BOTTOM_W = [100, 145, 100].map(v => v * MM)
const BLOCK_X = 145 * MM // every block is 145 along x
const STRINGER_W = 145 * MM
const CHAMFER = 8 * MM // (chosen)
const NAIL_R = 3.5 * MM, NAIL_HEAD = 0.2 * MM // (chosen)

const Y_BOTTOM = [0, T], Y_BLOCK = [T, T + BLOCK_H], Y_STRINGER = [T + BLOCK_H, T + BLOCK_H + T], Y_DECK = [H - T, H]

export const meta = {id: 'pallet', label: 'EUR pallet (EPAL 1)', size: [L, H, W]}

export function build(b) {
    const lod = b.lod
    const blockXs = [-(L / 2 - BLOCK_X / 2), 0, L / 2 - BLOCK_X / 2]
    // z centres of the three rows: the outer rows sit on the 100 bottom boards, the middle row on the 145 board
    const rowZ = [-(W / 2 - BOTTOM_W[0] / 2), 0, W / 2 - BOTTOM_W[2] / 2]

    // bottom boards, chamfered on the upper long edges (EPAL), along x
    rowZ.forEach((z, i) => {
        const w = BOTTOM_W[i], c = lod === 0 ? CHAMFER : lod === 1 ? CHAMFER : 0
        const half = w / 2
        const section = c > 0
            ? [[z - half, 0], [z + half, 0], [z + half, T - c], [z + half - c, T], [z - half + c, T], [z - half, T - c]]
            : [[z - half, 0], [z + half, 0], [z + half, T], [z - half, T]]
        b.prismX(`bottom-${i}`, 'wood-raw', section, -L / 2, L / 2)
    })

    // nine blocks: 145 x 100 on the outer rows, 145 x 145 on the middle row
    rowZ.forEach((z, r) => blockXs.forEach((x, c) => {
        const dz = r === 1 ? 145 * MM : 100 * MM
        b.box(`block-${r}${c}`, 'wood-end', [x - BLOCK_X / 2, Y_BLOCK[0], z - dz / 2], [x + BLOCK_X / 2, Y_BLOCK[1], z + dz / 2], {round: 1 * MM})
        b.contact(`block-${r}${c}`, `bottom-${r}`)
        b.contact(`stringer-${c}`, `block-${r}${c}`)
    }))

    // three stringer boards across the blocks, along z
    blockXs.forEach((x, c) => b.box(`stringer-${c}`, 'wood-raw', [x - STRINGER_W / 2, Y_STRINGER[0], -W / 2], [x + STRINGER_W / 2, Y_STRINGER[1], W / 2], {round: 1 * MM}))

    // five deck boards along x: 145, 100, 145, 100, 145; the 100s centred in the gaps
    const outer = W / 2 - DECK_W[0] / 2
    const gapMid = (outer - DECK_W[0] / 2 + DECK_W[2] / 2) / 2
    const deckZ = [-outer, -gapMid, 0, gapMid, outer]
    deckZ.forEach((z, i) => {
        b.box(`deck-${i}`, 'wood-raw', [-L / 2, Y_DECK[0], z - DECK_W[i] / 2], [L / 2, Y_DECK[1], z + DECK_W[i] / 2], {round: 1 * MM})
        blockXs.forEach((x, c) => b.contact(`deck-${i}`, `stringer-${c}`))
    })

    // nails (LOD 0): 78 Ø7 heads. Pattern (chosen): top 3 per crossing on the 145 boards and
    // 2 on the 100 boards (13 x 3 stringers = 39); bottom 5 per crossing on the middle row, 4 on the outer rows (39).
    if (lod === 0) {
        const nails = []
        const across = (n, w) => n === 3 ? [-w / 3, 0, w / 3] : n === 2 ? [-w / 4, w / 4] : [-w / 3, -w / 6, 0, w / 6, w / 3].slice(0, n)
        deckZ.forEach((z, i) => blockXs.forEach((x, c) => {
            const n = DECK_W[i] > 120 * MM ? 3 : 2
            for (const dz of across(n, DECK_W[i])) nails.push({board: `deck-${i}`, x, z: z + dz, y: H, up: 1})
        }))
        rowZ.forEach((z, r) => blockXs.forEach((x, c) => {
            const w = BOTTOM_W[r] - 2 * CHAMFER
            const pts = r === 1
                ? [[-0.3, -0.3], [0.3, -0.3], [0, 0], [-0.3, 0.3], [0.3, 0.3]]
                : [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.25], [0.3, 0.25]]
            for (const [px, pz] of pts) nails.push({board: `bottom-${r}`, x: x + px * BLOCK_X, z: z + pz * w * 2, y: 0, up: -1})
        }))
        // top heads 0.2 mm proud on the deck. Bottom heads are driven flush: a 0.2 mm pocket with the head in it, so the
        // pallet still stands on its boards (spec change: the 0.5 mm pockets on top cost about 1k triangles and do not read)
        const pockets = new Map()
        nails.forEach((n, k) => {
            if (n.up > 0) {
                b.cyl(`nail-${k}`, 'steel-dark', [n.x, n.y, n.z], NAIL_R, NAIL_HEAD, {segments: 6})
                b.contact(`nail-${k}`, n.board)
                return
            }
            const pocket = `pocket-${k}`
            b.run({op: 'primitive', type: 'cylinder', name: pocket, radius: NAIL_R + 0.2 * MM, height: NAIL_HEAD + 1 * MM, axis: 'y', segments: 6,
                position: [n.x, (NAIL_HEAD - 1 * MM) / 2, n.z]})
            if (!pockets.has(n.board)) pockets.set(n.board, [])
            pockets.get(n.board).push(pocket)
            b.cyl(`nail-${k}`, 'steel-dark', [n.x, 0, n.z], NAIL_R, NAIL_HEAD, {segments: 6})
            b.touches(`nail-${k}`, n.board, 'flush head in its pocket')
        })
        for (const [board, list] of pockets) b.cut(board, list)
        b.nailCount = nails.length
    }

    // ---- checks ----
    b.envelope([L, H, W])
    b.landmark('total height = 22 + 22 + 78 + 22', 'deck-0', 'max', 'y', H)
    b.landmark('fork entry height (block top)', 'block-00', 'max', 'y', T + BLOCK_H)
    DECK_W.forEach((w, i) => b.landmark(`deck board ${i} width`, `deck-${i}`, 'size', 'z', w))
    BOTTOM_W.forEach((w, i) => b.landmark(`bottom board ${i} width`, `bottom-${i}`, 'size', 'z', w))
    b.landmark('corner block 145 x 100 (z)', 'block-00', 'size', 'z', 100 * MM)
    b.landmark('middle block 145 x 145 (z)', 'block-11', 'size', 'z', 145 * MM)
    b.landmark('block height 78', 'block-11', 'size', 'y', BLOCK_H)
    b.landmark('stringer length 800', 'stringer-1', 'size', 'z', W)
    if (lod > 0) b.dropSlot('steel-dark', 'nail heads are tertiary: Ø7 is about 1 px at the LOD 1 distance (6 m)')
    b.budget([3200, 600, 250][lod]) // spec said 3k / 600 / 200; 20 boxes are 240 at LOD 2 (spec updated)
    return b
}
