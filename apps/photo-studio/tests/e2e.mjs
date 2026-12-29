// The studio in a browser against a local threepipe cloud: sign in, save, open again, drafts, imports, undo.
//   npm run dev:cloud                    (at the repository's root, another terminal)
//   npm run test:e2e [-- <name> ...]     builds with VITE_CLOUD=http://localhost:8787, serves it, runs the scenarios at once
import {execFileSync, spawn} from 'node:child_process'
import path from 'node:path'
import {chromium} from '@playwright/test'

const app = path.resolve(import.meta.dirname, '..'), PORT = 8141, BASE = `http://localhost:${PORT}/`, CLOUD = process.env.VITE_CLOUD || 'http://localhost:8787'
const files = name => path.join(app, 'tests/files', name)
const only = process.argv.slice(2)

const assert = (ok, what) => { if (!ok) throw new Error(what) }
const equal = (a, b, what) => assert(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`)

async function open(ctx, query = '') {
    const page = await ctx.newPage()
    page.errors = []
    page.on('pageerror', e => page.errors.push(e.message))
    if (process.env.LOG) page.on('console', m => m.text().includes('GL Driver') || console.log('    ', m.type(), m.text().slice(0, 400)))
    await page.goto(BASE + query)
    await ready(page)
    return page
}
async function ready(page) {
    await page.waitForFunction(() => document.getElementById('load').hidden && document.querySelector('#shots button') && document.getElementById('account')?.title
        || /unavailable/.test(document.getElementById('load').textContent), null, {timeout: 60000})
    const failed = await page.$eval('#load', e => e.hidden ? '' : e.textContent)
    assert(!failed, failed)
}
const power = page => page.$eval('#evNow', e => e.value)
const setPower = (page, v) => page.evaluate(n => { const e = document.getElementById('evNow'); e.value = n; e.dispatchEvent(new Event('change')) }, v)
const click = (page, sel) => page.$eval(sel, e => e.click())
const saved = page => page.waitForSelector('#saveProject[data-state=saved]', {state: 'attached', timeout: 40000})
const title = page => page.$eval('#project', e => e.textContent)

/** From the studio's sign-in button through threepipe cloud and back, as a person does it. */
async function signIn(page, user) {
    await page.click('.cloudHello button.primary')
    await page.click('text=Local sign-in')
    await page.fill('[name=username]', user)
    await page.fill('[name=password]', 'password-for-tests')
    await page.click('button[type=submit]')
    // the first time on an account, the app asks; after that it comes straight back
    const allow = page.locator('button:has-text("Allow")'), back = page.waitForURL(BASE + '**', {timeout: 60000})
    await Promise.race([allow.click().catch(() => {}), back])
    await back
    await ready(page)
}
// small, with the library closed: software GL draws the 42 lighting previews otherwise
const context = browser => browser.newContext({viewport: {width: 1000, height: 420}})
const newUser = () => 'ps' + Math.random().toString(36).slice(2, 10)

const scenarios = {
    // the shot on screen survives the trip to the sign-in page, is saved after it, and opens on another device
    async save(browser) {
        const user = newUser(), ctx = await context(browser), page = await open(ctx, '?model=ring')
        await setPower(page, 2.5)
        await click(page, '#saveProject')
        await signIn(page, user)
        equal([await title(page), await power(page)], ['Solitaire', '2.5'], 'after signing in')
        assert(!page.url().includes('tp_cloud'), 'the key left the address bar')
        await saved(page)
        await setPower(page, 1.2) // a change after a save saves itself
        await page.waitForSelector('#saveProject:not([data-state=saved])', {state: 'attached'})
        await saved(page)

        const other = await context(browser), there = await open(other, '?model=ring')
        await click(there, '#account')
        await signIn(there, user)
        await there.click('.cloudTile button[title=Solitaire]', {timeout: 20000})
        await there.waitForFunction(() => document.getElementById('evNow').value === '1.2', null, {timeout: 40000})
        // both have it open now: the first to save wins, the other is told
        await setPower(there, 3)
        await saved(there)
        await setPower(page, -1)
        await page.waitForSelector('#cloudConflict', {timeout: 40000})
        await page.click('text=Save mine as a copy')
        await saved(page)
        await click(there, '#projects')
        await there.waitForSelector('.cloudTile button[title="Solitaire copy"]', {timeout: 20000})
        equal(await power(there), '3.0', 'the other device kept its own')
        return [page, there]
    },
    // the person's own model: kept on the device over a reload, then in the drive once, opened from there
    async model(browser) {
        const user = newUser(), ctx = await context(browser), page = await open(ctx, '?model=ring')
        await page.setInputFiles('#files', files('box.glb'))
        await page.waitForFunction(() => document.getElementById('project').textContent === 'box', null, {timeout: 30000})
        await setPower(page, 2)
        await page.waitForTimeout(3500)
        await page.goto(BASE)
        await ready(page)
        equal([await title(page), await power(page)], ['box', '2.0'], 'after a reload')
        await click(page, '#saveProject')
        await signIn(page, user)
        await saved(page)
        const other = await context(browser), there = await open(other, '?model=ring')
        await click(there, '#account')
        await signIn(there, user)
        await there.click('.cloudTile button[title=box]', {timeout: 20000})
        await there.waitForFunction(() => document.getElementById('project').textContent === 'box' && document.getElementById('evNow').value === '2.0', null, {timeout: 40000})
        // the same file again is the same model in the drive
        await there.setInputFiles('#files', files('box.glb'))
        await there.waitForTimeout(6000)
        await click(there, '#projects')
        await there.click('.cloudTabs button:nth-child(2)')
        await there.waitForSelector('.cloudTile')
        equal(await there.$$eval('.cloudTile', t => t.length), 1, 'models in the drive')
        return [page, there]
    },
    async imports(browser) {
        const page = await open(await context(browser), '?model=ring')
        for (const name of ['draco', 'meshopt']) {
            await page.setInputFiles('#files', files(name + '.glb'))
            await page.waitForFunction(n => document.getElementById('project').textContent === n, name, {timeout: 30000})
        }
        return [page]
    },
    async undo(browser) {
        const page = await open(await context(browser), '?model=ring')
        const can = () => page.evaluate(() => ['undo', 'redo'].map(id => !document.getElementById(id).disabled))
        const first = await power(page), box = await page.locator('#gate').boundingBox()
        await setPower(page, 2)
        await page.waitForFunction(() => !document.getElementById('undo').disabled)
        await click(page, '#undo')
        equal([await power(page), ...await can()], [first, false, true], 'undone')
        await page.mouse.click(box.x + 20, box.y + 20)
        await page.waitForTimeout(400)
        equal(await can(), [false, true], 'a click that changes nothing leaves redo')
        await click(page, '#redo')
        equal(await power(page), '2.0', 'redone')
        await page.$eval('#pickStage', s => { s.value = 'Soundstage'; s.dispatchEvent(new Event('change')) })
        await page.waitForFunction(() => document.getElementById('room').textContent.startsWith('Automotive'))
        await page.waitForTimeout(400)
        await click(page, '#undo')
        equal([await page.$eval('#pickStage', e => e.value), await power(page)], ['auto', '2.0'], 'the layout is a step of its own')
        return [page]
    },
}

const names = only.length ? only : Object.keys(scenarios)
execFileSync('npm', ['run', '-s', 'build', '--', '--outDir', 'dist-e2e', '--logLevel', 'error'], {cwd: app, stdio: ['ignore', 'ignore', 'inherit'], env: {...process.env, VITE_CLOUD: CLOUD}})
const server = spawn('npx', ['vite', 'preview', '--outDir', 'dist-e2e', '--port', String(PORT), '--strictPort', '--host', 'localhost'], {cwd: app, stdio: 'ignore', detached: true})
let failed = 0
try {
    for (let i = 0; i < 50; i++) if (await fetch(BASE).then(r => r.ok, () => false)) break; else await new Promise(r => setTimeout(r, 200))
    await Promise.all(names.map(async name => {
        const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
        const t = Date.now()
        try {
            const pages = await scenarios[name](browser)
            const errors = pages.flatMap(p => p.errors)
            assert(!errors.length, 'page errors: ' + errors.join(' | '))
            console.log(`ok   ${name} (${Math.round((Date.now() - t) / 1000)} s)`)
        } catch (e) {
            failed++
            console.log(`FAIL ${name}: ${e.message}`)
            for (const [i, page] of browser.contexts().flatMap(c => c.pages()).entries()) {
                console.log('     page', i, page.errors, await page.$eval('#toast', el => el.textContent).catch(() => ''), await page.$eval('.cloudDialog[open] .cloudNote', el => el.textContent).catch(() => ''))
                if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/${name}-${i}.png`}).catch(() => {})
            }
        } finally { await browser.close() }
    }))
} finally { process.kill(-server.pid) }
process.exit(failed ? 1 : 0)
