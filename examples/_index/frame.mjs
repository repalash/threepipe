/**
 * Shows a page in the iframe without a step of its own in the browser's history: the back button goes to the example
 * or the gallery before. Any change of `src` or `srcdoc` is such a step, except the first one after the iframe is added.
 * @param {HTMLIFrameElement} iframe
 * @param {{src?: string, srcdoc?: string}} page nothing: the iframe is empty
 */
export function showInFrame(iframe, {src, srcdoc} = {}) {
    const parent = iframe.parentNode, next = iframe.nextSibling
    iframe.remove()
    for (const [name, value] of Object.entries({src, srcdoc})) {
        if (value === undefined) iframe.removeAttribute(name)
        else iframe.setAttribute(name, value)
    }
    parent.insertBefore(iframe, next)
}
