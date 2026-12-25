// Renders the thumbnail and the turntable video of each model in catalog.json with threepipe, on a browser with a real GPU.
//
//   aibox browser                                  on the Mac: the GPU browser (its URL is in ~/.aibox/host/browser.url)
//   npm run dev -- --host 0.0.0.0 --port 8805      here: serves examples/_render-model
//   npm run assets -- render --out /tmp/models-out --page <dev server URL> --models <URL of --out, with CORS> [--only A,B] [--force]
//   (--models: where --out is served before the upload; its samples/ and a/<id>/ folders stand in for the files' URLs)
//   (without a GPU: --browser launch --chromium <path> --video 0, for the stills only)
//
//   ffmpeg                                         here: encodes the frames
//
// Writes to the row's folder in <out>/p/samples/, and adds the URLs to catalog.json; rerun to continue:
//   thumb-512.webp, thumb-1024.webp
//   video-<size>-dark.mp4 (#000000), video-<size>-light.mp4 (#ffffff), video-<size>-alpha.webm    a model with no background of its own
//   video-<size>-alpha.mov                                                     the same, for Safari, with --hevc-host
//   video-<size>.mp4                                                           a model with its own background
// `video_url` is video-512-dark.mp4 or video-512.mp4; for the light version replace `-dark` with `-light`. All are in
// `metadata.videos` and `metadata.thumbnails`. Frames come as PNG from a render with twice the pixels of the largest video.
// The driver uses one tab: closing a page restarts the server. Several runs can render at once (each with its own --only
// list: their temporary frames are their own); each rewrites catalog.json, so a last run without --only (it skips what is
// rendered) leaves it with every row's URLs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {parseArgs} from 'node:util'
import sharp from 'sharp'
import {BACKGROUNDS, DONE, DONE_HDRI, setUrls} from './previews.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string', default: 'tmp/models'},
    page: {type: 'string'},
    models: {type: 'string'},
    only: {type: 'string'},
    force: {type: 'boolean', default: false},
    size: {type: 'string', default: '512'},
    video: {type: 'string', default: '3'},
    'video-sizes': {type: 'string', default: '512'}, // `512,1024` is the long render
    'hevc-host': {type: 'string'}, // adds video-<size>-alpha.mov, for Safari: `local` on a Mac, or a Mac on the iJewel relay
    // instead of --hevc-host on the relay: keep each asset's frames (lossless WebP at the largest video size) in this folder
    // for hevc-batch.mjs, which makes the .mov files on the Mac in batches. Over --keep-frames-gb waiting, an asset's frames
    // are not kept (it renders on at full speed; a later --force --keep-frames run of the assets without .mov keeps them)
    'keep-frames': {type: 'string'},
    'keep-frames-gb': {type: 'string', default: '4'},
    browser: {type: 'string', default: 'connect'}, // `launch`: a Chromium here (on a Mac, with Metal), `connect`: the aibox GPU browser
    // `launch` elsewhere: the Chromium at this path (e.g. /opt/pw-browsers/chromium in a cloud session), with SwiftShader on the
    // CPU: slow, so for the stills (`--video 0`) only
    chromium: {type: 'string'},
    // render on SwiftShader (the CPU) without stopping: only for stills where no GPU exists (`--browser launch --chromium`).
    // Otherwise a SwiftShader renderer ends the run: the GPU is gone (a VM's paravirtual GPU crashes after hours and
    // Chrome falls back to software silently)
    'allow-software': {type: 'boolean', default: false},
    ffmpeg: {type: 'string', default: 'ffmpeg'}, // one with libx264 and libvpx
    timeout: {type: 'string', default: '600'},
    'page-settle': {type: 'string', default: '10'}, // a page: seconds after load before its still (a game's loading screen)
    pw: {type: 'string', default: '/tmp/pw'}, // Playwright of the server's version: npm i --prefix /tmp/pw playwright@<version>
    // materials on the studio's shader ball (examples/_render-model/studio.ts) instead of a plain sphere: the ball's file,
    // with its sphere as the part `Surface`; the material is tiled at its real size and also lies on a round mat
    ball: {type: 'string'},
    stand: {type: 'string'}, // the stand's finish, a key of STAND_FINISHES (default studio white)
    // a material's video: a full turn of the light by default; fewer degrees swing it that far to each side and back
    'light-turn': {type: 'string'},
    'light-swing': {type: 'string'}, // `sine` (default: slows at the ends) or `linear` (one speed)
    crf: {type: 'string', default: '18'}, // x264 quality of the MP4s: lower is better and bigger (18 is near transparent)
}})
const FILES = 'https://files.threepipe.org'
const SAMPLES = 'https://samples.threepipe.org'
const FRAME_RATE = 24
const THUMBS = [512, 1024]
const {chromium} = createRequire(import.meta.url)(path.resolve(args.pw, 'node_modules/playwright'))

