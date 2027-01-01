// What a picture of Everytown costs, and how it looks: the same views of the same land in one version or another, on the Mac's GPU
// browser (~/.aibox/host/browser.url). SCALE.md has what came out.
// node examples/grammar-rts/tools/scale.mjs <table|times|shots|edits> [--at <address of items/index.html, or a released x.y.z>,<another>]
//   [--land <id> --seed <n>] [--homes <n>] [--views near,half,all] [--size 1920x876 --dpr 2] [--touch] [--hour 11 --season 1.6]
//   [--out <folder>] [--name <for its files>] [--secs 4] [--sharp 1|auto] [--picture 0|1|2|auto] [--kinds 40] [--json] [--why 30]
//   table  one picture's draw calls, instances and triangles, by pass and by kind of thing
//   times  milliseconds a frame while the view turns a little, all versions taking turns
//   shots  a picture of each view
//   edits  the slowest frames after something was put down, painted, pulled, dug, taken back
//          (--why 30: what was going on for so many milliseconds or longer without a break)
// The worktree is served at a port of one's own: --at http://9243.threepipe.aibox.localhost/examples/grammar-rts/items/index.html
/* eslint-disable no-shadow */
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] === undefined || process.argv[i + 1].startsWith('--') ? true : process.argv[i + 1] }
const what = process.argv[2] ?? 'table', at = String(arg('at', 'http://9243.threepipe.aibox.localhost/examples/grammar-rts/items/index.html')).split(','), views = String(arg('views', 'near,half,all')).split(','), [w, h] = String(arg('size', '1920x876')).split('x').map(Number)
const homes = Number(arg('homes', 0)), land = arg('land', ''), seed = Number(arg('seed', 0)), out = arg('out', '/tmp/play/everytown-scale'), hour = arg('hour', ''), season = arg('season', ''), extra = arg('query', '')
mkdirSync(out, {recursive: true})
const {chromium} = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const short = a => /^\d/.test(a) ? a : 'here'

