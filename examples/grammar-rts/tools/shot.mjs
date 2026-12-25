// A screenshot of a Gablecrown page in headless Chromium (software GL: slow, for checking shapes, not looks).
// node examples/grammar-rts/tools/shot.mjs '<page path and query>' out.png [width height] [waitMs]
// e.g. node examples/grammar-rts/tools/shot.mjs 'examples/grammar-rts/preview/?g=house&values=0,1' /tmp/house.png
// a 6th argument is a script run on the page once it is ready: '__game.autoplay(); return __game.simulate(10)'
// EXTRA (a JSON list of [script, file]) takes more shots of the same page after the first.
// The dev server must run (npm run dev -- --host 0.0.0.0 --port 5179); BASE overrides its URL.
// The page is ready when window.__preview.done (the preview) or window.__game.ready (the game) is set.
import {chromium} from 'playwright'

const [page0, out = '/tmp/shot.png', w = '1400', h = '800', wait = '2500', script = ''] = process.argv.slice(2)
const base = process.env.BASE ?? 'http://127.0.0.1:5179/'
const browser = await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const page = await browser.newPage({viewport: {width: Number(w), height: Number(h)}})
const errors = []
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
const t0 = Date.now()
await page.goto(base + page0, {timeout: 120000})
await page.waitForFunction(() => window.__preview?.done || window.__preview?.error || window.__game?.ready, null, {timeout: 600000, polling: 500})
// a script to run once it is ready (async allowed), e.g. "__game.autoplay(); __game.simulate(10)"
if (script) console.log('script:', JSON.stringify(await page.evaluate(`(async () => { ${script} })()`)))
await page.waitForTimeout(Number(wait))
const state = await page.evaluate(() => window.__preview ?? window.__game?.summary?.())
console.log(JSON.stringify({ms: Date.now() - t0, state}, null, 1))
if (errors.length) console.log(errors.slice(0, 30).join('\n'))
// a frame in software GL can take long: pause the game's loop while the shot is taken
await page.evaluate(() => window.__game?.pause?.(true))
await page.screenshot({path: out, timeout: 240000})
// more shots of the same page: EXTRA='[["script", "/tmp/b.png"], …]' (each script runs, then a frame, then the shot)
for (const [js, file] of JSON.parse(process.env.EXTRA ?? '[]')) {
    console.log('extra:', JSON.stringify(await page.evaluate(`(async () => { ${js} })()`)))
    await page.waitForTimeout(Number(wait))
    await page.screenshot({path: file, timeout: 240000})
}
await browser.close()
