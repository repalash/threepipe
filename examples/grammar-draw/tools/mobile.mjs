// Grammar Draw on phones: Playwright WebKit with an iPhone 15 and Chromium with a Pixel 7 (touch, a phone's
// viewport). The bars inside the screen; one finger paints an island; two fingers pinch (zoom), twist (turn) and move
// together (pan) without painting; the View tool's one finger orbits; a spiky and a comb-shaped house drawn with
// strokes: their thin parts a wing or yard, no fins (the built house's tallest point over a thin part is low).
// Chromium's fingers are real touches (CDP Input.dispatchTouchEvent, the browser makes the pointer events); WebKit's
// are pointer events of type touch on the canvas (Playwright has no multi-touch there). Screenshots in /tmp.
// node examples/grammar-draw/tools/mobile.mjs [webkit|chromium]   (a static server of the repo root on 9232; BASE)
import {chromium, devices, webkit} from 'playwright'

const base = process.env.BASE ?? 'http://127.0.0.1:9232/'
const which = process.argv[2] ?? 'webkit'
const browser = which === 'webkit' ? await webkit.launch() : await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const device = which === 'webkit' ? devices['iPhone 15'] : devices['Pixel 7']
const ctx = await browser.newContext({...device})
const page = await ctx.newPage()
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
let failed = 0
const log = (...a) => console.log(...a)
const check = (ok, what) => { log(ok ? '  ok' : '  FAIL', what); if (!ok) failed++ }
const ev = (f, a) => page.evaluate(f, a)
const cdp = which === 'chromium' ? await ctx.newCDPSession(page) : null
if (!cdp) {
    // synthetic pointers have no active pointer to capture (a real finger has): the capture a no-op for them
    await page.addInitScript(() => {
        const set = Element.prototype.setPointerCapture
        Element.prototype.setPointerCapture = function(id) { try { set.call(this, id) } catch { /* a synthetic pointer */ } }
        const rel = Element.prototype.releasePointerCapture
        Element.prototype.releasePointerCapture = function(id) { try { rel.call(this, id) } catch { /* a synthetic pointer */ } }
    })
}
/** Fingers from start to end points together (CSS px): [[[x0, y0], [x1, y1]], …]; a finger's path may have more points */
async function fingers(paths, steps = 10) {
    const at = (path, t) => {
        const n = path.length - 1, u = Math.min(n - 1e-9, t * n), i = Math.floor(u), f = u - i
        return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f]
    }
    if (cdp) {
        const pts = t => paths.map((p, id) => { const [x, y] = at(p, t); return {x, y, id, radiusX: 4, radiusY: 4, force: 1} })
        // the fingers land one after another, as a hand's do
        for (let k = 1; k <= paths.length; k++) await cdp.send('Input.dispatchTouchEvent', {type: k === 1 ? 'touchStart' : 'touchMove', touchPoints: pts(0).slice(0, k)})
        for (let s = 1; s <= steps; s++) { await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: pts(s / steps)}); await page.waitForTimeout(16) }
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []})
        return
    }
    await ev(([ps, n]) => new Promise(resolve => {
        const c = document.getElementById('mcanvas')
        const along = (path, t) => {
            const m = path.length - 1, u = Math.min(m - 1e-9, t * m), i = Math.floor(u), f = u - i
            return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f]
        }
        const fire = (type, id, [x, y]) => c.dispatchEvent(new PointerEvent(type, {pointerId: 30 + id, pointerType: 'touch', isPrimary: id === 0, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1}))
        ps.forEach((p, i) => fire('pointerdown', i, along(p, 0)))
        let k = 0
        const step = () => {
            k++
            ps.forEach((p, i) => fire('pointermove', i, along(p, k / n)))
            if (k < n) setTimeout(step, 16)
            else { ps.forEach((p, i) => fire('pointerup', i, along(p, 1))); resolve() }
        }
        setTimeout(step, 16)
    }), [paths, steps])
}
const shot = name => page.screenshot({path: `/tmp/draw-mobile-${which}-${name}.png`, timeout: 240000})

