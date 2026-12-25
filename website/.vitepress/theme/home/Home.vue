<script setup>
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {modelUrl, renderPosters, studio} from './assets.js'
import {useStage} from './useStage.js'
import {studios} from './studios.js'
import Benchmark from './Benchmark.vue'
import RenderLayers from './RenderLayers.vue'
import Tools from './Tools.vue'
import Turntable from './Turntable.vue'
import {useTravel} from './useTravel.js'

const assets = Object.fromEntries(Object.entries(studios).map(([key, studio]) => [key, studio.name]))
const values = ref(Object.fromEntries(Object.entries(studios).map(([key, studio]) => [key, studio.value])))
const selected = ref('courtyard')
onMounted(() => {
    const name = new URLSearchParams(location.search).get('model')
    if (Object.hasOwn(studios, name)) selected.value = name
})
const stage = ref(null)
const canvas = ref(null)
const {app, status, inView} = useStage(canvas, selected)
const running = ref(false)
const inspecting = ref(false)
const layerButton = ref(null)

function closeLayers() {
    if (!inspecting.value) return
    inspecting.value = false
    nextTick(() => layerButton.value?.focus({preventScroll: true}))
}
const ready = computed(() => status.value === 'ready')
const time = computed({
    get: () => values.value[selected.value],
    set: value => { values.value[selected.value] = value },
})
const control = computed(() => studios[selected.value].control)
const reading = computed(() => {
    if (selected.value === 'courtyard') {
        const minutes = Math.round(720 + time.value * 450)
        return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
    }
    if (control.value.endsWith('angle')) return Math.round((time.value - 0.5) * 180) + '°'
    if (selected.value === 'copper') return time.value.toFixed(2)
    return Math.round(time.value * 100) + '%'
})
const compare = ref(false)
const split = ref(42)
const resolution = ref(100)
const effects = ref({bounce: true, reflections: true, occlusion: true})
const names = {bounce: 'Global illumination', reflections: 'Reflections', occlusion: 'Ambient occlusion'}
const enabled = computed(() => Object.values(effects.value).some(Boolean))
const comparing = computed(() => compare.value && enabled.value && !running.value && ready.value)
const settings = computed(() => ({...effects.value, split: compare.value ? split.value / 100 : 0}))
const menu = ref(false)
const feedback = ref('')
let feedbackTimer
const command = 'npm create threepipe@latest'
const canExpand = ref(false)
const preview = computed(() => renderPosters + selected.value + '.webp')

// Start at the current slider value. A full cycle runs dusk to noon and
// back, easing at both ends, until paused or the visitor takes control.
const playing = ref(false)
let cycleFrame
function stopCycle() {
    cancelAnimationFrame(cycleFrame)
    playing.value = false
}
function toggleCycle() {
    if (playing.value) return stopCycle()
    playing.value = true
    const start = performance.now()
    const phase = Math.acos(2 * time.value - 1)
    function tick(now) {
        time.value = (1 + Math.cos(phase + (now - start) * Math.PI / 8000)) / 2
        cycleFrame = requestAnimationFrame(tick)
    }
    cycleFrame = requestAnimationFrame(tick)
}
watch([inView, running, selected, inspecting], stopCycle)
onBeforeUnmount(() => {
    stopCycle()
    clearTimeout(feedbackTimer)
})

watch(app, () => {canExpand.value = document.fullscreenEnabled})
watch([time, ready], ([value, loaded]) => { if (loaded) app.value.setTime(value) })
watch([app, settings], ([viewer, value]) => viewer?.setEffects(value))
watch(resolution, value => app.value?.setResolution(value))

const shelf = ref(null)
const pose = ref(null)
const editorPreview = ref(null)
const catalogPreview = ref(null)
const start = ref(null)
useTravel(shelf, progress => {
    pose.value = progress == null ? null : Math.round(progress * 15)
})
useTravel(editorPreview)
useTravel(catalogPreview)
useTravel(start)

function inspect(event) {
    if (event.pointerType === 'touch' || !(event.movementX || event.movementY)) return
    const el = event.currentTarget
    el.classList.add('inspecting')
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--x', (event.clientX - rect.left) / rect.width * 100 + '%')
    el.style.setProperty('--y', (event.clientY - rect.top) / rect.height * 100 + '%')
}

