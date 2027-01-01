// Something large is made while one plays: a little of it in each picture, so that none comes late. Whoever makes it asks between two
// steps (`await rest()`); when its share of this picture is used up it goes on after the next.

/** after the next picture (or soon, where none is drawn: a page that is not looked at, a test) */
const next = () => new Promise<void>(go => {
    if (typeof requestAnimationFrame === 'undefined' || document.hidden) { setTimeout(go, 0); return }
    let gone = false
    const on = () => { if (!gone) { gone = true; go() } }
    requestAnimationFrame(() => setTimeout(on, 0))
    setTimeout(on, 200)
})
/** `ms`: so many milliseconds of each picture */
export function resting(ms = 5): () => Promise<void> {
    let since = performance.now()
    return async() => { if (performance.now() - since < ms) return; await next(); since = performance.now() }
}
