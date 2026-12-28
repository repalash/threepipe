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
    // the ways stone, ore and berries lie (items/formations.ts), and three of each kind together:  pictures.mjs forms
    if (process.argv[2] === 'forms') {
        const all = await page.evaluate(async() => {
            const {FORMS, formation} = await import(new URL('./formations.js', location.href).href), taken = {}, {alone} = window.__items
            const take = (id, o) => { if (!alone.show({id, name: id, kind: 'model', settings: {}}, o)) throw new Error('nothing to see of ' + id); taken[id] = alone.picture() }
            for (const kind in FORMS) {
                for (const form of FORMS[kind]) take(`${kind}-${form}`, formation(kind, form, 0).o)
                const three = FORMS[kind].slice(0, 3).map((form, k) => { const {o} = formation(kind, form, 1); o.position.set((k - 1) * 3.4, 0, k === 1 ? -2 : 0.6); return o })
                three[0].add(...three.slice(1).map(o => { o.position.sub(three[0].position); return o }))
                three[0].position.set(0, 0, 0)
                take(kind + '-all', three[0])
            }
            return taken
        })
        for (const id in all) writeFileSync(new URL(id + '.jpg', out), Buffer.from(all[id].split(',')[1], 'base64'))
        console.log(Object.keys(all).length + ' pictures of the ways things lie')
        process.exitCode = 0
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
