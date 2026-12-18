// The Safari videos (video-<size>-alpha.mov, HEVC with alpha) of rendered assets, made on a Mac in batches: render-catalog
// --keep-frames keeps each asset's frames (lossless WebP), and this sends a batch of assets to the Mac as one archive,
// encodes them all there with encode-hevc-alpha.swift (Apple's encoder; Linux has none for HEVC with alpha), brings the
// .mov files back into each asset's preview folder, uploads them, and removes the frames.
//
//   npm run assets -- hevc-batch --frames tmp/frames --out <render --out> --host <mac on the iJewel relay> [--batch 8]
//                                [--upload] [--watch]
//
// One archive per batch, in parts of --part-mb (16 MB: the relay gives up on a request after about 90 s), every relay call retried with backoff; a
// command the relay did not confirm is looked up in `ij job` (by a marker in it) before it is run again, and the commands
// can run twice without harm. --watch keeps taking batches while render-catalog adds frames, and stops when none came
// for --idle minutes. --upload puts each .mov at its preview URL (files.threepipe.org/<previews>/) as it lands.
import {execFileSync} from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {setUrls} from './previews.mjs'

const {values: args} = parseArgs({options: {
    frames: {type: 'string'},
    out: {type: 'string'},
    host: {type: 'string'},
    batch: {type: 'string', default: '8'},
    upload: {type: 'boolean', default: false},
    watch: {type: 'boolean', default: false},
    idle: {type: 'string', default: '15'},
    'part-mb': {type: 'string', default: '16'}, // the relay answers 502 after about 90 s: parts small enough to go up in that
    // the frames go to the Mac through threepipe cloud instead of the relay (a slow relay: 0.07 MB/s up, while the Mac
    // downloads at MB/s): each asset's frames as <via-cloud>/<name>/frames.tar (a b/ or s/ path, public), fetched there
    // with curl and deleted from the cloud once its .mov files are up. The cloud key stays here.
    'via-cloud': {type: 'string'},
    'done-file': {type: 'string'},
    parallel: {type: 'string', default: '4'}, // --via-cloud: assets encoded at once on the Mac
    shard: {type: 'string', default: '0/1'}, // i/n: this worker takes every n-th asset (several workers at once) // the names whose .mov files are all on the CDN, one a line
}})
if (!args.frames || !args.out || !args.host) throw new Error('--frames, --out and --host are needed')
const MAC = '~/threepipe-hevc'
const PART = parseFloat(args['part-mb']) * 1024 * 1024
const QUALITY = ['0.7', '0.9'] // as render-catalog's encodeHevc: colour and alpha
const UPLOAD = path.join(import.meta.dirname, '../cloud-upload.mjs')
const FILES = 'https://files.threepipe.org'

