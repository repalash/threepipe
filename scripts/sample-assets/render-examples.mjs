// Renders the previews of the threepipe examples (lists/examples.json, examples-list.mjs) and writes their rows: each
// example's page opened as a visitor sees it, driven by its capture recipe (examples/<folder>/capture.json, below) or
// the default one, on a browser with a real GPU.
//
//   aibox browser                                    on the Mac: the GPU browser (its URL is in ~/.aibox/host/browser.url)
//   npm run assets -- render-examples --out <dir> [--only a,b] [--force] [--browser connect|launch] [--no-video]
//   (without a GPU: --browser launch --allow-software, a Chromium here on SwiftShader: for the recipes' flow only)
//
// Writes, for each example, to <out>/p/samples/threepipe/example-<folder>/ (and the rows to <out>/catalog.json, for
// `assets -- upload --previews-only` and `assets -- insert`):
//   thumb-1600x900.webp              the still: the page at 800 x 450 CSS pixels, twice the pixels (deviceScaleFactor 2)
//   thumb-512.webp, thumb-1024.webp  the still's middle square (the catalog's cards are square)
//   video-512.mp4, video-1024.mp4    the video, 16:9 (512 x 288, 1024 x 576), from frames of the same size as the still
//   .rendered                        the marker (last): when, the WebGL renderer, the asset URLs the page loaded, and
//                                    what the rows need back from it (the videos' aspect, the frame check)
// `--rows released` writes only the rows of the examples threepipe.org has (the insert checks each page): the others
// (`broken` in the list: not released yet) after the next release, with examples-list run again.
// The page's own background: no alpha videos. A rerun skips what is rendered (--force redoes it) and a new catalog.json
// gets every rendered row's URLs back from its folder (previews.mjs setUrls), and its `uses` links from the markers.
//
// The video is frame-exact: capture-clock.js stops the page's clock for the recording and steps it by 1 / --fps per
// frame (--substeps frames rendered per video frame, so the temporal effects see the frame rate of a screen), so it is
// smooth however slow a frame is to render or capture.
//
// A recipe (examples/<folder>/capture.json), every key optional:
//   {"viewport": [800, 450],                   CSS pixels (the deviceScaleFactor stays 2; a larger one is scaled to 1600 wide)
//    "query": "?m=…",                          added to the page's URL (a model for an editor)
//    "ready": "finish" | {"selector": "…"} | {"event": "…"} | {"wait": 5},   what says the page is ready (default:
//                                             body._testFinish, the e2e's signal, tests/helpers.ts)
//    "settle": 2,                              seconds after ready, before the steps
//    "ui": false | true | {"hide": ["#sel"], "show": ["#sel"]},  the UI panels in the still and video (false: hidden, the
//                                             default; true: shown, when they are the point)
//    "steps": [ … ],                           run in order after ready; the still is taken at the {"still": …} step, or
//                                             after the last step
//    "video": false | {"seconds": 8, "orbit": {"swing": 20} | {"turn": 360} | false, "steps": [ … ]},
//    "crop": 0.5,                              where the square thumbnails sit in the still (0 left, 1 right)
//    "tags": ["needs-file"], "note": "…",      extra tags for the row, and what the preview leaves out (metadata.capture_note)
//    "wip": "…"}                               a threepipe issue the page shows (the row's status wip, with the reason)
// Steps (in the video, `wait` and `drag` take video time):
//   {"click": "Label"} a button, link or text with that label ({"click": {"selector": "…"}}, {"nth": 1}); {"dblclick": …}
//   {"drag": {"from": [x, y], "to": [x, y], "seconds": 1, "button": "left"}} in the canvas, 0..1 of its size; "from":
//                                             "selected" the picked object's origin (a gizmo's centre), "by": [dx, dy]
//   {"tap": [x, y]} a click in the canvas (0..1); {"move": [x, y]} the pointer there; {"wheel": [dx, dy]}
//   {"scroll": {"to": 1, "seconds": 4}} the page scrolled (0 top, 1 bottom), eased, over that time
//   {"key": "KeyW"} a press; {"key": "KeyW", "hold": 1.5} held for seconds
//   {"type": "text", "into": "selector"}, or typed at "cps" keys a second ({"type": {"eval": "…"}}: the page's text,
//     "length" characters of it); {"upload": "URL", "into": "input[type=file]"}: a file for a file input
//   {"drop": "URL"}: a file dropped on the canvas, as from the desktop
//   {"wait": 2} seconds; {"wait": {"event": "name"}} a window event; {"wait": {"selector": "…"}}; {"wait": "converged"}
//   {"camera": {"position": [x, y, z], "target": [x, y, z], "fov": 45}}
//   {"ui": "hide" | "show"}; {"eval": "js"}: in the page, with `viewer` (window.threeViewers[0])
//   {"still": true}: the still, here; {"still": {"converge": 20}} seconds to wait for the progressive render first
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {parseArgs} from 'node:util'
import sharp from 'sharp'
import {aiTags} from './authors.mjs'
import {DONE, setUrls} from './previews.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string', default: 'tmp/examples'},
    only: {type: 'string'},
    force: {type: 'boolean', default: false},
    // where the pages are opened: each row's own URL (threepipe.org); an example the release doesn't have yet (its row
    // `broken`: a 404) from --unreleased (master)
    base: {type: 'string'},
    unreleased: {type: 'string', default: 'https://dev.threepipe.org'},
    browser: {type: 'string', default: 'connect'}, // `launch`: a Chromium here; `connect`: the aibox GPU browser
    chromium: {type: 'string'}, // with launch: this executable instead of Playwright's
    'allow-software': {type: 'boolean', default: false}, // render on SwiftShader (CPU) without stopping: development only
    pw: {type: 'string', default: '/tmp/pw'}, // Playwright of the server's version: npm i --prefix /tmp/pw playwright@<version>
    scale: {type: 'string', default: '2'}, // the deviceScaleFactor: 2 for the 1600 x 900 still; 1 on SwiftShader, for a quick look
    fps: {type: 'string', default: '30'},
    substeps: {type: 'string', default: '2'},
    seconds: {type: 'string', default: '8'}, // the default video's length
    'no-video': {type: 'boolean', default: false},
    'video-sizes': {type: 'string', default: '512,1024'},
    timeout: {type: 'string', default: '180'}, // seconds for a page to be ready
    converge: {type: 'string', default: '20'}, // seconds at most for the progressive render before the still
    ffmpeg: {type: 'string', default: 'ffmpeg'},
    crf: {type: 'string', default: '20'},
    'no-uses': {type: 'boolean', default: false}, // no catalog lookup for the uses links
    'no-render': {type: 'boolean', default: false}, // only catalog.json again from the folders (no browser)
    list: {type: 'string', default: 'all'}, // repo (examples/), showcase (lists/examples-showcase.json) or all
    rows: {type: 'string', default: 'all'}, // catalog.json's rows: all, released (on threepipe.org now), unreleased, or only (the --only ones)
    'catalog-api': {type: 'string', default: 'https://cloud.threepipe.org'},
}})
const ROOT = path.resolve(import.meta.dirname, '../..')
// the examples in the repo (examples-list.mjs) and the showcases, which live only in the catalog (add-example.mjs)
const LISTS = {repo: 'lists/examples.json', showcase: 'lists/examples-showcase.json'}
const VIEWPORT = [800, 450], SCALE = parseFloat(args.scale), STILL_WIDTH = VIEWPORT[0] * SCALE
const THUMBS = [512, 1024]
const fps = parseInt(args.fps), substeps = Math.max(1, parseInt(args.substeps))
const sizes = args['video-sizes'].split(',').map(Number)
// Playwright of the browser server's version, loaded only to render (a --no-render run needs no browser)
let playwright
const chromiumOf = () => (playwright ??= createRequire(import.meta.url)(path.resolve(args.pw, 'node_modules/playwright'))).chromium
const CLOCK = fs.readFileSync(path.join(import.meta.dirname, 'capture-clock.js'), 'utf8')

