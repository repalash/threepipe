// The film of one home, half a minute. A single room on an island just out of the sea; by its handles it grows into a farm, and the
// land grows to hold it; the same farm, the same picture, on every land; and it folds back into the one room, at dusk, its window lit.
// Times are in beats of half a second at 120 a minute; the film goes by its music (123: `SWING`). `pace`: steps of the world a frame.
(() => {
    const {film} = window, {camera, hand, curve, soft, mix, clamp} = film, I = () => window.__items, S = () => I().sandbox
    const SWING = 120 / 123, LONG = 30, pace = [[0, 3], [3.5, 2], [13, 1], [21, 2], [24.4, 1]], Q = Math.PI / 2
    const at = (list, t) => { let v = list[0][1]; for (const [s, o] of list) if (t >= s - 1e-6) v = o; return v }
    /** the one room, and the farm; which grip is pulled when (`by`: what the hand says it is at) */
    const ROOM = {wide: 9, deep: 9, 'h.width': 4.4, 'h.depth': 4.3, 'h.height': 2.2, 'h.rise': 2.6, 'h.floors': 1}, FARM = {wide: 46, deep: 38, 'h.width': 13, 'h.depth': 7, 'h.height': 2.6, 'h.rise': 4.4, 'h.floors': 2}
    const grows = {
        wide: [[3.9, 9], [5.3, 28], [8, 28], [9.4, 46]], deep: [[5.5, 9], [6.6, 20], [9.6, 20], [10.7, 38]],
        'h.width': [[6.8, 4.4], [7.8, 9], [10.9, 9], [11.7, 13]], 'h.depth': [[6.8, 4.3], [7.8, 5.8], [10.9, 5.8], [11.7, 7]], 'h.height': [[6.8, 2.2], [7.8, 2.6]], 'h.rise': [[6.8, 2.6], [7.8, 3.4], [10.9, 3.4], [11.7, 4.4]],
        'h.floors': [[0, 1], [7.3, 1], [7.301, 2]],
    }
    const folds = {wide: [[21.3, 46], [23.7, 9]], deep: [[21.3, 38], [23.7, 9]], 'h.width': [[21.6, 13], [24, 4.4]], 'h.depth': [[21.6, 7], [24, 4.3]], 'h.height': [[21.6, 2.6], [24, 2.2]], 'h.rise': [[21.6, 4.4], [24, 2.6]], 'h.floors': [[0, 2], [22.7, 2], [22.701, 1]]}
    const PULLS = [{of: 'cottage-plot.wide', from: 3.9, to: 5.3, by: h => Math.round(h.wide) + ' m'}, {of: 'cottage-plot.deep', from: 5.5, to: 6.6, by: h => Math.round(h.deep) + ' m'}, {of: 'cottage.width', from: 6.8, to: 7.8, by: h => Math.round(h['h.width']) + ' m'}, {of: 'cottage-plot.wide', from: 8, to: 9.4, by: h => Math.round(h.wide) + ' m'}, {of: 'cottage-plot.deep', from: 9.6, to: 10.7, by: h => Math.round(h.deep) + ' m'}, {of: 'cottage.width', from: 10.9, to: 11.7, by: h => Math.round(h['h.width']) + ' m'}]
    /** the lands: where the farm stands on each, how it is turned, the hour and the time of the year */
    const LANDS = [
        {from: 13, land: 'canyon', x: -126, z: 180, rot: 2, hour: 10.4, year: 1.35}, {from: 14, land: 'delta', x: -90, z: -44, rot: 3, hour: 9.4, year: 1.1}, {from: 15, land: 'lakes', x: -72, z: 64, rot: 2, hour: 10.8, year: 1.35},
        {from: 16, land: 'pass', x: -126, z: -62, rot: 3, hour: 10.6, year: 3.5}, {from: 17, land: 'cliffs', x: 172, z: 118, rot: 1, hour: 11, year: 1.35}, {from: 18, land: 'caldera', x: -162, z: 136, rot: 2, hour: 10, year: 1.35}, {from: 19, land: 'big', x: -126, z: 72, rot: 1, hour: 14.4, year: 2.6, to: 21},
    ]
    let spot = {x: 0, z: 0, rot: 0}, home = null, SIDE = 0, sculpt = null, shaping = '', now = {...ROOM}, only = null, bed = 0, beat = 0
    const F = () => I().field, live = () => S()._live
    const hear = (id, vol, t = film.at) => film.heard.push([+t.toFixed(3), id, vol, 0, 60])
    const step = async(n = 1) => { for (let k = 0; k < n; k++) { film.tick(1000 / 60); if (k % 3 === 0) await film.rest(0) } }
    /** its numbers, put where the grips put them */
    const put = to => { now = {...now, ...to}; const own = S()._gripped?.own; if (!own) return; for (const [k, v] of Object.entries(to)) { const s = k.startsWith('h.') ? own.get('cottage').settings[k.slice(2)] : own.get('cottage-plot').settings[k]; s.value = v } S()._grips._project(true) }
    /** a home stands there and is in the hand */
    const stand = async(x, z, rot, look) => {
        const s = S(), w = Math.ceil(look.wide / 2), d = Math.ceil(look.deep / 2)
        // (there, or as near to it as it can stand)
        let id = 'nowhere'
        for (let r = 0; r < 40 && typeof id === 'string'; r += 2) for (let a = 0; a < 6.28 && typeof id === 'string'; a += r ? 0.6 : 7) id = s._edit.build('house', x + Math.cos(a) * r, z + Math.sin(a) * r, rot, 0, 5, {look: {Home: 1, seed: 8, 'h.seed': 13, ...look}, size: rot % 2 ? [d, w] : [w, d]})
        if (typeof id === 'string') { console.log('home:', id); return }
        home = I().game.play.state.houses.find(h => h.id === id)
        if (spot !== ISLE) spot = {...spot, x: home.x, z: home.z}
        await held()
    }
    const held = async() => { const s = S(); for (let n = 0; n < 600 && !I().game.town.has(home); n++) { await step(); await film.rest(5) } s._pick(home.id); for (let n = 0; n < 900 && !(s._gripped && live().ready); n++) { await step(); await film.rest(5) } if (!s._grips.shown) s._grips._plainly(); await step(20) }
    const made = async() => { for (let n = 0; n < 400 && live().busy; n++) await film.rest(4) }
    const carved = async() => { const f = F(), K = f.rocks; K.rests = false; for (let n = 0; n < 6000 && K.waits; n++) { K.step(f.land, k => f.moved(k), {x: spot.x, z: spot.z}, f.land.water?.level ?? -1e9); if (K.waits) await film.rest(0) } K.rests = true; I().viewer.renderManager.resetShadows(); I().viewer.setDirty(); film.tick(0.01) }
    const go = async land => { S()._pick(null); await step(2); await S()._d.lands.go(land); I().controls.on = false; await film.rest(300); await step(8) }
    const offstage = [
        // the island is up: the home springs out of it
        {at: 1.7, does: async() => { if (shaping) { let done = false; F().shapeEnd(() => { done = true }); shaping = ''; for (let k = 0; k < 200 && !done; k++) await step() } await stand(ISLE.x, ISLE.z, 0, ROOM); put(ROOM); await step(4); await made(); for (const o of live()._all.values()) { o.k = 0; o.v = 0 } live().calm = false; hear('finished-sound', 0.9) }},
        ...LANDS.map((l, k) => ({at: l.from, does: async() => { if (!k && shaping) { F().shapeEnd(() => {}); shaping = '' } spot = l; await go(l.land); await look(l.from); await stand(l.x, l.z, l.rot, FARM); put(FARM); await step(30); await made(); await carved(); await film.rest(500); await look(l.from); await step(20) }})),
        {at: 21, does: async() => { spot = ISLE; await go('islands'); await look(21); home = I().game.play.state.houses.find(h => h.looks?.Home && Math.hypot(h.x - ISLE.x, h.z - ISLE.z) < 5); await held(); live().calm = true; put(FARM); await step(40); await made(); await carved(); live().calm = false }},
    ]
    let ISLE = spot
    /** how high its land lies */
    const high = 3.4
    /** the land about the home goes with it: laid out before it, taken away behind it */
    const shape = t => {
        const f = F(), then = t < 13 ? t + 1.3 : t, by = t < 13 ? grows : folds, half = Math.hypot(curve(by.wide, then), curve(by.deep, then)) / 2, coast = a => 1 + 0.1 * Math.sin(a * 2 + 1) + 0.07 * Math.sin(a * 5) + 0.05 * Math.sin(a * 9 + 2)
        const run = (key, o) => { if (shaping !== key) { if (shaping) f.shapeEnd(() => {}); f.ready(); f.shapeBegin(); shaping = key } f.shape({tool: 'flatten', dt: 1 / 60, dx: 0, dz: 0, ...o}) }
        if (t < 1.7) run('isle', {x: ISLE.x + Math.cos(t * 9) * 3 * t, z: ISLE.z + Math.sin(t * 9) * 3 * t, radius: 15, strength: sculpt.pace('flatten', 15, 0.5), level: high})
        else if (t > 2.7 && t < 12.6) {
            // (level land well before the lot comes; and on the side one sees a beach before it)
            bed += 0.31
            const sand = (beat++ & 3) === 3 && t > 8.4, a = sand ? -2.2 + 1.5 * (0.5 + 0.5 * Math.sin(bed * 0.6)) : bed, out = sand ? half + 15 : Math.max(8, (half - 1 + 4 * Math.sin(bed * 0.37)) * coast(a))
            run('more', {x: ISLE.x + Math.cos(a) * out, z: ISLE.z + Math.sin(a) * out, radius: sand ? 13 : 15, strength: sculpt.pace('flatten', 15, sand ? 0.8 : 0.95), level: sand ? 0.7 : high})
        } else if (t > 21.2 && t < 26.5) for (let k = 0; k < 4; k++) { const a = film.random() * 6.2832, in_ = Math.max(31, half + 20) * coast(a + 1), out = in_ + film.random() * (76 - in_); run('less', {x: ISLE.x + Math.cos(a) * out, z: ISLE.z + Math.sin(a) * out, radius: 17, strength: sculpt.pace('flatten', 17, 0.95), level: -5}) } else if (shaping) { f.shapeEnd(() => {}); shaping = '' }
    }
    const isle = [[0, {x: 0, z: 0, y: 3, dist: 74, yaw: 1.5, pitch: 0.13, fov: 26}], [1.6, {x: 0, z: 0, y: 4, dist: 52, yaw: 1.05, pitch: 0.2, fov: 26}], [2.8, {x: 0, z: -0.6, y: 5.4, dist: 20, yaw: 0.55, pitch: 0.16, fov: 26}], [3.7, {x: 0, z: -0.6, y: 5.2, dist: 21, yaw: 0.42, pitch: 0.24, fov: 26}], [5.4, {x: 0, z: 0, y: 5, dist: 52, yaw: 0.3, pitch: 0.42, fov: 26}], [7.8, {x: 0, z: 0, y: 5.5, dist: 62, yaw: 0.55, pitch: 0.44, fov: 26}], [9.5, {x: 0, z: 0, y: 5, dist: 104, yaw: 0.75, pitch: 0.46, fov: 26}], [11, {x: 0, z: 0, y: 5, dist: 124, yaw: 0.6, pitch: 0.42, fov: 26}], [13, {x: 0, z: 0, y: 6, dist: 140, yaw: 0.44, pitch: 0.29, fov: 26}]]
    const last = [[21, {x: 0, z: 0, y: 6, dist: 140, yaw: 0.68, pitch: 0.29, fov: 26}], [22.4, {x: 0, z: 0, y: 5.4, dist: 92, yaw: 0.6, pitch: 0.27, fov: 26}], [24.2, {x: 1.2, z: 0, y: 5.2, dist: 17, yaw: 1.02, pitch: 0.14, fov: 26}], [25.6, {x: 1.6, z: 0, y: 5.1, dist: 14, yaw: 1.1, pitch: 0.12, fov: 26}], [27.4, {x: 0, z: 0, y: 7.5, dist: 58, yaw: 0.9, pitch: 0.3, fov: 26}], [30, {x: 0, z: 0, y: 8, dist: 66, yaw: 0.78, pitch: 0.3, fov: 26}]]
    /** where one looks from at `t`, about the home, turned as it is */
    const look = t => {
        const turn = keys => keys.map(([s, k]) => [s, {...k, x: spot.x + k.x, z: spot.z + k.z, yaw: k.yaw + spot.rot * Q}]), y = F().land.height(spot.x, spot.z)
        if (t >= 13 && t < 21) { const u = (t - 13) / 8, k = {x: 0, z: 0, y: y + 3.6, dist: 140, yaw: 0.44 + 0.24 * u, pitch: 0.29, fov: 26}; camera(turn([[0, k], [1, k]]), 0) } else camera(turn(t < 13 ? isle : last), t)
        const l = LANDS.find(q => t >= q.from && t < (q.to ?? q.from + 1)), hour = l ? l.hour + (t - l.from) * 0.5 : t < 13 ? curve([[0, 6.6], [1.8, 7.6], [4, 9], [13, 10.4]], t) : curve([[21, 17.4], [23, 18.5], [24.4, 19.1], [30, 19.35]], t)
        S()._d.time.set(hour % 24, l ? l.year : 1.35)
        I().table.find('sun-light').settings.side.value = SIDE + (l ? film.sun?.[l.land] ?? spot.rot * 90 : 0)
        I().viewer.scene.mainCamera.updateMatrixWorld(true)
    }
    const titles = [
        {from: 2, to: 3.6, in: 0.25, out: 0.25, lines: [{text: 'One room.', font: '700 84px "Avenir Next", Georgia, serif', y: 960}]},
        {from: 5.6, to: 8, in: 0.25, out: 0.25, lines: [{text: 'Pull it into a farm.', font: '700 84px "Avenir Next", Georgia, serif', y: 1000}]},
        {from: 13, to: 15.8, in: 0.25, out: 0.25, lines: [{text: 'Put it anywhere.', font: '700 84px "Avenir Next", Georgia, serif', y: 1000}]},
        {from: 21.8, to: 24, in: 0.25, out: 0.25, lines: [{text: 'Or keep it small.', font: '700 84px "Avenir Next", Georgia, serif', y: 1000}]},
        {from: 26.4, to: 99, in: 0.6, lines: [{text: 'EVERYTOWN', font: '700 150px "Avenir Next", Georgia, serif', y: 232, space: '30px'}, {text: 'everytown.app.teenyapp.com', font: '600 46px "Avenir Next", Georgia, serif', y: 312, space: '3px'}]},
    ]
    const world = async t => {
        film.at = t * SWING
        if (sculpt) shape(t)
        const by = t < 13 ? grows : t >= 21 ? folds : null
        if (by) put(Object.fromEntries(Object.entries(by).map(([k, keys]) => [k, k === 'h.floors' ? at(keys, t) : curve(keys, t)])))
        look(t)
        // the hand at the grip that is pulled
        only = PULLS.find(p => t >= p.from - 0.18 && t < p.to + 0.08) ?? null
        const next = PULLS.find(p => t < p.to), g = next && S()._grips._grips.find(q => q.el.dataset.grip === next.of)
        if (g && t > 3.2) { const u = soft(1 - clamp((next.from - t) / 0.4)); if (t < next.from) { next.was ??= [...hand.at]; hand.at = [mix(next.was[0], g.x, u), mix(next.was[1], g.y, u)] } else hand.at = [g.x, g.y] }
        film.only = only ? {of: only.of, text: only.by(now)} : {}
        hand.shown += ((t > 3.3 && t < 12 ? 1 : 0) - hand.shown) * 0.12
        hand.press += ((next && t >= next.from ? 1 : 0) - hand.press) * 0.3
        I().controls.on = false
        I().game.town._no = 0
        film.tick(1000 / 60)
        await film.rest(0)
        await made()
    }
    Object.assign(film, {
        async ready(dots) {
            Math.random = film.random
            const s = S(), {game, pace: p, controls, sounds} = I()
            s.enter()
            await s._d.lands.go('islands')
            await film.rest(1500)
            document.querySelector('.s-box').style.visibility = 'hidden'
            Object.assign(p, {_most: () => dots, moved: () => {}, _best: dots, _sharp: dots})
            p._set(dots)
            await F().rocks.hire(8)
            F().rocks.rests = true
            SIDE = I().table.number('sun-light', 'side')
            film.heard = []
            film.large = 1.5
            sounds.play = (id, x, z, vol = 1) => { film.heard.push([+film.at.toFixed(3), id, vol, x === undefined ? 0 : Math.hypot(x - controls._at.x, z - controls._at.z), controls._at.dist]) }
            const {play} = game, on = play.step.bind(play)
            play.step = dt => { on(dt); for (const q of play.state.people) q.idle = false }
            // open sea, not deep, with islands behind it
            const L = F().land, sea = L.water.level, best = []
            for (let x = -150; x <= 150; x += 6) for (let z = -150; z <= 150; z += 6) { let ok = true, deep = 0, back = 0; for (let r = 0; r <= 54 && ok; r += 9) for (let a = 0; a < 6.28; a += 0.4) { const h = L.height(x + Math.cos(a) * r, z + Math.sin(a) * r); if (h > sea - 0.4) { ok = false; break } deep = Math.max(deep, sea - h) } if (!ok) continue; for (let r = 80; r < 220; r += 14) for (let a = -0.4; a < 0.41; a += 0.2) { const X = x - Math.sin(0.5 + a) * r, Z = z + Math.cos(0.5 + a) * r; if (Math.abs(X) < 190 && Math.abs(Z) < 190 && L.height(X, Z) > sea + 1) back++ } best.push([back - deep * 1.5, x, z]) }
            best.sort((a, b) => b[0] - a[0])
            console.log('isle', JSON.stringify(best.slice(0, 3)), 'sea', sea)
            spot = ISLE = {x: best[0]?.[1] ?? 0, z: best[0]?.[2] ?? 0, rot: 0}
            film.hold()
            // (the home is made on a first island, which goes back under; it comes up again before one's eyes)
            sculpt = await import(new URL('../field/sculpt.js', location.href).href)
            const f = F()
            f.ready(); f.shapeBegin()
            for (let k = 0; k < 110; k++) { f.shape({tool: 'flatten', x: ISLE.x + Math.cos(k * 0.3) * 4, z: ISLE.z + Math.sin(k * 0.3) * 4, radius: 15, strength: sculpt.pace('flatten', 15, 0.9), dt: 1 / 60, level: high, dx: 0, dz: 0}); await step() }
            let done = false
            f.shapeEnd(some => { done = true; if (some) s._ordered({ground: true}) })
            for (let k = 0; k < 200 && !done; k++) await step()
            await stand(ISLE.x, ISLE.z, 0, ROOM)
            s._pick(null)
            await step(3)
            s._edit.remove(home.id)
            await step(20)
            f.ready(); f.shapeBegin()
            for (let k = 0; k < 150; k++) { f.shape({tool: 'flatten', x: ISLE.x + Math.cos(k * 0.3) * 6, z: ISLE.z + Math.sin(k * 0.3) * 6, radius: 17, strength: sculpt.pace('flatten', 17, 0.9), dt: 1 / 60, level: sea - 3, dx: 0, dz: 0}); await step() }
            f.shapeEnd(() => {})
            await step(30)
            Object.assign(hand, {shown: 0, at: [1500, 1000]})
            return LONG * SWING
        },
        async run(a, n, every, begin, quality) {
            const got = []
            // (the island comes, a land after another falls into place, the title)
            if (!a) { for (const [t, id, vol] of [[0.05, 'collapse-sound', 0.5], [0.7, 'laying-sound', 0.5], [1.2, 'laying-sound', 0.4], ...LANDS.map(l => [l.from, 'landing-sound', 0.8]), [21, 'landing-sound', 0.8], [26.4, 'finished-sound', 0.6]]) hear(id, vol, t * SWING) }
            for (let k = a; k < a + n; k++) {
                // (a quick look at what comes later: what is before it only in passing)
                if (every > 1 && k < begin - 40 && k % 4) continue
                const t = k / 60 / SWING, steps = at(pace, t), take = k >= begin && (k - begin) % every === 0
                for (const o of offstage) if (!o.gone && t >= o.at) { o.gone = true; const next = offstage.find(q => !q.gone); if (next && t >= next.at) continue; const shown = hand.shown; await o.does(); hand.shown = shown }
                const open = Math.ceil(steps / 2)
                for (let i = 0; i < steps; i++) { await world(t + i / steps / 60 / SWING); if (take && i === steps - open && F().rocks.waits) await carved(); if (take && i >= steps - open) film.expose(i - steps + open) }
                if (take) { film.paint(t, {titles, exposed: true}); got.push([k, await film.shot(quality)]) }
            }
            return got
        },
    })
})()