// The server restarts when a page closes, and its path may change: one connection per model, with the current path.
async function connect() {
    const base = fs.readFileSync(path.join(os.homedir(), '.aibox/host/browser.url'), 'utf8').split('\n')[0].trim().replace(/^ws:\/\/([^/]+).*/, '$1')
    let last
    for (let attempt = 0; attempt < 15; attempt++) {
        try {
            const {wsEndpointPath} = JSON.parse(execFileSync('curl', ['-s', '-m', '5', '-H', 'Host: 127.0.0.1:3145', `http://${base}/json`], {encoding: 'utf8'}))
            return await chromium.connect(`ws://${base}${wsEndpointPath}`, {headers: {Host: '127.0.0.1:3145'}, timeout: 10_000})
        } catch (e) {
            last = e
            await new Promise(resolve => setTimeout(resolve, 2000))
        }
    }
    throw last
}

/**
 * A file of the catalog as the page loads it: before the upload, the copy in --out (served with CORS at --models) for our
 * buckets' URLs (samples, and a/ files and folders of the files host); after it, or without --models, the URL itself.
 */
const localUrl = url => !args.models ? url : url.startsWith(`${SAMPLES}/`) ? `${args.models}/samples/${url.slice(SAMPLES.length + 1)}` :
    url.startsWith(`${FILES}/a/`) ? `${args.models}/a/${url.slice(FILES.length + 3)}` : url

/**
 * The model an animation's preview plays on, {url, format} (the extension to load it with): its preview_on link's model,
 * the row in this catalog.json (its file in --out before an upload) or, for a model outside it, its default file as the
 * catalog (CATALOG_API) lists it (the page picks the loader before it downloads, so it needs the format)
 */
const CATALOG_API = 'https://cloud.threepipe.org'
async function previewModel(row) {
    const key = `${row.source}/${row.name}`
    const to = catalog.links.find(l => l.from_asset === key && l.relation === 'preview_on')?.to_asset
    if (!to) throw new Error(`${key}: an animation needs a preview_on link to the model its preview plays on`)
    const model = catalog.rows.find(r => `${r.source}/${r.name}` === to)
    if (model) {
        const file = JSON.parse(model.metadata ?? '{}').files?.find(f => f.default) ?? {}
        return {url: model.linked ? model.url : localUrl(model.url), format: file.load_as ?? file.format}
    }
    const res = await fetch(`${CATALOG_API}/api/v1/catalog/assets/${to}/files`)
    if (!res.ok) throw new Error(`${key}: its model ${to} answers ${res.status} on ${CATALOG_API}`)
    const file = (await res.json()).files?.find(f => f.is_default)
    if (!file?.url) throw new Error(`${key}: its model ${to} has no default file`)
    return {url: file.url, format: file.load_as ?? file.format}
}

const ffmpeg = (...a) => execFileSync(args.ffmpeg, ['-v', 'error', '-y', ...a], {stdio: ['ignore', 'ignore', 'inherit']})
const FRAMES = ['-framerate', String(FRAME_RATE), '-start_number', '1', '-i']
// a keyframe every second and the index first: a browser can seek without the whole file
const MP4 = ['-c:v', 'libx264', '-crf', args.crf, '-preset', 'veryslow', '-g', String(FRAME_RATE), '-pix_fmt', 'yuv420p', '-movflags', '+faststart']

