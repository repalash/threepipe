// The page's clock, ours to turn: once `film.hold()` is called the page only goes on when `film.tick(ms)` says so. So every frame is
// finished, however slow it draws. (Put into the page before anything of it runs.)
(() => {
    const real = {now: performance.now.bind(performance), date: Date.now, raf: requestAnimationFrame.bind(window), caf: cancelAnimationFrame.bind(window), out: setTimeout.bind(window), clear: clearTimeout.bind(window), every: setInterval.bind(window), stop: clearInterval.bind(window)}
    let held = false, t = 0, day = 0, n = 1e6
    const frames = new Map(), waits = new Map()
    performance.now = () => held ? t : real.now()
    Date.now = () => held ? day + t : real.date()
    window.requestAnimationFrame = f => { if (!held) return real.raf(s => { if (held) frames.set(++n, f); else f(s) }); frames.set(++n, f); return n }
    window.cancelAnimationFrame = k => { if (!frames.delete(k)) real.caf(k) }
    window.setTimeout = (f, ms = 0, ...a) => { if (!held || typeof f !== 'function') return real.out(f, ms, ...a); waits.set(++n, {at: t + Math.max(0, +ms || 0), f: () => f(...a)}); return n }
    window.clearTimeout = k => { if (!waits.delete(k)) real.clear(k) }
    window.setInterval = (f, ms = 0, ...a) => { if (!held) return real.every(f, ms, ...a); waits.set(++n, {at: t + ms, every: Math.max(4, ms), f: () => f(...a)}); return n }
    window.clearInterval = k => { if (!waits.delete(k)) real.stop(k) }
    window.film = {
        hold() { t = real.now(); day = real.date() - t; held = true },
        /** (what is under way outside the clock: pictures, workers, modules) */
        rest: (ms = 0) => new Promise(r => real.out(r, ms)),
        now: () => t, real: real.now,
        tick(ms) {
            t += ms
            for (const [k, w] of [...waits].sort((a, b) => a[1].at - b[1].at)) if (w.at <= t && waits.has(k)) { if (w.every) w.at += w.every; else waits.delete(k); w.f() }
            const all = [...frames.values()]
            frames.clear()
            for (const f of all) f(t)
        },
    }
})()
