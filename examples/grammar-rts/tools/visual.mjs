// Gablecrown's visual check: a fixed match (seed, a scripted player so the town grows the same way), fixed camera
// shots, and in each a run of rendered frames read back in the page (each frame after it is drawn, scaled down).
// Flicker is a pixel that changes and comes back (A, B, A) between consecutive frames while the scene stands still
// (the match paused, the camera held); motion goes one way and is not counted. Per shot: the flicker share, where
// it is (a heat map over the frame), the frames side by side; a contact sheet of all shots; the GPU's renderer, fps,
// draw calls and triangles. On the Mac's GPU browser (~/.aibox/host/browser.url) unless LOCAL=1.
// node examples/grammar-rts/tools/visual.mjs [out-dir]   (a static server of the repo root on 9231, reachable from
// the Mac as http://9231.<AIBOX project>.aibox.localhost: BASE overrides)
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const out = process.argv[2] ?? 'tmp/visual'
mkdirSync(out, {recursive: true})
const LOCAL = !!process.env.LOCAL
const base = process.env.BASE ?? (LOCAL ? 'http://127.0.0.1:9231/' : 'http://9231.threepipe.aibox.localhost/')
const query = process.env.Q ?? 'start=1&seed=7&size=128&quality=high'
const FRAMES = Number(process.env.FRAMES ?? 48)
let browser
if (LOCAL) browser = await (await import('playwright')).chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
else {
    const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
    browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
}
const page = await (await browser.newContext({viewport: {width: 1280, height: 800}})).newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message.slice(0, 200)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
const ev = (f, a) => page.evaluate(f, a)
const log = (...a) => console.log(...a)
await page.goto(base + 'examples/grammar-rts/?' + query, {timeout: 120000})
await page.waitForFunction(() => window.__game?.ready, null, {timeout: 600000, polling: 1000})
const renderer = await ev(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) })
log('renderer', renderer)
// the town grown the same way each run: the player played by the computer for a few minutes, then the view catches up
const minutes = Number(process.env.MINUTES ?? 6)
await ev(m => { const g = window.__game; g.autoplay('normal'); g.simulate(m) }, minutes)
await page.waitForFunction(() => window.__game.ready, null, {timeout: 600000, polling: 1000})
await page.waitForTimeout(3000)

/** Frames read back after each render, scaled to w × h (RGBA), while `during` runs */
async function capture(n, w = 320, h = 200) {
    return ev(([count, cw, ch]) => new Promise(resolve => {
        const v = window.__game.game.viewer, src = v.canvas, c = document.createElement('canvas')
        c.width = cw; c.height = ch
        const g = c.getContext('2d', {willReadFrequently: true})
        const frames = []
        const t0 = performance.now()
        const on = () => {
            g.drawImage(src, 0, 0, cw, ch)
            frames.push(Array.from(g.getImageData(0, 0, cw, ch).data))
            if (frames.length >= count) { v.removeEventListener('postFrame', on); resolve({frames, ms: performance.now() - t0}) }
            else v.setDirty()
        }
        v.addEventListener('postFrame', on)
        v.setDirty()
    }), [n, w, h])
}

/** Flicker: per pixel, the frames where it differs from both neighbours the same way back (A, B, A); a heat map */
function flicker(frames, w, h) {
    const N = frames.length, heat = new Float32Array(w * h)
    let flips = 0
    const lum = (f, i) => 0.299 * f[i * 4] + 0.587 * f[i * 4 + 1] + 0.114 * f[i * 4 + 2]
    for (let k = 1; k < N - 1; k++) {
        const a = frames[k - 1], b = frames[k], c = frames[k + 1]
        for (let i = 0; i < w * h; i++) {
            const la = lum(a, i), lb = lum(b, i), lc = lum(c, i)
            if (Math.abs(la - lc) < 6 && Math.abs(lb - la) > 18) { heat[i]++; flips++ }
        }
    }
    return {share: flips / ((N - 2) * w * h), heat}
}

