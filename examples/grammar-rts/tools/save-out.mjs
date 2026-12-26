// Saving out on the sandboxed preview (the files host's CSP, an opaque origin: blob:null links): Playwright WebKit with
// an iPhone 15 and Chromium with a Pixel 7. Save to a file: the share sheet where the browser shares files (stubbed
// here: neither headless browser has one; its file checked), its refusal or cancel falling back; the download link on
// Android and computers; on iOS no link (it opens the JSON as a page) but the save code. Copy save code: the clipboard
// or the selected box; Paste save code loads it back, the match alike to the tick. The real share API's presence is
// logged. NOPERM=1: without clipboard permission. node examples/grammar-rts/tools/save-out.mjs [webkit|chromium]   (a static server of the repo root on 9231)
import {chromium, devices, webkit} from 'playwright'

const base = process.env.BASE ?? 'http://127.0.0.1:9231/'
const which = process.argv[2] ?? 'webkit'
const CSP = 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock allow-presentation'
const browser = which === 'webkit' ? await webkit.launch() : await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const device = which === 'webkit' ? devices['iPhone 15'] : devices['Pixel 7']
// (NOPERM=1: no clipboard permission, as a page that may not use the Clipboard API: the text box and execCommand)
const ctx = await browser.newContext({...device, ...which === 'chromium' && !process.env.NOPERM ? {permissions: ['clipboard-read', 'clipboard-write']} : {}})
const page = await ctx.newPage()
const errors = []
// (WebKit logs the files host's CSP flag allow-presentation as unknown: the host's header, not the game)
page.on('console', m => { if (m.type() === 'error' && !/allow-presentation' is an invalid sandbox flag/.test(m.text())) errors.push(m.text().slice(0, 200)) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
let failed = 0
const log = (...a) => console.log(...a)
const check = (ok, what) => { log(ok ? '  ok' : '  FAIL', what); if (!ok) failed++ }
const ev = (f, a) => page.evaluate(f, a)
// the page sandboxed as the files host serves it (and its modules with CORS: an opaque origin loads them cross-origin)
// (only the local server's responses: the catalog's files already come with CORS)
await page.route(u => /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(String(u)), async route => {
    const res = await route.fetch()
    const headers = {...res.headers(), 'access-control-allow-origin': '*'}
    if (/\/examples\/grammar-rts\/(index\.html)?$/.test(new URL(route.request().url()).pathname)) headers['content-security-policy'] = CSP
    await route.fulfill({response: res, headers})
})
// the share sheet stubbed (window.__shareMode: 'native' leaves the browser's own, else 'ok', 'deny', 'cancel', 'none')
await page.addInitScript(() => {
    const real = {share: navigator.share, canShare: navigator.canShare}
    window.__realShare = {share: typeof real.share, canShare: typeof real.canShare}
    window.__shareMode = 'native'
    Object.defineProperty(navigator, 'canShare', {configurable: true, get: () => window.__shareMode === 'native' ? real.canShare?.bind(navigator) : window.__shareMode === 'none' ? undefined : (d => !!d?.files?.length)})
    Object.defineProperty(navigator, 'share', {configurable: true, get: () => window.__shareMode === 'native' ? real.share?.bind(navigator) : window.__shareMode === 'none' ? undefined : async d => {
        const f = d.files[0]
        window.__shared = {name: f.name, type: f.type, size: f.size, text: await f.text(), title: d.title}
        if (window.__shareMode === 'deny') throw new DOMException('not allowed', 'NotAllowedError')
        if (window.__shareMode === 'cancel') throw new DOMException('cancelled', 'AbortError')
    }})
})
await page.goto(base + 'examples/grammar-rts/index.html?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0', {timeout: 120000})
check(await ev(() => { try { void window.localStorage; return false } catch { return true } }), 'the page is sandboxed (an opaque origin)')
await page.waitForFunction(() => window.__game?.ready, null, {timeout: 600000, polling: 1000})
log(which, 'native share API:', JSON.stringify(await ev(() => window.__realShare)), 'isSecureContext', await ev(() => isSecureContext))
const status = () => page.locator('#gc-menu-status').textContent()
const openMenu = async() => { await page.locator('#gc-top .menu').tap(); await page.waitForSelector('#gc-menu [data-go="downloadSave"]', {timeout: 10000}) }
await openMenu()
const strip = d => { const o = typeof d === 'string' ? JSON.parse(d) : JSON.parse(JSON.stringify(d)); delete o.savedAt; delete o.kind; return o }
const now = await ev(() => window.__game.saveData())

// 1. the share sheet: its file
await ev(() => { window.__shareMode = 'ok' })
await page.locator('#gc-menu [data-go="downloadSave"]').tap()
await page.waitForFunction(() => window.__shared, null, {timeout: 10000}).catch(() => {})
const shared = await ev(() => window.__shared)
check(shared && shared.type === 'application/json' && /^gablecrown-.*\.json$/.test(shared.name) && JSON.parse(shared.text).kind === 'gablecrown-save', `Save to a file shares ${shared?.name} (${Math.round((shared?.size ?? 0) / 1024)} kB, application/json)`)
check(JSON.stringify(strip(shared.text)) === JSON.stringify(strip(now)), 'the shared file is the match')
await page.waitForFunction(() => /Saved as/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 5000}).catch(() => {})
check(/Saved as/.test(await status()), `and says so: "${await status()}"`)
// 2. cancelled: says so, nothing else
await ev(() => { window.__shareMode = 'cancel'; window.__shared = null })
await page.locator('#gc-menu [data-go="downloadSave"]').tap()
await page.waitForFunction(() => /cancelled/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 5000}).catch(() => {})
check(/cancelled/.test(await status()), `cancelled: "${await status()}"`)
// 3. refused (a sandbox that will not share), and 4. no share sheet: the fallback
for (const mode of ['deny', 'none']) {
    await ev(m => { window.__shareMode = m; window.__shared = null }, mode)
    if (which === 'chromium') {
        const dl = page.waitForEvent('download', {timeout: 15000}).catch(() => null)
        await page.locator('#gc-menu [data-go="downloadSave"]').tap()
        const d = await dl
        const path = d ? await d.path().catch(() => null) : null
        const {readFileSync} = await import('node:fs')
        check(!!d && !!path && JSON.parse(readFileSync(path, 'utf8')).kind === 'gablecrown-save', `${mode === 'deny' ? 'the share refused' : 'no share sheet'}: the download link saves ${d?.suggestedFilename()}`)
        await page.waitForFunction(() => /Saved as/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 5000}).catch(() => {})
        check(/Saved as .*Downloads/.test(await status()), `and says so: "${await status()}"`)
    } else {
        const pages0 = ctx.pages().length
        let downloaded = false
        page.once('download', () => { downloaded = true })
        await page.locator('#gc-menu [data-go="downloadSave"]').tap()
        await page.waitForFunction(() => { const b = document.getElementById('gc-savecode'); return b && !b.hidden && b.value.length > 100 }, null, {timeout: 15000}).catch(() => {})
        const box = await ev(() => { const b = document.getElementById('gc-savecode'); return {shown: !b.hidden, n: b.value.length, start: b.value.slice(0, 12)} })
        check(!downloaded && ctx.pages().length === pages0, `${mode === 'deny' ? 'the share refused' : 'no share sheet'} on iOS: no download link (it would open the JSON as a page)`)
        check(box.shown && box.start === 'GABLECROWN1:', `the save code shown instead (${Math.round(box.n / 1024)} kB of text)`)
        check(/Could not save a file/.test(await status()), `and says why: "${(await status()).slice(0, 110)}…"`)
    }
}
// 5. Copy save code, then Paste save code: the match back, playing on alike
await ev(() => { window.__shareMode = 'native' })
await page.locator('#gc-menu [data-go="copySaveCode"]').tap()
await page.waitForFunction(() => /Copied|would not copy/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 15000}).catch(() => {})
const copied = await status()
const code = await ev(() => document.getElementById('gc-savecode').value)
let clip = ''
try { clip = await ev(() => navigator.clipboard.readText()) } catch { clip = '(the clipboard cannot be read here)' }
log(`  copy: "${copied.slice(0, 120)}" · clipboard ${clip === code ? 'holds the code' : clip.slice(0, 40)}`)
check(/Copied/.test(copied) || /would not copy/.test(copied), 'Copy save code says what happened')
check(code.startsWith('GABLECROWN1:') && code.length < JSON.stringify(now).length / 3, `the code: ${Math.round(code.length / 1024)} kB for ${Math.round(JSON.stringify(now).length / 1024)} kB of JSON`)
await page.locator('#gc-menu [data-go="loadMenu"]').tap()
await page.locator('#gc-menu [data-go="pasteMenu"]').tap()
await page.locator('#gc-pastecode').fill('not a save')
await page.locator('#gc-menu [data-go="loadCode"]').tap()
await page.waitForFunction(() => /not a Gablecrown save code/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 5000}).catch(() => {})
check(/not a Gablecrown save code/.test(await status()), `a wrong code: "${await status()}"`)
await page.locator('#gc-pastecode').fill(code)
await page.locator('#gc-menu [data-go="loadCode"]').tap()
await page.waitForFunction(t => window.__game?.ready && window.__game.world.tick >= t && document.getElementById('gc-menu').style.display === 'none', now.tick, {timeout: 600000, polling: 500})
await ev(() => window.__game.pause(true))
const cur = await ev(() => window.__game.saveData())
const caught = await ev(([d, m]) => window.__game.runSave(d, m), [now, (cur.tick - now.tick) / 600])
check(JSON.stringify(strip(caught)) === JSON.stringify(strip(cur)), `the pasted save loads the match (${cur.tick - now.tick} ticks on)`)
const a2 = await ev(() => window.__game.runOn(2)), b2 = await ev(d => window.__game.runSave(d, 2), cur)
check(JSON.stringify(strip(a2)) === JSON.stringify(strip(b2)), 'and plays on exactly as the original (two minutes)')
await page.screenshot({path: `/tmp/save-out-${which}.png`, timeout: 120000}).catch(() => {})
log('errors', errors.slice(0, 8))
log(failed ? `FAILED ${failed}` : 'ALL OK')
await browser.close()
process.exit(failed || errors.length ? 1 : 0)
