import {onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import {modelUrl} from './assets.js'

// Don't download the lesson until it's near the viewport. Keep the
// static previews usable on devices without WebGL or with a blocked CDN.
// lesson: the getting-started scene, a plain ThreeViewer (docViewer.js) that waits for the visitor to stop scrolling.
// deferred(): checked when mounted; when true the viewer waits for begin() (the visitor asks for 3D), with the
// poster shown until then.
export function useStage(canvas, asset, lesson = false, active = ref(true), deferred = () => false) {
    const app = shallowRef(null)
    const status = ref('loading')
    const inView = ref(false)
    const waiting = ref(false)
    let observer, disposed = false, visible = false, started = false
    let revision = 0

    async function load() {
        if (!app.value) return
        const id = ++revision
        status.value = 'loading'
        try {
            await app.value.load((app.value.modelUrl ?? modelUrl)(asset.value))
            if (!disposed && id === revision) status.value = 'ready'
        } catch (error) {
            if (disposed || id !== revision) return
            console.warn('Could not load the model', error)
            status.value = 'error'
        }
    }

    async function start() {
        if (!inView.value || started || disposed || waiting.value) return
        started = true
        try {
            const instance = lesson ?
                await (await import('./docViewer.js')).createDocViewer(canvas.value) :
                await (await import('./viewer.js')).createViewer(canvas.value)
            if (disposed) return instance.dispose()
            app.value = instance
            syncVisibility()
            await load()
        } catch (error) {
            console.warn('Could not start the 3D viewer', error)
            status.value = 'error'
        }
    }

    // Compiling another renderer during a fling can stall both the scroll
    // and the courtyard. Keep the poster until the visitor settles here.
    let pending
    function waitForScroll() {
        clearTimeout(pending)
        if (inView.value && !started) pending = setTimeout(start, 120)
    }
    function syncVisibility() {
        inView.value = visible && active.value && !document.hidden
        app.value?.setActive(inView.value)
        if (lesson) waitForScroll()
        else start()
    }

    function begin() {
        waiting.value = false
        syncVisibility()
    }

    // A lost WebGL context (the GPU reset, the tab evicted on a phone) leaves a blank canvas: show the poster until
    // the browser restores it (three.js asks for that; ThreeViewer pauses and resumes rendering with it).
    function contextLost() {
        if (status.value === 'ready') status.value = 'lost'
    }
    function contextRestored() {
        if (status.value === 'lost') status.value = 'ready'
    }

    onMounted(() => {
        waiting.value = deferred()
        document.addEventListener('visibilitychange', syncVisibility)
        canvas.value.addEventListener('webglcontextlost', contextLost)
        canvas.value.addEventListener('webglcontextrestored', contextRestored)
        if (lesson) window.addEventListener('scroll', waitForScroll, {passive: true})
        observer = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
            syncVisibility()
        })
        observer.observe(canvas.value)
    })
    watch(active, syncVisibility)
    watch(asset, load)
    onBeforeUnmount(() => {
        disposed = true
        clearTimeout(pending)
        window.removeEventListener('scroll', waitForScroll)
        observer?.disconnect()
        document.removeEventListener('visibilitychange', syncVisibility)
        canvas.value?.removeEventListener('webglcontextlost', contextLost)
        canvas.value?.removeEventListener('webglcontextrestored', contextRestored)
        app.value?.dispose()
    })
    return {app, status, inView, waiting, begin}
}
