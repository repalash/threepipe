// The levels of detail made by scan-lods, as a manifest for an example: one sealed a/ folder per asset on threepipe
// cloud (its levels and lods.json), and {name: {url, from, authors, triangles, levels}} written to the manifest file.
//
//   npm run assets -- scan-lods-publish --manifest <file.json> [--out <dir>] [--local <url>] [<name> …]
//
// --out: the folder scan-lods wrote to (default tmp/scan-lods); the assets are its folders with a lods.json, or the
// names given. --local <url>: no upload; each asset's url is <url><name>/ (to try the files from a local server).
// The upload needs the threepipe cloud key (TP_CLOUD_KEY, see scripts/cloud-upload.mjs). Only openly licensed scans
// (lods.json license) are published: the folders are public.
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'

const args = process.argv.slice(2)
const opt = (name, def) => {
    const i = args.indexOf('--' + name)
    if (i < 0) return def
    const v = args[i + 1]
    args.splice(i, 2)
    return v
}
const manifestFile = opt('manifest')
const outRoot = path.resolve(opt('out', 'tmp/scan-lods'))
const local = opt('local')
if (!manifestFile) {
    console.log('npm run assets -- scan-lods-publish --manifest <file.json> [--out <dir>] [--local <url>] [<name> …]')
    process.exit(1)
}
const OPEN = new Set(['CC0-1.0', 'CC-BY-4.0'])
const names = args.length ? args : fs.readdirSync(outRoot).filter(n => fs.existsSync(path.join(outRoot, n, 'lods.json'))).sort()
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {}
const stage = path.join(outRoot, '.publish')
for (const name of names) {
    const dir = path.join(outRoot, name)
    const report = JSON.parse(fs.readFileSync(path.join(dir, 'lods.json'), 'utf8'))
    if (!OPEN.has(report.license)) {
        console.log(`${name}: ${report.license}, not published`)
        continue
    }
    const files = report.levels.map(l => l.file)
    let url
    if (local) url = `${local.replace(/\/?$/, '/')}${name}/`
    else {
        const to = path.join(stage, name)
        fs.rmSync(to, {recursive: true, force: true})
        fs.mkdirSync(to, {recursive: true})
        for (const f of [...files, 'lods.json']) fs.copyFileSync(path.join(dir, f), path.join(to, f))
        const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../cloud-upload.mjs'), to, 'a/', '--folder'], {encoding: 'utf8'})
        url = /https:\/\/files\.threepipe\.org\/a\/[0-9a-f]+\//.exec(r.stdout + r.stderr)?.[0]
        if (r.status !== 0 || !url) {
            console.error(`${name}: upload failed\n${r.stdout}${r.stderr}`)
            process.exitCode = 1
            continue
        }
    }
    // from: the scan a variant is part of (fir_tree_01 for fir_tree_01_a)
    manifest[name] = {url, from: report.from ?? report.id, authors: report.authors, license: report.license, source: report.source,
        triangles: report.triangles, levels: report.levels.map(l => l.triangles)}
    console.log(`${name}: ${url}`)
}
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n')
