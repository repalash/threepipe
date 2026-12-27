// The review page (review/) on the Mac's GPU browser: pictures of pieces at an iPad's and a phone's size.
// node examples/grammar-rts/tools/review.mjs [out-dir]   env PIECES=homestead/hearth,hewers/crown  SIZES=1180x820,390x844  BASE (a static server of the repo root)
import {mkdirSync, readFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const out = process.argv[2] ?? 'tmp/review'
mkdirSync(out, {recursive: true})
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
try {
    for (const size of (process.env.SIZES ?? '1180x820,390x844').split(',')) {
        const [width, height] = size.split('x').map(Number)
        const page = await (await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, hasTouch: true, isMobile: true})).newPage()
        page.on('pageerror', e => console.log(size, 'pageerror', e.message.slice(0, 400)))
        page.on('console', m => { if (m.type() === 'error') console.log(size, 'error', m.text().slice(0, 300)) })
        for (const piece of (process.env.PIECES ?? 'homestead/hearth,hearthhall/guild,hewers/crown').split(',')) {
            const t0 = Date.now()
            await page.goto((process.env.BASE ?? 'http://9231.threepipe.aibox.localhost/') + `examples/grammar-rts/review/?piece=${piece}`, {timeout: 60000})
            await page.waitForFunction(() => window.__review?.shown, null, {timeout: 60000, polling: 100})
            const ms = Date.now() - t0
            await page.waitForFunction(() => window.__review.progress >= 14, null, {timeout: 15000, polling: 100}).catch(() => {})
            await page.waitForTimeout(400)
            await page.screenshot({path: `${out}/${size}-${piece.replace('/', '-')}.png`})
            console.log(size, piece, ms, 'ms')
        }
        await page.close()
    }
} finally {
    await browser.close()
}
