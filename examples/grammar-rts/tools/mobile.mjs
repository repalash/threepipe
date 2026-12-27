// Gablecrown on phones: Playwright WebKit with an iPhone 15 and Chromium with a Pixel 7 (touch, a phone's viewport).
// The title's tutorial in touch words; the HUD laid out for a narrow screen (the panel's text in a full row, the
// actions inside the screen); an alert and the guide not overlapping; taps select, a long press commands; one finger
// pans, two pinch, twist and pan (pointer events of type touch, as a finger gives); in the build menu one finger draws
// a field; deselecting (the button, a two-finger tap, the selected tapped again), a double tap centres, a flick glides,
// reset view, the map's edge; Cancel while placing; labels and held-press tips; finding the Advance; a save downloaded
// and loaded back from the file, playing on exactly as the original. Screenshots in /tmp/mobile-*.png; console errors. node examples/grammar-rts/tools/mobile.mjs [webkit|chromium]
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
const drew = await page.waitForFunction(n => [...window.__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'farm').length > n, farms0, {timeout: 30000}).then(() => true, () => false)
if (!drew) log('   field: spot', JSON.stringify(spot), 'placing', await ev(() => JSON.stringify(window.__game.input.placing)), 'tip', await ev(() => document.getElementById('gc-drawtip')?.textContent ?? ''))
check(drew, 'one finger drew a field')
await wait(1500)
await shot('field')
// ── Deselecting: the Deselect button, a two-finger tap, a tap on the selected one again
const sel = () => ev(() => window.__game.input.selection.size)
const selectFolk = async() => {
    // (a Folk away from the hall: a tap near the hall picks the hall)
    const id = await ev(() => {
        const g = window.__game, w = g.world, hall = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
        g.input.select([])
        const all = [...w.units.values()].filter(u => u.owner === 0 && u.type === 'folk' && u.inside === undefined)
        const f = all.sort((a, b) => Math.hypot(b.x - hall.x, b.z - hall.z) - Math.hypot(a.x - hall.x, a.z - hall.z))[0]
        g.camera(f.x, f.z, 30)
        return f.id
    })
    await frames(); await wait(400)
    const q = await ev(i => window.__game.screenOf(i), id)
    await page.touchscreen.tap(q[0], q[1])
    await page.waitForFunction(() => window.__game.input.selection.size > 0, null, {timeout: 15000}).catch(() => {})
    return q
}
await ev(() => window.__game.input.cancelPlacing())
// a tap on open ground with a Folk selected lets it go (no order: a move is a long press, or a drag from it)
let fq = await selectFolk()
let fid = await ev(() => [...window.__game.input.selection][0])
const ord0 = await ev(id => JSON.stringify(window.__game.world.units.get(id)?.order ?? null), fid)
const open = await ev(([x, y]) => { const i = window.__game.input; for (let k = 0; k < 40; k++) { const px = x + 60 + k * 7, py = y + 40 - k * 3; if (!i.pick(px, py) && i.groundAt(px, py)) return [px, py] } return null }, fq)
await page.touchscreen.tap(open[0], open[1])
await wait(400)
check(await sel() === 0 && await ev(([id, o]) => JSON.stringify(window.__game.world.units.get(id)?.order ?? null) === o, [fid, ord0]), 'a tap on open ground deselects, and gives no order')
// a drag from the selected Folk: a move to where it ends
fq = await selectFolk()
fid = await ev(() => [...window.__game.input.selection][0])
// (where the Folk is drawn now: it may have walked on since it was tapped)
fq = await ev(i => window.__game.screenOf(i), fid)
const dragOrd0 = await ev(id => JSON.stringify(window.__game.world.units.get(id)?.order ?? null), fid)
const dragAt = await ev(([x, y]) => ({selectedNear: window.__game.input.pickSelected(x, y, 36)?.id ?? null, endPick: window.__game.input.pick(x + 90, y + 50)?.kind ?? null}), fq)
await touch([[[fq[0], fq[1]], [fq[0] + 90, fq[1] + 50]]], 10, 0)
// (a move, or the work at the end of the drag if it ends on a tree, a rock or a site: an order of the drag either way)
const dragged = await page.waitForFunction(([id, o]) => { const u = window.__game.world.units.get(id); return !!u?.order && JSON.stringify(u.order) !== o }, [fid, dragOrd0], {timeout: 10000}).then(() => true, () => false)
if (!dragged) log('   drag:', JSON.stringify({fid, fq, ...dragAt, before: dragOrd0, after: await ev(id => JSON.stringify(window.__game.world.units.get(id)?.order ?? null), fid), selection: await ev(() => [...window.__game.input.selection])}))
check(dragged, 'a drag from the selected Folk sends it where the drag ends')
fq = await selectFolk()
check(await sel() > 0 && await page.locator('#gc-deselect').isVisible(), 'with a Folk selected: the Deselect button shows')
await page.locator('#gc-deselect').tap()
check(await sel() === 0, 'the Deselect button clears the selection')
fq = await selectFolk()
// (both fingers down and up in one go: software GL's slow frames stretch timers past the two-finger tap's 350 ms)
await ev(([x, y]) => {
    const c = document.getElementById('mcanvas')
    const fire = (type, id, px) => c.dispatchEvent(new PointerEvent(type, {pointerId: id, pointerType: 'touch', isPrimary: id === 61, clientX: px, clientY: y, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1}))
    fire('pointerdown', 61, x - 40); fire('pointerdown', 62, x + 40); fire('pointerup', 62, x + 40); fire('pointerup', 61, x - 40)
}, [cx, cy + 20])
await wait(200)
check(await sel() === 0, 'a two-finger tap clears the selection')
fq = await selectFolk()
await wait(400)
await page.touchscreen.tap(fq[0], fq[1])
await wait(300)
check(await sel() === 0, 'a tap on the selected Folk again lets it go')
// a double tap on open ground centres the view there
const ground = await ev(([w, h]) => {
    const i = window.__game.input, c = document.querySelector('canvas')
    for (let k = 0; k < 60; k++) { const x = w * (0.3 + (k % 6) * 0.1), y = h * (0.3 + Math.floor(k / 6) * 0.03); if (document.elementFromPoint(x, y) === c && !i.pick(x, y) && i.groundAt(x, y)) return [x, y] }
    return [w / 2, h / 2]
}, [vw, await ev(() => innerHeight)])
const before = await cam()
// (the two taps in one go: software GL's slow frames stretch timers past the double tap's 320 ms)
await ev(([x, y]) => {
    const c = document.querySelector('canvas')
    const fire = (type, id) => c.dispatchEvent(new PointerEvent(type, {pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1}))
    fire('pointerdown', 51); fire('pointerup', 51); fire('pointerdown', 52); fire('pointerup', 52)
}, ground)
await wait(300)
const after = await cam()
check(Math.hypot(after.x - before.x, after.z - before.z) > 3, `a double tap on open ground centres the view there (moved ${Math.hypot(after.x - before.x, after.z - before.z).toFixed(1)} m)`)
// a flick glides on
// (where the view was at the lift, taken in the page: software GL's slow frames can spend the whole glide before the
// script reads it)
const g0 = await ev(() => { const c = window.__game.game.camera; window.addEventListener('pointerup', () => { window.__lift = {x: c.x, z: c.z} }, {capture: true, once: true}); return {x: c.x, z: c.z} })
await touch([[[cx, cy], [cx - 160, cy]]], 4, 0)
await wait(900)
const gA = await ev(() => window.__lift)
const gB = await ev(() => { const c = window.__game.game.camera; return {x: c.x, z: c.z} })
check(Math.hypot(gB.x - gA.x, gB.z - gA.z) > 1, `a flick glides on after the finger lifts (${Math.hypot(gA.x - g0.x, gA.z - g0.z).toFixed(1)} m dragged, ${Math.hypot(gB.x - gA.x, gB.z - gA.z).toFixed(1)} m glided)`)
// the reset-view button: the default turn and zoom
await page.locator('#gc-resetview').tap()
await wait(1200)
const rv = await cam()
check(Math.abs(rv.d - 58) < 1 && Math.abs(((rv.yaw - Math.PI / 4) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)) < 0.01, `reset view: turn and zoom back (${rv.d.toFixed(1)} m, yaw ${rv.yaw.toFixed(2)})`)
// the camera stays inside the map
await ev(() => window.__game.game.camera.fling(-5000, -5000))
await wait(1500)
const edge = await ev(() => { const g = window.__game.game, c = g.camera; return {x: c.x, z: c.z, size: g.world.map.w * 2} })
check(edge.x >= 0 && edge.z >= 0 && edge.x <= edge.size && edge.z <= edge.size, `a hard flick stops at the map's edge (${edge.x.toFixed(0)}, ${edge.z.toFixed(0)})`)

