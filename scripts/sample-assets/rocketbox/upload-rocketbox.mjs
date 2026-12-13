// Uploads what rocketbox.mjs made: each asset's files as its a/ folder of threepipe cloud, and the previews to p/samples/.
// Run it after the catalog deploy and the a/ folders (cloud PR #327: `npm run cloud:upload -- <folder> a/ --folder`).
//
//   npm run assets:rocketbox-upload -- [--out tmp/rocketbox/rows] [--apply] [--previews-only] [--folders-only]
//
// Without --apply it checks and says what it would upload. The a/ folder ids are in the rows' URLs already (rocketbox.mjs
// computes them from the manifest, as the server does): each upload's answer must be that id, else it stops. Then
// `npm run assets:insert -- --out <out> --remote --apply` writes the rows. The key: ~/.config/threepipe-cloud/.env, as
// cloud:upload reads it.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {folderId, sha256, SOURCE} from './lib.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string', default: 'tmp/rocketbox/rows'},
    apply: {type: 'boolean', default: false},
    'previews-only': {type: 'boolean', default: false},
    'folders-only': {type: 'boolean', default: false},
}})
const FILES = 'https://files.threepipe.org'
const UPLOAD = path.join(import.meta.dirname, '../../cloud-upload.mjs')
const catalog = JSON.parse(fs.readFileSync(path.join(args.out, 'catalog.json'), 'utf8'))

// the a/ folders the rows use, each checked against its files on disk
const ids = new Set()
for (const row of catalog.rows) {
    for (const f of JSON.parse(row.metadata).files ?? []) {
        const m = new RegExp(`^${FILES}/a/([0-9a-f]{8})/`).exec(f.url)
        if (!m) throw new Error(`${row.name}: ${f.url} is not an a/ folder's file`)
        ids.add(m[1])
    }
}
let bytes = 0
for (const id of ids) {
    const dir = path.join(args.out, 'a', id)
    const files = fs.readdirSync(dir).map(name => {
        const body = fs.readFileSync(path.join(dir, name))
        return {path: name, sha256: sha256(body), size: body.length}
    })
    bytes += files.reduce((n, f) => n + f.size, 0)
    if (folderId(files) !== id) throw new Error(`a/${id}: its files have the id ${folderId(files)}: rebuild the rows`)
}
const previews = path.join(args.out, 'p/samples', SOURCE)
console.log(`${catalog.rows.length} rows: ${ids.size} a/ folders, ${(bytes / 1e6).toFixed(0)} MB; previews in ${previews}`)
if (!args.apply) {
    console.log('checked; nothing uploaded (--apply uploads)')
    process.exit(0)
}

// a/ folders come with cloud PR #327 (`cloud:upload -- <folder> a/ --folder`): without it the files would go up one by one
// as a/<name>, at other URLs than the rows have
if (!args['previews-only'] && !fs.readFileSync(UPLOAD, 'utf8').includes("'--folder'")) {
    console.error(`${path.relative(process.cwd(), UPLOAD)} has no a/ folders yet (--folder): merge the cloud's a/ folders (#327) first, or upload only the previews (--previews-only)`)
    process.exit(1)
}
const upload = (...a) => execFileSync(process.execPath, [UPLOAD, ...a], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})
if (!args['previews-only']) {
    let done = 0
    for (const id of ids) {
        const out = upload(path.join(args.out, 'a', id), 'a/', '--folder')
        const url = /The folder: (\S+)/.exec(out)?.[1]
        if (url !== `${FILES}/a/${id}/`) throw new Error(`a/${id}: the upload answered ${url ?? out.slice(-300)}`)
        if (++done % 50 === 0 || done === ids.size) console.log(`  ${done} of ${ids.size} folders`)
    }
}
if (!args['folders-only']) {
    // previews: thumbnails, videos and the source's images; they can be redone
    console.log(upload(previews, `p/samples/${SOURCE}/`).split('\n').slice(-3).join('\n'))
    // the texture thumbnails of the parts are in p/samples/<source>/textures/ (in the same folder)
}
console.log('uploaded; now: npm run assets:insert -- --out', args.out, '--remote --apply')
