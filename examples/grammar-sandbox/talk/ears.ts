// The player's voice: taken up while a button or a key is held, as the numbers a speech model wants (one channel, 16,000 a second). It is not sent
// anywhere: the model runs in the page.

const RATE = 16000
export class Ears {
    private _stream: MediaStream | null = null
    private _tape: MediaRecorder | null = null
    private _parts: Blob[] = []
    get on() { return this._tape?.state === 'recording' }
    async begin() {
        this._stream ??= await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1, echoCancellation: true, noiseSuppression: true}})
        this._parts = []
        this._tape = new MediaRecorder(this._stream)
        this._tape.ondataavailable = e => { if (e.data.size) this._parts.push(e.data) }
        this._tape.start()
    }
    /** what was said since (null: too short, or nothing to be heard) */
    async end(): Promise<Float32Array | null> {
        const tape = this._tape
        if (!tape || tape.state !== 'recording') return null
        await new Promise<void>(done => { tape.onstop = () => done(); tape.stop() })
        // (the microphone is let go at once: its light goes out)
        for (const t of this._stream?.getTracks() ?? []) t.stop()
        this._stream = this._tape = null
        const sound = new AudioContext({sampleRate: RATE})
        try {
            const all = (await sound.decodeAudioData(await new Blob(this._parts, {type: tape.mimeType}).arrayBuffer())).getChannelData(0), loud = all.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
            return all.length < RATE * 0.3 || loud < 0.01 ? null : new Float32Array(all)
        } finally { void sound.close() }
    }
}
