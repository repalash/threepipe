// Uploads files to threepipe cloud (services/cloud): a build of the examples for a pull request, a share, a page, a
// drive folder, or (staff) sample assets and e2e snapshot blobs.
//
//   npm run cloud:upload -- <local file or folder> <remote path>   one file to that path, or a folder under it (path ends with /)
//   npm run cloud:upload -- <local folder> a/ --folder             the folder as one permanent, sealed a/<id>/ folder (a glTF
//                                                                  with its textures, an OBJ with its MTL, a tileset); prints its URL
//   npm run cloud:upload-preview -- <pr-123 or commit sha>       uploads what `npm run build:all` built (dist/, examples/,
//                                                                plugins/*/dist/) to b/threepipe/<ref>/ and prints the link,
//                                                                and the links to the examples the branch changes, as a
//                                                                list for the pull request (--base <ref>, default origin/master)
//
// Remote paths: s/<slug>/…  p/<name>/…  b/<repo>/<ref>/…  a/<name>  a/ --folder     (/api/v1/uploads/…)
//               drive:/<folder>/   the file or folder becomes one private item there  (/api/v1/drive/items)
//               samples/<path>  e2e/blobs/<sha256><ext>                              (staff, PUT /api/v1/buckets/…)
// s/ b/ p/ and a/ folder files go many per request (POST, multipart); a/ files, drive:/ and staff buckets one PUT per file;
// a file over 90 MB in parts of 50 MB (up to 1 GB, services/cloud/src/parts.ts).
// Options: --dry-run, --concurrency <n> requests at a time (default 10),
//          --entry <file> (drive:/, the file the item opens; default index.html, else the model, else the first file)
//
// The key: TP_CLOUD_KEY from the environment or ~/.config/threepipe-cloud/.env. Get one from an access link (signed in at
// https://cloud.threepipe.org, see services/cloud/README.md). The API: TP_CLOUD_API, default https://cloud.threepipe.org.
//
// Never uploaded: dotfiles and dot folders (.git, .env), node_modules, and, for a folder git tracks, what .gitignore
// excludes (a folder that is itself ignored, like a build output, is uploaded as it is). A build (--preview) uploads
// all of its files, gitignored outputs too (examples/*/script.js), except the source maps (*.map: they hold the
// sources, and are most of the size); its examples/globals.js gets empty values.

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const ENV_FILE = path.join(os.homedir(), '.config/threepipe-cloud/.env')
const args = process.argv.slice(2)
const flag = name => args.includes(name)
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback
const positional = args.filter((a, i) => !a.startsWith('--') && !['--concurrency', '--entry', '--base'].includes(args[i - 1]))
const dryRun = flag('--dry-run')
const asFolder = flag('--folder')
const concurrency = Number(option('--concurrency', 10))
/** One POST of many files (the worker's limits: 40 MB, 500 files) */
// A worker request writes 6 files to R2 at a time (Cloudflare: 6 connections waiting for an answer), so many smaller
// requests at once beat a few big ones; each request is one D1 read on the server.
const BATCH_BYTES = 32 * 1024 * 1024, BATCH_FILES = 100, FIRST_FILES = 6
/** The most one request takes (the worker's UPLOAD_MAX_BYTES); a bigger file goes up in parts */
const ONE_REQUEST_BYTES = 90 * 1024 * 1024
/** Files a drive item opens as a model (its entry, before textures and buffers) */
const MODEL = /\.(?:glb|gltf|vjson|usdz|fbx|obj|ply|stl|3dm|drc|3ds|dae)$/i

const env = readEnv()
const api = (env.TP_CLOUD_API || 'https://cloud.threepipe.org').replace(/\/+$/, '')
const key = env.TP_CLOUD_KEY
// who made the upload, kept with each file and shown to staff on /files (services/cloud/src/uploads.ts madeBy):
// TP_UPLOAD_AGENT, TP_UPLOAD_SESSION (a link to the chat or transcript), TP_UPLOAD_NOTE; in Claude Code the agent and
// the session link by default. Percent-encoded: a header value is Latin-1 only, a note may be any text
const bridge = process.env.CLAUDE_CODE_BRIDGE_SESSION_ID
const by = Object.fromEntries(Object.entries({
    'x-upload-agent': process.env.TP_UPLOAD_AGENT || process.env.AI_AGENT,
    'x-upload-session': process.env.TP_UPLOAD_SESSION || (bridge ? 'https://claude.ai/code/' + bridge : undefined),
    'x-upload-note': process.env.TP_UPLOAD_NOTE,
}).filter(([, v]) => v).map(([k, v]) => [k, encodeURIComponent(v)]))

