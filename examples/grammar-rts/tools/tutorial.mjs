// The guide played through with real input in headless Chromium, from a fresh page (nothing in storage): the title's
// "New here? Play the tutorial", then every step done with the mouse and keys (the camera placed by the debug handle
// so a target is on the screen, and the world run on while a Muster Yard is built), the mark on each target checked,
// a field and a wall drawn with the mouse after it, the controls card (?), then from the pause menu "Show the
// tutorial" skipped step by step and ended.
// node examples/grammar-rts/tools/tutorial.mjs   (a server on 5179; BASE overrides). Exits 1 if a step fails.
import {chromium} from 'playwright'
import {drawField, drawWall, fieldSpot, wallSpot} from './draw-input.mjs'

const base = process.env.BASE ?? 'http://127.0.0.1:5179/'
const browser = await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const page = await browser.newPage({viewport: {width: 1280, height: 800}})
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
const ev = (f, a) => page.evaluate(f, a)
const log = (...a) => console.log(...a)
let failed = 0
const expect = (ok, what) => { if (!ok) { failed++; log('  FAIL', what) } }
const must = async (ok, what) => {
    if (ok) return
    log('  FAIL', what, JSON.stringify(await page.evaluate(() => ({step: __game.guide?.step, sel: [...__game.input.selection].map(i => __game.world.entities.get(i)?.type), orders: [...__game.world.units.values()].filter(u => u.owner === 0 && u.type === 'folk').map(u => u.order?.kind + ':' + u.order?.target)}))))
    await page.screenshot({path: '/tmp/rts-tutorial-fail.png'})
    await browser.close()
    process.exit(1)
}
const wait = ms => page.waitForTimeout(ms)

await page.goto(base + 'examples/grammar-rts/?demo=0&quality=low&ssao=0&shadows=0', {timeout: 120000})
await page.waitForSelector('[data-go="tutorialGame"]', {timeout: 120000})
log('title first button', await ev(() => document.querySelector('#gc-menu .col button')?.textContent))
await page.click('[data-go="tutorialGame"]')
await page.waitForFunction(() => window.__game?.ready && window.__game.guide, null, {timeout: 600000, polling: 500})
// hints shown while the guide runs (there should be none: they wait for its end)
await ev(() => {
    window.__hintsDuringGuide = 0
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('hint') && window.__game.guide) window.__hintsDuringGuide++ }).observe(document.getElementById('gc-notices'), {childList: true})
})
await wait(1000)

const step = () => ev(() => window.__game.guide?.step ?? null)
const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
// (software GL draws a frame in up to a second or two, and the guide checks once a frame: wait for it)
const until = id => page.waitForFunction(i => (window.__game.guide?.step ?? null) === i, id, {timeout: 20000, polling: 100}).then(() => true, () => false)
const markShown = async () => { await settle(); await settle(); return ev(() => ['gc-guide-mark', 'gc-guide-arrow'].some(id => document.getElementById(id)?.style.display === 'block')) }
const at = id => ev(i => window.__game.screenOf(i), id)
const hallId = () => ev(() => [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall').id)
// (a frame or two for the camera to be where it was put before a point is projected)
const look = async (x, z, d = 46) => { await ev(([a, b, c]) => __game.camera(a, b, c), [x, z, d]); await settle(); await settle() }
const lookHall = async () => { const h = await ev(() => { const b = [...__game.world.buildings.values()].find(o => o.owner === 0 && o.type === 'hall'); return [b.x, b.z] }); await look(h[0], h[1] + 8) }
const folkIds = () => ev(() => [...__game.world.units.values()].filter(u => u.owner === 0 && u.type === 'folk' && u.inside === undefined).map(u => u.id))
// (the camera to the Folk first: it may be at work off the screen)
const clickFolk = async (k = 0) => {
    const ids = await folkIds(), id = ids[k % ids.length]
    const f = await ev(i => { const u = __game.world.units.get(i); return [u.x, u.z] }, id)
    await look(f[0], f[1]); await wait(300)
    const p = await at(id); await page.mouse.click(p[0], p[1]); await wait(250)
}
const rightOn = async id => { const p = await at(id); await page.mouse.click(p[0], p[1], {button: 'right'}); await wait(300) }
const nodeOf = types => ev(t => { const n = __game.guide.node(t); return n && [n.x, 1, n.z, n.id] }, types)
const placeAt = async type => {
    const spot = await ev(t => {
        const w = __game.world, h = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
        for (let r = 7; r < 26; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r]]) {
            const tx = h.tx + dx, tz = h.tz + dz
            if (w.canPlace(0, t, tx, tz).ok) { const [sx, sz] = w.footprint(t); return [(tx + sx / 2) * 2, h.y, (tz + sz / 2) * 2] }
        }
        return null
    }, type)
    await look(spot[0], spot[2])
    await wait(400)
    const p = await ev(([a, b, c]) => __game.screenOf(a, b, c), spot)
    await page.mouse.move(p[0], p[1], {steps: 3})
    await wait(500)
    await page.mouse.click(p[0], p[1])
    await wait(400)
}
const report = async name => log(`${name}: now ${await step()}`)

