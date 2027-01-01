// Both viewports use the same gestures. Native pointer capture keeps a drag
// on its original viewport when it crosses the split or the inspector.
export function navigation(node, {begin, move, finish, zoom, reset, pan, pinch}) {
    const points = new Map()
    let pair,
        held = false
    const tools = document.createElement('div')
    tools.className = 'navTools'
    const button = (id, icon, name, tip) =>
        '<button data-nav="' +
        id +
        '" title="' +
        tip +
        '" aria-label="' +
        tip +
        '"><i data-lucide="' +
        icon +
        '"></i><span>' +
        name +
        '</span></button>'
    tools.innerHTML =
        button('orbit', 'rotate-3d', 'Orbit', 'Orbit · drag empty space (O)') +
        button('pan', 'hand', 'Pan', 'Pan · Space + drag, right drag or two fingers (H)') +
        '<hr>' +
        button('out', 'minus', '', 'Zoom out (−)') +
        button('in', 'plus', '', 'Zoom in (+)') +
        button('reset', 'maximize', '', 'Reset view (F)')
    const wrap = node.id === 'beauty' ? node.parentElement : node
    wrap.after(tools)
    const active = () => held || wrap.classList.contains('panning')
    function switchTo(on) {
        wrap.classList.toggle('panning', on)
        for (const b of tools.querySelectorAll('[data-nav="pan"],[data-nav="orbit"]')) {
            b.setAttribute('aria-pressed', String((b.dataset.nav === 'pan') === on))
        }
        if (on) pan?.()
    }
    switchTo(false)
    function action(id) {
        if (id === 'reset') reset()
        else if (id === 'in' || id === 'out') zoom(id === 'in' ? 1.22 : 1 / 1.22)
        else switchTo(id === 'pan')
    }
    tools.onclick = e => {
        const b = e.target.closest('button')
        if (b) action(b.dataset.nav)
    }
    const measure = () => {
        const [a, b] = points.values()
        return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, len: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))}
    }
    node.oncontextmenu = e => e.preventDefault()
    node.onpointerdown = e => {
        if (e.button > 2 || points.size >= 2 || e.target.closest('#seam,#byline,#wipe button')) return
        e.preventDefault()
        node.setPointerCapture(e.pointerId)
        points.set(e.pointerId, {x: e.clientX, y: e.clientY})
        if (points.size === 2) {
            finish()
            pair = measure()
            return
        }
        begin(e, active() || e.button !== 0)
    }
    node.onpointermove = e => {
        if (!points.has(e.pointerId)) return
        points.set(e.pointerId, {x: e.clientX, y: e.clientY})
        if (points.size === 2) {
            const p = measure()
            pinch(p.x - pair.x, p.y - pair.y, p.len / pair.len)
            pair = p
        } else if (!pair) move(e)
    }
    node.onlostpointercapture =
        node.onpointercancel =
        node.onpointerup =
            e => {
                if (!points.delete(e.pointerId)) return
                if (!points.size) {
                    pair = null
                    finish()
                }
            }
    node.onwheel = e => {
        e.preventDefault()
        const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? node.clientHeight : 1
        if (!e.ctrlKey && (e.shiftKey || Math.abs(e.deltaX) > 1))
            pinch(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * scale, e.shiftKey && !e.deltaX ? 0 : -e.deltaY * scale, 1)
        else zoom(Math.exp(-e.deltaY * scale * (e.ctrlKey ? 0.008 : 0.0014)))
    }
    return {
        action,
        space(on) {
            held = on
            wrap.classList.toggle('grabView', on)
        },
        switchTo,
    }
}
