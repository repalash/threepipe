// Opens a published version of the game (release.mjs) as people do, on the Mac's GPU browser (~/.aibox/host/browser.url):
// the game starts and draws, the asset browser stands, a part says how it is made, and no file is missing.
// node examples/grammar-rts/tools/live.mjs <x.y.z> [board,items]   (some of the checks only: it is not marked as checked then)
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const version = process.argv[2], base = `https://files.threepipe.org/p/gablecrown/v/${version}/`, out = join(tmpdir(), 'gablecrown', version)
mkdirSync(out, {recursive: true})
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const phone = {viewport: {width: 393, height: 660}, deviceScaleFactor: 2, hasTouch: true, isMobile: true}
const only = process.argv[3]?.split(',')
const checks = [
    ['game', {viewport: {width: 1280, height: 800}}, '?start=1&seed=7&size=128', () => window.__game?.ready],
    ['board', phone, 'board/', () => /not yet/.test(document.getElementById('info')?.textContent ?? '')],
    ['field', phone, 'field/', () => window.__field?.grass.triangles > 1000],
    ['items', phone, 'items/?item=garden-bench', () => window.__items?.shown === 'garden-bench'],
    ['ground', phone, 'ground/?land=dry', () => window.__ground?.field.grass.triangles > 1000],
    ['part', phone, 'examples/grammar-rts/review/index.html?piece=kit-house/hearth&part=/oak', () => document.querySelector('#rules li')],
]
let bad = 0
try {
    for (const [name, options, path, up] of checks.filter(c => !only || only.includes(c[0]))) {
        const context = await browser.newContext(options), page = await context.newPage(), wrong = [], t = Date.now()
        page.on('response', r => { if (r.status() >= 400) wrong.push(r.status() + ' ' + r.url()) })
        page.on('pageerror', e => wrong.push(e.message.slice(0, 200)))
        await page.goto(base + path, {timeout: 30000})
        const ok = await page.waitForFunction(up, null, {timeout: 90000, polling: 250}).then(() => true, () => false)
        await page.waitForTimeout(1500)
        await page.screenshot({path: join(out, `live-${name}.png`)})
        console.log(ok && !wrong.length ? 'ok  ' : 'BAD ', name, ((Date.now() - t) / 1000).toFixed(1) + ' s', ...wrong)
        if (!ok || wrong.length) bad++
        await context.close()
        if (!ok) break
    }
} finally { await browser.close() }
if (bad || only) process.exit(bad ? 1 : 0)
writeFileSync(join(out, '.checked'), new Date().toISOString())
