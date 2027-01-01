/**
 * Shopfront parts (town-set.spec.md 1.1: Bradford, Reading, Lewisham, Richmond, NYC LPC), in a wall's local frame
 * (a along the front, y up, u through it; `face` is the building line, `dir` +1 if the street is +u). Depths are
 * measured behind the building line.
 *
 * Bands: stallriser 0-0.60 with its cill to 0.66, display glass to 2.75, transom bar to 2.80, transom lights to 3.20,
 * head to 3.25, fascia 3.25-3.85, cornice 3.85-4.00 (spec 1.1).
 */
import {MM, WallFrame, corniceProfile, onFace} from './common.mjs'

export const SF = {riser: 0.60, cill: 0.66, transom: 2.75, tBar: 2.80, head: 3.20, fascia0: 3.25, fascia1: 3.85, top: 4.00,
    riserU: [0.04, 0.215], cillU: [-0.01, 0.215], frameU: [0.05, 0.15], glassU: [0.114, 0.120], post: 0.06,
    pilaster: 0.20, pilOut: 0.15, plinthOut: 0.175, plinthW: 0.025, consoleOut: 0.25, fasciaOut: 0.08, corniceOut: 0.30}

export class Shopfront {
    constructor(R, {axis = 'x', face, dir = 1, lod, joinery = 'door-paint', riserSlot = 'door-paint', riserKind = 'panel'}) {
        this.R = R; this.b = R.b; this.F = new WallFrame(R, axis); this.face = face; this.dir = dir; this.lod = lod
        this.joinery = joinery; this.riserSlot = riserSlot; this.riserKind = riserKind; this.axis = axis
    }
    U(d) { return this.face - this.dir * d } // a depth behind the building line
    /** the stallriser from a0 to a1 (on the pavement, 0 to 0.60), panelled (LOD 0) or tiled */
    riser(n, a0, a1, {y0 = 0, uBack = SF.riserU[1]} = {}) {
        const F = this.F, cuts = []
        F.box(n, this.riserSlot, a0, a1, y0, SF.riser, this.U(SF.riserU[0]), this.U(uBack))
        if (this.lod === 0 && this.riserKind === 'panel' && a1 - a0 > 0.4) {
            // recessed panels, 8 mm, framed by 90 mm stiles and rails (chosen)
            const k = Math.max(1, Math.round((a1 - a0) / 0.9)), w = (a1 - a0 - (k + 1) * 0.09) / k
            for (let i = 0; i < k; i++) { const x = a0 + 0.09 + i * (w + 0.09); cuts.push(F.box(`${n}-p${i}`, null, x, x + w, y0 + 0.12, SF.riser - 0.09, this.U(SF.riserU[0] - 0.002), this.U(SF.riserU[0] + 0.008))) }
        }
        if (this.lod === 0 && this.riserKind === 'tile') {
            // glazed tiles: 150 mm courses, 3 mm joints as 2 mm grooves (chosen)
            for (let y = y0 + 0.15, i = 0; y < SF.riser - 0.05; y += 0.15, i++) cuts.push(F.box(`${n}-j${i}`, null, a0 - 0.002, a1 + 0.002, y - 0.0015, y + 0.0015, this.U(SF.riserU[0] - 0.002), this.U(SF.riserU[0] + 0.002)))
        }
        this.b.cut(n, cuts)
        return n
    }
    cill(n, a0, a1, {uBack = SF.cillU[1]} = {}) {
        // a moulded projecting cill (Bradford 3.1): a weathered top, a rounded nose at LOD 0
        const u0 = this.U(SF.cillU[0]), u1 = this.U(uBack), y0 = SF.riser, y1 = SF.cill
        const sec = this.lod === 0 ? [[u1, y0], [this.U(0.03), y0], [this.U(0.02), y0 + 0.008], [u0, y0 + 0.02], [u0, y1 - 0.012], [this.U(0.0), y1], [u1, y1]] : [[u1, y0], [u0, y0], [u0, y1], [u1, y1]]
        return this.F.along(n, this.joinery, sec, a0, a1)
    }
    post(n, a0, a1, y0, y1) { return this.F.box(n, this.joinery, a0, a1, y0, y1, this.U(SF.frameU[0]), this.U(SF.frameU[1])) }
    glass(n, a0, a1, y0, y1, slot = 'glass') { return this.F.box(n, slot, a0, a1, y0, y1, this.U(SF.glassU[0]), this.U(SF.glassU[1])) }
    /** a pilaster on its plinth with a console at the fascia: `side` -1 at the low end of a, +1 at the high end */
    pilaster(p, a0, a1, {plinth = [a0, a1]} = {}) {
        const F = this.F, lod = this.lod, j = this.joinery
        F.box(`${p}plinth`, j, plinth[0], plinth[1], 0, SF.riser, this.face, this.U(-SF.plinthOut))
        F.box(`${p}shaft`, j, a0, a1, SF.riser, SF.fascia0, this.face, this.U(-SF.pilOut))
        // the console (corbel): an ogee scroll in side view, flush with the pilaster at its foot, out to 0.25 at the top
        const n = lod === 0 ? 8 : lod === 1 ? 3 : 1, sec = [[this.face, SF.fascia0], [this.U(-SF.pilOut), SF.fascia0]]
        for (let k = 1; k <= n; k++) { const f = k / n, s = f * f * (3 - 2 * f); sec.push([this.U(-(SF.pilOut + (SF.consoleOut - SF.pilOut) * s)), SF.fascia0 + (SF.fascia1 - SF.fascia0) * (lod === 2 ? 0 : f)]) }
        if (lod === 2) sec.splice(2, sec.length - 2, [this.U(-SF.consoleOut), SF.fascia0], [this.U(-SF.consoleOut), SF.fascia1])
        else sec.push([this.U(-SF.consoleOut), SF.fascia1])
        sec.push([this.face, SF.fascia1])
        F.along(`${p}console`, j, sec, Math.min(a0, a1), Math.max(a0, a1))
        return [`${p}plinth`, `${p}shaft`, `${p}console`]
    }
    fascia(n, a0, a1) { return this.F.box(n, this.joinery, a0, a1, SF.fascia0, SF.fascia1, this.face, this.U(-SF.fasciaOut)) }
    /** the shopfront cornice: a moulded profile 150 tall, 300 out, its back in the wall's recess (depth `back`), lead on top */
    cornice(n, a0, a1, back) {
        const H = SF.top - SF.fascia1, P = SF.corniceOut
        const prof = corniceProfile(H, P, this.lod, {curve: 3})
        const sec = [[this.U(back), SF.fascia1], ...onFace(prof, this.face, this.dir, SF.fascia1).slice(0, -1), [this.U(back), SF.top]]
        // the profile's first point is on the face at the bottom: drop it (the section starts in the recess)
        sec.splice(1, 1)
        this.F.along(n, this.joinery, sec, a0, a1)
        this.F.box(`${n}-lead`, 'steel-dark', a0, a1, SF.top, SF.top + 5 * MM, this.U(back), this.U(-P))
        return [n, `${n}-lead`]
    }
}