/** A PNG-free picture: the frames and the heat map as a page of canvases, screenshotted (the browser draws it) */
async function sheet(name, rows) {
    // rows: [{label, frames: [rgba...], w, h, heat?}]
    await ev(([list]) => {
        document.body.innerHTML = ''
        document.documentElement.style.cssText = 'overflow:visible;height:auto'
        document.body.style.cssText = 'margin:0;background:#222;color:#eee;font:12px system-ui;overflow:visible;height:auto'
        for (const r of list) {
            const div = document.createElement('div')
            div.style.cssText = 'display:flex;gap:4px;align-items:center;margin:4px'
            div.innerHTML = `<div style="width:150px">${r.label}</div>`
            const put = (data, isHeat) => {
                const c = document.createElement('canvas')
                c.width = r.w; c.height = r.h
                const g = c.getContext('2d'), im = g.createImageData(r.w, r.h)
                if (isHeat) {
                    const max = Math.max(1, ...data)
                    for (let i = 0; i < data.length; i++) { const t = data[i] / max; im.data.set([255 * Math.min(1, t * 3), 255 * Math.max(0, t * 3 - 1) / 2, 0, t > 0 ? 255 : 40], i * 4) }
                } else im.data.set(data)
                g.putImageData(im, 0, 0)
                c.style.width = (r.w * 0.6) + 'px'
                div.appendChild(c)
            }
            for (const f of r.frames) put(f, false)
            if (r.heat) put(r.heat, true)
            document.body.appendChild(div)
        }
    }, [rows])
    await page.screenshot({path: `${out}/${name}`, fullPage: true, type: 'jpeg', quality: 85})
}