/** the page, in the sandbox, on that land, with so many homes, all of it made */
async function open(a) {
    const context = await browser.newContext({viewport: {width: w, height: h}, deviceScaleFactor: Number(arg('dpr', 2)), ...arg('touch', false) ? {hasTouch: true, isMobile: true} : {}}), page = await context.newPage(), wrong = []
    await context.route('**/saves/put', r => r.abort())
    page.on('pageerror', e => wrong.push(e.message.slice(0, 200)))
    page.on('console', m => { if (m.text().startsWith('waits')) console.log(m.text()); if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) wrong.push(m.text().slice(0, 200)) })
    const url = /^\d/.test(a) ? `https://files.threepipe.org/p/gablecrown/v/${a}/items/index.html` : a
    await page.goto(`${url}?play=1&sandbox${arg('picture', '0') === 'auto' ? '' : '&picture=' + arg('picture', '0')}${extra ? '&' + extra : ''}`, {timeout: 60000})
    await page.waitForFunction(() => window.__items?.sandbox?.on, null, {timeout: 60000, polling: 250})
    const card = await page.evaluate(() => { const gl = window.__items.viewer.renderManager.webglRenderer.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER) })
    if (/swiftshader|llvmpipe/i.test(card)) throw new Error('not the graphics card: ' + card)
    if (land) await page.evaluate(async([l, s]) => { const i = window.__items; if (i.sandbox._d.lands.now().land !== l || s) await i.sandbox._d.lands.go(l, s || undefined) }, [land, seed])
    // (as sharp as it can be, all the time: the versions are to draw the same)
    await page.evaluate(([at_]) => { const i = window.__items; if (at_[3]) return; i.pace.moved = () => {}; i.pace._set(at_[2] ? Number(at_[2]) : i.pace._most()); if (at_[0] || at_[1]) { const d = i.sandbox._d.time, [a, b] = d.get(); d.set(at_[0] === '' ? a : Number(at_[0]), at_[1] === '' ? b : Number(at_[1])) } }, [[hour, season, arg('sharp', ''), arg('sharp', '') === 'auto']])
    if (homes) { const r = await page.evaluate(town, homes); console.log(short(a), 'put down', JSON.stringify(r)) }
    // (everything there is has been made)
    await settled(page)
    return {page, context, wrong, card, a}
}
/** so many homes, along lanes about a few middles, each of its own numbers: the same ones every time */
function town(many) {
    const i = window.__items, e = i.sandbox._edit, t = i.table, all = i.game.play.state.houses, half = i.field.land.like.size / 2
    let n = 7
    const rnd = () => (n = n * 16807 % 2147483647) / 2147483647, any = id => { const q = t.get(id).settings.seed; return q.min + Math.floor(rnd() * (q.max - q.min + 1)) }, mid = all.find(h => h.type === 'hall') ?? {x: 0, z: 0}, ids = []
    e.begin()
    // (rows of plots back to back, a lane between each two, farther and farther out)
    const places = []
    for (let x = -half + 12; x < half - 12; x += 14) for (let z = -half + 12, k = 0; z < half - 12; z += k++ % 2 ? 24 : 18) places.push([x, z, k % 2 ? 2 : 0])
    places.sort((p, q) => Math.hypot(p[0] - mid.x, p[1] - mid.z) - Math.hypot(q[0] - mid.x, q[1] - mid.z))
    for (const [x, z, rot] of places) {
        if (ids.length >= many) break
        const look = {Home: 1, seed: any('cottage-plot'), 'h.seed': any('cottage')}
        const r = e.build('house', x, z, rot, 0, 1 + Math.floor(rnd() * 1e6), {look, size: [6, 8]})
        if (typeof r === 'number') ids.push(r)
    }
    e.end()
    e.refresh()
    window.__put = ids
    return {homes: ids.length, far: ids.length ? Math.round(Math.max(...ids.map(k => all.find(h => h.id === k) ?? i.game.play.state.houses.find(h => h.id === k)).filter(Boolean).map(h => Math.hypot(h.x - mid.x, h.z - mid.z)))) : 0}
}
async function settled(page, most = 240000) {
    await page.evaluate(async most => {
        const {game, viewer} = window.__items, b = game.town, until = performance.now() + most, wait = ms => new Promise(r => setTimeout(r, ms))
        let good = 0
        let told = performance.now()
        while (good < 8 && performance.now() < until) { viewer.setDirty(); if (performance.now() - told > 15000) { told = performance.now(); const m = window.__items.field.many; console.info('waits', JSON.stringify({busy: b._busy, holds: m?.holds, lays: m?.waits, first: [...game._first_?._all.values() ?? []].filter(r => r.sign && !r.hidden.length).length, models: [...game.play.state.houses].filter(h => h.looks && !b.has(h)).length})) } const all = [...game.play.state.houses, ...game.play.state.theirs].filter(h => h.looks), made = all.every(h => b.has(h)); good = made && !b._busy && (b._dues ? !b._dues.size && !b._afar.waits && !b._making : !window.__items.field.many.waits && ![...window.__items.game._first_._all.values()].some(r => r.sign && !r.hidden.length)) ? good + 1 : 0; await wait(150) }
    }, most)
    await page.waitForTimeout(600)
}
/** how far off, how steep and where, for each view: near the hall, half way out, all of the land */
const go = (page, v) => page.evaluate(v => {
    const i = window.__items, {controls: c, field} = i, size = field.land.like.size, hall = i.game.play.state.houses.find(h => h.type === 'hall') ?? {x: 0, z: 0}, rad = Math.PI / 180
    c.maxDist = Math.max(c.maxDist, size * 1.65)
    const all = {street: {x: hall.x, z: hall.z + 14, dist: 34, pitch: 24 * rad}, near: {x: hall.x + 1.5, z: hall.z - 11, dist: 78, pitch: 38 * rad}, half: {x: hall.x, z: hall.z, dist: Math.sqrt(78 * size * 1.65), pitch: 38 * rad}, all: {x: 0, z: 0, dist: size * 1.65, pitch: 42 * rad}, low: {x: hall.x, z: hall.z, dist: size * 0.5, pitch: 18 * rad}}
    const to = v in all ? all[v] : (([x, z, dist, pitch, yaw = 34.4]) => ({x: hall.x + x, z: hall.z + z, dist, pitch: pitch * rad, yaw: yaw * rad}))(v.split('/').map(Number))
    c.flyTo({yaw: 34.4 * rad, ...to}, true)
    i.viewer.setDirty()
}, v)

