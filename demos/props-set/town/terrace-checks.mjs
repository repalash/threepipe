/** The terrace types' closing checks: real intersections where boxes overlap, the measured envelope, the budget. */
import {MM} from './common.mjs'

/**
 * Soundness of the parts made by chains of booleans: a union with a far cube must keep a part's volume. A kernel bug
 * (scratch repro-multicut) left meshes that measured closed and outward but were not sound, which made later checks
 * report false clashes; this row catches one if it comes back.
 */
export function soundness(b, names) {
    const list = names.filter(n => b.objects.includes(n) && b.checks.closed.includes(n))
    if (!list.length) return
    const cmds = []
    list.forEach((n, i) => cmds.push({op: 'duplicate', object: n, name: `__snd${i}`}, {op: 'measure', mode: 'topology', object: `__snd${i}`},
        {op: 'primitive', type: 'cube', name: `__sndf${i}`, width: 1, height: 1, depth: 1, position: [500 + 3 * i, 0, 0]},
        {op: 'boolean', object: `__snd${i}`, with: `__sndf${i}`, operation: 'UNION'}, {op: 'measure', mode: 'topology', object: `__snd${i}`}, {op: 'delete', object: `__snd${i}`}))
    // (measure rounds volumes to 1e-5 m³ and a box can read 3e-5 apart: 1e-4 m³ or 0.1%; the unsound meshes read 1 m³ off)
    b.verify(`sound meshes: a union keeps each boolean-made part's volume (${list.length} parts)`, cmds, r => {
        const ms = r.filter(x => x.op === 'measure'), bad = []
        list.forEach((n, i) => { const v0 = ms[2 * i]?.data?.[0]?.volume ?? NaN, v1 = (ms[2 * i + 1]?.data?.[0]?.volume ?? NaN) - 1; if (!(Math.abs(v1 - v0) <= Math.max(1e-4, 1e-3 * Math.abs(v0)))) bad.push(`${n} ${v0.toFixed(5)}→${v1.toFixed(5)}`) })
        return {got: bad.length ? bad.slice(0, 4).join('; ') : 'all kept', want: 'all kept', ok: !bad.length}
    })
}

export function finishTerrace(b, t, {budget}) {
    const R = t.R
    b._parts = R; b._terrace = t // for the street test: the parts' boxes and the unit's numbers
    R.pairs('where two parts\' boxes overlap they may only touch (a real intersection)')
    soundness(b, b.objects) // every closed part
    // the envelope from the parts' own numbers: the geometry must come out where the builder put it
    const bx = [...R.boxes.values(), ...R.groups.values()]
    const mn = [0, 1, 2].map(i => Math.min(...bx.map(q => q[0][i]))), mx = [0, 1, 2].map(i => Math.max(...bx.map(q => q[1][i])))
    b.envelope(t.env ?? mx.map((v, i) => v - mn[i]), 2 * MM)
    b.budget(budget[b.lod])
}
