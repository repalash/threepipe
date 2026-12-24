// Mutation testing of the interpreter against the Rust goldens: one mutant at a time, it changes a numeric literal
// (x → x·1.1, 0 → 1e-6, a power of ten below 1 → ten times it), a comparison (< ↔ <=, > ↔ >=), a min/max (one for
// the other) or a clamp bound (dropped to ∓Infinity) in the engine, runs the golden tests, and puts the file back
// byte for byte (from a copy in /tmp). A mutant the tests do not fail on survives.
// Usage, from the repository root: node tests/unit/grammar/golden/mutate.mjs [--list] [file.ts …] [--out results.json]
// [--retry earlier-results.json] (only the mutants that survived that run; the killed ones stay killed when cases
// are added)
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import ts from 'typescript'

const root = join(import.meta.dirname, '../../../..')
const dir = join(root, 'generators/src/lib/grammar')
const args = process.argv.slice(2)
const list = args.includes('--list')
const outAt = args.indexOf('--out')
const out = outAt >= 0 ? args[outAt + 1] : '/tmp/grammar-mutants.json'
const retryAt = args.indexOf('--retry')
const retry = retryAt >= 0 ? JSON.parse(readFileSync(args[retryAt + 1], 'utf8')).filter(r => r.result === 'survived') : undefined
const named = args.filter((a, i) => a.endsWith('.ts') && args[i - 1] !== '--out' && args[i - 1] !== '--retry')
const files = named.length ? named : ['interpreter.ts', 'roof.ts', 'comp.ts', 'work.ts', 'query.ts', 'math.ts']
const TEST = ['run', 'test:unit', '--', 'tests/unit/grammar/derive-golden.test.ts', 'tests/unit/grammar/obb-golden.test.ts']

/** The math.ts functions the interpreter's files call (the derive-relevant part of math.ts) */
function mathUsed() {
    const used = new Set()
    for (const f of ['interpreter.ts', 'roof.ts', 'comp.ts', 'work.ts', 'query.ts', 'scope.ts', 'model.ts']) {
        const src = readFileSync(join(dir, f), 'utf8')
        for (const m of src.matchAll(/\b(vec3\w*|quat\w*|mat3\w*|signumF64)\b/g)) used.add(m[1])
    }
    // and what those call, transitively
    const src = readFileSync(join(dir, 'math.ts'), 'utf8')
    for (let changed = true; changed;) {
        changed = false
        for (const m of src.matchAll(/export function (\w+)\([^]*?\n}\n/g)) {
            if (!used.has(m[1])) continue
            for (const c of m[0].matchAll(/\b(vec3\w*|quat\w*|mat3\w*|signumF64)\b/g)) if (!used.has(c[1])) used.add(c[1]), changed = true
        }
    }
    return used
}