// the UI panels the still and video leave out by default: the plugins' panels, the example's info tab, the stats
const UI_PANELS = ['#tweakpaneUiContainer', '#tp-example-info', '#stats-js', '#RenderTargetPreviewPluginContainer', '#GeometryUVPreviewPluginContainer',
    '#tpHierarchyContainer', '.bp5-portal', '#blueprintjs-ui-container', '.timeline-root-container', '#timeline-root', '.example-card']

// ---- the browser (as render-catalog.mjs: the server restarts when a page closes, so one tab for all) ----
async function connect() {
    const base = fs.readFileSync(path.join(os.homedir(), '.aibox/host/browser.url'), 'utf8').split('\n')[0].trim().replace(/^ws:\/\/([^/]+).*/, '$1')
    let last
    for (let attempt = 0; attempt < 15; attempt++) {
        try {
            const {wsEndpointPath} = JSON.parse(execFileSync('curl', ['-s', '-m', '5', '-H', 'Host: 127.0.0.1:3145', `http://${base}/json`], {encoding: 'utf8'}))
            return await chromiumOf().connect(`ws://${base}${wsEndpointPath}`, {headers: {Host: '127.0.0.1:3145'}, timeout: 10_000})
        } catch (e) {
            last = e
            await new Promise(resolve => setTimeout(resolve, 2000))
        }
    }
    throw last
}
let browser, context, page
let requests = [] // the URLs the current page asked for
let pageErrors = []
async function openBrowser() {
    if (browser) await browser.close().catch(() => {})
    browser = args.browser !== 'launch' ? await connect() :
        process.platform === 'darwin' ? await chromiumOf().launch({channel: 'chromium', args: ['--use-angle=metal']}) :
            await chromiumOf().launch({executablePath: args.chromium, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
    context = await browser.newContext({viewport: {width: VIEWPORT[0], height: VIEWPORT[1]}, deviceScaleFactor: SCALE})
    await context.addInitScript({content: CLOCK})
    page = await context.newPage()
    page.on('request', r => requests.push(r.url()))
    page.on('pageerror', e => pageErrors.push(String(e.message).slice(0, 300)))
    page.on('console', m => { if (m.type() === 'error') pageErrors.push(`console: ${m.text().slice(0, 300)}`) })
    // a file input the recipe fills (upload) or a dialog an example opens: never blocks
    page.on('dialog', d => d.dismiss().catch(() => {}))
}

// ---- in the page ----
/** The viewer's camera now, and whether the default orbit can move it (an orbit camera) */
const cameraOf = () => page.evaluate(() => {
    const v = window.threeViewers?.[0], cam = v?.scene?.mainCamera
    if (!cam) return undefined
    return {position: cam.position.toArray(), target: cam.target?.toArray?.() ?? [0, 0, 0], up: cam.up.toArray(), mode: cam.controlsMode,
        autoRotate: !!cam.controls?.autoRotate, enabled: cam.controls?.enabled !== false}
})
/** The camera at a view: {position, target, fov} (as the e2e's setCam: damping stopped, the UI refreshed) */
const setCamera = view => page.evaluate(to => {
    const v = window.threeViewers?.[0], cam = v?.scene?.mainCamera
    if (!cam) return
    if (to.position) cam.position.fromArray(to.position)
    if (to.target) cam.target.fromArray(to.target)
    if (to.fov) cam.fov = to.fov
    cam.controls?.stopDamping?.()
    cam.setDirty()
}, view)
/** The camera turned by `angle` (radians) around its target and the up axis, from `base` (cameraOf) */
const orbitTo = (base, angle) => {
    const [px, py, pz] = base.position, [tx, , tz] = base.target
    // around the up axis (y up, the viewer's default; another up turns about y too: no example has one)
    const x = px - tx, z = pz - tz, c = Math.cos(angle), s = Math.sin(angle)
    return setCamera({position: [tx + x * c + z * s, py, tz - x * s + z * c], target: base.target})
}
/** Waits (real time, at most `seconds`) for the progressive render to converge, as the e2e's screenshots do */
const converge = seconds => seconds <= 0 ? Promise.resolve() : page.evaluate(async most => {
    const v = window.threeViewers?.[0]
    const progressive = v?.getPlugin?.('ProgressivePlugin')
    const wait = ms => new Promise(r => setTimeout(r, ms))
    if (!progressive?.isConverged) return wait(500)
    const rm = v.renderManager, start = performance.now()
    let last = rm.frameCount, lastChange = start, reset = false
    while (!progressive.isConverged(true)) {
        const now = performance.now(), elapsed = now - start
        // an animation that never converges resets the count; no frame for 5 s: nothing left to render
        if (elapsed > most * 1000 || reset && elapsed > 3000 || now - lastChange > 5000) break
        await wait(100)
        if (rm.frameCount < last) reset = true
        if (rm.frameCount !== last) lastChange = performance.now()
        last = rm.frameCount
    }
}, seconds)
/** The UI panels shown or hidden (recipe `ui`: hide and show lists on top of UI_PANELS) */
async function setUi(visible, ui) {
    // the site's own tab (the example's source and info) is never the example: hidden with the UI shown too
    const hide = [...visible ? ['#tp-example-info'] : UI_PANELS.filter(s => !(ui?.show ?? []).includes(s)), ...ui?.hide ?? []]
    // the previews of render targets and UVs are drawn into the canvas (their elements are the frames and labels): the
    // plugins are off while hidden
    const drawn = Object.entries({'#RenderTargetPreviewPluginContainer': 'RenderTargetPreviewPlugin', '#GeometryUVPreviewPluginContainer': 'GeometryUVPreviewPlugin'})
        .map(([sel, plugin]) => [plugin, !hide.includes(sel)])
    await page.evaluate(([css, plugins]) => {
        let el = document.getElementById('__capture-ui')
        if (!el) { el = document.createElement('style'); el.id = '__capture-ui'; document.head.appendChild(el) }
        el.textContent = css
        for (const v of window.threeViewers ?? []) for (const [type, on] of plugins) {
            const p = v.getPlugin?.(type)
            if (p && p.enabled !== on) { p.enabled = on; v.setDirty() }
        }
    }, [hide.length ? `${hide.join(', ')} { display: none !important; }` : '', drawn])
}
/** The selected object's origin (PickingPlugin) on the canvas, 0..1 */
const selectedOnCanvas = () => page.evaluate(() => {
    const v = window.threeViewers?.[0], o = v?.getPlugin?.('Picking')?.getSelectedObject?.()
    if (!o) return undefined
    const p = o.getWorldPosition(o.position.clone()).project(v.scene.mainCamera)
    return [(p.x + 1) / 2, (1 - p.y) / 2]
})
const canvasBox = async() => (await page.locator('canvas').first().boundingBox().catch(() => null)) ?? {x: 0, y: 0, width: VIEWPORT[0], height: VIEWPORT[1]}

// ---- the recording ----
/** The frames of a recording, into `dir` as frame_00001.jpg …: one per 1 / fps of the page's clock */
class Recorder {
    constructor(dir) { this.dir = dir; this.n = 0; this.t = 0 }
    async start() { await page.evaluate(() => window.__capture.fixed(true)) }
    async stop() { await page.evaluate(() => window.__capture.fixed(false)) }
    /** one video frame: the page's clock moved on 1 / fps (in substeps, each a rendered frame), then the capture */
    async frame(before) {
        if (before) await before(this.t)
        await page.evaluate(([ms, n]) => { for (let i = 0; i < n; i++) window.__capture.step(ms) }, [1000 / fps / substeps, substeps])
        await page.screenshot({path: path.join(this.dir, `frame_${String(++this.n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92, caret: 'hide', timeout: 120_000})
        this.t += 1 / fps
    }
    async frames(seconds, before) { for (let i = 0, n = Math.round(seconds * fps); i < n; i++) await this.frame(before) }
}

/** A file fetched here for an upload or a drop step: {name, mimeType, buffer} */
async function fileOf(url) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    return {name: decodeURIComponent(new URL(url).pathname.split('/').pop()), mimeType: res.headers.get('content-type') ?? 'application/octet-stream', buffer: Buffer.from(await res.arrayBuffer())}
}

/**
 * One step of a recipe. `rec`: the recording when it runs in the video (its waits and drags take video time), `orbit`:
 * the camera move the video's frames make meanwhile.
 */
async function runStep(step, ctx) {
    const {rec, before, recipe} = ctx
    const wait = async seconds => rec ? rec.frames(seconds, before) : page.waitForTimeout(seconds * 1000)
    const target = s => typeof s === 'string' ? page.getByRole('button', {name: s, exact: true}).or(page.getByRole('link', {name: s, exact: true})).or(page.getByText(s, {exact: true})).nth(step.nth ?? 0)
        : page.locator(s.selector).nth(s.nth ?? step.nth ?? 0)
    if (step.click !== undefined) await target(step.click).click({timeout: 15_000})
    else if (step.dblclick !== undefined) await target(step.dblclick).dblclick({timeout: 15_000})
    else if (step.drag) {
        const box = await canvasBox(), d = step.drag
        const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.height]
        // from the selected object's origin on the screen (where a transform gizmo's centre is), by an offset
        const from = d.from === 'selected' ? await selectedOnCanvas() : d.from
        if (!from) throw new Error('drag from the selected object: nothing is selected')
        const to = d.to ?? [from[0] + d.by[0], from[1] + d.by[1]]
        const [fx, fy] = at(from), [tx, ty] = at(to)
        await page.mouse.move(fx, fy)
        await page.mouse.down({button: d.button ?? 'left'})
        const n = Math.max(2, Math.round((d.seconds ?? 1) * fps))
        for (let i = 1; i <= n; i++) {
            await page.mouse.move(fx + (tx - fx) * i / n, fy + (ty - fy) * i / n)
            if (rec) await rec.frame(before)
            else await page.waitForTimeout(1000 / fps)
        }
        await page.mouse.up({button: d.button ?? 'left'})
    } else if (step.tap) {
        const box = await canvasBox()
        await page.mouse.click(box.x + step.tap[0] * box.width, box.y + step.tap[1] * box.height, {button: step.button ?? 'left'})
    } else if (step.move) {
        const box = await canvasBox()
        await page.mouse.move(box.x + step.move[0] * box.width, box.y + step.move[1] * box.height, {steps: 5})
    } else if (step.wheel) await page.mouse.wheel(step.wheel[0], step.wheel[1])
    else if (step.scroll) {
        // the page scrolled to `to` (0 top .. 1 bottom) over `seconds`, a frame at a time
        const {to = 1, seconds = 4} = step.scroll
        const [from, max] = await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight])
        const n = Math.max(1, Math.round(seconds * fps))
        for (let i = 1; i <= n; i++) {
            const k = i / n, eased = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
            await page.evaluate(y => window.scrollTo(0, y), from + (to * max - from) * eased)
            if (rec) await rec.frame(before)
            else await page.waitForTimeout(1000 / fps)
        }
    }
    else if (step.key) {
        if (!step.hold) await page.keyboard.press(step.key)
        else {
            await page.keyboard.down(step.key)
            await wait(step.hold)
            await page.keyboard.up(step.key)
        }
    } else if (step.type !== undefined) {
        // the text, or what a line in the page gives (a game's words: {"eval": "…"}), at `cps` characters a second
        const text = typeof step.type === 'string' ? step.type : String(await page.evaluate(code => new Function('viewer', `return (${code})`)(window.threeViewers?.[0]), step.type.eval)).slice(0, step.length ?? 200)
        if (step.into) await page.locator(step.into).first().fill(text)
        else if (!step.cps) await page.keyboard.type(text)
        else for (const ch of text) {
            await page.keyboard.type(ch)
            await wait(1 / step.cps)
        }
    } else if (step.upload) await page.locator(step.into ?? 'input[type=file]').first().setInputFiles(await fileOf(step.upload))
    else if (step.drop) {
        const f = await fileOf(step.drop)
        // a drop as from the desktop: a DataTransfer with the file, on the canvas
        const handle = await page.evaluateHandle(([name, type, b64]) => {
            const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))
            const dt = new DataTransfer()
            dt.items.add(new File([bytes], name, {type}))
            return dt
        }, [f.name, f.mimeType, f.buffer.toString('base64')])
        const on = page.locator(step.on ?? 'canvas').first()
        for (const type of ['dragenter', 'dragover', 'drop']) await on.dispatchEvent(type, {dataTransfer: handle})
    } else if (step.wait !== undefined) {
        if (typeof step.wait === 'number') await wait(step.wait)
        else if (step.wait === 'converged') await converge(parseFloat(args.converge))
        else if (step.wait.event) await page.evaluate(name => new Promise(r => window.addEventListener(name, () => r(), {once: true})), step.wait.event)
        else if (step.wait.selector) await page.waitForSelector(step.wait.selector, {state: 'attached', timeout: (step.wait.timeout ?? 60) * 1000})
    } else if (step.camera) await setCamera(step.camera)
    else if (step.ui) await setUi(step.ui === 'show', recipe.ui)
    else if (step.eval) await page.evaluate(code => new Function('viewer', `return (async () => {${code}})()`)(window.threeViewers?.[0]), step.eval)
    else if (step.still) { /* the caller takes it */ }
    else throw new Error(`a step it doesn't know: ${JSON.stringify(step).slice(0, 100)}`)
}

/** The still: the page (UI as the recipe says) once the progressive render has converged; its files written */
async function takeStill(dir, recipe, step) {
    // {"still": {"converge": 0}}: at once (a loading screen, a prompt), not after the progressive render
    await converge(typeof step?.still === 'object' && step.still.converge !== undefined ? step.still.converge : parseFloat(args.converge))
    let png = await page.screenshot({type: 'png', caret: 'hide', timeout: 120_000})
    // a larger viewport (an editor's layout) is scaled to the still's size: 1600 px wide
    if ((await sharp(png).metadata()).width > STILL_WIDTH) png = await sharp(png).resize({width: STILL_WIDTH, kernel: 'lanczos3'}).png().toBuffer()
    const {width, height} = await sharp(png).metadata()
    await sharp(png).webp({quality: 90}).toFile(path.join(dir, `thumb-${width}x${height}.webp`))
    // the square in the middle (or where the recipe's crop says): the catalog's cards are square
    const side = Math.min(width, height)
    const left = Math.round((width - side) * (recipe.crop ?? 0.5)), top = Math.round((height - side) / 2)
    for (const t of THUMBS) await sharp(png).extract({left, top, width: side, height: side}).resize(t, t, {kernel: 'lanczos3'}).webp({quality: 85}).toFile(path.join(dir, `thumb-${t}.webp`))
    return {width, height, png}
}

const ffmpeg = (...a) => execFileSync(args.ffmpeg, ['-v', 'error', '-y', ...a], {stdio: ['ignore', 'ignore', 'inherit']})
/** The videos from the frames: one MP4 per size, 16:9 (or the frames' aspect), a keyframe a second, the index first */
function encode(frames, dir, aspect) {
    for (const s of sizes) {
        const h = Math.round(s * aspect / 2) * 2
        ffmpeg('-framerate', String(fps), '-start_number', '1', '-i', path.join(frames, 'frame_%05d.jpg'), '-vf', `scale=${s}:${h}:flags=lanczos`,
            '-c:v', 'libx264', '-crf', args.crf, '-preset', 'slow', '-g', String(fps), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(dir, `video-${s}.mp4`))
    }
}

/** Whether a page lets another site frame it (render-catalog's check): no X-Frame-Options, no frame-ancestors leaving others out */
async function frameable(url) {
    const res = await fetch(url, {redirect: 'follow'}).catch(() => undefined)
    if (!res) return undefined
    await res.body?.cancel().catch(() => {})
    if (/^(deny|sameorigin)/i.test(res.headers.get('x-frame-options') ?? '')) return false
    const ancestors = /frame-ancestors([^;]*)/i.exec(res.headers.get('content-security-policy') ?? '')?.[1].trim()
    return ancestors === undefined || /(^|\s)(\*|https:)(\s|$)/.test(ancestors)
}

/** The files a page loaded that can be catalog assets: not its own code, styles or fonts */
const ASSET = /\.(glb|gltf|bin|hdr|exr|jpe?g|png|webp|ktx2|avif|fbx|obj|mtl|stl|ply|3dm|usdz|usda|usdc|dae|3ds|drc|pcd|xyz|splat|ksplat|spz|zip|blend|json|pmat|bmat|cube|vjson|mp4|webm|mp3|ogg|wav|svg|ttf|woff2?)(\?|#|$)/i
const assetUrls = (list, pageUrl) => [...new Set(list.filter(u => /^https?:/.test(u) && ASSET.test(u) && !/\.(woff2?|ttf)(\?|$)/i.test(u) &&
    !u.startsWith(new URL('.', pageUrl).href + 'node_modules'))).values()].sort()

/** Renders one example; returns its marker */
async function render(entry, dir, recipe) {
    const pageUrl = (args.base && entry.folder ? `${args.base}/examples/${entry.folder}/` : entry.broken ? `${args.unreleased}/examples/${entry.folder}/` : entry.url) + (recipe.query ?? '')
    requests = []
    pageErrors = []
    const [w, h] = recipe.viewport ?? VIEWPORT
    await page.setViewportSize({width: w, height: h})
    const start = Date.now()
    await page.goto(pageUrl, {waitUntil: 'load', timeout: 120_000})
    // ready: the e2e's signal (an example calls _testFinish when its setup is done), or the recipe's
    const ready = recipe.ready ?? 'finish', timeout = parseInt(args.timeout) * 1000
    let readyBy = 'finish'
    if (ready === 'finish') await page.waitForSelector('body._testFinish', {state: 'attached', timeout}).catch(() => { readyBy = 'timeout' })
    else readyBy = 'recipe'
    if (ready.selector) await page.waitForSelector(ready.selector, {state: 'attached', timeout})
    else if (ready.event) await page.evaluate(name => new Promise(r => window.addEventListener(name, () => r(), {once: true})), ready.event)
    else if (ready.wait) await page.waitForTimeout(ready.wait * 1000)
    const renderer = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2')
        return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? 'no WebGL'
    })
    if (/SwiftShader/i.test(renderer) && !args['allow-software']) throw Object.assign(new Error(`software renderer: ${renderer}`), {software: true})
    await page.addStyleTag({content: '*, *::before, *::after { caret-color: transparent !important; }'})
    // the interaction prompt (a hand that swings the camera after a while without input) is not the example: off, its
    // camera back where it was (a recipe that shows it turns it on again with an eval step)
    await page.evaluate(async() => {
        for (const v of window.threeViewers ?? []) {
            const p = v.getPlugin?.('InteractionPromptPlugin')
            if (p) { p.enabled = false; await p.stopAnimation?.() }
        }
    })
    await page.waitForTimeout((recipe.settle ?? 1.5) * 1000)
    const uiShown = recipe.ui === true
    await setUi(uiShown, recipe.ui)
    const steps = recipe.steps ?? []
    let still
    const ctx = {recipe}
    for (const step of steps) {
        await runStep(step, ctx)
        if (step.still) still = await takeStill(dir, recipe, step)
    }
    still ??= await takeStill(dir, recipe)
    const loadedBy = (Date.now() - start) / 1000
    // the video: the recipe's, or the default slow orbit around the camera's target (an orbit camera that doesn't turn
    // by itself), the UI as in the still
    let frameCount = 0
    const video = args['no-video'] ? false : recipe.video ?? {}
    if (video) {
        const frames = path.join(os.tmpdir(), `render-examples-${process.pid}`)
        fs.rmSync(frames, {recursive: true, force: true})
        fs.mkdirSync(frames, {recursive: true})
        try {
            const cam = await cameraOf()
            const orbit = video.orbit === false || !cam || cam.mode !== 'orbit' || cam.autoRotate || !cam.enabled ? undefined : video.orbit ?? {swing: 20}
            const seconds = video.seconds ?? (video.steps ? 0 : parseFloat(args.seconds))
            // a swing: there and back once in the video (a loop); a turn: that many degrees at one speed
            const total = Math.max(seconds, 1)
            const before = orbit ? t => orbitTo(cam, orbit.turn ? orbit.turn * Math.PI / 180 * t / total : orbit.swing * Math.PI / 180 * Math.sin(2 * Math.PI * t / total)) : undefined
            const rec = new Recorder(frames)
            await rec.start()
            try {
                for (const step of video.steps ?? []) await runStep(step, {...ctx, rec, before})
                if (rec.t < seconds) await rec.frames(seconds - rec.t, before)
            } finally {
                await rec.stop()
            }
            if (orbit) await setCamera(cam)
            frameCount = rec.n
            if (frameCount) encode(frames, dir, still.height / still.width)
        } finally {
            fs.rmSync(frames, {recursive: true, force: true})
        }
    }
    const marker = {at: new Date().toISOString(), page: pageUrl, renderer, ready: readyBy, seconds: Math.round(loadedBy), sizes, fps,
        frames: frameCount, still: [still.width, still.height], video_aspect: frameCount ? still.height / still.width : undefined,
        frame: await frameable(entry.url), recipe: Object.keys(recipeFor(entry)).length ? 'capture.json' : 'default',
        assets: assetUrls(requests, pageUrl), errors: pageErrors.slice(0, 20)}
    await page.goto('about:blank').catch(() => {}) // the next one starts clean (and this one stops playing)
    return marker
}

const recipePath = folder => path.join(ROOT, 'examples', folder, 'capture.json')
const recipeOf = folder => folder && fs.existsSync(recipePath(folder)) ? JSON.parse(fs.readFileSync(recipePath(folder), 'utf8')) : {}
/** An example's recipe: a showcase's in its list entry (its folder's capture.json when it was added), else examples/<folder>/capture.json */
const recipeFor = entry => entry.capture ?? recipeOf(entry.folder)
/** An example's id for --only and the logs: its folder in examples/, or a showcase's slug */
const idOf = entry => entry.folder ?? entry.slug

// ---- the uses links: the catalog's assets the page loaded, by URL ----
/** The catalog's assets by URL (their url and main files): its listed assets, read from the catalog API once a week and kept in <out> */
async function catalogIndex() {
    const file = path.join(args.out, 'catalog-urls.json')
    if (fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < 7 * 86400e3) return JSON.parse(fs.readFileSync(file, 'utf8'))
    const {sources} = await (await fetch(`${args['catalog-api']}/api/v1/catalog/summary`)).json()
    const index = {urls: {}, keys: []}
    for (const source of Object.keys(sources)) {
        let cursor = ''
        do {
            const res = await fetch(`${args['catalog-api']}/api/v1/catalog/assets?source=${source}&limit=100${cursor ? '&cursor=' + cursor : ''}`)
            if (!res.ok) throw new Error(`the catalog answers ${res.status} for ${source}`)
            const pageOf = await res.json()
            for (const a of pageOf.items ?? []) {
                index.keys.push(a.key)
                for (const u of [a.url, ...(a.files_main ?? []).map(f => f.url)]) if (u) index.urls[normalUrl(u)] = a.key
            }
            cursor = pageOf.next
        } while (cursor)
    }
    fs.writeFileSync(file, JSON.stringify(index))
    return index
}
const normalUrl = u => { try { const x = new URL(u); return decodeURIComponent(x.origin + x.pathname) } catch { return u } }
/**
 * The catalog's asset a URL is: by its URL; else the asset of a source's own file (Poly Haven's other sizes, Khronos on
 * GitHub); else, for a model or an environment, the asset of the same name (our buckets' and the examples' copies:
 * samples.threepipe.org/minimal/venice_sunset_1k.hdr is poly-haven/venice_sunset, threejs.org's LittlestTokyo.glb is
 * threejs/LittlestTokyo), when one source is the clear one: the URL's own (threejs.org, Poly Haven, Khronos), else the
 * only asset of that name
 */
const MODEL_OR_ENV = /\.(glb|gltf|hdr|exr|fbx|obj|usdz|3dm|stl|ply|drc|splat|ksplat|spz|blend|pmat|bmat|3ds|dae)(\?|#|$)/i
const HOST_SOURCE = [[/threejs\.org\//, 'threejs'], [/polyhaven\.(org|com)\//, 'poly-haven'], [/KhronosGroup\//, 'khronos']]
function assetOf(url, index, byName) {
    const key = index.urls[normalUrl(url)]
    if (key) return key
    let m = /dl\.polyhaven\.org\/file\/ph-assets\/(?:HDRIs|Textures|Models)\/[^/]+\/[^/]+\/([a-z0-9_]+?)_\d+k\b/i.exec(url)
    if (m && byName.get(m[1].toLowerCase())?.includes(`poly-haven/${m[1]}`)) return `poly-haven/${m[1]}`
    m = /KhronosGroup\/glTF-Sample-(?:Models|Assets)\/[^/]+\/(?:2\.0|Models)\/([^/]+)\//.exec(url)
    if (m && byName.get(m[1].toLowerCase())?.includes(`khronos/${m[1]}`)) return `khronos/${m[1]}`
    if (!MODEL_OR_ENV.test(new URL(url).pathname)) return undefined
    const stem = decodeURIComponent(new URL(url).pathname.split('/').pop()).replace(/(\.[a-z0-9]+)+$/i, '').replace(/_\d+k$/i, '').toLowerCase()
    const named = byName.get(stem) ?? []
    if (stem.length < 4 || /^(scene|model|index|untitled|mesh)$/.test(stem) || !named.length) return undefined
    const own = HOST_SOURCE.find(([re]) => re.test(url))?.[1]
    return own ? named.find(k => k.startsWith(own + '/')) : named.length === 1 ? named[0] : undefined
}

// ---- the rows ----
/** A row of catalog.json (build-catalog's shape: JSON text columns, the files in metadata.files) for an example */
function rowOf(entry) {
    const {broken, wip, metadata, authors, tags, ...rest} = entry
    const recipe = recipeFor(entry)
    const allTags = [...new Set([...tags, ...recipe.tags ?? [], ...aiTags(authors)])].sort()
    return {
        kind: 'page', source: rest.source, name: rest.name, label: rest.label, license: rest.license, source_url: rest.source_url, url: rest.url,
        authors: JSON.stringify(authors), tags: JSON.stringify(allTags), linked: true, size: null, triangles: null, poly: null, thumb_url: null, video_url: null,
        previews: `p/samples/${rest.source}/${rest.name}`,
        metadata: JSON.stringify({...metadata, files: [{default: true, format: 'html', url: rest.url}], ...recipe.note ? {capture_note: recipe.note} : {},
            // the list's marks (a page not released yet), or the recipe's (a threepipe issue its preview shows)
            ...broken ?? recipe.broken ? {broken: broken ?? recipe.broken} : {}, ...wip ?? recipe.wip ? {wip: wip ?? recipe.wip} : {}}),
    }
}

// ---- the run ----
const entries = Object.entries(LISTS).filter(([k]) => args.list === 'all' || args.list === k)
    .flatMap(([, file]) => fs.existsSync(path.join(import.meta.dirname, file)) ? JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), 'utf8')).assets : [])
const list = {assets: entries}
const only = args.only?.split(',').map(s => s.trim().replace(/^example-/, ''))
const catalogPath = path.join(args.out, 'catalog.json')
fs.mkdirSync(args.out, {recursive: true})
const rows = list.assets.map(rowOf)
const failed = []
let done = 0, softwareStop = false
const todo = args['no-render'] ? [] : list.assets.filter(e => (!only || only.includes(idOf(e))) && (args.force || !fs.existsSync(path.join(args.out, `p/samples/${e.source}/${e.name}`, DONE))))
if (todo.length) await openBrowser()
for (const entry of todo) {
    const dir = path.join(args.out, `p/samples/${entry.source}/${entry.name}`)
    fs.mkdirSync(dir, {recursive: true})
    fs.rmSync(path.join(dir, DONE), {force: true})
    const start = Date.now()
    for (let attempt = 1; ; attempt++) {
        try {
            const marker = await render(entry, dir, recipeFor(entry))
            // what an earlier render made that this one didn't (a video, when this one has none)
            for (const f of fs.readdirSync(dir)) if (/^video-\d+\.mp4$/.test(f) && !marker.frames) fs.rmSync(path.join(dir, f))
            fs.writeFileSync(path.join(dir, DONE), JSON.stringify(marker, null, 1))
            done++
            console.log(`${idOf(entry)}: ${((Date.now() - start) / 1000).toFixed(0)} s, ready ${marker.ready} in ${marker.seconds} s, ${marker.frames} frames, ${marker.assets.length} assets${marker.errors.length ? `, ${marker.errors.length} errors` : ''}${attempt > 1 ? ` (attempt ${attempt})` : ''}`)
            break
        } catch (e) {
            const gone = /has been closed|crashed|Target closed|disconnected/i.test(String(e?.message ?? e))
            // the last page's about:blank landing late: once more
            if (/interrupted by another navigation/.test(String(e?.message)) && attempt < 2) continue
            if (gone && attempt < 2) {
                console.log(`  ${idOf(entry)}: the browser closed, opening it again`)
                await openBrowser()
                continue
            }
            failed.push(`${idOf(entry)}: ${String(e.message ?? e).split('\n')[0].slice(0, 200)}`)
            console.log(`${idOf(entry)}: FAILED ${String(e.message ?? e).split('\n')[0].slice(0, 240)}`)
            if (e.software) softwareStop = true
            else await openBrowser().catch(err => console.log(`  could not open a new browser: ${String(err.message ?? err).slice(0, 120)}`))
            break
        }
    }
    if (softwareStop) {
        console.log('the browser renders with SwiftShader (no GPU): ending the run (--allow-software for development)')
        break
    }
}
if (browser) await browser.close().catch(() => {})

// every row from its folder: its previews' URLs (setUrls), what its marker found (the frame check), its uses links
const index = args['no-uses'] ? undefined : await catalogIndex().catch(e => { console.log(`no uses links: the catalog index failed (${e.message})`); return undefined })
// the assets by name (lower case), for the copies: name → keys
const byName = new Map()
for (const k of index?.keys ?? []) {
    const name = k.slice(k.indexOf('/') + 1).toLowerCase()
    byName.set(name, [...byName.get(name) ?? [], k])
}
const links = []
const unmatched = new Map() // asset URL → examples, for the report
for (const row of rows) {
    const dir = path.join(args.out, row.previews)
    setUrls(row, dir)
    const markerFile = path.join(dir, DONE)
    if (!fs.existsSync(markerFile)) continue
    const marker = JSON.parse(fs.readFileSync(markerFile, 'utf8'))
    const m = JSON.parse(row.metadata)
    if (typeof marker.frame === 'boolean') m.frame = marker.frame
    row.metadata = JSON.stringify(m)
    if (!index) continue
    const uses = new Set()
    for (const u of marker.assets ?? []) {
        const key = assetOf(u, index, byName)
        if (key && key !== `${row.source}/${row.name}`) uses.add(key)
        // a file of its own (not a page's query, not a map's streamed tiles) the catalog doesn't have: for the report
        else if (!key && MODEL_OR_ENV.test(new URL(u).pathname) && !/(^|\.)tile\.googleapis\.com$/.test(new URL(u).hostname)) unmatched.set(u, [...unmatched.get(u) ?? [], row.name])
    }
    for (const to of [...uses].sort()) links.push({from_asset: `${row.source}/${row.name}`, relation: 'uses', to_asset: to})
}
// a list entry's own links (a fork: derived_from the example it was forked from)
for (const e of list.assets) for (const [relation, to] of e.relations ?? []) links.push({from_asset: `${e.source}/${e.name}`, relation, to_asset: to})
// --rows released: only the examples threepipe.org has (an insert checks each page's URL): the others wait for the release.
// --rows only: the --only ones (add-example writes one row)
const keep = e => args.rows === 'released' ? !e.broken : args.rows === 'unreleased' ? !!e.broken : args.rows === 'only' ? !!only?.includes(idOf(e)) : true
const written = rows.filter((_, i) => keep(list.assets[i]))
const writtenKeys = new Set(written.map(r => `${r.source}/${r.name}`))
fs.writeFileSync(catalogPath, JSON.stringify({rows: written, links: links.filter(l => writtenKeys.has(l.from_asset)), failed: []}, null, 2))
if (written.length !== rows.length) console.log(`catalog.json: ${written.length} rows (--rows ${args.rows})`)
const rendered = rows.filter(r => fs.existsSync(path.join(args.out, r.previews, DONE))).length
console.log(`rendered ${done} now (${rendered} of ${rows.length} have previews), failed ${failed.length}${failed.length ? ':\n  ' + failed.join('\n  ') : ''}`)
console.log(`${links.length} uses links; models and environments loaded that the catalog doesn't have: ${unmatched.size}`)
fs.writeFileSync(path.join(args.out, 'unmatched-assets.json'), JSON.stringify(Object.fromEntries(unmatched), null, 1))
process.exit(failed.length ? 1 : 0)