/** The cloud key (as cloud-upload.mjs reads it), for removing the frames after: never printed, never sent to the Mac */
function cloudKey() {
    if (process.env.TP_CLOUD_KEY) return process.env.TP_CLOUD_KEY
    const file = path.join(process.env.HOME, '.config/threepipe-cloud/.env')
    return /^TP_CLOUD_KEY\s*=\s*(.+)$/m.exec(fs.readFileSync(file, 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
}

/** A file on the files host answers 200 with this size */
async function onCdn(url, size) {
    for (let i = 0; i < 6; i++) {
        const res = await fetch(url, {method: 'HEAD', cache: 'no-store'}).catch(() => null)
        if (res?.ok && parseInt(res.headers.get('content-length')) === size) return true
        await sleep(5000 * (i + 1))
    }
    return false
}

/** One file to the cloud, at `remote`, then checked on the CDN */
async function cloudPut(file, remote) {
    await retry(`upload ${remote}`, () => {
        try {
            execFileSync(process.execPath, [UPLOAD, file, remote], {stdio: ['ignore', 'pipe', 'pipe']})
            return {ok: true}
        } catch (e) { return {ok: false, out: `${e.stderr ?? ''}${e.message}`} }
    }, 5)
    if (!await onCdn(`${FILES}/${remote}`, fs.statSync(file).size)) throw new Error(`${remote}: not on the CDN with its size after the upload`)
}
const tmp = path.join(path.dirname(path.resolve(args.frames)), `hevc-batch-tmp-${args.shard.replace('/', 'of')}`)
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

/** One relay call; its output, and whether it failed */
function ij(argv, input) {
    try {
        const fd = input ? fs.openSync(input, 'r') : 'ignore'
        try {
            return {ok: true, out: execFileSync('ij', argv, {encoding: 'utf8', maxBuffer: 1 << 26, stdio: [fd, 'pipe', 'pipe']})}
        } finally { if (input) fs.closeSync(fd) }
    } catch (e) {
        return {ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}${e.message}`}
    }
}

/** A relay call again and again, waiting longer each time, until it works */
async function retry(what, fn, tries = 8) {
    for (let i = 0; ; i++) {
        const r = fn()
        if (r.ok) return r.out
        if (i >= tries - 1) throw new Error(`${what}: ${r.out.slice(-300)}`)
        const wait = Math.min(120_000, 5000 * 2 ** i)
        log(`${what} failed (${r.out.trim().split('\n').pop().slice(0, 120)}), again in ${wait / 1000} s`)
        await sleep(wait)
    }
}

/**
 * A command on the Mac, also when the relay runs it as a job or does not confirm it started: `marker` (unique, at the
 * start of the command) finds it in `ij job` before it is run again. The command must be safe to run twice.
 */
async function onMac(marker, command, seconds = 900) {
    const full = `: ${marker}; ${command}`
    for (let attempt = 0; attempt < 6; attempt++) {
        let r = ij(['-t', String(seconds), '--wait', '25', full])
        let id = /job ([0-9a-f]{6,})/.exec(r.out)?.[1]
        if (!r.ok && !id) {
            // did it start? the job list shows the start of each command
            const list = await retry('ij job', () => ij(['job']))
            id = list.split('\n').find(l => l.includes(marker))?.trim().split(/\s+/)[0]
        }
        if (id) {
            for (;;) {
                const j = ij(['job', id])
                if (j.ok && !/\brunning\b/.test(j.out)) { r = j; break }
                await sleep(10_000)
            }
            if (/exited 0/.test(r.out)) return r.out
            if (/exited [1-9]/.test(r.out)) throw new Error(`${marker} on the Mac: ${r.out.slice(-400)}`)
        } else if (r.ok) return r.out
        const wait = Math.min(120_000, 10_000 * 2 ** attempt)
        log(`${marker}: no answer (${r.out.trim().split('\n').pop().slice(0, 120)}), again in ${wait / 1000} s`)
        await sleep(wait)
    }
    throw new Error(`${marker}: the Mac did not run it`)
}

/** The encoder on the Mac, compiled again when its source changed */
async function prepare() {
    const source = path.join(import.meta.dirname, 'encode-hevc-alpha.swift')
    await onMac('hevc-prepare', `mkdir -p ${MAC}`, 60)
    await retry('put the encoder', () => ij(['put', `${MAC}/encode-hevc-alpha.swift`], source))
    await onMac('hevc-compile', `cd ${MAC} && { [ encode-hevc-alpha -nt encode-hevc-alpha.swift ] || swiftc encode-hevc-alpha.swift -o encode-hevc-alpha; }`, 900)
}

/** The assets whose frames are complete (render-catalog writes meta.json last) */
const [shardI, shardN] = args.shard.split('/').map(Number)
const inShard = name => parseInt(sha256(name).slice(0, 8), 16) % shardN === shardI
const ready = () => !fs.existsSync(args.frames) ? [] : fs.readdirSync(args.frames).filter(n => inShard(n) && fs.existsSync(path.join(args.frames, n, 'meta.json'))).sort()

async function runBatch(names) {
    const id = `b${Date.now().toString(36)}`
    const metas = names.map(n => JSON.parse(fs.readFileSync(path.join(args.frames, n, 'meta.json'), 'utf8')))
    fs.rmSync(tmp, {recursive: true, force: true})
    fs.mkdirSync(tmp, {recursive: true})
    const encode = (m, s) => `../encode-hevc-alpha ${m.name} out/${m.name}/video-${s}-alpha.mov ${QUALITY.join(' ')} ${s}`
    if (args['via-cloud']) {
        // each asset's frames to the cloud; the Mac fetches, encodes and deletes them one asset at a time
        for (const m of metas) {
            const tarFile = path.join(tmp, `${m.name}.tar`)
            execFileSync('tar', ['cf', tarFile, '-C', args.frames, m.name])
            await cloudPut(tarFile, `${args['via-cloud']}/${m.name}/frames.tar`)
            fs.rmSync(tarFile)
        }
        log(`${id}: ${names.length} assets' frames on the cloud`)
        await onMac(`${id}-dir`, `mkdir -p ${MAC}/${id}`, 60)
        const done = m => m.sizes.map(s => `[ -s out/${m.name}/video-${s}-alpha.mov ]`).join(' && ')
        const steps = metas.map(m => `{ { ${done(m)}; } || ` +
            `{ curl -sSfL --retry 5 -o ${m.name}.tar ${FILES}/${args['via-cloud']}/${m.name}/frames.tar && tar xf ${m.name}.tar && rm ${m.name}.tar && mkdir -p out/${m.name} && ` +
            `${m.sizes.map(s => encode(m, s)).join(' && ')} && rm -rf ${m.name}; }; }`)
        // the encoder uses one core: --parallel assets at once, then every output is checked (a background job's failure
        // does not stop the others)
        const parallel = parseInt(args.parallel)
        const groups = Array.from({length: Math.ceil(steps.length / parallel)}, (_, i) => steps.slice(i * parallel, (i + 1) * parallel).map(c => `( ${c} ) &`).join(' ') + ' wait')
        await onMac(`${id}-encode`, `cd ${MAC}/${id} && { ${groups.join('; ')}; } && ${metas.map(done).join(' && ')} && tar cf out.tar --exclude '*.sb-*' -C out .`, 3600)
    } else {
    // one archive of the batch, in parts
    const tar = path.join(tmp, 'frames.tar')
    execFileSync('tar', ['cf', tar, '-C', args.frames, ...names])
    const bytes = fs.statSync(tar).size
    execFileSync('split', ['-b', String(PART), tar, `${tar}.part-`])
    fs.rmSync(tar)
    const parts = fs.readdirSync(tmp).filter(f => f.startsWith('frames.tar.part-')).sort()
    log(`${id}: ${names.length} assets, ${(bytes / 1e6).toFixed(0)} MB in ${parts.length} parts`)
    await onMac(`${id}-dir`, `rm -rf ${MAC}/${id} && mkdir -p ${MAC}/${id}`, 60)
    for (const part of parts) await retry(`${id} ${part}`, () => ij(['put', `${MAC}/${id}/${part}`], path.join(tmp, part)))
    // every asset and size; an existing output is kept, so the command can run again
    const encodes = metas.flatMap(m => m.sizes.map(s => `[ -s out/${m.name}/video-${s}-alpha.mov ] || { mkdir -p out/${m.name} && ${encode(m, s)}; }`))
    await onMac(`${id}-encode`, `cd ${MAC}/${id} && { [ -d ${names[0]} ] || cat frames.tar.part-* | tar xf -; } && ${encodes.join(' && ')} && tar cf out.tar --exclude '*.sb-*' -C out .`, 3600)
    }
    // back in small parts, each checked against its size and sha256 on the Mac: a long `ij get` can end early with exit 0
    const back = path.join(tmp, 'out.tar')
    const listing = await onMac(`${id}-split`, `cd ${MAC}/${id} && rm -f out.part-* && split -b 1m out.tar out.part- && for f in out.part-*; do echo "PART $f $(stat -f%z $f) $(shasum -a 256 $f | cut -c1-64)"; done`, 120)
    const backParts = [...listing.matchAll(/^PART (out\.part-\w+) (\d+) ([0-9a-f]{64})$/gm)].map(m => ({name: m[1], size: +m[2], sha: m[3]}))
    if (!backParts.length) throw new Error(`${id}: no parts of out.tar listed: ${listing.slice(-200)}`)
    fs.writeFileSync(back, '')
    for (const part of backParts) {
        const file = path.join(tmp, part.name)
        await retry(`${id} get ${part.name}`, () => {
            const fd = fs.openSync(file, 'w')
            try {
                execFileSync('ij', ['get', `${MAC}/${id}/${part.name}`], {stdio: ['ignore', fd, 'pipe']})
            } catch (e) { return {ok: false, out: String(e.message)} } finally { fs.closeSync(fd) }
            const bytes = fs.readFileSync(file)
            return bytes.length === part.size && sha256(bytes) === part.sha ? {ok: true} : {ok: false, out: `${bytes.length} of ${part.size} bytes, or another sha256`}
        })
        fs.appendFileSync(back, fs.readFileSync(file))
        fs.rmSync(file)
    }
    const unpacked = path.join(tmp, 'out')
    fs.mkdirSync(unpacked, {recursive: true})
    // -m: no times set (a mounted folder can refuse them on `.`)
    execFileSync('tar', ['xmf', back, '-C', unpacked])
    let made = 0
    for (const m of metas) {
        const dir = path.join(args.out, m.previews)
        for (const s of m.sizes) {
            const file = path.join(unpacked, m.name, `video-${s}-alpha.mov`)
            if (!fs.existsSync(file) || !fs.statSync(file).size) throw new Error(`${id}: no ${m.name} video-${s}-alpha.mov came back`)
            fs.copyFileSync(file, path.join(dir, `video-${s}-alpha.mov`))
            if (args.upload) await cloudPut(path.join(dir, `video-${s}-alpha.mov`), `${m.previews}/video-${s}-alpha.mov`)
            made++
        }
        if (args['via-cloud']) {
            const res = await fetch(`https://cloud.threepipe.org/api/v1/uploads/${args['via-cloud']}/${m.name}/frames.tar`, {method: 'DELETE', headers: {authorization: `Bearer ${cloudKey()}`}})
            if (!res.ok) log(`${m.name}: the frames stay on the cloud (${res.status})`)
        }
        if (args['done-file']) fs.appendFileSync(args['done-file'], m.name + '\n')
        // the render's marker says it has its Safari videos now
        const marker = path.join(dir, '.rendered')
        if (fs.existsSync(marker)) fs.writeFileSync(marker, JSON.stringify({...JSON.parse(fs.readFileSync(marker, 'utf8')), hevc: true}))
        fs.rmSync(path.join(args.frames, m.name), {recursive: true, force: true})
    }
    await onMac(`${id}-clean`, `rm -rf ${MAC}/${id}`, 60).catch(e => log(`${id}: the Mac's folder stays: ${e.message.slice(0, 100)}`))
    fs.rmSync(tmp, {recursive: true, force: true})
    log(`${id}: ${made} .mov files${args.upload ? ', uploaded' : ''}: ${names.join(' ')}`)
    return made
}

execFileSync('ij', ['use', args.host], {stdio: 'ignore'})
await prepare()
let total = 0, idleSince = Date.now()
for (;;) {
    const names = ready().slice(0, parseInt(args.batch))
    if (names.length) {
        total += await runBatch(names)
        idleSince = Date.now()
        continue
    }
    if (!args.watch || Date.now() - idleSince > parseFloat(args.idle) * 60_000) break
    await sleep(30_000)
}
log(`done: ${total} .mov files`)
// the rows of <out>/catalog.json get the .mov files in metadata.videos (setUrls reads the folders), as a render would: an
// insert advertises only what the row lists. A render-catalog run still going writes its catalog.json at its end, from
// the folders too.
const catalogPath = path.join(args.out, 'catalog.json')
if (total && fs.existsSync(catalogPath)) {
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
    for (const row of catalog.rows) if (row.previews && fs.existsSync(path.join(args.out, row.previews))) setUrls(row, path.join(args.out, row.previews))
    fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2))
    log(`${catalogPath}: the rows' videos from their folders`)
}
