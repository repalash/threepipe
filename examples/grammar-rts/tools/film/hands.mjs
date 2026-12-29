// The film of one who plays: half a minute at the sandbox, and nothing happens in it that the pointer does not do. They look through the maps
// and stop at the sea; raise an island, set down one small house, pull it into a farm, need more room and make it; raise a mountain in front of
// it (oops), take it back; cliffs, a bay, trees; neighbours, one of them in a single room, and a road; snow, only to see it; and the evening, when
// the windows light up in what they made. The words are theirs. Times in seconds, played a little faster (`SWING`).
(() => {
    const {film} = window, {camera, does, work, hand, curve, soft, mix, clamp, W, H} = film, I = () => window.__items, S = () => I().sandbox
    const SWING = 0.925, LONG = 32.8, Q = Math.PI / 2, pace = [[0, 1], [2.4, 4], [4.8, 2], [9, 3], [10.6, 2], [13.5, 3], [15, 1], [15.6, 3], [20.3, 2], [25, 1]]
    const at = (list, t) => { let v = list[0][1]; for (const [s, o] of list) if (t >= s - 1e-6) v = o; return v }
    const ROOM = {wide: 9, deep: 9, 'h.width': 4.4, 'h.depth': 4.3, 'h.height': 2.2, 'h.rise': 2.6, 'h.floors': 1}, SEEDS = {Home: 1, seed: 8, 'h.seed': 13}
    const F = () => I().field, live = () => S()._live, m = v => Math.round(v) + ' m'
    const dock = {}, lands = {}
    let now = {...ROOM}, spot = {x: 0, z: 0, rot: 0}, ISLE = spot, home = null, SIDE = 0, acts = [], clicks = [], season = 1.35, hour = 10, only = null, slide = null, trees = []

    // ── what is pulled: from when to when, by which grip, and to what
    const PULLS = [
        {from: 6.2, to: 7, of: 'cottage-plot.wide', to_: {wide: 28}}, {from: 7.2, to: 7.8, of: 'cottage-plot.deep', to_: {deep: 20}}, {from: 8, to: 8.6, of: 'cottage.width', to_: {'h.width': 9, 'h.depth': 5.8, 'h.height': 2.6, 'h.rise': 3.4}, last: true},
        {from: 10.8, to: 11.6, of: 'cottage-plot.wide', to_: {wide: 46}}, {from: 11.8, to: 12.4, of: 'cottage-plot.deep', to_: {deep: 38}}, {from: 12.6, to: 13.1, of: 'cottage.width', to_: {'h.width': 13, 'h.depth': 7, 'h.rise': 4.4, 'h.floors': 2}, last: true},
        {from: 22.6, to: 23.1, of: 'cottage-plot.wide', to_: {wide: 9, deep: 9}}, {from: 23.25, to: 23.7, of: 'cottage.width', to_: {'h.width': 4.4, 'h.depth': 4.3, 'h.height': 2.2, 'h.rise': 2.6}, last: true},
    ]
    /** the maps one looks through first */
    const LANDS = [{from: 0, land: 'canyon', x: -126, z: 180, rot: 2, hour: 10.4}, {from: 0.55, land: 'delta', x: -90, z: -44, rot: 3, hour: 9.6}, {from: 1.1, land: 'pass', x: -126, z: -62, rot: 3, hour: 10.6, year: 3.5}, {from: 1.65, land: 'cliffs', x: 172, z: 118, rot: 1, hour: 11, to: 2.2}]
    /** who comes to live there too: where (from the first house), how turned, and their houses' numbers */
    const NEIGHBOURS = [[52, -14, 0, {seed: 21, 'h.seed': 5}], [70, -10, 0, {seed: 34, 'h.seed': 22, 'h.width': 8}], [50, 8, 0, {seed: 5, 'h.seed': 40}], [70, 12, 0, {seed: 13, 'h.seed': 9}]].map(([x, z, rot, more]) => ({x, z, rot, look: {wide: 14, deep: 14, 'h.width': 7, 'h.depth': 5, 'h.height': 2.4, 'h.rise': 3, 'h.floors': 1, ...more}}))
    const step = async(n = 1) => { for (let k = 0; k < n; k++) { film.tick(1000 / 60); if (k % 3 === 0) await film.rest(0) } }
    const made = async() => { for (let n = 0; n < 400 && live().busy; n++) await film.rest(4) }
    /** its numbers, put where the grips put them */
    const put = to => { now = {...now, ...to}; const own = S()._gripped?.own; if (!own) return; for (const [k, v] of Object.entries(to)) { const s = k.startsWith('h.') ? own.get('cottage').settings[k.slice(2)] : own.get('cottage-plot').settings[k]; s.value = v } S()._grips._project(true) }
    const looksOf = o => ({...SEEDS, ...o})
    const nothing = () => { const s = S(); s._adds = s._tool = null; s._hand(null); s._brush.hide(); s._shaper.stop(); s._pick(null); I().game.hanging.hold(null) }
    /** the home there is taken by its grips */
    const grab = async(where = spot) => {
        const s = S(); nothing()
        home = I().game.play.state.houses.filter(h => h.looks?.Home).sort((a, b) => Math.hypot(a.x - where.x, a.z - where.z) - Math.hypot(b.x - where.x, b.z - where.z))[0]
        if (!home) { console.log('no home at', spot.x, spot.z); return }
        for (let n = 0; n < 600 && !I().game.town.has(home); n++) { await step(); await film.rest(5) }
        s._pick(home.id)
        for (let n = 0; n < 900 && !(s._gripped && live().ready); n++) { await step(); await film.rest(5) }
        if (!s._grips.shown) s._grips._plainly()
        await step(4)
        await made()
        live().calm = false
    }
    const carved = async() => { const f = F(), K = f.rocks; K.rests = false; for (let n = 0; n < 6000 && K.waits; n++) { K.step(f.land, k => f.moved(k), {x: spot.x, z: spot.z}, f.land.water?.level ?? -1e9); if (K.waits) await film.rest(0) } K.rests = true; I().viewer.renderManager.resetShadows(); I().viewer.setDirty(); film.tick(0.01) }
    /** a home in the hand, its plot and all, with these numbers */
    const holds = async(look, rot, where = spot) => { nothing(); const s = S(); s._home = looksOf(look); s._adds = {type: 'house', home: true}; s._turn = rot; s._angle0 = rot; s._spread = 0; for (let n = 0; n < 500 && (n < 2 || !I().game.town._ghostOf.endsWith('true')); n++) { s._hand('house', where.x, where.z); await step(); await film.rest(8) } }
    const takes = {
        trees: wide => () => { nothing(); const s = S(); s._adds = {grows: 'tree', looks: trees}; s._spread = wide; s._thick = 0.8 },
        ground: (tool, wide) => () => { nothing(); const s = S(); s._tool = tool; s._wide = wide },
    }

    // ── the tools, below: the hand takes each from there
    const TOOLS = ['Maps', 'Undo', 'Cottage', 'Raise', 'Dig', 'Flatten', 'Cliff', 'Trees', 'Road', 'Time'], TILE = 96, GAP = 14
    let tool = 'Maps', poppedAt = -9, strip = 1
    const rowOf = n => { const w = n * TILE + (n - 1) * GAP; return k => W / 2 - w / 2 + k * (TILE + GAP) + TILE / 2 }
    const DOCK_Y = H - 84, MAP = [168, 106], tileAt = name => [rowOf(TOOLS.length)(TOOLS.indexOf(name)) + 8, DOCK_Y + 14]
    const MAPS = ['canyon', 'delta', 'pass', 'cliffs', 'islands'], mapAt = id => [W / 2 + (MAPS.indexOf(id) - (MAPS.length - 1) / 2) * (MAP[0] + 18) + 10, H - 236]
    const picture = (g, p, x, y, w, h, r) => { if (!p) return; const pw = p.naturalWidth || p.width, ph = p.naturalHeight || p.height; if (!pw) return; const k = Math.max(w / pw, h / ph), a = w / k, b = h / k; g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); g.drawImage(p, (pw - a) / 2, (ph - b) / 2, a, b, x, y, w, h); g.restore() }
    const card = (g, x, y, w, h, r) => { g.fillStyle = '#fffdf4'; g.shadowColor = 'rgba(10,30,25,.30)'; g.shadowBlur = 26; g.shadowOffsetY = 7; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.shadowColor = 'transparent' }
    const bar = (g, t) => {
        const much = soft((t < 28.6 ? 1 : 1 - (t - 28.6) / 0.4))
        if (much < 0.01) return
        g.save(); g.globalAlpha = much; g.translate(0, (1 - much) * 60)
        const x = rowOf(TOOLS.length), full = TOOLS.length * (TILE + GAP) - GAP + 32
        card(g, W / 2 - full / 2, DOCK_Y - TILE / 2 - 14, full, TILE + 28, 30)
        TOOLS.forEach((n, k) => {
            const on = n === tool, pop = on ? 1 + 0.16 * Math.max(0, 1 - (t - poppedAt) / 0.28) : 1, s = TILE * pop
            g.fillStyle = on ? '#dff0d0' : '#f4f0e2'; g.beginPath(); g.roundRect(x(k) - s / 2, DOCK_Y - s / 2, s, s, 20); g.fill()
            if (on) { g.lineWidth = 5; g.strokeStyle = '#22604a'; g.stroke() }
            picture(g, dock[n], x(k) - s * 0.42, DOCK_Y - s * 0.42, s * 0.84, s * 0.84, 14)
        })
        strip += ((t < 2.45 ? 1 : 0) - strip) * 0.2
        if (strip > 0.01) {
            const w = MAPS.length * (MAP[0] + 18) - 18 + 36, up = (1 - strip) * 40, y = H - 236 + up
            g.globalAlpha = much * strip
            card(g, W / 2 - w / 2, y - MAP[1] / 2 - 18, w, MAP[1] + 36, 28)
            MAPS.forEach((id, k) => { const cx = W / 2 + (k - (MAPS.length - 1) / 2) * (MAP[0] + 18), on = id === (spot.land ?? 'islands'); picture(g, lands[id], cx - MAP[0] / 2, y - MAP[1] / 2, MAP[0], MAP[1], 16); if (on) { g.lineWidth = 6; g.strokeStyle = '#22604a'; g.beginPath(); g.roundRect(cx - MAP[0] / 2, y - MAP[1] / 2, MAP[0], MAP[1], 16); g.stroke() } })
            g.globalAlpha = much
        }
        if (slide) {
            const w = 860, y = H - (strip > 0.3 ? 372 : 236), x0 = W / 2 - w / 2, k = slide.k
            card(g, x0 - 34, y - 44, w + 68, 88, 28)
            g.font = '600 30px "Avenir Next", system-ui, sans-serif'; g.fillStyle = '#20342b'; g.textBaseline = 'middle'; g.fillText(slide.name, x0, y + 1)
            const a = x0 + 150, b = x0 + w - 130
            g.lineCap = 'round'; g.lineWidth = 12; g.strokeStyle = '#d8d4c4'; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke(); g.strokeStyle = '#22604a'; g.beginPath(); g.moveTo(a, y); g.lineTo(mix(a, b, k), y); g.stroke()
            g.fillStyle = '#22604a'; g.beginPath(); g.arc(mix(a, b, k), y, 20, 0, 7); g.fill()
            g.fillStyle = '#20342b'; g.textAlign = 'right'; g.fillText(slide.says, x0 + w, y + 1); g.textAlign = 'left'
        }
        g.restore()
    }
    const knob = () => { const w = 860, y = H - (strip > 0.3 ? 372 : 236), x0 = W / 2 - w / 2; return [mix(x0 + 150, x0 + w - 130, slide.k), y + 6] }
    const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter']
    /** the sliders the hand draws: the season, there and back; the hour */
    const SLIDES = [
        {from: 25.35, to: 27, name: 'Season', of: 4, by: u => curve([[0, 1.35], [0.42, 3.5], [0.58, 3.5], [1, 1.35]], u), set: v => { season = v }, says: v => SEASONS[Math.floor(v) % 4]},
        {from: 27.25, to: 28.5, name: 'Hour', of: 24, by: u => mix(10, 19.2, soft(u) * 0.6 + u * 0.4), set: v => { hour = v }, says: v => `${Math.floor(v)}:${String(Math.floor(v % 1 * 60)).padStart(2, '0')}`},
    ]

    // ── from where one looks, about the home
    const V = (x, z, y, dist, yaw, pitch) => ({x, z, y, dist, yaw, pitch, fov: 26})
    const isle = [
        [2.2, V(0, 0, 1, 104, 1.1, 0.34)], [4, V(0, 0, 3, 86, 0.95, 0.38)], [5, V(0, 0, 4, 58, 0.75, 0.38)], [5.8, V(0, -1, 7, 37, 0.6, 0.34)], [6.3, V(0, -1, 7, 42, 0.52, 0.42)], [7.6, V(0, 0, 5, 62, 0.42, 0.5)], [8.8, V(0, 0, 5, 68, 0.5, 0.5)], [10.4, V(0, 0, 5, 122, 0.66, 0.58)], [13.2, V(0, 0, 5, 122, 0.56, 0.5)],
        [14.6, V(0, -4, 6, 128, 0.46, 0.34)], [15.6, V(0, 2, 6, 134, 0.42, 0.42)], [17, V(-4, 2, 5, 138, 0.52, 0.46)], [19, V(4, 0, 5, 142, 0.4, 0.48)], [20.2, V(28, 0, 5, 156, 0.2, 0.52)], [21.6, V(44, 0, 5, 128, 0.12, 0.5)], [22.5, V(66, 8, 5, 62, 0.1, 0.5)], [23.7, V(68, 9, 5, 48, 0.16, 0.44)], [25, V(36, 0, 5, 146, 0.24, 0.46)], [27.2, V(34, 2, 5, 158, 0.36, 0.4)], [28.4, V(20, 0, 6, 120, 0.42, 0.3)],
        [29.4, V(2, -6, 6, 30, 0.42, 0.16)], [30, V(2.4, -6, 6, 27, 0.4, 0.15)], [31.4, V(34, 0, 12, 132, 0.32, 0.32)], [32.8, V(34, 0, 12, 140, 0.28, 0.32)],
    ]
    const look = t => {
        const turn = keys => keys.map(([s, k]) => [s, {...k, x: spot.x + k.x, z: spot.z + k.z, yaw: k.yaw + spot.rot * Q}]), l = LANDS.find(q => t >= q.from && t < (q.to ?? q.from + 0.55))
        if (l) { const k = {...V(0, 2, spot.y + 3, 146 - 14 * (t - l.from), 0.46 + 0.1 * (t - l.from), 0.36)}; camera(turn([[0, k], [1, k]]), 0) } else camera(turn(isle), t)
        S()._d.time.set((l ? l.hour : hour) % 24, l ? l.year ?? 1.35 : season)
        I().table.find('sun-light').settings.side.value = SIDE + (l ? spot.rot * 90 : 0)
        I().viewer.scene.mainCamera.updateMatrixWorld(true)
    }

    // ── what the hand takes from below, and where it presses
    const toolNow = name => { tool = name }
    const plan = () => {
        const c = [ISLE.x, ISLE.z], P = (x, z) => [c[0] + x, c[1] + z], ring = (r, a0, a1, n) => Array.from({length: n + 1}, (_, k) => { const a = a0 + (a1 - a0) * k / n; return P(Math.cos(a) * r, Math.sin(a) * r) })
        const N = NEIGHBOURS.map(n => ({...n, x: c[0] + n.x, z: c[1] + n.z})), roof = (q, up) => () => film.page(q.x, F().land.height(q.x, q.z) + up, q.z - 2.4), 
            // (the nearest place to it where it can stand)
            flat = (x, z) => { for (let q = 0; q < 26; q += 2) for (let a = 0; a < 6.28; a += q ? 0.4 : 7) { const f = S()._edit.fit('house', x + Math.cos(a) * q, z + Math.sin(a) * q, 0, 0, undefined, false, [7, 7]); if (!f.no) return f } return {x, z, no: 'nowhere'} }
        clicks = [
            ...LANDS.slice(1).map(l => ({at: l.from, to: () => mapAt(l.land), does: () => arrive(l)})), {at: 2.2, to: () => mapAt('islands'), does: () => arrive({...ISLE, from: 2.2, land: undefined})},
            {at: 2.5, to: () => tileAt('Raise'), does: () => toolNow('Raise')}, {at: 4.05, to: () => tileAt('Flatten'), does: () => toolNow('Flatten')}, {at: 5, to: () => tileAt('Cottage'), does: async() => { toolNow('Cottage'); await holds(ROOM, 0) }},
            {at: 6, to: roof(ISLE, 1.4), does: async() => { now = {...ROOM}; await grab() }}, {at: 8.9, to: () => tileAt('Flatten'), does: () => { nothing(); toolNow('Flatten') }}, {at: 10.6, to: roof(ISLE, 2), does: async() => { toolNow('Cottage'); await grab() }},
            {at: 13.4, to: () => tileAt('Raise'), does: () => { nothing(); toolNow('Raise') }}, {at: 15.1, to: () => tileAt('Undo'), does: async() => { toolNow('Undo'); S()._shaper.stop(); S()._undo(); await step(6) }},
            {at: 15.5, to: () => tileAt('Cliff'), does: () => toolNow('Cliff')}, {at: 16.8, to: () => tileAt('Dig'), does: () => toolNow('Dig')}, {at: 17.9, to: () => tileAt('Trees'), does: () => toolNow('Trees')}, {at: 19.1, to: () => tileAt('Flatten'), does: () => { nothing(); toolNow('Flatten') }},
            {at: 20.3, to: () => tileAt('Cottage'), does: () => toolNow('Cottage')}, ...N.map((n, k) => ({at: 20.31 + k * 0.5, quiet: true, does: async() => { if (!k) await step(20); const f = flat(n.x, n.z); console.log('neighbour', k, Math.round(f.x - c[0]), Math.round(f.z - c[1]), f.no ?? ''); Object.assign(n, {x: f.x, z: f.z}); await holds(n.look, n.rot, n) }})),
            {at: 22.4, to: roof(N[3], 1.6), does: async() => { now = {...N[3].look}; await grab(N[3]) }}, {at: 24.02, to: () => tileAt('Road'), does: () => { nothing(); toolNow('Road') }},
            {at: 25.1, to: () => tileAt('Time'), does: () => { nothing(); toolNow('Time') }},
        ].sort((a, b) => a.at - b.at)
        acts = [
            does({from: 2.72, to: 3.9, lead: 0.2, shape: 'raise', r: 23, much: 0.29, way: [P(-9, 6), P(9, 8), P(9, -8), P(-9, -8), P(-7, 6), P(7, 5), P(0, 0)]}),
            does({from: 4.25, to: 4.8, lead: 0.18, shape: 'flatten', r: 17, much: 1, way: [P(0, 0), P(-12, 6), P(4, 11), P(13, 2), P(6, -11), P(-10, -9)]}),
            does({from: 5.35, to: 5.37, lead: 0.33, way: [P(0, 0)], follow: true}),
            does({from: 9.1, to: 10.4, lead: 0.18, shape: 'flatten', r: 18, much: 1, way: [P(0, -9), ...ring(26, -Q, 7 * Q, 36)]}),
            // (oops)
            does({from: 13.6, to: 14.6, lead: 0.18, shape: 'raise', r: 11, much: 0.8, way: [P(-2, -29), P(4, -28), P(10, -30), P(3, -29)]}),
            does({from: 15.7, to: 16.6, lead: 0.18, shape: 'cliff', r: 9, much: 1, high_: 12, way: [P(-32, 8), P(-26, 26), P(-8, 32), P(14, 30), P(26, 24)]}),
            does({from: 17, to: 17.7, lead: 0.18, shape: 'lower', r: 9, much: 1, way: [P(-6, -46), P(-13, -35), P(-20, -30), P(-30, -25), P(-20, -30), P(-12, -36), P(-26, -33), P(-40, -22)]}),
            does({from: 18.1, to: 18.9, lead: 0.18, take: takes.trees(7), way: [P(-33, 16), P(-16, 33), P(8, 33), P(24, 28)], follow: true}),
            does({from: 19.3, to: 20.1, lead: 0.18, shape: 'flatten', r: 20, much: 1, way: [P(28, -10), P(48, -14), P(68, -12), P(78, 2), P(68, 14), P(50, 10), P(46, -8), P(62, -10), P(72, 4), P(56, 8)]}),
            ...N.map((n, k) => does({from: 20.6 + k * 0.5, to: 20.62 + k * 0.5, lead: 0.27, way: () => [[n.x, n.z]], follow: true})),
            does({from: 24.2, to: 24.92, lead: 0.17, take: takes.ground('road', 2.6), way: [P(0, -19.5), P(6, -23), P(24, -20), P(36, -10), P(45, -2), P(62, -2), P(62, 15)], follow: true}),
        ]
    }
    const arrive = async l => {
        nothing()
        await S()._d.lands.go(l.land ?? 'islands')
        I().controls.on = false
        spot = l.land ? {...l, y: F().land.height(l.x, l.z)} : ISLE
        look(l.from)
        await film.rest(700)
        await step(30)
        await film.rest(500)
        await carved()
        look(l.from)
        await step(24)
    }
    const says = (from, to, text) => ({from, to, in: 0.15, out: 0.2, lines: [{text, font: '700 88px "Avenir Next", Georgia, serif', y: 170}]})
    const titles = [
        says(0.1, 2.2, 'Where do I start?'), says(2.6, 3.9, 'Here.'), says(5.3, 6.6, 'One little house.'), says(7, 8.7, 'With a farm.'), says(8.95, 11, 'Needs more room.'), says(14.3, 15.15, 'Oops.'), says(15.9, 18.6, 'Better.'), says(19.4, 22, 'Some neighbours.'), says(22.6, 24, 'This one likes it small.'), says(25.4, 26.9, 'What if it snows?'),
        {from: 30.7, to: 99, in: 0.5, lines: [{text: 'What will you make?', font: '700 104px "Avenir Next", Georgia, serif', y: 210}, {text: 'EVERYTOWN', font: '700 72px "Avenir Next", Georgia, serif', y: 312, space: '16px'}, {text: 'everytown.app.teenyapp.com', font: '600 40px "Avenir Next", Georgia, serif', y: 374, space: '2px'}]},
    ]
    const had = p => Object.fromEntries(Object.keys(p.to_).map(k => [k, now[k]])), gripOf = name => S()._grips._grips.find(q => q.el.dataset.grip === name), regrip = () => { home = I().game.play.state.houses.find(h => h.id === S()._gripped?.id) ?? home }
    const near = (from, to, u) => [mix(from[0], to[0], u), mix(from[1], to[1], u) - Math.sin(u * Math.PI) * 18]
    let pressed = -9
    const world = async t => {
        film.at = t * SWING
        look(t)
        let busy = false
        only = null
        // (what it is at is finished first: nothing is left pressed)
        const open = acts.find(o => o.down && !o.done)
        if (open) { work(open, t); if (!open.done) { busy = true; pressed = t } }
        const pulls = PULLS.some(p => p.had && !p.done)
        // it takes a tool, a map, the home
        if (!busy && !pulls) for (const c of clicks) if (!c.done) {
            const lead = 0.2
            if (c.quiet) { if (t < c.at) break; c.done = true; await c.does(); look(t); continue }
            if (t < c.at - lead) break
            c.was ??= [...hand.at]
            if (t < c.at) { hand.at = near(c.was, c.to(), soft((t - c.at + lead) / lead)); busy = true; break }
            hand.at = c.to()
            c.done = true
            pressed = poppedAt = t
            film.heard.push([+film.at.toFixed(3), 'picking-sound', 0.7, 0, 60])
            // (what follows takes a moment to be made: the film waits)
            const before = hand.shown
            await c.does()
            hand.shown = before
            look(t)
            busy = true
            break
        }
        // it pulls
        for (const p of PULLS) if (!busy && !p.done && t >= p.from - 0.2) {
            const g = gripOf(p.of)
            if (!g) break
            if (t < p.from) { p.was ??= [...hand.at]; hand.at = near(p.was, [g.x, g.y], soft((t - p.from + 0.2) / 0.2)); busy = true; break }
            p.had ??= had(p)
            if (!S()._gripped) { console.log('let go of', p.of, 'at', t.toFixed(1)); p.done = true; break }
            const u = clamp((t - p.from) / (p.to - p.from)), e = soft(u) * 0.7 + u * 0.3
            put(Object.fromEntries(Object.entries(p.to_).map(([k, v]) => [k, k === 'h.floors' ? u > 0.5 ? v : p.had[k] : mix(p.had[k], v, e)])))
            hand.at = [g.x, g.y]
            pressed = t
            only = {of: p.of, text: m(now[p.of.endsWith('plot.wide') ? 'wide' : p.of.endsWith('deep') ? 'deep' : 'h.width'])}
            busy = true
            if (u >= 1) { p.done = true; if (p.last && S()._gripped) { S()._pulled(); for (let n = 0; n < 500 && (n < 3 || S()._gripped?.waits); n++) { film.tick(0); await film.rest(12) } regrip() } }
            break
        }
        // it draws a slider
        for (const q of SLIDES) if (!busy && !q.done && t >= q.from - 0.24) {
            slide = {name: q.name, k: q.by(0) / q.of, says: q.says(q.by(0))}
            if (t < q.from) { q.was ??= [...hand.at]; hand.at = near(q.was, knob(), soft((t - q.from + 0.24) / 0.24)); busy = true; break }
            const u = clamp((t - q.from) / (q.to - q.from)), v = q.by(u)
            q.set(v)
            slide = {name: q.name, k: v / q.of, says: q.says(v)}
            hand.at = knob()
            pressed = t
            busy = true
            if (u >= 1) q.done = true
            break
        }
        if (slide && !busy && SLIDES.every(q => t < q.from - 0.24 || t > q.to + 0.1)) slide = null
        // it shapes, sets down, plants, draws
        if (!busy) for (const o of acts) if (!o.done && work(o, t)) { if (o.down && !o.done) pressed = t; break }
        film.only = only ?? {}
        I().controls.on = false
        I().game.town._no = 0
        hand.shown += ((t < 28.75 ? 1 : 0) - hand.shown) * 0.12
        hand.press += ((t - pressed < 0.08 ? 1 : 0) - hand.press) * 0.35
        hand.word = null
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
            await film.rest(1200)
            // the pictures of the tools and the maps, as they are in the sandbox's own panel
            const take = async el => { const q = el?.querySelector('img, canvas, svg'); if (!q) return null; if (q.tagName.toLowerCase() === 'svg') { const i = new Image(), c = q.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', 192); c.setAttribute('height', 192); const st = getComputedStyle(q); c.setAttribute('fill', st.fill); c.setAttribute('stroke', st.stroke); c.setAttribute('color', st.color); const own = q.querySelectorAll('*'); c.querySelectorAll('*').forEach((n, k) => { const z = getComputedStyle(own[k]); n.setAttribute('style', `fill:${z.fill};stroke:${z.stroke};stroke-width:${z.strokeWidth};stroke-linecap:${z.strokeLinecap};stroke-linejoin:${z.strokeLinejoin};opacity:${z.opacity}`) }); i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(c.outerHTML); await i.decode().catch(() => {}); return i } if (q.tagName === 'CANVAS') { const c = document.createElement('canvas'); c.width = q.width; c.height = q.height; c.getContext('2d').drawImage(q, 0, 0); return c } await q.decode?.().catch(() => {}); return q }
            const find = name => [...document.querySelectorAll('.s-box button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim() === name || b.textContent.trim() === name)
            for (const [tab, names] of [['build', ['Cottage']], ['ground', ['Raise', 'Dig', 'Flatten', 'Cliff', 'Road']], ['nature', ['Trees']]]) { s._tab = tab; s._draw(); await film.rest(900); for (const n of names) dock[n] = await take(find(n)) }
            dock.Maps = await take(find('Maps'))
            dock.Time = await take(find('Time'))
            dock.Undo = await take(find('Take back'))
            s._mapping = true; s._draw(); await film.rest(2500)
            const {MAPS: all} = await import(new URL('../play/maps/index.js', location.href).href)
            for (const l of all) if (MAPS.includes(l.id)) lands[l.id] = await take(find(l.name))
            s._mapping = false; s._tab = 'ground'; s._draw()
            console.log('pictures', TOOLS.filter(n => !dock[n]).join() || 'all', '/', MAPS.filter(n => !lands[n]).join() || 'all')
            document.querySelector('.s-box').style.visibility = 'hidden'
            Object.assign(p, {_most: () => dots, moved: () => {}, _best: dots, _sharp: dots})
            p._set(dots)
            await F().rocks.hire(8)
            F().rocks.rests = true
            trees = game.nature.species().slice(0, 5)
            await game.nature.ready(trees, 'tree')
            SIDE = I().table.number('sun-light', 'side')
            film.heard = []
            film.at = 0
            const told = s._say.bind(s)
            s._say = text => { console.log(film.at.toFixed(1), 'says:', text); told(text) }
            film.large = 1.5
            sounds.play = (id, x, z, vol = 1) => { film.heard.push([+film.at.toFixed(3), id, vol, x === undefined ? 0 : Math.hypot(x - controls._at.x, z - controls._at.z), controls._at.dist]) }
            const {play} = game, on = play.step.bind(play)
            play.step = dt => { on(dt); for (const q of play.state.people) q.idle = false }
            // open sea, not deep, with islands behind it
            const L = F().land, sea = L.water.level, best = []
            for (let x = -150; x <= 150; x += 6) for (let z = -150; z <= 150; z += 6) { let ok = true, deep = 0, back_ = 0; for (let r = 0; r <= 54 && ok; r += 9) for (let a = 0; a < 6.28; a += 0.4) { const h = L.height(x + Math.cos(a) * r, z + Math.sin(a) * r); if (h > sea - 0.4) { ok = false; break } deep = Math.max(deep, sea - h) } if (!ok) continue; for (let r = 80; r < 220; r += 14) for (let a = -0.4; a < 0.41; a += 0.2) { const X = x - Math.sin(0.5 + a) * r, Z = z + Math.cos(0.5 + a) * r; if (Math.abs(X) < 190 && Math.abs(Z) < 190 && L.height(X, Z) > sea + 1) back_++ } best.push([back_ - deep * 1.5, x, z]) }
            best.sort((a, b) => b[0] - a[0])
            spot = ISLE = {x: best[0][1], z: best[0][2], rot: 0, y: 3}
            film.hold()
            plan()
            spot = ISLE
            look(3)
            // (each thing once before, so that none is waited for)
            await holds(ROOM, 0)
            nothing()
            await film.rest(300)
            await arrive(LANDS[0])
            Object.assign(hand, {shown: 1, at: mapAt('canyon')})
            film.heard = []
            return LONG * SWING
        },
        async run(a, n, every, begin, quality) {
            const got = []
            for (let k = a; k < a + n; k++) {
                const t = k / 60 / SWING, steps = at(pace, t), take = k >= begin && (k - begin) % every === 0, open = Math.ceil(steps / 2)
                for (let i = 0; i < steps; i++) { await world(t + i / steps / 60 / SWING); if (take && i === steps - open && F().rocks.waits) await carved(); if (take && i >= steps - open) film.expose(i - steps + open) }
                if (take) { film.paint(t, {titles, exposed: true, under: g => bar(g, t)}); got.push([k, await film.shot(quality)]) }
            }
            return got
        },
    })
})()
