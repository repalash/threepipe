// A scripted first minute through the interface, in headless Chromium: select the Folk with a box, send them to the
// berries with a right-click, train a Folk from the hall with its hotkey, place a Homestead through the build menu,
// open the pause menu. Prints what the world did and any console errors.
// node examples/grammar-rts/tools/smoke.mjs   (the dev server on 5179; BASE overrides)
import {chromium} from 'playwright'

const base = process.env.BASE ?? 'http://127.0.0.1:5179/'
const browser = await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const page = await browser.newPage({viewport: {width: 1200, height: 750}})
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
await page.goto(base + 'examples/grammar-rts/?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0', {timeout: 120000})
await page.waitForFunction(() => window.__game?.ready, null, {timeout: 600000, polling: 500})
const ev = f => page.evaluate(f)
const log = (...a) => console.log(...a)
// 1. a box round the Folk
const folk = await ev(() => [...__game.world.units.values()].filter(u => u.owner === 0 && u.type === 'folk').map(u => __game.screenOf(u.id)))
const xs = folk.map(p => p[0]), ys = folk.map(p => p[1])
await page.mouse.move(Math.min(...xs) - 30, Math.min(...ys) - 30)
await page.mouse.down()
await page.mouse.move(Math.max(...xs) + 30, Math.max(...ys) + 30, {steps: 4})
await page.mouse.up()
log('selected', await ev(() => __game.input.selection.size))
// 2. right-click the berries
const berry = await ev(() => { const h = [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall'); const n = __game.world.nearestNode(0, 'berry', h.x, h.z, 60); return __game.screenOf(n.id) })
await page.mouse.click(berry[0], berry[1], {button: 'right'})
await page.waitForTimeout(3000)
log('gathering', await ev(() => [...__game.world.units.values()].filter(u => u.owner === 0 && u.order?.kind === 'gather').length))
// 3. the hall: click it, F to train
const hall = await ev(() => { const h = [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall'); return __game.screenOf(h.x, h.y + 3, h.z) })
await page.mouse.click(hall[0], hall[1])
await page.waitForTimeout(500)
log('hall selected', await ev(() => [...__game.input.selection].map(id => __game.world.entities.get(id)?.type)))
await page.keyboard.press('f')
await page.waitForTimeout(500)
log('hall queue', await ev(() => [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall').queue.map(j => j.id)))
// 4. a Homestead: select a Folk, B, E, click open ground
const f0 = await ev(() => { const v = [...__game.world.units.values()].find(u => u.owner === 0 && u.type === "folk"); return __game.screenOf(v.id) })
await page.mouse.click(f0[0], f0[1])
await page.keyboard.press('b')
await page.keyboard.press('e')
log('placing', await ev(() => __game.input.placing?.type))
const spot = await ev(() => {
    const w = __game.world, h = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
    for (let r = 6; r < 20; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const tx = h.tx + dx, tz = h.tz + dz; if (w.canPlace(0, 'house', tx, tz).ok) return __game.screenOf((tx + 2.5) * 2, h.y, (tz + 2.5) * 2) }
    return null
})
if (spot) { await page.mouse.move(spot[0], spot[1]); await page.waitForTimeout(800); await page.mouse.click(spot[0], spot[1]) }
await page.waitForTimeout(1500)
log('houses', await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'house').map(b => [b.done, b.progress.toFixed(2)])))
// 5. Escape twice: clear the selection, then the pause menu
await page.keyboard.press('Escape')
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
log('menu', await ev(() => document.querySelector('#gc-menu')?.style.display), 'paused', await ev(() => __game.game.paused))
await page.screenshot({path: '/tmp/rts-smoke.png', timeout: 240000})
log('errors', errors.slice(0, 20))
await browser.close()
