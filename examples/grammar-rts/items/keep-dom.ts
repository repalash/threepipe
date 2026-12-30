// A panel described anew at each change, but not made anew: what is there already stays and only takes on what is other. So a button
// that was not picked and now is can go from one to the other, a slider that is held stays in the hand, and what is new comes in.

const HANDLERS = ['onclick', 'oninput', 'onchange', 'onpointerenter', 'onpointerleave', 'onscroll', 'onwheel'] as const
const keyOf = (e: Element) => (e as HTMLElement).dataset.k ?? e.tagName + '|' + (e.getAttribute('aria-label') ?? '') + '|' + (e.classList[0] ?? '')

/** `into` becomes like `like` (its own element stays) */
export function become(into: Element, like: Element) {
    for (const a of [...into.attributes]) if (!like.hasAttribute(a.name) && a.name !== 'style') into.removeAttribute(a.name)
    for (const a of like.attributes) if (into.getAttribute(a.name) !== a.value) into.setAttribute(a.name, a.value)
    for (const h of HANDLERS) (into as any)[h] = (like as any)[h]
    if (into instanceof HTMLInputElement && like instanceof HTMLInputElement) { /* (nor is what one is writing written over) */ if (!into.matches(':active') && !(into.type === 'text' && into === document.activeElement)) into.value = like.value; return }
    if (into instanceof HTMLButtonElement) into.disabled = (like as HTMLButtonElement).disabled
    // (a drawing is one thing)
    if (into instanceof SVGElement) { if (into.outerHTML !== like.outerHTML) into.replaceWith(like); return }
    children(into, [...like.childNodes])
}
/** what is in `into` becomes these: the same ones stay, in their new order; others go, new ones come */
export function children(into: Element, now: Node[]) {
    const old = new Map<string, Element[]>()
    for (const e of into.children) { const k = keyOf(e), l = old.get(k); if (l) l.push(e); else old.set(k, [e]) }
    const want = now.map(n => { if (!(n instanceof Element)) return n; const was = old.get(keyOf(n))?.shift(); if (!was || was === n) return n; if (was.tagName !== n.tagName) return n; become(was, n); return was.isConnected ? was : n })
    const stay = new Set<Node>(want)
    for (const c of [...into.childNodes]) if (!stay.has(c)) c.remove()
    want.forEach((n, i) => { if (into.childNodes[i] !== n) into.insertBefore(n, into.childNodes[i] ?? null) })
}
