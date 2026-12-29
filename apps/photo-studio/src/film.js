import {Muxer, ArrayBufferTarget} from 'webm-muxer'
// Give each angle its own presentation timestamp, independent of GPU speed.
export async function film(canvas, width, height, fps) {
    if (!globalThis.VideoEncoder) throw Error('WebCodecs is required for traced video')
    const config = {
        codec: 'vp09.00.10.08',
        width,
        height,
        framerate: fps,
        bitrate: Math.min(16000000, Math.max(1600000, width * height * fps * 0.46)),
    }
    if (!(await VideoEncoder.isConfigSupported(config)).supported) throw Error('VP9 encoding unavailable on this device')
    const target = new ArrayBufferTarget()
    const muxer = new Muxer({target, video: {codec: 'V_VP9', width, height, frameRate: fps}})
    let error
    const encoder = new VideoEncoder({output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => (error = e)})
    encoder.configure(config)
    const time = n => Math.round((n * 1e6) / fps)
    return {
        async add(n) {
            if (error) throw error
            const frame = new VideoFrame(canvas, {timestamp: time(n), duration: time(n + 1) - time(n), alpha: 'discard'})
            try {
                encoder.encode(frame, {keyFrame: n % (2 * fps) === 0})
            } finally {
                frame.close()
            }
            if (encoder.encodeQueueSize > 6) await encoder.flush()
        },
        async finish() {
            await encoder.flush()
            if (error) throw error
            muxer.finalize()
            return new Blob([target.buffer], {type: 'video/webm'})
        },
        close() {
            if (encoder.state !== 'closed') encoder.close()
        },
    }
}
