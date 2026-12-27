// The board (board/) on the Mac's GPU browser: a picture of each section, its frame rate while the camera moves.
// node examples/grammar-rts/tools/board.mjs [out-dir]   env AT=Homes,Kit:auto (a section, and how it is shown), W, H, BASE (a static server of the repo root)
import {mkdirSync, readFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const out = process.argv[2] ?? 'tmp/board'
mkdirSync(out, {recursive: true})
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const page = await (await browser.newContext({viewport: {width: Number(process.env.W ?? 1600), height: Number(process.env.H ?? 900)}})).newPage()
page.on('pageerror', e => console.log('pageerror', e.message.slice(0, 400)))
page.on('console', m => { if (m.type() === 'error') console.log('error', m.text().slice(0, 300)) })
try {
    const t0 = Date.now()
    await page.goto((process.env.BASE ?? 'http://9231.threepipe.aibox.localhost/') + 'examples/grammar-rts/board/?frames=24&at=Homes', {timeout: 60000})
    await page.waitForFunction(() => window.__board, null, {timeout: 90000, polling: 300})
    console.log('ready', (Date.now() - t0) / 1000, 's', await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) }))
    for (const a of (process.env.AT ?? 'Homes,Everything').split(',')) {
        const [name, show] = a.split(':')
        await page.evaluate(([n, s]) => { window.__board.setShow(s ?? 'full'); window.__board.fit(n) }, [name, show])
        const fps = await page.evaluate(() => new Promise(done => { let n = 0; const t = performance.now(), f = () => { n++; window.__board.viewer.setDirty(); const d = performance.now() - t; if (d < 1000) requestAnimationFrame(f); else done(Math.round(n / d * 1000)) }; f() }))
        await page.waitForTimeout(1200)
        await page.screenshot({path: `${out}/${a.replace(':', '-')}.png`})
        console.log(a, fps, 'fps')
    }
} finally {
    await browser.close()
}