function choose(id) {
    inspecting.value = false
    selected.value = id
    const box = stage.value.getBoundingClientRect()
    if (box.top >= 0 && box.bottom <= innerHeight) return
    stage.value.scrollIntoView({block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
}

async function expand() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await stage.value.requestFullscreen()
}

async function copy(event) {
    const code = event.currentTarget.querySelector('code')
    try {
        await navigator.clipboard.writeText(command)
        feedback.value = 'Copied'
    } catch {
        window.getSelection().selectAllChildren(code)
        feedback.value = 'Selected'
    }
    clearTimeout(feedbackTimer)
    feedbackTimer = setTimeout(() => {feedback.value = ''}, 2000)
}
</script>

<template>
  <div class="homepage" @keydown.esc="menu = false">
    <div class="wrap" :data-scene="inspecting ? 'courtyard' : selected">
      <header>
        <a class="brand" href="/"><img :src="studio + 'threepipe.svg'" alt="">ThreePipe</a>
        <nav id="navigation" :class="{open: menu}" @click="menu = false">
          <a href="/guide/introduction.html">Docs</a>
          <a href="https://threepipe.org/examples/">Examples</a>
          <a href="https://threepipe.org/docs/">API</a>
          <a href="https://cloud.threepipe.org/catalog">Catalog</a>
          <a href="https://cloud.threepipe.org/drive">Cloud</a>
          <a href="https://editor.threepipe.org/">Editor<i class="out" aria-hidden="true"></i></a>
        </nav>
        <a class="github" href="https://github.com/repalash/threepipe" aria-label="GitHub"><span class="vpi-social-github"/></a>
        <a class="primary" href="/guide/getting-started.html">Get started<i class="out" aria-hidden="true"></i></a>
        <button class="menu" :aria-expanded="menu" aria-controls="navigation" @click="menu = !menu">{{ menu ? 'Close' : 'Menu' }}</button>
      </header>
      <main>
        <section class="hero" :class="{inspecting}" @keydown.esc="closeLayers">
          <Transition name="atmosphere">
            <div :key="selected" class="atmosphere" :class="inspecting ? 'courtyard' : selected" aria-hidden="true"/>
          </Transition>
          <Benchmark :inert="inspecting" v-model:running="running" :label="assets[selected]" :app="app" :enabled="enabled" :ready="ready" :failed="status === 'error'"/>
          <div ref="stage" class="stage" :inert="inspecting">
            <div class="viewport" :class="selected">
              <canvas ref="canvas" :class="{ready}" :aria-label="selected === 'courtyard' ? 'Move to steer sunlight, tap for wind or drag to orbit' : 'Drag to rotate ' + assets[selected]"></canvas>
              <Transition name="poster">
                <picture v-if="!ready" :key="selected">
                  <source v-if="selected === 'courtyard'" media="(min-width:961px)" :srcset="renderPosters + 'courtyard-wide.webp'">
                  <img :src="preview" :class="{'wide-poster': selected === 'courtyard'}" :alt="assets[selected]" fetchpriority="high">
                </picture>
              </Transition>
              <div v-if="comparing" class="compare" :style="{'--position': split + '%'}">
                <span v-show="split > 19">Base</span>
                <span v-show="split < 81">WebGI</span>
                <div class="divider">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7l-5 5 5 5m6-10 5 5-5 5"/></svg>
                </div>
                <input v-model.number="split" type="range" min="0" max="100" aria-label="Compare base rendering and WebGI" :aria-valuetext="split + '% base, ' + (100 - split) + '% WebGI'">
              </div>
            </div>
            <div class="controls">
              <select v-model="selected" :disabled="running" aria-label="3D model">
                <option v-for="(name, id) in assets" :key="id" :value="id">{{ name }}</option>
              </select>
              <template v-if="status !== 'error'">
                <div class="light">
                  <button v-if="selected === 'courtyard'" class="cycle" :disabled="running || !ready"
                          :aria-label="playing ? 'Pause day cycle' : 'Play day cycle'"
                          :title="playing ? 'Pause day cycle' : 'Play day cycle'" @click="toggleCycle">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="9.5"/>
                      <path v-if="playing" d="M10 8v8m4-8v8" stroke-width="2.5"/>
                      <path v-else d="M10 8v8l6-4z" fill="currentColor" stroke="none"/>
                    </svg>
                  </button>
                  <span v-else>{{ control }}</span>
                  <input v-model.number="time" :aria-label="control" :aria-valuetext="reading" @input="stopCycle" @pointerdown="stopCycle" :disabled="running || !ready" type="range" :min="selected === 'copper' ? .04 : 0" max="1" step=".01">
                  <output>{{ reading }}</output>
                </div>
                <button ref="layerButton" class="layers" :disabled="running || !ready" title="Inspect rendering layers" aria-label="Inspect rendering layers" @click="inspecting = true">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>
                  <span>Layers</span>
                </button>
                <button role="switch" :aria-checked="compare && enabled" :disabled="running || !ready || !enabled" @click="compare = !compare">Compare <span/></button>
              </template>
              <span v-else role="status">3D unavailable · <a :href="modelUrl(selected)" download>Download GLB</a></span>
              <button v-if="canExpand" :disabled="running" aria-label="Toggle fullscreen" @click="expand">
                <svg viewBox="0 0 24 24"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg>
              </button>
            </div>
            <div v-if="status !== 'error'" class="tuning">
              <button v-for="(label, key) in names" :key="key" role="switch" :aria-checked="effects[key]" :disabled="running || !ready" @click="effects[key] = !effects[key]">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path v-if="effects[key]" d="M3 8l3 3 7-7"/></svg>
                {{ label }}
              </button>
              <label>Resolution
                <input v-model.number="resolution" :disabled="running || !ready" type="range" min="25" max="100" step="5" aria-label="Resolution">
                <output>{{ resolution }}%</output>
              </label>
            </div>
          </div>
          <RenderLayers v-if="inspecting" :app="app" @close="closeLayers"/>
        </section>

        <section class="shelf">
          <div class="row">
            <h2>Try a model</h2>
            <a href="https://cloud.threepipe.org/catalog">Browse asset catalog<i class="out" aria-hidden="true"></i></a>
          </div>
          <p>Select a model to explore it in the viewer.</p>
          <div ref="shelf" class="models">
            <button v-for="id in Object.keys(assets).slice(1)" :key="id" :class="id" :aria-pressed="selected === id" :disabled="running" @click="choose(id)">
              <Turntable class="sample" :model="id" :pose="pose" mirror/>
              {{ assets[id] }}
            </button>
          </div>
        </section>

        <Tools :selected="selected" :name="assets[selected]"/>
        <section class="products" aria-label="Explore ThreePipe">
          <a :href="'https://editor.threepipe.org/?m=' + encodeURIComponent(modelUrl('lamp'))">
            <div ref="editorPreview" class="capture" @pointermove="inspect" @pointerleave="$event.currentTarget.classList.remove('inspecting')"><img loading="lazy" src="https://files.threepipe.org/a/f9f398a3386c8910/editor.webp" alt="Studio lamp in the ThreePipe Editor"></div>
            <h2>3D Editor<i class="out" aria-hidden="true"></i></h2>
            <p>Set up lighting, materials and cameras in the browser.</p>
          </a>
          <a href="https://cloud.threepipe.org/catalog">
            <div ref="catalogPreview" class="capture" @pointermove="inspect" @pointerleave="$event.currentTarget.classList.remove('inspecting')"><img loading="lazy" src="https://files.threepipe.org/a/b5b9fa1633fcf0fe/catalog.webp" alt="The ThreePipe Cloud asset catalog"></div>
            <h2>Cloud catalog<i class="out" aria-hidden="true"></i></h2>
            <p>Find models, environments and materials with licenses and credits.</p>
          </a>
        </section>
        <section ref="start" class="start">
          <div><h2>Start building</h2><a href="/guide/getting-started.html">Quickstart guide<i class="out" aria-hidden="true"></i></a></div>
          <button aria-label="Copy project command" @click="copy">
            <code><span aria-hidden="true" class="prompt"></span>{{ command }}</code>
            <span v-if="feedback" role="status">{{ feedback }}</span>
            <svg v-else viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/></svg>
          </button>
        </section>
      </main>
      <footer>
        <a class="brand" href="/"><img :src="studio + 'threepipe.svg'" alt="">ThreePipe</a>
        <a href="https://threepipe.org/docs/">API Reference</a>
        <a href="/guide/core-plugins.html">Plugins</a>
        <a href="https://3dviewer.xyz/">3D Viewer<i class="out" aria-hidden="true"></i></a>
        <a href="https://github.com/repalash/threepipe">GitHub<i class="out" aria-hidden="true"></i></a>
      </footer>
    </div>
  </div>
</template>

<style src="./home.css"></style>