let files // [{local, remote, content?}]
let drive // drive:/<folder>: {folder, name}, and the item's id once made
let folder // a/ --folder: {id, url} once declared; files' remote is then the path in the folder
if (asFolder) {
    const [local, remote] = positional
    if (!local || remote !== 'a/') usage('--folder uploads a folder to a/: <local folder> a/ --folder')
    // the paths in the folder, NFC as the server keeps them (macOS gives decomposed accents)
    files = listFiles(path.resolve(local), '/').map(f => ({...f, remote: f.remote.slice(1).normalize('NFC')}))
} else if (flag('--preview')) {
    const ref = positional[0]
    if (!ref || !/^[\w.-]+$/.test(ref)) usage('give the pull request (pr-123) or the commit sha')
    files = buildFiles(`b/threepipe/${ref}/`)
} else {
    const [local, remote] = positional
    if (!local || !remote) usage()
    if (remote.startsWith('drive:')) {
        // the item's files are its relative paths (a file: its name)
        drive = {folder: remote.slice('drive:'.length), name: path.basename(path.resolve(local))}
        files = listFiles(path.resolve(local), '/').map(f => ({...f, remote: f.remote.slice(1)}))
    } else files = listFiles(path.resolve(local), remote)
}
if (!files.length) usage('no files to upload')
if (!key && !dryRun) usage(`TP_CLOUD_KEY is not set (environment or ${ENV_FILE})`)

const total = files.reduce((n, f) => n + size(f), 0)
console.log(`${files.length} files, ${(total / 1024 / 1024).toFixed(1)} MB → ${api}`)
if (dryRun) {
    for (const f of files.slice(0, 20)) console.log(`  ${f.remote}`)
    if (files.length > 20) console.log(`  … ${files.length - 20} more`)
    process.exit(0)
}

if (asFolder) {
    // declare the manifest: the server answers the folder's id and the files it does not have yet
    const list = files.map(f => {
        const body = f.content ?? fs.readFileSync(f.local)
        return {path: f.remote, sha256: crypto.createHash('sha256').update(body).digest('hex'), size: body.length}
    })
    // the same manifest declared again answers the same folder: safe to repeat
    folder = await call('POST', '/api/v1/uploads/a/', {files: list}, {retry: true})
    const missing = new Set(folder.missing)
    console.log(`a/${folder.id}/: ${folder.existed ? 'there already' : `${missing.size} of ${files.length} files to upload`}`)
    files = files.filter(f => missing.has(f.remote))
}

if (drive) {
    const at = await call('GET', `/api/v1/drive/resolve?path=${encodeURIComponent(drive.folder)}`)
    if (!at.folder) usage(`${drive.folder} is not a folder in your drive`)
    // the file the item opens (its link, Open on the drive page): index.html, else the model, else the first file
    const names = files.map(f => f.remote).sort()
    const entry = option('--entry') ?? (names.find(n => n === 'index.html') ?? names.find(n => !n.includes('/') && MODEL.test(n)) ??
        names.find(n => MODEL.test(n)) ?? names[0])
    if (!names.includes(entry)) usage(`--entry ${entry} is not one of the files`)
    drive.id = (await call('POST', '/api/v1/drive/items', {name: drive.name, folder: at.folder.id, entry})).id
}

