import type {Sim} from '../physics/sim.js'

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))

/**
 * The game's sound, made in code (no files): a small four-cylinder engine, tyres on earth, water and wood, the thump of a
 * landing, a hop of the cargo, acorns, and the forest itself: wind in the leaves, a stream that comes and goes, birds.
 * Starts with the first key or touch (browsers need one); M mutes.
 */
export class Sound {
    private _c?: AudioContext
    private _out?: GainNode
    private _eng?: {a: OscillatorNode, b: OscillatorNode, sub: OscillatorNode, lp: BiquadFilterNode, g: GainNode}
    private _beds: Record<string, {g: GainNode, f: BiquadFilterNode}> = {}
    private _noise?: AudioBuffer
    private _rpm = 0
    private _bird = 2
    muted = (() => { try { return localStorage.getItem('peaks.mute') === '1' } catch { return false } })()

    /** Call from a key or a touch. */
    wake() {
        if (this._c) { if (this._c.state === 'suspended' && !document.hidden) this._c.resume(); return }
        const AC = window.AudioContext ?? (window as any).webkitAudioContext
        if (!AC) return
        const c = this._c = new AC() as AudioContext
        const out = this._out = c.createGain(), limit = c.createDynamicsCompressor()
        out.gain.value = this.muted ? 0 : 0.8
        out.connect(limit).connect(c.destination)
        const n = this._noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0)
        let p = 0
        // between white and brown noise: wind and water have both
        for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; p = (p + 0.06 * w) / 1.06; d[i] = p * 3 + w * 0.25 }
        for (let i = 0; i < 4000; i++) { const t = i / 4000; d[i] = d[i] * t + d[d.length - 4000 + i] * (1 - t) }
        const lp = c.createBiquadFilter(), g = c.createGain(), shape = c.createWaveShaper()
        shape.curve = new Float32Array(257).map((_, i) => Math.tanh((i / 128 - 1) * 2.4))
        lp.type = 'lowpass'; lp.Q.value = 2; g.gain.value = 0
        const osc = (type: OscillatorType, k: number) => { const o = c.createOscillator(), v = c.createGain(); o.type = type; v.gain.value = k; o.connect(v).connect(shape); o.start(); return o }
        this._eng = {a: osc('sawtooth', 0.5), b: osc('square', 0.22), sub: osc('triangle', 0.6), lp, g}
        shape.connect(lp).connect(g).connect(out)
        for (const [name, type, f, q] of [['tyre', 'bandpass', 420, 0.7], ['wet', 'bandpass', 1500, 0.5], ['stream', 'bandpass', 900, 0.35], ['wind', 'lowpass', 420, 0.3]] as const) {
            const s = c.createBufferSource(), flt = c.createBiquadFilter(), v = c.createGain()
            s.buffer = n; s.loop = true; s.playbackRate.value = name === 'stream' ? 0.8 : 1
            flt.type = type; flt.frequency.value = f; flt.Q.value = q; v.gain.value = 0
            s.connect(flt).connect(v).connect(out); s.start(0, Math.random() * 2)
            this._beds[name] = {g: v, f: flt}
        }
        document.addEventListener('visibilitychange', () => document.hidden ? c.suspend() : c.resume())
    }

    toggle() {
        this.muted = !this.muted
        try { localStorage.setItem('peaks.mute', this.muted ? '1' : '0') } catch { /* storage blocked */ }
        if (this._c) this._out!.gain.setTargetAtTime(this.muted ? 0 : 0.8, this._c.currentTime, 0.05)
    }

    /** Each frame: gas 0..1 pressed, the surface under the wheels (wet 0..1, wood), the nearest stream's distance. */
    update(dt: number, sim: Sim, o: {playing: boolean, fuel: boolean, wet: number, wood: boolean, stream: number}) {
        const c = this._c
        if (!c || !this._eng) return
        const t = c.currentTime, v = sim.vehicle, on = o.playing && o.fuel && !v.crashed, speed = Math.abs(v.forwardSpeed()), to = (p: AudioParam, x: number, k = 0.06) => p.setTargetAtTime(x, t, k)
        const wheel = Math.max(...v.wheels.map((w, i) => Math.abs(w.getAngularVelocity()) * v.cfg.wheels[i].radius))
        // three gears: the revs fall at each change
        const gear = wheel < 6 ? wheel / 6 : wheel < 12 ? 0.45 + 0.55 * (wheel - 6) / 6 : 0.55 + 0.45 * (wheel - 12) / 9
        const want = on ? 0.16 + 0.84 * Math.max(v.throttle ? 0.24 : 0, clamp(gear)) : 0
        this._rpm += (want - this._rpm) * Math.min(1, dt * (want > this._rpm ? 7 : 4))
        const hz = 24 + 92 * this._rpm
        to(this._eng.a.frequency, hz, 0.03); to(this._eng.b.frequency, hz * 2.01, 0.03); to(this._eng.sub.frequency, hz * 0.5, 0.03)
        to(this._eng.lp.frequency, 180 + 900 * this._rpm + (v.throttle ? 500 : 0))
        to(this._eng.g.gain, on ? 0.07 + 0.09 * this._rpm + (v.throttle ? 0.05 : 0) : 0, 0.09)
        const roll = v.onGround && o.playing ? clamp(speed / 16) : 0
        to(this._beds.tyre.g.gain, roll * (o.wood ? 0.3 : 0.5) * (1 - 0.6 * o.wet)); to(this._beds.tyre.f.frequency, o.wood ? 240 : 300 + 420 * roll)
        to(this._beds.wet.g.gain, roll * o.wet * 0.7, 0.04)
        to(this._beds.stream.g.gain, 0.34 * clamp(1 - o.stream / 46) ** 2, 0.25)
        to(this._beds.wind.g.gain, 0.1 + 0.05 * Math.sin(t * 0.31) + 0.03 * Math.sin(t * 0.83), 0.4)
        this._bird -= dt
        if (this._bird < 0) { this._bird = 2.5 + 7 * Math.random() ** 2; this._chirp() }
    }

    private _tone(f0: number, f1: number, at: number, len: number, vol: number, type: OscillatorType = 'sine', pan = 0) {
        const c = this._c!, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner?.()
        o.type = type
        o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + len)
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + Math.min(0.02, len * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, at + len)
        if (p) { p.pan.value = pan; o.connect(g).connect(p).connect(this._out!) } else o.connect(g).connect(this._out!)
        o.start(at); o.stop(at + len + 0.02)
    }

    /** One of three birds, near or far, left or right. */
    private _chirp() {
        const t = this._c!.currentTime + 0.05, kind = Math.floor(Math.random() * 3), vol = 0.012 + 0.03 * Math.random() ** 2, pan = Math.random() * 1.6 - 0.8, f = 2600 + 1400 * Math.random()
        if (kind === 0) for (let i = 0; i < 3 + Math.random() * 4; i++) this._tone(f * 1.25, f * 0.9, t + i * 0.13, 0.085, vol, 'sine', pan)
        else if (kind === 1) { this._tone(f * 0.75, f * 1.05, t, 0.22, vol, 'sine', pan); this._tone(f, f * 0.7, t + 0.27, 0.3, vol * 0.9, 'sine', pan) } else for (let i = 0; i < 9; i++) this._tone(f * (1.2 - i * 0.025), f * (1.32 - i * 0.03), t + i * 0.062, 0.05, vol * (1 - i * 0.07), 'triangle', pan)
    }

    private _burst(f: number, len: number, vol: number, type: BiquadFilterType = 'lowpass') {
        const c = this._c!, s = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime
        s.buffer = this._noise!
        flt.type = type; flt.frequency.setValueAtTime(f, t); flt.frequency.exponentialRampToValueAtTime(f * 0.35, t + len)
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
        s.connect(flt).connect(g).connect(this._out!)
        s.start(t, Math.random() * 2, len + 0.05)
    }

    /** Plays one of the game's moments; k is its strength, 0..1 (an acorn: its place in the row). */
    play(what: 'land' | 'splash' | 'acorn' | 'fuel' | 'checkpoint' | 'crash' | 'finish', k = 0.5) {
        const c = this._c
        if (!c || this.muted) return
        const t = c.currentTime, scale = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5]
        switch (what) {
        case 'land': this._tone(95, 42, t, 0.18, 0.5 * k, 'sine'); this._burst(900, 0.16, 0.5 * k); this._tone(420, 300, t + 0.03, 0.05, 0.05 * k, 'square'); break
        case 'splash': this._burst(2600, 0.5, 0.55 * k, 'bandpass'); this._burst(900, 0.25, 0.3 * k); break
        // a knock on wood, tuned: a row of acorns plays up the scale
        case 'acorn': { const f = scale[Math.round(k * 20) % scale.length]; this._tone(f, f * 0.995, t, 0.26, 0.12, 'sine'); this._tone(f * 3.9, f * 3.8, t, 0.05, 0.05, 'sine'); break }
        case 'fuel': for (let i = 0; i < 4; i++) this._tone(180 + i * 45, 330 + i * 60, t + i * 0.09, 0.08, 0.14, 'sine'); break
        case 'checkpoint': for (const [i, n] of [2, 4, 7].entries()) this._tone(scale[n], scale[n], t + i * 0.09, 0.5, 0.08, 'triangle'); break
        case 'crash': this._burst(1400, 0.5, 0.8); this._tone(120, 38, t, 0.4, 0.5, 'sine'); for (let i = 0; i < 5; i++) this._tone(700 - i * 60, 420 - i * 30, t + 0.05 + i * 0.07, 0.06, 0.06, 'square'); break
        case 'finish': for (const [i, n] of [0, 2, 3, 5, 3, 5, 7].entries()) { this._tone(scale[n], scale[n], t + i * 0.16, 1.1, 0.09, 'sine'); this._tone(scale[n] * 3.01, scale[n] * 3, t + i * 0.16, 0.3, 0.02, 'sine') } break
        }
    }
}