await page.goto(base + 'examples/grammar-draw/index.html', {timeout: 120000})
await page.waitForFunction(() => window.__draw, null, {timeout: 300000})
await ev(() => window.__draw.settled())
const W = await ev(() => innerWidth), H = await ev(() => innerHeight)
log(which, device.viewport)
// the bars: every button inside the screen, the dock under the info card
const lay = await ev(() => {
    const out = []
    for (const b of document.querySelectorAll('.gd-bar button, .gd-bar label')) { const r = b.getBoundingClientRect(); out.push([r.left, r.right, r.top, r.bottom]) }
    const info = document.getElementById('gd-info').getBoundingClientRect(), dock = document.getElementById('gd-dock').getBoundingClientRect()
    return {out, info: [info.top, info.bottom], dock: [dock.top, dock.bottom]}
})
check(lay.out.every(([l, r]) => l >= 0 && r <= W + 0.5), `all ${lay.out.length} buttons and the brush inside the ${W} px screen`)
check(lay.info[1] < lay.dock[0], 'the info card above the bars')
await shot('bars')
// one finger paints an island (rows of a 10 × 8 m house, one stroke going back and forth)
const sc = (x, z) => ev(([a, b]) => window.__draw.screenOf(a, b), [x, z])
const zig = async(x0, x1, z0, z1, step) => { const p = []; for (let z = z0, k = 0; z <= z1 + 1e-6; z += step, k++) { p.push(await sc(k % 2 ? x1 : x0, z)); p.push(await sc(k % 2 ? x0 : x1, z)) } return p }
await page.locator('#gd-families button[data-f="0"]').tap()
await fingers([await zig(-5, 5, -4, 4, 1.2)], 40)
let st = await ev(() => window.__draw.settled())
check(st.islands === 1, `one finger painted an island (${st.islands} islands, ${st.pieces} pieces)`)
// two fingers: zoom, twist, pan; no painting
const cam = () => ev(() => window.__draw.camera())
const cx = W / 2, cy = H * 0.45
let c0 = await cam()
await fingers([[[cx - 40, cy], [cx - 120, cy]], [[cx + 40, cy], [cx + 120, cy]]])
let c1 = await cam()
check(c1.distance < c0.distance * 0.7, `a pinch out zooms in (${c0.distance.toFixed(1)} → ${c1.distance.toFixed(1)} m)`)
c0 = c1
await fingers([[[cx - 70, cy], [cx - 50, cy - 50]], [[cx + 70, cy], [cx + 50, cy + 50]]])
c1 = await cam()
check(Math.abs(c1.azimuth - c0.azimuth) > 0.4, `a twist turns the view (${c0.azimuth.toFixed(2)} → ${c1.azimuth.toFixed(2)})`)
c0 = c1
await fingers([[[cx - 50, cy], [cx - 50 + 80, cy + 60]], [[cx + 50, cy], [cx + 50 + 80, cy + 60]]])
c1 = await cam()
check(Math.hypot(c1.target[0] - c0.target[0], c1.target[2] - c0.target[2]) > 1, 'two fingers moving together pan')
st = await ev(() => window.__draw.settled())
check(st.islands === 1, `the gestures painted nothing (${st.islands} islands)`)
// the View tool: one finger orbits and tilts
await page.locator('#gd-tools button[data-t="view"]').tap()
c0 = await cam()
await fingers([[[cx, cy], [cx + 90, cy + 50]]], 12)
c1 = await cam()
check(Math.abs(c1.azimuth - c0.azimuth) > 0.1 || Math.abs(c1.polar - c0.polar) > 0.05, `View: one finger orbits (azimuth ${c0.azimuth.toFixed(2)} → ${c1.azimuth.toFixed(2)}, tilt ${c0.polar.toFixed(2)} → ${c1.polar.toFixed(2)})`)
st = await ev(() => window.__draw.settled())
check(st.islands === 1, 'View painted nothing')
await page.locator('#gd-tools button[data-t="draw"]').tap()
await shot('island')
// a spiky house and a comb: thin parts a wing or yard, the roof without fins
await ev(() => window.__draw.action('clear'))
const parts = () => ev(() => {
    // what the house was built of: its pieces, the wings, the lawns
    const keys = window.__draw.pieceKeys
    return {keys: keys.length, wings: keys.filter(k => k.includes('|wing|')).length, lawns: keys.filter(k => k.endsWith('|lawn')).length, thin: window.__draw.thin}
})
// spiky: a 9 × 9 m body, four 1.5 m wide spikes of 6 m
const spiky = [[[-4.5, -4.5], [4.5, -4.5]], [[-4.5, -3], [4.5, -3]], [[-4.5, -1.5], [4.5, -1.5]], [[-4.5, 0], [4.5, 0]], [[-4.5, 1.5], [4.5, 1.5]], [[-4.5, 3], [4.5, 3]], [[-4.5, 4.5], [4.5, 4.5]],
    [[0, 4.5], [0, 11]], [[0, -4.5], [0, -11]], [[4.5, 0], [11, 0]], [[-4.5, 0], [-11, 0]]]
