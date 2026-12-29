import {film} from '../film.js'
async function mp4(canvas, width, height, fps) {
    const config = {
        codec: 'avc1.420028',
        width,
        height,
        framerate: fps,
        bitrate: Math.min(24000000, Math.max(2000000, width * height * fps * 0.5)),
        avc: {format: 'avc'},
    }
    if (!window.VideoEncoder || !(await VideoEncoder.isConfigSupported(config)).supported)
        throw Error('MP4 encoding unavailable. Choose WebM or Automatic.')
    const {Muxer, ArrayBufferTarget} = await import('mp4-muxer')
    const target = new ArrayBufferTarget()
    const muxer = new Muxer({
        target,
        video: {codec: 'avc', width, height, frameRate: fps},
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset',
    })
    let failure
    const encoder = new VideoEncoder({
        output: (data, metadata) => {
            try {
                muxer.addVideoChunk(data, metadata)
            } catch (e) {
                failure = e
            }
        },
        error: e => (failure = e),
    })
    encoder.configure(config)
    const stamp = n => Math.round((n * 1000000) / fps)
    return {
        async add(n) {
            if (failure) throw failure
            const frame = new VideoFrame(canvas, {timestamp: stamp(n), duration: stamp(n + 1) - stamp(n), alpha: 'discard'})
            try {
                encoder.encode(frame, {keyFrame: n % (fps * 2) === 0})
            } finally {
                frame.close()
            }
            if (encoder.encodeQueueSize > 5) await encoder.flush()
        },
        async finish() {
            await encoder.flush()
            if (failure) throw failure
            muxer.finalize()
            return new Blob([target.buffer], {type: 'video/mp4'})
        },
        close() {
            if (encoder.state !== 'closed') encoder.close()
        },
    }
}
export async function exportFilm({canvas, format, fps, seconds, paint, cancel, progress}) {
    const {width, height} = canvas
    let encoder
    if (format !== 'webm')
        try {
            encoder = await mp4(canvas, width, height, fps)
        } catch (e) {
            if (format === 'mp4') throw e
        }
    if (!encoder && window.VideoEncoder)
        try {
            encoder = await film(canvas, width, height, fps)
        } catch (e) {
            if (format === 'webm') throw e
        }
    if (!encoder) {
        if (format !== 'auto' || !window.MediaRecorder || !canvas.captureStream)
            throw Error('Video encoding unavailable. Try Automatic in a recent desktop browser.')
        const mime = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m))
        if (!mime) throw Error('No supported video format.')
        const stream = canvas.captureStream(fps),
            parts = []
        try {
            const rec = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: 8500000})
            const stopped = new Promise((resolve, reject) => {
                rec.ondataavailable = e => parts.push(e.data)
                rec.onstop = resolve
                rec.onerror = e => reject(e.error)
            })
            paint(0)
            rec.start()
            const now = performance.now()
            while (!cancel() && performance.now() - now < seconds * 1000) {
                if (document.hidden) {
                    rec.stop()
                    await stopped
                    throw Error('Keep this tab visible while recording.')
                }
                const t = (performance.now() - now) / 1000
                paint(t)
                progress(t / seconds)
                await new Promise(r => setTimeout(r, 1000 / fps))
            }
            rec.stop()
            await stopped
            if (!cancel()) return new Blob(parts, {type: mime.split(';')[0]})
        } finally {
            stream.getTracks().forEach(t => t.stop())
        }
        return
    }
    try {
        const frames = Math.round(seconds * fps)
        for (let n = 0; n < frames; n++) {
            if (cancel()) return
            paint(n / fps)
            await encoder.add(n)
            progress((n + 1) / frames)
            if (n % 3 === 0) await new Promise(r => setTimeout(r, 0))
        }
        if (!cancel()) return await encoder.finish()
    } finally {
        encoder.close()
    }
}
