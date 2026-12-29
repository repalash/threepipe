// The sound of a film: each sound the game made while it was filmed, at its moment, made again by the game's own voice (audio.ts), over its
// outdoors by day and by night, the sea, and a few plucked notes. node …/tools/film-sound.mjs <film.sounds.json> <out.wav> <seconds>
import {spawnSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const [from, to, long] = process.argv.slice(2), S = +long, base = process.env.BASE ?? 'http://9233.threepipe.aibox.localhost/examples/grammar-rts/'
const heard = JSON.parse(readFileSync(from, 'utf8'))
const {chromium} = createRequire('/tmp/pw/node_modules/playwright/index.js')('/tmp/pw/node_modules/playwright')
const browser = await chromium.connect(readFileSync(process.env.HOME + '/.aibox/host/browser.url', 'utf8').split('\n')[0], {headers: {Host: '127.0.0.1:3145'}})
const page = await browser.newPage()
page.on('pageerror', e => console.log('ERROR', e.stack.slice(0, 300)))
await page.addInitScript({path: new URL('./film/clock.js', import.meta.url).pathname})
await page.route('**/film-sound.html', r => r.fulfill({contentType: 'text/html', body: '<!doctype html><title>sound</title>'}))
await page.goto(base + 'film-sound.html')
const data = await page.evaluate(async([list, seconds, at]) => {
    const S_ = seconds
    let seed = 11
    Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    const R = 48000, off = new OfflineAudioContext(2, Math.ceil(S_ * R), R)
    let T = 0
    // (the game's sounds begin "now": now is the film's)
    window.AudioContext = function() { return new Proxy(off, {get: (o, k) => { if (k === 'currentTime') return T; if (k === 'state') return 'running'; const v = o[k]; return typeof v === 'function' ? v.bind(o) : v }}) }
    const {Audio} = await import(at + 'audio.js'), {SOUNDS} = await import(at + 'items/sounds.js')
    window.film.hold()
    const a = new Audio(), night = t => t > 59 && t < 62.6 ? 1 : 0
    a.unlock()
    a.setVolumes(0.9, 0.9, 0.55)
    const all = [...list]
    for (let k = 0; k < S_ * 50; k++) {
        T = k / 50
        a.setNight(night(T))
        window.film.tick(20)
        while (all.length && all[0][0] <= T) { const [, id, vol, away, far] = all.shift(); a.play(SOUNDS[id], undefined, undefined, vol * Math.max(0.15, 1 - away / (far * 1.4 + 20)) * 0.8) }
    }
    // the sea: two washes of noise that come and go, not together
    const n = R * 7, noise = off.createBuffer(2, n, R)
    for (let c = 0; c < 2; c++) { const d = noise.getChannelData(c); let b = 0; for (let i = 0; i < n; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6 } for (let i = 0; i < R / 2; i++) { const q = i / (R / 2); d[i] = d[i] * q + d[n - R / 2 + i] * (1 - q) } }
    const near = [[0, 0.02], [6, 0.03], [9.5, 0.16], [22, 0.18], [26, 0.42], [29.4, 0.6], [30.5, 0.16], [36, 0.24], [39.6, 0.42], [41, 0.15], [66, 0.13], [77, 0.24], [S_, 0]]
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
    for (let bar = 0; bar * 4 < S_ - 4; bar++) {
        const c = CHORDS[bar % 4], t0 = bar * 4 + 0.6, much = t0 < 9 ? 0.35 : t0 < 40 ? 0.6 : t0 < 58 ? 0.95 : t0 < 63 ? 0.3 : t0 < 72 ? 0.8 : 0.5
        pad(t0, c.slice(0, 3), 4, 0.05)
        pluck(t0, c[0], 0.5 * (0.5 + much / 2))
        for (let k = 1; k < 8; k++) if (Math.random() < much) pluck(t0 + k * BEAT, c[2 + Math.floor(Math.random() * 4)] + (Math.random() < 0.3 ? 12 : 0), 0.22 + Math.random() * 0.14, Math.random() - 0.5)
    }
    const b = await off.startRendering(), l = b.getChannelData(0), r = b.getChannelData(1), pcm = new Int16Array(l.length * 2)
    let most = 0
    for (let i = 0; i < l.length; i++) most = Math.max(most, Math.abs(l[i]), Math.abs(r[i]))
    const k = 0.8 / most, end = l.length
    for (let i = 0; i < end; i++) { const fade = Math.min(1, i / R, (end - i) / (R * 1.6)); pcm[i * 2] = l[i] * k * fade * 32767; pcm[i * 2 + 1] = r[i] * k * fade * 32767 }
    const bytes = new Uint8Array(pcm.buffer)
    let s = ''
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
    return {pcm: btoa(s), most}
}, [heard, S, base])
await browser.close()
writeFileSync(to + '.pcm', Buffer.from(data.pcm, 'base64'))
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', to + '.pcm', '-af', 'loudnorm=I=-17:TP=-1.5:LRA=11', '-ar', '48000', to], {stdio: 'inherit'})
console.log('peak', data.most.toFixed(2), heard.length, 'sounds')
