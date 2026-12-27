// Gablecrown's look lab on the Mac's GPU browser (~/.aibox/host/browser.url): the same camera with the ingredients added
// one at a time (0 the look as it was … 7 all of them), a PNG each, and a strip of the eight.
// node examples/grammar-rts/tools/looklab.mjs [out-dir]   env STEPS=0,7 (default all), W, H (1600 × 900), FRAMES (32),
// CLOSE=1 (two close looks at 8 m after them), SCALE (1), BASE (a static server of the repo root on 9231, npm run test:e2e:serve -- -p 9231)
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const out = process.argv[2] ?? 'tmp/looklab'
mkdirSync(out, {recursive: true})
const W = Number(process.env.W ?? 1600), H = Number(process.env.H ?? 900), steps = (process.env.STEPS ?? '0,1,2,3,4,5,6,7').split(',').map(Number)
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const page = await (await browser.newContext({viewport: {width: W, height: H}})).newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message.slice(0, 600)))
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 900)) })
try {
    await page.goto((process.env.BASE ?? 'http://9231.threepipe.aibox.localhost/') + `examples/grammar-rts/looklab/?clean=1&step=0&scale=${process.env.SCALE ?? 1}&frames=${process.env.FRAMES ?? 32}`, {timeout: 120000})
    await page.waitForFunction(() => window.__lab, null, {timeout: 180000, polling: 500})
    console.log('renderer', await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) }))
    const files = []
    const looks = process.env.CLOSE ? [['close-thatch-wall', 23.2, 2.7, 23.2, 8, 0.35, 24], ['close-garden-paving', 25.2, 0.4, 19.6, 8, 0.75, 34]] : []
    for (const n of [...steps, ...looks]) {
        await page.evaluate(k => Array.isArray(k) ? window.__lab.close(...k.slice(1)) : window.__lab.step(k), n)
        await page.waitForTimeout(400)
        await page.waitForFunction(() => { const p = window.__lab.progress; return p.frame >= p.of }, null, {timeout: 120000, polling: 200})
        const url = await page.evaluate(() => window.__lab.viewer.getScreenshotDataUrl({mimeType: 'image/png'}))
        const file = `${out}/${Array.isArray(n) ? n[0] : n}.png`
        writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
        files.push(file)
        console.log(Array.isArray(n) ? n[0] : n, '→', file)
    }
    if (files.length === 8) {
        const names = ['0 Before', '1 + violet-blue shade', '2 + white, glowing pale surfaces', '3 + emerald greens', '4 + painted, simple surfaces', '5 + pure accents', '6 + miniature blur', '7 + dense planting (everything)']
        const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
        const cells = files.map((_, k) => `[${k}]scale=960:540,pad=960:590:0:50:color=0x23263a,drawtext=fontfile=${font}:text='${names[k].replace(/,/g, '\\,')}':x=16:y=13:fontsize=25:fontcolor=white[s${k}]`)
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap(f => ['-i', f]), '-filter_complex',
            `${cells.join(';')};${files.map((_, k) => `[s${k}]`).join('')}xstack=inputs=8:layout=${files.map((_, k) => `${k % 2 * 960}_${Math.floor(k / 2) * 590}`).join('|')}`, '-frames:v', '1', '-q:v', '3', `${out}/strip.jpg`])
        console.log('strip', `${out}/strip.jpg`)
    }
} finally {
    if (errors.length) console.log('page errors/warnings:\n' + [...new Set(errors)].slice(0, 12).join('\n'))
    await browser.close()
}
