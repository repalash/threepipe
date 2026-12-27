// Gablecrown's key art, rendered on the Mac's GPU browser (~/.aibox/host/browser.url): each shot of keyart/ (its
// look, or the game's own with LOOK=game), accumulated, saved as a PNG, and a contact sheet of them (ffmpeg).
// node examples/grammar-rts/tools/keyart.mjs [out-dir]   env SHOTS=close,town (default all), LOOK=keyart|game|both,
// GRADES=filmic,vivid (grades.ts; a sheet with a row a shot and a column a grade), W, H (1920 × 1080), FRAMES (accumulated, 64), Q (more of the page's query), BASE (a static server of the repo root
// on 9231, reached from the Mac as http://9231.threepipe.aibox.localhost/)
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const out = process.argv[2] ?? 'tmp/keyart'
mkdirSync(out, {recursive: true})
const base = process.env.BASE ?? 'http://9231.threepipe.aibox.localhost/'
const W = Number(process.env.W ?? 1920), H = Number(process.env.H ?? 1080)
const looks = (process.env.LOOK ?? 'keyart') === 'both' ? ['game', 'keyart'] : [process.env.LOOK ?? 'keyart']
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const page = await (await browser.newContext({viewport: {width: W, height: H}})).newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message.slice(0, 300)))
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 300)) })
const ev = (f, a) => page.evaluate(f, a)
try {
    const q = `clean=1&frames=${process.env.FRAMES ?? 64}${process.env.Q ? '&' + process.env.Q : ''}`
    await page.goto(base + 'examples/grammar-rts/keyart/?' + q, {timeout: 120000})
    await page.waitForFunction(() => window.__keyart, null, {timeout: 600000, polling: 1000})
    const renderer = await ev(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) })
    console.log('renderer', renderer)
    console.log('dressing', JSON.stringify(await ev(() => window.__keyart.dressing?.stats ?? null)))
    const ids = process.env.SHOTS ? process.env.SHOTS.split(',') : await ev(() => window.__keyart.SHOTS.map(s => s.id))
    const files = []
    const grades = process.env.GRADES ? process.env.GRADES.split(',') : [null]
    for (const id of ids) for (const look of looks) for (const grade of grades) {
        const t0 = Date.now()
        await ev(([s, l, g]) => window.__keyart.show(s, l, g ?? undefined), [id, look, grade])
        await page.waitForFunction(() => { const p = window.__keyart.progress; return p.frame >= p.of }, null, {timeout: 300000, polling: 250})
        await page.waitForTimeout(300)
        const url = await ev(() => window.__keyart.viewer.getScreenshotDataUrl({mimeType: 'image/png'}))
        const file = `${out}/${id}-${look}${grade ? '-' + grade : ''}.png`
        writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
        const perf = await ev(() => window.__keyart.perf())
        console.log(id, look, `${Date.now() - t0} ms`, 'calls', perf.drawCalls, 'tris', perf.triangles, '→', file)
        files.push(file)
    }
    if (files.length > 1) {
        const cols = grades[0] ? grades.length : Math.min(3, files.length), rows = Math.ceil(files.length / cols)
        const inputs = files.flatMap(f => ['-i', f])
        const scaled = files.map((_, k) => `[${k}]scale=640:-1[s${k}]`).join(';')
        const layout = files.map((_, k) => `${(k % cols) * 640}_${Math.floor(k / cols) * 360}`).join('|')
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${scaled};${files.map((_, k) => `[s${k}]`).join('')}xstack=inputs=${files.length}:layout=${layout}:fill=black`, '-frames:v', '1', `${out}/contact.jpg`])
        console.log('contact sheet', `${out}/contact.jpg`, `${cols}×${rows}`)
    }
} finally {
    if (errors.length) console.log('page errors/warnings:\n' + [...new Set(errors)].slice(0, 30).join('\n'))
    await browser.close()
}
