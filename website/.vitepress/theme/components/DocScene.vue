<script setup>
import {computed, ref, watch, watchEffect} from 'vue'
import {modelPosterUrl} from '../home/assets.js'
import {useStage} from '../home/useStage.js'

const props = defineProps({asset: {type: String, required: true}})
const compare = props.asset === 'courtyard'
const canvas = ref(null)
const {app, status} = useStage(canvas, computed(() => props.asset), !compare)
// Frame the tree and stair treads where the indirect light is easiest to read.
watch(app, viewer => {
    if (compare) viewer?.setZoom(1.56)
})
const split = ref(42)
const intensity = ref(1.1)
const rays = ref(4)
const lit = ref(true)

watchEffect(() => {
    // Configure the comparison before the first render. Moving the divider
    // should never reconfigure the ray count or intensity.
    if (compare) app.value?.setEffects({bounce: true, occlusion: true, reflections: false, split: split.value / 100})
})
watchEffect(() => {
    if (compare) app.value?.setGI(intensity.value, rays.value)
    else if (status.value === 'ready') app.value.setLamp(lit.value)
})

const snippet = computed(() => compare ?
    `ssgi.pass.intensity = ${intensity.value.toFixed(1)}
ssgi.pass.rayCount = ${rays.value}
ssgi.pass.split = ${(split.value / 100).toFixed(2)}
viewer.setDirty()` :
    `const opal = viewer.scene.getObjectByName('Opal')
if (opal && 'material' in opal && opal.material instanceof PhysicalMaterial) {
  opal.material.emissiveIntensity = ${lit.value ? 4.2 : 0}
  opal.material.setDirty()
}`)
const code = ref(null)
const copied = ref('')
async function copy() {
    const text = snippet.value
    try {
        await navigator.clipboard.writeText(text)
        copied.value = text
    } catch {
        window.getSelection()?.selectAllChildren(code.value)
    }
}

function reset() {
    split.value = 42
    intensity.value = 1.1
    rays.value = 4
}
</script>

<template>
  <div class="doc-demo" :class="{lesson: !compare}">
    <div v-if="!compare" class="sample"><slot /></div>
    <div class="scene">
      <canvas ref="canvas" :class="{ready: status === 'ready'}" :aria-label="'Rotate the ' + asset" />
      <template v-if="status !== 'ready'">
        <img :src="modelPosterUrl(asset)" :alt="asset">
        <span class="notice" role="status">{{ status === 'loading' ? 'Loading 3D…' : '3D unavailable · static preview' }}</span>
      </template>
      <template v-else-if="compare">
        <span v-show="split > 20" class="before">SSGI off</span>
        <span v-show="split < 80" class="after">SSGI on</span>
        <div class="divider" :style="{left: split + '%'}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7l-5 5 5 5m6-10 5 5-5 5"/></svg>
        </div>
        <input v-model.number="split" class="split" type="range" min="0" max="100"
               aria-label="Compare global illumination" :aria-valuetext="split + '% off, ' + (100 - split) + '% on'">
      </template>
      <button v-else role="switch" :aria-checked="lit" class="lamp" @click="lit = !lit"><i/>Light</button>
    </div>
    <div v-if="compare && status !== 'error'" class="settings">
      <label>Intensity <input v-model.number="intensity" :disabled="status !== 'ready'" type="range" min="0" max="4" step="0.1"><output>{{ intensity.toFixed(1) }}</output></label>
      <label>Ray count <input v-model.number="rays" :disabled="status !== 'ready'" type="range" min="1" max="8"><output>{{ rays }}</output></label>
      <button @click="reset">Reset</button>
    </div>
    <details v-if="status !== 'error'" class="live-code">
      <summary>{{ compare ? 'SSGI settings' : 'Lamp material' }} <code>{{ compare ? rays + (rays === 1 ? ' ray · ' : ' rays · ') + intensity.toFixed(1) + '×' : 'emissiveIntensity = ' + (lit ? 4.2 : 0) }}</code></summary>
      <button @click="copy">{{ copied === snippet ? 'Copied' : 'Copy' }}</button>
      <pre><code ref="code">{{ snippet }}</code></pre>
    </details>
  </div>