let done = 0, failed = 0, base = ''
// a/ files are served under a content-addressed folder (a/<sha256 prefix>/<name>): the server's URL, printed at the end
const permanent = []
// s/ b/ p/ and an a/ folder: many files per request (one key check for all); a bigger file, a/, drive:/ and the staff
// buckets: one PUT per file
const batched = drive ? [] : files.filter(f => (folder || /^[sbp]\//.test(f.remote)) && size(f) <= BATCH_BYTES)
const inBatch = new Set(batched)
const single = files.filter(f => !inBatch.has(f))
const requests = [
    ...batches(batched).map(g => ({what: `${g.length} files from ${g[0].remote}`, send: async() => (await uploadMany(g)).files})),
    ...single.map(f => ({what: f.remote, send: async() => [await upload(f)]})),
]
const send1 = async({what, send}) => {
    try {
        const res = await send()
        if (!base && res[0]?.url) base = res[0].url.slice(0, res[0].url.length - res[0].path.length) // the files host
        if (!folder && !drive) for (const r of res) if (r?.path?.startsWith('a/') && r.url) permanent.push(r.url)
        done += res.length
        console.log(`  ${done} / ${files.length}`)
    } catch (e) {
        failed++
        console.log(`  FAIL ${what}: ${e.message}`)
    }
}
// the first request alone: it claims a new folder (one write on the server), then the rest at once (an a/ folder was
// claimed when it was declared)
if (requests.length && !folder) await send1(requests[0])
await parallel(folder ? requests : requests.slice(1), send1)
console.log(`${done} of ${files.length} uploaded${failed ? `, ${failed} request(s) failed` : ''}`)
if (folder) console.log(failed ? `\nRun it again to upload the rest of a/${folder.id}/` : `\nThe folder: ${folder.url}`)
if (permanent.length) console.log(`\n${permanent.length > 1 ? 'The files' : 'The file'}:\n${permanent.map(u => `  ${u}`).join('\n')}`)
if (drive) console.log(`\nThe item: ${api}/drive (${drive.folder}, ${drive.name}; private until you share it)`)
if (flag('--preview') && !failed) {
    const examples = `${base}${files[0].remote.split('/').slice(0, 3).join('/')}/examples/`
    console.log(`\nExamples of this build: ${examples}index.html`)
    printTryIt(examples, option('--base', 'origin/master'))
}
process.exit(failed ? 1 : 0)

// ─── helpers ────────────────────────────────────────────────────────────────

/**
 * The core and plugin bundles and the examples, as `npm run serve` serves them (the examples import ../../dist/…), and
 * the generators package's build and grammars (examples load generator modules and grammar files from there)
 */
function buildFiles(prefix) {
    const dirs = ['dist', 'examples', ...fs.readdirSync(path.join(root, 'plugins')).map(p => `plugins/${p}/dist`), 'generators/dist', 'generators/grammars']
        .filter(d => fs.existsSync(path.join(root, d)))
    if (!fs.existsSync(path.join(root, 'dist/index.mjs')) || !fs.existsSync(path.join(root, 'examples/globals.js')))
        usage('build first: npm run build:all')
    // a build: everything in it, also what .gitignore excludes (examples/*/script.js are build outputs)
    const out = dirs.flatMap(d => listFiles(path.join(root, d), `${prefix}${d}/`, {gitignore: false}))
        .filter(f => !f.remote.endsWith('.map')) // the source maps: the sources themselves, not needed to run the examples
    const globals = out.find(f => f.remote === `${prefix}examples/globals.js`)
    if (globals) globals.content = Buffer.from(fs.readFileSync(globals.local, 'utf8')
        .replace(/^export const (\w+) = .*$/gm, (_, k) => `export const ${k} = ${JSON.stringify(k === 'DUMMY' ? '1' : '')}`))
    return out
}

/**
 * The examples this branch adds or changes since it left `baseRef` (commits and the working tree), as a markdown list
 * of their preview links, for the Try it section of the pull request. An example is a folder of examples/ with an
 * index.html; a change to a shared folder (examples-utils) is listed by name, the examples using it are not found.
 */
function printTryIt(examples, baseRef) {
    const git = (...a) => execFileSync('git', ['-C', root, ...a], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim()
    let paths
    try {
        const mergeBase = git('merge-base', baseRef, 'HEAD')
        paths = [
            ...git('diff', '--name-only', mergeBase, '--', 'examples/').split('\n'),
            ...git('ls-files', '--others', '--exclude-standard', '--', 'examples/').split('\n'),
        ].filter(Boolean)
    } catch {
        console.log(`\n(No list of changed examples: ${baseRef} is not known here. Fetch it, or pass --base <ref>.)`)
        return
    }
    // examples/<folder>/… (files directly in examples/, like index.html, are not an example)
    const folders = [...new Set(paths.map(p => p.split('/')).filter(p => p.length > 2).map(p => p[1]))].sort()
    const pages = folders.filter(d => fs.existsSync(path.join(root, 'examples', d, 'index.html')))
    const shared = folders.filter(d => !pages.includes(d) && fs.existsSync(path.join(root, 'examples', d)))
    if (!pages.length && !shared.length) return
    console.log(`\nTry it (changed since ${baseRef}; add what to look at on each):\n`)
    console.log(`- [All examples of this build](${examples}index.html)`)
    for (const d of pages) {
        const html = fs.readFileSync(path.join(root, 'examples', d, 'index.html'), 'utf8')
        const title = html.match(/<title>([^<]*)<\/title>/i)?.[1].trim() || d
        console.log(`- [${title}](${examples}${d}/index.html): `)
    }
    if (shared.length) console.log(`\nAlso changed, used by other examples: ${shared.map(d => `examples/${d}/`).join(', ')}`)
}

/**
 * A file to `remote`, or every file of a folder under `remote` (which then ends with /), without what is never uploaded:
 * dotfiles, node_modules and, unless `gitignore: false` (a build), what .gitignore excludes.
 */
function listFiles(local, remote, {gitignore = true} = {}) {
    if (!fs.existsSync(local)) usage(`${local} does not exist`)
    if (fs.statSync(local).isFile()) return [{local, remote: remote.endsWith('/') ? remote + path.basename(local) : remote}]
    if (!remote.endsWith('/')) usage('a folder goes under a remote path ending with /')
    const ignored = gitignore ? gitIgnored(local) : new Set()
    return fs.readdirSync(local, {recursive: true}).map(String)
        .filter(rel => !rel.split(path.sep).some(s => s.startsWith('.') || s === 'node_modules'))
        .filter(rel => !ignored.has(rel.split(path.sep).join('/')) && fs.statSync(path.join(local, rel)).isFile())
        .sort()
        .map(rel => ({local: path.join(local, rel), remote: remote + rel.split(path.sep).join('/')}))
}

/** The files under `dir` that .gitignore excludes, relative to it; none when git does not track `dir` or ignores it as a whole. */
function gitIgnored(dir) {
    const git = (...a) => execFileSync('git', ['-C', dir, ...a], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']})
    try {
        git('rev-parse', '--is-inside-work-tree')
    } catch { return new Set() }
    try {
        git('check-ignore', '-q', '.')
        return new Set() // the folder itself is ignored (a build output): upload all of it
    } catch { /* not ignored: exit code 1 */ }
    return new Set(git('ls-files', '--others', '--ignored', '--exclude-standard', '-z', '.').split('\0').filter(Boolean))
}

/** The scope of a remote path: `s/<slug>`, `p/<name>`, `b/<repo>/<ref>` (as the worker's scopeOf); an a/ folder's files: `a/<id>`. */
function scopeOf(remote) { return folder ? `a/${folder.id}` : remote.split('/').slice(0, remote.startsWith('b/') ? 3 : 2).join('/') }

/** `files` (all s/, b/ or p/) in groups for one POST each: one scope (`s/<slug>`, `p/<name>`, `b/<repo>/<ref>`), up to BATCH_BYTES and BATCH_FILES. */
function batches(list) {
    const out = []
    let group = [], bytes = 0, scope = ''
    for (const f of list) {
        const s = scopeOf(f.remote)
        // the first request goes alone (it claims the folder): a small one
        if (group.length && (s !== scope || bytes + size(f) > BATCH_BYTES || group.length >= (out.length ? BATCH_FILES : FIRST_FILES))) {
            out.push(group)
            group = []
            bytes = 0
        }
        group.push(f)
        bytes += size(f)
        scope = s
    }
    if (group.length) out.push(group)
    return out
}

/**
 * A request, again after a network error or a 5xx (a 503's Retry-After, else 1, 2, 4 s): 4 tries. Only for requests that
 * do the same thing when repeated (a file's bytes to its path, an a/ folder's declare).
 */
async function withRetry(send) {
    for (let attempt = 0; ; attempt++) {
        let res
        try {
            res = await send()
        } catch (e) {
            if (attempt >= 3) throw e
            await new Promise(r => setTimeout(r, 1000 * 2 ** attempt))
            continue
        }
        if (res.ok || res.status < 500 || attempt >= 3) return res
        const wait = Number(res.headers.get('retry-after')) || 2 ** attempt
        await new Promise(r => setTimeout(r, 1000 * Math.min(wait, 30)))
    }
}

/** One POST of a group from batches(): each file a part named by its path under the scope. */
async function uploadMany(group) {
    const scope = scopeOf(group[0].remote)
    const form = new FormData()
    // the part's name: the path under the scope (an a/ folder's files: their remote is that path)
    for (const f of group) form.append(folder ? f.remote : f.remote.slice(scope.length + 1), new Blob([f.content ?? fs.readFileSync(f.local)]), path.basename(f.remote))
    const url = `${api}/api/v1/uploads/${scope.split('/').map(encodeURIComponent).join('/')}/`
    const res = await withRetry(() => fetch(url, {method: 'POST', headers: {authorization: `Bearer ${key}`, ...by}, body: form}))
    if (res.ok) return res.json()
    throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
}

async function upload(f) {
    const body = f.content ?? fs.readFileSync(f.local)
    const staff = /^(samples|e2e)\//.test(f.remote)
    const remote = f.remote.split('/').map(encodeURIComponent).join('/')
    const url = drive ? `${api}/api/v1/drive/items/${drive.id}/${remote}`
        : folder ? `${api}/api/v1/uploads/a/${folder.id}/${remote}`
            : `${api}/api/v1/${staff ? 'buckets' : 'uploads'}/${remote}`
    const headers = {authorization: `Bearer ${key}`, ...by}
    if (staff || folder || f.remote.startsWith('a/')) headers['x-content-sha256'] = crypto.createHash('sha256').update(body).digest('hex')
    if (body.length > ONE_REQUEST_BYTES) return uploadParts(url, headers, body)
    const res = await withRetry(() => fetch(url, {method: 'PUT', headers, body}))
    if (res.ok) return res.json()
    throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
}

/**
 * A file over one request, in parts (services/cloud/src/parts.ts): a start with the PUT's headers, the parts (3 at a time,
 * each retried), then the complete with the PUT's headers again; the answer is the PUT's. A failed upload is dropped.
 */
async function uploadParts(url, headers, body) {
    const at = url + (url.includes('?') ? '&' : '?')
    const answer = async(res) => {
        if (res.ok) return res.json()
        throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
    }
    const started = await answer(await withRetry(() => fetch(`${at}upload=start&size=${body.length}`, {method: 'PUT', headers})))
    if (!started.upload) return started // nothing to send: the PUT's own answer (an a/ file that is there already)
    const partsUrl = `${at}upload=${encodeURIComponent(started.upload)}`
    try {
        const parts = Array.from({length: started.part_count}, (_, i) => ({part: i + 1, etag: ''}))
        let next = 0
        await Promise.all(Array.from({length: Math.min(3, parts.length)}, async() => {
            while (next < parts.length) {
                const p = parts[next++]
                const bytes = body.subarray((p.part - 1) * started.part_size, p.part * started.part_size)
                p.etag = (await answer(await withRetry(() => fetch(`${partsUrl}&part=${p.part}`, {method: 'PUT', headers: {authorization: headers.authorization}, body: bytes})))).etag
            }
        }))
        // not retried: a complete that went through has used the parts. The body as bytes, so fetch adds no text Content-Type
        // (the file's type comes from its extension, else from the Content-Type of the PUT's headers)
        return await answer(await fetch(`${partsUrl}&complete`, {method: 'PUT', headers, body: new TextEncoder().encode(JSON.stringify({parts}))}))
    } catch (e) {
        await fetch(partsUrl, {method: 'DELETE', headers: {authorization: headers.authorization}}).catch(() => undefined)
        throw e
    }
}

/** One JSON call to the API with the key. */
async function call(method, route, body, {retry = false} = {}) {
    const send = () => fetch(api + route, {method, headers: {authorization: `Bearer ${key}`, ...(body ? {'content-type': 'application/json'} : {})}, body: body ? JSON.stringify(body) : undefined})
    const res = retry ? await withRetry(send) : await send()
    if (!res.ok) usage(`${method} ${route}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
    return res.json()
}

function size(f) {
    return f.content ? f.content.length : fs.statSync(f.local).size
}

async function parallel(items, fn) {
    let i = 0
    await Promise.all(Array.from({length: Math.min(concurrency, items.length)}, async() => {
        while (i < items.length) await fn(items[i++])
    }))
}

/** TP_CLOUD_* from the environment, else from ENV_FILE (where the access link's agents.md says to save the key). */
function readEnv() {
    const out = {TP_CLOUD_KEY: process.env.TP_CLOUD_KEY, TP_CLOUD_API: process.env.TP_CLOUD_API}
    if (fs.existsSync(ENV_FILE)) {
        for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
            const m = line.match(/^\s*(TP_CLOUD_\w+)\s*=\s*(.*?)\s*$/)
            if (m && !out[m[1]]) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
        }
    }
    return out
}

function usage(message) {
    if (message) console.error(message + '\n')
    console.error(fs.readFileSync(import.meta.filename, 'utf8').split('\n').filter(l => l.startsWith('//')).slice(0, 17).map(l => l.slice(3)).join('\n'))
    process.exit(1)
}
