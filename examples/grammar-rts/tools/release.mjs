// Releases a version of the game: a copy of its own at files.threepipe.org/p/gablecrown/v/<version>/, never changed again,
// and that address to the Teeny App Store. Build and test first (npm run build:generators, build-examples, the tests).
//   node examples/grammar-rts/tools/release.mjs 0.2.0 --notes "What changed" [--dry]
// It needs the cloud key (npm run cloud:upload), the store's command line signed in (~/.teeny-app-store) and a commit.
import {execFileSync} from 'node:child_process'
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs'
import {homedir, tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {parseArgs} from 'node:util'

const {values: opt, positionals: [version]} = parseArgs({allowPositionals: true, options: {notes: {type: 'string'}, dry: {type: 'boolean'}}})
if (!/^\d+\.\d+\.\d+$/.test(version ?? '') || !opt.notes) throw new Error('usage: release.mjs <x.y.z> --notes "What changed" [--dry]')
const root = resolve(import.meta.dirname, '../../..'), path = `p/gablecrown/v/${version}/`, url = 'https://files.threepipe.org/' + path
const git = (...a) => execFileSync('git', ['-c', 'safe.directory=*', ...a], {cwd: root, encoding: 'utf8'}).trim()
const store = (...a) => execFileSync('node', [join(homedir(), '.teeny-app-store/store.mjs'), ...a], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})
if (git('status', '--porcelain', '--', 'examples/grammar-rts', 'generators')) throw new Error('commit first: a version is a commit')

// a version stays as it is (the query: an address that is not there yet is not to be remembered as missing)
if ((await fetch(url + `index.html?${Date.now()}`)).ok) throw new Error(`${version} is out already: ${url}`)

// ── what the game loads, as it is in the repo
const out = join(tmpdir(), 'gablecrown', version)
rmSync(out, {recursive: true, force: true})
const game = join(root, 'examples/grammar-rts'), skip = /(^|\/)(tools|cloud)(\/|$)|\.(md|map)$/
const copy = (from, to, not = /\.map$/) => cpSync(from, to, {recursive: true, dereference: true, filter: f => !not.test(f.slice(from.length + 1))})
mkdirSync(out, {recursive: true})
copy(game, join(out, 'examples/grammar-rts'), skip)
copy(join(root, 'generators/dist'), join(out, 'generators/dist'))
copy(join(root, 'dist'), join(out, 'dist'))
// (the plugins its import maps name)
const maps = ['index.html', 'board/index.html', 'review/index.html'].map(f => readFileSync(join(game, f), 'utf8')).join('')
for (const p of new Set([...maps.matchAll(/plugins\/([\w-]+)\/dist/g)].map(m => m[1]))) copy(join(root, 'plugins', p, 'dist'), join(out, 'plugins', p, 'dist'))
// short addresses: the game at the version's own, its asset browser at board/
const to = (where, dir) => { mkdirSync(join(out, dir), {recursive: true}); writeFileSync(join(out, dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Gablecrown</title><script>location.replace(new URL(${JSON.stringify(where)}, location.href).href + location.search + location.hash)</script>\n`) }
to('examples/grammar-rts/index.html', '.')
to('../examples/grammar-rts/board/index.html', 'board')

// ── no keys in it
const files = readdirSync(out, {recursive: true}).map(f => join(out, f)).filter(f => statSync(f).isFile())
const keys = ['gablecrown-board.key', 'threepipe-cloud/.env', 'teeny-app-store/.env', 'teenyapp/gablecrown.json'].map(f => join(homedir(), '.config', f)).filter(existsSync)
    .flatMap(f => readFileSync(f, 'utf8').match(/[A-Za-z0-9_-]{24,}/g) ?? []).filter(k => /\d/.test(k) && !/^[0-9a-f-]{36}$/.test(k))
for (const f of files) { const s = readFileSync(f, 'latin1'); for (const k of keys) if (s.includes(k)) throw new Error('a key is in ' + f) }
console.log(`${files.length} files, ${Math.round(files.reduce((s, f) => s + statSync(f).size, 0) / 1e6)} MB, no keys → ${url}`)
if (opt.dry) process.exit()

execFileSync('npm', ['run', '-s', 'cloud:upload', '--', out + '/', path], {cwd: root, stdio: ['ignore', 'ignore', 'inherit']})
for (const f of ['', 'board/', 'examples/grammar-rts/index.html', 'generators/dist/grammar-parts.json']) if (!(await fetch(url + f)).ok) throw new Error('not there: ' + url + f)
console.log(store('submit', url, '--app', 'gablecrown', '--name', 'Gablecrown', '--version', version, '--notes', opt.notes, '--source', git('rev-parse', 'HEAD')))
store('app', 'gablecrown', '--link', `Asset browser=${url}board/`)
