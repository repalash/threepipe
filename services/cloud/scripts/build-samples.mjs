// Builds what the Worker serves from its static assets (wrangler.jsonc `assets`) into samples-lib/, from this checkout: Light
// Studio (apps/photo-studio) and the factory (apps/factory), their own builds, in samples-lib/studio/ and samples-lib/factory/, served by
// src/studio.ts, and the scripts of the /catalog page: threepipe, @threepipe/plugins-extra-importers and @threepipe/webgi-plugins built from the workspace with their
// own npm scripts, the material studio of the catalog's stills (examples/_render-model/studio.ts), and what the viewer
// loads at run time from the lockfile: the Draco, Basis and meshopt decoders (the `three` package) and three-mesh-bvh. The Worker serves them under
// /catalog/lib/ (src/catalogPage.ts), so the page runs only code deployed with the Worker, from the same commit: nothing from a
// CDN or an overwritable upload, on the origin that has the session cookie.
//
// Each file's name has a hash of its bytes (cached for a year); manifest.json has the page's import map, the integrity
// of each module and the commit. Needs the dependencies of the repository and of the studio: `npm ci` at the root and in
// apps/photo-studio first.
//   npm run build:samples                 build (deploy, deploy:ci and CI run it)
//   npm run build:samples -- --if-missing  only what samples-lib/ does not have (dev and the e2e test)
import {execFileSync} from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import path from 'node:path'

const cloud = path.resolve(import.meta.dirname, '..')
const root = path.resolve(cloud, '../..')
const out = path.join(cloud, 'samples-lib')
const BASE = '/catalog/lib/'

const app = path.join(root, 'apps/photo-studio')
/** Our apps: the folder in samples-lib/ that src/studio.ts serves, and where its source is */
const APPS = {studio: app, factory: path.join(root, 'apps/factory')}
const notBuilt = () => Object.keys(APPS).filter(name => !fs.existsSync(path.join(out, name, 'index.html')))
const missing = process.argv.includes('--if-missing')
if (missing && fs.existsSync(path.join(out, 'manifest.json')) && !notBuilt().length) process.exit(0)
const fail = msg => { console.error('build:samples: ' + msg); process.exit(1) }
if (!fs.existsSync(path.join(root, 'node_modules/.package-lock.json'))) fail('the repository\'s dependencies are not installed: run `npm ci` at the repository root first')
if (!fs.existsSync(path.join(app, 'node_modules/.package-lock.json'))) fail('the studio\'s dependencies are not installed: run `npm ci` in apps/photo-studio first')
const buildApps = names => {
    for (const name of names) {
        execFileSync('npm', ['run', 'build'], {cwd: APPS[name], stdio: 'inherit'})
        fs.cpSync(path.join(APPS[name], 'dist'), path.join(out, name), {recursive: true})
    }
}
if (missing && fs.existsSync(path.join(out, 'manifest.json'))) {
    buildApps(notBuilt())
    process.exit(0)
}
const studioSource = path.join(root, 'examples/_render-model/studio.ts')
if (!fs.existsSync(studioSource)) fail(`${path.relative(root, studioSource)} is missing (the material studio of the catalog's stills)`)

// the packages, with their own build scripts (NODE_ENV=production: minified where they minify, and no watch mode)
const npm = (...args) => execFileSync('npm', args, {cwd: root, stdio: 'inherit', env: {...process.env, NODE_ENV: 'production'}})
npm('run', 'build')
npm('run', 'build', '-w', '@threepipe/plugins-extra-importers', '-w', '@threepipe/webgi-plugins')
const moduleOf = dir => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, dir, 'package.json'), 'utf8'))
    const file = path.join(root, dir, pkg.module || pkg.main)
    if (!fs.existsSync(file)) fail(`${path.relative(root, file)} was not built`)
    return file
}

// the studio: TypeScript to JavaScript, its imports (threepipe, @threepipe/webgi-plugins) left to the import map
const ts = createRequire(path.join(root, 'package.json'))('typescript')
const studio = ts.transpileModule(fs.readFileSync(studioSource, 'utf8'), {
    fileName: 'studio.ts', compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext},
}).outputText

const three = path.join(root, 'node_modules/three/examples/jsm/libs')
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12)
const integrity = buf => 'sha384-' + crypto.createHash('sha384').update(buf).digest('base64')

fs.rmSync(out, {recursive: true, force: true})
fs.mkdirSync(out, {recursive: true})
const imports = {}, integrities = {}
/** A module of the import map, named by its hash */
function addModule(specifier, name, content) {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(content)
    const file = `${name}-${hash(buf)}.mjs`
    fs.writeFileSync(path.join(out, file), buf)
    imports[specifier] = BASE + file
    integrities[BASE + file] = integrity(buf)
}
/** A folder of files the viewer fetches by name (a decoder and its wasm), named by the hash of them all */
function addFolder(specifier, name, dir, files) {
    const bufs = files.map(f => fs.readFileSync(path.join(dir, f)))
    const folder = `${name}-${hash(Buffer.concat(bufs))}`
    fs.mkdirSync(path.join(out, folder))
    files.forEach((f, i) => fs.writeFileSync(path.join(out, folder, f), bufs[i]))
    imports[specifier] = BASE + folder + '/'
}
addModule('threepipe', 'threepipe', fs.readFileSync(moduleOf('.')))
addModule('@threepipe/plugins-extra-importers', 'plugins-extra-importers', fs.readFileSync(moduleOf('plugins/extra-importers')))
addModule('@threepipe/webgi-plugins', 'webgi-plugins', fs.readFileSync(moduleOf('plugins/webgi-plugins')))
addModule('material-studio', 'material-studio', studio)
addModule('@samples/meshopt-decoder', 'meshopt-decoder', fs.readFileSync(path.join(three, 'meshopt_decoder.module.js')))
// three-mesh-bvh (the lockfile's), which TransmissionPlugin imports (`import('three-mesh-bvh')`, the studio's effects) for
// traced glass: its `three` imports become threepipe's, which re-exports three (as its plugins' builds rely on)
const bvh = fs.readFileSync(path.join(root, 'node_modules/three-mesh-bvh/build/index.module.js'), 'utf8')
if (!/from\s*['"]three['"]/.test(bvh)) fail('three-mesh-bvh: no imports from three to point at threepipe (its build changed?)')
addModule('three-mesh-bvh', 'three-mesh-bvh', bvh.replace(/from\s*(['"])three\1/g, 'from \'threepipe\''))
// fetched by DRACOLoader2 and KTX2Loader from a folder (src/page/catalog.client.js sets their paths from the import map)
addFolder('@samples/draco/', 'draco', path.join(three, 'draco'), ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js'])
addFolder('@samples/basis/', 'basis', path.join(three, 'basis'), ['basis_transcoder.js', 'basis_transcoder.wasm'])

buildApps(Object.keys(APPS))

const git = (...args) => { try { return execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim() } catch { return '' } }
const manifest = {commit: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain', '--untracked-files=no'), importmap: {imports, integrity: integrities}}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
const size = fs.readdirSync(out, {recursive: true}).map(f => fs.statSync(path.join(out, f))).filter(s => s.isFile()).reduce((n, s) => n + s.size, 0)
console.log(`build:samples: ${Object.keys(imports).length} entries, ${(size / 1e6).toFixed(1)} MB in ${path.relative(root, out)} (commit ${manifest.commit.slice(0, 9)}${manifest.dirty ? ', with changes' : ''})`)
