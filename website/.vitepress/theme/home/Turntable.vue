<script setup>
import {computed, onBeforeUnmount, ref, watch} from 'vue'
import {posterUrl} from './assets.js'

const props = defineProps({model: String, pose: Number, mirror: Boolean})
const sheets = 'https://files.threepipe.org/a/a3e3e406fe611fb9/'
const loaded = ref(false)
const pointer = ref(null)
const frame = ref(props.pose)
const target = computed(() => pointer.value ?? props.pose)
let request

// Catch up a frame at a time when the pointer enters or leaves at an edge.
function advance() {
    if (frame.value === target.value) return
    frame.value += Math.sign(target.value - frame.value)
    if (frame.value !== target.value) request = requestAnimationFrame(advance)
}
watch(target, value => {
    cancelAnimationFrame(request)
    if (!loaded.value || value == null || frame.value == null) frame.value = value
    else request = requestAnimationFrame(advance)
})
onBeforeUnmount(() => cancelAnimationFrame(request))
watch(() => props.pose, value => {
    if (value == null) pointer.value = null
})

watch(() => props.model, () => {
    loaded.value = false
    pointer.value = null
})

// Each sheet holds sixteen rendered views. The same crop feeds the
// reflection, so a turn costs no extra WebGL context or model download.
const crop = computed(() => {
    const index = frame.value ?? 8
    return {transform: 'translate(' + (-25 * (index % 4)) + '%, ' + (-25 * Math.floor(index / 4)) + '%)'}
})
function scrub(event) {
    if (event.pointerType === 'touch' || props.pose == null || !(event.movementX || event.movementY)) return
    const box = event.currentTarget.getBoundingClientRect()
    pointer.value = Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * 15)
}
</script>

<template>
  <span class="turntable" :class="{mirrored: mirror, wide: model === 'coupe'}" aria-hidden="true"
        @pointermove="scrub" @pointerleave="pointer = null" @pointercancel="pointer = null">
    <span v-for="i in mirror ? 2 : 1" :key="i" class="angle" :class="{reflection: i === 2}">
      <img v-if="pose == null || !loaded" loading="lazy" :src="posterUrl(model)" alt="">
      <img v-if="pose != null" loading="lazy" :key="model" :src="sheets + model + '.webp'" alt="" decoding="async"
           class="sheet" :style="crop" :class="{loaded}" @load="loaded = true">
    </span>
  </span>
</template>

<style scoped>
.turntable {display:block;position:relative;container-type:size;isolation:isolate}
.angle {position:absolute;display:block;width:min(100%,100cqh);aspect-ratio:1;left:50%;top:50%;translate:-50% -50%;overflow:hidden;pointer-events:none}
.wide .angle {width:min(100%,200cqh);aspect-ratio:2}
.mirrored .angle {top:auto;bottom:0;translate:-50% 0}
.angle img {display:block;width:100%;height:100%;object-fit:contain;object-position:center bottom}
.angle .sheet {position:absolute;inset:0;width:400%;height:400%;max-width:none;visibility:hidden}
.angle .loaded {visibility:visible}
.mirrored .reflection {top:100%;bottom:auto;transform:scaleY(-.58);transform-origin:50% 0;translate:-50% 58%;mask-image:linear-gradient(to top,#000,transparent 25%);opacity:.44;filter:blur(2px);z-index:-1}
</style>