// the shots: the town close and far, the hall, a street of houses, the edge of the fog
const shots = await ev(() => {
    const g = window.__game, w = g.world
    const mine = [...w.buildings.values()].filter(b => b.owner === g.game.me)
    const hall = mine.find(b => b.type === 'hall'), houses = mine.filter(b => b.type === 'house')
    const h = houses[0] ?? hall
    return [
        {name: 'hall-close', x: hall.x, z: hall.z, d: 26, yaw: 0.8},
        {name: 'house-close', x: h.x, z: h.z, d: 20, yaw: 2.2},
        {name: 'town-mid', x: hall.x, z: hall.z, d: 58, yaw: 0.8},
        {name: 'town-far', x: hall.x, z: hall.z, d: 120, yaw: 0.8},
        // a rider (the Pathfinder on its horse) close, if there is one
        ...(() => {
            const u = [...w.units.values()].find(x => x.owner === g.game.me && (x.type === 'pathfinder' || x.type === 'outrider'))
            return u ? [{name: 'horse', unit: u.id, x: u.x, z: u.z, d: 14, yaw: 2.6}] : []
        })(),
        // the siege engines and riders by the hall (spawned for the shot: a Gatebreaker, a Stonecaster, an Outrider)
        (() => {
            const me = g.game.me
            w.spawnUnit(me, 'gatebreaker', hall.x + 9, hall.z + 9)
            w.spawnUnit(me, 'stonecaster', hall.x + 14, hall.z + 7)
            w.spawnUnit(me, 'outrider', hall.x + 11, hall.z + 13)
            return {name: 'siege', x: hall.x + 11, z: hall.z + 10, d: 22, yaw: 2.2}
        })(),
        // the river nearest the hall (a bank or a ford in view), if there is one
        ...(() => {
            const m = w.map
            let best = null, bd = Infinity
            for (let i = 0; i < m.w * m.h; i++) {
                if (m.ground[i] !== 4 && m.ground[i] !== 5) continue
                const x = (i % m.w + 0.5) * 2, z = (Math.floor(i / m.w) + 0.5) * 2, d = Math.hypot(x - hall.x, z - hall.z)
                if (d < bd) { bd = d; best = {x, z} }
            }
            return best ? [{name: 'river', x: best.x, z: best.z, d: 34, yaw: 1.4}] : []
        })(),
    ]
})
const results = []
for (const s of shots) {
    // (the river seen as in sight: its colours, not the fog's memory of them)
    // (a unit's shot follows it: held still while it is taken)
    await ev(sh => { const g = window.__game; if (sh.unit) { g.pause(true); const u = g.world.units.get(sh.unit); if (u) { sh.x = u.x; sh.z = u.z } } g.reveal(sh.name === 'river'); g.camera(sh.x, sh.z, sh.d, sh.yaw) }, s)
    await page.waitForTimeout(2500)
    // still: the match paused, the camera held (anything that changes and comes back is flicker)
    await ev(() => window.__game.pause(true))
    await page.waitForTimeout(800)
    const still = await capture(FRAMES)
    const fs = flicker(still.frames, 320, 200)
    // playing: the match running (the units move; houses must not flicker)
    await ev(() => window.__game.pause(false))
    const live = await capture(FRAMES)
    const fl = flicker(live.frames, 320, 200)
    const perf = await ev(() => window.__game.perf())
    results.push({shot: s.name, stillFlicker: +(fs.share * 100).toFixed(3), liveFlicker: +(fl.share * 100).toFixed(3), fps: perf.fps, drawCalls: perf.drawCalls, triangles: perf.triangles, msPerFrame: +(live.ms / FRAMES).toFixed(1)})
    log(JSON.stringify(results[results.length - 1]))
    s.rows = [
        {label: `${s.name} still ${(fs.share * 100).toFixed(2)}%`, frames: [still.frames[0], still.frames[Math.floor(FRAMES / 2)], still.frames[FRAMES - 1]], w: 320, h: 200, heat: Array.from(fs.heat)},
        {label: `${s.name} live ${(fl.share * 100).toFixed(2)}%`, frames: [live.frames[0], live.frames[Math.floor(FRAMES / 2)], live.frames[FRAMES - 1]], w: 320, h: 200, heat: Array.from(fl.heat)},
    ]
    // full-size screenshot of the shot
    await page.screenshot({path: `${out}/${s.name}.jpg`, type: 'jpeg', quality: 85})
}
// growing: the town played fast (rebuilds as houses rise and the ages turn: a swap that shows nothing for a frame,
// or the old and the new at once, is flicker), in bursts of frames; the worst frames kept
await ev(s => { const g = window.__game; g.camera(s.x, s.z, 46, 0.8); g.speed(4) }, shots[2])
await page.waitForTimeout(1500)
const growth = {bursts: [], worst: []}
for (let b = 0; b < Number(process.env.BURSTS ?? 6); b++) {
    const builds0 = await ev(() => window.__game.perf().pools.builds)
    const cap = await capture(FRAMES)
    const builds1 = await ev(() => window.__game.perf().pools.builds)
    // per frame: the A, B, A share
    const per = []
    for (let k = 1; k < cap.frames.length - 1; k++) per.push({k, share: flicker([cap.frames[k - 1], cap.frames[k], cap.frames[k + 1]], 320, 200).share})
    const top = per.reduce((a, x) => x.share > a.share ? x : a, {k: 0, share: 0})
    // a pop: the largest share of the frame that changed at once between two frames (a building vanishing to rise
    // again, a swap; moving units change little of it)
    let pop = {k: 0, share: 0}
    for (let k = 1; k < cap.frames.length; k++) {
        const a = cap.frames[k - 1], c = cap.frames[k]
        let n = 0
        for (let i = 0; i < 320 * 200; i++) if (Math.abs((a[i * 4] + a[i * 4 + 1] + a[i * 4 + 2]) - (c[i * 4] + c[i * 4 + 1] + c[i * 4 + 2])) > 90) n++
        if (n / 64000 > pop.share) pop = {k, share: n / 64000}
    }
    growth.bursts.push({burst: b, rebuilds: builds1 - builds0, maxFrameFlicker: +(top.share * 100).toFixed(3), meanFlicker: +(per.reduce((a, x) => a + x.share, 0) / per.length * 100).toFixed(4), maxPop: +(pop.share * 100).toFixed(2)})
    if (pop.share > 0.004) growth.worst.push({label: `burst ${b} pop at ${pop.k}: ${(pop.share * 100).toFixed(2)}%`, frames: [cap.frames[Math.max(0, pop.k - 2)], cap.frames[pop.k - 1], cap.frames[pop.k]], w: 320, h: 200})
    log(JSON.stringify(growth.bursts[b]))
    if (top.share > 0.001) growth.worst.push({label: `burst ${b} frame ${top.k}: ${(top.share * 100).toFixed(2)}% (${builds1 - builds0} rebuilds)`, frames: [cap.frames[top.k - 1], cap.frames[top.k], cap.frames[top.k + 1]], w: 320, h: 200, heat: Array.from(flicker([cap.frames[top.k - 1], cap.frames[top.k], cap.frames[top.k + 1]], 320, 200).heat)})
    await page.waitForTimeout(1500)
}
await ev(() => window.__game.speed(1))
const changed = await ev(() => window.__game.game.buildings.changed)
log('rebuilds by the param that changed', JSON.stringify(changed))
if (growth.worst.length) await sheet('growth-worst.jpg', growth.worst.sort((a, b) => parseFloat(b.label.split(': ')[1]) - parseFloat(a.label.split(': ')[1])).slice(0, 6))
results.push({growth: growth.bursts, changed})
writeFileSync(`${out}/results.json`, JSON.stringify({renderer, query, minutes, results, errors}, null, 1))
await sheet('contact-sheet.jpg', shots.flatMap(s => s.rows))
log('errors', JSON.stringify(errors.slice(0, 5)))
await page.goto('about:blank')
await browser.close()
