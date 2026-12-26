// Cloud saves end to end, against the live service (teenyapp.com project "gablecrown"): from the sandboxed preview
// (the files host's CSP served locally: an opaque origin, `Origin: null`, no storage: the key in the address) and
// from a normal desktop page. Save to cloud makes a key and saves; Load from cloud lists and loads it back (the match
// alike to the tick); Show my save key / Use a save key restore it on a second "device" (a fresh context); a wrong key
// and offline are said in words. Each run uses fresh random keys and deletes its saves after.
// node examples/grammar-rts/tools/cloud-saves.mjs   (a static server of the repo root on 9231)
import {chromium} from 'playwright'

const base = process.env.BASE ?? 'http://127.0.0.1:9231/'
const CSP = 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock allow-presentation'
const CLOUD = 'https://gablecrown.app.teenyapp.com'
const browser = await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
let failed = 0
const log = (...a) => console.log(...a)
const check = (ok, what) => { log(ok ? '  ok' : '  FAIL', what); if (!ok) failed++ }
const keys = []

async function open(sandboxed, hash = '') {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 800}})
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)) })
    if (sandboxed) await page.route(u => /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(String(u)), async route => {
        const res = await route.fetch()
        const headers = {...res.headers(), 'access-control-allow-origin': '*'}
        if (/\/examples\/grammar-rts\/(index\.html)?$/.test(new URL(route.request().url()).pathname)) headers['content-security-policy'] = CSP
        await route.fulfill({response: res, headers})
    })
    await page.goto(base + 'examples/grammar-rts/index.html?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0' + hash, {timeout: 120000})
    await page.waitForFunction(() => window.__game?.ready, null, {timeout: 600000, polling: 1000})
    return {ctx, page, errors}
}
const status = page => page.locator('#gc-menu-status').textContent()
const waitStatus = (page, re) => page.waitForFunction(r => new RegExp(r).test(document.getElementById('gc-menu-status')?.textContent ?? ''), re.source, {timeout: 30000}).catch(() => {})
const strip = d => { const o = JSON.parse(JSON.stringify(d)); delete o.savedAt; delete o.kind; return o }