/** one whole picture, all its shadows too, each draw with its pass and what it is */
const count = page => page.evaluate(() => new Promise(done => {
    const {viewer} = window.__items, r = viewer.renderManager.webglRenderer, {info} = r, own = r.renderBufferDirect, all = new Map()
    let on = false
    const sum = {draws: 0, instances: 0, triangles: 0}, shadows = new Set()
    viewer.scene.traverse(o => { if (o.isLight && o.shadow?.map) shadows.add(o.shadow.map) })
    const kind = o => {
        if (o.userData?.costs) return o.userData.costs
        const names = []
        for (let p = o; p && p !== viewer.scene; p = p.parent) if (p.name) names.push(p.name)
        const s = names.reverse().filter(n => !/^(Scene|RootScene|Model ?Root|modelRoot|Game)$/i.test(n)), first = s[0] ?? o.type ?? '?'
        return (s[0] === 'Buildings' ? 'Buildings/' + (s[1] ?? '').replace(/^(Building|Homes) .*?(near|light|far|off|paper|lot).*$/, '$1 $2').replace(/^(Homes) (far|off).*/, '$1 $2') : s[0] === 'Woods' ? (s[1] ?? 'Woods').replace(/^(Far woods|Woods) (\w+)\..*$/, '$1 $2') : first + (s[1] && s[1] !== first ? '/' + s[1].replace(/[\d.,-]+/g, '#') : '')).slice(0, 48)
    }
    r.renderBufferDirect = function(camera, scene, geometry, material, object, group) {
        const a = info.render.calls, b = info.render.triangles, t = r.getRenderTarget()
        own.call(this, camera, scene, geometry, material, object, group)
        if (!on) return
        const n = info.render.calls - a, tri = info.render.triangles - b
        const named = t ? shadows.has(t) ? 'shadow' : t.name || t.texture?.name || t.texture?.[0]?.name || t.textures?.map(q => q.name).join('+') || `${t.width}x${t.height}` : 'screen', full = !object.isMesh || object.geometry?.attributes.position?.count <= 4 && !object.castShadow && !object.receiveShadow && !object.parent
        const pass = shadows.has(t) ? 'shadow' : full ? 'post' : (material.isGBufferMaterial || /gbuffer|normaldepth/i.test(material.type + material.name + material.constructor.name) ? 'depth+normal' : 'main') + (shadows.has(t) ? '' : ' > ' + named), key = pass + '|' + (full ? 'full screen' : kind(object))
        let e = all.get(key)
        if (!e) all.set(key, e = {draws: 0, instances: 0, triangles: 0})
        const inst = object.isInstancedMesh ? object.count : object.isBatchedMesh ? object._multiDrawCount : 1
        for (const q of [e, sum]) { q.draws += n; q.instances += inst; q.triangles += tri }
    }
    const pre = () => { if (on) return; on = true; viewer.renderManager.resetShadows(); viewer.setDirty() }, post = () => { if (!on) return; viewer.removeEventListener('preFrame', pre); viewer.removeEventListener('postFrame', post); r.renderBufferDirect = own; let objects = 0, meshes = 0; viewer.scene.traverse(o => { objects++; if (o.isMesh) meshes++ }); done({sum, rows: [...all].map(([k, v]) => [...k.split('|'), v]), objects, meshes}) }
    viewer.addEventListener('preFrame', pre)
    viewer.addEventListener('postFrame', post)
    viewer.setDirty()
}))
const pad = (s, n) => String(s).padStart(n), k = n => n >= 1e6 ? (n / 1e6).toFixed(2) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(Math.round(n))
function table(r, most) {
    const pass = new Map()
    for (const [p, , v] of r.rows) { const e = pass.get(p) ?? {draws: 0, instances: 0, triangles: 0}; for (const q of Object.keys(e)) e[q] += v[q]; pass.set(p, e) }
    const line = (a, v) => console.log(a.padEnd(64), pad(v.draws, 6), pad(k(v.instances), 8), pad(k(v.triangles), 8))
    console.log(''.padEnd(64), ' draws  things  triang.')
    for (const [p, v] of [...pass].sort((a, b) => b[1].draws - a[1].draws)) { line('## ' + p, v); for (const [, n, e] of r.rows.filter(q => q[0] === p).sort((a, b) => b[2].draws - a[2].draws || b[2].triangles - a[2].triangles).slice(0, most)) line('   ' + n, e) }
    line('ALL', r.sum)
    console.log(`in the scene: ${r.objects} objects, ${r.meshes} meshes`)
}
/** of what is drawn at once (field/many.ts): the triangles of each layer, what a thing has for itself and what stands in many places, from near to far */
async function store(page) {
    const r = await page.evaluate(async() => {
        const {viewer, field: {many}} = window.__items, of = new Map(), sum = {}
        if (!many?.stir && !many?.layers) return null
        for (const l of many.layers) for (const b of l.bunches.values()) for (const q of b.kinds) of.set(q, l.name + (q.make ? ', its own' : ''))
        many.counts = new Map()
        many.stir()
        viewer.setDirty()
        await new Promise(done => { const f = () => { viewer.removeEventListener('postFrame', f); done() }; viewer.addEventListener('postFrame', f) })
        for (const [q, c] of many.counts) { const s = sum[of.get(q) ?? '?'] ??= [0, 0, 0, 0, 0]; c.forEach((v, j) => { s[j] += v }) }
        many.counts = null
        return sum
    })
    if (r) for (const [n, c] of Object.entries(r).sort((a, b) => b[1].reduce((x, y) => x + y) - a[1].reduce((x, y) => x + y))) console.log('   store: ' + n.padEnd(40), c.map(v => pad(k(v), 8)).join(''))
}
/** how long each frame took while the view goes round a little, for so many seconds */
const frames = (page, secs) => page.evaluate(secs => new Promise(done => {
    const {viewer, controls: c} = window.__items, all = [], from = performance.now(), yaw = c.goal.yaw, cpu = []
    let last = 0, t0 = 0
    const pre = () => { t0 = performance.now() }, post = () => { cpu.push(performance.now() - t0) }
    viewer.addEventListener('preFrame', pre); viewer.addEventListener('postFrame', post)
    const f = now => { if (last) all.push(now - last); last = now; const t = (performance.now() - from) / 1000; c.flyTo({yaw: yaw + 0.12 * Math.sin(t * 1.2)}, true); viewer.renderManager.resetShadows(); viewer.setDirty(); if (t < secs) requestAnimationFrame(f); else { viewer.removeEventListener('preFrame', pre); viewer.removeEventListener('postFrame', post); c.flyTo({yaw}, true); const s = all.slice(5).sort((a, b) => a - b), q = p => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1), m = cpu.slice(5).sort((a, b) => a - b); done({half: q(0.5), p95: q(0.95), worst: q(1), mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1), cpu: +m[m.length >> 1].toFixed(1), frames: s.length, sharp: +viewer.renderManager.renderScale.toFixed(2)}) } }
    requestAnimationFrame(f)
}), secs)

