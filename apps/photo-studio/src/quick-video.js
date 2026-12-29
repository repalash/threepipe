// One revolution. Encode with explicit timestamps where possible so a slow
// renderer changes the time to export, not the speed of the movie.
export async function turntable({canvas, width, height, render, progress, cancelled}) {
    const fps = 24,
        seconds = 6,
        count = fps * seconds
    let movie
    if (window.VideoEncoder && window.VideoFrame) {
        try {
            const {film} = await import('./film.js')
            movie = await film(canvas, width, height, fps)
        } catch {
            /* Some browsers only support captureStream with MediaRecorder. */
        }
    }
    if (movie) {
        try {
            for (let n = 0; n < count; n++) {
                if (cancelled()) return
                render(n / count)
                await movie.add(n)
                progress((n + 1) / count)
                if (n % 3 === 0) await new Promise(resolve => setTimeout(resolve, 0))
            }
            return await movie.finish()
        } finally {
            movie.close()
        }
    }
    const type =
        window.MediaRecorder &&
        ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t))
    if (!type || !canvas.captureStream) throw Error('This browser cannot save video. Try a recent desktop browser.')
    if (document.hidden) throw Error('Keep this tab visible while saving the video.')
    render(0)
    const stream = canvas.captureStream(fps),
        chunks = []
    let recorder, failed
    try {
        recorder = new MediaRecorder(stream, {mimeType: type, videoBitsPerSecond: 10000000})
        const done = new Promise(resolve => {
            recorder.ondataavailable = e => {
                if (e.data.size) chunks.push(e.data)
            }
            recorder.onstop = resolve
            recorder.onerror = e => {
                failed = e.error || Error('Unable to record video.')
                resolve()
            }
        })
        recorder.start()
        const start = performance.now()
        while (!failed && !cancelled()) {
            if (document.hidden) throw Error('Keep this tab visible while saving the video.')
            const phase = (performance.now() - start) / (seconds * 1000)
            if (phase >= 1) break
            render(phase)
            progress(phase)
            await new Promise(resolve => setTimeout(resolve, 1000 / fps))
        }
        if (recorder.state !== 'inactive') recorder.stop()
        await done
        if (failed) throw failed
        return new Blob(chunks, {type})
    } finally {
        if (recorder && recorder.state !== 'inactive') recorder.stop()
        stream.getTracks().forEach(t => t.stop())
    }
}
