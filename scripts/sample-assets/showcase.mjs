// The showcase examples: examples that live only in the catalog (a page row whose code is an a/ folder, pinned to a released
// threepipe), listed in lists/examples-showcase.json. add-example.mjs publishes one, fork-example.mjs copies one to edit.
// Pure functions here (tests/unit/examples-showcase.test.ts), the network in the scripts.
import fs from 'node:fs'
import path from 'node:path'

export const SHOWCASE_LIST = path.join(import.meta.dirname, 'lists/examples-showcase.json')
export const REPO_LIST = path.join(import.meta.dirname, 'lists/examples.json')
/** The note fork-example leaves in the copy: what it was forked from (add-example reads it for --fork-of) */
export const FORK_NOTE = 'fork.json'

/** A folder's files to publish, {path: text} for the ones the checks read: no dotfiles, no node_modules (as cloud:upload) */
export function readFolder(dir) {
    const out = {}
    for (const f of fs.readdirSync(dir, {recursive: true, withFileTypes: true})) {
        if (!f.isFile()) continue
        const rel = path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join('/')
        if (rel.split('/').some(p => p.startsWith('.') || p === 'node_modules')) continue
        out[rel] = /\.(html?|m?js|jsx|ts|tsx|json|css|md|txt)$/i.test(rel) ? fs.readFileSync(path.join(dir, rel), 'utf8') : null
    }
    return out
}

const PACKAGE = /(?:^|\/)(threepipe|@threepipe\/[a-z0-9._-]+)(?:@([^/]*))?(?:\/|$)/
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/
const isUrl = s => /^https?:\/\//i.test(s)
const isRelative = s => s.startsWith('./') || s.startsWith('../') || s.startsWith('/')
/** A bare specifier's package: `threepipe`, `@threepipe/plugin-tweakpane` (also with a subpath) */
const bareThreepipe = s => /^(threepipe|@threepipe\/[a-z0-9._-]+)(\/|$)/.exec(s)?.[1]

/**
 * What a page refers to that loads code: [{file, ref, kind}] where kind is `map` (an import map's value, its key in `key`),
 * `script` (a script's src) or `import` (a specifier in a module: a .js file or an inline module script)
 */
export function codeRefs(files) {
    const refs = []
    // what a comment says is not loaded: block comments and whole-line ones (a // after code may be a URL's)
    const uncommented = js => js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const imports = (file, js) => {
        const text = uncommented(js)
        for (const m of text.matchAll(/(?:^|[;\s}])(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]|(?:^|[;\s])import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g))
            refs.push({file, ref: m[1] ?? m[2] ?? m[3], kind: 'import'})
    }
    for (const [file, text] of Object.entries(files)) {
        if (text === null) continue
        if (/\.html?$/i.test(file)) {
            for (const m of text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
                const attrs = m[1], body = m[2]
                if (/type\s*=\s*["']importmap["']/i.test(attrs)) {
                    let map
                    try { map = JSON.parse(body) } catch { refs.push({file, ref: '', kind: 'bad-map'}); continue }
                    for (const [key, ref] of Object.entries(map.imports ?? {})) refs.push({file, ref, kind: 'map', key})
                    for (const scope of Object.values(map.scopes ?? {})) for (const [key, ref] of Object.entries(scope)) refs.push({file, ref, kind: 'map', key})
                    continue
                }
                const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]
                if (src) refs.push({file, ref: src, kind: 'script'})
                else if (/type\s*=\s*["']module["']/i.test(attrs)) imports(file, body)
            }
        } else if (/\.m?js$/i.test(file)) imports(file, text)
    }
    return refs
}

/** The threepipe packages a page names with a version (on a CDN), to look up on npm */
export function packagesIn(files) {
    return [...new Set(codeRefs(files).map(r => PACKAGE.exec(r.ref)?.[1]).filter(Boolean))].sort()
}

/**
 * What stops a folder from being a showcase example, as sentences ([] when it can be): an index.html; every threepipe
 * import a released version (`versions`: package → {versions, latest} on npm, npmVersions); nothing outside the folder (the a/ folder has
 * only its own files). Nothing is changed: the author fixes the code.
 */
export function releaseProblems(files, versions) {
    const problems = []
    if (!('index.html' in files)) problems.push('no index.html at the top of the folder')
    const mapped = new Set()
    const refs = codeRefs(files)
    for (const r of refs) if (r.kind === 'map') mapped.add(r.key)
    const hint = pkg => `a released build on a CDN, e.g. https://cdn.jsdelivr.net/npm/${pkg}@<version>/dist/index.mjs`
    for (const {file, ref, kind, key} of refs) {
        if (kind === 'bad-map') { problems.push(`${file}: its import map is not JSON`); continue }
        const what = kind === 'map' ? `${file}: the import map's "${key}"` : `${file}: ${kind === 'script' ? 'the script' : 'the import'} ${JSON.stringify(ref)}`
        // a path out of the folder (the repo's ../../dist, ../examples-utils): not in the a/ folder
        if (isRelative(ref) && !isUrl(ref)) {
            const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), ref))
            if (ref.startsWith('/') || resolved.startsWith('..')) {
                const pkg = kind === 'map' ? bareThreepipe(key) : undefined
                problems.push(`${what} points outside the folder (${ref})${pkg ? `: use ${hint(pkg)}` : ': the a/ folder has only its own files'}`)
            }
            continue
        }
        const bare = !isUrl(ref) && bareThreepipe(ref)
        if (bare) {
            if (kind === 'import' && ![...mapped].some(k => ref === k || k.endsWith('/') && ref.startsWith(k))) problems.push(`${what}: no import map names ${bare} (map it to ${hint(bare)})`)
            continue
        }
        if (!isUrl(ref)) continue
        const url = new URL(ref)
        // threepipe.org's (or dev's) own build of the core or a plugin: it changes with each release (or push)
        if (/(^|\.)threepipe\.org$/.test(url.hostname) && /^\/(dist|plugins)\//.test(url.pathname)) {
            const pkg = (kind === 'map' && bareThreepipe(key)) || 'threepipe'
            problems.push(`${what} is ${url.hostname}'s own build (it changes with each release): use ${hint(pkg)}`)
            continue
        }
        const m = PACKAGE.exec(url.pathname)
        if (!m) continue
        const [, pkg, version] = m
        if (!version) problems.push(`${what} names no version of ${pkg}: use ${hint(pkg)}`)
        else if (!SEMVER.test(version)) problems.push(`${what} names ${pkg}@${version}, not an exact version: pin a released one`)
        else if (!versions[pkg]?.versions.includes(version)) problems.push(`${what} names ${pkg}@${version}, which is not on npm${versions[pkg]?.latest ? ` (the latest: ${versions[pkg].latest})` : ''}`)
    }
    if (!refs.some(r => PACKAGE.test(isUrl(r.ref) ? new URL(r.ref).pathname : r.ref) || bareThreepipe(r.ref))) problems.push('the page loads no threepipe: a showcase example is a threepipe page')
    return problems
}

