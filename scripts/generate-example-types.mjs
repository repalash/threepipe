// The type declarations of threepipe and its plugins as they are built here, one JSON file per package, for the code
// editor of the examples page (examples/_index/editor/loadTypes.mjs): it then knows the build that the examples run
// on, and not the last release on npm. Run by `npm run build-examples`, after the packages are built.
import fs from 'node:fs'
import path from 'node:path'

const out = 'examples/_index/types'
fs.rmSync(out, {recursive: true, force: true})
fs.mkdirSync(out, {recursive: true})

const declarations = dir => fs.existsSync(dir) ? fs.readdirSync(dir, {recursive: true}).filter(f => f.endsWith('.d.ts')).sort() : []

const root = JSON.parse(fs.readFileSync('package.json', 'utf8'))
/** The packages that the declarations import and that a user of this one does not get with it (peers, bundled ones) */
function builtOn(files, {dependencies, devDependencies, peerDependencies}) {
    const versions = {...root.devDependencies, ...root.dependencies, ...peerDependencies, ...devDependencies}
    const names = Object.values(files).flatMap(text => [...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]((?:@[\w.-]+\/)?[\w.-]+)(?:\/[^'"]*)?['"]/g)].map(m => m[1]))
    return Object.fromEntries([...new Set(names)].filter(n => versions[n] && !dependencies?.[n] && n !== 'three' && !/^(file|workspace):/.test(versions[n])).map(n => [n, versions[n]]))
}

let count = 0
for (const dir of ['.', ...fs.readdirSync('plugins').sort().map(p => 'plugins/' + p)]) {
    const file = path.join(dir, 'package.json')
    if (!fs.existsSync(file)) continue
    const json = JSON.parse(fs.readFileSync(file, 'utf8')), {name, version, types, exports = {}} = json
    const files = Object.fromEntries(declarations(path.join(dir, 'dist'))
        .map(f => ['dist/' + f.replaceAll(path.sep, '/'), fs.readFileSync(path.join(dir, 'dist', f), 'utf8')]))
    if (!Object.keys(files).length) continue
    // `package/plugin`: the editor looks for a file with that name, it does not read `exports`
    for (const [key, value] of Object.entries(exports)) {
        const target = value?.types?.replace(/^\.\//, '')
        if (/^\.\/[\w-]+$/.test(key) && files[target]) files[key.slice(2) + '.d.ts'] ??= `export * from './${target.replace(/\.d\.ts$/, '')}'\n`
    }
    const dependencies = {...json.dependencies, ...builtOn(files, json)}
    fs.writeFileSync(path.join(out, name.replace('/', '__') + '.json'), JSON.stringify({package: {name, version, types, dependencies}, files}))
    count++
}
console.log(`✅ types of ${count} packages for the examples' editor.`)
