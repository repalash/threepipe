// HDRI previews as Poly Haven's thumbnails look: the whole panorama on top (computed from the HDRI's pixels by
// hdri-views.mjs), and four spheres (glass, white, chrome, light blue) on a checker floor lit by the HDRI below (the HDRI
// studio page, examples/_hdri-studio, with EnvShadowsPlugin), both tone mapped with AgX and Blender's Punchy look.
//
//   npm run assets -- render-hdris --out <dir with catalog.json> --page <URL of the site serving examples/_hdri-studio>
//       [--only A,B] [--limit N] [--force] [--connect <ws URL> --connect-host <Host header>]
//
// Per environment row of <out>/catalog.json (kind environment: the HDRIs), into its folder <out>/p/samples/<folder>/<name>/
// (the row's previews; then cloud:upload p/samples, assets -- insert):
//   thumb-512.webp, thumb-1024.webp      square: the panorama over the sphere strip (2:1 each), the catalog's cards
//   thumb-1024x768.webp                   4:3, the strip cropped to 4:1: Poly Haven's own layout
// and on the row: thumb_url, metadata.thumbnails, metadata.light (the sun's elevation and azimuth, its share of the light,
// the dynamic range in stops, the colour temperature), metadata.exposure (kept). Exposure: the panorama 1.6 x the row's
// exposure (1 for Poly Haven, from its brightness for ambientCG), calibrated on Poly Haven's thumbnails; the strip the
// same, unless an open floor would be brighter than MAX_FLOOR or two stops darker (then up to two stops nearer).
// The HDRI read: Poly Haven's 2k .hdr; ambientCG's preview EXR (1536 x 768; its downloads are zips).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {parseArgs} from 'node:util'
import {createRequire} from 'node:module'
import sharp from 'sharp'

const {values: args} = parseArgs({options: {
    out: {type: 'string'},
    page: {type: 'string'},
    only: {type: 'string'},
    limit: {type: 'string'},
    force: {type: 'boolean', default: false},
    pw: {type: 'string', default: '.'}, // where Playwright is installed
    timeout: {type: 'string', default: '240'},
    // a remote Playwright browser server (ws URL) instead of a local Chromium, with the Host header it wants: a real GPU
    // when this machine's renders with EXR lighting lose the WebGL context (the macOS VM's virtual GPU does)
    connect: {type: 'string'},
    'connect-host': {type: 'string'},
    // render on SwiftShader (the CPU) without stopping (as render-catalog's --allow-software). Otherwise a SwiftShader
    // renderer ends the run: no GPU (a launched Chromium without one, or a VM's GPU that crashed: Chrome falls back silently)
    'allow-software': {type: 'boolean', default: false},
}})
if (!args.out || !args.page) throw new Error('--out and --page are needed')
const FILES = 'https://files.threepipe.org'
// its own marker: render-catalog's `.rendered` in the same folder says the videos are done, not these stills
const DONE = '.rendered-hdri'
const EXPOSURE = 1.6
// the most light an open floor shows in the strip: Poly Haven's rural_asphalt_road (a midday sun, open-floor luminance
// 1.773) at 1.6. A HDRI exposed from its brightness (ambientCG) can be much brighter on an open floor than in its
// picture (a forest: shade in the picture, sun on the floor), and its strip would be white
const MAX_FLOOR = 1.6 * 1.773
const {chromium} = createRequire(path.resolve(args.pw, 'package.json'))('playwright')
const views = path.join(path.dirname(new URL(import.meta.url).pathname), 'hdri-views.mjs')

const catalogPath = path.join(args.out, 'catalog.json')
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
const only = args.only?.split(',')
let rows = catalog.rows.filter(r => r.kind === 'environment' && (!only || only.includes(r.name) || only.includes(r.source + '/' + r.name)))
if (args.limit) rows = rows.slice(0, parseInt(args.limit))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hdri-'))

