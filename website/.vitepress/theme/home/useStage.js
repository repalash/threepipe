import {onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import {modelUrl} from './assets.js'

// Don't download the editor demo until it's near the viewport. Keep the
// static previews usable on devices without WebGL or with a blocked CDN.
export function useStage(canvas, asset, editor = false, active = ref(true)) {
    const app = shallowRef(null)
    const status = ref('loading')
    const inView = ref(false)
    let observer, disposed = false, visible = false, started = false
    let revision = 0

    async function load() {
        if (!app.value) return
        const id = ++revision
        status.value = 'loading'
        try {
            await app.value.load(modelUrl(asset.value))
            if (!disposed && id === revision) status.value = 'ready'
        } catch (error) {
            if (disposed || id !== revision) return
            console.warn('Could not load the model', error)
            status.value = 'error'
        }
    }

    async function start() {
        if (!inView.value || started || disposed) return
        started = true
        try {
            const {createViewer} = await import('./viewer.js')
            if (disposed) return
            const instance = await createViewer(canvas.value, {editor})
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
        if (editor) waitForScroll()
        else start()
    }

    onMounted(() => {
        document.addEventListener('visibilitychange', syncVisibility)
        if (editor) window.addEventListener('scroll', waitForScroll, {passive: true})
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
        app.value?.dispose()
    })
    return {app, status, inView}
}
