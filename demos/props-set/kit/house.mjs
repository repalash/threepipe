/**
 * The kit house (kit-set.spec.md section 0 and 2): a two-storey house, 4.4 x 6.0 m outside, assembled from the kit's
 * pieces at LOD 0, to check that they fit: every pair of pieces whose boxes overlap is intersected for real (Manifold)
 * and must only touch, except where one goes through the other by design (the chimney through the roof); the stairs'
 * headroom (IRC R311.7.2: 6 ft 8 in over every nosing) is probed against the upper floor; the chimney's height is
 * checked against IRC R1003.9 (3 ft over its roof penetration, 2 ft over the ridge within 10 ft).
 *
 *     node demos/props-set/kit/house.mjs [--out tmp/props-set/kit-house]
 *
 * Layout: the front (+z) and back walls run between the side walls (2 panels each, x -2..2, centre lines z = ±2.9);
 * the side walls (gable ends, 3 panels each, z -3..3) stand at x = ±2.1. Ridge along x.
 */
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {Builder, MM, IN} from '../lib.mjs'
import {STOREY, T} from './kit.mjs'
import {HOUSE_D, PITCH, EAVES, underside} from '../roof/roof.mjs'
import {stairsGeometry} from '../stairs/stairs.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..')
const out = path.resolve(root, process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'tmp/props-set/kit-house')
fs.mkdirSync(out, {recursive: true})
const cli = path.join(root, 'plugins/modelling-cli/dist/cli.mjs')

const cmds = [], pieces = [] // pieces: {name, id, objects}
const NAME_KEYS = ['name', 'object', 'objects', 'with']
const prefixed = (v, p) => Array.isArray(v) ? v.map(x => p + x) : typeof v === 'string' ? p + v : v

/** place a piece: build it at LOD 0, prefix its names, turn it about y and move it */
async function place(id, name, {rotY = 0, move = [0, 0, 0], params = {}} = {}) {
    const mod = await import(pathToFileURL(path.join(here, '..', id, `${id}.mjs`)).href)
    const b = new Builder(0, params)
    b.colors = mod.meta.colors ?? {}
    mod.build(b)
    b.finish()
    const p = `${name}/`
    for (const c of b.cmds) {
        const cc = {...c}
        for (const k of NAME_KEYS) if (k in cc) cc[k] = prefixed(cc[k], p)
        cmds.push(cc)
    }
    const objects = b.objects.map(o => p + o)
    if (rotY) cmds.push({op: 'transform', object: objects, angle: rotY, axis: 'y', pivot: [0, 0, 0]})
    cmds.push({op: 'transform', object: objects, move})
    pieces.push({name, id, objects, closed: b.checks.closed.map(o => p + o)})
}

const S = STOREY, W2 = 2.0, SX = 2.1, FZ = 2.9 // half widths and wall lines
const front = (x, y) => ({rotY: 0, move: [x, y, FZ]}), back = (x, y) => ({rotY: Math.PI, move: [x, y, -FZ]})
const left = (z, y) => ({rotY: -Math.PI / 2, move: [-SX, y, z]}), right = (z, y) => ({rotY: Math.PI / 2, move: [SX, y, z]})

// ---- walls and what goes in them ----
for (const [st, y] of [[0, 0], [1, S]]) {
    // front: ground floor a door and a window with shutters and an awning; upper floor a door to the balcony and a window
    await place('wall-panel-door', `front-${st}-a`, front(-1, y)); await place('door', `front-${st}-door`, front(-1, y))
    await place('wall-panel-window', `front-${st}-b`, front(1, y)); await place('window', `front-${st}-window`, front(1, y))
    await place('shutter', `front-${st}-shutter`, front(1, y))
    // back: two windows a storey
    for (const [k, x] of [[0, -1], [1, 1]]) { await place('wall-panel-window', `back-${st}-${k}`, back(x, y)); await place('window', `back-${st}-win${k}`, back(x, y)) }
    // sides: three panels a storey; a window in the middle of the right side
    for (const [k, z] of [[0, -2], [1, 0], [2, 2]]) {
        await place('wall-panel', `left-${st}-${k}`, left(z, y))
        if (k === 1) { await place('wall-panel-window', `right-${st}-${k}`, right(z, y)); await place('window', `right-${st}-win`, right(z, y)) }
        else await place('wall-panel', `right-${st}-${k}`, right(z, y))
    }
}
await place('awning', 'awning', front(1, 0))
await place('balcony', 'balcony', front(-1, S))
// gable walls on the side walls
await place('gable-wall', 'gable-left', left(0, 2 * S)); await place('gable-wall', 'gable-right', right(0, 2 * S))

