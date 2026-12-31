// A copy of this page and all it loads, by itself, at files.threepipe.org/p/<name>/ (npm run build:all, or build-examples, first):
//   node examples/grammar-sandbox/publish.mjs <name> [--dry]
import {execFileSync} from 'node:child_process'
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join, relative, resolve} from 'node:path'

const [name, dry] = process.argv.slice(2), root = resolve(import.meta.dirname, '../..'), out = join(tmpdir(), 'grammar-sandbox', name ?? '')
if (!/^[a-z0-9-]+$/.test(name ?? '')) throw new Error('usage: publish.mjs <name> [--dry]')
rmSync(out, {recursive: true, force: true})
const copy = (path, not) => { if (!existsSync(join(root, path))) throw new Error(path + ' is not there: build first'); mkdirSync(join(out, path), {recursive: true}); cpSync(join(root, path), join(out, path), {recursive: true, filter: f => !not.test(relative(join(root, path), f))}) }
copy('examples/grammar-sandbox', /\.(?:ts|mjs|md|map)$/)
copy('examples/grammar-rts', /^(?:tools|cloud|keyart|review|preview)(?:\/|$)|\.(?:ts|md|map)$/)
for (const p of ['dist', 'plugins/webgi-plugins/dist', 'generators/dist']) copy(p, /\.(?:map|d\.ts)$/)
// (what its modules import from elsewhere)
const all = () => readdirSync(join(out, 'examples'), {recursive: true}).map(f => join(out, 'examples', f)).filter(f => f.endsWith('.js'))
for (let todo = all(); todo.length;) {
    const more = []
    for (const f of todo) for (const [, to] of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const file = resolve(dirname(f), to), at = relative(out, file)
        if (at.startsWith('..')) throw new Error(`${f} imports ${to}: outside of the copy`)
        if (existsSync(file) || !existsSync(join(root, at))) continue
        mkdirSync(dirname(file), {recursive: true})
        cpSync(join(root, at), file)
        more.push(file)
    }
    todo = more
}
writeFileSync(join(out, 'index.html'), '<!doctype html><meta charset="utf-8"><title>Little folk</title><script>location.replace(new URL("examples/grammar-sandbox/index.html", location.href).href + location.search)</script>')
const files = readdirSync(out, {recursive: true}).map(f => join(out, f)).filter(f => statSync(f).isFile())
console.log(`${files.length} files, ${Math.round(files.reduce((s, f) => s + statSync(f).size, 0) / 1e6)} MB`)
if (!dry) { execFileSync('npm', ['run', '-s', 'cloud:upload', '--', out + '/', `p/${name}/`], {cwd: root, stdio: ['ignore', 'ignore', 'inherit']}); console.log(`https://files.threepipe.org/p/${name}/`) }
