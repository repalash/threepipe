// The short film of the sandbox: half a minute, something new every second or two, and it ends on what was made.
// Times are written in beats of half a second; the film goes by its music (124 a minute: `SWING`). The world goes faster than
// the film (`pace`: so many of its steps a frame).
(() => {
    const {film} = window, {camera, does, work, hand, curve} = film, I = () => window.__items, S = () => I().sandbox
    const SWING = 120 / 124, LONG = 28.5, pace = [[0, 4], [0.5, 3], [3.8, 1], [5, 3], [6.3, 1], [7, 2], [8.4, 3], [9.5, 2], [13, 2], [15.75, 1], [18, 2], [22.5, 1], [25, 1]]
    let pace_ = null, D = {}, SIDE = 0, does_ = [], cams = [], light = [], year = [], side = [], titles = [], trees = [], offstage = [], houses = []
    const near = (x, z, ok, far = 40) => { for (let r = 0; r < far; r += 0.5) for (let a = 0; a < 6.28; a += 0.5 / Math.max(1, r)) { const p = [x + Math.cos(a) * r, z + Math.sin(a) * r]; if (ok(...p)) return p } return [x, z] }
    const nothing = s => { s._adds = s._tool = null; s._hand(null); s._brush.hide(); s._shaper.stop(); s._pick(null) }
    const takes = {
        trees: (looks, wide) => s => { s._shaper.stop(); s._tool = null; s._adds = {grows: 'tree', looks}; s._spread = wide; s._thick = 0.75 },
        rock: (like, wide) => s => { s._shaper.stop(); s._adds = null; s._tool = 'rock'; s._like = like; s._broad = wide; s._kind = 'stone' },
        ground: (tool, wide) => s => { s._shaper.stop(); s._adds = null; s._tool = tool; s._wide = wide },
        thing: (a, turn = 0) => s => { s._shaper.stop(); s._tool = null; s._picked = null; s._next = null; s._adds = a; s._turn = turn; s._angle0 = turn; s._spread = 0 },
    }
    const plan = () => {
        const {field} = I(), w = (n, k) => ({name: n, svg: D[k]})
        // (cottages in their gardens, one on every beat; then the tower)
        houses = [[-11, 17, 2], [12, 34, 3], [-30, 30, 1], [30, 34, 2], [-30, 12, 1]]
        const home = (x, z, rot) => { const size = [8, 8], ok = (a, b) => { const f = S()._edit.fit('house', a, b, rot, 0, undefined, false, size), n = field.state.n; if (f.no) return false; /* (nothing before the first one: the camera looks at it from there) */ if (z !== 17 && Math.abs(f.x + 11) < 17 && f.z > 18 && f.z < 60) return false; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const [p, q] = field.state.rect(f.x + i * 7.4, f.z + j * 7.4, 0, 0); if (field.state.data[(q * n + p) * 4 + 2] > 60) return false } return true }, q = near(x, z, ok), f = S()._edit.fit('house', ...q, rot, 0, undefined, false, size); console.log('cottage', f.x, f.z, f.no ?? ''); return [f.x, f.z] }
        does_ = [
            does({from: 0, to: 1.8, lead: 0, shape: 'raise', r: 25, much: 0.42, way: [[34, 8], [18, -2], [-2, -6], [-22, 4], [-26, 24], [0, 36], [28, 34]], word: w('Raise', 'raise')}),
            does({from: 2, to: 2.6, lead: 0.2, shape: 'raise', r: 13, much: 0.55, way: [[26, -14], [10, -20], [-8, -16]]}),
            does({from: 2.85, to: 3.75, lead: 0.25, shape: 'cliff', r: 12, much: 0.9, high_: 13, way: [[-30, -10], [-36, 2]], word: w('Cliff', 'cliff'), after: nothing}),
            does({from: 5.1, to: 6.3, lead: 0.1, shape: 'lower', r: 9, much: 0.5, way: [[18, 2], [22, 4], [18, 7]], word: w('Dig', 'lower'), after: nothing}),
            does({from: 7.05, to: 8.2, lead: 0.05, take: takes.trees(trees, 13), way: [[-14, -8], [-4, -14], [12, -16], [28, -10]], follow: true, word: w('Trees', 'tree')}),
            does({from: 8.4, to: 8.7, lead: 0.18, take: takes.rock('crag', 5), way: [[33, 12], [35, 7]], follow: true, word: w('Rock', 'stone')}),
            does({from: 8.85, to: 9.5, lead: 0.15, take: takes.ground('road', 3), way: [[1, 48], [0, 36], [0, 24], [2, 12], [-6, 5], [-20, 6]], follow: true, word: w('Road', 'road'), after: nothing}),
            ...houses.map(([x, z, rot], k) => does({from: 10 + k * 0.5, to: 10.02 + k * 0.5, lead: 0.42, take: s => { takes.thing({type: 'house', home: true}, rot)(s); s._home = {Home: 1, seed: [8, 21, 34, 5, 13][k], 'h.seed': [13, 5, 22, 40, 9][k]} }, way: () => [home(x, z, rot)], follow: true, word: k ? null : w('Build', 'house'), same: k > 0})),
            does({from: 12.5, to: 12.52, lead: 0.42, take: takes.thing({type: 'tower'}, 1), way: () => { const q = near(-34, -2, (a, b) => !S()._edit.fit('tower', a, b, 1, 0).no), f = S()._edit.fit('tower', ...q, 1, 0); return [[f.x, f.z]] }, follow: true, same: true, after: nothing}),
        ]
        // (level ground for the town, between two pictures)
        offstage = [{at: 7, does: async tick => { const F = field, high = Math.min(4.6, F.land.height(0, 24)); F.shapeBegin(); for (let k = 0; k < 320; k++) { const u = k / 320, way = [[-12, 18], [-30, 12], [-32, 30], [-14, 36], [8, 38], [30, 36], [10, 28], [-8, 24], [-30, 22], [-12, 18]].map((q, i, a) => [i / (a.length - 1), q]); F.shape({tool: 'flatten', x: curve(way.map(([a, q]) => [a, q[0]]), u, true), z: curve(way.map(([a, q]) => [a, q[1]]), u, true), radius: 17, strength: pace_('flatten', 17, 0.9), dt: 1 / 60, level: high, dx: 0, dz: 0}); await tick() } let done = false; F.shapeEnd(some => { done = true; if (some) S()._ordered({ground: true}) }); for (let k = 0; k < 200 && !done; k++) await tick() }},
            // the first cottage is taken in hand by its grips
            {at: 13, does: async tick => { const h = I().game.play.state.houses.find(q => q.looks?.Home && Math.hypot(q.x - first[0], q.z - first[1]) < 3); S()._pick(h.id); for (let k = 0; k < 4; k++) await tick(); hand.word = null; gripping = true }}]
        const c = () => first
        cams = [
            {from: 0, keys: [[0, {x: 30, z: 8, y: 1, dist: 92, yaw: 2.95, pitch: 0.3, fov: 26}], [1.3, {x: 4, z: 6, y: 3, dist: 122, yaw: 3.4, pitch: 0.42, fov: 26}], [2.4, {x: 0, z: 4, y: 3, dist: 128, yaw: 3.75, pitch: 0.45, fov: 25}], [3.4, {x: -20, z: -4, y: 5, dist: 92, yaw: 4.15, pitch: 0.4, fov: 25}], [4.1, {x: -38, z: -3, y: 9, dist: 58, yaw: 4.5, pitch: 0.26, fov: 26}], [5.1, {x: -46, z: -3, y: 4.5, dist: 25, yaw: 4.75, pitch: 0.15, fov: 26}]]},
            {from: 5, keys: [[5, {x: 19, z: 4, y: 3, dist: 74, yaw: 2.3, pitch: 0.7, fov: 24}], [6.3, {x: 19, z: 4, y: 1, dist: 48, yaw: 2.75, pitch: 0.55, fov: 24}], [7.2, {x: 12, z: 9, y: 0.6, dist: 14, yaw: 3.3, pitch: 0.36, fov: 26}]]},
            {from: 7, keys: [[7, {x: -6, z: -6, y: 6, dist: 62, yaw: 3.75, pitch: 0.36, fov: 28}], [8.3, {x: 10, z: 0, y: 5, dist: 76, yaw: 3.4, pitch: 0.42, fov: 26}], [9.6, {x: 0, z: 22, y: 4, dist: 78, yaw: 3.1, pitch: 0.52, fov: 24}], [11.5, {x: 0, z: 26, y: 4, dist: 72, yaw: 3.45, pitch: 0.42, fov: 24}], [13, {x: -8, z: 20, y: 5, dist: 88, yaw: 3.7, pitch: 0.38, fov: 24}]]},
            {from: 13, keys: [[13, {x: c()[0], z: c()[1] + 1, y: 6, dist: 46, yaw: 3.45, pitch: 0.46, fov: 24}], [15.75, {x: c()[0], z: c()[1] + 1, y: 6, dist: 40, yaw: 3.62, pitch: 0.42, fov: 24}]]},
            // what it is made of, close by
            {from: 15.75, keys: [[15.75, {x: c()[0] - 2.6, z: c()[1] + 2.6, y: 5.1, dist: 10.5, yaw: 3.72, pitch: 0.17, fov: 24}], [18, {x: c()[0] + 2.2, z: c()[1] + 2.4, y: 5.2, dist: 8.6, yaw: 3.2, pitch: 0.14, fov: 24}]]},
            {from: 18, keys: [[18, {x: 0, z: 24, y: 4, dist: 86, yaw: 3.0, pitch: 0.42, fov: 24}], [22.5, {x: -4, z: 22, y: 5, dist: 64, yaw: 4.05, pitch: 0.34, fov: 24}]]},
            {from: 22.5, keys: [[22.5, {x: c()[0] + 1, z: c()[1] + 5, y: 5.4, dist: 7.5, yaw: 3.3, pitch: 0.24, fov: 24}], [22.8, {x: c()[0] + 1, z: c()[1] + 5, y: 5.4, dist: 8.2, yaw: 3.33, pitch: 0.26, fov: 24}], [24.9, {x: -2, z: 14, y: 6, dist: 190, yaw: 3.95, pitch: 0.4, fov: 24}], [28.5, {x: -4, z: 12, y: 8, dist: 158, yaw: 4.3, pitch: 0.3, fov: 24}]]},
        ]
        light = [[0, 9.6], [5, 10.6], [7, 9], [13, 10.4], [18, 11], [19.3, 18], [20, 21.8], [20.4, 23], [21, 31], [21.6, 33.6], [22.5, 34.2], [24.8, 40.4], [28.5, 41]]
        // (from the building on it stands before the cottages' fronts, and at evening it sinks there)
        side = [[0, 0], [6.9, 0], [7, -100], [18, -108], [19.3, -178], [20.4, -180], [21, -90], [21.6, -118], [22.5, -118], [24.8, -190], [28.5, -196]]
        year = [[0, 1.35], [18, 1.35], [19.2, 2.44], [20.1, 2.75], [20.6, 3.2], [21.3, 3.5], [21.9, 4.7], [22.4, 5.0], [23, 5.4], [28.5, 5.4]]
        titles = [{from: 25, to: 99, in: 0.5, lines: [{text: 'EVERYTOWN', font: '700 150px "Avenir Next", Georgia, serif', y: 232, space: '30px'}, {text: 'everytown.app.teenyapp.com', font: '600 46px "Avenir Next", Georgia, serif', y: 312, space: '3px'}]}]
    }
    /** two pulls at the first cottage: its plot wider, its roof higher. The hand goes to the grip, takes it, lets go; and the film waits until it is built */
    const PULLS = [{of: 'cottage-plot.wide', from: 13.35, to: 14.2, far: 118}, {of: 'cottage.rise', from: 14.75, to: 15.3, far: 60}]
    let gripping = false
    const first = [-11, 17]
    const pulls = async t => {
        if (!gripping) return
        const H = S()._grips, send = (type, node, x, y, buttons) => node.dispatchEvent(new PointerEvent(type, {clientX: x, clientY: y, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons, bubbles: true, cancelable: true}))
        for (const p of PULLS) {
            const g = H._grips.find(q => q.el.dataset.grip === p.of)
            if (!g || p.done || t < p.from - 0.4) continue
            if (t < p.from) { p.was ??= [...hand.at]; const q = film.soft(1 - (p.from - t) / 0.4); hand.at = [film.mix(p.was[0], g.x, q), film.mix(p.was[1], g.y, q)]; return }
            if (!p.at) { p.at = [g.x, g.y]; p.dir = [...g.dir]; hand.at = [...p.at]; send('pointerdown', g.el, ...p.at, 1); return }
            const u = Math.min(1, (t - p.from) / (p.to - p.from)), k = film.soft(u) * p.far
            hand.at = [p.at[0] + p.dir[0] * k, p.at[1] + p.dir[1] * k]
            send('pointermove', window, ...hand.at, 1)
            if (u >= 1) {
                send('pointerup', window, ...hand.at, 0)
                p.done = true
                for (let n = 0; n < 400 && (n < 3 || S()._gripped?.waits); n++) { film.tick(0); await film.rest(16) }
            }
            return
        }
        if (t > 15.65) { gripping = false; S()._pick(null) }
    }
    /** the rock is as the land is now, for this picture */
    const carved = async() => { const F = I().field, K = F.rocks; K.rests = false; for (let n = 0; n < 4000 && K.waits; n++) { K.step(F.land, k => F.moved(k), {x: 0, z: 0}, F.land.water?.level ?? -1e9); if (K.waits) await film.rest(0) } K.rests = true; I().viewer.renderManager.resetShadows(); I().viewer.setDirty(); film.tick(0.01) }
    let step = 0
    const at = (list, t) => { let v = list[0][1]; for (const [s, o] of list) if (t >= s - 1e-6) v = o; return v }
    /** the world one of its steps on, as the film is at `t` */
    const world = async t => {
        film.at = t * SWING
        S()._d.time.set(curve(light.filter(([s]) => t < 6.99 ? s < 7 : s >= 7), t, true) % 24, curve(year, t, true) % 4)
        I().table.find('sun-light').settings.side.value = SIDE + curve(side.filter(([s]) => t < 6.99 ? s < 6.95 : s >= 6.95), t)
        camera(at(cams.map(c => [c.from, c]), t).keys, t)
        I().viewer.scene.mainCamera.updateMatrixWorld(true)
        let busy = false
        for (const o of does_) if (!o.done && work(o, t)) { busy = true; break }
        await pulls(t)
        I().controls.on = false
        I().game.town._no = 0
        if (gripping) busy = true
        const next = does_.find(o => !o.done), last = Math.max(-9, ...does_.filter(o => o.done).map(o => o.to)), want = busy || next && next.from - t < 0.5 && t - last < 0.5
        hand.shown += ((want ? 1 : 0) - hand.shown) * 0.12
        hand.press += ((does_.some(o => o.down && !o.done) ? 1 : 0) - hand.press) * 0.3
        film.tick(1000 / 60)
        if (++step % 3 === 0) await film.rest(0)
    }
    Object.assign(film, {
        async ready(dots) {
            Math.random = film.random
            const s = S(), {game, pace: p, controls, sounds} = I()
            pace_ = (await import(new URL('../field/sculpt.js', location.href).href)).pace
            s.enter()
            await s._d.lands.go('islands')
            await film.rest(1500)
            document.querySelector('.s-box').style.visibility = 'hidden'
            Object.assign(p, {_most: () => dots, moved: () => {}, _best: dots, _sharp: dots})
            p._set(dots)
            for (const tab of ['ground', 'nature']) { s._tab = tab; s._draw(); for (const b of document.querySelectorAll('.s-box .s-brush')) D[b.textContent.trim()] = b.querySelector('svg').innerHTML; for (const b of document.querySelectorAll('.s-kinds .s-button')) D[b.getAttribute('aria-label')] = b.querySelector('svg')?.innerHTML }
            D = {raise: D.Raise, lower: D.Dig, cliff: D.Cliff, tree: D.Trees, stone: D['Rock and ore'], road: D.Road, people: '<circle cx="16" cy="10" r="6" fill="#e9b98c"/><path d="M5 30c0-9 4-13 11-13s11 4 11 13z" fill="#3f7fc4"/>', house: '<path d="M5 16h22v13H5z" fill="#efe2c4"/><path d="M2 17L16 4l14 13z" fill="#d98b3f"/><path d="M13 20h6v9h-6z" fill="#7a4a26"/>'}
            trees = game.nature.species().slice(0, 5)
            await game.nature.ready(trees, 'tree')
            // (each kind of building once, so that none is waited for)
            for (const t of ['tower']) { game.site(t, s._edit.fit(t, 130, -60, 0, 0), 0); await film.rest(500) }
            game.site(null)
            await I().field.rocks.hire(8)
            I().field.rocks.rests = true
            SIDE = I().table.number('sun-light', 'side')
            plan()
            for (const svg of Object.values(D)) if (svg) film.drawn(svg)
            film.heard = []
            film.large = 1.5
            sounds.play = (id, x, z, vol = 1) => { film.heard.push([+film.at.toFixed(3), id, vol, x === undefined ? 0 : Math.hypot(x - controls._at.x, z - controls._at.z), controls._at.dist]) }
            // (nobody dozes off while the hand has yet to come back)
            const {play} = game, on = play.step.bind(play)
            play.step = dt => { on(dt); for (const q of play.state.people) q.idle = false }
            film.hold()
            // (the film begins in the middle of it)
            Object.assign(hand, {shown: 1, at: film.page(34, 0, 10)})
            await film.rest(300)
            return LONG * SWING
        },
        async run(a, n, every, begin, quality) {
            const got = []
            for (let k = a; k < a + n; k++) {
                const t = k / 60 / SWING, steps = at(pace, t), take = k >= begin && (k - begin) % every === 0
                for (const o of offstage) if (!o.gone && t >= o.at) { o.gone = true; const shown = hand.shown; await o.does(async() => { film.tick(1000 / 60); await film.rest(0) }); hand.shown = shown }
                const open = Math.ceil(steps / 2)
                for (let i = 0; i < steps; i++) { await world(t + i / steps / 60 / SWING); if (take && i === steps - open && I().field.rocks.waits) await carved(); if (take && i >= steps - open) film.expose(i - steps + open) }
                if (take) { film.paint(t, {titles, exposed: true}); got.push([k, await film.shot(quality)]) }
            }
            return got
        },
    })
})()
