// Writes the golden inputs (inputs.json, prefixes.json next to this file): every string literal of symbios-shape's
// sources, tests, benches and examples, the hand-written edge cases of edge-cases.json, the DoS-cap cases below, and
// every prefix of the long rules of edge-cases.json's `prefix_sources`.
// Usage: node make-inputs.mjs <path of the symbios-shape 0.5.0 checkout>
import {readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

const here = import.meta.dirname
const repo = process.argv[2]
if (!repo) throw new Error('usage: node make-inputs.mjs <symbios-shape checkout>')

/** The string literals of Rust source (normal and raw strings; comments and char literals skipped) */
function literals(src) {
    const out = []
    let i = 0
    while (i < src.length) {
        if (src.startsWith('//', i)) {
            const j = src.indexOf('\n', i)
            i = j < 0 ? src.length : j
            continue
        }
        if (src.startsWith('/*', i)) {
            const j = src.indexOf('*/', i + 2)
            i = j < 0 ? src.length : j + 2
            continue
        }
        const raw = /^r(#*)"/.exec(src.slice(i, i + 10))
        if (raw && (i === 0 || !/[A-Za-z0-9_]/.test(src[i - 1]))) {
            const close = '"' + raw[1]
            const start = i + raw[0].length
            const end = src.indexOf(close, start)
            out.push(src.slice(start, end))
            i = end + close.length
            continue
        }
        if (src[i] === '\'') {
            const m = /^'(\\.|[^\\'])'/.exec(src.slice(i, i + 4))
            i += m ? m[0].length : 1
            continue
        }
        if (src[i] === '"') {
            let j = i + 1, buf = ''
            while (src[j] !== '"') {
                if (src[j] !== '\\') {
                    buf += src[j++]
                    continue
                }
                const e = src[j + 1]
                const simple = {n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', '"': '"', '\'': '\''}
                if (e in simple) {
                    buf += simple[e]
                    j += 2
                } else if (e === '\n') {
                    j += 2
                    while (' \t\n\r'.includes(src[j])) j++
                } else if (e === 'u') {
                    const k = src.indexOf('}', j)
                    buf += String.fromCodePoint(parseInt(src.slice(j + 3, k), 16))
                    j = k + 1
                } else if (e === 'x') {
                    buf += String.fromCharCode(parseInt(src.slice(j + 2, j + 4), 16))
                    j += 4
                } else {
                    buf += e
                    j += 2
                }
            }
            out.push(buf)
            i = j + 1
            continue
        }
        i++
    }
    return out
}

const files = []
for (const dir of ['src', 'tests', 'benches', 'examples']) {
    for (const name of readdirSync(join(repo, dir)).filter(n => n.endsWith('.rs')).sort()) files.push(join(repo, dir, name))
}
const corpus = []
const seenCorpus = new Set()
for (const f of files) {
    for (const s of literals(readFileSync(f, 'utf8'))) {
        if (!seenCorpus.has(s) && [...s].length < 2000) {
            seenCorpus.add(s)
            corpus.push(s)
        }
    }
}