</template>

<style scoped>
.doc-demo {background:var(--vp-code-block-bg);border-radius:12px;overflow:hidden;margin:16px 0}
.live-code {grid-column:1/-1;padding:8px 16px;font-size:13px}
.live-code summary {cursor:pointer}
.live-code summary code {margin-left:6px;color:var(--vp-c-brand-1)}
.live-code button {float:right;color:var(--vp-c-brand-1);padding:8px 0}
.live-code pre {margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere}
.live-code pre code {padding:0}
.sample {min-width:0;align-self:center}
.sample :deep(div[class*="language-"]) {margin:0;border-radius:0}
.sample :deep(pre code) {font-size:13px;min-width:0;padding-inline:16px;white-space:pre-wrap;overflow-wrap:anywhere}
.sample :deep(.line) {white-space:inherit}
.scene {position:relative;min-height:270px;height:clamp(300px,32vw,470px);overflow:hidden;background:radial-gradient(ellipse at 48% 72%,#492c18,#151416 64%,#0e0e10)}
.lesson .scene {min-height:280px;height:auto;background:radial-gradient(ellipse 55% 20% at 50% 83%,#693516,transparent),#100d0c}
.lesson .scene:has([aria-checked=false]) {background:#100d0c}
.lesson .sample :deep(pre code) {line-height:1.55}
.lesson .sample :deep(pre) {padding-block:16px}
.scene :is(canvas,img) {position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}
canvas {opacity:0;touch-action:pan-y;cursor:grab}
canvas.ready {opacity:1}
canvas:active {cursor:grabbing}
.scene :is(span,button) {position:absolute;background:#0d0d10b8;padding:4px 10px;border-radius:7px;color:white;font-size:12px;line-height:22px}
.before {top:12px;left:12px}
.after {top:12px;right:12px}
.notice,.lamp {bottom:12px;left:12px}
.lamp {display:flex;align-items:center;gap:8px}
.lamp i {width:28px;padding:3px;background:#606066;border-radius:20px}
.lamp i::before {content:'';display:block;width:11px;height:11px;border-radius:50%;background:white}
.lamp[aria-checked=true] i {background:#fcaa2d}
.lamp[aria-checked=true] i::before {transform:translateX(11px)}
.divider {pointer-events:none;position:absolute;inset-block:0;width:1px;background:#ffffffc9}
.divider svg {position:absolute;top:50%;width:34px;transform:translate(-50%,-50%);padding:6px;background:#fff;border-radius:50%;stroke:#111;stroke-width:1.8;fill:none;box-shadow:0 1px 12px #0006}
.scene:focus-within .divider svg {outline:3px solid #ffb642}
.split {position:absolute;left:-22px;top:50%;transform:translateY(-50%);width:calc(100% + 44px);height:44px;margin:0;appearance:none;opacity:0;touch-action:none;pointer-events:none}
.split::-webkit-slider-thumb {pointer-events:auto;cursor:ew-resize;appearance:none;width:44px;height:44px}
.split::-moz-range-thumb {pointer-events:auto;cursor:ew-resize;width:44px;height:44px;border:0}
.settings,.settings label {display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.settings {padding:12px 18px;gap:24px;font-size:13px}
.settings label {flex:1 1 190px}
.settings input {flex:1;width:72px;accent-color:var(--vp-c-brand-1);cursor:pointer}
.settings output {font:13px var(--vp-font-family-mono);min-width:3ch;color:var(--vp-c-brand-1)}
.settings button:hover {color:var(--vp-c-brand-1)}
@media (min-width:768px) {
    .lesson {display:grid;grid-template-columns:minmax(350px,1.12fr) 1fr}
}
@media (max-width:640px) {
    .settings {gap:8px}
    .settings label {flex-basis:100%}
    .settings button {margin-left:auto}
}
@media (prefers-reduced-motion:no-preference) {
    canvas,.lamp i::before {transition:opacity .22s,transform .18s}
}
</style>