function mutantsOf(file) {
    const text = readFileSync(join(dir, file), 'utf8')
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2021, true)
    const used = file === 'math.ts' ? mathUsed() : undefined
    const found = []
    const lineOf = pos => sf.getLineAndCharacterOfPosition(pos).line + 1
    const add = (start, end, replacement, kind) => found.push({file, line: lineOf(start), kind, start, end, from: text.slice(start, end), to: replacement})
    const visit = (node, fn) => {
        if (ts.isFunctionDeclaration(node) && node.name) fn = node.name.text
        if (used && fn && !used.has(fn)) return
        if (used && !fn && !ts.isSourceFile(node)) return // math.ts constants and the libm seam
        if (ts.isNumericLiteral(node) && !(ts.isElementAccessExpression(node.parent) && node.parent.argumentExpression === node)
            && !ts.isLiteralTypeNode(node.parent)) {
            const v = Number(node.text)
            let m
            if (v === 0) m = '1e-6'
            else if (v < 1 && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-12) m = String(v * 10)
            else m = String(v * 1.1)
            add(node.getStart(sf), node.end, m, 'literal')
        }
        if (ts.isBinaryExpression(node)) {
            const k = node.operatorToken.kind
            const swap = {[ts.SyntaxKind.LessThanToken]: '<=', [ts.SyntaxKind.LessThanEqualsToken]: '<',
                [ts.SyntaxKind.GreaterThanToken]: '>=', [ts.SyntaxKind.GreaterThanEqualsToken]: '>'}[k]
            if (swap) add(node.operatorToken.getStart(sf), node.operatorToken.end, swap, 'comparison')
        }
        if (ts.isCallExpression(node)) {
            const callee = node.expression.getText(sf)
            const other = {minF64: 'maxF64', maxF64: 'minF64', 'Math.min': 'Math.max', 'Math.max': 'Math.min'}[callee]
            if (other && !(fn === 'minF64' || fn === 'maxF64')) add(node.expression.getStart(sf), node.expression.end, other, 'min/max')
            if (callee === 'clampF64' && node.arguments.length === 3) {
                add(node.arguments[1].getStart(sf), node.arguments[1].end, '-Infinity', 'clamp bound')
                add(node.arguments[2].getStart(sf), node.arguments[2].end, 'Infinity', 'clamp bound')
            }
        }
        ts.forEachChild(node, c => visit(c, fn))
    }
    visit(sf, undefined)
    return found
}

function runTests() {
    return new Promise(resolve => {
        const child = spawn('npm', TEST, {cwd: root, detached: true, stdio: 'ignore'})
        const timer = setTimeout(() => {
            try {
                process.kill(-child.pid, 'SIGKILL')
            } catch {
                // gone
            }
            resolve('timeout')
        }, 90_000)
        child.on('exit', code => {
            clearTimeout(timer)
            resolve(code === 0 ? 'pass' : 'fail')
        })
    })
}

const sha = b => createHash('sha256').update(b).digest('hex')
const backup = '/tmp/grammar-mutate-originals'
mkdirSync(backup, {recursive: true})
const originals = {}
for (const f of files) {
    copyFileSync(join(dir, f), join(backup, f))
    originals[f] = readFileSync(join(backup, f))
}
function restore(f) {
    writeFileSync(join(dir, f), originals[f])
    if (sha(readFileSync(join(dir, f))) !== sha(originals[f])) throw new Error(`${f} not restored`)
}
const restoreAll = () => files.forEach(restore)
process.on('SIGINT', () => {
    restoreAll()
    process.exit(130)
})

const key = m => `${m.file}:${m.start}:${m.end}:${m.to}`
const retrying = retry && new Set(retry.map(key))
const mutants = files.flatMap(mutantsOf).filter(m => !retrying || retrying.has(key(m)))
if (retrying && mutants.length !== retrying.size) throw new Error('the engine changed since the earlier run: run all mutants again')
console.log(`${mutants.length} mutants`, Object.fromEntries(files.map(f => [f, mutants.filter(m => m.file === f).length])))
if (list) {
    for (const m of mutants) console.log(`${m.file}:${m.line} ${m.kind} ${m.from} → ${m.to}`)
    process.exit(0)
}
if (await runTests() !== 'pass') throw new Error('the golden tests fail before mutation')
const results = []
try {
    for (const [i, m] of mutants.entries()) {
        const src = originals[m.file].toString('utf8')
        writeFileSync(join(dir, m.file), src.slice(0, m.start) + m.to + src.slice(m.end))
        const r = await runTests()
        restore(m.file)
        results.push({...m, result: r === 'pass' ? 'survived' : 'killed', how: r})
        if (r === 'pass') console.log(`survived ${i + 1}/${mutants.length} ${m.file}:${m.line} ${m.kind} ${m.from} → ${m.to}`)
        if (i % 25 === 0) writeFileSync(out, JSON.stringify(results))
    }
} finally {
    restoreAll()
    writeFileSync(out, JSON.stringify(results))
}
const survived = results.filter(r => r.result === 'survived')
console.log(`${results.length} mutants, ${results.length - survived.length} killed, ${survived.length} survived`)