/** The videos of one model, from its transparent frames: one encode per file. */
function encodeVideos(frames, dir, sizes, hasBackground) {
    const input = path.join(frames, 'frame_%05d.png')
    for (const s of sizes) {
        const scale = `scale=${s}:${s}:flags=lanczos`
        if (hasBackground) {
            ffmpeg(...FRAMES, input, '-vf', scale, ...MP4, path.join(dir, `video-${s}.mp4`))
            continue
        }
        for (const [name, color] of BACKGROUNDS) {
            ffmpeg(...FRAMES, input, '-filter_complex', `color=0x${color}:s=${s}x${s}:r=${FRAME_RATE}[b];[0]${scale}[f];[b][f]overlay=shortest=1`, ...MP4, path.join(dir, `video-${s}-${name}.mp4`))
        }
        ffmpeg(...FRAMES, input, '-vf', scale, '-pix_fmt', 'yuva420p', '-c:v', 'libvpx-vp9', '-crf', '28', '-b:v', '0', '-auto-alt-ref', '0', '-row-mt', '1', '-cpu-used', '1', '-g', String(FRAME_RATE), path.join(dir, `video-${s}-alpha.webm`))
    }
}

const ij = (...a) => execFileSync('ij', a, {encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'pipe']})
const HEVC_DIR = '~/threepipe-hevc'
// this run's own frames, here and on the Mac: several runs (disjoint --only lists) can render at once
const RUN = `run-${process.pid}`
const MAC_RUN = `${HEVC_DIR}/${RUN}`

/** Runs a command on the Mac, also when the relay turns it into a background job. */
async function onMac(command, seconds = 280) {
    let out = ij('-t', String(seconds), '--wait', '25', command)
    const id = /job ([0-9a-f]{6,})/.exec(out)?.[1]
    while (id && /running/.test(out)) {
        await new Promise(resolve => setTimeout(resolve, 5000))
        out = ij('job', id)
    }
    if (/exited [1-9]/.test(out)) throw new Error(`on the Mac: ${out.slice(-300)}`)
    return out
}

const localHevc = () => args['hevc-host'] === 'local'
const LOCAL_ENCODER = path.join(os.tmpdir(), 'encode-hevc-alpha')

/** The encoder on the Mac; it takes minutes to compile there, so once. */
async function prepareMac() {
    const source = path.join(import.meta.dirname, 'encode-hevc-alpha.swift')
    if (localHevc()) {
        if (!fs.existsSync(LOCAL_ENCODER) || fs.statSync(LOCAL_ENCODER).mtimeMs < fs.statSync(source).mtimeMs)
            execFileSync('swiftc', [source, '-o', LOCAL_ENCODER], {stdio: 'inherit'})
        return
    }
    ij('use', args['hevc-host'])
    await onMac(`mkdir -p ${HEVC_DIR}`)
    ijFile(['put', `${HEVC_DIR}/encode-hevc-alpha.swift`], source)
    await onMac(`cd ${HEVC_DIR} && { [ encode-hevc-alpha -nt encode-hevc-alpha.swift ] || swiftc encode-hevc-alpha.swift -o encode-hevc-alpha; }`, 600)
}

/** A verb that takes a file on stdin. */
function ijFile(verb, file) {
    const fd = fs.openSync(file, 'r')
    try {
        return execFileSync('ij', verb, {stdio: [fd, 'pipe', 'pipe'], encoding: 'utf8'})
    } finally {
        fs.closeSync(fd)
    }
}

/** The alpha videos for Safari: the frames at each size go to the Mac, one model and size at a time, and the file comes back. */
async function encodeHevc(frames, dir, sizes) {
    for (const s of sizes) {
        const scaled = path.join(os.tmpdir(), `render-catalog-frames-${RUN}-${s}`)
        fs.rmSync(scaled, {recursive: true, force: true})
        fs.mkdirSync(scaled, {recursive: true})
        ffmpeg(...FRAMES, path.join(frames, 'frame_%05d.png'), '-vf', `scale=${s}:${s}:flags=lanczos`, '-start_number', '1', path.join(scaled, 'f%05d.png'))
        if (localHevc()) {
            execFileSync(LOCAL_ENCODER, [scaled, path.join(dir, `video-${s}-alpha.mov`), '0.7', '0.9'], {stdio: ['ignore', 'ignore', 'inherit']})
            // AVAssetWriter can leave its temporary copies (`.sb-…`) next to the file
            for (const f of fs.readdirSync(dir)) if (f.startsWith(`video-${s}-alpha.mov.sb-`)) fs.rmSync(path.join(dir, f))
            fs.rmSync(scaled, {recursive: true, force: true})
            continue
        }
        const tar = `${scaled}.tar`
        execFileSync('tar', ['cf', tar, '-C', scaled, '.'])
        // in parts: the relay refuses a large upload
        execFileSync('split', ['-b', '32m', tar, `${tar}.part-`])
        await onMac(`rm -rf ${MAC_RUN} && mkdir -p ${MAC_RUN}/frames`)
        const parts = fs.readdirSync(path.dirname(tar)).filter(f => f.startsWith(`${path.basename(tar)}.part-`)).sort()
        for (const part of parts) {
            ijFile(['put', `${MAC_RUN}/frames.tar.${part.split('.part-')[1]}`], path.join(path.dirname(tar), part))
            fs.rmSync(path.join(path.dirname(tar), part))
        }
        await onMac(`cd ${MAC_RUN} && cat frames.tar.* | tar xf - -C frames && ../encode-hevc-alpha frames out.mov 0.7 0.9 && rm -rf frames frames.tar.*`)
        const out = path.join(dir, `video-${s}-alpha.mov`)
        const fd = fs.openSync(out, 'w')
        try {
            execFileSync('ij', ['get', `${MAC_RUN}/out.mov`], {stdio: ['ignore', fd, 'pipe']})
        } finally {
            fs.closeSync(fd)
        }
        fs.rmSync(scaled, {recursive: true, force: true})
        fs.rmSync(tar)
    }
}

