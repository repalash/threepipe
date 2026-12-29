// What a film is made with, inside the page: a camera on one curve, a hand that works as a hand does (the sandbox's own, by its pointer),
// a sun and a year that go where they are told, and the picture with the hand and a few words over it.
(() => {
    const {film} = window, W = 1920, H = 1080, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, soft = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10) }
    /** seeded: the same film each time */
    let seed = 7
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    /** through [time, value] places without a stop between, still at both ends (or not: `runs`) */
    const curve = (keys, t, runs = false) => {
        const n = keys.length
        if (n === 1 || t <= keys[0][0]) return keys[0][1]
        if (t >= keys[n - 1][0]) return keys[n - 1][1]
        let k = 0
        while (t > keys[k + 1][0]) k++
        const slope = i => { if (i === 0 || i === n - 1) return runs ? (i ? (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]) : (keys[1][1] - keys[0][1]) / (keys[1][0] - keys[0][0])) : 0; const a = (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]), b = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b) }
        const [t0, a] = keys[k], [t1, b] = keys[k + 1], h = t1 - t0, u = (t - t0) / h, m0 = slope(k) * h, m1 = slope(k + 1) * h
        return (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * m0 + (-2 * u ** 3 + 3 * u * u) * b + (u ** 3 - u * u) * m1
    }
    const I = () => window.__items, land = () => I().field.land

    /** keys: [time, {x, z, up (over the ground there, or `y`), dist, yaw, pitch, fov}]. Near and far go by a factor; where it looks goes with it */
    const camera = (keys, t) => {
        const of = (n, f = v => v) => curve(keys.map(([s, k]) => [s, f(k[n])]), t), d = Math.exp(of('dist', Math.log)), c = I().controls, cam = I().viewer.scene.mainCamera
        let k = 0
        while (k < keys.length - 2 && t > keys[k + 1][0]) k++
        const a = keys[k][1], b = keys[k + 1]?.[1] ?? a, far = Math.abs(Math.log(b.dist / a.dist)) > 0.9, by = far ? clamp((d - a.dist) / (b.dist - a.dist)) : 0
        const at = {x: far ? mix(a.x, b.x, by) : of('x'), z: far ? mix(a.z, b.z, by) : of('z'), dist: d, yaw: of('yaw'), pitch: of('pitch')}, y = far ? mix(a.y, b.y, by) : of('y')
        c.on = false
        c.over = undefined
        c._flight = null
        Object.assign(c._at, at)
        Object.assign(c.goal, at)
        c._y = y
        const fov = of('fov', v => v ?? 20)
        if (Math.abs(cam.fov - fov) > 1e-4) { cam.fov = fov; cam.updateProjectionMatrix() }
        c._apply()
        // (nothing of the ground in the lens)
        const p = cam.position, over = land().height(p.x, p.z) + 0.22
        if (p.y < over) { p.y = over; cam.setDirty() }
    }

    // ── the hand
    const send = (type, [x, y], o = {}) => I().viewer.canvas.dispatchEvent(new PointerEvent(type, {clientX: x, clientY: y, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, ...o}))
    const page = (x, y, z) => I().sandbox._dot(x, y, z)
    const radius = r => { const s = I().sandbox._shaper, far = Math.max(I().controls.distance * s._tan, 1.5) * 1.5; s.size = Math.log(r / 0.04 / far) / Math.log(15) }
    const hand = {at: [W * 0.7, H * 1.05], shown: 0, press: 0, word: null, wordAt: 0}
    /** a thing to do with the hand: when, with what, along which way (land), and how */
    const does = o => ({...o, begun: false, down: false, done: false, high: null})
    const work = (o, t) => {
        const S = I().sandbox
        if (t < o.from - (o.lead ?? 0.9) || o.done) return false
        if (!o.begun) { o.begun = true; o.was = [...hand.at]; o.take?.(S); if (o.shape) { S._shaper.stop(); S._adds = S._tool = null; S._picked = null; S._hand(null); S._brush.hide(); S._shaper.how = o.shape; I().field.ready() } if (typeof o.way === 'function') o.way = o.way(); if (!o.same) { hand.word = o.word ? {...o.word} : null; hand.wordAt = t } }
        if (o.shape) { radius(typeof o.r === 'function' ? o.r((t - o.from) / (o.to - o.from)) : o.r); S._shaper.strength = o.much ?? 0.5; if (o.high_) S._shaper.high = o.high_ }
        const u = clamp((t - o.from) / (o.to - o.from)), way = o.way, k = (o.even ? u : soft(u) * 0.6 + u * 0.4) * (way.length - 1), i = Math.min(way.length - 2, Math.floor(k)), wayAt = way.length === 1 ? way[0] : [0, 1].map(n => curve(way.map((q, j) => [j, q[n]]), k, true))
        void i
        // (it stays where it is on the screen while the ground comes up under it)
        o.high ??= land().height(...way[0])
        if (!o.down && t < o.from) o.high = land().height(...way[0])
        const y = o.follow ? land().height(...wayAt) : Math.max(land().water?.level ?? -99, o.high), to = page(wayAt[0], y, wayAt[1])
        if (t < o.from) { const q = soft(1 - (o.from - t) / (o.lead ?? 0.9)); hand.at = [mix(o.was[0], to[0], q), mix(o.was[1], to[1], q) - Math.sin(q * Math.PI) * 26] } else hand.at = to
        send('pointermove', hand.at)
        if (!o.down && t >= o.from) { o.down = true; send('pointerdown', hand.at) }
        if (o.down && t >= o.to) { send('pointerup', hand.at); o.done = true; o.after?.(S) }
        return true
    }

    // ── the picture
    const out = Object.assign(document.createElement('canvas'), {width: W, height: H}), g = out.getContext('2d', {alpha: false}), pictures = new Map()
    const drawn = svg => { if (!pictures.has(svg)) { const i = new Image(); i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="96" height="96"><style>.l{fill:none;stroke:#24382e;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.w{fill:none;stroke:#fff;stroke-width:1.6;stroke-linecap:round}</style>${svg}</svg>`); pictures.set(svg, i) } return pictures.get(svg) }
    const shape = new Path2D('M0 0 L0 22.5 L5.4 17.6 L9 25.6 L13 23.8 L9.500 16 L16.500 15.400 Z')
    const pointer = (t) => {
        if (hand.shown < 0.01) return
        g.save()
        g.globalAlpha = hand.shown
        g.translate(...hand.at)
        const s = 1.35 * (film.large ?? 1) * (1 - 0.1 * hand.press)
        g.scale(s, s)
        g.shadowColor = 'rgba(10,30,25,.45)'; g.shadowBlur = 8; g.shadowOffsetY = 3
        g.fillStyle = '#fffdf6'; g.fill(shape)
        g.shadowColor = 'transparent'
        g.lineWidth = 1.7; g.lineJoin = 'round'; g.strokeStyle = '#20342b'; g.stroke(shape)
        g.restore()
        const tag = I().sandbox._shaper._tag, text = tag.hidden ? '' : tag.lastElementChild.textContent
        if (text) { g.save(); g.globalAlpha = hand.shown; const Z = film.large ?? 1, [x, y] = hand.at; g.translate(x, y); g.scale(Z, Z); g.translate(-x, -y); g.font = '600 23px "Avenir Next", system-ui, sans-serif'; const w = g.measureText(text).width + 26; g.fillStyle = '#fffdf4'; g.shadowColor = 'rgba(10,30,25,.3)'; g.shadowBlur = 12; g.shadowOffsetY = 3; g.beginPath(); g.roundRect(x + 30, y - 46, w, 38, 19); g.fill(); g.shadowColor = 'transparent'; g.fillStyle = '#20342b'; g.textBaseline = 'middle'; g.fillText(text, x + 43, y - 26); g.restore() }
        void t
    }
    /** the brush in the hand: its drawing and its name, below */
    const word = (t, much) => {
        const o = hand.word
        if (!o || much < 0.01) return
        const e = clamp((t - hand.wordAt) / 0.35), k = 1 - (1 - e) ** 3, y = H - 96 + (1 - k) * 26
        g.save()
        g.globalAlpha = k * much
        const Z = film.large ?? 1
        g.translate(W / 2, y); g.scale(Z, Z); g.translate(-W / 2, -y)
        g.font = '600 30px "Avenir Next", system-ui, sans-serif'
        const w = g.measureText(o.name).width + 118, x = (W - w) / 2
        g.fillStyle = '#fffdf4'; g.shadowColor = 'rgba(10,30,25,.28)'; g.shadowBlur = 24; g.shadowOffsetY = 6
        g.beginPath(); g.roundRect(x, y - 36, w, 72, 22); g.fill()
        g.shadowColor = 'transparent'
        const i = drawn(o.svg)
        if (i.complete) { g.save(); g.beginPath(); g.roundRect(x + 14, y - 25, 50, 50, 12); g.clip(); g.drawImage(i, x + 14, y - 25, 50, 50); g.restore() }
        g.fillStyle = '#20342b'; g.textBaseline = 'middle'; g.fillText(o.name, x + 82, y + 1)
        g.restore()
    }
    /** the round grips on a home (handles.ts draws them on the page, not in the picture) */
    const ARROW = new Path2D('M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5')
    const grips = () => {
        const grip = I().sandbox._grips
        if (!grip || grip._layer.hidden) return
        for (const q of grip._grips) {
            // (`film.only`: just the one that is pulled, and what it says)
            const one = film.only && film.only.of === q.el.dataset.grip
            if (film.only ? !one : q.el.hidden) continue
            const on = one || grip._drag?.g === q, R = (on ? 27 : 23), box = q.spec.color === '#126bc0'
            g.save()
            g.globalAlpha = grip._drag && !on ? 0.35 : 1
            g.translate(q.x, q.y)
            g.shadowColor = 'rgba(10,30,25,.35)'; g.shadowBlur = 10; g.shadowOffsetY = 3
            g.fillStyle = q.spec.icon === 'chip' ? '#e9c878' : q.spec.color
            g.beginPath(); if (box) g.roundRect(-R, -R, 2 * R, 2 * R, 13); else g.arc(0, 0, q.spec.icon === 'chip' ? R * 0.62 : R, 0, 7); g.fill()
            g.shadowColor = 'transparent'; g.lineWidth = 3.4; g.strokeStyle = '#fffdf4'; g.stroke()
            if (q.spec.icon === 'arrow') { g.rotate(Math.atan2(q.dir[1], q.dir[0])); const z = R / 15; g.scale(z, z); g.translate(-12, -12); g.lineWidth = 2.3; g.lineCap = g.lineJoin = 'round'; g.stroke(ARROW) }
            g.restore()
        }
        const said = film.only ? grip._grips.find(q => q.el.dataset.grip === film.only.of) : !grip._tip.hidden && grip._drag?.g
        if (said) { const q = said, text = film.only?.text ?? grip._tip.textContent; g.save(); g.font = '600 32px "Avenir Next", system-ui, sans-serif'; const w = g.measureText(text).width + 44; g.fillStyle = '#11291ff2'; g.beginPath(); g.roundRect(q.x - w / 2, q.y - 104, w, 58, 16); g.fill(); g.fillStyle = '#fffdf6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, q.x, q.y - 74); g.restore() }
    }
    const title = (o, t) => {
        const a = clamp((t - o.from) / (o.in ?? 0.9)), b = clamp((o.to - t) / (o.out ?? 0.7)), k = soft(a) * soft(b)
        if (k < 0.005) return
        g.save()
        g.globalAlpha = k
        g.textAlign = 'center'
        g.fillStyle = '#fffdf4'
        g.shadowColor = 'rgba(6,34,44,.55)'; g.shadowBlur = 34
        for (const l of o.lines) { g.font = l.font; g.letterSpacing = l.space ?? '0px'; g.fillText(l.text, W / 2, l.y + (1 - soft(a)) * 16) }
        g.restore()
    }
    /** the picture as it is now, over the `n` before it in the same frame: what moves fast is drawn out a little, as a lens does */
    const expose = n => { g.save(); g.imageSmoothingQuality = 'high'; g.globalAlpha = 1 / (n + 1); g.drawImage(I().viewer.canvas, 0, 0, W, H); g.restore() }
    const paint = (t, o) => {
        if (!o.exposed) expose(0)
        if (o.dark) { g.save(); g.globalAlpha = clamp(o.dark); g.fillStyle = '#04141a'; g.fillRect(0, 0, W, H); g.restore() }
        for (const q of o.titles ?? []) title(q, t)
        grips()
        o.under?.(g)
        word(t, hand.shown)
        pointer(t)
    }
    const shot = quality => new Promise(r => out.toBlob(b => { const f = new FileReader(); f.onload = () => r(f.result.slice(f.result.indexOf(',') + 1)); f.readAsDataURL(b) }, 'image/jpeg', quality))
    Object.assign(film, {W, H, clamp, mix, soft, curve, camera, does, work, hand, send, page, drawn, paint, expose, shot, random, land, out})
})()
