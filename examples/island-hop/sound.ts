import type {GameEvent} from './game.js'

// Every sound is made here, with the browser's own oscillators: no files. All notes are of one scale, so whatever happens fits
// the tune that plays below.

const A4 = 440, note = (n: number) => A4 * 2 ** ((n - 69) / 12)
/** C major without its fourth and seventh: nothing in it sounds wrong */
const SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96]

export class Sound {
    private _c?: AudioContext
    private _out!: GainNode
    private _music!: GainNode
    private _noise!: AudioBuffer
    private _timer = 0
    private _next = 0
    private _beat = 0
    private _run = 0
    private _last = 0
    muted = false

    /** A browser lets a page make sound only after a key or a touch */
    start() {
        if (this._c) { void this._c.resume(); return }
        const c = this._c = new AudioContext()
        const press = c.createDynamicsCompressor()
        this._out = c.createGain()
        this._out.gain.value = this.muted ? 0 : 0.5
        this._out.connect(press).connect(c.destination)
        this._music = c.createGain()
        this._music.gain.value = 0.34
        this._music.connect(this._out)
        this._noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
        const d = this._noise.getChannelData(0)
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
        this._next = c.currentTime + 0.1
        this._timer = window.setInterval(() => this._tune(), 60)
    }
    stop() { clearInterval(this._timer); void this._c?.close(); this._c = undefined }
    pause(on: boolean) { if (on) void this._c?.suspend(); else void this._c?.resume() }
    mute(on: boolean) { this.muted = on; if (this._c) this._out.gain.setTargetAtTime(on ? 0 : 0.5, this._c.currentTime, 0.02) }