/** Bytes in a folder, recursively */
const folderBytes = dir => !fs.existsSync(dir) ? 0 : fs.readdirSync(dir, {recursive: true, withFileTypes: true})
    // hevc-batch.mjs removes an asset's frames while this reads them: a file gone meanwhile counts 0
    .filter(f => f.isFile()).reduce((n, f) => n + (fs.statSync(path.join(f.parentPath, f.name), {throwIfNoEntry: false})?.size ?? 0), 0)

/**
 * The frames of an asset's alpha videos, kept for hevc-batch.mjs: lossless WebP at the largest video size (about half of
 * PNG; the Mac scales them for the smaller sizes), with what the batch needs to know in meta.json.
 */
function keepFrames(frames, row, sizes) {
    const dest = path.join(args['keep-frames'], row.name)
    fs.rmSync(dest, {recursive: true, force: true})
    fs.mkdirSync(dest, {recursive: true})
    const s = Math.max(...sizes)
    ffmpeg(...FRAMES, path.join(frames, 'frame_%05d.png'), '-vf', `scale=${s}:${s}:flags=lanczos`, '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '4', '-start_number', '1', path.join(dest, 'f%05d.webp'))
    fs.writeFileSync(path.join(dest, 'meta.json'), JSON.stringify({name: row.name, previews: row.previews, sizes}))
}


/**
 * The preview files in a folder that a render did not write, by name (file times can lag the clock, or come from the
 * Mac that encoded the HEVC): the stills, and the videos if it made videos. `made`: the names it wrote.
 */
function staleFiles(dir, made, madeVideos) {
    const preview = name => /^thumb(-\d+)?\.webp$/.test(name) || madeVideos && /^(video-\d+(-(dark|light|alpha))?\.(mp4|webm|mov)|preview\.mp4)$/.test(name)
    return fs.readdirSync(dir).filter(name => preview(name) && !made.has(name))
}

/** The names a render writes: the stills, and with frames the videos (one MP4 on its own background, or dark, light and alpha) */
function renderedNames(sizes, frames, hasBackground, hevc) {
    const names = THUMBS.map(t => `thumb-${t}.webp`)
    if (frames) for (const s of sizes) names.push(...hasBackground ? [`video-${s}.mp4`] :
        [...BACKGROUNDS.map(([name]) => `video-${s}-${name}.mp4`), `video-${s}-alpha.webm`, ...hevc ? [`video-${s}-alpha.mov`] : []])
    return new Set(names)
}

const catalogPath = path.join(args.out, 'catalog.json')
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
const only = args.only?.split(',')
const decode = url => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
const failed = []
let rendererChecked = false
/** A render on SwiftShader: the GPU is gone (see --allow-software) */
class SoftwareRenderer extends Error { constructor(renderer) { super(`software renderer: ${renderer}`) } }
let softwareRenderer = false
const sizes = args['video-sizes'].split(',').map(Number)
const frames = path.join(os.tmpdir(), `render-catalog-frames-${RUN}`)
// this run's frame folders (and the alpha videos' scaled copies, <frames>-<size>) go when it ends, whatever ends it: a
// failed last render or a stopped run left them in the temp folder (80 of them, 3.8 GB, filled a disk)
const removeFrames = () => {
    for (const f of fs.readdirSync(os.tmpdir())) if (f === path.basename(frames) || f.startsWith(path.basename(frames) + '-')) fs.rmSync(path.join(os.tmpdir(), f), {recursive: true, force: true})
}
process.on('exit', removeFrames)
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(130))
let done = 0
const size = parseInt(args.size)
// One tab for all models: closing a page restarts the server, so it stays open and goes to the next model.
if (args['hevc-host']) await prepareMac()
let browser, page
let current = ''
/** rejects the current render when the page reports a lost WebGL context, instead of waiting for the timeout */
let contextLost
/** A browser and its one tab; again after a crash, and every RESTART_EVERY assets (a long run leaks: the browser closed after 600 HDRIs) */
async function openBrowser() {
    if (browser) await browser.close().catch(() => {})
    browser = args.browser !== 'launch' ? await connect() :
        // Metal: without it Chromium on a Mac renders with SwiftShader, on the CPU
        process.platform === 'darwin' ? await chromium.launch({channel: 'chromium', args: ['--use-angle=metal']}) :
            await chromium.launch({executablePath: args.chromium, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
    const context = await browser.newContext({viewport: {width: size, height: size}})
    page = await context.newPage()
    await page.exposeFunction('__frame', (name, data) => fs.promises.writeFile(path.join(frames, name), decode(data)))
    page.on('pageerror', e => console.log(`  ${current}: page error: ${String(e.message).slice(0, 200)}`))
    page.on('console', m => {
        if (m.type() === 'error' || m.type() === 'warning') console.log(`  ${current}: ${m.type()}: ${m.text().slice(0, 200)}`)
        // the GPU dropped the page's WebGL context, or stopped linking its shaders (a virtual GPU does after hours): nothing
        // more renders in this tab
        if (/CONTEXT_LOST_WEBGL|WebGLRenderer: Context Lost|VALIDATE_STATUS false/.test(m.text())) contextLost?.(new Error('the WebGL context was lost'))
    })
}
/**
 * The render page's result (window.__render), or a rejection after `seconds` (a timeout of our own: older Playwright
 * versions take no options for evaluate), or as soon as the page reports a lost WebGL context (contextLost)
 */
function renderResult(seconds) {
    let timer
    return Promise.race([page.evaluate(() => window.__render), new Promise((_, reject) => {
        contextLost = reject
        timer = setTimeout(() => reject(new Error(`no result in ${seconds} s`)), seconds * 1000)
    })]).finally(() => { clearTimeout(timer); contextLost = undefined })
}
const RESTART_EVERY = 100
/**
 * The renderer of each kind (the render page's `kind`, examples/_render-model): a model's file in the studio, an
 * environment around a chrome and a matte ball, a material on the shader ball, an animation on the model it is made for
 * (the model its preview_on link names), from a fixed view; a page opened as a visitor sees it (renderPage), and a
 * link without a cover of its own its page's still. No renderer for a texture: it keeps its source's preview. Nor for an
 * image (its previews are resized copies of itself, build-catalog.mjs) or a file (its card shows its format), never rendered.
 */
const RENDERERS = {model: 'model', environment: 'environment', material: 'material', animation: 'animation', page: 'page', link: 'page'}

/**
 * Whether a page lets another site frame it: no X-Frame-Options (DENY, SAMEORIGIN) and no CSP frame-ancestors that
 * leaves out other origins. The catalog page shows a page that doesn't as its still and video (metadata.frame false)
 */
async function frameable(url) {
    const res = await fetch(url, {redirect: 'follow', headers: {'user-agent': 'Mozilla/5.0 (catalog preview)'}}).catch(() => undefined)
    if (!res) return undefined
    await res.body?.cancel().catch(() => {})
    if (/^(deny|sameorigin)/i.test(res.headers.get('x-frame-options') ?? '')) return false
    const ancestors = /frame-ancestors([^;]*)/i.exec(res.headers.get('content-security-policy') ?? '')?.[1].trim()
    return ancestors === undefined || /(^|\s)(\*|https:)(\s|$)/.test(ancestors)
}

/**
 * A page's previews, as a visitor sees it: opened in the GPU browser at the stills' square size, a still after it has
 * loaded and settled (--page-settle seconds: a game's loading screen), and with --video, a capture of it running (as
 * many frames as a model's turntable, one screenshot each). It has its own background. Its metadata.frame says whether
 * the catalog page can frame it.
 */
async function renderPage(row, dir) {
    const link = row.kind === 'link'
    const m = JSON.parse(row.metadata ?? '{}')
    // a link isn't framed by the catalog page: no frame check, and a still only
    if (!link) {
        const can = await frameable(row.url)
        if (can !== undefined) m.frame = can
        row.metadata = JSON.stringify(m)
    }
    await page.goto(row.url, {waitUntil: 'load', timeout: 120_000})
    await page.waitForTimeout(parseFloat(args['page-settle']) * 1000)
    const still = await page.screenshot({type: 'png'})
    for (const t of THUMBS) await sharp(still).resize(t, t, {fit: 'cover', kernel: 'lanczos3'}).webp({quality: 85}).toFile(path.join(dir, `thumb-${t}.webp`))
    const count = link ? 0 : Math.round(parseFloat(args.video) * FRAME_RATE)
    if (count) {
        await capturePage(count)
        encodeVideos(frames, dir, sizes, true)
    }
    await page.goto('about:blank') // a game keeps running (and playing sound) otherwise
    return {frames: count, hasBackground: true}
}
/**
 * A running page's frames at the videos' rate, in its own time: the page goes on while a screenshot is taken (longer than
 * a frame on the remote GPU browser), so frame i is captured when it is due (i / FRAME_RATE s from the start), a frame
 * whose moment passed meanwhile is skipped, and each 1 / FRAME_RATE slot of the video gets the last screenshot taken by
 * then. The video plays at the page's speed, with fewer distinct frames when screenshots are slow.
 */
async function capturePage(count) {
    const shots = path.join(frames, 'shots')
    fs.mkdirSync(shots, {recursive: true})
    const step = 1000 / FRAME_RATE, taken = []
    const start = performance.now()
    for (let i = 0; i < count; i++) {
        const late = performance.now() - (start + i * step)
        if (late < 0) await new Promise(r => setTimeout(r, -late))
        else if (late >= step) continue
        const at = performance.now() - start
        const file = path.join(shots, `${taken.length}.png`)
        await page.screenshot({type: 'png', path: file})
        taken.push({at, file})
    }
    for (let i = 0, k = 0; i < count; i++) {
        while (k + 1 < taken.length && taken[k + 1].at <= i * step) k++
        fs.copyFileSync(taken[k].file, path.join(frames, `frame_${String(i + 1).padStart(5, '0')}.png`))
    }
    fs.rmSync(shots, {recursive: true, force: true})
    return taken.length
}
const renderKind = row => RENDERERS[row.kind]
const browserGone = e => /has been closed|crashed|Target closed|disconnected/i.test(String(e?.message ?? e))
// the dev server serving the page stopped: every asset after it would fail, so the run ends (rerun it, it continues)
const serverGone = e => /ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET/.test(String(e?.message ?? e))
let refusedInARow = 0
await openBrowser()
let sinceRestart = 0
for (const row of catalog.rows) {
    const kind = renderKind(row)
    if (!kind) continue
    // a link with a cover of its own (a repo's social image) needs no still of its page
    if (row.kind === 'link' && row.thumb_url && !/^p\/samples\//.test(new URL(row.thumb_url).pathname.slice(1)) && !args.force) continue
    const dir = path.join(args.out, row.previews)
    const rendered = setUrls(row, dir) // for every row: a new catalog.json keeps what is rendered
    // a page rendered before keeps what its render found (metadata.frame, in its marker), also in a rebuilt catalog.json
    if (rendered && row.kind === 'page' && fs.existsSync(path.join(dir, DONE))) {
        const {frame} = JSON.parse(fs.readFileSync(path.join(dir, DONE), 'utf8'))
        if (typeof frame === 'boolean') row.metadata = JSON.stringify({...JSON.parse(row.metadata ?? '{}'), frame})
    }
    if (only && !only.includes(row.name)) continue
    if (!args.force && rendered) continue
    fs.mkdirSync(dir, {recursive: true})
    fs.rmSync(path.join(dir, DONE), {force: true})
    current = row.name
    if (sinceRestart >= RESTART_EVERY) {
        await openBrowser()
        sinceRestart = 0
    }
    sinceRestart++
    for (let attempt = 1; ; attempt++) {
        const start = Date.now()
        try {
            if (kind === 'page') {
                fs.rmSync(frames, {recursive: true, force: true})
                fs.mkdirSync(frames, {recursive: true})
                const result = await renderPage(row, dir)
                fs.rmSync(frames, {recursive: true, force: true})
                const made = renderedNames(sizes, result.frames, true, false)
                for (const name of staleFiles(dir, made, !!result.frames)) fs.rmSync(path.join(dir, name))
                fs.writeFileSync(path.join(dir, DONE), JSON.stringify({sizes, at: new Date().toISOString(), page: true, frame: JSON.parse(row.metadata ?? '{}').frame}))
                setUrls(row, dir)
                console.log(`${row.name}: ${row.kind} ${((Date.now() - start) / 1000).toFixed(1)} s, ${result.frames} frames${row.kind === 'page' ? `, frame ${JSON.parse(row.metadata).frame}` : ''}`)
                fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2))
                done++
                refusedInARow = 0
                break
            }
            // a file already in the bucket, or one in the folder to upload
            const {views, animations, play, files} = JSON.parse(row.metadata ?? '{}')
            // the extension to load it as, when its URL's own doesn't pick the loader
            const loadAs = files?.[0]?.load_as ? `&format=${encodeURIComponent(files[0].load_as)}` : ''
            const view = views?.[0]
            // a material on the studio's shader ball, at its real size (Poly Haven's dimensions, in mm)
            const {dimensions} = JSON.parse(row.metadata ?? '{}')
            const ballQuery = kind === 'material' && args.ball ? `&ball=${encodeURIComponent(args.ball)}&ballSurface=Surface&ballHide=${encodeURIComponent('Shader Ball_Cloth')}${args.stand ? `&stand=${args.stand}` : ''}${args['light-turn'] ? `&lightTurn=${args['light-turn']}` : ''}${args['light-swing'] ? `&lightSwing=${args['light-swing']}` : ''}${Array.isArray(dimensions) && dimensions[0] > 0 ? `&realSize=${dimensions[0] / 1000},${dimensions[1] / 1000}` : ''}` : ''
            const clips = play?.length ? `&play=${encodeURIComponent(JSON.stringify(play))}&playSeconds=${Math.max(...animations.filter(a => play.includes(a.name)).map(a => a.seconds))}` : ''
            // the render has twice the pixels of the largest video, and 2048 px for the stills
            const stillScale = 2 * Math.max(...THUMBS) / size, videoScale = 2 * Math.max(...sizes) / size
            fs.rmSync(frames, {recursive: true, force: true})
            fs.mkdirSync(frames, {recursive: true})
            // the uploaded file, or the one in --out (served with CORS) before an upload: <out>/samples/… or <out>/a/<id>/…
            const model = row.linked ? row.url : localUrl(row.url)
            // an animation plays on the model its preview_on link names (the model's row in this catalog.json, or its
            // asset link on the catalog), its walks in place
            const {root_motion: rootMotion} = JSON.parse(row.metadata ?? '{}')
            const avatar = kind === 'animation' ? await previewModel(row) : undefined
            // a model's own environment (metadata.environment {file, intensity, background}: a file next to the model)
            const {environment} = JSON.parse(row.metadata ?? '{}')
            const envQuery = kind === 'model' && /^[\w.-]+\.(hdr|exr)$/i.test(environment?.file ?? '') ? `&env=${encodeURIComponent(new URL(environment.file, model).href)}&envIntensity=${environment.intensity ?? 1}&envBackground=${environment.background === false ? 0 : 1}` : ''
            const animationQuery = avatar ? `&avatar=${encodeURIComponent(avatar.url)}${avatar.format ? `&avatarFormat=${encodeURIComponent(avatar.format)}` : ''}&rootMotion=${rootMotion ?? 'none'}` : ''
            await page.goto(`${args.page}/examples/_render-model/?m=${encodeURIComponent(model)}${envQuery}&size=${size}&video=${args.video}&stillScale=${stillScale}&videoScale=${videoScale}${view ? `&view=${encodeURIComponent(JSON.stringify(view))}` : ''}${clips}${loadAs}&kind=${kind}${row.autoExposure ? '&exposure=auto' : ''}${ballQuery}${animationQuery}`, {timeout: 120_000})
            const result = await renderResult(parseInt(args.timeout))
            if (result.error) throw new Error(result.error)
            if (/SwiftShader/i.test(result.renderer ?? '') && !args['allow-software'] && !args.chromium) throw new SoftwareRenderer(result.renderer)
            const still = decode(result.still)
            // an environment's stills are render-hdris' when it has made them (its marker): this render makes its video only
            const hdriStills = kind === 'environment' && fs.existsSync(path.join(dir, DONE_HDRI))
            if (!hdriStills) for (const t of THUMBS) await sharp(still).resize(t, t, {kernel: 'lanczos3'}).webp({quality: 85, alphaQuality: 100}).toFile(path.join(dir, `thumb-${t}.webp`))
            const renderedAt = Date.now()
            if (result.frames) encodeVideos(frames, dir, sizes, result.hasBackground)
            if (result.frames && !result.hasBackground && args['hevc-host']) await encodeHevc(frames, dir, sizes)
            if (result.frames && !result.hasBackground && args['keep-frames']) {
                if (folderBytes(args['keep-frames']) < parseFloat(args['keep-frames-gb']) * 1e9) keepFrames(frames, row, sizes)
                else console.log(`  ${row.name}: frames not kept (over --keep-frames-gb)`)
            }
            if (!rendererChecked) {
                rendererChecked = true
                console.log(`  WebGL: ${result.renderer}`)
            }
            fs.rmSync(frames, {recursive: true, force: true})
            // this render replaces the files of an earlier one: what it didn't write again goes (a model that has its own
            // background now keeps no -dark, -light or alpha videos, which setUrls would publish). Videos only when it made
            // videos: a stills-only run (--video 0) keeps them.
            const made = renderedNames(sizes, result.frames, result.hasBackground, !!args['hevc-host'])
            for (const name of staleFiles(dir, made, !!result.frames)) fs.rmSync(path.join(dir, name))
            fs.writeFileSync(path.join(dir, DONE), JSON.stringify({sizes, hevc: !!args['hevc-host'], at: new Date().toISOString(), ...result.stats ? {stats: result.stats} : {}, ...result.needsLights ? {needsLights: true} : {}, ...result.exposure !== undefined ? {exposure: result.exposure} : {}}))
            setUrls(row, dir)
            console.log(`${row.name}: render ${((renderedAt - start) / 1000).toFixed(1)} s, encode ${((Date.now() - renderedAt) / 1000).toFixed(1)} s, ${result.frames} frames${result.hasBackground ? ', own background' : ''}${result.hasView ? ', a set view' : ''}`)
            fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2))
            done++
            refusedInARow = 0
            break
        } catch (e) {
            if (browserGone(e) && attempt < 2) { // the browser died: a new one, and this asset once more
                console.log(`  ${row.name}: the browser closed (${String(e.message ?? e).slice(0, 80)}), opening it again`)
                await openBrowser()
                sinceRestart = 0
                continue
            }
            failed.push(row.name)
            console.log(`${row.name}: FAILED ${String(e.message ?? e).slice(0, 240)}`)
            if (e instanceof SoftwareRenderer) { softwareRenderer = true; break }
            refusedInARow = serverGone(e) ? refusedInARow + 1 : 0
            // a lost GPU context or a hung page stays with this browser: the next asset gets a new one (it failed in a row
            // for the rest of the run before)
            if (!serverGone(e)) {
                await openBrowser().catch(err => console.log(`  could not open a new browser: ${String(err.message ?? err).slice(0, 120)}`))
                sinceRestart = 0
            }
            break
        }
    }
    if (softwareRenderer) {
        console.log('the browser renders with SwiftShader (no GPU): ending the run. Restart the GPU (the VM), check the WebGL renderer, rerun')
        break
    }
    if (refusedInARow >= 5) {
        console.log(`the page server at ${args.page} stopped answering: ending the run (rerun it to continue)`)
        break
    }
    await page.goto('about:blank').catch(() => {}) // frees the model before the next one
}
// every row again from its folder: files that came after its render (hevc-batch's .mov files) are in its metadata too
for (const row of catalog.rows) if (renderKind(row)) setUrls(row, path.join(args.out, row.previews))
fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2))
await browser.close()
console.log(`rendered ${done}, failed ${failed.length}${failed.length ? ': ' + failed.join(' ') : ''}`)
process.exit(failed.length ? 1 : 0) // a launched browser can keep Node running after close
