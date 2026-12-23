import {onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import {withBase} from 'vitepress'

// Don't download the editor demo until it's near the viewport. Keep the
// static previews usable on devices without WebGL or with a blocked CDN.
export function useStage(canvas, asset, editor = false) {
    const app = shallowRef(null)
    const status = ref('loading')
    let observer, disposed = false, visible = false, started = false
    let revision = 0

    async function load() {
        if (!app.value) return
        const id = ++revision
        status.value = 'loading'
        try {
            await app.value.load(withBase('/home/' + asset.value + '.glb'))
            if (!disposed && id === revision) status.value = 'ready'
        } catch (error) {
            if (disposed || id !== revision) return
            console.warn('Could not load the model', error)
            status.value = 'error'
        }
    }

    function syncVisibility() {
        app.value?.setActive(visible && !document.hidden)
    }

    onMounted(() => {
        document.addEventListener('visibilitychange', syncVisibility)
        observer = new IntersectionObserver(async ([entry]) => {
            visible = entry.isIntersecting
            syncVisibility()
            if (!visible || started || disposed) return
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
        })
        observer.observe(canvas.value)
    })
    watch(asset, load)
    onBeforeUnmount(() => {
        disposed = true
        observer?.disconnect()
        document.removeEventListener('visibilitychange', syncVisibility)
        app.value?.dispose()
    })
    return {app, status}
}
