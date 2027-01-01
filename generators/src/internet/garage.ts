import {grammarInterpreter, parseGrammarText} from '../lib/grammar/asset.js'
import {scopeNew} from '../lib/grammar/scope.js'
import {type Finish, iron, Parts, zinc} from './parts.js'
import type {Recipe} from './recipe.js'

// The opening stays put as the panel and pane counts change. Positions start at the lower left.
const facade = parseGrammarText(`
attr Panels = 5
attr Panes = 3
Front --> Split(X) { 1: Wall | 2: Casement | 1.3: Wall | 2.8: Entry | ~1: Wall }
Casement --> Split(Y) { 1.18: Wall | 1: Window | ~1: Wall }
Window --> Repeat(X, scope.x / Panes) { Pane }
Entry --> Split(Y) { 2.35: Door | ~1: Wall }
Door --> Repeat(Y, scope.y / Panels) { Panel }
`)

export function garage(g: Recipe['garage'], lod: number, cutaway: boolean) {
    const p = new Parts(lod)
    const wall: Finish = ['wall', g.wall], roof: Finish = ['roof', g.roof], trim: Finish = ['frame', g.trim]
    const glass: Finish = ['glass', '#304d54']
    const slab: Finish = ['stone', '#aba18f']
    p.box(slab, [0, 0.06, 0], [8.18, 0.12, 5.18], 0.025)
    p.box(wall, [0, 1.52, -2.42], [8, 2.8, 0.16])
    for (const side of [-1, 1]) {
        if (cutaway && side === 1) continue
        const x = side * 3.92
        p.box(wall, [x, 1.52, 0], [0.16, 2.8, 4.68])
        if (!cutaway) {
            // A triangular prism closes the gable under the ridge.
            const b = p.batch(wall)
            for (const s of [-1, 1]) {
                const end = x + s * 0.08
                b.flatTriangle([end, 2.92, -s * 2.5], [end, 2.92 + g.rise, 0], [end, 2.92, s * 2.5], 0, 1)
            }
        }
        if (lod > 0) {
            for (const z of [-2.42, 2.42]) p.box(trim, [side * 3.98, 1.52, z], [0.12, 2.8, 0.25], 0.008)
            p.box(trim, [x, 0.19, 0], [0.21, 0.14, 4.8])
            if (lod >= 2) {
                if (g.vertical) for (let i = 1; i < 20; i++) {
                    const z = i * 0.24 - 2.4
                    p.box(wall, [side * 4.01, 1.56, z], [0.035, 2.6, 0.042])
                }
                else for (let i = 1; i < 15; i++) p.box(wall, [side * 4, 0.19 + i * 0.18, 0], [0.026, 0.022, 4.68])
            }
        }
    }
    if (cutaway) {
        // The back wall carries a shelf over the bench and a tool rail at arm's reach.
        p.box(iron, [-1.4, 1.89, -2.302], [2.1, 0.09, 0.07])
        p.box(trim, [-1.4, 2.26, -2.16], [2.3, 0.055, 0.35], 0.006)
        for (const x of [-2.28, -0.52]) p.box(iron, [x, 2.12, -2.29], [0.06, 0.27, 0.08])
        if (lod > 0) {
            for (const x of [-2.15, -1.75, -1.35]) {
                p.box(roof, [x, 2.41, -2.16], [0.355, 0.24, 0.32], 0.012)
                p.box(trim, [x, 2.42, -1.997], [0.16, 0.07, 0.012])
            }
            for (let i = 0; i < 5; i++) {
                const x = -0.55 - i * 0.095
                p.box(zinc, [x, 1.78, -2.24], [0.025, 0.235, 0.022])
                p.box(roof, [x, 1.66, -2.24], [0.044, 0.132, 0.04], 0.012)
            }
        }
        return p
    }

    const rules = grammarInterpreter(facade)
    rules.setAttr('Panels', g.panels)
    rules.setAttr('Panes', g.panes)
    const front = rules.derive(scopeNew([-4, 0.12, 2.34], [0, 0, 0, 1], [8, 2.8, 0.16]), 'Front')
    for (const {scope, mesh_id} of front.terminals) {
        const [w, h] = scope.size
        const x = scope.position[0] + w / 2, y = scope.position[1] + h / 2
        if (mesh_id === 'Panel') {
            p.box(trim, [x, y, 2.405], [w, h - 0.012, 0.09], 0.009)
            if (lod >= 2) for (const d of [-1, 0, 1]) p.box(trim, [x + d * 0.9, y, 2.455], [0.79, h * 0.69, 0.03], 0.014)
        } else if (mesh_id === 'Pane') {
            p.box(glass, [x, y, 2.42], [w, h, 0.04])
            p.box(trim, [x - w / 2, y, 2.46], [0.065, h, 0.14], 0.005)
        } else {
            p.box(wall, [x, y, 2.42], [w, h, 0.16])
            if (lod >= 2) {
                const n = Math.round((g.vertical ? w : h) / (g.vertical ? 0.24 : 0.18))
                for (let i = 1; i < n; i++) {
                    const u = i / n - 0.5
                    if (g.vertical) p.box(wall, [x + u * w, y, 2.512], [0.04, h, 0.028])
                    else p.box(wall, [x, y + u * h, 2.507], [w, 0.02, 0.02])
                }
            }
        }
    }
    p.box(iron, [1.7, 1.295, 2.354], [2.8, 2.35, 0.018])
    for (const x of [0.23, 3.17]) p.box(trim, [x, 1.32, 2.5], [0.14, 2.4, 0.18], 0.01)
    p.box(trim, [1.7, 2.54, 2.5], [3.08, 0.14, 0.18], 0.01)
    p.box(trim, [-1, 1.8, 2.49], [0.08, 1, 0.16])
    for (const y of [1.3, 2.3]) p.box(trim, [-2, y, 2.49], [2.17, 0.1, 0.22], 0.01)
    if (g.windowTrim === 'shutters') for (const x of [-3.32, -0.68]) {
        p.box(roof, [x, 1.8, 2.56], [0.48, 1.12, 0.065], 0.012)
        if (lod >= 2) for (let row = 0; row < 10; row++) {
            p.box(roof, [x, 1.35 + row * 0.1, 2.599], [0.385, 0.065, 0.038], 0, 0.23)
        }
    }
    if (g.windowTrim === 'visor') p.box(roof, [-2, 2.37, 2.78], [2.46, 0.08, 0.67], 0.009, 0.24)
    if (lod > 0) {
        p.box(iron, [1.7, 0.32, 2.49], [0.33, 0.04, 0.07], 0.014)
        p.box(trim, [-2, 1.8, 2.47], [2, 0.045, 0.14])
        p.box(iron, [-2, 2.42, 2.52], [2.3, 0.06, 0.23])
        p.box(zinc, [4.06, 1.42, 1.48], [0.14, 0.52, 0.38], 0.035)
        p.box(zinc, [4.04, 1.475, 1.48], [0.055, 2.71, 0.055])
        p.box(iron, [4.14, 1.49, 1.48], [0.05, 0.19, 0.19], 0.024)
    }

    const angle = Math.atan(g.rise / 2.5), ridge = 2.92 + g.rise
    const run = 2.79, length = run / Math.cos(angle)
    for (const s of [-1, 1]) {
        const y = ridge - run * Math.tan(angle) / 2
        p.box(roof, [0, y, s * run / 2], [8.52, 0.14, length], 0.012, s * angle)
        if (lod === 0) continue
        for (const x of [-4.24, 4.24]) p.box(roof, [x, y, s * run / 2], [0.08, 0.21, length], 0.01, s * angle)
        for (let i = 1; i < g.seams; i++) {
            const x = 8.52 * (i / g.seams - 0.5)
            p.box(roof, [x, y + 0.088, s * run / 2], [0.046, 0.047, length], 0.006, s * angle)
            if (lod === 3) for (const z of [0.22, 1.42, 2.63]) {
                p.box(zinc, [x, ridge + 0.115 - z * Math.tan(angle), z * s], [0.028, 0.024, 0.028], 0, s * angle)
            }
        }
        p.box(iron, [0, ridge - run * Math.tan(angle) - 0.06, s * 2.79], [8.55, 0.095, 0.10], 0.02)
    }
    p.box(roof, [0, ridge + 0.082, 0], [8.61, 0.12, 0.26], 0.026)
    if (g.roofVent) {
        const x = g.mast > 0 ? -2.63 : 2.63
        p.box(roof, [x, ridge + 0.22, 0], [0.88, 0.48, 0.62], 0.01)
        p.box(iron, [x, ridge + 0.47, 0], [0.8, 0.22, 0.51])
        if (lod > 0) for (const y of [0.43, 0.5, 0.57]) p.box(zinc, [x, ridge + y, 0], [0.89, 0.028, 0.61])
        p.box(roof, [x, ridge + 0.64, 0], [1, 0.1, 0.76], 0.018)
    }
    p.box(iron, [g.mast, ridge + 0.69, 0], [0.056, 1.32, 0.056])
    p.box(['paint', '#cc3b22'], [g.mast, ridge + 1.36, 0], [0.095, 0.12, 0.095], 0.035)
    if (lod > 0) {
        p.box(iron, [g.mast, ridge + 1.12, 0], [1.02, 0.033, 0.033])
        for (let i = -2; i <= 2; i++) p.box(zinc, [g.mast + i * 0.23, ridge + 1.15, 0], [0.028, 0.028, 0.65 - 0.07 * i])
    }
    return p
}