// ── Cancelling a placement: the Cancel button, nothing paid
await ev(() => { const g = window.__game, f = [...g.world.units.values()].find(u => u.owner === 0 && u.type === 'folk' && u.inside === undefined); g.input.select([f.id]); g.camera(f.x, f.z, 40) })
await wait(500)
const res0 = await ev(() => ({...window.__game.world.players[0].res}))
check(await tapAct('Build (homes'), 'Build again')
check(await tapAct('Homestead'), 'a Homestead to place')
check(await page.locator('#gc-cancel').isVisible(), 'while placing: the Cancel button shows')
await shot('placing')
await page.locator('#gc-cancel').tap()
await wait(300)
check(await ev(() => !window.__game.input.placing) && !(await page.locator('#gc-cancel').isVisible()), 'Cancel ends the placement, and goes')
check(JSON.stringify(await ev(() => ({...window.__game.world.players[0].res}))) === JSON.stringify(res0), 'nothing was paid')
// placing on a phone: a tap shows it there, ✓ (or a second tap on it) places it
check(await tapAct('Build (homes'), 'Build once more')
check(await tapAct('Homestead'), 'a Homestead again')
const houses0 = await ev(() => [...window.__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'house').length)
const hspot = await ev(() => {
    const g = window.__game, w = g.world, hall = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
    for (let r = 5; r < 20; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (w.canPlace(0, 'house', hall.tx + dx, hall.tz + dz).ok) { const x = (hall.tx + dx + 1.5) * 2, z = (hall.tz + dz + 1.5) * 2; g.camera(x, z, 40); return [x, z] }
    return null
})
await frames(); await wait(500)
const hs = await ev(([x, z]) => window.__game.screenOf(x, window.__game.heightAt(x, z), z), hspot)
await page.touchscreen.tap(hs[0], hs[1])
await wait(400)
check(await page.locator('#gc-confirm').isVisible() && await ev(() => !!window.__game.input.placing?.pending), 'a tap shows the Homestead there and a ✓ Place here')
check(await ev(n => [...window.__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'house').length === n, houses0), 'nothing placed yet')
await shot('confirm')
await page.locator('#gc-confirm').tap()
check(await page.waitForFunction(n => [...window.__game.world.buildings.values()].filter(b => b.owner === 0 && b.type === 'house').length > n, houses0, {timeout: 10000}).then(() => true, () => false), '✓ places it')

// ── Labels and tips on touch: a word under each action, a held press shows its line and cost without acting
const labels = await ev(() => [...document.querySelectorAll('#gc-actions .act .lbl')].map(l => ({t: l.textContent, shown: getComputedStyle(l).display !== 'none'})))
check(labels.length > 2 && labels.every(l => l.shown && l.t.length > 0), `a word under each action (${labels.map(l => l.t).join(', ')})`)
const stopBtn = await ev(() => { const i = window.__game.hud._actions.findIndex(a => a.label.startsWith('Stop')); const r = document.querySelector(`#gc-actions .act[data-i="${i}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
const orders0 = await ev(() => [...window.__game.input.selection].map(i => window.__game.world.units.get(i)?.order?.kind ?? 'none').join())
await ev(([x, y]) => new Promise(r => {
    const el = document.elementFromPoint(x, y)
    const o = {pointerId: 40, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, button: 0}
    el.dispatchEvent(new PointerEvent('pointerdown', o))
    setTimeout(() => { el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('click', {bubbles: true, clientX: x, clientY: y})); r() }, 400)
}), stopBtn)
const tip = await ev(() => { const t = document.getElementById('gc-tip'); return {shown: t.style.display === 'block', text: t.textContent} })
check(tip.shown && /Stop/.test(tip.text), `a held press shows the tip (${tip.text.slice(0, 60)})`)
check(await ev(() => [...window.__game.input.selection].map(i => window.__game.world.units.get(i)?.order?.kind ?? 'none').join()) === orders0, 'and does not act')

// ── Finding the Advance with nothing selected, as a new player would: the goal panel's glowing button
await ev(() => window.__game.input.select([]))
const statusBefore = await ev(() => { const st = window.__game.world.ageStatus(0); return st })
await page.waitForFunction(() => document.querySelector('#gc-panel .goal'), null, {timeout: 8000}).catch(() => {})
const goalText = await ev(() => document.querySelector('#gc-panel .goal')?.textContent ?? ('panel: ' + document.getElementById('gc-panel').innerHTML.slice(0, 200) + ' sel ' + window.__game.input.selection.size))
log('  goal before:', goalText.replace(/\s+/g, ' ').slice(0, 160))
check(/Next: the Kiln Age/.test(goalText) && (statusBefore.ready || /build a /.test(goalText) || /you have/.test(goalText)), 'the goal says what is missing (resources in numbers, buildings by name)')
await ev(() => {
    const g = window.__game, w = g.world, hall = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
    w.players[0].res.food = 2000
    let n = 0
    for (const t of ['granary', 'lumber']) {
        for (let r = 6; r < 40 && n < (t === 'granary' ? 1 : 2); r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r]]) {
            if (n >= (t === 'granary' ? 1 : 2)) break
            if (w.canPlace(0, t, hall.tx + dx, hall.tz + dz, 0, true).ok && w.placeBuilding(0, t, hall.tx + dx, hall.tz + dz, 0, true)) n++
        }
    }
})
const ready = await page.waitForFunction(() => document.querySelector('#gc-panel .goal.advance.ready') && document.querySelector('#gc-top .age.ready'), null, {timeout: 15000}).then(() => true, () => false)
check(ready, 'when it can start: a glowing "Advance to the Kiln Age" in the goal panel, and the age at the top glows')
const hinted = await page.waitForFunction(() => [...document.querySelectorAll('#gc-notices .notice')].some(n => /advance to the Kiln Age/i.test(n.textContent)), null, {timeout: 15000}).then(() => true, () => false)
check(hinted, 'a one-time hint says where the Advance is')
await shot('advance')
await page.locator('#gc-panel .goal.advance').tap()
check(await page.waitForFunction(() => window.__game.world.ageStatus(0)?.queued, null, {timeout: 10000}).then(() => true, () => false), 'a tap on it starts the advance')

// ── Saving out: on Android (Chromium) Save to a file downloads it and Load save from file loads it; on iOS (WebKit: no
// share sheet here) Save to a file shows the save code, Copy save code copies it and Paste save code loads it (the
// sandboxed preview's paths: tools/save-out.mjs)
await page.locator('#gc-top .menu').tap()
await page.waitForSelector('#gc-menu [data-go="downloadSave"]', {timeout: 10000})
const {readFileSync, writeFileSync} = await import('node:fs')
let saved
if (which === 'chromium') {
    const [download] = await Promise.all([page.waitForEvent('download', {timeout: 20000}), page.locator('#gc-menu [data-go="downloadSave"]').tap()])
    const file = `/tmp/mobile-${which}-save.json`
    await download.saveAs(file)
    saved = JSON.parse(readFileSync(file, 'utf8'))
    check(saved.kind === 'gablecrown-save' && saved.v === 1 && download.suggestedFilename().endsWith('.json'), `Save to a file downloads ${download.suggestedFilename()} (${(readFileSync(file).length / 1024).toFixed(0)} kB)`)
    check(/Saved as/.test(await page.locator('#gc-menu-status').textContent()), 'and says where it went')
    writeFileSync('/tmp/not-a-save.json', JSON.stringify({hello: 1}))
    await page.locator('#gc-menu [data-go="loadMenu"]').tap()
    let [chooser] = await Promise.all([page.waitForEvent('filechooser', {timeout: 10000}), page.locator('#gc-menu [data-go="loadFile"]').tap()])
    await chooser.setFiles('/tmp/not-a-save.json')
    await page.waitForFunction(() => /not a Gablecrown save/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 10000}).catch(() => {})
    check(/not a Gablecrown save/.test(await page.locator('#gc-menu-status').textContent()), `a wrong file: "${(await page.locator('#gc-menu-status').textContent()).slice(0, 80)}"`)
    ;[chooser] = await Promise.all([page.waitForEvent('filechooser', {timeout: 10000}), page.locator('#gc-menu [data-go="loadFile"]').tap()])
    await chooser.setFiles(file)
} else {
    saved = await ev(() => window.__game.saveData())
    await page.locator('#gc-menu [data-go="downloadSave"]').tap()
    await page.waitForFunction(() => { const b = document.getElementById('gc-savecode'); return b && !b.hidden && b.value.startsWith('GABLECROWN1:') }, null, {timeout: 15000}).catch(() => {})
    check(/Could not save a file/.test(await page.locator('#gc-menu-status').textContent()), `on iOS without a share sheet: the save code, and why ("${(await page.locator('#gc-menu-status').textContent()).slice(0, 70)}…")`)
    await page.locator('#gc-menu [data-go="copySaveCode"]').tap()
    await page.waitForFunction(() => /Copied|would not copy/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 15000}).catch(() => {})
    const code = await ev(() => document.getElementById('gc-savecode').value)
    check(code.startsWith('GABLECROWN1:'), `Copy save code: "${(await page.locator('#gc-menu-status').textContent()).slice(0, 60)}…" (${Math.round(code.length / 1024)} kB)`)
    await page.locator('#gc-menu [data-go="loadMenu"]').tap()
    await page.locator('#gc-menu [data-go="pasteMenu"]').tap()
    await page.locator('#gc-pastecode').fill('{"hello": 1}')
    await page.locator('#gc-menu [data-go="loadCode"]').tap()
    await page.waitForFunction(() => /not a Gablecrown save/.test(document.getElementById('gc-menu-status')?.textContent ?? ''), null, {timeout: 10000}).catch(() => {})
    check(/not a Gablecrown save/.test(await page.locator('#gc-menu-status').textContent()), `a wrong paste: "${(await page.locator('#gc-menu-status').textContent()).slice(0, 80)}"`)
    await page.locator('#gc-pastecode').fill(code)
    await page.locator('#gc-menu [data-go="loadCode"]').tap()
}
await page.waitForFunction(t => window.__game?.ready && window.__game.world.tick >= t && document.getElementById('gc-menu').style.display === 'none', saved.tick, {timeout: 600000, polling: 500})
await ev(() => window.__game.pause(true))
const cur = await ev(() => window.__game.saveData())
const strip = d => { const o = JSON.parse(JSON.stringify(d)); delete o.savedAt; delete o.kind; return o }
// the file run on to where the loaded match is now must be it, and both run on two minutes must be alike
const caught = await ev(([d, s]) => window.__game.runSave(d, s), [saved, (cur.tick - saved.tick) / 600])
check(JSON.stringify(strip(caught)) === JSON.stringify(strip(cur)), `the loaded match is the saved one (${cur.tick - saved.tick} ticks on)`)
const a2 = await ev(() => window.__game.runOn(2)), b2 = await ev(d => window.__game.runSave(d, 2), cur)
check(JSON.stringify(strip(a2)) === JSON.stringify(strip(b2)), 'and plays on exactly as the original (two minutes, every unit and building alike)')
await ev(() => window.__game.pause(false))

log('errors', errors.slice(0, 10))
log(failed ? `FAILED ${failed}` : 'ALL OK')
await browser.close()
process.exit(failed || errors.length ? 1 : 0)
