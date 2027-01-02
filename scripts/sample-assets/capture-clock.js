/* eslint-disable */
// The page's clock for render-examples.mjs (an init script, before the page's own scripts): the page runs in real time
// until a recording, which steps it by a fixed time per video frame, so the video is smooth however long a frame takes
// to render and capture. performance.now, Date.now, requestAnimationFrame and, while recording, setTimeout and
// setInterval follow the clock (three.js' Clock, the viewer's timeline, Popmotion, an example's own loop and its waits
// between animations: a game's `await wait(0.6)` is 0.6 s of the video, not of the capture).
//   __capture.fixed(true)   stops the clock: requestAnimationFrame callbacks and the timers set from now on wait for step()
//   __capture.step(ms)      moves the clock on by ms: the timers due by then run in order, then the waiting
//                           requestAnimationFrame callbacks once (one frame)
//   __capture.fixed(false)  back to real time, from where the recording stopped (the clock never goes back); the timers
//                           still waiting go on in real time with what is left of their delay
(function() {
    const realNow = performance.now.bind(performance)
    const RAF = window.requestAnimationFrame.bind(window)
    const CAF = window.cancelAnimationFrame.bind(window)
    const realSetTimeout = window.setTimeout.bind(window)
    const realClearTimeout = window.clearTimeout.bind(window)
    const realSetInterval = window.setInterval.bind(window)
    const realClearInterval = window.clearInterval.bind(window)
    const dateBase = Date.now() - realNow()
    let offset = 0 // real time the clock lost to recordings
    let fixedAt = null // the clock while recording
    const waiting = new Map() // id → requestAnimationFrame callback, while recording
    const timers = new Map() // id → {at, cb, args, every}: the timers set while recording
    const moved = new Map() // id of a timer set while recording → its real id once the recording stopped (clear finds it)
    const VIRTUAL = 2 ** 30 // ids of callbacks and timers set while recording (the real ones are small)
    let nextId = VIRTUAL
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
        if (id < VIRTUAL) CAF(id)
    }
    const virtualTimer = every => function(cb, ms, ...args) {
        // a string to evaluate, or set in real time: the browser's own
        if (fixedAt === null || typeof cb !== 'function') return (every ? realSetInterval : realSetTimeout)(cb, ms, ...args)
        const id = nextId++
        const delay = Math.max(0, Number(ms) || 0)
        timers.set(id, {at: fixedAt + delay, cb, args, every: every ? Math.max(1, delay) : 0})
        return id
    }
    window.setTimeout = virtualTimer(false)
    window.setInterval = virtualTimer(true)
    const clear = id => {
        if (id < VIRTUAL) return false
        timers.delete(id)
        if (moved.has(id)) { realClearTimeout(moved.get(id)); realClearInterval(moved.get(id)); moved.delete(id) }
        return true
    }
    window.clearTimeout = function(id) { if (!clear(id)) realClearTimeout(id) }
    window.clearInterval = function(id) { if (!clear(id)) realClearInterval(id) }
    /** the timers due by `until`, earliest first (one set by another meanwhile, due already, runs too) */
    function runTimers(until) {
        for (let guard = 0; guard < 10000; guard++) {
            let next
            for (const [id, t] of timers) if (t.at <= until && (!next || t.at < next[1].at)) next = [id, t]
            if (!next) return
            const [id, t] = next
            fixedAt = Math.max(fixedAt, t.at)
            if (t.every) t.at += t.every
            else timers.delete(id)
            try { t.cb(...t.args) } catch (e) { console.error(e) }
        }
    }
    window.__capture = {
        now,
        fixed(on) {
            if (on && fixedAt === null) fixedAt = realNow() - offset
            else if (!on && fixedAt !== null) {
                const at = fixedAt
                offset = realNow() - fixedAt
                fixedAt = null
                const left = [...waiting.values()]
                waiting.clear()
                for (const cb of left) RAF(() => cb(now()))
                const pending = [...timers]
                timers.clear()
                for (const [id, t] of pending) {
                    const wait = Math.max(0, t.at - at)
                    if (!t.every) moved.set(id, realSetTimeout(() => { moved.delete(id); t.cb(...t.args) }, wait))
                    else moved.set(id, realSetTimeout(() => { moved.set(id, realSetInterval(t.cb, t.every, ...t.args)); t.cb(...t.args) }, wait))
                }
            }
        },
        step(ms) {
            if (fixedAt === null) return 0
            const until = fixedAt + ms
            runTimers(until)
            fixedAt = until
            const due = [...waiting.values()]
            waiting.clear()
            for (const cb of due) {
                try { cb(fixedAt) } catch (e) { console.error(e) }
            }
            return due.length
        },
    }
})()
