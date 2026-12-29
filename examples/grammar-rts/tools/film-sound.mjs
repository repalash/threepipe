// The sound of a film: each sound the game made while it was filmed, at its moment, made again by the game's own voice (audio.ts), over its
// outdoors by day and by night, the sea, and a few plucked notes. node …/tools/film-sound.mjs <film.sounds.json> <out.wav> <seconds> [short]
// `short`: with a beat (120 a minute); `over`, `story`: only what happens and the sea, to lie under a piece of music.
import {spawnSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const [from, to, long, kind = ''] = process.argv.slice(2), S = +long, base = process.env.BASE ?? 'http://9233.threepipe.aibox.localhost/examples/grammar-rts/'
const heard = JSON.parse(readFileSync(from, 'utf8'))
const {chromium} = createRequire('/tmp/pw/node_modules/playwright/index.js')('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const page = await browser.newPage()
page.on('pageerror', e => console.log('ERROR', e.stack.slice(0, 300)))
await page.addInitScript({path: new URL('./film/clock.mjs', import.meta.url).pathname})
await page.route('**/film-sound.html', r => r.fulfill({contentType: 'text/html', body: '<!doctype html><title>sound</title>'}))
await page.goto(base + 'film-sound.html')
const data = await page.evaluate(async([list, seconds, at, kind_]) => {
    const S_ = seconds, over = kind_ === 'over' || kind_ === 'story'
    let seed = 11
    Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    const R = 48000, off = new OfflineAudioContext(2, Math.ceil(S_ * R), R)
    let T = 0
    // (the game's sounds begin "now": now is the film's)
    window.AudioContext = function() { return new Proxy(off, {get: (o, k) => { if (k === 'currentTime') return T; if (k === 'state') return 'running'; const v = o[k]; return typeof v === 'function' ? v.bind(o) : v }}) }
    const {Audio} = await import(at + 'audio.js'), {SOUNDS} = await import(at + 'items/sounds.js')
    window.film.hold()
    const a = new Audio(), night = t => (kind_ === 'story' ? t > 22.4 : kind_ ? t > 16.8 && t < 17.8 : t > 59 && t < 62.6) ? 1 : 0
    a.unlock()
    a.setVolumes(0.9, 0.9, over ? 0.15 : 0.55)
    const all = [...list].sort((x, y) => x[0] - y[0])
    for (let k = 0; k < S_ * 50; k++) {
        T = k / 50
        a.setNight(night(T))
        window.film.tick(20)
        while (all.length && all[0][0] <= T) { const [, id, vol, away, far] = all.shift(); a.play(SOUNDS[id], undefined, undefined, vol * Math.max(0.15, 1 - away / (far * 1.4 + 20)) * 0.8) }
    }
    // the sea: two washes of noise that come and go, not together
    const n = R * 7, noise = off.createBuffer(2, n, R)
    for (let c = 0; c < 2; c++) { const d = noise.getChannelData(c); let b = 0; for (let i = 0; i < n; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6 } for (let i = 0; i < R / 2; i++) { const q = i / (R / 2); d[i] = d[i] * q + d[n - R / 2 + i] * (1 - q) } }
    const near = kind_ === 'story' ? [[0, 0.6], [1.8, 0.4], [3.5, 0.25], [12.5, 0.2], [12.7, 0.03], [20.4, 0.03], [20.6, 0.25], [24, 0.4], [S_, 0.4]] : kind_ === 'over' ? [[0, 0.35], [2, 0.2], [4.4, 0.6], [4.9, 0.15], [6.7, 0.45], [6.9, 0.05], [24, 0.1], [S_, 0.2]] : kind_ ? [[0, 0.3], [2, 0.2], [4.6, 0.55], [5, 0.2], [7, 0.4], [7.4, 0.08], [21.7, 0.1], [24, 0.3], [S_, 0.3]] : [[0, 0.02], [6, 0.03], [9.5, 0.16], [22, 0.18], [26, 0.42], [29.4, 0.6], [30.5, 0.16], [36, 0.24], [39.6, 0.42], [41, 0.15], [66, 0.13], [77, 0.24], [S_, 0]]
    for (const [every, high, pan] of [[7.3, 900, -0.35], [9.1, 520, 0.35]]) {
        const s = off.createBufferSource(), f = off.createBiquadFilter(), g = off.createGain(), p = off.createStereoPanner(), way = off.createGain()
        Object.assign(s, {buffer: noise, loop: true, loopEnd: 6.5})
        f.type = 'lowpass'
        g.gain.value = 0.5
        p.pan.value = pan
        for (let t = 0; t < S_; t += 0.1) { const w = 0.5 - 0.5 * Math.cos(t / every * 6.283 + high); f.frequency.setValueAtTime(high * (0.6 + 1.3 * w * w), t); g.gain.setValueAtTime(0.25 + 0.75 * w * w, t) }
        for (const [t, v] of near) way.gain.linearRampToValueAtTime(v * 0.42, t)
        s.connect(f).connect(g).connect(p).connect(way).connect(off.destination)
        s.start()
    }
    // a few notes: a plucked bar with its octave, in D, thicker as more is made
    const out = off.createGain(), echo = off.createDelay(1), back = off.createGain(), dark = off.createBiquadFilter()
    out.gain.value = 0.34
    echo.delayTime.value = 0.42
    back.gain.value = 0.42
    dark.type = 'lowpass'; dark.frequency.value = 2400
    out.connect(off.destination)
    out.connect(echo); echo.connect(dark).connect(back).connect(echo); dark.connect(off.destination)
    const pluck = (t, midi, v, pan = 0) => { if (t < 0 || t > S_ - 1) return; const f = 440 * 2 ** ((midi - 69) / 12), p = off.createStereoPanner(); p.pan.value = pan; p.connect(out); for (const [m, l, d] of [[1, 1, 1.9], [2.001, 0.28, 0.9], [4.02, 0.09, 0.28]]) { const o = off.createOscillator(), g = off.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * l, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0004, t + d); o.connect(g).connect(p); o.start(t); o.stop(t + d + 0.05) } }
    const pad = (t, notes, d, v) => { for (const m of notes) for (const q of [-0.05, 0.05]) { const o = off.createOscillator(), g = off.createGain(), f = off.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = 440 * 2 ** ((m + q - 69) / 12); f.type = 'lowpass'; f.frequency.value = 700; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + d * 0.45); g.gain.linearRampToValueAtTime(0.0001, t + d * 1.25); o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + d * 1.3) } }
    // four chords, four seconds each: D, B minor, G, A (added seconds keep them open)
    const CHORDS = [[50, 57, 62, 66, 69, 76], [47, 54, 62, 66, 69, 73], [43, 55, 59, 62, 69, 74], [45, 52, 59, 64, 69, 73]], BEAT = 0.5
    if (kind_ === 'short') {
        const hit = (t, v, f0 = 150, f1 = 46, d = 0.24) => { const o = off.createOscillator(), g = off.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.09); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + d); o.connect(g).connect(off.destination); o.start(t); o.stop(t + d + 0.02) }
        const hiss = (t, v, d, f, type = 'highpass', rise = 0) => { const q = off.createBufferSource(), g = off.createGain(), b = off.createBiquadFilter(), nb = off.createBuffer(1, Math.ceil((d + rise + 0.05) * R), R), x = nb.getChannelData(0); for (let k = 0; k < x.length; k++) x[k] = Math.random() * 2 - 1; q.buffer = nb; b.type = type; b.frequency.value = f; g.gain.setValueAtTime(rise ? 0.0005 : v, t); if (rise) g.gain.exponentialRampToValueAtTime(v, t + rise); g.gain.exponentialRampToValueAtTime(0.0004, t + rise + d); q.connect(b).connect(g).connect(off.destination); q.start(t) }
        const bass = (t, m, d, v) => { const o = off.createOscillator(), g = off.createGain(), f = off.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 440 * 2 ** ((m - 69) / 12); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(180, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + d); o.connect(f).connect(g).connect(off.destination); o.start(t); o.stop(t + d + 0.02) }
        const ARP = [[62, 66, 69, 74, 78, 81], [59, 62, 66, 71, 74, 78], [55, 59, 62, 67, 71, 74], [57, 61, 64, 69, 73, 76]], ROOT = [38, 35, 31, 33]
        for (let q = 0; q < 21.6 * 4; q++) {
            const t = q / 4, bar = Math.floor(t / 2) % 4, soft = t >= 13.5 && t < 15 || t >= 16.8 && t < 18, arp = ARP[bar], inBar = q % 8
            pluck(t, arp[[0, 2, 4, 3, 5, 4, 2, 3][inBar]] + (t > 18 ? 12 : 0), soft ? 0.24 : 0.36, inBar % 2 ? 0.35 : -0.35)
            if (inBar % 4 === 0 && t > 0.9) pad(t, arp.slice(0, 3), 1, 0.045)
            if (soft) continue
            if (q % 2 === 0) hit(t, 0.62)
            if (q % 4 === 2) { hiss(t, 0.16, 0.13, 1800, 'bandpass'); hiss(t, 0.09, 0.09, 5200) }
            hiss(t + 0.125, 0.035, 0.04, 8000)
            if (q % 2 === 0) bass(t, ROOT[bar], 0.3, 0.2); else if (inBar === 3 || inBar === 7) bass(t, ROOT[bar] + 12, 0.16, 0.14)
        }
        // (the island comes up; each cut has a breath before it)
        hit(0, 0.9, 110, 34, 0.9); hiss(0, 0.2, 0.9, 700, 'lowpass')
        for (const t of [5, 7, 9.5, 15, 19.5, 21.7]) hiss(t - 0.45, 0.14, 0.12, 2600, 'bandpass', 0.45)
        for (const t of [2.85, 5.1]) hit(t, 0.7, 90, 32, 0.6)
        // (each house, as it lands: a thump, and one step up)
        const lands = list.filter(q => q[1] === 'landing-sound' && q[0] > 9.8 && q[0] < 15)
        lands.forEach(([t], k) => { hit(t, 0.75, 120, 40, 0.3); const m = [62, 66, 69, 74, 78, 81, 86, 90, 93, 98][Math.min(9, k)]; pluck(t, m, 0.5, 0); pluck(t, m - 12, 0.3, 0) })
        // all of it is undone: down the ladder, quicker and quicker, and then only the sea
        const DOWN = [90, 86, 85, 81, 78, 74, 73, 69, 66, 62, 61, 57, 54]
        for (let k = 0, t = 21.85; t < 24.4; k++, t += k < 12 ? 0.1 : 0.15) { pluck(t, DOWN[k % DOWN.length] - (k >= DOWN.length ? 12 : 0), 0.34, k % 2 ? 0.4 : -0.4); if (k % 2 === 0) hit(t, 0.3, 200, 90, 0.08) }
        hit(24.55, 0.95, 100, 32, 1.2)
        for (const m of [50, 57, 62, 66, 69, 74, 78]) pluck(24.55 + (m - 50) * 0.004, m, 0.4, (m - 62) / 20)
        pad(24.55, [50, 57, 62, 66], 1.5, 0.08)
    } else if (!kind_) for (let bar = 0; bar * 4 < S_ - 4; bar++) {
        const c = CHORDS[bar % 4], t0 = bar * 4 + 0.6, much = t0 < 9 ? 0.35 : t0 < 40 ? 0.6 : t0 < 58 ? 0.95 : t0 < 63 ? 0.3 : t0 < 72 ? 0.8 : 0.5
        pad(t0, c.slice(0, 3), 4, 0.05)
        pluck(t0, c[0], 0.5 * (0.5 + much / 2))
        for (let k = 1; k < 8; k++) if (Math.random() < much) pluck(t0 + k * BEAT, c[2 + Math.floor(Math.random() * 4)] + (Math.random() < 0.3 ? 12 : 0), 0.22 + Math.random() * 0.14, Math.random() - 0.5)
    }
    const b = await off.startRendering(), l = b.getChannelData(0), r = b.getChannelData(1), pcm = new Int16Array(l.length * 2)
    let most = 0
    for (let i = 0; i < l.length; i++) most = Math.max(most, Math.abs(l[i]), Math.abs(r[i]))
    const k = 0.8 / most, end = l.length
    for (let i = 0; i < end; i++) { const fade = kind_ ? Math.min(1, i / 400, (end - i) / (R * 0.25)) : Math.min(1, i / R, (end - i) / (R * 1.6)); pcm[i * 2] = l[i] * k * fade * 32767; pcm[i * 2 + 1] = r[i] * k * fade * 32767 }
    const bytes = new Uint8Array(pcm.buffer)
    let s = ''
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
    return {pcm: btoa(s), most}
}, [heard, S, base, kind])
await browser.close()
writeFileSync(to + '.pcm', Buffer.from(data.pcm, 'base64'))
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', to + '.pcm', '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11', '-ar', '48000', to], {stdio: 'inherit'})
console.log('peak', data.most.toFixed(2), heard.length, 'sounds')
