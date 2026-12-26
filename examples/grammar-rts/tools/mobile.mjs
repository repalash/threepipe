// Gablecrown on phones: Playwright WebKit with an iPhone 15 and Chromium with a Pixel 7 (touch, a phone's viewport).
// The title's tutorial in touch words; the HUD laid out for a narrow screen (the panel's text in a full row, the
// actions inside the screen); an alert and the guide not overlapping; taps select, a long press commands; one finger
// pans, two pinch, twist and pan (pointer events of type touch, as a finger gives); in the build menu one finger draws
// a field. Screenshots in /tmp/mobile-*.png; console errors. node examples/grammar-rts/tools/mobile.mjs [webkit|chromium]
import {chromium, devices, webkit} from 'playwright'

const base = process.env.BASE ?? 'http://127.0.0.1:9231/'
const which = process.argv[2] ?? 'webkit'
const browser = which === 'webkit' ? await webkit.launch() : await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const device = which === 'webkit' ? devices['iPhone 15'] : devices['Pixel 7']
const ctx = await browser.newContext({...device})
const page = await ctx.newPage()
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
const log = (...a) => console.log(...a)
let failed = 0
const check = (ok, what) => { log(ok ? '  ok' : '  FAIL', what); if (!ok) failed++ }
const ev = (f, a) => page.evaluate(f, a)
const wait = ms => page.waitForTimeout(ms)
const frames = () => ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
const shot = async name => { await ev(() => window.__game?.pause?.(true)); await page.screenshot({path: `/tmp/mobile-${which}-${name}.png`, timeout: 240000}); await ev(() => window.__game?.pause?.(false)) }

/** Touches as a finger gives them: pointer events of type touch on the canvas, each finger its own id */
async function touch(fingers, steps = 8, hold = 0) {
    // fingers: [[[x0, y0], [x1, y1]], …] start and end per finger (CSS px)
    await ev(([f, n, h]) => new Promise(resolve => {
        const c = document.getElementById('mcanvas') ?? document.querySelector('canvas')
        const fire = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, {pointerId: 10 + id, pointerType: 'touch', isPrimary: id === 0, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1}))
        f.forEach(([a], i) => fire('pointerdown', i, a[0], a[1]))
        let k = 0
        const step = () => {
            k++
            f.forEach(([a, b], i) => fire('pointermove', i, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n))
            if (k < n) setTimeout(step, 30)
            else setTimeout(() => { f.forEach(([, b], i) => fire('pointerup', i, b[0], b[1])); resolve() }, h)
        }
        setTimeout(step, 30)
    }), [fingers, steps, hold])
}

