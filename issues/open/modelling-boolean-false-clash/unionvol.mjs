// node unionvol.mjs <cmds.json> <motion tag> '<json list of parts>': each part's volume, their sum and their union's volume
import fs from 'node:fs'; import {execFileSync} from 'node:child_process'
const [f, tag, js] = process.argv.slice(2), S = JSON.parse(js)
const cmds = JSON.parse(fs.readFileSync(f)), mi = tag.split('-')[0]
const u = cmds.findIndex(c => c.op === 'boolean' && c.operation === 'UNION' && typeof c.object === 'string' && c.object.startsWith(mi + '-'))
const list = cmds.slice(0, u)
S.forEach((m, j) => list.push({op: 'measure', mode: 'topology', object: m}))
S.forEach((m, j) => list.push({op: 'duplicate', object: m, name: `__u${j}`}))
list.push({op: 'boolean', object: '__u0', with: S.slice(1).map((_, j) => `__u${j + 1}`), operation: 'UNION'}, {op: 'measure', mode: 'topology', object: '__u0'})
const r = JSON.parse(execFileSync('node', ['plugins/modelling-cli/dist/cli.mjs', 'run', '-'], {input: JSON.stringify(list), maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'ignore']}).toString().trim().split('\n').pop())
const ms = r.results.filter(x => x.op === 'measure').slice(-(S.length + 1)).map(m => m.data[0])
let sum = 0; ms.slice(0, -1).forEach((d, j) => { sum += d.volume; console.log(S[j], d.volume, d.closed, d.consistentWinding) })
console.log('sum', sum.toFixed(6), 'union', ms.at(-1).volume, ms.at(-1).closed, 'components', ms.at(-1).components)