const range = n => Array.from({length: n}, (_, i) => i)
const join3 = (n, f, sep) => range(n).map(f).join(sep)
const caps = [
    'R --> ' + join3(64, i => `1% I(M${i})`, ' | '),
    'R --> ' + join3(65, i => `1% I(M${i})`, ' | '),
    Array(1024).fill('Taper(0)').join(' '),
    Array(1025).fill('Taper(0)').join(' '),
    'Split(X) { ' + join3(256, i => `1: A${i}`, ' | ') + ' }',
    'Split(X) { ' + join3(257, i => `1: A${i}`, ' | ') + ' }',
    'Split(X) { { ' + join3(256, i => `1: A${i}`, ' | ') + ' }* }',
    'Split(X) { { ' + join3(257, i => `1: A${i}`, ' | ') + ' }* }',
    'SplitArea(X) { ' + join3(257, i => `1: A${i}`, ' | ') + ' }',
    'Fit(X) { ' + join3(257, i => `1: A${i}`, ' | ') + ' }',
    'Fit(X) { ' + join3(256, i => `1: A${i}`, ' | ') + ' }',
    'Comp(Faces) { ' + join3(32, i => `Top: A${i}`, ' | ') + ' }',
    'Comp(Faces) { ' + join3(33, i => `Top: A${i}`, ' | ') + ' }',
    'Comp(Edges) { ' + join3(33, i => `Top: A${i}`, ' | ') + ' }',
    'Offset(1) { ' + join3(33, i => `Inside: A${i}`, ' | ') + ' }',
    'Roof(Gable, 30) { ' + join3(33, i => `Slope: A${i}`, ' | ') + ' }',
    'Attach(Up) { ' + join3(33, i => `Surface: A${i}`, ' | ') + ' }',
    'ShapeL(1, 2) { ' + join3(33, i => `Shape: A${i}`, ' | ') + ' }',
    'Pick(k) { ' + join3(64, i => `1% A${i}`, ' | ') + ' }',
    'Pick(k) { ' + join3(65, i => `1% A${i}`, ' | ') + ' }',
    'Repeat(X, [' + Array(256).fill('1').join(', ') + ']) { W }',
    'Repeat(X, [' + Array(257).fill('1').join(', ') + ']) { W }',
    'Polygon(' + join3(256, i => `(${i}, 0)`, ', ') + ')',
    'Polygon(' + join3(257, i => `(${i}, 0)`, ', ') + ')',
    'F(' + Array(16).fill('1').join(', ') + ')',
    'F(' + Array(17).fill('1').join(', ') + ')',
    'a'.repeat(64), 'a'.repeat(65), `I(${'a'.repeat(64)})`, `I(${'a'.repeat(65)})`, `I("${'a'.repeat(64)}")`, `I("${'a'.repeat(65)}")`,
    'é'.repeat(32), 'é'.repeat(33), `I("${'é'.repeat(64)}")`, `I("${'é'.repeat(65)}")`,
    Array(256).fill('1').join(' + '), Array(257).fill('1').join(' + '), Array(400).fill('1').join(' + '),
    '('.repeat(63) + '1' + ')'.repeat(63), '('.repeat(64) + '1' + ')'.repeat(64), '('.repeat(65) + '1' + ')'.repeat(65),
    '('.repeat(200) + '1' + ')'.repeat(200),
    '-'.repeat(64) + '1', '-'.repeat(65) + '1', '!'.repeat(64) + '1', '!'.repeat(65) + '1',
    'floor('.repeat(64) + '1' + ')'.repeat(64), 'floor('.repeat(65) + '1' + ')'.repeat(65),
    'Extrude(' + Array(300).fill('1').join(' + ') + ')',
    'F(' + Array(300).fill('1').join(' + ') + ')',
    'R --> when(' + Array(300).fill('1').join(' + ') + '): A',
    'attr X = ' + Array(300).fill('1').join(' + '),
]

const {edge_cases: edgeCases, prefix_sources: prefixSources} = JSON.parse(readFileSync(join(here, 'edge-cases.json'), 'utf8'))
const inputs = []
const seen = new Set()
for (const s of [...corpus, ...edgeCases, ...caps]) {
    if (!seen.has(s)) {
        seen.add(s)
        inputs.push(s)
    }
}
const prefixes = []
for (const s of prefixSources) {
    for (let i = 0; i < s.length; i++) {
        const p = s.slice(0, i)
        if (!seen.has(p)) {
            seen.add(p)
            prefixes.push(p)
        }
    }
}
writeFileSync(join(here, 'inputs.json'), JSON.stringify(inputs))
writeFileSync(join(here, 'prefixes.json'), JSON.stringify(prefixes))
console.log(inputs.length, 'inputs', prefixes.length, 'prefixes')
