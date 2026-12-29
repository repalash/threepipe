// The studio example exposes a native range input. Bind just its annotated
// numeric literal, leaving all other edits on the normal Save and Run path.
export function bindRoughness(editor, iframe) {
    const decoration = editor.createDecorationsCollection()
    let slider
    let script
    let range
    let moving = false

    function locate() {
        range = undefined
        decoration.clear()
        if (!slider || !script || script.isDisposed() || editor.getModel() !== script) return
        const match = script.getValue().match(/\bconst\s+roughness\s*=\s*(\d+(?:\.\d+)?)(?=\s*(?:;|\/\/|$))/m)
        if (!match) return
        const start = script.getPositionAt(match.index + match[0].length - match[1].length)
        range = new window.monaco.Range(start.lineNumber, start.column, start.lineNumber, start.column + match[1].length)
        decoration.set([{range, options: {
            inlineClassName: 'roughness-value',
            hoverMessage: {value: 'Drag horizontally to adjust the reflection.'},
        }}])
    }

    function sync() {
        if (!range || editor.getModel() !== script) return
        editor.executeEdits('studio.roughness', [{range, text: Number(slider.value).toFixed(2)}])
    }
    function connect() {
        slider?.removeEventListener('input', sync)
        slider = null
        if (location.hash.startsWith('#studio-reflections')) {
            slider = iframe.contentDocument?.querySelector('input#roughness[type=range]')
            slider?.addEventListener('input', sync)
        }
        locate()
    }
    iframe.addEventListener('load', connect)
    connect()
    editor.onDidChangeModel(() => {
        script = editor.getModel()?.uri.path.endsWith('/script.ts') ? editor.getModel() : null
        locate()
    })
    editor.onDidChangeModelContent(locate)
    editor.onMouseDown(({target, event}) => {
        if (!range || !target.position || !range.containsPosition(target.position) || !event.leftButton || moving) return
        event.preventDefault()
        moving = true
        const start = Number(slider.value)
        const move = e => {
            if (!range || !slider) return
            slider.value = String(start + (e.clientX - event.browserEvent.clientX) / 180)
            slider.dispatchEvent(new Event('input', {bubbles: true}))
        }
        const stop = () => {
            moving = false
            iframe.style.pointerEvents = ''
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', stop)
            window.removeEventListener('pointercancel', stop)
            window.removeEventListener('blur', stop)
        }
        iframe.style.pointerEvents = 'none'
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', stop)
        window.addEventListener('pointercancel', stop)
        window.addEventListener('blur', stop)
    })
}
