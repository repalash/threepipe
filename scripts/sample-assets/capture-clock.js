/* eslint-disable */
// The page's clock for render-examples.mjs (an init script, before the page's own scripts): the page runs in real time
// until a recording, which steps it by a fixed time per video frame, so the video is smooth however long a frame takes
// to render and capture. performance.now, Date.now and requestAnimationFrame follow the clock (three.js' Clock, the
// viewer's timeline, Popmotion and an example's own loop read them); timers stay real.
//   __capture.fixed(true)   stops the clock: requestAnimationFrame callbacks wait for step()
//   __capture.step(ms)      moves the clock on by ms and runs the waiting callbacks once (one frame)
//   __capture.fixed(false)  back to real time, from where the recording stopped (the clock never goes back)
(function() {
    const realNow = performance.now.bind(performance)
    const RAF = window.requestAnimationFrame.bind(window)
    const CAF = window.cancelAnimationFrame.bind(window)
    const dateBase = Date.now() - realNow()
    let offset = 0 // real time the clock lost to recordings
    let fixedAt = null // the clock while recording
    const waiting = new Map() // id → callback, while recording
    let nextId = 2 ** 30 // ids of callbacks asked for while recording (the real ones are small)
    const now = () => fixedAt !== null ? fixedAt : realNow() - offset
    performance.now = now
    Date.now = () => Math.floor(dateBase + now())
    window.requestAnimationFrame = function(cb) {
        if (fixedAt !== null) {
            const id = nextId++
            waiting.set(id, cb)
            return id
        }
        // asked for in real time and due while recording: it waits for a step, under its own id
        const id = RAF(() => fixedAt !== null ? waiting.set(id, cb) : cb(now()))
        return id
    }
    window.cancelAnimationFrame = function(id) {
        waiting.delete(id)
        if (id < 2 ** 30) CAF(id)
    }
    window.__capture = {
        now,
        fixed(on) {
            if (on && fixedAt === null) fixedAt = realNow() - offset
            else if (!on && fixedAt !== null) {
                offset = realNow() - fixedAt
                fixedAt = null
                const left = [...waiting.values()]
                waiting.clear()
                for (const cb of left) RAF(() => cb(now()))
            }
        },
        step(ms) {
            if (fixedAt === null) return 0
            fixedAt += ms
            const due = [...waiting.values()]
            waiting.clear()
            for (const cb of due) {
                try { cb(fixedAt) } catch (e) { console.error(e) }
            }
            return due.length
        },
    }
})()