for (const s of spiky) await ev(([p]) => window.__draw.stroke(p, {family: 'house', tool: 'draw', brush: 0.8}), [s])
await ev(() => window.__draw.settled())
const sp = await parts()
log('spiky', JSON.stringify(sp))
check(sp.thin.wings + sp.thin.yards > 0, 'the spikes became a wing or yard')
// fins: the highest point over each spike past the body's yard (the body is 9 m; its yard and the spikes' roots
// up to 6.5 m out), against the body's
const body = await ev(() => window.__draw.heightIn(-3, -3, 3, 3))
const spikes = await ev(() => Math.max(window.__draw.heightIn(-1, 6.5, 1, 11), window.__draw.heightIn(-1, -11, 1, -6.5), window.__draw.heightIn(6.5, -1, 11, 1), window.__draw.heightIn(-11, -1, -6.5, 1)))
log(`  the body ${body.toFixed(2)} m high, over the spikes ${spikes.toFixed(2)} m`)
check(body > 4 && spikes < 1, 'no fins: the house stands on the body, the spikes are low (yard)')
await ev(() => window.__draw.look(0, 0, 34)); await page.waitForTimeout(1500)
await shot('spiky')
await ev(() => window.__draw.action('clear'))
// a comb: a 12 × 6.7 m back, five 1.2 m teeth of 7 m, 1.4 m apart
const comb = []
for (let z = -8; z <= -2.5; z += 1) comb.push([[-6, z], [6, z]])
for (let i = 0; i < 5; i++) comb.push([[-5.2 + i * 2.6, -2.5], [-5.2 + i * 2.6, 5]])
for (const s of comb) await ev(([p]) => window.__draw.stroke(p, {family: 'house', tool: 'draw', brush: 0.6}), [s])
await ev(() => window.__draw.settled())
const cb = await parts()
log('comb', JSON.stringify(cb))
check(cb.thin.yards + cb.thin.wings > 0 && cb.thin.none === 0, 'the comb\'s teeth became yard, its back a house')
const back = await ev(() => window.__draw.heightIn(-3, -7, 3, -4)), teeth = await ev(() => window.__draw.heightIn(-7, 1.5, 7, 5.5))
log(`  the back ${back.toFixed(2)} m high, over the teeth ${teeth.toFixed(2)} m`)
check(back > 4 && teeth < 1, 'no fins on the comb')
const noteText = await ev(() => document.getElementById('gd-note').textContent)
log('note:', noteText)
check(noteText.length > 0, 'the info card says what became of the thin parts')
await ev(() => window.__draw.look(0, -2, 30)); await page.waitForTimeout(1500)
await shot('comb')
// an arm wide enough for a low room: a 10 m body, a 4 m wide arm of 8 m: a wing lower than the house
await ev(() => window.__draw.action('clear'))
const ell = []
for (let z = -5; z <= 5; z += 1) ell.push([[-5, z], [5, z]])
for (let z = -1.5; z <= 1.5; z += 1) ell.push([[5, z], [13, z]])
for (const s of ell) await ev(([p]) => window.__draw.stroke(p, {family: 'house', tool: 'draw', brush: 0.6}), [s])
await ev(() => window.__draw.settled())
const el = await parts()
const house = await ev(() => window.__draw.heightIn(-2, -2, 2, 2)), arm = await ev(() => window.__draw.heightIn(8.5, -0.5, 11.5, 0.5))
log('arm', JSON.stringify(el), `the house ${house.toFixed(2)} m, the arm ${arm.toFixed(2)} m`)
check(el.thin.wings > 0 && arm > 1.5 && arm < house - 0.8, 'a wide arm is a lower wing')
await ev(() => window.__draw.look(4, 0, 32)); await page.waitForTimeout(1500)
await shot('wing')
log('errors', errors.slice(0, 10))
log(failed ? `FAILED ${failed}` : 'ALL OK')
await browser.close()
process.exit(failed || errors.length ? 1 : 0)
