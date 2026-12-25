import {onBeforeUnmount, onMounted} from 'vue'

// The shelf, workbench, screenshots and command follow the same scroll.
// Read every position before changing styles or moving the studio lights.
const sections = new Map()
let observer, listeners, motion, frame

function measure() {
    frame = 0
    const height = window.innerHeight
    const remaining = document.documentElement.scrollHeight - height - window.scrollY
    for (const [el, section] of sections) {
        if (!section.near) continue
        const box = el.getBoundingClientRect()
        const span = height + Math.min(box.height, remaining - box.top)
        section.next = Math.max(0, Math.min(1, (height - box.top) / Math.max(1, span)))
    }
    for (const [el, section] of sections) {
        if (!section.near || section.value === section.next) continue
        section.value = section.next
        el.style.setProperty('--travel', section.value.toFixed(4))
        section.update?.(section.value)
    }
}

function schedule() {
    if (!frame && motion.matches && !document.hidden) frame = requestAnimationFrame(measure)
}

function sync() {
    cancelAnimationFrame(frame)
    frame = 0
    if (motion.matches) return schedule()
    for (const [el, section] of sections) {
        section.value = null
        el.style.removeProperty('--travel')
        section.update?.(null)
    }
}

function start() {
    motion = matchMedia('(prefers-reduced-motion: no-preference)')
    observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            const section = sections.get(entry.target)
            if (section) section.near = entry.isIntersecting
        }
        schedule()
    }, {rootMargin: '100px 0px'})
    listeners = new AbortController()
    const options = {signal: listeners.signal, passive: true}
    window.addEventListener('scroll', schedule, options)
    window.addEventListener('resize', schedule, options)
    document.addEventListener('visibilitychange', sync, options)
    motion.addEventListener('change', sync, options)
}

export function useTravel(element, update) {
    onMounted(() => {
        if (!sections.size) start()
        sections.set(element.value, {update})
        observer.observe(element.value)
    })
    onBeforeUnmount(() => {
        observer.unobserve(element.value)
        sections.delete(element.value)
        if (sections.size) return
        listeners.abort()
        observer.disconnect()
        cancelAnimationFrame(frame)
        frame = 0
    })
}