// 1. the camera: keys, the wheel, Q
await must(await until('camera'), 'starts at the camera step')
expect(await markShown() === false, 'no mark on the camera step')
await page.mouse.move(640, 400)
// (each held until its tick shows: a software-GL frame is slow, and the camera moves by the frame)
const ticked = label => ev(l => [...document.querySelectorAll('#gc-tutorial .checks li.got')].some(li => li.textContent.includes(l)), label)
const hold = async (key, label) => { await page.keyboard.down(key); for (let k = 0; k < 40 && !(await ticked(label)) && await step() === 'camera'; k++) await wait(250); await page.keyboard.up(key) }
await hold('d', 'Move')
for (let k = 0; k < 10 && !(await ticked('Zoom')) && await step() === 'camera'; k++) { await page.mouse.wheel(0, 300); await wait(400) }
await hold('q', 'Turn')
await must(await until('select'), 'camera done by keys and wheel')
await report('camera')
// 2. click a Folk
await lookHall(); await wait(500)
expect(await markShown(), 'a mark on a Folk')
await clickFolk(0)
await must(await until('box'), 'select done by a click')
await report('select')
// 3. a box round the Folk
const pts = await ev(ids => ids.map(id => __game.screenOf(id)), await folkIds())
await page.mouse.move(Math.min(...pts.map(p => p[0])) - 30, Math.min(...pts.map(p => p[1])) - 30)
await page.mouse.down()
await page.mouse.move(Math.max(...pts.map(p => p[0])) + 30, Math.max(...pts.map(p => p[1])) + 30, {steps: 5})
await page.mouse.up()
await wait(300)
await must(await until('wood'), 'box done by a drag')
await report('box')
// 4. right-click a tree (the one the arrow marks)
const tree = await nodeOf(['tree'])
await look(tree[0], tree[2]); await wait(500)
expect(await markShown(), 'a mark on a tree')
await rightOn(tree[3])
await wait(300)
await must(await until('house'), 'wood done by a right-click')
if (await step() !== 'house') log('  debug', await ev(t => ({sel: [...__game.input.selection], orders: [...__game.world.units.values()].filter(u => u.owner === 0 && u.type === 'folk').map(u => [u.id, u.order?.kind, u.order?.target, u.gatherType]), tree: t, hover: __game.input.pick?.(...__game.screenOf(t))?.id}), tree[3]))
await report('wood')
// 5. a Homestead: a Folk, B (marked), E (marked), click
await lookHall(); await wait(300)
await clickFolk(0)
await settle(); await settle()
const markB = await ev(() => { const m = document.getElementById('gc-guide-mark'); const b = __game.hud.actionButton(a => a.key === 'b'); return m.style.display === 'block' && !!b && Math.abs(m.getBoundingClientRect().left + 5 - b.getBoundingClientRect().left) < 2 })
expect(markB, 'the mark on the Build button')
await page.keyboard.press('b'); await wait(300); await settle(); await settle()
expect(await ev(() => { const b = __game.hud.actionButton(a => a.key === 'e'); const m = document.getElementById('gc-guide-mark'); return !!b && m.style.display === 'block' }), 'the mark on the Homestead button')
await page.keyboard.press('e'); await wait(300)
await placeAt('house')
await wait(300)
await must(await until('train'), 'house done by placing one')
await report('house')
// 6. the hall: click it, F
await lookHall(); await wait(400)
let h = await at(await hallId())
await page.mouse.click(h[0], h[1]); await wait(400); await settle(); await settle()
expect(await ev(() => __game.hud.actionButton(a => a.key === 'f') !== null && document.getElementById('gc-guide-mark').style.display === 'block'), 'the mark on the Folk button')
await page.keyboard.press('f'); await wait(400)
await must(await until('food'), 'train done by F at the hall')
await report('train')
// 7. one Folk to the berries, one to the stone
await page.keyboard.press('Escape')
// (a Folk clicked where it is, then the camera to the resource, the selection kept)
const sendTo = async (k, types) => {
    const id = (await folkIds())[k]
    const f = await ev(i => { const u = __game.world.units.get(i); return [u.x, u.z] }, id)
    await look(f[0], f[1]); await wait(300)
    const p = await at(id); await page.mouse.click(p[0], p[1]); await wait(300)
    const n = await nodeOf(types)
    await look(n[0], n[2]); await wait(300)
    await rightOn(n[3])
}
await sendTo(0, ['berry'])
await sendTo(1, ['stone'])
await wait(400)
await must(await until('age'), 'food and stone done by right-clicks')
await report('food')
// 8. the age: click the hall, the Advance button marked, Got it
await lookHall(); await wait(400)
h = await at(await hallId())
await page.mouse.click(h[0], h[1]); await wait(400); await settle(); await settle()
expect(await ev(() => { const b = __game.hud.actionButton(a => a.key === 'u'); const m = document.getElementById('gc-guide-mark'); return !!b && m.style.display === 'block' && Math.abs(m.getBoundingClientRect().top + 5 - b.getBoundingClientRect().top) < 2 }), 'the mark on the Advance button')
await page.click('#gc-tutorial .next'); await wait(300)
await must(await until('yard'), 'age step done by Got it')
await report('age')
// 9. a Muster Yard: a Folk, V, M, click
await lookHall(); await wait(300)
await clickFolk(2)
await page.keyboard.press('v'); await wait(200)
await page.keyboard.press('m'); await wait(200)
await placeAt('barracks')
await must(await until('soldier'), 'yard done by placing one')
await report('yard')
// 10. built (the world run on), click it, H
for (let k = 0; k < 20 && !(await ev(() => [...__game.world.buildings.values()].some(b => b.owner === 0 && b.type === 'barracks' && b.done))); k++) await ev(() => __game.world.run(10))
const yard = await ev(() => { const b = [...__game.world.buildings.values()].find(o => o.owner === 0 && o.type === 'barracks'); return [b.id, b.x, b.z, b.done] })
log('  yard built', yard[3])
await look(yard[1], yard[2]); await wait(500)
const y = await at(yard[0])
await page.mouse.click(y[0], y[1]); await wait(400)
await page.keyboard.press('h'); await wait(400)
await must(await until('horn'), 'soldier done by H at the yard')
await report('soldier')
// 11. the horn (nothing selected: its button), then the all-clear
await page.keyboard.press('Escape'); await wait(400)
const hornBtn = async () => { const i = await ev(() => __game.hud._actions.findIndex(a => a.icon === 'alert')); await page.click(`#gc-actions .act[data-i="${i}"]`); await wait(300) }
expect(await markShown(), 'the mark on the horn')
await hornBtn()
await ev(() => __game.world.run(25)); await wait(400)
log('  sheltering', await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0).reduce((n, b) => n + b.garrison.length, 0)))
await hornBtn()
await ev(() => __game.world.run(3)); await wait(400)
await must(await until('win'), 'horn done by the horn and the all-clear')
await report('horn')
// 12. how to win: Finish
await page.click('#gc-tutorial .next'); await wait(300)
expect(await ev(() => __game.guide === null && !document.getElementById('gc-tutorial')), 'the guide is gone after Finish')
expect(await ev(() => JSON.parse(localStorage.getItem('gablecrown.guide') ?? '{}').seen === true), 'seen kept in storage')
expect(await ev(() => window.__hintsDuringGuide) === 0, 'no hints while the guide ran')
const queued = await ev(() => __game.hints.queued)
log('  hints queued during the guide', queued)
if (queued.length) expect(await page.waitForFunction(() => document.querySelectorAll('#gc-notices .notice.hint').length > 0, null, {timeout: 30000}).then(() => true, () => false), 'the queued hints show after the guide')
log('finished; hints shown', await ev(() => [...document.querySelectorAll('#gc-notices .notice.hint')].map(n => n.textContent.slice(0, 40))), 'hints seen', await ev(() => __game.hints.seen))
// the controls card
// after the guide: a field and a wall drawn with the mouse (the placement tool's drawing)
await ev(() => Object.assign(__game.world.players[0].res, {food: 3000, wood: 3000, stone: 1000, ore: 1000}))
const fieldAt = await fieldSpot(page)
expect(!!fieldAt, 'a free spot for a drawn field')
const farms0 = await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm' && b.cells).length)
const drawnField = await drawField(page, fieldAt)
log('drawn field', JSON.stringify(drawnField))
expect(await page.waitForFunction(n => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm' && b.cells).length > n, farms0, {timeout: 60000}).then(() => true, () => false), 'the drawn field placed')
const walls0 = await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'wall').length)
const wallAt = await wallSpot(page)
expect(!!wallAt, 'a free line for a wall')
const drawnWall = await drawWall(page, wallAt ?? [fieldAt[0] * 2 - 6, fieldAt[1] * 2 - 6])
log('drawn wall', JSON.stringify(drawnWall))
expect(await page.waitForFunction(n => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'wall').length > n + 4, walls0, {timeout: 60000}).then(() => true, () => false), 'the drawn wall placed')
await page.keyboard.press('Escape')
await page.keyboard.press('?'); await wait(200)
expect(await ev(() => __game.controls.open), '? opens the controls')
await page.keyboard.press('?'); await wait(200)
expect(!(await ev(() => __game.controls.open)), '? closes them')
// again from the pause menu: skipped, then ended
await ev(() => __game.input.select([]))
await page.keyboard.press('Escape'); await wait(400)
await page.click('[data-go="showGuide"]'); await wait(500)
await must(await until('camera'), 'Show the tutorial starts it again')
for (let k = 0; k < 3; k++) { await page.click('#gc-tutorial .skip'); await wait(200) }
expect(await ev(() => __game.guide.index) === 3, 'three skips: the fourth step')
await page.click('#gc-tutorial .end'); await wait(300)
expect(await ev(() => __game.guide === null), 'End guide ends it')
await page.screenshot({path: '/tmp/rts-tutorial.png', timeout: 240000})
log('errors', errors.slice(0, 20))
log(failed ? `FAILED ${failed}` : 'ALL STEPS OK')
await browser.close()
process.exit(failed || errors.length ? 1 : 0)