// ---- floors (not kit pieces: the slabs between the walls), with the stair opening ----
const st = stairsGeometry(), sx = -W2 + (st.CLEAR / 2 + 38 * MM) // the stairs against the left wall's inside face
const stairZ = -(HOUSE_D / 2 - T) + 1.0 - (st.zT - st.RISER_T) // its top end 1 m from the back wall
const openA = stairZ + st.zT - st.RISER_T, openB = stairZ + st.nosing(4).z + 0.05 // the opening: from behind the top riser board over tread 5
const slab = (name, y0, y1, hole) => {
    cmds.push({op: 'primitive', type: 'cube', name, width: 2 * W2, height: y1 - y0, depth: HOUSE_D - 2 * T, position: [0, (y0 + y1) / 2, 0]})
    if (hole) {
        cmds.push({op: 'primitive', type: 'cube', name: `${name}-hole`, width: st.CLEAR + 2 * 38 * MM, height: 1, depth: hole[1] - hole[0], position: [sx, (y0 + y1) / 2, (hole[0] + hole[1]) / 2]})
        cmds.push({op: 'boolean', object: name, with: `${name}-hole`, operation: 'DIFFERENCE'})
    }
    cmds.push({op: 'material', object: name, color: '#9c8f7c', roughness: 0.8})
    pieces.push({name, id: 'floor', objects: [name], closed: [name]})
}
slab('floor-1', S - 0.2, S, [openA, openB]); slab('ceiling', 2 * S - 0.2, 2 * S)
await place('stairs', 'stairs', {move: [sx, 0, stairZ]})
// the upper floor's guard along the opening's open side (2 m of railing, turned to run along z)
await place('railing', 'guard', {rotY: -Math.PI / 2, move: [sx + st.CLEAR / 2 + 38 * MM + 30 * MM, S, openB - 1.0]})

// ---- roof, gutters, downspout, chimney, ladder ----
for (const x of [-1, 1]) await place('roof', `roof-${x}`, {move: [x, 2 * S, 0]})
await place('roof-end', 'roof-end-r', {move: [W2 + 0.25 + 12.5 * MM, 2 * S, 0]})
await place('roof-end', 'roof-end-l', {rotY: Math.PI, move: [-W2 - 0.25 - 12.5 * MM, 2 * S, 0]})
const yG = 2 * S + underside(HOUSE_D / 2 + EAVES) + 30 * MM * Math.hypot(1, PITCH) * 0.5 - 5 * MM - 89 * MM // the gutter's top 5 mm under the fascia's
const zF = HOUSE_D / 2 + EAVES + 25 * MM
for (const x of [-1, 1]) { await place('gutter', `gutter-f${x}`, {move: [x, yG, zF]}); await place('gutter', `gutter-b${x}`, {rotY: Math.PI, move: [x, yG, -zF]}) }
await place('downspout', 'downspout', {...back(1.8, 0), params: {top: yG, out: zF + 63.5 * MM - HOUSE_D / 2}})
const chimneyH = 2.4
await place('chimney', 'chimney', {move: [1.0, 2 * S, -1.0], params: {height: chimneyH}})
await place('ladder', 'ladder', {rotY: Math.PI / 2, move: [SX + T / 2 + (7 * IN + 64 * MM) / 2, 0, -2.0], params: {height: 2 * S}})

