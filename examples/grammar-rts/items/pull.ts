// One pointer owns each pull: a scale's (scales.ts) or a grip's (handles.ts). Ported from the Meadow house editor
// (trackPointer in handles.js, https://files.threepipe.org/s/meadow-eras-01, MIT, Palash Bansal). Escape alone takes it back;
// when the browser breaks it off, the last place counts.

export interface Pull {
    move(e: PointerEvent): void
    /** once for each frame */
    paint(): void
    end(back: boolean): void
    /** a finger that goes up and down scrolls instead */
    scrolls?: boolean
}
let now: ((back: boolean) => void) | null = null
/** is anything pulled? */
export const pulling = () => !!now

export function pull(node: Element, first: PointerEvent, p: Pull) {
    now?.(false)
    const stop = new AbortController(), on = {signal: stop.signal, capture: true}, id = first.pointerId, touch = first.pointerType === 'touch' && !!p.scrolls
    let frame = 0, moved = !touch, scrolling = false
    const finish = (e?: PointerEvent, back = false) => {
        if (stop.signal.aborted) return
        stop.abort()
        now = null
        cancelAnimationFrame(frame)
        if (node.hasPointerCapture(id)) node.releasePointerCapture(id)
        if (!back) { if (e?.type === 'pointerup' && !scrolling && moved) p.move(e); p.paint() }
        p.end(back)
    }
    now = back => finish(undefined, back)
    addEventListener('pointermove', e => {
        if (e.pointerId !== id || scrolling) return
        if (e.pointerType === 'mouse' && !(e.buttons & 1)) { finish(); return }
        if (!moved) {
            const dx = Math.abs(e.clientX - first.clientX), dy = Math.abs(e.clientY - first.clientY)
            if (Math.max(dx, dy) < 6) return
            if (dy > dx) { scrolling = true; return }
            moved = true
        }
        p.move(e)
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; p.paint() })
    }, on)
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; if (e.type === 'pointerup' && !moved && !scrolling) moved = true; finish(e) }
    addEventListener('pointerup', up, on)
    addEventListener('pointercancel', up, on)
    addEventListener('blur', () => finish(), on)
    document.addEventListener('visibilitychange', () => { if (document.hidden) finish() }, on)
    addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(undefined, true) } }, on)
    // (without the capture the window still has the pointer)
    try { node.setPointerCapture(id) } catch (e) { if ((e as Error).name !== 'NotFoundError') throw e }
}