/** how long a picture takes from first to last, processor and graphics card together, with no screen to wait for: each is read back before the next */
const whole = (page, many) => page.evaluate(many => {
    const {viewer, controls: c} = window.__items, r = viewer.renderManager.webglRenderer, gl = r.getContext(), dot = new Uint8Array(4), yaw = c.goal.yaw, all = []
    for (let k = 0; k < many; k++) {
        const t = performance.now()
        c.flyTo({yaw: yaw + 0.1 * Math.sin(k * 0.3)}, true)
        viewer.renderManager.resetShadows()
        viewer.setDirty()
        viewer._animationLoop({time: t, deltaTime: 16.7})
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot)
        r.resetState()
        all.push(performance.now() - t)
    }
    c.flyTo({yaw}, true)
    const s = all.slice(6).sort((a, b) => a - b)
    return +s[s.length >> 1].toFixed(1)
}, many)
/** each thing one does by hand, and the frames from its start till it has come to rest: with the mouse, as a player does */
async function edits({page}) {
    const ev = (f, a) => page.evaluate(f, a), dot = (x, z, up = 0) => ev(([x, z, up]) => window.__items.face._around.dot(x, up, z), [x, z, up])
    await ev(() => { const s = window.__f = {on: false, all: [], work: []}; let last = 0, t0 = 0; const f = now => { if (s.on && last) s.all.push(now - last); last = now; requestAnimationFrame(f) }; requestAnimationFrame(f); const v = window.__items.viewer; v.addEventListener('preFrame', () => { t0 = performance.now() }); v.addEventListener('postFrame', () => { if (s.on) s.work.push(performance.now() - t0) }); const r = v.renderManager.webglRenderer, own = r.renderBufferDirect; let had = r.info.programs.length; r.renderBufferDirect = function(a, b, c, m, o, g) { const t = performance.now(); own.call(this, a, b, c, m, o, g); if (r.info.programs.length > had) { had = r.info.programs.length; if (s.on) s.made.push(`${m.name || m.type} on ${o.name || o.type} ${Math.round(performance.now() - t)} ms`) } } })
    const why = Number(arg('why', 0)), cdp = why ? await page.context().newCDPSession(page) : null
    if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {interval: 500}) }
    /** the longest stretches in which the page did not rest, and where in the code it was */
    const told = ({nodes, samples, timeDeltas}) => {
        const by = new Map(nodes.map(q => [q.id, q])), up = new Map(nodes.flatMap(q => (q.children ?? []).map(c => [c, q.id]))), rests = new Set(nodes.filter(q => /^\((idle|program)\)$/.test(q.callFrame.functionName)).map(q => q.id)), runs = []
        let run = null
        samples.forEach((id, k) => { const ms = (timeDeltas[k] ?? 0) / 1000; if (rests.has(id)) { if (run && (run.gap += ms) > 1.5) run = null; return } if (!run) runs.push(run = {ms: 0, gap: 0, all: new Map()}); run.gap = 0; run.ms += ms; const seen = new Set(); for (let q = id; q !== undefined; q = up.get(q)) { const f = by.get(q).callFrame, n = `${f.functionName || '(nameless)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; if (!seen.has(n)) { seen.add(n); run.all.set(n, (run.all.get(n) ?? 0) + ms) } } })
        for (const r of runs.filter(q => q.ms > why).sort((a, b) => b.ms - a.ms).slice(0, 3)) console.log(`   ${r.ms.toFixed(0)} ms: ` + [...r.all].filter(([n, ms]) => ms > r.ms * 0.16 && !/^\(root\)/.test(n)).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([n, ms]) => `${n} ${ms.toFixed(0)}`).join(' < '))
    }
    const during = async(name, what, rest = 900) => {
        if (cdp) await cdp.send('Profiler.start')
        await ev(() => { Object.assign(window.__f, {on: true, all: [], work: [], made: []}) })
        const said = await what()
        await page.waitForTimeout(rest)
        const r = await ev(() => { const s = window.__f, q = (l, p) => { const o = [...l].sort((a, b) => a - b); return o.length ? +o[Math.min(o.length - 1, Math.floor(o.length * p))].toFixed(1) : 0 }; s.on = false; return {half: q(s.all, 0.5), p95: q(s.all, 0.95), worst: q(s.all, 1), slow: s.all.filter(v => v > 25).length, n: s.all.length, work: q(s.work, 0.5), most: q(s.work, 1), made: s.made} })
        const profile = cdp && (await cdp.send('Profiler.stop')).profile
        console.log(name.padEnd(26), `${r.half} ms, 95 % ${r.p95}, slowest ${r.worst}, ${r.slow} of ${r.n} over 25; processor ${r.work}, at most ${r.most}`, said ?? '', r.made.length ? 'new shaders: ' + r.made.join(', ') : '')
        if (profile) told(profile)
    }
    const hall = await ev(() => { const h = window.__items.game.play.state.houses.find(q => q.type === 'hall'); return {x: h.x, z: h.z} })
    const free = await ev(({x, z}) => { const e = window.__items.sandbox._edit, {ways} = window.__items.game.play, dry = (a, b) => { for (let i = -24; i <= 24; i += 4) for (let j = -18; j <= 18; j += 4) if (ways(a + i, b + j)) return false; return true }; for (let r = 30; r < 200; r += 4) for (let a = 0; a < 6.28; a += 0.3) { const p = [x + Math.cos(a) * r, z + Math.sin(a) * r]; if (!e.fit('house', ...p, 0, 0, undefined, false, [14, 12]).no && dry(...p)) return p } return null }, hall)
    await ev(([x, z]) => window.__items.controls.flyTo({x, z, dist: 62, pitch: 0.6}, true), free)
    await settled(page, 20000)
    const mid = await dot(...free), click = async([x, y]) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up() }, drag = async([x, y], dx, dy, n = 30, wait = 16) => { await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= n; k++) { await page.mouse.move(x + dx * k / n, y + dy * k / n); await page.waitForTimeout(wait) } await page.mouse.up() }
    await during('nothing done', async() => {}, 1500)
    await page.locator('.s-tile[aria-label=Cottage]').first().click()
    await page.mouse.move(...mid)
    await page.waitForFunction(() => window.__items.game.town._held.root.children.length > 1, null, {timeout: 20000})
    await page.waitForTimeout(700)
    await during('home carried about', async() => { for (let k = 0; k < 40; k++) { await page.mouse.move(mid[0] + 60 * Math.sin(k / 6), mid[1]); await page.waitForTimeout(16) } await page.mouse.move(...mid) }, 200)
    const many = async() => ev(() => window.__items.game.play.state.houses.length), before = await many()
    await during('home put down', async() => click(mid), 2200)
    if (await many() !== before + 1) console.log('(it was not put down)')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(900)
    await settled(page, 20000)
    const home = await ev(() => { const l = window.__items.game.play.state.houses.filter(h => h.looks?.Home), h = l[l.length - 1]; return h && {id: h.id, x: h.x, z: h.z} })
    await during('home picked', async() => click(await dot(home.x, home.z, 3)), 1800)
    if (arg('pictures', false)) await page.screenshot({path: `${out}/edits-picked.jpg`, type: 'jpeg', quality: 80})
    const grip = page.locator('[data-grip="cottage-plot.wide"]').last(), q = await grip.boundingBox({timeout: 5000}).catch(() => null)
    if (q) {
        const way = await ev(() => window.__items.sandbox._grips._grips.find(g => g.spec.key === 'wide').dir), from = [q.x + q.width / 2, q.y + q.height / 2]
        await during('home pulled wider', async() => drag(from, way[0] * 90, way[1] * 90, 60), 100)
        await during('... and let go', async() => {}, 2500)
    } else console.log('no grip to pull')
    await page.keyboard.press('Escape')
    await during('undone', async() => { await ev(() => window.__items.sandbox._undo()) }, 1500)
    const spot = await dot(free[0] + 16, free[1] + 8)
    await during('path painted', async() => { await ev(() => { window.__items.sandbox._tool = 'path' }); await drag(spot, -160, 40, 40) }, 1200)
    await during('path undone', async() => { await ev(() => { window.__items.sandbox._tool = null; window.__items.sandbox._undo() }) }, 1500)
    await during('dug', async() => { await ev(() => { const s = window.__items.sandbox; s._tab = 'ground'; s._shapes('lower') }); await drag(spot, -120, 30, 60) }, 1500)
    await during('dug, undone', async() => { await ev(() => { const s = window.__items.sandbox; s._shaper.stop(); s._undo() }) }, 1500)
    await during('trees painted', async() => { await ev(() => { const s = window.__items.sandbox; s._tab = 'nature'; s._adds = {grows: 'tree', looks: s._d.game.nature.species().slice(0, 2)} }); await drag(spot, -150, 30, 50) }, 2500)
    await page.keyboard.press('Escape')
    await during('trees undone', async() => { await ev(() => window.__items.sandbox._undo()) }, 1500)
    await during('zoomed all the way out', async() => { for (let k = 0; k < 40; k++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(30) } }, 1200)
    await during('and in again', async() => { for (let k = 0; k < 40; k++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(30) } }, 1500)
}
/** only one of the pages draws */
const alone = async(pages, p) => { for (const q of pages) await q.page.evaluate(on => { window.__items.viewer.renderEnabled = on }, q === p); await p.page.bringToFront(); await p.page.waitForTimeout(250) }

export {open, go, count, settled, browser, frames, whole, out, arg, short}
if (process.argv[1]?.endsWith('scale.mjs')) try {
    const pages = []
    for (const a of at) { const p = await open(a); pages.push(p); if (pages.length === 1) console.log(p.card) }
    const name = arg('name', land || 'first')
    if (what === 'edits') for (const p of pages) { console.log(`==== ${short(p.a)}${homes ? `, ${homes} homes` : ''}`); await alone(pages, p); await edits(p) } else for (const v of views) {
        if (what === 'times') {
            const got = pages.map(() => [])
            for (const p of pages) { await go(p.page, v); await settled(p.page, 30000) }
            for (let n = 0; n < Number(arg('turns', 3)); n++) for (const [i, p] of pages.entries()) { await alone(pages, p); const f = await frames(p.page, Number(arg('secs', 3))); f.whole = await whole(p.page, 40); got[i].push(f) }
            for (const q of pages) await q.page.evaluate(() => { window.__items.viewer.renderEnabled = true })
            for (const [i, p] of pages.entries()) console.log(v.padEnd(7), short(p.a).padEnd(8), got[i].map(g => `${g.half} ms (95 % ${g.p95}, worst ${g.worst}, mean ${g.mean}, processor ${g.cpu}), drawn in ${g.whole}`).join(' | '), 'sharp', got[i][0].sharp)
        } else for (const p of pages) {
            await go(p.page, v)
            await settled(p.page, 30000)
            if (what === 'table') { const r = await count(p.page); console.log(`\n==== ${short(p.a)}: ${v}${homes ? `, ${homes} homes` : ''}`); if (arg('json', false)) writeFileSync(`${out}/${name}-${short(p.a)}-${v}.json`, JSON.stringify(r)); table(r, Number(arg('kinds', 40))); await store(p.page) }
            if (what === 'shots' || arg('pictures', false)) { await p.page.evaluate(() => document.body.classList.add('clean')); await p.page.waitForTimeout(700); await p.page.screenshot({path: `${out}/${name}-${short(p.a)}-${v.replace(/\//g, '_')}.jpg`, type: 'jpeg', quality: 86}) }
        }
    }
    for (const p of pages) if (p.wrong.length) console.log(short(p.a), 'WRONG', [...new Set(p.wrong)].slice(0, 6))
} finally { await browser.close() }
