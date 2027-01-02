// The studio in a browser against a local threepipe cloud: sign in, save, open again, drafts, imports, undo.
//   npm run dev:cloud                    (at the repository's root, another terminal)
//   npm run test:e2e [-- <name> ...]     builds with VITE_CLOUD=http://localhost:8787, serves it, runs the scenarios at once
import {execFileSync, spawn} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {chromium} from '@playwright/test'
import {ASSETS} from '../src/assets.js'

const app = path.resolve(import.meta.dirname, '..'), PORT = 8141, BASE = `http://localhost:${PORT}/`, CLOUD = process.env.VITE_CLOUD || 'http://localhost:8787'
const only = process.argv.slice(2)

const assert = (ok, what) => { if (!ok) throw new Error(what) }
const equal = (a, b, what) => assert(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`)

/** The full studio, with the last project. A plain address opens the first page. */
const FULL = '?quick=0'
async function open(ctx, query = FULL) {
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

/** Signs in from the studio's dialog, in the small window. The studio stays as it is, and nothing else is asked. */
async function signIn(page, user) {
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('.cloudProvider:has-text("local account")')])
    const closed = popup.waitForEvent('close', {timeout: 30000})
    await login(popup, user)
    await closed
    await page.waitForSelector('#account.signedIn', {state: 'attached'})
}
/** The same where the browser allows no window: the page itself goes, and comes back to the project. */
async function signInSamePage(page, user) {
    await page.evaluate(() => { window.open = () => null })
    await page.click('.cloudProvider:has-text("local account")')
    await page.waitForURL(CLOUD + '/**')
    const back = page.waitForURL(BASE + '**', {timeout: 60000})
    await login(page, user)
    await back
    await ready(page)
}
async function login(page, user) {
    await page.fill('[name=username]', user)
    await page.fill('[name=password]', 'password-for-tests')
    await page.click('button[type=submit]')
}
// small, with the library closed: software GL draws the 42 lighting previews otherwise
const context = browser => browser.newContext({viewport: {width: 1000, height: 420}})
const newUser = () => 'ps' + Math.random().toString(36).slice(2, 10)

/** Walk-in studios one after the other: each opens, is a picture of its own, and its main lamp drives the room */
async function visitPlaces(browser, places) {
    const ctx = await browser.newContext({viewport: {width: 900, height: 420}}), page = await open(ctx)
    const mean = () => page.evaluate(() => {
        const c = document.createElement('canvas')
        c.width = c.height = 64
        const draw = c.getContext('2d'), sum = [0, 0, 0]
        draw.imageSmoothingQuality = 'high'
        draw.drawImage(document.getElementById('beauty'), 0, 0, 64, 64)
        draw.getImageData(0, 0, 64, 64).data.forEach((x, i) => { if (i % 4 < 3) sum[i % 4] += x / 4096 })
        return sum
    })
    const settled = async () => { await page.waitForTimeout(1200); await page.waitForFunction(() => document.getElementById('load').hidden, null, {timeout: 90000}); await page.waitForTimeout(1500) }
    const seen = []
    for (const [id, name] of places) {
        await page.$eval('#pickStage', (s, v) => { s.value = v; s.dispatchEvent(new Event('change')) }, 'place:' + id)
        await settled()
        equal(await page.$eval('#room', e => e.textContent), name, 'its name')
        const bright = await mean()
        assert(seen.every(other => other.some((x, i) => Math.abs(x - bright[i]) > 5)), name + ' is a picture of its own')
        seen.push(bright)
        await setPower(page, -5)
        await settled()
        const all = rgb => rgb.reduce((a, x) => a + x), dim = await mean()
        assert(all(dim) < all(bright) * .99, `${name}: darker without its main lamp: ${all(dim).toFixed(1)} after ${all(bright).toFixed(1)}`)
    }
    return [page]
}
const scenarios = {
    // a plain address: the first page, Quick edit, the full studio. A reload stays there, and Continue goes back to it
    async start(browser) {
        const ctx = await context(browser), page = await ctx.newPage()
        page.errors = []
        page.on('pageerror', e => page.errors.push(e.message))
        const screen = () => page.evaluate(() => document.getElementById('goalPicker') ? 'first page' : document.body.classList.contains('quick') ? 'quick' : 'full')
        await page.goto(BASE)
        await page.waitForSelector('#goalPicker[open]')
        equal(await page.$('#resumeWork'), null, 'nothing to continue')
        await page.click('[data-goal=jewelry]')
        await ready(page)
        equal([await screen(), await title(page)], ['quick', 'Solitaire'], 'after a card')
        await page.click('#styleCards button:nth-child(3)')
        await page.waitForFunction(() => /On this device/.test(document.getElementById('saveProject').title), null, {timeout: 20000})
        await page.waitForTimeout(1500)
        await page.reload()
        await ready(page)
        equal([await screen(), await title(page)], ['quick', 'Solitaire'], 'Quick edit after a reload')
        await click(page, '#fullEditor')
        equal(await screen(), 'full', 'the full studio')
        await setPower(page, 2.5)
        await page.waitForFunction(() => /On this device/.test(document.getElementById('saveProject').title), null, {timeout: 20000})
        await page.waitForTimeout(1500)
        await page.reload()
        await ready(page)
        equal([await screen(), await power(page)], ['full', '2.5'], 'after a reload')
        await page.click('#home')
        await page.waitForSelector('#resumeWork')
        await page.click('#resumeWork')
        await ready(page)
        equal([await screen(), await power(page)], ['full', '2.5'], 'Continue')

        // a link stays until the first change: untouched, a reload opens the same; then it opens the work
        await page.goto(BASE + '?quick=1&goal=listing')
        await ready(page)
        await page.reload()
        await ready(page)
        equal([await screen(), await title(page)], ['quick', 'Relay runner'], 'a look nobody changed, after a reload')
        // to the full studio, still untouched: what the look set (the format, the white) is there after a reload
        const look = () => page.evaluate(() => [document.getElementById('aspect').value, document.getElementById('rigPick').value])
        await click(page, '#fullEditor')
        const before = await look()
        equal(new URL(page.url()).search, '?quick=0', 'the address of the full studio')
        await page.waitForTimeout(2500)
        await page.reload()
        await ready(page)
        equal([await screen(), await title(page), ...await look()], ['full', 'Relay runner', ...before], 'the look in the full studio, after a reload')
        await page.goto(BASE + '?quick=1&goal=listing&model=ring')
        await ready(page)
        await page.reload()
        await ready(page)
        equal(await title(page), 'Solitaire', 'the model of the link, with the look of another')
        await page.goto(BASE + '?quick=1&model=ring&surface=plain')
        await ready(page)
        equal(new URL(page.url()).search, '?quick=1&model=ring&surface=plain', 'a link stays while nothing changed')
        await page.click('#styleCards button:nth-child(3)')
        await page.waitForFunction(() => location.search === '?quick=1', null, {timeout: 20000})
        // straight into the full studio: Continue goes back there. Path tracing has a link of its own
        await page.goto(BASE + '?model=ring')
        await ready(page)
        await setPower(page, 1.5)
        await page.click('#home') // at once: the change is written before the page goes
        await page.click('#resumeWork')
        await ready(page)
        equal([await screen(), await power(page)], ['full', '1.5'], 'Continue, after a link to the full studio')
        await page.goto(BASE + '?trace=1')
        await ready(page)
        equal([await screen(), await page.getAttribute('#liveTrace', 'aria-pressed')], ['full', 'true'], 'a link to path tracing')
        return [page]
    },
    // one sign-in for threepipe cloud and the studio, and one sign-out
    async account(browser) {
        const user = newUser(), ctx = await context(browser), cloud = await ctx.newPage()
        await cloud.goto(CLOUD + '/login?redirect=/drive')
        await login(cloud, user)
        await cloud.waitForURL(CLOUD + '/**')
        const session = () => cloud.evaluate(() => fetch('/api/v1/drive').then(r => r.status))
        equal(await session(), 200, 'signed in on the cloud')
        const page = await open(ctx, '?model=ring')
        await page.waitForSelector('#account.signedIn', {state: 'attached', timeout: 20000})
        // signed out there: here too, when the studio opens again
        equal(await cloud.evaluate(() => fetch('/api/v1/table/users/auth/logout', {method: 'POST'}).then(r => r.status)), 200, 'signed out on the cloud')
        await page.reload()
        await ready(page)
        await page.waitForSelector('#account:not(.signedIn)', {state: 'attached', timeout: 20000})
        // signed in and out here: there too. The sign-in has no project in it, Projects has
        const inDialog = () => page.$eval('.cloudAccount', d => [d.querySelector('h2').textContent, d.querySelector('.cloudName')?.value])
        await click(page, '#projects')
        equal(await inDialog(), ['Projects', 'Solitaire'], 'Projects, signed out')
        await page.evaluate(() => document.querySelector('.cloudAccount').close())
        await click(page, '#account')
        equal(await inDialog(), ['Account', undefined], 'the sign-in')
        await signIn(page, user)
        equal(await session(), 200, 'signed in on the studio')
        await click(page, '.cloudAccount [aria-label="Sign out"], .cloudAccount [title="Sign out"]')
        await page.waitForSelector('#account:not(.signedIn)', {state: 'attached'})
        for (let i = 0; i < 50 && await session() !== 401; i++) await page.waitForTimeout(100)
        equal(await session(), 401, 'signed out on the studio')
        return [page]
    },
    // the shot on screen is saved once the person signed in, who stays signed in, and opens on another device
    async save(browser) {
        const user = newUser(), ctx = await context(browser), page = await open(ctx, '?model=ring')
        await setPower(page, 2.5)
        await click(page, '#saveProject')
        await signIn(page, user)
        equal([await title(page), await power(page)], ['Solitaire', '2.5'], 'after signing in')
        await saved(page)
        await page.goto(BASE + FULL)
        await ready(page)
        await page.waitForSelector('#account.signedIn', {state: 'attached'})
        equal(await power(page), '2.5', 'on the next visit')
        // it says saved until the change is noticed, so the request itself is waited for
        const sent = p => p.waitForResponse(r => r.request().method() === 'PUT' && r.ok() && r.url().startsWith(CLOUD) && /project\.json/.test(r.url()), {timeout: 40000})
        let sending = sent(page)
        await setPower(page, 1.2) // a change after a save saves itself
        await sending
        await saved(page)

        const other = await context(browser), there = await open(other, '?model=ring')
        await click(there, '#account')
        await signIn(there, user)
        await there.click('.cloudTile button[title=Solitaire]', {timeout: 20000})
        await there.waitForFunction(() => document.getElementById('evNow').value === '1.2', null, {timeout: 40000})
        // both have it open now: the first to save wins, the other is told
        sending = sent(there)
        await setPower(there, 3)
        await sending
        await saved(there)
        await setPower(page, -1)
        await page.waitForSelector('.cloudConflict', {timeout: 40000})
        await page.click('text=Save mine as a copy')
        await saved(page)
        await click(there, '#projects')
        await there.waitForSelector('.cloudTile button[title="Solitaire copy"]', {timeout: 20000})
        equal(await power(there), '3.0', 'the other device kept its own')
        return [page, there]
    },
    // two tabs, and two accounts, on one device: nobody's work replaces another's
    async tabs(browser) {
        const ctx = await context(browser), one = await open(ctx, '?model=ring')
        const kept = page => page.waitForFunction(() => /On this device/.test(document.getElementById('saveProject').title), null, {timeout: 20000})
        await setPower(one, 2.5)
        await kept(one)
        await one.waitForTimeout(3000)
        const two = await open(ctx) // the same project
        equal(await power(two), '2.5', 'the second tab opens it')
        await setPower(two, 1.1)
        await two.waitForTimeout(3500)
        await setPower(one, 3)
        await one.waitForTimeout(3500)
        await click(two, '#projects')
        await two.waitForFunction(() => document.querySelectorAll('.cloudTile').length === 2, null, {timeout: 10000})

        // the first person's model and project are not the second one's
        await one.setInputFiles('#files', files('box.glb'))
        await one.waitForFunction(() => document.getElementById('project').textContent === 'box', null, {timeout: 30000})
        await click(one, '#saveProject')
        await signIn(one, newUser())
        await saved(one)
        await two.waitForSelector('#account.signedIn', {state: 'attached'}) // the other tab followed
        await click(one, '#projects')
        await one.click('.cloudFoot button')
        await two.waitForSelector('#account:not(.signedIn)', {state: 'attached'})
        const second = newUser()
        await signIn(one, second)
        await click(one, '#saveProject')
        await saved(one)
        const other = await context(browser), there = await open(other, '?model=ring')
        await click(there, '#account')
        await signIn(there, second)
        await there.click('.cloudTile button[title=box]', {timeout: 20000})
        await there.waitForFunction(() => document.getElementById('project').textContent === 'box', null, {timeout: 40000})
        return [one, two, there]
    },
    // the person's own model: kept on the device over a reload, then in the drive once, opened from there
    async model(browser) {
        const user = newUser(), ctx = await context(browser), page = await open(ctx, '?model=ring')
        await page.setInputFiles('#files', files('box.glb'))
        await page.waitForFunction(() => document.getElementById('project').textContent === 'box', null, {timeout: 30000})
        await page.waitForTimeout(3500)
        // deleted from the device while it is open, then changed: it is kept again, with its model
        page.once('dialog', d => d.accept())
        await click(page, '#projects')
        await page.waitForSelector('.cloudTile')
        await click(page, '.cloudTile button[title="Delete box"]')
        await page.waitForFunction(() => !document.querySelector('.cloudTile'))
        await page.evaluate(() => document.querySelector('.cloudAccount').close())
        await setPower(page, 2)
        await page.waitForTimeout(3500)
        await page.goto(BASE + FULL)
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
    // lighting kept as a preset, and an exported photo, both in the drive and there on another device
    async library(browser) {
        const user = newUser(), ctx = await context(browser), page = await open(ctx, '?model=ring')
        await setPower(page, 3.3)
        await click(page, '#rail [data-panel=lights]')
        await click(page, '#savePreset')
        await signInSamePage(page, user) // and then it asks for the name
        assert(!page.url().includes('tp_cloud'), 'the key left the address bar')
        await page.fill('.cloudSmall input', 'My <key> & rim')
        await page.click('.cloudSmall button.primary')
        await page.waitForFunction(() => [...document.getElementById('rigPick').options].some(o => o.text === 'My key rim'), null, {timeout: 30000})
        await click(page, '#render')
        await page.selectOption('#res', '1024')
        const [file] = await Promise.all([page.waitForEvent('download'), page.click('#go')])
        assert(/^Solitaire_.*1024x1024\.png$/.test(file.suggestedFilename()), file.suggestedFilename())
        await page.waitForFunction(() => /renders/.test(document.getElementById('toast').textContent), null, {timeout: 30000})

        const other = await context(browser), there = await open(other, '?model=ring')
        await click(there, '#account')
        await signIn(there, user)
        await there.waitForFunction(() => [...document.getElementById('rigPick').options].some(o => o.text === 'My key rim'), null, {timeout: 30000})
        await there.click('.cloudTabs button:nth-child(3)')
        await there.waitForSelector(`.cloudTile button[title="${file.suggestedFilename()}"]`, {timeout: 20000})
        await there.evaluate(() => {
            document.querySelector('.cloudAccount').close()
            const pick = document.getElementById('rigPick')
            pick.value = [...pick.options].find(o => o.text === 'My key rim').value
            pick.dispatchEvent(new Event('change'))
        })
        equal(await power(there), '3.3', 'the preset lights as it was saved')
        return [page, there]
    },
    // the studios and the sets with a light of their own: picked from pictures, kept over a reload, animated in a film
    async sets(browser) {
        // wide enough for the panel to stand next to the photo: over it, it closes after a choice
        const ctx = await browser.newContext({viewport: {width: 1100, height: 420}}), page = await open(ctx)
        const room = () => page.$eval('#room', e => e.textContent)
        await click(page, '#rail [data-panel=set]')
        equal(await page.$$eval('#setTiles button', b => b.length), 23, 'four studios, ten sets and nine walk-in studios')
        // the note and the picture at once, the page not held up, and the view and the panel as they were
        const pick = async value => {
            await click(page, `[data-set="${value}"]`)
            const now = await page.waitForFunction(() => !document.getElementById('load').hidden && document.getElementById('load').innerText, null, {timeout: 3000})
            assert(/Preparing/.test(await now.jsonValue()), 'the note')
            await page.waitForFunction(() => document.getElementById('load').hidden, null, {timeout: 40000})
            equal(await page.evaluate(() => [document.body.dataset.mode, document.getElementById('library').hidden]), ['shot', false], 'the view and the panel')
        }
        await pick('Light box')
        equal(await room(), 'Jewelry Lightbox', 'the light box for a bottle')
        equal(await page.$eval('#setTiles .on span', e => e.textContent), 'Lightbox', 'its picture is marked')
        await pick('set:blinds')
        equal(await room(), 'Wood blinds set', 'a set')
        await page.evaluate(() => {
            const e = document.querySelector('#quick [data-key=amount]')
            e.value = .2
            e.dispatchEvent(new Event('input', {bubbles: true}))
            e.dispatchEvent(new Event('change', {bubbles: true}))
        })
        await page.waitForFunction(() => /On this device/.test(document.getElementById('saveProject').title), null, {timeout: 20000})
        await page.waitForTimeout(3000)
        await page.reload()
        await ready(page)
        equal(await room(), 'Wood blinds set', 'the set after a reload')
        await click(page, '#lamp0')
        equal(await page.$eval('#quick [data-key=amount]', e => +e.value), .2, 'its slats after a reload')
        await click(page, '#sourceMotion')
        await page.waitForSelector('#motionEditor[open] #moStrip button', {timeout: 40000})
        equal(await page.$$eval('#motionEditor button', b => b.some(x => x.textContent === 'Hold source still')), true, 'the light moves in the film')
        return [page]
    },
    // a walk-in studio: the whole room is in the photo, its sun is the first lamp, and it stays in the project
    async loft(browser) {
        const ctx = await browser.newContext({viewport: {width: 900, height: 420}}), page = await open(ctx)
        // the mean colour of the photo in four rows of four
        const look = () => page.evaluate(() => {
            const c = document.createElement('canvas')
            c.width = c.height = 4
            const draw = c.getContext('2d')
            draw.imageSmoothingQuality = 'high'
            draw.drawImage(document.getElementById('beauty'), 0, 0, 4, 4)
            return [...draw.getImageData(0, 0, 4, 4).data].filter((_, i) => i % 4 < 3)
        })
        const apart = (a, b) => a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / a.length
        const settled = async () => { await page.waitForTimeout(1200); await page.waitForFunction(() => document.getElementById('load').hidden, null, {timeout: 60000}); await page.waitForTimeout(1500) }
        const pick = async value => { await page.$eval('#pickStage', (s, v) => { s.value = v; s.dispatchEvent(new Event('change')) }, value); await settled() }
        const before = await look()
        await pick('place:loft')
        equal(await page.$eval('#room', e => e.textContent), 'Daylight Loft', 'its name')
        const loft = await look()
        assert(apart(before, loft) > 8, 'the photo shows the room')
        await setPower(page, 1)
        await settled()
        const evening = await look()
        assert(apart(loft, evening) > 4, 'the first lamp is the sun of the room')
        // the draft on this device has the new sun
        const kept = () => page.evaluate(() => new Promise(resolve => {
            const db = indexedDB.open('photo-studio')
            db.onerror = () => resolve(false)
            db.onsuccess = () => {
                const all = db.result.transaction('drafts').objectStore('drafts').getAll()
                all.onsuccess = () => { db.result.close(); resolve(all.result.some(d => d.project.current?.lighting?.lamps?.[0]?.ev === 1)) }
            }
        }))
        let wait = 60
        while (!await kept() && wait--) await page.waitForTimeout(500)
        assert(wait >= 0, 'the draft has the new sun')
        await page.reload()
        await ready(page)
        await settled()
        equal([await page.$eval('#pickStage', e => e.value), await power(page)], ['place:loft', '1.0'], 'after a reload')
        assert(apart(evening, await look()) < 3, 'the same photo after a reload')
        await click(page, '#motionStudio')
        await page.waitForSelector('#motionEditor[open] #moStrip button', {timeout: 60000})
        await click(page, '#motionEditor [title="Return to Photo"]')
        await page.waitForSelector('#motionEditor[open]', {state: 'detached', timeout: 20000})
        await page.$eval('#rigPick', s => { s.value = '0'; s.dispatchEvent(new Event('change')) })
        await settled()
        assert(apart(before, await look()) < 3, 'the first light is as it was before the loft')
        await pick('Tabletop')
        equal(await page.$eval('#pickStage', e => e.value), 'Tabletop', 'back in a studio for the own lights')
        return [page]
    },
    // every other walk-in studio: it opens, each is another picture, and its main lamp drives the room
    places: browser => visitPlaces(browser, [['white', 'White Cyclorama'], ['black', 'Black Stage'], ['villa', 'Mediterranean Villa']]),
    halls: browser => visitPlaces(browser, [['automotive', 'Automotive Studio'], ['apartment', 'Luxury Apartment'], ['warehouse', 'Creative Warehouse'], ['rooftop', 'Rooftop'], ['atelier', 'Jewellery Atelier']]),
    // on the rooftop the height of the sun is the time of day, and below the horizon it is night
    async rooftop(browser) {
        const ctx = await browser.newContext({viewport: {width: 900, height: 420}}), page = await open(ctx)
        const settled = async () => { await page.waitForTimeout(1200); await page.waitForFunction(() => document.getElementById('load').hidden, null, {timeout: 90000}); await page.waitForTimeout(2500) }
        await page.$eval('#pickStage', s => { s.value = 'place:rooftop'; s.dispatchEvent(new Event('change')) })
        await settled()
        const at = async elevation => {
            await page.evaluate(v => {
                const e = [...document.querySelectorAll('input[data-key=elevation]')].find(x => !x.closest('#contents'))
                e.value = v
                for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, {bubbles: true}))
            }, elevation)
            await settled()
            return page.evaluate(() => {
                const c = document.createElement('canvas'), draw = c.getContext('2d'), sum = [0, 0, 0]
                c.width = c.height = 64
                draw.imageSmoothingQuality = 'high'
                draw.drawImage(document.getElementById('beauty'), 0, 0, 64, 64)
                draw.getImageData(0, 0, 64, 64).data.forEach((x, i) => { if (i % 4 < 3) sum[i % 4] += x / 4096 })
                return sum
            })
        }
        const noon = await at(55), evening = await at(8), night = await at(-8), seen = JSON.stringify([noon, evening, night].map(rgb => rgb.map(Math.round)))
        assert(evening[0] / evening[2] > noon[0] / noon[2] * 1.1, 'the evening is warmer than noon: ' + seen)
        assert(night[0] < evening[0] - 15 && night[0] < noon[0] - 15, 'the night is darker: ' + seen)
        // opened again at night, the evening after it is the same evening
        await page.waitForTimeout(6000)
        await page.reload()
        await ready(page)
        await settled()
        equal(await page.$$eval('input[data-key=elevation]', all => +all.find(x => !x.closest('#contents')).value), -8, 'the night after a reload')
        const again = await at(8)
        assert(again.every((x, i) => Math.abs(x - evening[i]) < 2), `the evening after a night: ${again.map(Math.round)}, and was ${evening.map(Math.round)}`)
        return [page]
    },
    // a film is part of the project; a preset opens from a link of the catalog
    async film(browser) {
        const ctx = await context(browser)
        const preset = {format: 'threepipe-photo-studio-preset', version: 1, type: 'lighting', title: 'E2E light', lighting: {bg: '#112233', ambient: .3, room: 'daylight', lamps: [
            {name: 'Only', angle: 20, elevation: 30, dist: 2, w: 1, h: 1, ev: -2.2, color: '#ffffff', on: true}]}}
        const url = 'https://files.threepipe.org/a/e2e/light.json'
        const res = await fetch(CLOUD + '/api/v1/catalog/assets', {method: 'POST', headers: {authorization: 'Bearer dev-admin-service-token', 'content-type': 'application/json'}, body: JSON.stringify({assets: [{
            kind: 'preset', source: 'threepipe', name: 'e2e-light', label: 'E2E light', license: 'CC0-1.0', commercial: 1, attribution: 0, status: 'ok', url, tags: ['photo-studio'],
            authors: [{name: 'threepipe', role: 'author', kind: 'organisation'}], metadata: {preset: {app: 'photo-studio', type: 'lighting'}}, files: [{format: 'json', url, is_default: true}]}]})})
        equal(res.status, 200, 'the local catalog took the preset: ' + await res.text())
        await ctx.route(url, r => r.fulfill({json: preset, headers: {'access-control-allow-origin': '*'}}))
        const page = await open(ctx, '?model=ring&preset=threepipe/e2e-light')
        equal([await power(page), await page.$eval('#rigPick', e => e.selectedOptions[0].text)], ['-2.2', 'E2E light'], 'the preset of the link')
        await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/daylight.exr')), null, {timeout: 10000}) // its environment, not the studio's

        await click(page, '#motionStudio')
        await page.waitForSelector('#motionEditor[open] #moStrip button', {timeout: 40000})
        const clips = () => page.$$eval('#moStrip button', b => b.length)
        const before = await clips()
        await click(page, '#moCopy')
        equal(await clips(), before + 1, 'a shot more')
        await page.waitForTimeout(4000)
        await page.goto(BASE + FULL) // left with Motion Studio open
        await ready(page)
        equal(await power(page), '-2.2', 'the light after a reload')
        await click(page, '#motionStudio')
        await page.waitForSelector('#motionEditor[open] #moStrip button', {timeout: 40000})
        equal(await clips(), before + 1, 'the film after a reload')

        // a clip lit by an environment that does not load any more: the film is kept, not replaced by a new one
        await page.waitForTimeout(3000)
        await page.evaluate(() => new Promise((resolve, reject) => {
            const request = indexedDB.open('photo-studio')
            request.onsuccess = () => {
                const tx = request.result.transaction('drafts', 'readwrite'), store = tx.objectStore('drafts'), all = store.getAll()
                all.onsuccess = () => { for (const d of all.result) { d.project.motion.clips[0].take.lighting.room = 'sunset'; store.put(d) } }
                tx.oncomplete = () => { request.result.close(); resolve() }
                tx.onerror = reject
            }
        }))
        await ctx.route('**/sunset.exr', r => r.abort())
        await page.goto(BASE + FULL)
        await ready(page)
        await click(page, '#motionStudio')
        await page.waitForSelector('#motionEditor[open] #moStrip button', {timeout: 40000})
        equal(await clips(), before + 1, 'the film without its environment')
        return [page]
    },
    // every output of the Render dialog, and the search that opens it
    async render(browser) {
        const page = await open(await context(browser), '?model=ring')
        const download = async(act, name, timeout = 50000) => {
            const [file] = await Promise.all([page.waitForEvent('download', {timeout}), act()])
            assert(name.test(file.suggestedFilename()), file.suggestedFilename())
            const head = fs.readFileSync(await file.path()).subarray(0, 4).toString('hex')
            await page.waitForFunction(() => !document.getElementById('dialog').open)
            return head
        }
        await page.keyboard.press('/')
        await page.fill('#query', 'rend')
        await page.keyboard.press('Enter')
        await page.waitForSelector('#dialog.output[open]')
        await page.selectOption('#res', '1024')
        equal(await download(() => page.click('#go'), /1024x1024\.png$/), '89504e47', 'a PNG')
        equal(await download(() => click(page, '#repeatPNG'), /1024x1024\.png$/), '89504e47', 'the same PNG again')
        await click(page, '#render')
        await page.click('#kinds button:nth-child(3)')
        await page.selectOption('#res', '1024')
        equal(await download(() => page.click('#go'), /\.exr$/), '762f3101', 'an EXR')
        await click(page, '#render')
        await page.click('#kinds button:nth-child(2)')
        await page.waitForFunction(() => document.querySelectorAll('#frames canvas').length === 7)
        await page.click('#motion button:nth-child(2)')
        await page.selectOption('#duration', '4')
        await page.selectOption('#res', '480')
        equal(await page.$('#backdrop'), null, 'a film has no cut-out')
        const film = await download(() => page.click('#go'), /\.(mp4|webm)$/, 200000) // 120 frames, each drawn
        assert(['1a45dfa3'].includes(film) || film.startsWith('0000'), 'a film: ' + film)
        // it opens with what was chosen last
        await click(page, '#render')
        equal(await page.evaluate(() => [document.querySelector('#kinds .on').textContent, document.getElementById('duration').value, document.querySelector('#motion .on').textContent]),
            ['Turntable', '4', 'Orbit camera'], 'the last settings')
        await page.click('#kinds button:nth-child(1)')
        await page.click('#engines button:nth-child(2)')
        await page.waitForFunction(() => /[1-9]\d* \/ 32 spp/.test(document.getElementById('traceState').textContent), null, {timeout: 60000})
        await click(page, '#cancel') // not a mouse click: tracing keeps a machine without a GPU busy
        return [page]
    },
    // a shot knows that it was changed, and keeps, names and loses its changes; white is white, and can be left out
    async shots(browser) {
        const page = await open(await context(browser), '?model=ring&surface=plain')
        const tiles = () => page.$$eval('#shots button', b => b.map(x => x.textContent.trim() + (x.classList.contains('edited') ? ' *' : '')))
        const edited = on => page.waitForFunction(yes => !!document.querySelector('#shots .edited') === yes, on, {timeout: 20000})
        const names = await tiles()
        assert(!names.some(n => n.endsWith('*')), 'nothing changed yet: ' + names)
        await setPower(page, 2.5)
        await edited(true)
        // to another shot: the changes are offered, not lost
        await click(page, '#shots button:nth-child(2)')
        await page.click('#toast button')
        await click(page, '#shots button:nth-child(1)')
        equal(await power(page), '2.5', 'the changes, saved in the shot they were made in')
        await edited(false)
        await setPower(page, 1)
        await edited(true)
        await click(page, '#restore')
        equal(await power(page), '2.5', 'the shot again')
        await click(page, '#renameShot')
        await page.fill('#shotName', 'Front & "back"')
        await page.keyboard.press('Enter')
        assert(/^[^<>&"]+$/.test((await tiles())[0]), 'a name that a project file takes: ' + (await tiles())[0])
        await click(page, '#renameShot')
        await page.fill('#shotName', 'Front')
        await page.keyboard.press('Enter')
        equal((await tiles())[0], '01  Front', 'a name')
        assert(!await page.$eval('#dialog', d => d.open), 'Enter closes the window of the name')
        await click(page, '#dropShot')
        equal((await tiles()).length, names.length - 1, 'one less')
        await edited(false) // what is selected now is what is seen
        await click(page, '#undo')
        equal((await tiles())[0], '01  Front', 'the deleted shot is back')
        // Compare takes the first look back, with the mouse; and the labels in the set choose their light
        const rig = () => page.$eval('#rigPick', e => e.selectedOptions[0].text), first = await rig()
        await click(page, '#compare')
        await page.$eval('#rigPick', e => { e.value = [...e.options].find(o => o.text === 'Soft wrap').value; e.dispatchEvent(new Event('change')) })
        await page.waitForSelector('#beforeTag button')
        await page.click('#beforeTag button')
        equal([await rig(), await page.$eval('#wipe', e => e.hidden)], [first, true], 'the pinned look again')
        await click(page, '[data-mode=set]')
        await page.waitForTimeout(3000)
        // the labels of the lights: a press on one goes to the set, which finds the light
        const label = page.locator('#badges [data-fixture="1"]'), box = await label.boundingBox()
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await page.waitForFunction(() => document.querySelector('#fixtures .on')?.id === 'lamp1', null, {timeout: 15000})
        await click(page, '[data-mode=shot]')
        await click(page, '#shots button:nth-child(1)')
        // the light of the room: an undo step like any other, and on again it is the same light
        const room = () => page.$eval('#roomLight small', e => e.textContent), level = await room()
        await click(page, '#roomEye')
        equal(await room(), '0%', 'the room light, off')
        await edited(true)
        await click(page, '#undo')
        equal(await room(), level, 'undone')
        await click(page, '#roomEye')
        await click(page, '#roomEye')
        equal(await room(), level, 'on again')
        await edited(false)
        // one light for all, and back
        await setPower(page, -1.5)
        await edited(true)
        await click(page, '#lightShots')
        await click(page, '#shots button:nth-child(3)')
        equal(await power(page), '-1.5', 'the same light in another shot')
        await click(page, '#undo')
        await click(page, '#undo')
        await click(page, '#shots button:nth-child(3)')
        assert(await power(page) !== '-1.5', 'undone in every shot')
        await click(page, '#shots button:nth-child(1)')

        await click(page, '#rail [data-panel=set]')
        await page.evaluate(() => { const e = document.querySelector('#contents input[type=color]'); e.value = '#ffffff'; e.oninput() })
        const corner = () => page.evaluate(() => {
            const c = document.createElement('canvas')
            c.width = c.height = 1
            c.getContext('2d').drawImage(document.getElementById('beauty'), 2, 2, 1, 1, 0, 0, 1, 1)
            return [...c.getContext('2d').getImageData(0, 0, 1, 1).data]
        })
        await page.waitForTimeout(3000)
        equal(await corner(), [255, 255, 255, 255], 'white')
        await click(page, '#render')
        await page.selectOption('#res', '1024')
        await page.selectOption('#backdrop', 'clear')
        const [file] = await Promise.all([page.waitForEvent('download', {timeout: 90000}), page.click('#go')])
        const alpha = await page.evaluate(async png => {
            const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob()), c = document.createElement('canvas')
            Object.assign(c, {width: image.width, height: image.height})
            const g = c.getContext('2d')
            g.drawImage(image, 0, 0)
            return [g.getImageData(3, 3, 1, 1).data[3], g.getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v === 255).length > 10000]
        }, fs.readFileSync(await file.path()).toString('base64'))
        equal(alpha, [0, true], 'clear in the corner, not on the ring')
        return [page]
    },
    // the inventory has other versions of two objects: one opens and takes the place of the blinds, the other does not and nothing is lost
    async objects(browser) {
        const ctx = await context(browser), known = JSON.parse(fs.readFileSync(path.join(app, 'src/objects.json'), 'utf8'))
        const items = Object.entries(known).map(([name, {url}]) => ({name: 'light-studio-' + name, url}))
        const change = (name, url) => { items.find(x => x.name === 'light-studio-' + name).url = url }
        change('blinds', known.blinds.url + '?better')
        change('turntable', 'https://files.threepipe.org/a/e2e/none.glb')
        await ctx.route('**/catalog/assets?kind=model&source=threepipe*', r => r.fulfill({json: {items}, headers: {'access-control-allow-origin': '*'}}))
        const page = await open(ctx, '?model=ring&rig=Wood%20blinds')
        const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /light-studio-.*glb/.test(n)).map(n => n.split('light-studio-')[1]))
        await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('.glb?better')), null, {timeout: 40000})
        await page.waitForTimeout(4000)
        equal([...new Set(await fetched())], ['blinds.glb?better'], 'only what is new is fetched')
        // the studio still turns its slats
        await page.$eval('#quick [data-key=amount]', e => { e.value = .9; e.dispatchEvent(new Event('input', {bubbles: true})) })
        await page.waitForTimeout(2000)
        equal(await page.$eval('#quick [data-key=amount]', e => +e.value), .9, 'the slats')
        return [page]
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
        // the badge of the beta asks for feedback
        await page.click('button.beta')
        await page.waitForSelector('[data-tpc-text]')
        equal(await page.$$eval('[data-tpc-attach]', x => x.filter(e => e.offsetParent).map(e => e.dataset.tpcAttach)), ['log', 'environment', 'context:studio', 'context:photo'], 'what a report offers')
        await page.click('[data-tpc-cancel]')
        await page.evaluate(() => console.warn('a warning for the report'))
        await page.click('button.beta')
        await page.waitForFunction(() => /[1-9]\d* lines?/.test(document.querySelector('[data-tpc-note=log]').textContent))
        await page.click('[data-tpc-cancel]')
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

// the models the scenarios open, from the studio's folder on the files host (none in git)
const models = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-studio-'))
const files = name => path.join(models, name)
await Promise.all(['box.glb', 'draco.glb', 'meshopt.glb'].map(async name => {
    const res = await fetch(ASSETS + 'tests/' + name)
    if (!res.ok) throw new Error(`${res.status} ${res.url}`)
    fs.writeFileSync(files(name), Buffer.from(await res.arrayBuffer()))
}))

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
