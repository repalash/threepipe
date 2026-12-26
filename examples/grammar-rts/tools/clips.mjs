// Short clips of play on the Mac's GPU browser (frames taken as fast as screenshots go, then an mp4 by ffmpeg here):
// the camera panning and turning over the town, a house rising, a fight at the hall, the age turning (the town
// rebuilding itself). node examples/grammar-rts/tools/clips.mjs [out-dir]   (a static server of the repo root on 9231)
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, rmSync} from 'node:fs'
import {createRequire} from 'node:module'

const out = process.argv[2] ?? 'tmp/clips'
mkdirSync(out, {recursive: true})
const base = process.env.BASE ?? 'http://9231.threepipe.aibox.localhost/'
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const page = await (await browser.newContext({viewport: {width: 1280, height: 720}})).newPage()
const ev = (f, a) => page.evaluate(f, a)
await page.goto(base + 'examples/grammar-rts/?start=1&seed=7&size=128&quality=high', {timeout: 120000})
await page.waitForFunction(() => window.__game?.ready, null, {timeout: 600000, polling: 1000})
await ev(() => { const g = window.__game; g.autoplay('normal'); g.simulate(5) })
await page.waitForFunction(() => window.__game.ready, null, {timeout: 600000, polling: 1000})
await page.waitForTimeout(3000)

/** Frames while `step(i)` runs before each: n frames, then an mp4 at `fps` */
async function clip(name, n, step, fps = 12) {
    const dir = `${out}/${name}`
    rmSync(dir, {recursive: true, force: true})
    mkdirSync(dir, {recursive: true})
    const t0 = Date.now()
    for (let i = 0; i < n; i++) {
        await step(i)
        await page.screenshot({path: `${dir}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 80})
    }
    const real = (Date.now() - t0) / n
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${dir}/%03d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=1280:-2', `${out}/${name}.mp4`])
    console.log(name, n, 'frames', Math.round(real), 'ms a frame', JSON.stringify(await ev(() => { const p = window.__game.perf(); return {fps: p.fps, drawCalls: p.drawCalls, triangles: p.triangles} })))
}
const hall = await ev(() => { const g = window.__game, h = [...g.world.buildings.values()].find(b => b.owner === g.game.me && b.type === 'hall'); return {x: h.x, z: h.z} })
// the camera over the town: a slow pan and a turn
await clip('camera', 48, async i => { await ev(([h, k]) => { const g = window.__game; g.camera(h.x + Math.sin(k / 48 * Math.PI * 2) * 18, h.z + Math.cos(k / 48 * Math.PI * 2) * 12, 50 - k * 0.4, 0.8 + k * 0.03) }, [hall, i]); await page.waitForTimeout(60) })
// a house rising: placed with the Folk sent, followed at 4x
await ev(() => {
    const g = window.__game, w = g.world, me = g.game.me
    w.players[me].res.wood += 500
    for (let r = 6; r < 30; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
        const hb = [...w.buildings.values()].find(b => b.owner === me && b.type === 'hall')
        const tx = hb.tx + dx, tz = hb.tz + dz
        if (w.canPlace(me, 'house', tx, tz).ok) {
            const folk = [...w.units.values()].filter(u => u.owner === me && u.type === 'folk').slice(0, 4).map(u => u.id)
            w.command({c: 'build', p: me, ids: folk, type: 'house', tx, tz, rot: 0})
            g.camera((tx + 1.5) * 2, (tz + 1.5) * 2, 28, 2.2)
            window.__clipHouse = [tx, tz]
            return
        }
    }
})
await ev(() => window.__game.speed(4))
await clip('house-rising', 60, async () => { await page.waitForTimeout(250) })
await ev(() => window.__game.speed(1))
// a fight at the hall: raiders sent in
await ev(h => {
    const g = window.__game, w = g.world, me = g.game.me
    const enemy = w.players.findIndex((p, i) => i !== me && !p.neutral)
    const foes = [...w.units.values()].filter(u => u.owner === enemy && u.type !== 'folk').map(u => u.id)
    w.command({c: 'move', p: enemy, ids: foes, x: h.x + 6, z: h.z + 6, attackMove: true})
    g.camera(h.x, h.z, 36, 0.6)
}, hall)
await clip('combat', 48, async () => { await page.waitForTimeout(200) })
await page.goto('about:blank')
await browser.close()
