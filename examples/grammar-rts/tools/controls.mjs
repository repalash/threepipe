// Gablecrown's mouse and trackpad controls in a browser: a trackpad's two-finger scroll (wheel events with fractional
// deltas and a sideways part) pans and keeps the zoom; a pinch (ctrlKey) zooms; a mouse wheel (deltaMode 1 lines, and
// Playwright's real wheel of whole 120 px notches) zooms and keeps the place; a right-drag pans and gives no order, a
// right click without a drag still orders; the screen's edge pans on the game but not over the top bar; Settings'
// Scroll wheel makes the trackpad zoom. On the Mac's GPU browser (~/.aibox/host/browser.url) unless LOCAL=1.
// node examples/grammar-rts/tools/controls.mjs   (a static server of the repo root on 9231)
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const LOCAL = !!process.env.LOCAL
const base = process.env.BASE ?? (LOCAL ? 'http://127.0.0.1:9231/' : 'http://9231.threepipe.aibox.localhost/')
let browser
if (LOCAL) browser = await (await import('playwright')).chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
else {
    const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
    browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
}
const page = await (await browser.newContext({viewport: {width: 1280, height: 800}})).newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message.slice(0, 200)))
const ev = (f, a) => page.evaluate(f, a)
let failed = 0
const check = (ok, what, extra = '') => { console.log(ok ? '  ok' : '  FAIL', what, extra); if (!ok) failed++ }
await page.goto(base + 'examples/grammar-rts/?start=1&seed=7&size=128&quality=low&tutorial=0', {timeout: 120000})
await page.waitForFunction(() => window.__game?.ready, null, {timeout: 600000, polling: 1000})
console.log('renderer', await ev(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) }))
await ev(() => { try { localStorage.removeItem('gablecrown.wheelDevice') } catch { /* no storage */ } const g = window.__game; g.game.camera.wheelDevice = null; g.game.camera.edgePan = false; g.guide?.end?.(); g.pause(true) })
const cam = () => ev(() => { const c = window.__game.game.camera; return {x: c.goal.x, z: c.goal.z, d: c.goal.distance} })
const reset = () => ev(() => { const g = window.__game, c = g.game.camera, w = g.world; const h = [...w.buildings.values()].find(b => b.owner === g.game.me && b.type === 'hall'); g.camera(h.x + 6, h.z + 6, 40); c.x = c.goal.x; c.z = c.goal.z; c.distance = c.goal.distance })
const wheel = (list) => ev(l => { const c = document.querySelector('#mcanvas') ?? document.querySelector('canvas'); for (const o of l) c.dispatchEvent(new WheelEvent('wheel', {clientX: 640, clientY: 400, bubbles: true, cancelable: true, ...o})) }, list)
const moved = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// a trackpad: two-finger scroll, fractional, sideways too
await reset(); let a = await cam()
await wheel(Array.from({length: 20}, (_, i) => ({deltaX: -3.5 - i * 0.1, deltaY: 6.25, deltaMode: 0})))
let b = await cam()
check(moved(a, b) > 2 && Math.abs(b.d - a.d) < 1e-6, 'a trackpad scroll pans, the zoom kept', JSON.stringify({moved: moved(a, b).toFixed(2), zoom: (b.d - a.d).toFixed(3)}))
// then a pinch
a = b
await wheel(Array.from({length: 10}, () => ({deltaY: -4.2, ctrlKey: true})))
b = await cam()
check(b.d < a.d - 1 && moved(a, b) < 1e-6, 'a pinch (ctrlKey) zooms in, the place kept', JSON.stringify({zoom: (b.d - a.d).toFixed(2)}))
// a mouse wheel: lines
await reset(); a = await cam()
await wheel([{deltaY: 3, deltaMode: 1}, {deltaY: 3, deltaMode: 1}])
b = await cam()
check(b.d > a.d + 1 && moved(a, b) < 1e-6, 'a mouse wheel (lines) zooms out, the place kept', JSON.stringify({zoom: (b.d - a.d).toFixed(2)}))
// Playwright's real wheel (whole notches)
a = b
await page.mouse.move(640, 400)
await page.mouse.wheel(0, -120); await page.waitForTimeout(100); await page.mouse.wheel(0, -120); await page.waitForTimeout(200)
b = await cam()
check(b.d < a.d - 1 && moved(a, b) < 1e-6, 'a real wheel of whole notches zooms in', JSON.stringify({zoom: (b.d - a.d).toFixed(2)}))
// a right-drag pans, no order
await reset()
const fid = await ev(() => { const g = window.__game, w = g.world; const f = [...w.units.values()].find(u => u.owner === g.game.me && u.type === 'folk'); g.input.select([f.id]); return f.id })
const ord0 = await ev(id => JSON.stringify(window.__game.world.units.get(id).order ?? null), fid)
a = await cam()
await page.mouse.move(700, 450); await page.mouse.down({button: 'right'})
for (let k = 1; k <= 10; k++) await page.mouse.move(700 - k * 18, 450 - k * 9)
await page.mouse.up({button: 'right'}); await page.waitForTimeout(200)
b = await cam()
const ord1 = await ev(id => JSON.stringify(window.__game.world.units.get(id).order ?? null), fid)
check(moved(a, b) > 2 && ord1 === ord0, 'a right-drag pans and gives no order', JSON.stringify({moved: moved(a, b).toFixed(2)}))
// a right click without a drag orders
// (on open ground: a spot the pick finds nothing at; the order is taken at the next tick, so the match runs a moment)
const spot = await ev(() => { const i = window.__game.input; for (let k = 0; k < 60; k++) { const x = 560 + (k % 10) * 30, y = 360 + Math.floor(k / 10) * 25; if (!i.pick(x, y) && i.groundAt(x, y)) return [x, y] } return [760, 480] })
await page.mouse.click(spot[0], spot[1], {button: 'right'})
await ev(() => window.__game.pause(false)); await page.waitForTimeout(400); await ev(() => window.__game.pause(true))
check(await ev(id => window.__game.world.units.get(id).order?.kind === 'move', fid), 'a right click without a drag still orders (a move)', JSON.stringify({at: spot}))
// the screen's edge pans on the game, not over the top bar
await ev(() => { window.__game.game.camera.edgePan = true; window.__game.pause(false) })
await reset(); a = await cam()
await page.mouse.move(1279, 400); await page.waitForTimeout(600)
b = await cam()
check(moved(a, b) > 1, 'the right edge pans', JSON.stringify({moved: moved(a, b).toFixed(2), perSecond: (moved(a, b) / 0.6).toFixed(1)}))
const bar = await ev(() => { const r = document.querySelector('#gc-top, .gc-top, .topbar, header')?.getBoundingClientRect(); return r ? [Math.round(r.left + r.width / 2), Math.max(1, Math.round(r.top + 2))] : null })
if (bar) {
    await page.mouse.move(bar[0], bar[1]); await page.waitForTimeout(100); a = await cam(); await page.waitForTimeout(600); b = await cam()
    check(moved(a, b) < 0.05, 'over the top bar at the top edge it does not pan', JSON.stringify({at: bar, moved: moved(a, b).toFixed(3)}))
} else check(false, 'found the top bar')
await page.mouse.move(640, 400)
await ev(() => { window.__game.game.camera.edgePan = false; window.__game.pause(true) })
// Settings' Scroll wheel: zoom makes a trackpad zoom
await reset(); a = await cam()
await ev(() => { window.__game.game.camera.wheelMode = 'zoom' })
await wheel([{deltaX: 2.5, deltaY: 30.5}])
b = await cam()
check(b.d > a.d && moved(a, b) < 1e-6, 'Scroll wheel: Zoom makes the trackpad zoom')
await ev(() => { window.__game.game.camera.wheelMode = 'auto' })
console.log('errors', errors.slice(0, 5))
console.log(failed ? `FAILED ${failed}` : 'ALL OK')
await page.goto('about:blank'); await browser.close()
process.exit(failed ? 1 : 0)
