import {onBeforeUnmount, onMounted} from 'vue'

// Follow normal document scrolling. A section near the footer can finish
// its travel even when it cannot reach the top of the viewport.
export function useTravel(element, update) {
    let dispose
    onMounted(() => {
        const target = element.value
        const motion = matchMedia('(prefers-reduced-motion: no-preference)')
        let frame, near = false

        function measure() {
            frame = 0
            const {top, height} = target.getBoundingClientRect()
            const remaining = document.documentElement.scrollHeight - innerHeight - scrollY
            const span = innerHeight + Math.min(height, remaining - top)
            const progress = Math.max(0, Math.min(1, (innerHeight - top) / Math.max(1, span)))
            target.style.setProperty('--travel', progress.toFixed(4))
            update?.(progress)
        }

        function schedule() {
            if (!frame && near && motion.matches && !document.hidden) frame = requestAnimationFrame(measure)
        }

        function sync() {
            cancelAnimationFrame(frame)
            frame = 0
            if (!motion.matches) {
                target.style.removeProperty('--travel')
                update?.(null)
            } else schedule()
        }

        const observer = new IntersectionObserver(([entry]) => {
            near = entry.isIntersecting
            sync()
        }, {rootMargin: '100px 0px'})
        observer.observe(target)
        const controller = new AbortController()
        const options = {signal: controller.signal, passive: true}
        window.addEventListener('scroll', schedule, options)
        window.addEventListener('resize', schedule, options)
        document.addEventListener('visibilitychange', sync, options)
        motion.addEventListener('change', sync, options)
        dispose = () => {
            controller.abort()
            observer.disconnect()
            cancelAnimationFrame(frame)
        }
    })
    onBeforeUnmount(() => dispose?.())
}