/** A category as a tag (examples-list's): `Realistic Rendering (webgi)` → realistic-rendering */
export const categoryTag = c => c.replace(/\(.*?\)/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const SLUG = /^[a-z0-9][a-z0-9-]{0,70}$/

/**
 * The list entry of a showcase example. `o`: {slug, source, label, category, tags, license, authors, forkOf, capture};
 * `folderUrl` its a/ folder (…/a/<id>/)
 */
export function showcaseEntry(o, folderUrl) {
    if (!SLUG.test(o.slug ?? '')) throw new Error(`--name ${o.slug}: a slug (a-z, 0-9, -)`)
    // the row is example-<slug>, and --only takes either (render-examples strips the prefix): a slug never has it
    if (o.slug.startsWith('example-')) throw new Error(`--name ${o.slug}: without "example-" (the row's name adds it: example-${o.slug.slice(8)})`)
    if (!o.label) throw new Error('--label is needed')
    if (!o.category) throw new Error('--category is needed')
    const page = `${folderUrl}index.html`
    return {
        slug: o.slug, source: o.source, name: `example-${o.slug}`, kind: 'page', label: o.label, url: page, source_url: page,
        license: o.license, authors: o.authors,
        tags: [...new Set(['example', 'showcase', categoryTag(o.category), ...(o.tags ?? []).map(t => t.trim().toLowerCase()).filter(Boolean)])],
        metadata: {source: folderUrl, category: o.category, ...o.forkOf ? {fork_of: o.forkOf} : {}},
        ...o.forkOf ? {relations: [['derived_from', o.forkOf]]} : {},
        ...o.capture ? {capture: o.capture} : {},
    }
}

/**
 * The list with this entry added, or in place of the one of the same source and name (a rerun updates the example):
 * {list, updated}. A name a repo example has is refused (`repoNames`: the names of lists/examples.json), and a slug another
 * source's showcase has (the slug picks the example to render and write)
 */
export function upsertEntry(list, entry, repoNames = new Set()) {
    const key = `${entry.source}/${entry.name}`
    if (repoNames.has(key)) throw new Error(`${key} is an example in the repo (examples/${entry.slug}): pick another --name`)
    const assets = [...list.assets ?? []]
    // the slug is a showcase's id (render-examples' --only, add-example's one row): one source has it
    const other = assets.find(a => a.slug === entry.slug && a.source !== entry.source)
    if (other) throw new Error(`the name ${entry.slug} is ${other.source}/${other.name}'s: pick another --name`)
    const i = assets.findIndex(a => `${a.source}/${a.name}` === key)
    if (i >= 0) assets[i] = entry
    else assets.push(entry)
    return {list: {...list, assets}, updated: i >= 0}
}

/** A package on npm: {versions, latest} (its versions, and the `latest` dist-tag); none when npm doesn't have it */
export async function npmVersions(pkg) {
    const res = await fetch(`https://registry.npmjs.org/${pkg.replace('/', '%2f')}`)
    if (!res.ok) return {versions: [], latest: undefined}
    const d = await res.json()
    return {versions: Object.keys(d.versions ?? {}), latest: d['dist-tags']?.latest}
}

/** npmVersions of every threepipe package a folder names */
export async function versionsOf(files) {
    return Object.fromEntries(await Promise.all(packagesIn(files).map(async p => [p, await npmVersions(p)])))
}
