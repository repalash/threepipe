// The item table's pictures (items/pictures): each item by itself, on the Mac's GPU browser. After an item has
// changed, its picture again:  node examples/grammar-rts/tools/pictures.mjs [id …]   (all of them without ids)
// It needs a static server of the repo root on 9231 (npm run test:e2e:serve -- -p 9231).
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const out = new URL('../items/pictures/', import.meta.url), list = new URL('list.json', out)
mkdirSync(out, {recursive: true})
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
let have = new Set()
try { have = new Set(JSON.parse(readFileSync(list, 'utf8'))) } catch { /* the first time */ }
try {
    const page = await (await browser.newContext({viewport: {width: 480, height: 480}, deviceScaleFactor: 0.5})).newPage()
    page.on('pageerror', e => console.log('error', e.message.slice(0, 200)))
    await page.goto((process.env.BASE ?? 'http://9231.threepipe.aibox.localhost/') + 'examples/grammar-rts/items/index.html?clean=1&view=item&item=field')
    await page.waitForFunction(() => window.__items?.shown, null, {timeout: 60000, polling: 100})
    // the things of the sandbox (things/things.ts):  pictures.mjs things
    if (process.argv[2] === 'things') {
        const all = await page.evaluate(async() => {
            const {THINGS, Things} = await import(new URL('../things/things.js', location.href).href), {alone} = window.__items, taken = {}
            for (const k of Object.keys(THINGS)) { if (!alone.show({id: 'thing-' + k, name: k, kind: 'model', settings: {}}, Things.alone(k))) throw new Error('nothing to see of ' + k); taken['thing-' + k] = alone.picture() }
            return taken
        })
        for (const id in all) writeFileSync(new URL(id + '.jpg', out), Buffer.from(all[id].split(',')[1], 'base64'))
        console.log(Object.keys(all).length + ' pictures of things')
        await browser.close()
        process.exit()
    }
    // what is painted (items/rocks.ts), each a short stroke of it:  pictures.mjs painted
    if (process.argv[2] === 'painted') {
        const all = await page.evaluate(async() => {
            const at = f => import(new URL(f, location.href).href), [{ROCKS}, {THICKETS, strokeOf}] = await Promise.all(['./painted.js', './rocks.js'].map(at)), taken = {}, {alone} = window.__items
            for (const k of [...Object.keys(ROCKS), ...Object.keys(THICKETS)]) { if (!alone.show({id: 'painted-' + k, name: k, kind: 'model', settings: {}}, strokeOf(k))) throw new Error('nothing to see of ' + k); taken['painted-' + k] = alone.picture() }
            return taken
        })
        for (const id in all) writeFileSync(new URL(id + '.jpg', out), Buffer.from(all[id].split(',')[1], 'base64'))
        console.log(Object.keys(all).length + ' pictures of what is painted')
        await browser.close()
        process.exit()
    }
    const all = await page.evaluate(() => window.__items.ids), ids = process.argv.length > 2 ? process.argv.slice(2) : all
    let bytes = 0
    for (const id of ids) {
        await page.evaluate(i => window.__items.go(i), id)
        await page.waitForFunction(i => window.__items.shown === i, id, {timeout: 60000, polling: 50})
        // by itself; what is nothing by itself (a field, the view) as the page shows it
        await page.evaluate(async() => { const r = window.__items.alone; if (r.ready && r.object?.userData.tick) { await r.ready; await new Promise(f => setTimeout(f, 600)) } })
        const own = await page.evaluate(() => window.__items.alonePicture())
        if (!own && !await page.evaluate(() => window.__items.pictured)) { have.delete(id); continue }
        if (!own) await page.waitForTimeout(550)
        const jpg = own ? Buffer.from(own.split(',')[1], 'base64') : await page.screenshot({type: 'jpeg', quality: 84})
        writeFileSync(new URL(id + '.jpg', out), jpg)
        bytes += jpg.length
        have.add(id)
    }
    writeFileSync(list, JSON.stringify(all.filter(i => have.has(i))) + '\n')
    console.log(`${ids.length} looked at, ${have.size} pictures, ${Math.round(bytes / 1024)} KB taken; none of: ${all.filter(i => !have.has(i)).join(', ')}`)
} finally { await browser.close() }
