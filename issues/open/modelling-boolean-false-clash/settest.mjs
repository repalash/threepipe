// node ddmin.mjs <cmds.json> <motion tag>: the smallest set of union members that gives the false hit (ddmin, batched)
import fs from 'node:fs'; import {execFileSync} from 'node:child_process'
const [f, tag] = process.argv.slice(2)
const cmds = JSON.parse(fs.readFileSync(f))
const mi = tag.split('-')[0]
const u = cmds.findIndex(c => c.op === 'boolean' && c.operation === 'UNION' && typeof c.object === 'string' && c.object.startsWith(mi + '-'))
const members = [cmds[u].object, ...cmds[u].with]
const dup = cmds.findIndex((c, i) => i > u && c.op === 'duplicate' && c.name === tag), k = cmds.findIndex(c => c.op === 'boolean' && c.object === tag && c.operation === 'INTERSECT')
const base = [...cmds.slice(0, u), ...cmds.slice(dup, k)]
const testMany = sets => {
    const list = [...base]
    sets.forEach((s, i) => { s.forEach((m, j) => list.push({op: 'duplicate', object: m, name: `__t${i}_${j}`})); if (s.length > 1) list.push({op: 'boolean', object: `__t${i}_0`, with: s.slice(1).map((_, j) => `__t${i}_${j + 1}`), operation: 'UNION'}); list.push({op: 'boolean', object: `__t${i}_0`, with: tag, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__t${i}_0`}, {op: 'delete', object: `__t${i}_0`}) })
    const r = JSON.parse(execFileSync('node', ['plugins/modelling-cli/dist/cli.mjs', 'run', '-'], {input: JSON.stringify(list), maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'ignore']}).toString().trim().split('\n').pop())
    const ms = r.results.filter(x => x.op === 'measure').slice(-sets.length)
    console.log(JSON.stringify(ms.map(m => m.data)).slice(0, 1500)); return ms.map(m => (m.data?.[0]?.volume ?? 0) > 1e-9)
}
const S = JSON.parse(process.argv[4]); console.log(testMany(S).join(" ")); process.exit(0)
let set = members, n = 2
console.log('start', testMany([set]))
while (set.length >= 2) {
    const size = Math.ceil(set.length / n), chunks = []; for (let i = 0; i < set.length; i += size) chunks.push(set.slice(i, i + size))
    const comps = chunks.map((_, i) => chunks.filter((__, j) => j !== i).flat())
    const res = testMany(comps)
    const i = res.indexOf(true)
    if (i >= 0) { set = comps[i]; n = Math.max(n - 1, 2); console.log('reduced to', set.length) }
    else if (n < set.length) n = Math.min(set.length, 2 * n)
    else break
}
console.log(JSON.stringify(set))
