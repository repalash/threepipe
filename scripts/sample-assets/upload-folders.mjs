// Uploads what a catalog build made in <out> (build-catalog.mjs's lists, rocketbox/rocketbox.mjs): each asset's copied
// files as its a/ folder of threepipe cloud (<out>/a/<id>/, a-folders.mjs), and the previews to p/samples/
// (<out>/p/samples/). Nothing goes to the samples bucket.
//
//   npm run assets -- upload --out <out> [--apply] [--previews-only] [--folders-only] [--jobs 4]
//
// Without --apply it checks and says what it would upload: every a/ folder a row's files use is in <out>/a/<id>/, and
// its files hash to that id (as the server computes it): each upload's answer must be that id too, else it stops. The
// a/ folders need the cloud's a/ folders (PR #327) deployed, and cloud-upload.mjs with --folder. Then
// `npm run assets -- insert --out <out> --remote --apply` writes the rows. The key: ~/.config/threepipe-cloud/.env, as
// cloud:upload reads it.
import {execFile, execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs, promisify} from 'node:util'
import {A_FOLDER_ID_HEX, FILES, folderId, sha256} from './a-folders.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string'},
    apply: {type: 'boolean', default: false},
    'previews-only': {type: 'boolean', default: false},
    'folders-only': {type: 'boolean', default: false},
    jobs: {type: 'string', default: '4'}, // folders uploaded at once
}})
if (!args.out) throw new Error('--out <dir with catalog.json> is needed')
const UPLOAD = path.join(import.meta.dirname, '../cloud-upload.mjs')
// a build with rows (catalog.json) uploads the folders its rows use; one without (patch-generators --build) all of <out>/a/
const catalogFile = path.join(args.out, 'catalog.json')
const catalog = fs.existsSync(catalogFile) ? JSON.parse(fs.readFileSync(catalogFile, 'utf8')) : {rows: []}

// the a/ folders the rows use (their url, every file, and a map set's maps: a material file names them in its own
// folder), each checked against its files on disk
const FOLDER = new RegExp(`^${FILES}/a/([0-9a-f]{${A_FOLDER_ID_HEX}})/`)
const ids = new Set()
for (const row of catalog.rows) {
    const files = JSON.parse(row.metadata ?? '{}').files ?? []
    for (const url of [row.url, ...files.flatMap(f => [f.url, ...Object.values(f.map_urls ?? {})])]) {
        const m = url && FOLDER.exec(url)
        if (m) ids.add(m[1])
    }
}
if (!fs.existsSync(catalogFile) && fs.existsSync(path.join(args.out, 'a'))) for (const id of fs.readdirSync(path.join(args.out, 'a'))) ids.add(id)
let bytes = 0
// --previews-only uploads no folder: the rows' folders are checked by the upload that sends them (and by the insert,
// which asks for every URL), so they need not be on disk here (a staging folder cleared after its upload)
for (const id of args['previews-only'] ? [] : ids) {
    const dir = path.join(args.out, 'a', id)
    if (!fs.existsSync(dir)) throw new Error(`a/${id}: not in ${args.out}/a/: build again`)
    const files = fs.readdirSync(dir, {recursive: true, withFileTypes: true}).filter(f => f.isFile()).map(f => {
        const file = path.join(f.parentPath, f.name)
        const body = fs.readFileSync(file)
        return {path: path.relative(dir, file).split(path.sep).join('/'), sha256: sha256(body), size: body.length}
    })
    bytes += files.reduce((n, f) => n + f.size, 0)
    if (folderId(files) !== id) throw new Error(`a/${id}: its files have the id ${folderId(files)}: build again`)
}
const previews = path.join(args.out, 'p/samples')
console.log(`${catalog.rows.length} rows: ${ids.size} a/ folders, ${(bytes / 1e6).toFixed(0)} MB; previews in ${previews}${fs.existsSync(previews) ? '' : ' (none)'}`)
if (!args.apply) {
    console.log('checked; nothing uploaded (--apply uploads)')
    process.exit(0)
}

// a/ folders come with cloud PR #327 (`cloud:upload -- <folder> a/ --folder`): without it the files would go up one by one
// as a/<name>, at other URLs than the rows have
if (!args['previews-only'] && ids.size && !fs.readFileSync(UPLOAD, 'utf8').includes("'--folder'")) {
    console.error(`${path.relative(process.cwd(), UPLOAD)} has no a/ folders yet (--folder): merge the cloud's a/ folders (#327) first, or upload only the previews (--previews-only)`)
    process.exit(1)
}
const upload = (...a) => execFileSync(process.execPath, [UPLOAD, ...a], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})
const uploadAsync = promisify(execFile)
if (!args['previews-only']) {
    let done = 0
    const queue = [...ids]
    // a few folders at once: a folder is a process and two or three requests, so thousands one by one take hours. The first
    // error empties the queue: the folders on their way finish, and the run ends with it
    await Promise.all(Array.from({length: Math.max(1, parseInt(args.jobs) || 1)}, async() => {
        while (queue.length) {
            const id = queue.shift()
            try {
                const {stdout: out} = await uploadAsync(process.execPath, [UPLOAD, path.join(args.out, 'a', id), 'a/', '--folder'], {encoding: 'utf8', maxBuffer: 1 << 24})
                const url = /The folder: (\S+)/.exec(out)?.[1]
                if (url !== `${FILES}/a/${id}/`) throw new Error(`a/${id}: the upload answered ${url ?? out.slice(-300)}`)
            } catch (e) {
                queue.length = 0
                throw e
            }
            if (++done % 50 === 0 || done === ids.size) console.log(`  ${done} of ${ids.size} folders`)
        }
    }))
}
// an empty previews folder (nothing rendered yet: a/ folders first, for the render page to load): nothing to upload
const anyPreview = fs.existsSync(previews) && fs.readdirSync(previews, {recursive: true}).some(f => fs.statSync(path.join(previews, String(f))).isFile())
if (!args['folders-only'] && anyPreview) {
    // previews: thumbnails, videos, the sources' images and the parts' texture thumbnails; they can be redone
    console.log(upload(previews, 'p/samples/').split('\n').slice(-3).join('\n'))
}
console.log(`uploaded; now: npm run assets -- insert --out ${args.out} --remote --apply`)
