// The film of the sandbox: a place pulled out of the sea (VIDEO.md). Times in seconds, places in metres on the land.
(() => {
    const {film} = window, {camera, does, work, hand, curve, clamp, soft, send} = film, I = () => window.__items, S = () => I().sandbox
    const marks = {}
    let SIDE = 0
    const near = (x, z, ok, far = 60) => { for (let r = 0; r < far; r += 0.5) for (let a = 0; a < 6.28; a += 0.5 / Math.max(1, r)) { const p = [x + Math.cos(a) * r, z + Math.sin(a) * r]; if (ok(...p)) return p } return [x, z] }
    // ── what the hand does
    const brush = (name, svg) => ({name, svg})
    let D = {}
    const takes = {
        trees: (looks, wide, thick = 0.7) => s => { s._shaper.stop(); s._tool = null; s._adds = {grows: 'tree', looks}; s._spread = wide; s._thick = thick },
        rock: (like, wide) => s => { s._shaper.stop(); s._adds = null; s._tool = 'rock'; s._like = like; s._broad = wide; s._kind = like === 'thicket' ? 'berry' : 'stone' },
        ground: (tool, wide) => s => { s._shaper.stop(); s._adds = null; s._tool = tool; s._wide = wide },
        thing: (a, turn = 0) => s => { s._shaper.stop(); s._tool = null; s._picked = null; s._next = null; s._adds = a; s._turn = turn; s._angle0 = turn; s._spread = 0 },
    }
    const nothing = s => { s._adds = s._tool = null; s._hand(null); s._brush.hide(); s._shaper.stop(); s._pick(null) }
    let does_ = [], cams = [], light = [], year = [], side = [], titles = [], dark = []

    const plan = () => {
        const {field} = I()
        const w = (n, k) => ({name: n, svg: D[k]})
        // the hand: from, to, the way it goes
        does_ = [
            // 2. land out of the sea: a wide low back first, a ridge behind it, a cliff at its end
            does({from: 10.2, to: 15.6, shape: 'raise', r: 24, much: 0.34, way: [[34, 10], [20, 0], [2, -4], [-14, 4], [-6, 16], [14, 18]], word: w('Raise', 'raise')}),
            does({from: 16.4, to: 18.6, shape: 'raise', r: 13, much: 0.5, lead: 0.7, way: [[26, -14], [10, -20], [-8, -16]]}),
            does({from: 19.6, to: 22.2, shape: 'cliff', r: 12, much: 0.8, high_: 10, lead: 0.8, way: [[-26, -8], [-30, 2]], word: w('Cliff', 'cliff'), after: nothing}),
            // 4. a hollow, and water in it
            does({from: 30.6, to: 34.2, shape: 'lower', r: 9, much: 0.5, way: [[18, 6], [22, 8], [18, 11]], word: w('Dig', 'lower'), after: nothing}),
            // 5. level ground, what grows, what is built
            does({from: 40.9, to: 42.6, shape: 'flatten', r: 15, much: 0.9, way: [[0, 18], [-8, 20], [4, 26]], word: w('Flatten', 'flatten'), after: nothing}),
            does({from: 43.4, to: 45.6, take: takes.trees(marks.trees, 12), way: [[26, -8], [12, -12], [-4, -10], [-14, -4]], follow: true, word: w('Trees', 'tree')}),
            does({from: 46.3, to: 47.2, take: takes.rock('crag', 5), way: [[32, 14], [34, 9]], follow: true, lead: 0.6, word: w('Rock', 'stone')}),
            does({from: 47.9, to: 49.7, take: takes.ground('road', 3), way: [[4, 34], [0, 24], [2, 16], [-8, 11], [-18, 12]], follow: true, lead: 0.6, word: w('Road', 'road'), after: nothing}),
            ...[['house', -9, 17, 3], ['house', 10, 24, 1], ['house', -10, 29, 1], ['house', -20, 21, 3], ['house', 12, 34, 1], ['farm', -16, 6, 0], ['tower', -29, -3, 1]].map(([type, x, z, rot], k, all) => does({from: 50.6 + k * 0.68, to: 50.66 + k * 0.68, lead: 0.54, take: takes.thing({type}, rot), way: () => {
                // (not on the road)
                const ok = (a, b) => { const f = S()._edit.fit(type, a, b, rot, 0); if (f.no) return false; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (field.state.data[(field.state.rect(f.x + i * f.wide * 0.45, f.z + j * f.deep * 0.45, 0, 0)[1] * field.state.n + field.state.rect(f.x + i * f.wide * 0.45, f.z + j * f.deep * 0.45, 0, 0)[0]) * 4 + 2] > 60) return false; return true }, q = near(x, z, ok, 24), f = S()._edit.fit(type, ...q, rot, 0), p = [f.x, f.z]
                console.log(type, ...p.map(v => v.toFixed(1)))
                return [p]
            }, follow: true, word: k ? null : w('Build', 'house'), same: k > 0, after: k === all.length - 1 ? nothing : null})),
            ...[['villager', 1, 20], ['villager', -2, 15.5], ['rider', 3.5, 29]].map(([kind, x, z], k) => does({from: 55.9 + k * 0.6, to: 55.96 + k * 0.6, lead: k ? 0.5 : 0.6, take: takes.thing({kind}, k * 1.3 + 2), way: () => [near(x, z, (a, b) => !S()._edit.room(a, b), 12)], follow: true, word: k ? null : w('People', 'people'), same: k > 0, after: k === 2 ? s => { nothing(s); I().game.paused = false } : null})),
        ]
        cams = [
            {from: 0, keys: [[0, {...marks.flower, dist: 1.5, yaw: marks.yaw, pitch: 0.3, fov: 24}], [2.6, {...marks.flower, dist: 1.9, yaw: marks.yaw + 0.12, pitch: 0.33, fov: 24}], [9.4, {x: 0, z: 0, y: 0, dist: 330, yaw: 3.0, pitch: 0.62, fov: 20}]]},
            {from: 9.4, keys: [[9.4, {x: 0, z: 0, y: 0, dist: 330, yaw: 3.0, pitch: 0.62}], [13, {x: 2, z: 2, y: 1, dist: 215, yaw: 3.2, pitch: 0.56}], [18.6, {x: 0, z: 0, y: 3, dist: 165, yaw: 3.72, pitch: 0.5}], [23, {x: -14, z: -2, y: 4, dist: 112, yaw: 4.28, pitch: 0.4}], [26.4, {x: -36, z: 0, y: 5, dist: 54, yaw: 4.6, pitch: 0.28}], [29.7, {x: -42, z: 2, y: 0.6, dist: 29, yaw: 4.95, pitch: 0.24}]]},
            {from: 29.6, keys: [[29.6, {x: 19, z: 8, y: 3, dist: 84, yaw: 2.4, pitch: 0.62}], [35, {x: 19, z: 8, y: 2, dist: 62, yaw: 2.75, pitch: 0.54}], [39.9, {x: 13, z: 12, y: 1.2, dist: 19, yaw: 3.0, pitch: 0.5}]]},
            {from: 39.88, keys: [[39.88, {x: 4, z: 8, y: 3, dist: 140, yaw: 2.95, pitch: 0.55}], [56, {x: -3, z: 14, y: 3, dist: 104, yaw: 3.4, pitch: 0.42}], [68, {x: -4, z: 15, y: 3, dist: 84, yaw: 3.55, pitch: 0.37}], [77, {x: 0, z: 20, y: 0, dist: 400, yaw: 4.4, pitch: 0.62}]]},
        ]
        // the day and the year go one way only
        light = [[0, 7.2], [5, 8], [9.4, 9.4], [16, 10.4], [23, 11], [29.6, 11.6], [39.8, 12.6], [39.9, 9.2], [56, 11.2], [58.8, 18.2], [60.2, 21.6], [61.2, 23], [62.6, 30.8], [64, 33.4], [68, 34.6], [78, 40.8]]
        // (at evening the sun goes down where it stands: gold on the fronts, not behind them)
        side = [[0, 0], [56, 0], [58.8, -66], [61, -66], [61.8, 0], [78, 0]]
        year = [[0, 1.3], [56, 1.35], [58.6, 2.42], [60.6, 2.7], [61.8, 3.15], [63.8, 3.5], [65, 4.65], [66.6, 4.95], [68.2, 5.35], [78, 5.4]]
        titles = [{from: 5.6, to: 9.2, lines: [{text: 'EVERYTOWN', font: '700 118px "Avenir Next", Georgia, serif', y: 520, space: '26px'}, {text: 'the sandbox', font: '500 40px "Avenir Next", Georgia, serif', y: 590, space: '6px'}]}, {from: 72.2, to: 99, in: 1.4, lines: [{text: 'EVERYTOWN', font: '700 118px "Avenir Next", Georgia, serif', y: 236, space: '26px'}, {text: 'everytown.app.teenyapp.com', font: '500 40px "Avenir Next", Georgia, serif', y: 306, space: '3px'}]}]
        dark = [[0, 1], [0.7, 0], [77.2, 0], [78.4, 1]]
    }
    const LONG = 78.4, YAW = 2.3

    Object.assign(film, {
        async ready(dots) {
            Math.random = film.random
            const s = S(), {game, pace, field, controls} = I()
            s.enter()
            await s._d.lands.go('islands')
            await film.rest(1500)
            document.querySelector('.s-box').style.visibility = 'hidden'
            pace._most = () => dots
            pace.moved = () => {}
            pace._best = pace._sharp = dots
            pace._set(dots)
            // the drawings of the brushes, from the panel itself
            for (const [tab, all] of [['ground', null], ['nature', null]]) { s._tab = tab; s._draw(); for (const b of document.querySelectorAll('.s-box .s-brush')) D[b.textContent.trim()] = b.querySelector('svg').innerHTML; for (const b of document.querySelectorAll('.s-kinds .s-button')) D[b.getAttribute('aria-label')] = b.querySelector('svg')?.innerHTML; void all }
            D = {raise: D.Raise, lower: D.Dig, cliff: D.Cliff, push: D.Push, tree: D.Trees, stone: D['Rock and ore'], road: D.Road, sand: D.Sand, flatten: D.Flatten, people: '<circle cx="16" cy="10" r="6" fill="#e9b98c"/><path d="M5 30c0-9 4-13 11-13s11 4 11 13z" fill="#3f7fc4"/>', berry: D.Berries, house: '<path d="M5 16h22v13H5z" fill="#efe2c4"/><path d="M2 17L16 4l14 13z" fill="#d98b3f"/><path d="M13 20h6v9h-6z" fill="#7a4a26"/>'}
            const all = game.nature.species()
            SIDE = I().table.number('sun-light', 'side')
            marks.trees = all.slice(0, 5)
            await game.nature.ready(marks.trees, 'tree')
            // a flower in the open, with the sun behind it and nothing in the way of going up
            const l = field.land, m = field._meadow, given = game._land.given, free = (x, z, r) => given.every(o => Math.hypot(o.x - x, o.z - z) > (o.kind === 'tree' ? r : Math.min(r, 5)))
            const blooms = (x, z) => { let a = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) a += m.data[((Math.round(z + m.size / 2) + j) * m.n + Math.round(x + m.size / 2) + i) * 4 + 1] ?? 0; return a / 49 }
            let f = [0, 0], best = -1
            for (let x = -230; x < 230; x += 3) for (let z = -230; z < 230; z += 3) { if (l.height(x, z) < 1.5 || !free(x, z, 13)) continue; const v = blooms(x, z) - Math.hypot(x, z) * 0.12 + ([4, 8, 13, 19].every(d => free(x + Math.sin(YAW) * d, z - Math.cos(YAW) * d, 8)) ? 60 : 0); if (v > best) { best = v; f = [x, z] } }
            console.log('flower at', f, 'blooms', blooms(...f))
            marks.flower = {x: f[0], z: f[1], y: l.height(...f) + 0.35}
            marks.yaw = YAW
            plan()
            // (each sound with its moment, and from how far it is heard: film-sound.mjs makes them again)
            film.heard = []
            const {sounds} = I()
            sounds.play = (id, x, z, vol = 1) => { film.heard.push([+film.at.toFixed(3), id, vol, x === undefined ? 0 : Math.hypot(x - controls._at.x, z - controls._at.z), controls._at.dist]) }
            for (const svg of Object.values(D)) if (svg) film.drawn(svg)
            film.hold()
            await film.rest(300)
            return LONG
        },
        species: () => I().game.nature.species(),
        async run(a, n, every, begin, quality) {
            const got = []
            for (let k = a; k < a + n; k++) {
                const t = film.at = k / 60
                S()._d.time.set(curve(light.filter(([s]) => (s >= 39.88) === (t >= 39.88)), t, true) % 24, curve(year, t, true) % 4)
                I().table.find('sun-light').settings.side.value = SIDE + curve(side, t)
                const c = [...cams].reverse().find(o => t >= o.from) ?? cams[0]
                camera(c.keys, t)
                I().viewer.scene.mainCamera.updateMatrixWorld(true)
                let busy = false
                for (const o of does_) { if (o.done) continue; if (work(o, t)) { busy = true; break } }
                // (as the hand lets go the sandbox gives the view back to the map's own controls: here it is the film's)
                I().controls.on = false
                const next = does_.find(o => !o.done), soon = next && next.from - t < 1.6 && does_.some(o => o.done) && next.from - Math.max(...does_.filter(o => o.done).map(o => o.to)) < 1.6
                hand.shown += ((busy || soon ? 1 : 0) - hand.shown) * 0.14
                hand.press += ((does_.some(o => o.down && !o.done) ? 1 : 0) - hand.press) * 0.3
                film.tick(1000 / 60)
                if (k % 3 === 0) await film.rest(0)
                if (k >= begin && (k - begin) % every === 0) { film.paint(t, {titles, dark: curve(dark, t)}); got.push([k, await film.shot(quality)]) }
            }
            return got
        },
    })
    void clamp; void soft; void send; void brush
})()
