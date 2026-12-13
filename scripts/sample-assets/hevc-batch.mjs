// The Safari videos (video-<size>-alpha.mov, HEVC with alpha) of rendered assets, made on a Mac in batches: render-catalog
// --keep-frames keeps each asset's frames (lossless WebP), and this sends a batch of assets to the Mac as one archive,
// encodes them all there with encode-hevc-alpha.swift (Apple's encoder; Linux has none for HEVC with alpha), brings the
// .mov files back into each asset's preview folder, uploads them, and removes the frames.
//
//   npm run assets:hevc-batch -- --frames tmp/frames --out <render --out> --host <mac on the iJewel relay> [--batch 8]
//                                [--upload] [--watch]
//
// One archive per batch, in parts of --part-mb (16 MB: the relay gives up on a request after about 90 s), every relay call retried with backoff; a
// command the relay did not confirm is looked up in `ij job` (by a marker in it) before it is run again, and the commands
// can run twice without harm. --watch keeps taking batches while render-catalog adds frames, and stops when none came
// for --idle minutes. --upload puts each .mov at its preview URL (files.threepipe.org/<previews>/) as it lands.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'

const {values: args} = parseArgs({options: {
    frames: {type: 'string'},
    out: {type: 'string'},
    host: {type: 'string'},
    batch: {type: 'string', default: '8'},
    upload: {type: 'boolean', default: false},
    watch: {type: 'boolean', default: false},
    idle: {type: 'string', default: '15'},
    'part-mb': {type: 'string', default: '16'}, // the relay answers 502 after about 90 s: parts small enough to go up in that
}})
if (!args.frames || !args.out || !args.host) throw new Error('--frames, --out and --host are needed')
const MAC = '~/threepipe-hevc'
const PART = parseFloat(args['part-mb']) * 1024 * 1024
const QUALITY = ['0.7', '0.9'] // as render-catalog's encodeHevc: colour and alpha
const UPLOAD = path.join(import.meta.dirname, '../cloud-upload.mjs')
const tmp = path.join(path.dirname(path.resolve(args.frames)), 'hevc-batch-tmp')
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
const ready = () => !fs.existsSync(args.frames) ? [] : fs.readdirSync(args.frames).filter(n => fs.existsSync(path.join(args.frames, n, 'meta.json'))).sort()

async function runBatch(names) {
    const id = `b${Date.now().toString(36)}`
    const metas = names.map(n => JSON.parse(fs.readFileSync(path.join(args.frames, n, 'meta.json'), 'utf8')))
    fs.rmSync(tmp, {recursive: true, force: true})
    fs.mkdirSync(tmp, {recursive: true})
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
    const encodes = metas.flatMap(m => m.sizes.map(s => `[ -s out/${m.name}/video-${s}-alpha.mov ] || { mkdir -p out/${m.name} && ../encode-hevc-alpha ${m.name} out/${m.name}/video-${s}-alpha.mov ${QUALITY.join(' ')} ${s}; }`))
    await onMac(`${id}-encode`, `cd ${MAC}/${id} && { [ -d ${names[0]} ] || cat frames.tar.part-* | tar xf -; } && ${encodes.join(' && ')} && tar cf out.tar -C out .`, 3600)
    const back = path.join(tmp, 'out.tar')
    await retry(`${id} get`, () => {
        const fd = fs.openSync(back, 'w')
        try {
            execFileSync('ij', ['get', `${MAC}/${id}/out.tar`], {stdio: ['ignore', fd, 'pipe']})
            return {ok: true}
        } catch (e) { return {ok: false, out: String(e.message)} } finally { fs.closeSync(fd) }
    })
    const unpacked = path.join(tmp, 'out')
    fs.mkdirSync(unpacked, {recursive: true})
    execFileSync('tar', ['xf', back, '-C', unpacked])
    let made = 0
    for (const m of metas) {
        const dir = path.join(args.out, m.previews)
        for (const s of m.sizes) {
            const file = path.join(unpacked, m.name, `video-${s}-alpha.mov`)
            if (!fs.existsSync(file) || !fs.statSync(file).size) throw new Error(`${id}: no ${m.name} video-${s}-alpha.mov came back`)
            fs.copyFileSync(file, path.join(dir, `video-${s}-alpha.mov`))
            if (args.upload) await retry(`upload ${m.name} ${s}`, () => {
                try {
                    execFileSync(process.execPath, [UPLOAD, path.join(dir, `video-${s}-alpha.mov`), `${m.previews}/video-${s}-alpha.mov`], {stdio: ['ignore', 'pipe', 'pipe']})
                    return {ok: true}
                } catch (e) { return {ok: false, out: `${e.stderr ?? ''}${e.message}`} }
            }, 5)
            made++
        }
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