    private _tone(from: number, to: number, time: number, o: {type?: OscillatorType, loud?: number, at?: number, into?: AudioNode, soft?: number} = {}) {
        const c = this._c
        if (!c) return
        const t = c.currentTime + (o.at ?? 0), osc = c.createOscillator(), g = c.createGain()
        osc.type = o.type ?? 'triangle'
        osc.frequency.setValueAtTime(from, t)
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time)
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(o.loud ?? 0.3, t + (o.soft ?? 0.006))
        g.gain.exponentialRampToValueAtTime(0.0008, t + time)
        osc.connect(g).connect(o.into ?? this._out)
        osc.start(t)
        osc.stop(t + time + 0.02)
    }
    private _hiss(time: number, high: number, loud: number, at = 0, type: BiquadFilterType = 'lowpass') {
        const c = this._c
        if (!c) return
        const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
        s.buffer = this._noise
        f.type = type
        f.frequency.setValueAtTime(high, t)
        f.frequency.exponentialRampToValueAtTime(Math.max(60, high * 0.3), t + time)
        g.gain.setValueAtTime(loud, t)
        g.gain.exponentialRampToValueAtTime(0.0008, t + time)
        s.connect(f).connect(g).connect(this._out)
        s.start(t, Math.random() * 0.5)
        s.stop(t + time + 0.02)
    }

    happen(e: GameEvent) {
        const c = this._c
        if (!c) return
        switch (e.type) {
        case 'jump': this._tone(260, 620, 0.17, {type: 'triangle', loud: 0.26}); this._hiss(0.08, 1800, 0.05); break
        case 'land': this._tone(150, 62, 0.11, {type: 'sine', loud: 0.18 + 0.28 * e.power}); this._hiss(0.09, 700, 0.1 + 0.16 * e.power); break
        case 'step': this._hiss(0.05, 900 + Math.random() * 500, 0.045 * e.power); break
        case 'turn': this._hiss(0.16, 2400, 0.07); break
        case 'coin': {
            // each coin soon after the last is a note higher
            this._run = c.currentTime - this._last < 0.9 ? Math.min(this._run + 1, 10) : 0
            this._last = c.currentTime
            const n = SCALE[5 + this._run]
            this._tone(note(n), note(n), 0.09, {type: 'square', loud: 0.075})
            this._tone(note(n + 12), note(n + 12), 0.3, {type: 'triangle', loud: 0.19, at: 0.055})
            break
        }
        case 'star': [0, 2, 4, 7, 9].forEach((k, i) => { this._tone(note(SCALE[k + 5]), note(SCALE[k + 5]), 0.5, {type: 'triangle', loud: 0.24, at: i * 0.075}); this._tone(note(SCALE[k + 5] + 12), note(SCALE[k + 5] + 12), 0.4, {type: 'sine', loud: 0.12, at: i * 0.075 + 0.02}) }); break
        case 'heart': [2, 4, 5].forEach((k, i) => this._tone(note(SCALE[k + 3]), note(SCALE[k + 3]), 0.28, {loud: 0.22, at: i * 0.08})); break
        case 'spring': this._tone(140, 900, 0.32, {type: 'sine', loud: 0.36}); this._tone(210, 1350, 0.28, {type: 'triangle', loud: 0.13, at: 0.02}); break
        case 'bump': this._tone(190, 110, 0.1, {type: 'square', loud: 0.12}); this._hiss(0.06, 1200, 0.16); break
        case 'crumble': this._hiss(0.3, 900, 0.14); this._tone(120, 70, 0.22, {type: 'sawtooth', loud: 0.05}); break
        case 'stomp': this._tone(300 + e.chain * 60, 90, 0.16, {type: 'square', loud: 0.15}); this._hiss(0.12, 1600, 0.24); this._tone(note(SCALE[Math.min(12, 3 + e.chain)]), note(SCALE[Math.min(12, 3 + e.chain)]), 0.24, {loud: 0.2, at: 0.06}); break
        case 'checkpoint': [0, 2, 3, 5].forEach((k, i) => this._tone(note(SCALE[k + 4]), note(SCALE[k + 4]), 0.36, {loud: 0.24, at: i * 0.09})); break
        case 'hurt': this._tone(420, 130, 0.28, {type: 'sawtooth', loud: 0.15}); this._hiss(0.14, 1500, 0.2); break
        case 'die': this._tone(520, 70, 0.75, {type: 'triangle', loud: 0.32}); this._tone(390, 55, 0.75, {type: 'square', loud: 0.06, at: 0.04}); break
        case 'respawn': this._tone(300, 700, 0.2, {type: 'sine', loud: 0.2}); break
        case 'win': [0, 2, 4, 5, 4, 5, 7, 9, 10].forEach((k, i) => { const at = [0, 0.13, 0.26, 0.39, 0.65, 0.78, 0.91, 1.17, 1.43][i]; this._tone(note(SCALE[k + 3]), note(SCALE[k + 3]), i > 6 ? 0.9 : 0.3, {loud: 0.26, at}); this._tone(note(SCALE[k + 3] - 12), note(SCALE[k + 3] - 12), 0.4, {type: 'square', loud: 0.05, at}) }); break
        }
    }

    /** A small tune: a plucked line over four chords, a soft bass, a shaker. Eight bars, and never quite the same */
    private _tune() {
        const c = this._c
        if (!c || c.state !== 'running') return
        const eighth = 60 / 112 / 2
        while (this._next < c.currentTime + 0.2) {
            const at = this._next - c.currentTime, b = this._beat, bar = Math.floor(b / 8) % 8, k = b % 8, root = [48, 55, 57, 53, 48, 52, 53, 55][bar], chord = [[0, 4, 7], [0, 4, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7]][bar]
            if (k === 0 || k === 3 || k === 6 && bar % 2) this._tone(note(root - 12), note(root - 12), 0.34, {type: 'triangle', loud: 0.42, at, into: this._music})
            if (k % 2 === 1 || k === 0) for (const n of chord) this._tone(note(root + 12 + n), note(root + 12 + n), 0.16, {type: 'sine', loud: 0.1, at, into: this._music})
            const line = [[7, -1, 4, 7, 12, -1, 7, 4], [7, -1, 4, 2, 4, -1, 7, -1], [12, -1, 7, 3, 7, -1, 12, 15], [12, -1, 9, 7, 4, -1, 7, -1]][(bar + (Math.floor(b / 64) % 2 ? 2 : 0)) % 4][k]
            if (line >= 0 && b >= 16) this._tone(note(root + 24 + line), note(root + 24 + line), 0.3, {type: 'triangle', loud: 0.2, at, into: this._music})
            if (b >= 32 && k % 2 === 0) this._shaker(at, k % 4 === 2 ? 0.05 : 0.025)
            this._beat++
            this._next += eighth * (k % 2 ? 0.92 : 1.08)
        }
    }
    private _shaker(at: number, loud: number) { this._hiss(0.045, 7000, loud, at, 'highpass') }
}