// ---- pass 1: which pieces' boxes overlap ----
const run = (list, file) => {
    fs.writeFileSync(file, JSON.stringify(list))
    let raw
    try { raw = execFileSync('node', [cli, 'run', file], {cwd: root, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore']}).toString() } catch (e) { raw = e.stdout?.toString() ?? '' }
    return JSON.parse(raw.trim().split('\n').pop())
}
const r1 = run([...cmds, {op: 'measure', mode: 'overlaps', tolerance: 0.05 * MM}, {op: 'measure', mode: 'bounds'}], path.join(out, 'pass1.json'))
const failed1 = r1.results.filter(r => r.ok === false)
const ov = r1.results.filter(r => r.op === 'measure')[0].data
const overlaps = ov.overlaps ?? ov
const bounds = Object.fromEntries(r1.results.filter(r => r.op === 'measure')[1].data.map(x => [x.name, x]))
const pieceOf = n => n.split('/')[0]
const closed = new Set(pieces.flatMap(p => p.closed))
const BY_DESIGN = [['chimney', 'roof-'], ['chimney', 'ceiling']] // the stack goes through the ceiling and the roof
const byDesign = (a, b) => BY_DESIGN.some(([x, y]) => (pieceOf(a).startsWith(x) && pieceOf(b).startsWith(y)) || (pieceOf(b).startsWith(x) && pieceOf(a).startsWith(y)))
const pairs = overlaps.map(o => [o.a ?? o.objects?.[0], o.b ?? o.objects?.[1]]).filter(([a, b]) => pieceOf(a) !== pieceOf(b) && closed.has(a) && closed.has(b) && !byDesign(a, b))

// ---- pass 2: real intersections for those pairs, headroom probes ----
const extra = []
pairs.forEach(([a, b], k) => extra.push({op: 'duplicate', object: a, name: `__x${k}`}, {op: 'boolean', object: `__x${k}`, with: b, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__x${k}`}, {op: 'delete', object: `__x${k}`}))
const probes = []
for (let k = 1; k < st.N; k++) {
    const n = st.nosing(k), y = n.y, z = stairZ + n.z
    const name = `__head${k}`
    extra.push({op: 'primitive', type: 'cube', name, width: 0.6, height: 80 * IN - 1 * MM, depth: 10 * MM, position: [sx, y + (80 * IN) / 2, z - 5 * MM]},
        {op: 'duplicate', object: 'floor-1', name: `${name}-f`}, {op: 'boolean', object: `${name}-f`, with: name, operation: 'INTERSECT'}, {op: 'measure', mode: 'topology', object: `${name}-f`}, {op: 'delete', object: `${name}-f`})
    probes.push(k)
}
const r2 = run([...cmds, ...extra, {op: 'export', path: path.join(out, 'kit-house.glb'), viewerConfig: false, uuids: false}], path.join(out, 'pass2.json'))
const m2 = r2.results.filter(r => r.op === 'measure').map(x => x.data)
const thick = t => t ? Math.min(...(t.bounds?.size ?? [0]), t.area > 0 ? 2 * t.volume / t.area : 0) : 0
const clashes = pairs.map((p, k) => [p, m2[k]?.[0]]).filter(([, t]) => (t?.volume ?? 0) > 1e-9 && thick(t) >= 0.01 * MM)
const heads = probes.map((k, i) => [k, m2[pairs.length + i]?.[0]]).filter(([, t]) => (t?.volume ?? 0) > 1e-9)

// chimney height (R1003.9): its top over the roof where it comes through, and over the ridge (within 10 ft)
const crown = Object.entries(bounds).filter(([n]) => n.startsWith('chimney/')).reduce((m, [, x]) => Math.max(m, x.max[1]), 0)
const ch = bounds['chimney/stack'], zHigh = Math.max(ch.min[2], ch.max[2]) // the stack's side nearest the ridge (z = 0)
const roofTop = z => 2 * S + underside(z) + 30 * MM * Math.hypot(1, PITCH) + 6 * MM
const penetration = roofTop(Math.min(Math.abs(ch.min[2]), Math.abs(ch.max[2])))
const ridge = roofTop(0) + 25 * MM
void zHigh

const rows = []
const row = (name, got, want, ok) => rows.push(`| ${name} | ${got} | ${want} | ${ok ? 'PASS' : '**FAIL**'} |`)
row('commands run without error', `${r1.results.length - failed1.length}/${r1.results.length}`, 'all', failed1.length === 0)
for (const f of failed1.slice(0, 5)) rows.push(`|  - ${f.op}: ${(f.error ?? '').toString().slice(0, 140)} | | | |`)
row(`pieces placed`, `${pieces.length}`, '', true)
row(`pairs of pieces whose boxes overlap, intersected for real`, `${pairs.length}`, '', true)
row('no two pieces share volume (they only touch)', `${clashes.length} clash`, '0', clashes.length === 0)
for (const [[a, b], t] of clashes.slice(0, 20)) rows.push(`|  - ${a} x ${b}: ${(t.volume * 1e9).toFixed(0)} mm³, ${(thick(t) * 1000).toFixed(2)} mm thick | | | |`)
row('stair headroom: 6 ft 8 in clear over every nosing (IRC R311.7.2)', heads.length ? `blocked over ${heads.map(([k]) => k).join(', ')}` : `clear over ${probes.length}`, 'all clear', heads.length === 0)
row('chimney: 3 ft over its roof penetration (R1003.9)', `${((crown - penetration) * 1000).toFixed(0)} mm`, `>= ${(3 * 12 * IN * 1000).toFixed(0)}`, crown - penetration >= 36 * IN)
row('chimney: 2 ft over the ridge, which is within 10 ft (R1003.9)', `${((crown - ridge) * 1000).toFixed(0)} mm`, `>= ${(24 * IN * 1000).toFixed(0)}`, crown - ridge >= 24 * IN)
const all = rows.every(r => !r.includes('**FAIL**'))
const report = ['# Kit house: checks', '', `${pieces.length} pieces, LOD 0. GLB: ${path.relative(root, path.join(out, 'kit-house.glb'))}`, '', '| Check | Got | Want | Result |', '| --- | --- | --- | --- |', ...rows, '', `**${all ? 'ALL PASS' : 'FAILURES'}**`]
fs.writeFileSync(path.join(out, 'check-report.md'), report.join('\n'))
console.log(report.join('\n'))
