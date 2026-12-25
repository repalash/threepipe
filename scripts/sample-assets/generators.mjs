// Generator modules of procedural assets (threepipe RuntimeGeneratorPlugin, issues/open/catalog-generators-plan-2026-12-05.md):
// a row keeps its baked GLB as `url` (any app opens it) and gets its generator as `metadata.generator` and an entry in
// `metadata.files` (format js, load_as tpgen), which a threepipe app with RuntimeGeneratorPlugin loads live:
// `viewer.load(generator.url, {fileExtension: 'tpgen', params, seed})`.
//
// Pinned by hash: the build of the modules (every module, the
// shared chunks they import, the build's index.json; not the source maps) is one a/ folder of threepipe cloud
// (a-folders.mjs, stageGenerators), and a row's generator names its module and every chunk it imports with their
// sha256: `{url, sha256, chunks: [{url, sha256}], load_as: 'tpgen', seed?}`. /samples loads them with that integrity.
// Used by build-catalog.mjs (a list entry's `generators: {base, prefix}`) and patch-generators.mjs (rows in the tables).
import fs from 'node:fs'
import path from 'node:path'
import {sha256, stageFolder} from './a-folders.mjs'

/** The relative modules a module imports (static `import … from "./x"`, `import "./x"`, dynamic `import("./x")`) */
export function importsOf(code) {
    const out = new Set()
    for (const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g)) out.add(m[1])
    return [...out]
}

/**
 * The files fetched by URL in this run: a build shares its chunks (one for 2,037 treegen modules), and an a/ folder's
 * bytes never change, so each is fetched once
 */
const fetched = new Map()

/**
 * The generator of an asset, pinned: `{url, sha256, chunks: [{url, sha256}], load_as, seed?}`. `base` ends with '/',
 * the module is `<base><prefix><name>.js`; its bytes are read from `dir` (a local copy of `base`, before an upload) or
 * fetched from `base`, and so are the chunks it imports, recursively.
 */
export async function generatorOf({base, prefix = '', dir}, name, seed) {
    const read = async rel => {
        if (dir) return fs.readFileSync(path.join(dir, rel))
        const url = new URL(rel, base).href
        if (!fetched.has(url)) fetched.set(url, fetch(url).then(async res => {
            if (!res.ok) throw new Error(`${url}: ${res.status}`)
            return Buffer.from(await res.arrayBuffer())
        }).catch(e => { fetched.delete(url); throw e }))
        return fetched.get(url)
    }
    const file = `${prefix}${name}.js`
    const bytes = await read(file)
    const chunks = [], seen = new Set()
    const walk = async(rel, code) => {
        for (const imported of importsOf(code)) {
            const to = path.posix.normalize(path.posix.join(path.posix.dirname(rel), imported))
            if (seen.has(to)) continue
            seen.add(to)
            const chunk = await read(to)
            chunks.push({url: new URL(to, base).href, sha256: sha256(chunk)})
            await walk(to, chunk.toString('utf8'))
        }
    }
    await walk(file, bytes.toString('utf8'))
    return {url: new URL(file, base).href, sha256: sha256(bytes), chunks, load_as: 'tpgen', ...seed !== undefined ? {seed} : {}}
}

/** The metadata.files entry for it */
export function generatorFile(generator) {
    return {format: 'js', load_as: 'tpgen', url: generator.url, label: 'Generator: live, with its parameters (threepipe RuntimeGeneratorPlugin)'}
}

/**
 * A build of the generator modules (the folder the generators' build writes: model-<name>.js, chunks/, index.json) as one
 * a/ folder in <out>/a/<id>/ (source maps left out: they hold the sources). → {id, base: its URL, dir: the staged folder}
 */
export function stageGenerators(buildDir, out) {
    const files = fs.readdirSync(buildDir, {recursive: true, withFileTypes: true}).filter(f => f.isFile() && !f.name.endsWith('.map'))
        .map(f => ({path: path.relative(buildDir, path.join(f.parentPath, f.name)).split(path.sep).join('/'), from: path.join(f.parentPath, f.name)}))
    const folder = stageFolder(out, files)
    return {id: folder.id, base: folder.url(''), dir: folder.dir, files: files.length}
}

/**
 * A row (the shape of catalog.json: JSON text metadata, its files in metadata.files) whose generator names a module by
 * URL only (p/generators/v1/, before 2026-12-14) or another build, pinned to the build at `base` (an a/ folder; its bytes
 * from `dir`, a local copy, or fetched): the same module file name, with sha256 and chunks, and the files' generator entry
 * (load_as tpgen) at the new URL. → the row, changed; unchanged when it has no generator.
 */
export async function pinRow(row, {base, dir}) {
    const metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata ?? {}
    if (!metadata.generator?.url) return row
    const file = decodeURIComponent(new URL(metadata.generator.url).pathname.split('/').pop()).replace(/\.js$/, '')
    const generator = await generatorOf({base, dir}, file, metadata.generator.seed ?? metadata.recipe?.seed)
    metadata.generator = generator
    metadata.files = [...(metadata.files ?? []).filter(f => f.load_as !== 'tpgen'), generatorFile(generator)]
    return {...row, metadata: typeof row.metadata === 'string' ? JSON.stringify(metadata) : metadata}
}

