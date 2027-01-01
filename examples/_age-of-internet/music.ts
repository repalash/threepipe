/** Music and the sounds of the field, made here note by note: nothing to load. It is calm, gets fuller with each age, and quieter at night */

/** Four bars of chords for each age, in half tones from A: the lowest note first */
const CHORDS: number[][][] = [
    [[0, 7, 12, 16], [-4, 3, 8, 12], [-7, 0, 5, 9], [-2, 5, 10, 14]],
    [[-7, 0, 5, 9], [-2, 5, 10, 14], [0, 7, 12, 16], [-4, 3, 8, 15]],
    [[-4, 3, 8, 12], [-2, 5, 10, 14], [0, 7, 12, 15], [-7, 0, 5, 12]],
    [[0, 7, 12, 16], [-5, 2, 11, 14], [-3, 4, 12, 16], [-7, 0, 9, 12]],
]
/** Which notes of a scale of five sound good over them */
const FIVE = [0, 2, 4, 7, 9]
const BAR = 16

export class Music {
    /** 0 to 1 */
    volume = 0.6
    /** What it fits itself to */
    age = 0
    night = false
    private _ctx?: AudioContext
    private _out?: GainNode
    private _echo?: DelayNode
    private _next = 0
    private _step = 0
    private _seed = 11
    private _timer?: ReturnType<typeof setInterval>

    /** Browsers start sound only from a tap or a key: call it from one */
    start() {
        if (!this._ctx) {
            const c = this._ctx = new AudioContext(), out = this._out = c.createGain(), echo = this._echo = c.createDelay(1), back = c.createGain(), soft = c.createBiquadFilter()
            out.gain.value = 0
            out.connect(c.destination)
            // a soft echo makes a room out of it
            echo.delayTime.value = 0.36
            back.gain.value = 0.34
            soft.type = 'lowpass'
            soft.frequency.value = 1800
            echo.connect(soft).connect(back).connect(echo)
            soft.connect(out)
            this._next = c.currentTime + 0.1
            this._timer = setInterval(() => this._ahead(), 120)
        }
        if (this._ctx.state === 'suspended') void this._ctx.resume()
    }

    stop() {
        clearInterval(this._timer)
        void this._ctx?.close()
        this._ctx = this._out = this._echo = undefined
    }

    private _random() {
        this._seed = this._seed * 16807 % 2147483647
        return this._seed / 2147483647
    }

    /** A note: `n` half tones from A, at `t`, so long and so loud */
    private _note(type: OscillatorType, n: number, t: number, time: number, gain: number, attack = 0.01, top = 2400, echo = 0) {
        const c = this._ctx!, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter()
        o.type = type
        o.frequency.value = 220 * 2 ** (n / 12)
        f.type = 'lowpass'
        f.frequency.value = top
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(gain, t + attack)
        g.gain.exponentialRampToValueAtTime(0.0001, t + time)
        o.connect(f).connect(g).connect(this._out!)
        if (echo) {
            const e = c.createGain()
            e.gain.value = echo
            g.connect(e).connect(this._echo!)
        }
        o.start(t)
        o.stop(t + time + 0.05)
    }

    private _hiss(t: number, time: number, gain: number, at: number) {
        const c = this._ctx!, b = c.createBuffer(1, Math.ceil(c.sampleRate * time), c.sampleRate), d = b.getChannelData(0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2
        s.buffer = b
        f.type = 'bandpass'
        f.frequency.value = at
        g.gain.value = gain
        s.connect(f).connect(g).connect(this._out!)
        s.start(t)
    }

    /** A bird by day, a cricket at night */
    private _voice(t: number) {
        const c = this._ctx!, high = 2400 + this._random() * 1800, calls = this.night ? 5 : 2 + Math.floor(this._random() * 3)
        for (let i = 0; i < calls; i++) {
            const o = c.createOscillator(), g = c.createGain(), at = t + i * (this.night ? 0.07 : 0.13 + this._random() * 0.05), long = this.night ? 0.03 : 0.09
            o.frequency.setValueAtTime(this.night ? 4300 : high, at)
            if (!this.night) o.frequency.exponentialRampToValueAtTime(high * (0.75 + this._random() * 0.6), at + long)
            g.gain.setValueAtTime(0.0001, at)
            g.gain.linearRampToValueAtTime(this.night ? 0.006 : 0.012, at + 0.01)
            g.gain.exponentialRampToValueAtTime(0.0001, at + long)
            o.connect(g).connect(this._out!)
            o.start(at)
            o.stop(at + long + 0.02)
        }
    }

    /** Writes the next moments: a little ahead, so that it never stumbles */
    private _ahead() {
        const c = this._ctx
        if (!c || c.state !== 'running') return
        this._out!.gain.setTargetAtTime(this.volume, c.currentTime, 0.4)
        // after a tab was asleep it goes on from now
        if (this._next < c.currentTime) this._next = c.currentTime + 0.05
        const age = Math.min(CHORDS.length - 1, this.age), beat = (this.night ? 0.24 : [0.2, 0.18, 0.165, 0.155][age])
        while (this._next < c.currentTime + 0.4) {
            const t = this._next, i = this._step++, at = i % BAR, chord = CHORDS[age][Math.floor(i / BAR) % 4], part = Math.floor(i / (BAR * 8)) % 4
            this._next += beat
            if (!at) {
                for (const n of chord.slice(1)) this._note('triangle', n, t, beat * BAR * 1.05, 0.028, 0.6, 900)
                this._note('sine', chord[0] - 12, t, beat * 9, 0.09, 0.03, 500)
            }
            if (at === 10 && !this.night) this._note('sine', chord[0] - 5, t, beat * 5, 0.06, 0.02, 500)
            // a tune that comes and goes, always in the scale of the chord
            if (part !== 3 && at % 2 === 0 && this._random() < (this.night ? 0.2 : 0.42)) {
                const n = FIVE[Math.floor(this._random() * 5)] + (this._random() < 0.35 ? 12 : 0)
                this._note(age ? 'square' : 'triangle', n + 12, t, 0.5, age ? 0.013 : 0.04, 0.005, age ? 1500 : 2600, 0.5)
            }
            // from the second age on a pulse under it, like something that is switched on
            if (age && !this.night) this._note('square', chord[1 + i % 3] + (i % 4 === 3 ? 12 : 0), t, 0.12, age > 1 ? 0.012 : 0.008, 0.004, age > 1 ? 1700 : 1100, 0.25)
            if (!this.night && age && at % 8 === 4) this._hiss(t, 0.12, 0.05, 1900)
            if (!this.night && at % 4 === 2) this._hiss(t, 0.04, age ? 0.03 : 0.016, 6500)
            if (this._random() < 0.012) this._voice(t)
        }
    }
}
