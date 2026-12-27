// Sound, made in WebAudio (no samples): noise bursts through filters for chopping, mining, hammering, rustling and
// collapses; struck metal for blades and picks; plucked strings for bows; a horn for alarms; chimes for the UI and
// the ages. A bed of wind and birds by day and crickets by night. Sounds in the world are quieter away from the view.

export type Sound = 'chop' | 'mine' | 'hammer' | 'rustle' | 'fell' | 'clash' | 'ram' | 'bow' | 'throw' | 'hit-building' | 'death' | 'collapse' | 'place' |
    'build-done' | 'trained' | 'tech' | 'age' | 'alert' | 'select' | 'order' | 'order-attack' | 'error' | 'click' |
    'stone' | 'land' | 'lift' | 'earth' | 'flow'

export class Audio {
    ctx: AudioContext | null = null
    private _master!: GainNode
    private _fx!: GainNode
    private _amb!: GainNode
    private _noise!: AudioBuffer
    private _last = new Map<Sound, number>()
    listener: () => {x: number, z: number, d: number} = () => ({x: 0, z: 0, d: 50})
    private _night = 0
    private _volumes = {master: 0.7, effects: 0.8, ambient: 0.5}
    private _ambientStarted = false

    /** Starts on the first user gesture (browsers keep audio off until then) */
    unlock() {
        if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return }
        const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined
        if (!AC) return
        const ctx = this.ctx = new AC()
        this._master = ctx.createGain()
        this._master.connect(ctx.destination)
        this._fx = ctx.createGain()
        this._fx.connect(this._master)
        this._amb = ctx.createGain()
        this._amb.connect(this._master)
        const n = ctx.sampleRate * 2
        this._noise = ctx.createBuffer(1, n, ctx.sampleRate)
        const d = this._noise.getChannelData(0)
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
        this._applyVolumes()
        this._startAmbient()
    }

    setVolumes(master: number, effects: number, ambient: number) {
        this._volumes = {master, effects, ambient}
        this._applyVolumes()
    }

    private _applyVolumes() {
        if (!this.ctx) return
        this._master.gain.value = this._volumes.master
        this._fx.gain.value = this._volumes.effects
        this._amb.gain.value = this._volumes.ambient * 0.5
    }

    setNight(n: number) {
        this._night = n
    }

    private _env(g: GainNode, t: number, a: number, peak: number, d: number) {
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a)
        g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
    }

    private _noiseBurst(t: number, out: AudioNode, type: BiquadFilterType, freq: number, q: number, peak: number, a: number, d: number, rate = 1) {
        const ctx = this.ctx!
        const src = ctx.createBufferSource()
        src.buffer = this._noise
        src.playbackRate.value = rate
        const f = ctx.createBiquadFilter()
        f.type = type
        f.frequency.value = freq
        f.Q.value = q
        const g = ctx.createGain()
        this._env(g, t, a, peak, d)
        src.connect(f).connect(g).connect(out)
        src.start(t, Math.random() * 1.5, a + d + 0.05)
    }

    private _tone(t: number, out: AudioNode, type: OscillatorType, f0: number, f1: number, peak: number, a: number, d: number) {
        const ctx = this.ctx!
        const o = ctx.createOscillator()
        o.type = type
        o.frequency.setValueAtTime(f0, t)
        o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + d)
        const g = ctx.createGain()
        this._env(g, t, a, peak, d)
        o.connect(g).connect(out)
        o.start(t)
        o.stop(t + a + d + 0.05)
    }

    /** Plays a sound; at (x, z) it is quieter and panned away from the view's centre */
    play(s: Sound, x?: number, z?: number, vol = 1) {
        const ctx = this.ctx
        if (!ctx || ctx.state !== 'running') return
        const now = ctx.currentTime
        // the same sound at most every 60 ms (a battle is not a wall of noise)
        const lastT = this._last.get(s) ?? 0
        if (now - lastT < 0.06) return
        this._last.set(s, now)
        let out: AudioNode = this._fx
        if (x !== undefined && z !== undefined) {
            const l = this.listener()
            const dist = Math.hypot(x - l.x, z - l.z)
            const k = Math.max(0, 1 - dist / (l.d * 1.4 + 20))
            if (k < 0.03) return
            vol *= k * (0.5 + 30 / (l.d + 30))
            const pan = ctx.createStereoPanner()
            pan.pan.value = Math.max(-0.8, Math.min(0.8, (x - l.x) / (l.d + 10)))
            const g = ctx.createGain()
            g.gain.value = vol
            g.connect(pan).connect(this._fx)
            out = g
        } else if (vol !== 1) {
            const g = ctx.createGain()
            g.gain.value = vol
            g.connect(this._fx)
            out = g
        }
        const t = now + 0.005
        const r = 0.9 + Math.random() * 0.2
        switch (s) {
        case 'chop':
            this._noiseBurst(t, out, 'bandpass', 900 * r, 1.5, 0.7, 0.002, 0.09)
            this._tone(t, out, 'triangle', 220 * r, 120, 0.25, 0.002, 0.08)
            break
        case 'mine':
            this._tone(t, out, 'square', 1800 * r, 1500, 0.08, 0.001, 0.12)
            this._tone(t, out, 'sine', 2600 * r, 2400, 0.12, 0.001, 0.25)
            this._noiseBurst(t, out, 'highpass', 2500, 0.7, 0.25, 0.001, 0.05)
            break
        case 'hammer':
            this._tone(t, out, 'sine', 160 * r, 70, 0.6, 0.002, 0.12)
            this._noiseBurst(t, out, 'bandpass', 1500 * r, 2, 0.35, 0.001, 0.05)
            break
        case 'rustle':
            this._noiseBurst(t, out, 'bandpass', 3000 * r, 0.8, 0.12, 0.05, 0.2)
            break
        case 'fell':
            this._noiseBurst(t, out, 'lowpass', 700, 0.7, 0.5, 0.3, 0.9)
            this._tone(t + 0.6, out, 'sine', 90, 40, 0.6, 0.01, 0.5)
            break
        case 'clash':
            this._tone(t, out, 'square', 2400 * r, 1900, 0.06, 0.001, 0.15)
            this._tone(t, out, 'sine', 3400 * r, 3100, 0.12, 0.001, 0.3)
            this._noiseBurst(t, out, 'highpass', 3500, 0.8, 0.35, 0.001, 0.08)
            break
        case 'ram':
            this._tone(t, out, 'sine', 70, 40, 0.9, 0.005, 0.35)
            this._noiseBurst(t, out, 'lowpass', 500, 1, 0.6, 0.005, 0.25)
            break
        case 'bow':
            this._tone(t, out, 'triangle', 420 * r, 180, 0.3, 0.002, 0.15)
            this._noiseBurst(t + 0.02, out, 'bandpass', 4000, 1, 0.08, 0.01, 0.15, 1.5)
            break
        case 'throw':
            this._noiseBurst(t, out, 'bandpass', 400, 0.8, 0.5, 0.05, 0.4)
            this._tone(t, out, 'sine', 120, 60, 0.5, 0.01, 0.3)
            break
        case 'hit-building':
            this._noiseBurst(t, out, 'lowpass', 900 * r, 1, 0.4, 0.002, 0.12)
            break
        case 'death':
            this._tone(t, out, 'sine', 140 * r, 60, 0.35, 0.01, 0.3)
            this._noiseBurst(t, out, 'lowpass', 600, 1, 0.25, 0.01, 0.2)
            break
        // things that are laid, let go of, taken up; earth and water that are moved (motion/)
        case 'stone':
            this._noiseBurst(t, out, 'bandpass', 2100 * r, 3, 0.4, 0.001, 0.05)
            this._tone(t, out, 'sine', 430 * r, 290, 0.2, 0.001, 0.07)
            break
        case 'land':
            this._tone(t, out, 'sine', 115, 42, 0.9, 0.003, 0.24)
            this._noiseBurst(t, out, 'lowpass', 520, 0.8, 0.7, 0.003, 0.25)
            this._noiseBurst(t + 0.03, out, 'highpass', 3200, 0.5, 0.06, 0.04, 0.4)
            break
        case 'lift':
            this._tone(t, out, 'triangle', 230 * r, 400, 0.12, 0.02, 0.12)
            this._noiseBurst(t, out, 'bandpass', 1500, 0.8, 0.07, 0.03, 0.14)
            break
        case 'earth':
            this._noiseBurst(t, out, 'lowpass', 330 * r, 0.7, 0.6, 0.12, 0.5)
            break
        case 'flow':
            this._noiseBurst(t, out, 'bandpass', 850 * r, 0.6, 0.22, 0.3, 1.3)
            break
        case 'collapse':
            this._noiseBurst(t, out, 'lowpass', 400, 0.7, 1, 0.05, 1.8, 0.7)
            this._noiseBurst(t + 0.2, out, 'bandpass', 1200, 1, 0.4, 0.05, 1.2)
            this._tone(t, out, 'sine', 60, 30, 0.8, 0.05, 1.5)
            break
        case 'place':
            this._tone(t, out, 'sine', 330, 300, 0.25, 0.005, 0.12)
            this._noiseBurst(t, out, 'lowpass', 800, 1, 0.3, 0.005, 0.15)
            break
        case 'build-done':
            [523, 659, 784].forEach((f, i) => this._tone(t + i * 0.09, out, 'triangle', f, f, 0.22, 0.01, 0.45))
            break
        case 'trained':
            this._tone(t, out, 'triangle', 660, 660, 0.18, 0.01, 0.25)
            this._tone(t + 0.08, out, 'triangle', 880, 880, 0.16, 0.01, 0.35)
            break
        case 'tech':
            [440, 554, 659, 880].forEach((f, i) => this._tone(t + i * 0.07, out, 'sine', f, f, 0.2, 0.01, 0.5))
            break
        case 'age':
            // a horn call and a rising chord
            [196, 262, 330, 392, 523].forEach((f, i) => { this._tone(t + i * 0.18, out, 'sawtooth', f, f * 1.003, 0.09, 0.08, 0.9); this._tone(t + i * 0.18, out, 'sine', f * 2, f * 2, 0.12, 0.05, 1.1) })
            break
        case 'alert':
            for (let i = 0; i < 2; i++) { this._tone(t + i * 0.42, out, 'sawtooth', 233, 230, 0.12, 0.06, 0.32); this._tone(t + i * 0.42, out, 'sawtooth', 349, 345, 0.08, 0.06, 0.32) }
            break
        case 'select':
            this._tone(t, out, 'sine', 900, 1100, 0.08, 0.002, 0.06)
            break
        case 'order':
            this._tone(t, out, 'triangle', 520, 620, 0.1, 0.003, 0.08)
            break
        case 'order-attack':
            this._tone(t, out, 'square', 300, 220, 0.07, 0.003, 0.12)
            break
        case 'error':
            this._tone(t, out, 'square', 200, 150, 0.08, 0.005, 0.18)
            break
        case 'click':
            this._tone(t, out, 'sine', 1300, 1000, 0.07, 0.001, 0.04)
            break
        }
    }

    /**
     * A voice-like acknowledgement (no words: a vowel or two sung through formant filters): a murmur when selected,
     * a firm "aye" for an order, a shout for an attack. `pitch` by who answers (Folk higher, riders brisker, siege none)
     */
    voice(kind: 'select' | 'order' | 'attack', pitch = 1) {
        const ctx = this.ctx
        if (!ctx || ctx.state !== 'running') return
        const now = ctx.currentTime
        if (now - (this._lastVoice ?? 0) < 0.18) return
        this._lastVoice = now
        // vowels as formant pairs (Hz): "ah", "eh", "oh", "ay"
        const V: Record<string, [number, number][]> = {select: [[450, 850], [600, 1100]], order: [[750, 1150], [420, 2000]], attack: [[800, 1250], [700, 1150]]}
        const seq = V[kind]
        const dur = kind === 'attack' ? 0.32 : 0.24
        const f0 = (kind === 'attack' ? 150 : kind === 'order' ? 135 : 125) * pitch * (0.96 + Math.random() * 0.08)
        const src = ctx.createOscillator()
        src.type = 'sawtooth'
        src.frequency.setValueAtTime(f0 * (kind === 'select' ? 1.08 : 1), now)
        src.frequency.linearRampToValueAtTime(f0 * (kind === 'select' ? 0.95 : kind === 'order' ? 1.12 : 1.2), now + dur)
        const out = ctx.createGain()
        this._env(out, now, 0.03, kind === 'attack' ? 0.16 : 0.1, dur)
        out.connect(this._fx)
        for (const k of [0, 1]) {
            const bp = ctx.createBiquadFilter()
            bp.type = 'bandpass'
            bp.Q.value = 7
            bp.frequency.setValueAtTime(seq[0][k], now)
            bp.frequency.linearRampToValueAtTime(seq[1][k], now + dur * 0.8)
            const g = ctx.createGain()
            g.gain.value = k ? 0.5 : 1
            src.connect(bp).connect(g).connect(out)
        }
        src.start(now)
        src.stop(now + dur + 0.1)
    }
    private _lastVoice?: number

    /** The bed: wind always, birds by day, crickets by night */
    private _startAmbient() {
        if (this._ambientStarted || !this.ctx) return
        this._ambientStarted = true
        const ctx = this.ctx
        const src = ctx.createBufferSource()
        src.buffer = this._noise
        src.loop = true
        const f = ctx.createBiquadFilter()
        f.type = 'lowpass'
        f.frequency.value = 420
        const g = ctx.createGain()
        g.gain.value = 0.08
        const lfo = ctx.createOscillator()
        lfo.frequency.value = 0.07
        const lg = ctx.createGain()
        lg.gain.value = 0.05
        lfo.connect(lg).connect(g.gain)
        src.connect(f).connect(g).connect(this._amb)
        src.start()
        lfo.start()
        const tick = () => {
            if (!this.ctx) return
            const t = this.ctx.currentTime
            if (this._night < 0.5) {
                if (Math.random() < 0.5) {
                    // a bird: a few quick sweeps
                    const base = 2200 + Math.random() * 1800
                    const n = 2 + Math.floor(Math.random() * 4)
                    for (let i = 0; i < n; i++) this._tone(t + i * 0.11, this._amb, 'sine', base, base * (1.2 + Math.random() * 0.4), 0.05 * (1 - this._night), 0.01, 0.07)
                }
            } else {
                for (let i = 0; i < 6; i++) this._tone(t + i * 0.05, this._amb, 'sine', 4400, 4300, 0.025 * this._night, 0.005, 0.03)
            }
            setTimeout(tick, 900 + Math.random() * 2600)
        }
        tick()
    }
}
