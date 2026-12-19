// Type-checks the published declarations the way a consumer project sees them.
//
// Packs threepipe and @threepipe/plugin-tweakpane as the publish workflow does (clean-package + npm pack),
// installs both tarballs into a temporary project, and runs tsc on tests/consumer-types/consumer.ts
// under each TypeScript version and tsconfig setup in CASES.
//
// A case fails on any diagnostic in the consumer file or in the threepipe / @threepipe declarations.
// With skipLibCheck: false, diagnostics in other packages (@types/three, @webgpu/types, ...) are
// counted and printed but do not fail the case: threepipe does not emit them.
//
// Plugin entries for plain three.js projects (THREE_ONLY, e.g. @threepipe/plugin-blend-importer/three) are also
// checked without threepipe: no threepipe import in the declarations they reach, and a project with only `three`
// and `@types/three` compiles. They run when the plugin is built.
//
// Build first: `npm run build` and `npm run build` in plugins/tweakpane.
// Usage: npm run test:types [-- --keep]    (--keep leaves the temporary project on disk)
// Env:   TS_VERSIONS=5.0.4,7.0.2 to override the TypeScript versions.

import {execFileSync, execSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const plugin = path.join(root, 'plugins/tweakpane')
const keep = process.argv.includes('--keep')
const rootPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const pluginPkg = JSON.parse(fs.readFileSync(path.join(plugin, 'package.json'), 'utf8'))

// Oldest supported and the two current majors (the declarations are written with 7).
const tsVersions = process.env.TS_VERSIONS?.split(',') ?? ['5.0.4', '6.0.3', '7.0.2']
const major = v => parseFloat(v)

const SETUPS = [
    {name: 'bundler', module: 'esnext', moduleResolution: 'bundler', libCheck: true},
    {name: 'node16', module: 'node16', moduleResolution: 'node16'},
    {name: 'nodenext', module: 'nodenext', moduleResolution: 'nodenext', libCheck: true},
    {name: 'node10', module: 'esnext', moduleResolution: 'node', maxTs: 7}, // removed in TypeScript 7
]
const CASES = tsVersions.flatMap(ts => SETUPS.filter(s => !s.maxTs || major(ts) < s.maxTs).flatMap(s => [
    {ts, ...s, skipLibCheck: true},
    // skipLibCheck: false from TypeScript 5.7: the declarations contain generic typed arrays (Float32Array<ArrayBuffer>).
    ...s.libCheck && major(ts) >= 5.7 ? [{ts, ...s, skipLibCheck: false}] : [],
]))

for (const dir of [path.join(root, 'lib'), path.join(root, 'dist'), path.join(plugin, 'dist')]) {
    if (!fs.existsSync(path.join(dir, 'index.d.ts'))) throw new Error(`${dir}/index.d.ts is missing. Build first (see the header of this script).`)
}

// Static check of every built package (core and plugins/*), also the ones the consumer below does not
// install: relative imports in its .d.ts files carry .js, and a "types" condition in its exports comes
// first and names a file that exists.
const bareSpecRE = /(\bfrom\s+|\bimport\s*\(\s*|\bimport\s+(?=['"])|\bdeclare\s+module\s+)(['"])([^.'"\n/][^'"\n]*)\2/g
const relativeSpecRE = /(\bfrom\s+|\bimport\s*\(\s*|\bimport\s+(?=['"])|\bdeclare\s+module\s+)(['"])(\.\.?\/[^'"\n]*)\2/g
const dtsFiles = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? dtsFiles(path.join(dir, e.name)) : e.name.endsWith('.d.ts') ? [path.join(dir, e.name)] : [])
const staticErrors = []
for (const dir of [root, ...fs.readdirSync(path.join(root, 'plugins')).map(d => path.join(root, 'plugins', d))]) {
    const built = ['dist', 'lib'].map(d => path.join(dir, d)).filter(d => fs.existsSync(d))
    if (!fs.existsSync(path.join(dir, 'package.json')) || !built.length) continue
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
    for (const [sub, cond] of Object.entries(pkg.exports || {})) {
        if (!cond || typeof cond !== 'object' || !('types' in cond)) continue
        if (Object.keys(cond)[0] !== 'types') staticErrors.push(`${pkg.name} exports["${sub}"]: "types" must be the first condition`)
        if (!fs.existsSync(path.join(dir, cond.types))) staticErrors.push(`${pkg.name} exports["${sub}"].types: ${cond.types} is not in the build`)
    }
    // A plugin's declarations may import only packages it declares (dependencies or peerDependencies) or that
    // threepipe, its peer, brings. A bundled devDependency must be an optional peer, or its types stay out.
    const declared = dir === root ? null : new Set([pkg, rootPkg].flatMap(p => [...Object.keys(p.dependencies || {}), ...Object.keys(p.peerDependencies || {})]).concat('threepipe'))
    for (const file of built.flatMap(dtsFiles)) {
        const text = fs.readFileSync(file, 'utf8')
        for (const m of text.matchAll(relativeSpecRE)) {
            const line = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index)
            if (!/^\s*(\/\*|\*|\/\/)/.test(line) && !m[3].endsWith('.js')) staticErrors.push(`${path.relative(root, file)}: '${m[3]}' needs .js (add afterBuild: fixDtsImports to its dts() call)`)
        }
        if (!declared) continue
        for (const m of text.matchAll(bareSpecRE)) {
            const line = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index)
            const name = m[3].startsWith('@') ? m[3].split('/').slice(0, 2).join('/') : m[3].split('/')[0]
            if (!/^\s*(\/\*|\*|\/\/)/.test(line) && !name.includes('*') && !declared.has(name) && !declared.has('@types/' + name))
                staticErrors.push(`${path.relative(root, file)}: '${m[3]}' is not a dependency or peerDependency of ${pkg.name} (declare it, optional if it is bundled)`)
        }
    }
}
if (staticErrors.length) {
    console.log('FAIL  static declaration check\n' + staticErrors.slice(0, 20).map(e => '      ' + e).join('\n'))
    process.exit(1)
}
console.log('pass  static declaration check (every built package)')

const t0 = Date.now()
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'threepipe-consumer-types-'))
const cleanPackage = path.join(root, 'node_modules/.bin/clean-package')

function pack(dir) {
    execFileSync(cleanPackage, {cwd: dir, stdio: 'ignore'})
    try {
        return path.join(work, execSync(`npm pack --silent --ignore-scripts --pack-destination "${work}"`, {cwd: dir, encoding: 'utf8'}).trim().split('\n').pop())
    } finally {
        execFileSync(cleanPackage, ['restore'], {cwd: dir, stdio: 'ignore'})
    }
}

const tsAlias = v => `typescript-${v}`
// A prerelease three (a three.js upgrade lane: three-modded 0.NNN.10001-rc.N) does not satisfy the plain
// ranges other packages declare (uiconfig-tweakpane's peer @types/three >=0.152.1), so npm would add the
// upstream three / @types/three next to it. A consumer of an rc pins both with overrides, and so does this one.
const threeSpec = rootPkg.peerDependencies.three
const typesSpec = rootPkg.dependencies['@types/three']
const threeOverrides = /-/.test(threeSpec.split('@').pop()) ? {three: '$three', '@types/three': '$@types/three'} : undefined
fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify({
    name: 'threepipe-consumer-types', private: true, type: 'module',
    dependencies: {
        threepipe: 'file:' + pack(root),
        [pluginPkg.name]: 'file:' + pack(plugin),
        three: threeSpec,
        ...(threeOverrides ? {'@types/three': typesSpec} : {}),
        'uiconfig-tweakpane': pluginPkg.peerDependencies['uiconfig-tweakpane'],
        ...Object.fromEntries(tsVersions.map(v => [tsAlias(v), `npm:typescript@${v}`])),
    },
    // a prerelease core (next, lane/rNNN) never matches the plugin's peer range (`threepipe: >=0.4.0`), and npm then
    // stops with ERESOLVE; a consumer installs it with the same override (website/guide/faq.md)
    overrides: {threepipe: '$threepipe', ...threeOverrides},
}, null, 2))
fs.copyFileSync(path.join(root, 'tests/consumer-types/consumer.ts'), path.join(work, 'consumer.ts'))
execSync('npm install --silent --no-audit --no-fund --ignore-scripts', {cwd: work, stdio: 'inherit'})
console.log(`packed and installed in ${((Date.now() - t0) / 1000).toFixed(0)}s (${work})\n`)

// Errors that other packages cause in our files. A case whose only errors match these is reported as
// "known" and passes. Remove an entry when the package is fixed (the script says when it stops occurring).
const KNOWN = []
const seen = new Set()
const ours = /^(consumer\.ts|node_modules\/(threepipe|@threepipe)\/)/
let failed = 0
for (const c of CASES) {
    const name = `ts ${c.ts} ${c.name} skipLibCheck:${c.skipLibCheck}`
    const tsconfig = `tsconfig.${c.ts}.${c.name}.${c.skipLibCheck}.json`
    fs.writeFileSync(path.join(work, tsconfig), JSON.stringify({
        compilerOptions: {
            strict: true, noEmit: true, target: 'ES2022', lib: ['ES2022', 'DOM'],
            module: c.module, moduleResolution: c.moduleResolution, skipLibCheck: c.skipLibCheck,
            ...c.name === 'node10' && major(c.ts) >= 6 ? {ignoreDeprecations: '6.0'} : {},
        },
        files: ['consumer.ts'],
    }))
    let out = ''
    try {
        execFileSync(process.execPath, [path.join(work, 'node_modules', tsAlias(c.ts), 'bin/tsc'), '-p', tsconfig, '--pretty', 'false'], {cwd: work, encoding: 'utf8'})
    } catch (e) {
        out = (e.stdout || '') + (e.stderr || '')
    }
    const errors = out.split('\n').filter(l => / error TS\d+/.test(l))
    const own = errors.filter(l => ours.test(l) || !/^node_modules\//.test(l))
    const external = {}
    for (const l of errors.filter(e => !own.includes(e))) {
        const pkg = l.match(/^node_modules\/((@[^/]+\/)?[^/]+)/)[1]
        external[pkg] = (external[pkg] || 0) + 1
    }
    const known = KNOWN.filter(k => k.setups.includes(c.name) && (k.skipLibCheck ?? c.skipLibCheck) === c.skipLibCheck)
    const unexplained = own.filter(l => !known.some(k => l.includes(k.match) && seen.add(k)))
    const ext = Object.keys(external).length ? `  (not ours: ${Object.entries(external).map(([p, n]) => `${p} ${n}`).join(', ')})` : ''
    console.log(`${unexplained.length ? 'FAIL' : own.length ? 'known' : 'pass'}  ${name}${ext}`)
    for (const l of unexplained.slice(0, 10)) console.log('      ' + l)
    if (unexplained.length > 10) console.log(`      ... ${unexplained.length - 10} more`)
    if (unexplained.length) failed++
}

for (const k of KNOWN) console.log(seen.has(k) ? `\nknown: ${k.why}` : `\nKNOWN entry no longer occurs, remove it: ${k.why}`)

// Entries for plain three.js projects, which install no threepipe. Their declarations must not import threepipe
// (the static check above allows it, as threepipe is every plugin's peer), and must compile with only `three` and
// `@types/three` installed: the oldest and a current version the entry supports, skipLibCheck off, the newest
// TypeScript. A plugin that isn't built is skipped (the release builds the packages it publishes).
const THREE_ONLY = [
    {dir: 'plugins/blend-importer', entry: './three', consumer: 'tests/consumer-types/blend-importer-three.ts', threeTypes: ['0.126.0', '0.187.0']},
    // its peer Rapier (optional in npm's terms: either build of it) is the project's own
    {dir: 'plugins/rapier', entry: '.', consumer: 'tests/consumer-types/rapier-three.ts', threeTypes: ['0.168.0', '0.187.0'], deps: {'@dimforge/rapier3d-compat': '0.21.0'}},
]
let threeCases = 0
for (const t of THREE_ONLY) {
    const dir = path.join(root, t.dir)
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
    const typesFile = path.join(dir, pkg.exports[t.entry].types)
    if (!fs.existsSync(typesFile)) {
        console.log(`skip  ${t.entry === '.' ? pkg.name : `${pkg.name}/${t.entry.slice(2)}`}: not built`)
        continue
    }
    // every declaration file the entry reaches, by relative import
    const reached = new Set(), threepipeImports = []
    const walk = file => {
        if (reached.has(file) || !fs.existsSync(file)) return
        reached.add(file)
        const text = fs.readFileSync(file, 'utf8')
        for (const re of [relativeSpecRE, bareSpecRE]) for (const m of text.matchAll(re)) {
            const line = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index)
            if (/^\s*(\/\*|\*|\/\/)/.test(line)) continue
            if (re === relativeSpecRE) walk(path.resolve(path.dirname(file), m[3].replace(/\.js$/, '.d.ts')))
            else if (m[3] === 'threepipe' || m[3].startsWith('@threepipe/')) threepipeImports.push(`${path.relative(root, file)}: '${m[3]}'`)
        }
    }
    walk(typesFile)
    threeCases++
    const label = t.entry === '.' ? pkg.name : `${pkg.name}/${t.entry.slice(2)}`
    if (threepipeImports.length) {
        console.log(`FAIL  ${label}: its declarations import threepipe, which a plain three.js project doesn't have\n` + threepipeImports.map(e => '      ' + e).join('\n'))
        failed++
        continue
    }
    const ts = tsVersions[tsVersions.length - 1]
    const tarball = pack(dir)
    for (const v of t.threeTypes) {
        threeCases++
        const proj = fs.mkdtempSync(path.join(work, 'three-only-'))
        fs.writeFileSync(path.join(proj, 'package.json'), JSON.stringify({
            name: 'three-only-consumer', private: true, type: 'module',
            dependencies: {[pkg.name]: 'file:' + tarball, three: v, '@types/three': v, ...t.deps, [tsAlias(ts)]: `npm:typescript@${ts}`},
        }, null, 2))
        fs.copyFileSync(path.join(root, t.consumer), path.join(proj, 'consumer.ts'))
        fs.writeFileSync(path.join(proj, 'tsconfig.json'), JSON.stringify({compilerOptions: {
            strict: true, noEmit: true, target: 'ES2022', lib: ['ES2022', 'DOM'], module: 'esnext', moduleResolution: 'bundler', skipLibCheck: false,
        }, files: ['consumer.ts']}))
        execSync('npm install --silent --no-audit --no-fund --ignore-scripts', {cwd: proj, stdio: 'inherit'})
        let out = ''
        try {
            execFileSync(process.execPath, [path.join(proj, 'node_modules', tsAlias(ts), 'bin/tsc'), '-p', 'tsconfig.json', '--pretty', 'false'], {cwd: proj, encoding: 'utf8'})
        } catch (e) {
            out = (e.stdout || '') + (e.stderr || '')
        }
        // errors in the consumer or the plugin's declarations; those inside @types/three are its own
        const own = out.split('\n').filter(l => / error TS\d+/.test(l) && (ours.test(l) || !/^node_modules\//.test(l)))
        console.log(`${own.length ? 'FAIL' : 'pass'}  ${label} with only three ${v} (ts ${ts}, skipLibCheck:false)`)
        for (const l of own.slice(0, 10)) console.log('      ' + l)
        if (own.length) failed++
    }
}

if (!keep) fs.rmSync(work, {recursive: true, force: true})
const total = CASES.length + threeCases
console.log(`\n${total - failed}/${total} cases pass, ${((Date.now() - t0) / 1000).toFixed(0)}s`)
process.exit(failed ? 1 : 0)
