// Films of a canvas, for Quick edit, the Render dialog and Motion Studio. Encoded where the browser can (WebCodecs): each frame has
// its own time, so a slow renderer makes the export longer and never the film. Else recorded as it plays.
const FORMATS = {
    mp4: {
        type: 'video/mp4',
        config: {codec: 'avc1.420028', avc: {format: 'avc'}},
        bitsPerPixel: 0.5,
        bitrates: [2000000, 24000000],
        unsupported: 'MP4 encoding unavailable. Choose WebM or Automatic.',
        load: () => import('mp4-muxer'),
        codec: 'avc',
        options: {fastStart: 'in-memory', firstTimestampBehavior: 'offset'},
    },
    webm: {
        type: 'video/webm',
        config: {codec: 'vp09.00.10.08'},
        bitsPerPixel: 0.46,
        bitrates: [1600000, 16000000],
        unsupported: 'VP9 encoding unavailable on this device',
        load: () => import('webm-muxer'),
        codec: 'V_VP9',
        options: {},
    },
}
const RECORDED = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']

/** Encodes what is on the canvas, frame by frame: `add(n)` for each, then `finish()` for the file. `close()` in any case. */
export async function encoder(canvas, {format, width, height, fps}) {
    const {type, config, bitsPerPixel, bitrates, unsupported, load, codec, options} = FORMATS[format]
    const [least, most] = bitrates
    const settings = {
        ...config,
        width,
        height,
        framerate: fps,
        bitrate: Math.min(most, Math.max(least, width * height * fps * bitsPerPixel)),
    }
    if (!window.VideoEncoder || !(await VideoEncoder.isConfigSupported(settings)).supported) throw Error(unsupported)
    const {Muxer, ArrayBufferTarget} = await load()
    const target = new ArrayBufferTarget(),
        muxer = new Muxer({target, video: {codec, width, height, frameRate: fps}, ...options})
    let failure
    const video = new VideoEncoder({
        output(chunk, meta) {
            try {
                muxer.addVideoChunk(chunk, meta)
            } catch (e) {
                failure = e
            }
        },
        error: e => (failure = e),
    })
    video.configure(settings)
    const time = n => Math.round((n * 1e6) / fps)
    return {
        async add(n) {
            if (failure) throw failure
            const frame = new VideoFrame(canvas, {timestamp: time(n), duration: time(n + 1) - time(n), alpha: 'discard'})
            try {
                video.encode(frame, {keyFrame: n % (2 * fps) === 0})
            } finally {
                frame.close()
            }
            if (video.encodeQueueSize > 6) await video.flush()
        },
        async finish() {
            await video.flush()
            if (failure) throw failure
            muxer.finalize()
            return new Blob([target.buffer], {type})
        },
        close() {
            if (video.state !== 'closed') video.close()
        },
    }
}

/** The type of film this browser can record of a canvas as it plays, `prefer` before the other, or undefined. */
export function recordedType(prefer = 'mp4') {
    const types = window.MediaRecorder ? RECORDED.filter(type => MediaRecorder.isTypeSupported(type)) : []
    return types.find(type => type.includes(prefer)) ?? types[0]
}

/** Records the canvas while `paint(seconds)` plays the film in real time: its frame rate is what the machine reaches. */
export async function record({canvas, fps, seconds, paint, cancel, progress, type = recordedType(), bitrate = 10000000}) {
    if (!type || !canvas.captureStream) throw Error('This browser cannot save video. Try a recent desktop browser.')
    const visible = () => {
        if (document.hidden) throw Error('Keep this tab visible while saving the video.')
    }
    visible()
    paint(0)
    const stream = canvas.captureStream(fps),
        chunks = []
    const recorder = new MediaRecorder(stream, {mimeType: type, videoBitsPerSecond: bitrate})
    try {
        const done = new Promise((resolve, reject) => {
            recorder.ondataavailable = e => chunks.push(e.data)
            recorder.onstop = resolve
            recorder.onerror = e => reject(e.error || Error('Unable to record video.'))
        })
        done.catch(() => {}) // it is awaited below, after the film has played
        recorder.start()
        const start = performance.now()
        for (let t = 0; t < seconds && !cancel() && recorder.state === 'recording'; t = (performance.now() - start) / 1000) {
            visible()
            paint(t)
            progress(t / seconds)
            await new Promise(resolve => setTimeout(resolve, 1000 / fps))
        }
        if (recorder.state !== 'inactive') recorder.stop()
        await done
        return cancel() ? undefined : new Blob(chunks, {type: type.split(';')[0]})
    } finally {
        if (recorder.state !== 'inactive') recorder.stop()
        stream.getTracks().forEach(track => track.stop())
    }
}

/**
 * The film as a file; nothing when `cancel()` says so. `paint(seconds)` draws a moment of it on the canvas, `progress(0 to 1)`
 * is told how far it is. The first of `formats` the browser can encode is taken; when there is none, it is recorded if `fallback`.
 */
export async function exportFilm({canvas, width = canvas.width, height = canvas.height, formats, fallback = false, ...film}) {
    const {fps, seconds, paint, cancel, progress} = film
    let video, reason
    for (const format of formats)
        try {
            video ??= await encoder(canvas, {format, width, height, fps})
        } catch (e) {
            reason = e
        }
    if (!video) {
        if (fallback) return record({canvas, ...film})
        throw reason
    }
    try {
        const frames = Math.round(seconds * fps)
        for (let n = 0; n < frames; n++) {
            if (cancel()) return
            paint(n / fps)
            await video.add(n)
            progress((n + 1) / frames)
            if (n % 3 === 0) await new Promise(resolve => setTimeout(resolve, 0)) // the page stays alive
        }
        return cancel() ? undefined : await video.finish()
    } finally {
        video.close()
    }
}
