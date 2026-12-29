// A film of the sandbox, made frame by frame on the Mac's GPU browser (VIDEO.md): the page's clock is ours (film/clock.mjs), so each frame is
// finished and 1/60 s after the last. node examples/grammar-rts/tools/film.mjs <out.mp4> [--from 0] [--to 99] [--every 1] [--dots 2] [--keep dir]
//   --every 30: a look at it, two pictures a second (what is between is worked out, not drawn sharp)
import {spawn} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const [to_ = 'tmp/film.mp4', ...rest] = process.argv.slice(2), opt = (n, or) => { const k = rest.indexOf('--' + n); return k < 0 ? or : rest[k + 1] }
const from = +opt('from', 0), until = +opt('to', 999), every = +opt('every', 1), dots = +opt('dots', every > 1 ? 1 : 2), keep = opt('keep', ''), FPS = 60, script = opt('script', 'sandbox')
const base = process.env.BASE ?? 'http://9233.threepipe.aibox.localhost/examples/grammar-rts/', here = f => new URL('./film/' + f, import.meta.url)
const {chromium} = createRequire('/tmp/pw/node_modules/playwright/index.js')('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const page = await (await browser.newContext({viewport: {width: 1920, height: 1080}, deviceScaleFactor: dots})).newPage()
page.on('pageerror', e => console.log('ERROR', e.stack.slice(0, 400)))
page.on('console', m => { if (m.type() === 'log' || m.type() === 'error' && !/Failed to load/.test(m.text())) console.log('·', m.text().slice(0, 200)) })
page.setDefaultTimeout(40000)
await page.route('**/saves/put', r => r.abort())
for (const f of ['clock.mjs']) await page.addInitScript({path: here(f).pathname})
const t0 = Date.now()
try {
    await page.goto(base + 'items/index.html?play=1')
    await page.waitForFunction(() => window.__items?.game._things?.get('town-centre')?.children[0]?.children.length)
    await page.locator('[data-go=new]').click()
    await page.locator('[data-go=begin]').click()
    await page.waitForTimeout(3500)
    for (const f of ['set.mjs', script + '.mjs']) await page.addScriptTag({path: here(f).pathname})
    const long = Math.min(until, await page.evaluate(d => window.film.ready(d), dots))
    console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(0)} s; ${long} s of film from ${from}`)
    const enc = keep ? null : spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS / every), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', '-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', to_], {stdio: ['pipe', 'inherit', 'inherit']})
    if (keep) mkdirSync(keep, {recursive: true})
    const all = Math.round(long * FPS), EACH = every > 1 ? every : 6
    let sent = 0
    for (let k = 0; k < all; k += EACH) {
        const got = await page.evaluate(([a, n, e, begin, q]) => window.film.run(a, n, e, begin, q), [k, Math.min(EACH, all - k), every, Math.round(from * FPS), every > 1 ? 0.86 : 0.95])
        for (const [n, data] of got) { const b = Buffer.from(data, 'base64'); sent++; if (keep) writeFileSync(`${keep}/${String(n).padStart(5, '0')}.jpg`, b); else if (!enc.stdin.write(b)) await new Promise(r => enc.stdin.once('drain', r)) }
        if (Math.floor(k / 300) !== Math.floor((k + EACH) / 300)) console.log(`${((k + EACH) / FPS).toFixed(1)} s, ${sent} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s gone`)
    }
    if (enc) { enc.stdin.end(); await new Promise(r => enc.on('close', r)) }
    writeFileSync((keep || to_) + '.sounds.json', JSON.stringify(await page.evaluate(() => window.film.heard)))
    console.log('done', sent, 'frames in', ((Date.now() - t0) / 1000).toFixed(0), 's')
} finally { await browser.close() }
