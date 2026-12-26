// A scripted first minute through the interface, in headless Chromium: select the Folk with a box, send them to the
// berries with a right-click, train a Folk from the hall with its hotkey, place a Homestead through the build menu,
// then (with a town given by the script) advance an age from the hall's button, sound the horn and give the all-clear
// from the overview panel, hover a unit, right-click an enemy with soldiers, and open the pause menu. Prints what the
// world did at each step and any console errors; exits 1 if a step did not happen.
// node examples/grammar-rts/tools/smoke.mjs   (the dev server on 5179; BASE overrides)
import {chromium} from 'playwright'
import {drawField, drawWall, fieldSpot, wallSpot} from './draw-input.mjs'

const base = process.env.BASE ?? 'http://127.0.0.1:5179/'
const browser = await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const page = await browser.newPage({viewport: {width: 1200, height: 750}})
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
await page.goto(base + 'examples/grammar-rts/?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0', {timeout: 120000})
await page.waitForFunction(() => window.__game?.ready, null, {timeout: 600000, polling: 500})
const ev = (f, a) => page.evaluate(f, a)
const log = (...a) => console.log(...a)
// (software GL draws a frame in up to a second or two, the first build of a grammar can hold the page for many, and the
// input acts on frames: wait for what should happen)
const poll = (f, a) => page.waitForFunction(f, a, {timeout: 60000, polling: 200}).then(() => true, e => { console.log('  (poll: ' + String(e.message).split('\n')[0].slice(0, 160) + ')'); return false })
let failed = 0
const check = (ok, what) => { log(ok ? '  ok' : '  FAIL', what); if (!ok) failed++ }
// 1. a box round the Folk
const folk = await ev(() => [...__game.world.units.values()].filter(u => u.owner === 0 && u.type === 'folk').map(u => __game.screenOf(u.id)))
const xs = folk.map(p => p[0]), ys = folk.map(p => p[1])
await page.mouse.move(Math.min(...xs) - 30, Math.min(...ys) - 30)
await page.mouse.down()
await page.mouse.move(Math.max(...xs) + 30, Math.max(...ys) + 30, {steps: 4})
await page.mouse.up()
log('selected', await ev(() => __game.input.selection.size))
// 2. right-click the berries
// (the camera to the berries, the selection kept; a frame or two for it to be there)
const berryId = await ev(() => { const h = [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall'); const n = __game.world.nearestNode(0, 'berry', h.x, h.z, 60); __game.camera(n.x, n.z, 40); return n.id })
await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
await page.waitForTimeout(500)
const berry = await ev(id => __game.screenOf(id), berryId)
await page.mouse.click(berry[0], berry[1], {button: 'right'})
check(await poll(() => [...__game.world.units.values()].some(u => u.owner === 0 && u.order?.kind === 'gather')), 'a right-click on the berries: gathering')
log('gathering', await ev(() => [...__game.world.units.values()].filter(u => u.owner === 0 && u.order?.kind === 'gather').length))
// 3. the hall: click it, F to train
await ev(() => { const h = [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall'); __game.camera(h.x, h.z + 6, 46) })
await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
const hall = await ev(() => { const h = [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall'); return __game.screenOf(h.x, h.y + 3, h.z) })
await page.mouse.click(hall[0], hall[1])
await page.waitForTimeout(500)
log('hall selected', await ev(() => [...__game.input.selection].map(id => __game.world.entities.get(id)?.type)))
await page.keyboard.press('f')
check(await poll(() => [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall').queue.length > 0), 'F at the hall: a Folk queued')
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
check(await poll(() => [...__game.world.buildings.values()].some(b => b.owner === 0 && b.type === 'house')), 'B, E, a click: a Homestead placed')
log('houses', await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'house').map(b => [b.done, b.progress.toFixed(2)])))
// 5. an age: the age's counting buildings and its cost given, then the hall's button (U)
await ev(() => Object.assign(__game.world.players[0].res, {food: 2000, wood: 2000, stone: 1000, ore: 1000}))
for (const t of ['granary', 'lumber', 'quarry', 'barracks']) await ev(type => {
    const w = __game.world, h = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
    for (let r = 9; r < 34; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) if (w.canPlace(0, type, h.tx + dx, h.tz + dz, 0, true).ok) { w.placeBuilding(0, type, h.tx + dx, h.tz + dz, 0, true); return }
}, t)
await page.keyboard.press('Escape')
await page.mouse.click(hall[0], hall[1])
await page.waitForTimeout(600)
await page.keyboard.press('u')
check(await poll(() => [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall').queue.some(j => j.id === 'age1')), 'U at the hall: the age queued')
const ageQ = await ev(() => [...__game.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall').queue.map(j => j.id))
log('age queued', ageQ)
await ev(() => __game.world.run(200))
check(await ev(() => __game.world.players[0].age) === 1, 'the Kiln Age reached')
// 6. the horn from the overview (nothing selected): its button, then the all-clear
await page.keyboard.press('Escape')
await page.waitForTimeout(700)
// (found again if the panel changes under it: a slow frame can apply the Escape after the button was found)
const clickAct = async label => {
    for (let k = 0; k < 4; k++) {
        const i = await ev(l => [...document.querySelectorAll('#gc-actions .act')].findIndex((_b, j) => __game.hud?._actions?.[j]?.label.startsWith(l)), label)
        if (i < 0) { await page.waitForTimeout(1000); continue }
        if (await page.click(`#gc-actions .act[data-i="${i}"]`, {timeout: 8000}).then(() => true, () => false)) return true
    }
    return false
}
await poll(() => __game.input.selection.size === 0)
check(await clickAct('Sound the horn'), 'the horn button in the overview')
await ev(() => __game.world.run(30))
check(await ev(() => [...__game.world.buildings.values()].some(b => b.owner === 0 && b.garrison.length > 0)), 'Folk sheltering')
log('sheltering', await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0).reduce((n, b) => n + b.garrison.length, 0)))
await page.waitForTimeout(700)
await poll(() => __game.hud._actions.some(a => a.label.startsWith('All clear')))
check(await clickAct('All clear'), 'the all-clear button')
await ev(() => __game.world.run(5))
check(await ev(() => ![...__game.world.buildings.values()].some(b => b.owner === 0 && b.garrison.length > 0)), 'all out again')
log('sheltering after', await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0).reduce((n, b) => n + b.garrison.length, 0)))
// 7. hover a Folk: the hovered entity
// (a Folk that stands still: one walking moves off the point between the slow frames; the pointer follows it anyway)
const hoverId = await ev(() => { const fs = [...__game.world.units.values()].filter(u => u.owner === 0 && u.type === 'folk' && u.inside === undefined); const v = fs.find(u => !u.path || u.pathI * 2 >= u.path.length) ?? fs[0]; __game.camera(v.x, v.z, 40); return v.id })
await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
// (the hover is taken on every other move: a few moves over it)
for (let k = 0; k < 8; k++) {
    const f1 = await ev(id => __game.screenOf(id), hoverId)
    await page.mouse.move(f1[0] + (k % 2 ? 2 : -2), f1[1] + (k % 3) - 1, {steps: 2})
    await page.waitForTimeout(150)
}
check(await poll(() => __game.input.hover?.type === 'folk'), 'hover over a Folk')
// 8. soldiers against an enemy: six Pikewards and a raider of the other side near the hall, select by box, right-click
const ids = await ev(() => {
    const w = __game.world, h = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
    const mine = Array.from({length: 6}, (_, i) => w.spawnUnit(0, 'pikeward', h.x + 14 + (i % 3) * 1.2, h.z + 14 + Math.floor(i / 3) * 1.2).id)
    const foe = w.spawnUnit(1, 'outrider', h.x + 24, h.z + 20)
    __game.camera(h.x + 18, h.z + 17, 40)
    return {mine, foe: foe.id}
})
await page.waitForTimeout(1500)
// (paused while the box is drawn: they spread apart as they settle, and a slow frame lets them walk out of it)
await ev(() => __game.pause(true))
await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
const pts = await ev(m => m.map(id => __game.screenOf(id)), ids.mine)
await page.mouse.move(Math.min(...pts.map(p => p[0])) - 40, Math.min(...pts.map(p => p[1])) - 40)
await page.mouse.down()
await page.mouse.move(Math.max(...pts.map(p => p[0])) + 40, Math.max(...pts.map(p => p[1])) + 40, {steps: 4})
await page.mouse.up()
const boxed = await poll(() => [...__game.input.selection].filter(id => __game.world.entities.get(id)?.type === 'pikeward').length === 6)
if (!boxed) log('  selection', await ev(() => [...__game.input.selection].map(id => __game.world.entities.get(id)?.type)))
check(boxed, 'a box round six Pikewards selects them')
await ev(() => __game.pause(false))
const foeAt = await ev(id => __game.screenOf(id), ids.foe)
await page.mouse.click(foeAt[0], foeAt[1], {button: 'right'})
check(await poll(f => [...__game.world.units.values()].some(u => u.owner === 0 && u.order?.kind === 'attack' && u.order.target === f), ids.foe), 'a right-click on the enemy: attacking')
log('attacking', await ev(f => [...__game.world.units.values()].filter(u => u.owner === 0 && u.order?.kind === 'attack' && u.order.target === f).length, ids.foe), 'markers', await ev(() => __game.game.fx._markerList.length))
await ev(() => __game.world.run(20))
check(!(await ev(f => __game.world.units.has(f), ids.foe)), 'the enemy dead')
// 8b. drawing: a field painted with the mouse (B, F, a drag over the ground) and a wall drawn along a stroke (B, W)
await ev(() => Object.assign(__game.world.players[0].res, {food: 3000, wood: 3000, stone: 1000, ore: 1000}))
const fieldAt = await fieldSpot(page, 6)
check(!!fieldAt, 'a free spot for a field')
if (fieldAt) {
    const farms0 = await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm' && b.cells).length)
    const wood0 = await ev(() => __game.world.players[0].res.wood)
    const drawnField = await drawField(page, fieldAt, 6)
    log('  drawn field', JSON.stringify(drawnField))
    check(await poll(n => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm' && b.cells).length > n, farms0), 'the drawn field placed')
    const field = await ev(() => { const f = [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm' && b.cells).pop(); return {cells: f?.cells.length, outline: f?.outline?.length, paid: f?.paid?.wood} })
    log('  field', JSON.stringify(field), 'wood', wood0, '→', await ev(() => __game.world.players[0].res.wood))
    check(field.cells > 16 && field.outline >= 4 && field.paid > 0, 'the field has its own tiles and outline, and was paid for by its area')
    const walls0 = await ev(() => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'wall').length)
    const wallAt = await wallSpot(page)
    check(!!wallAt, 'a free line for a wall')
    const drawnWall = await drawWall(page, wallAt ?? [fieldAt[0] * 2 - 6, fieldAt[1] * 2 - 6])
    log('  drawn wall', JSON.stringify(drawnWall))
    check(await poll(n => [...__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'wall').length > n + 4, walls0), 'the drawn wall placed: its pieces along the stroke')
    await page.keyboard.press('Escape')
}
// 9. many notices at once: none covers the top bar, the idle button, the controls hint or the bottom panel
await ev(() => { for (let i = 0; i < 10; i++) __game.game.notice(`Notice ${i}: a field built near the eastern woods`, i % 3 ? 'info' : 'good', 10, 10) })
await page.waitForTimeout(1200)
const overlaps = await ev(() => {
    const r = el => el?.getBoundingClientRect()
    const ui = ['gc-top', 'gc-idle', 'gc-controls-hint', 'gc-bottom', 'gc-tutorial'].map(id => [id, r(document.getElementById(id))]).filter(([, b]) => b && b.width)
    const hit = []
    for (const n of document.querySelectorAll('#gc-notices .notice')) {
        const a = n.getBoundingClientRect()
        for (const [id, b] of ui) if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) hit.push(id)
    }
    return {shown: document.querySelectorAll('#gc-notices .notice').length, hit}
})
check(overlaps.hit.length === 0 && overlaps.shown > 0, `notices (${overlaps.shown} shown) cover no interface ${JSON.stringify(overlaps.hit)}`)
// 10. Escape twice: clear the selection, then the pause menu
await page.keyboard.press('Escape')
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
log('menu', await ev(() => document.querySelector('#gc-menu')?.style.display), 'paused', await ev(() => __game.game.paused))
await page.screenshot({path: '/tmp/rts-smoke.png', timeout: 240000})
log('errors', errors.slice(0, 20))
log(failed ? `FAILED ${failed}` : 'ALL OK')
await browser.close()
process.exit(failed || errors.length ? 1 : 0)
