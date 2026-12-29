// Releases a version of the game: a copy of its own at files.threepipe.org/p/gablecrown/v/<version>/, never changed again,
// and that address to the Teeny App Store. Build and test first (npm run build:generators, build-examples, the tests).
//   node examples/grammar-rts/tools/release.mjs 0.2.0 [--dry]              the copy, published
//   (then play it at its address: live.mjs)
//   node examples/grammar-rts/tools/release.mjs 0.2.0 --submit "What changed"   that address, to the store's public stage (Everytown)
// It needs the cloud key (npm run cloud:upload), the store's command line signed in (~/.teeny-app-store) and a commit.
import {execFileSync} from 'node:child_process'
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs'
import {homedir, tmpdir} from 'node:os'
import {dirname, join, relative, resolve} from 'node:path'
import {parseArgs} from 'node:util'

const {values: opt, positionals: [version]} = parseArgs({allowPositionals: true, options: {submit: {type: 'string'}, dry: {type: 'boolean'}}})
if (!/^\d+\.\d+\.\d+$/.test(version ?? '') ) throw new Error('usage: release.mjs <x.y.z> [--dry | --submit "What changed"]')
const root = resolve(import.meta.dirname, '../../..'), path = `p/gablecrown/v/${version}/`, url = 'https://files.threepipe.org/' + path
const git = (...a) => execFileSync('git', ['-c', 'safe.directory=*', ...a], {cwd: root, encoding: 'utf8'}).trim()
const store = (...a) => execFileSync('node', [join(homedir(), '.teeny-app-store/store.mjs'), ...a], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})
if (git('status', '--porcelain', '--', 'examples/grammar-rts', 'generators')) throw new Error('commit first: a version is a commit')

if (opt.submit) {
    if (!existsSync(join(tmpdir(), 'gablecrown', version, '.checked'))) throw new Error('play it first: node examples/grammar-rts/tools/live.mjs ' + version)
    console.log(store('submit', url + 'examples/grammar-rts/items/index.html?play=1', '--app', 'everytown', '--name', 'Everytown', '--version', version, '--notes', opt.submit, '--source', git('rev-parse', 'HEAD')))
    // (always to everyone at once. Gablecrown is left as it is: no more releases of it from here)
    console.log(store('move', 'everytown', '--to', 'public'))
    process.exit()
}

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
// (and whatever else of the repo its modules import: the drawing tools of another example)
const listed = () => readdirSync(join(out, 'examples'), {recursive: true}).map(f => join(out, 'examples', f)).filter(f => f.endsWith('.js'))
for (let todo = listed(); todo.length;) {
    const more = []
    for (const f of todo) for (const [, to] of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const file = resolve(dirname(f), to), at = relative(out, file)
        if (at.startsWith('..')) throw new Error(`${f} imports ${to}: outside of the copy`)
        if (existsSync(file)) continue
        if (!existsSync(join(root, at))) throw new Error(`${relative(out, f)} imports ${to}: no such file`)
        mkdirSync(dirname(file), {recursive: true})
        cpSync(join(root, at), file)
        console.log('with', at)
        if (file.endsWith('.js')) more.push(file)
    }
    todo = more
}
// (the libraries a page's import map names: inside the copy; on a local server a path too high up still finds them)
for (const f of readdirSync(join(out, 'examples'), {recursive: true}).filter(x => x.endsWith('.html'))) {
    const page = join(out, 'examples', f), map = /<script type="importmap">([^]*?)<\/script>/.exec(readFileSync(page, 'utf8'))?.[1]
    for (const to of Object.values(map ? JSON.parse(map).imports : {})) {
        const file = resolve(dirname(page), to)
        if (to.startsWith('.') && (relative(out, file).startsWith('..') || !existsSync(file))) throw new Error(`${f}: its import map's ${to} is not in the copy`)
    }
}
// (the new game's page names all its scripts at once: found one in another, ten deep, they took 40 s on a slow line)
{
    const page = join(out, 'examples/grammar-rts/items/index.html'), text = readFileSync(page, 'utf8'), [head, map] = /<script type="importmap">([^]*?)<\/script>/.exec(text), names = JSON.parse(map).imports
    const seen = new Set(), add = file => {
        if (seen.has(file) || !existsSync(file)) return
        seen.add(file)
        // (what is imported as it starts; not what is asked for later)
        for (const [, to] of readFileSync(file, 'utf8').matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{][^'"()]*?from\s*)?['"]([^'"]+)['"]/g)) { const from = names[to] ? page : file, at = names[to] ?? to; if (at.startsWith('.')) add(resolve(dirname(from), at)) }
    }
    add(join(dirname(page), 'script.js'))
    if (seen.size < 60) throw new Error('only ' + seen.size + ' scripts found for the page of the items')
    writeFileSync(page, text.replace(head, head + [...seen].map(f => `\n    <link rel="modulepreload" href="./${relative(dirname(page), f)}">`).join('')))
    console.log(seen.size, 'scripts named in the head of items/index.html')
}
// short addresses: the game at the version's own, its asset browser at board/, the game begun again at field/, the table of its items at items/
const to = (where, dir) => { mkdirSync(join(out, dir), {recursive: true}); writeFileSync(join(out, dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Gablecrown</title><script>location.replace(new URL(${JSON.stringify(where)}, location.href).href + location.search + location.hash)</script>\n`) }
to('examples/grammar-rts/index.html', '.')
to('../examples/grammar-rts/board/index.html', 'board')
to('../examples/grammar-rts/field/index.html', 'field')
to('../examples/grammar-rts/items/index.html', 'items')
to('../examples/grammar-rts/ground/index.html', 'ground')

// ── no keys in it
const files = readdirSync(out, {recursive: true}).map(f => join(out, f)).filter(f => statSync(f).isFile())
const keys = ['gablecrown-board.key', 'threepipe-cloud/.env', 'teeny-app-store/.env', 'teenyapp/gablecrown.json'].map(f => join(homedir(), '.config', f)).filter(existsSync)
    .flatMap(f => readFileSync(f, 'utf8').match(/[A-Za-z0-9_-]{24,}/g) ?? []).filter(k => /\d/.test(k) && !/^[0-9a-f-]{36}$/.test(k))
for (const f of files) { const s = readFileSync(f, 'latin1'); for (const k of keys) if (s.includes(k)) throw new Error('a key is in ' + f) }
console.log(`${files.length} files, ${Math.round(files.reduce((s, f) => s + statSync(f).size, 0) / 1e6)} MB, no keys → ${url}`)
if (opt.dry) process.exit()

execFileSync('npm', ['run', '-s', 'cloud:upload', '--', out + '/', path], {cwd: root, stdio: ['ignore', 'ignore', 'inherit']})
for (const f of ['', 'board/', 'examples/grammar-rts/index.html', 'generators/dist/grammar-parts.json']) if (!(await fetch(url + f)).ok) throw new Error('not there: ' + url + f)
// the one address that is always the newest (tools/now): p/gablecrown/items/
const now = join(tmpdir(), 'gablecrown', 'now')
rmSync(now, {recursive: true, force: true})
cpSync(join(game, 'tools/now'), now, {recursive: true})
// (Everytown's own. latest.json is Gablecrown's: it stays at the version it is at, 0.3.63, whatever is released here)
writeFileSync(join(now, 'everytown.json'), JSON.stringify({version}))
execFileSync('npm', ['run', '-s', 'cloud:upload', '--', now + '/', 'p/gablecrown/items/'], {cwd: root, stdio: ['ignore', 'ignore', 'inherit']})
console.log(`published. Play it: node examples/grammar-rts/tools/live.mjs ${version}`)