for (const sandboxed of [true, false]) {
    log(sandboxed ? '— the sandboxed preview' : '— a desktop page')
    const {ctx, page, errors} = await open(sandboxed)
    if (sandboxed) check(await page.evaluate(() => { try { void localStorage; return false } catch { return true } }), 'sandboxed: an opaque origin, no storage')
    await page.evaluate(() => window.__game.simulate(0.5))
    await page.locator('#gc-top .menu').click()
    await page.locator('#gc-menu [data-go="saveMenu"]').click()
    await page.locator('#gc-menu [data-go="cloudSaveMenu"]').click()
    const saved = await page.evaluate(() => window.__game.saveData())
    await page.locator('#gc-menu [data-cloud="c2"]').click()
    await waitStatus(page, /Saved to the cloud|Not saved/)
    const st = await status(page)
    check(/Saved to the cloud/.test(st), `Save to cloud: "${st.slice(0, 120)}"`)
    if (sandboxed) check(/cannot remember your save key/.test(st), 'and, in the sandbox, says the page cannot keep the key')
    const key = await page.evaluate(() => { const b = document.querySelector('#gc-menu [data-go="showKey"]'); return b ? 'has' : 'none' })
    check(key === 'has', 'Show my save key is offered')
    await page.locator('#gc-menu [data-go="showKey"]').click()
    const k = await page.locator('#gc-keybox').inputValue()
    keys.push(k)
    check(/^[A-Za-z0-9_-]{32,64}$/.test(k), `the key shows (${k.length} characters)`)
    if (sandboxed) {
        await page.locator('#gc-menu [data-go="keyToAddress"]').click()
        check((await page.evaluate(() => location.hash)).includes('savekey=' + k), 'Keep it in the address: the key in the page\'s address')
    }
    // the server has it, and the list shows it
    const list = await (await fetch(CLOUD + '/saves/list', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({key: k})})).json()
    check(list.saves?.some(s => s.slot === 'c2'), 'the service lists it under the key')
    // load it back in the same page
    await page.locator('#gc-menu [data-go="goBack"]').click()
    await page.locator('#gc-top .menu').click().catch(() => {})
    await page.locator('#gc-menu [data-go="loadMenu"]').click()
    await page.locator('#gc-menu [data-go="cloudLoadMenu"]').click()
    await page.waitForFunction(() => !document.querySelector('#gc-menu [data-cloud="c2"]')?.disabled, null, {timeout: 30000}).catch(() => {})
    await page.locator('#gc-menu [data-cloud="c2"]').click()
    await page.waitForFunction(t => window.__game?.ready && window.__game.world.tick >= t && document.getElementById('gc-menu').style.display === 'none', saved.tick, {timeout: 600000, polling: 500})
    await page.evaluate(() => window.__game.pause(true))
    const cur = await page.evaluate(() => window.__game.saveData())
    const caught = await page.evaluate(([d, m]) => window.__game.runSave(d, m), [saved, (cur.tick - saved.tick) / 600])
    check(JSON.stringify(strip(caught)) === JSON.stringify(strip(cur)), `Load from cloud: the match back (${cur.tick - saved.tick} ticks on)`)
    check(errors.length === 0, `no errors (${errors.slice(0, 2).join(' | ')})`)
    await ctx.close()

    // a second device: Use a save key, then its save loads
    const dev = await open(sandboxed)
    await dev.page.locator('#gc-top .menu').click()
    await dev.page.locator('#gc-menu [data-go="loadMenu"]').click()
    await dev.page.locator('#gc-menu [data-go="cloudLoadMenu"]').click()
    await waitStatus(dev.page, /No save key/)
    check(/No save key here yet/.test(await status(dev.page)), 'a new device: says there is no key yet')
    await dev.page.locator('#gc-menu [data-go="useKeyMenu"]').click()
    await dev.page.locator('#gc-usekey').fill('not a key')
    await dev.page.locator('#gc-menu [data-go="applyKey"]').click()
    check(/not a save key/.test(await status(dev.page)), 'a wrong key: refused in words')
    await dev.page.locator('#gc-usekey').fill(k)
    await dev.page.locator('#gc-menu [data-go="applyKey"]').click()
    await waitStatus(dev.page, /Using that key|Key kept/)
    check(/1 cloud save found/.test(await status(dev.page)), `Use a save key: "${await status(dev.page)}"`)
    await dev.page.locator('#gc-menu [data-go="goBack"]').click()
    await dev.page.locator('#gc-menu [data-go="cloudLoadMenu"]').click().catch(async() => { await dev.page.locator('#gc-menu [data-go="loadMenu"]').click(); await dev.page.locator('#gc-menu [data-go="cloudLoadMenu"]').click() })
    await dev.page.waitForFunction(() => !document.querySelector('#gc-menu [data-cloud="c2"]')?.disabled, null, {timeout: 30000}).catch(() => {})
    await dev.page.locator('#gc-menu [data-cloud="c2"]').click()
    check(await dev.page.waitForFunction(t => window.__game?.ready && window.__game.world.tick >= t && document.getElementById('gc-menu').style.display === 'none', saved.tick, {timeout: 600000, polling: 500}).then(() => true, () => false), 'the other device loads it')
    // offline: said in words
    await dev.ctx.setOffline(true)
    await dev.page.locator('#gc-top .menu').click()
    await dev.page.locator('#gc-menu [data-go="saveMenu"]').click()
    await dev.page.locator('#gc-menu [data-go="cloudSaveMenu"]').click()
    await dev.page.locator('#gc-menu [data-cloud="c3"]').click()
    await waitStatus(dev.page, /offline|reach/)
    check(/offline|Could not reach/.test(await status(dev.page)), `offline: "${(await status(dev.page)).slice(0, 100)}"`)
    await dev.ctx.close()
}
// tidy up: the test saves deleted
for (const k of keys) for (const slot of ['c2', 'c3', 'auto']) await fetch(CLOUD + '/saves/delete', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({key: k, slot})}).catch(() => {})
log(failed ? `FAILED ${failed}` : 'ALL OK')
await browser.close()
process.exit(failed ? 1 : 0)