/** The file to read and light with: Poly Haven's 2k .hdr, ambientCG's preview EXR */
function envUrl(row) {
    const files = JSON.parse(row.metadata ?? '{}').files ?? []
    const hdr = files.find(f => f.format === 'hdr' && (f.resolution || '').toLowerCase() === '2k') ?? files.find(f => f.format === 'hdr')
    if (hdr) return hdr.url
    // ambientCG's single files: its default, the LQ preview EXR (1536 x 768)
    const exr = files.find(f => f.format === 'exr' && f.resolution === '1.5k')
    if (exr) return exr.url
    if (row.source === 'ambientcg') return `https://acg-media.struffelproductions.com/file/ambientCG-Web/media/hdri-preview/${row.name}/${row.name}_LQ.exr`
    throw new Error('no .hdr file and no known preview EXR')
}

const browser = args.connect
    ? await chromium.connect(args.connect, args['connect-host'] ? {headers: {Host: args['connect-host']}} : {})
    : await chromium.launch({args: ['--use-angle=metal', '--enable-gpu']})
let done = 0
const failed = []
let rendererChecked = false
for (const row of rows) {
    const dir = path.join(args.out, row.previews)
    if (!args.force && fs.existsSync(path.join(dir, DONE))) continue
    fs.mkdirSync(dir, {recursive: true})
    const start = Date.now()
    const page = await browser.newPage({viewport: {width: 1024, height: 512}, deviceScaleFactor: 2})
    try {
        const metadata = JSON.parse(row.metadata ?? '{}')
        const exposure = EXPOSURE * (metadata.exposure || 1)
        const url = envUrl(row)
        // the top: the panorama, from the HDRI's pixels
        const file = path.join(tmp, row.name + (url.endsWith('.exr') ? '.exr' : '.hdr'))
        const res = await fetch(url, {headers: {'User-Agent': 'threepipe-catalog'}})
        if (!res.ok) throw new Error(`${url}: ${res.status}`)
        fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
        execFileSync('node', [views, file, path.join(tmp, row.name), String(exposure)], {env: {...process.env, ONLY_TOP: '1', TM: 'agx', LOOK: 'punchy'}})
        const {floorLight} = JSON.parse(execFileSync('node', [views, file, path.join(tmp, row.name), '1'], {env: {...process.env, MEASURE: '1'}, encoding: 'utf8'}).trim().split('\n').pop())
        // the open floor's light between MAX_FLOOR / 4 and MAX_FLOOR, moving at most two stops from the panorama's
        // exposure (a forest's sunny floor comes down, a covered pavilion's dim one goes up; inside the band, as Poly
        // Haven's HDRIs are, the strip has the panorama's exposure)
        const floor = exposure * floorLight, fl = Math.max(floorLight, 1e-6)
        const stripExposure = floor > MAX_FLOOR ? Math.max(exposure / 4, MAX_FLOOR / fl) : floor < MAX_FLOOR / 4 ? Math.min(exposure * 4, MAX_FLOOR / 4 / fl) : exposure
        fs.rmSync(file)
        // the strip: the spheres, lit by the HDRI (2:1, twice the pixels)
        const q = new URLSearchParams({hdri: row.source + '/' + row.name, env: url, layout: 'polyhaven', ground: 'checker', exposure: String(stripExposure), tonemap: 'agx', look: 'punchy'})
        await page.goto(`${args.page}/examples/_hdri-studio/index.html?${q}`, {timeout: 120_000})
        await page.waitForFunction(() => !!window.__studio, null, {timeout: parseInt(args.timeout) * 1000})
        // the GPU, checked on every page: a lost GPU makes the browser fall back to SwiftShader without a word
        const renderer = await page.evaluate(() => {
            const gl = window.__viewer.renderManager.webglRenderer.getContext()
            const info = gl.getExtension('WEBGL_debug_renderer_info')
            return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
        })
        if (!rendererChecked) { rendererChecked = true; console.log(`  WebGL: ${renderer}`) }
        if (/SwiftShader/i.test(renderer) && !args['allow-software']) {
            console.log(`the browser renders with SwiftShader (${renderer}), no GPU: ending the run. Restart the GPU (the VM) or connect to one, check the WebGL renderer, rerun (it continues)`)
            await page.close()
            break
        }
        await page.addStyleTag({content: '.tp-dfwv, #tweakpaneUiContainer { display: none !important }'})
        // converged: the progressive plugin's own frame count (the studio sets it, studioQuality), not a number of our own
        await page.waitForFunction(() => {
            const v = window.__viewer, p = v.getPlugin('ProgressivePlugin')
            return p ? p.isConverged(true) : v.renderManager.frameCount >= 64
        }, null, {timeout: parseInt(args.timeout) * 1000, polling: 500})
        const strip = Buffer.from((await page.evaluate(() => window.__viewer.getScreenshotDataUrl({mimeType: 'image/png'}))).split(',')[1], 'base64')
        const m = await page.evaluate(() => window.__studio.studio().measure)
        // compose: square (panorama 2:1 over the strip 2:1) and 4:3 (the strip's middle 4:1)
        const top = await sharp(path.join(tmp, row.name + '-phtop.png')).resize(1024, 512).toBuffer()
        const bottom = await sharp(strip).resize(1024, 512).toBuffer()
        const square = await sharp({create: {width: 1024, height: 1024, channels: 3, background: '#000'}}).composite([{input: top, top: 0, left: 0}, {input: bottom, top: 512, left: 0}]).png().toBuffer()
        const band = await sharp(bottom).extract({left: 0, top: 128, width: 1024, height: 256}).toBuffer()
        await sharp(square).webp({quality: 88}).toFile(path.join(dir, 'thumb-1024.webp'))
        await sharp(square).resize(512, 512).webp({quality: 88}).toFile(path.join(dir, 'thumb-512.webp'))
        await sharp({create: {width: 1024, height: 768, channels: 3, background: '#000'}}).composite([{input: top, top: 0, left: 0}, {input: band, top: 512, left: 0}]).webp({quality: 88}).toFile(path.join(dir, 'thumb-1024x768.webp'))
        fs.rmSync(path.join(tmp, row.name + '-phtop.png'))
        // the row
        const at = name => `${FILES}/${row.previews}/${name}`
        const size = name => fs.statSync(path.join(dir, name)).size
        metadata.thumbnails = [
            {url: at('thumb-512.webp'), width: 512, height: 512, size: size('thumb-512.webp')},
            {url: at('thumb-1024.webp'), width: 1024, height: 1024, size: size('thumb-1024.webp')},
            {url: at('thumb-1024x768.webp'), width: 1024, height: 768, size: size('thumb-1024x768.webp'), layout: 'polyhaven'},
        ]
        metadata.light = {
            sunElevation: Math.round(m.sun.elevation * 10) / 10, sunAzimuth: Math.round(m.sun.azimuth * 10) / 10,
            sunShare: Math.round(m.sunShare * 1000) / 1000, stops: Math.round(m.dynamicRange * 10) / 10, kelvin: Math.round(m.kelvin),
        }
        metadata.exposure = metadata.exposure || 1
        row.metadata = JSON.stringify(metadata)
        row.thumb_url = at('thumb-512.webp')
        // `exposure` is the row's (render-catalog's setUrls publishes it as metadata.exposure); the panorama's is 1.6 times it
        fs.writeFileSync(path.join(dir, DONE), JSON.stringify({at: new Date().toISOString(), exposure: metadata.exposure, panoramaExposure: exposure, stripExposure, floorLight, light: metadata.light}))
        fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 1))
        done++
        console.log(`${row.source}/${row.name}: ${((Date.now() - start) / 1000).toFixed(1)} s, sun ${metadata.light.sunElevation} deg, ${metadata.light.stops} stops, ${metadata.light.kelvin} K`)
    } catch (e) {
        failed.push(row.name)
        console.log(`${row.source}/${row.name}: FAILED ${String(e.message ?? e).slice(0, 240)}`)
    }
    await page.close()
}
await browser.close()
fs.rmSync(tmp, {recursive: true, force: true})
console.log(`rendered ${done}, failed ${failed.length}${failed.length ? ': ' + failed.join(' ') : ''}`)
