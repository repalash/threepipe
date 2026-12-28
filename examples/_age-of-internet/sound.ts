/** Every sound is made here, from oscillators and noise: no files to load, and each kind has its own voice */
type Voice = 'sale' | 'charge' | 'shoot' | 'click' | 'free' | 'brace' | 'quit' | 'hire' | 'won' | 'lost' | 'crowd' | 'order' | 'select'

export class Sound {
    muted = false
    private _ctx?: AudioContext
    private _last: Partial<Record<Voice, number>> = {}

    /** Browsers start sound only from a tap or a key: call it from one */
    unlock() {
        this._ctx ??= new AudioContext()
        if (this._ctx.state === 'suspended') void this._ctx.resume()
    }

    private _tone(type: OscillatorType, from: number, to: number, time: number, gain: number, delay = 0) {
        const c = this._ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay
        o.type = type
        o.frequency.setValueAtTime(from, t)
        o.frequency.exponentialRampToValueAtTime(to, t + time)
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(gain, t + 0.008)
        g.gain.exponentialRampToValueAtTime(0.0001, t + time)
        o.connect(g).connect(c.destination)
        o.start(t)
        o.stop(t + time + 0.02)
    }

    private _noise(time: number, gain: number, frequency: number) {
        const c = this._ctx!, b = c.createBuffer(1, Math.ceil(c.sampleRate * time), c.sampleRate), d = b.getChannelData(0)
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
        s.buffer = b
        f.type = 'bandpass'
        f.frequency.value = frequency
        g.gain.value = gain
        s.connect(f).connect(g).connect(c.destination)
        s.start()
    }

    play(voice: Voice, gap = 0.07) {
        const c = this._ctx
        if (!c || this.muted || c.state !== 'running') return
        if (c.currentTime - (this._last[voice] ?? -1) < gap) return
        this._last[voice] = c.currentTime
        const v = 0.92 + Math.random() * 0.16
        switch (voice) {
        case 'sale': // a till
            this._tone('square', 1250 * v, 1250 * v, 0.07, 0.03)
            this._tone('square', 1660 * v, 1660 * v, 0.16, 0.03, 0.06)
            break
        case 'charge':
            this._noise(0.22, 0.5, 420)
            this._tone('sawtooth', 180, 60, 0.22, 0.14)
            break
        case 'shoot': this._tone('triangle', 620 * v, 880 * v, 0.06, 0.05); break
        case 'click': this._tone('square', 2100 * v, 1500 * v, 0.03, 0.03); break
        case 'free':
            this._tone('triangle', 210 * v, 95, 0.12, 0.16)
            this._noise(0.05, 0.16, 900)
            break
        case 'brace':
            this._tone('square', 340, 300, 0.22, 0.06)
            this._tone('triangle', 1020, 900, 0.3, 0.08)
            break
        case 'quit':
            this._tone('triangle', 420 * v, 190 * v, 0.28, 0.08)
            break
        case 'hire':
            this._tone('sine', 520, 520, 0.08, 0.08)
            this._tone('sine', 780, 780, 0.12, 0.08, 0.08)
            break
        case 'crowd': [523, 659, 784].forEach((n, i) => this._tone('sine', n, n, 0.16, 0.09, i * 0.07)); break
        case 'won': [523, 659, 784, 1046].forEach((n, i) => this._tone('triangle', n, n, 0.3, 0.12, i * 0.12)); break
        case 'lost': [392, 349, 294].forEach((n, i) => this._tone('triangle', n, n, 0.34, 0.12, i * 0.16)); break
        case 'order': this._tone('sine', 440, 560, 0.05, 0.06); break
        case 'select': this._tone('sine', 700, 700, 0.03, 0.04); break
        }
    }
}