await page.goto(base + 'examples/grammar-rts/index.html?demo=0', {timeout: 120000})
await page.waitForSelector('[data-go="tutorialGame"]', {timeout: 120000})
await page.locator('[data-go="tutorialGame"]').tap()
await page.waitForFunction(() => window.__game?.ready && window.__game.guide, null, {timeout: 600000, polling: 1000})
await wait(1500)
const vw = await ev(() => innerWidth)
log(which, device.viewport, 'innerWidth', vw)
// the phone's texture budget, and the hall built (an iPhone showed only its lot, white)
const mem = await ev(() => {
    const g = window.__game, v = g.game.viewer, r = v.renderManager.webglRenderer
    const h = [...g.world.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
    return {cap: r.capabilities.maxTextureSize, textures: r.info.memory.textures, hall: g.game.buildings.drawn(h.id), quality: g.game.settings.quality, ssao: g.game.settings.ssao}
})
log('renderer', JSON.stringify(mem))
check(mem.cap === 1024, 'images over 1024 px scaled down on a phone')
check(mem.hall, 'the hall is built')
// the guide in touch words
const text = await ev(() => document.getElementById('gc-tutorial')?.textContent ?? '')
check(/Pinch/.test(text) && !/WASD|wheel/.test(text), 'the guide speaks of touch (drag, pinch, twist), not keys and the wheel')
// the layout
const lay = await ev(() => {
    const r = id => document.getElementById(id)?.getBoundingClientRect()
    return {panel: r('gc-panel'), actions: r('gc-actions'), map: r('gc-mapbox'), top: r('gc-top'), guide: r('gc-tutorial'), w: innerWidth}
})
check(lay.panel.width > lay.w * 0.8, `the panel is a full row (${Math.round(lay.panel.width)} of ${lay.w} px)`)
check(lay.actions.right <= lay.w + 1 && lay.actions.left >= 0, 'the actions inside the screen')
check(lay.guide.right <= lay.w + 1, 'the guide inside the screen')
// an alert and the guide: not overlapping
await ev(() => window.__game.game.notice('Your people are under attack!', 'alert', 10, 10))
await wait(1200)
const over = await ev(() => {
    const g = document.getElementById('gc-tutorial').getBoundingClientRect()
    return [...document.querySelectorAll('#gc-notices .notice')].some(n => { const a = n.getBoundingClientRect(); return a.width && a.left < g.right && a.right > g.left && a.top < g.bottom && a.bottom > g.top })
})
check(!over, 'the alert does not overlap the guide')
await shot('guide')
await page.locator('#gc-tutorial .end').tap()
await wait(500)
// the camera: one finger pans, two pinch (zoom), twist (turn) and move together (pan)
const cam = () => ev(() => { const c = window.__game.game.camera.goal; return {x: c.x, z: c.z, d: c.distance, yaw: c.yaw} })
const cx = vw / 2, cy = (await ev(() => innerHeight)) * 0.4
let c0 = await cam()
await touch([[[cx, cy], [cx - 80, cy + 60]]])
let c1 = await cam()
check(Math.hypot(c1.x - c0.x, c1.z - c0.z) > 2, 'one finger pans')
c0 = c1
await touch([[[cx - 40, cy], [cx - 110, cy]], [[cx + 40, cy], [cx + 110, cy]]])
c1 = await cam()
check(c1.d < c0.d - 2, `two fingers apart zoom in (${c0.d.toFixed(1)} → ${c1.d.toFixed(1)})`)
c0 = c1
await touch([[[cx - 60, cy], [cx - 40, cy - 55]], [[cx + 60, cy], [cx + 40, cy + 55]]])
c1 = await cam()
check(Math.abs(c1.yaw - c0.yaw) > 0.3, `two fingers twisting turn (${c0.yaw.toFixed(2)} → ${c1.yaw.toFixed(2)})`)
c0 = c1
await touch([[[cx - 50, cy], [cx - 50, cy + 90]], [[cx + 50, cy], [cx + 50, cy + 90]]])
c1 = await cam()
check(Math.hypot(c1.x - c0.x, c1.z - c0.z) > 2, 'two fingers moving together pan')
// a tap selects a Folk; a long press on the ground sends it there
const folk = await ev(() => { const g = window.__game, v = [...g.world.units.values()].find(u => u.owner === 0 && u.type === 'folk'); g.camera(v.x, v.z, 34); return v.id })
await frames(); await wait(500)
const fp = await ev(id => window.__game.screenOf(id), folk)
await page.touchscreen.tap(fp[0], fp[1])
check(await page.waitForFunction(() => window.__game.input.selection.size > 0, null, {timeout: 20000}).then(() => true, () => false), 'a tap selects a Folk')
await touch([[[fp[0] + 90, fp[1] + 40], [fp[0] + 90, fp[1] + 40]]], 2, 700)
check(await page.waitForFunction(id => window.__game.world.units.get(id)?.order?.kind === 'move', folk, {timeout: 20000}).then(() => true, () => false), 'a long press sends it there')
await shot('hud')
// the build menu by taps, then one finger draws a field
await ev(() => Object.assign(window.__game.world.players[0].res, {food: 2000, wood: 2000, stone: 500, ore: 500}))
const tapAct = async label => {
    // the panel shows the menu on its next refresh (a slow frame in software GL)
    await page.waitForFunction(l => window.__game.hud._actions.some(a => a.label.startsWith(l)), label, {timeout: 10000}).catch(() => {})
    const i = await ev(l => window.__game.hud._actions.findIndex(a => a.label.startsWith(l)), label)
    if (i < 0) { log('   actions:', (await ev(() => window.__game.hud._actions.map(a => a.label))).join(' | ')); return false }
    await page.locator(`#gc-actions .act[data-i="${i}"]`).tap()
    await wait(400)
    return true
}
check(await tapAct('Build (homes'), 'the Build button by a tap')
check(await tapAct('Field'), 'the Field by a tap')
check(await ev(() => window.__game.input.placing?.type === 'farm'), 'placing a field')
const spot = await ev(() => {
    const w = window.__game.world, h = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
    for (let r = 6; r < 18; r++) for (const [dx, dz] of [[r, -3], [-r - 7, -3], [-3, r], [-3, -r - 7]]) {
        const x = h.tx + dx, z = h.tz + dz, cells = []
        for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) cells.push((z + j) * w.map.w + x + i)
        if (w.checkLot(0, 'farm', cells).ok) { window.__game.camera((x + 3.5) * 2, (z + 3.5) * 2, 36); return [x, z] }
    }
    return null
})
await frames(); await wait(500)
const farms0 = await ev(() => [...window.__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm').length)
if (spot) {
    const pts = []
    for (let k = 0; k < 6; k++) for (const x of k % 2 ? [(spot[0] + 6) * 2, (spot[0] + 1) * 2] : [(spot[0] + 1) * 2, (spot[0] + 6) * 2]) pts.push(await ev(([a, b]) => window.__game.screenOf(a, window.__game.heightAt(a, b), b), [x, (spot[1] + 1) * 2 + k * 2.2]))
    // one finger through the points (a stroke)
    await ev(p => new Promise(resolve => {
        const c = document.querySelector('canvas')
        const fire = (type, x, y) => c.dispatchEvent(new PointerEvent(type, {pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1}))
        fire('pointerdown', p[0][0], p[0][1])
        let i = 0, k = 0
        const step = () => {
            const a = p[i], b = p[i + 1]
            k++
            fire('pointermove', a[0] + (b[0] - a[0]) * k / 6, a[1] + (b[1] - a[1]) * k / 6)
            if (k === 6) { k = 0; i++ }
            if (i < p.length - 1) setTimeout(step, 30)
            else setTimeout(() => { fire('pointerup', p[p.length - 1][0], p[p.length - 1][1]); resolve() }, 50)
        }
        setTimeout(step, 30)
    }), pts)
}
check(await page.waitForFunction(n => [...window.__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm').length > n, farms0, {timeout: 30000}).then(() => true, () => false), 'one finger drew a field')
await wait(1500)
await shot('field')
log('errors', errors.slice(0, 10))
log(failed ? `FAILED ${failed}` : 'ALL OK')
await browser.close()
process.exit(failed || errors.length ? 1 : 0)
