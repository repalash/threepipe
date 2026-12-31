<script setup>
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {withBase} from 'vitepress'
import {catalogShot, modelUrl, posterUrl, studioShot, thumbnails, tweakpaneEditorUrl, tweakpaneShot} from './assets.js'
import {useStage} from './useStage.js'
import {studios} from './studios.js'
import Benchmark from './Benchmark.vue'
import RenderLayers from './RenderLayers.vue'
import Tools from './Tools.vue'
import {useTravel} from './useTravel.js'
import {cloud, features} from './features.js'

const assets = Object.fromEntries(Object.entries(studios).map(([key, studio]) => [key, studio.name]))
const values = ref(Object.fromEntries(Object.entries(studios).map(([key, studio]) => [key, studio.value])))
const selected = ref('courtyard')
const wanted = ref('courtyard') // the pressed button: selected follows once its preview can be shown
onMounted(() => {
    const name = new URLSearchParams(location.search).get('model')
    if (Object.hasOwn(studios, name)) selected.value = wanted.value = name
})
// The previews of the other scenes, downloaded once each: a model takes seconds to load, and without its preview the
// stage would be empty meanwhile.
const previews = new Map()
function loadPreview(name) {
    if (!previews.has(name)) {
        const image = new Image()
        image.src = posterUrl(name, matchMedia('(min-width:761px)').matches)
        previews.set(name, image.decode().catch(() => previews.delete(name)))
    }
    return previews.get(name)
}
async function choose(name) {
    wanted.value = name
    // The scene on the page stays until then, but not for ever on a bad connection.
    await Promise.race([loadPreview(name), new Promise(resolve => setTimeout(resolve, 5000))])
    if (wanted.value === name) selected.value = name
}
const stage = ref(null)
const dock = ref(null)
const shooting = ref(false)
const zoom = ref(1)
let observer
function positionCamera() {
    if (!dock.value || !stage.value) return
    const frame = dock.value.getBoundingClientRect()
    const hero = stage.value.getBoundingClientRect()
    shooting.value = !running.value && !inspecting.value && !document.fullscreenElement &&
        frame.top < innerHeight && hero.bottom < innerHeight - frame.top
}
onMounted(() => {
    observer = new IntersectionObserver(positionCamera, {threshold: Array.from({length: 11}, (_, i) => i / 10)})
    observer.observe(stage.value)
    observer.observe(dock.value)
    document.addEventListener('fullscreenchange', positionCamera)
})
onBeforeUnmount(() => {
    observer?.disconnect()
    document.removeEventListener('fullscreenchange', positionCamera)
})
const canvas = ref(null)
// Every device starts the viewer once the page has loaded; the WebGI capture shows until its first frame.
const {app, status, inView} = useStage(canvas, selected)
const running = ref(false)
const inspecting = ref(false)
const layerButton = ref(null)

function closeLayers() {
    if (!inspecting.value) return
    inspecting.value = false
    nextTick(() => {
        stage.value?.scrollIntoView({block: 'nearest', behavior: 'instant'}) // back from the layers' place on a phone
        layerButton.value?.focus({preventScroll: true})
    })
}
const ready = computed(() => status.value === 'ready')
// The last frame of the previous scene stays on the canvas until the new scene's preview covers it.
const covered = ref(true)
watch(selected, () => { covered.value = false })
const stopPreviews = watch(ready, async loaded => {
    if (!loaded || navigator.connection?.saveData) return
    nextTick(() => stopPreviews())
    for (const name of Object.keys(studios)) await loadPreview(name) // one by one, after the first scene
})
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
    if (selected.value === 'coupe') return Math.round((time.value - 0.5) * 40) + '°'
    if (control.value === 'Roughness') return time.value.toFixed(2)
    if (selected.value === 'watch') {
        const minutes = Math.floor(time.value * 720) % 720
        return (Math.floor(minutes / 60) || 12) + ':' + String(minutes % 60).padStart(2, '0')
    }
    return Math.round(time.value * 100) + '%'
})
const compare = ref(false)
const split = ref(42)
const resolution = ref(100)
const effects = ref({bounce: true, reflections: true, occlusion: true})
const names = {bounce: 'Global illumination', reflections: 'Reflections', occlusion: 'Ambient occlusion'}
const enabled = computed(() => Object.values(effects.value).some(Boolean))
const comparing = computed(() => !shooting.value && compare.value && enabled.value && !running.value && ready.value)
const settings = computed(() => ({...effects.value, split: !shooting.value && compare.value ? split.value / 100 : 0}))
const menu = ref(false)
const feedback = ref('')
let feedbackTimer
const command = 'npm create threepipe@latest'
const canExpand = ref(false)
const preview = computed(() => posterUrl(selected.value))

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
watch([inView, running, selected, inspecting, shooting], stopCycle)
watch([shooting, zoom, ready], () => {
    if (ready.value) app.value.setZoom(shooting.value ? zoom.value : 1)
})
watch([inspecting, running], positionCamera)
const cycle = computed(() => selected.value === 'courtyard' || selected.value === 'pagoda')
let brightness = studios.lamp.value
let press
function steer(event) {
    if (selected.value !== 'coupe' || event.buttons || event.pointerType !== 'mouse' || running.value ||
        shooting.value || !ready.value || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const box = event.currentTarget.getBoundingClientRect()
    time.value = Math.max(0, Math.min(1, Math.round((event.clientX - box.left) / box.width * 100) / 100))
}
function tap(event) {
    if (!['lamp', 'watch'].includes(selected.value) || running.value || !ready.value || !press ||
        event.pointerId !== press.pointerId || Math.hypot(press.clientX - event.clientX, press.clientY - event.clientY) > 6) return
    if (selected.value === 'watch') {
        const now = new Date()
        time.value = (now.getHours() % 12 * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 43200
        return
    }
    if (time.value) brightness = time.value
    time.value = time.value ? 0 : brightness
}
onBeforeUnmount(() => {
    stopCycle()
    clearTimeout(feedbackTimer)
})

watch(app, viewer => {
    canExpand.value = document.fullscreenEnabled
    viewer?.autoResolution(value => { resolution.value = value })
})
watch([time, ready], ([value, loaded]) => { if (loaded) app.value.setTime(value) })
watch([app, settings], ([viewer, value]) => viewer?.setEffects(value))
watch(resolution, value => app.value?.setResolution(value))

const editor = tweakpaneEditorUrl('lamp', withBase('/examples/'))
const editorPreview = ref(null)
const catalogPreview = ref(null)
const start = ref(null)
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

// The split handle follows the pointer it captured (a finger or the mouse), anywhere along its height.
function grabSplit(event) {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragSplit(event)
}
function dragSplit(event) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const box = event.currentTarget.parentElement.getBoundingClientRect()
    split.value = Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * 100)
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
  <div id="top" class="homepage" @keydown.esc="menu = false">
    <a class="news" href="https://studio.threepipe.org/?quick=1">
      <b>New</b>
      <span><strong>Light Studio</strong> (beta)<span class="more">: light your 3D model, and make photos and films of it</span></span>
      <span class="go">Try it<i class="out" aria-hidden="true"></i></span>
    </a>
    <div class="wrap" :data-scene="inspecting ? 'courtyard' : selected">
      <header>
        <a class="brand" :href="withBase('/')"><img :src="withBase('/logo.svg')" alt="">threepipe</a>
        <nav id="navigation" :class="{open: menu}" @click="menu = false">
          <a :href="withBase('/guide/getting-started.html')">Docs</a>
          <a :href="withBase('/examples/')" target="_self">Examples</a>
          <a :href="withBase('/docs/')" target="_self">API</a>
          <a href="https://cloud.threepipe.org/catalog">Catalog</a>
          <a href="https://cloud.threepipe.org/drive">Cloud</a>
          <a :href="editor" target="_self">Editor</a>
          <a href="https://studio.threepipe.org">Light Studio</a>
        </nav>
        <a class="github" href="https://github.com/repalash/threepipe" aria-label="GitHub"><span class="vpi-social-github"/></a>
        <a class="primary" :href="withBase('/guide/getting-started.html')">Get started<i class="out" aria-hidden="true"></i></a>
        <button class="menu" :aria-expanded="menu" aria-controls="navigation" :aria-label="menu ? 'Close menu' : 'Open menu'" @click="menu = !menu">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="menu" d="m6 6 12 12M18 6 6 18"/><path v-else d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </header>
      <main>
        <section class="hero" :class="{inspecting}" @keydown.esc="closeLayers">
          <Transition name="atmosphere">
            <div :key="selected" class="atmosphere" :style="{'--level': time}" :class="inspecting ? 'courtyard' : selected" aria-hidden="true"/>
          </Transition>
          <Benchmark :inert="inspecting" v-model:running="running" :label="assets[selected]" :hint="studios[selected].hint" :app="app" :enabled="enabled" :ready="ready" :failed="status === 'error'"/>
          <div ref="stage" class="stage" :inert="inspecting">
            <div v-if="shooting" class="viewport" :class="selected">
              <picture>
                <source media="(min-width:761px)" :srcset="posterUrl(selected, true)">
                <img :src="preview" :alt="assets[selected]" fetchpriority="high" decoding="sync">
              </picture>
            </div>
            <Teleport :to="dock || 'body'" :disabled="!shooting">
            <div class="viewport" :class="selected" @pointermove="steer" @pointerdown="press = $event" @pointerup="tap" @pointercancel="press = null">
              <canvas ref="canvas" :class="{ready, kept: !covered}" :aria-label="selected === 'courtyard' ? 'Move to steer sunlight, tap for wind or drag to orbit' : 'Drag to rotate ' + assets[selected]"></canvas>
              <Transition name="poster">
                <picture v-if="!ready" :key="selected">
                  <source media="(min-width:761px)" :srcset="posterUrl(selected, true)">
                  <img @load="covered = true" :src="preview" :alt="assets[selected]" fetchpriority="high" decoding="sync">
                </picture>
              </Transition>
              <div v-if="comparing" class="compare" :style="{'--position': split + '%'}">
                <span v-show="split > 19">Base</span>
                <span v-show="split < 81">WebGI</span>
                <div class="divider" @pointerdown.stop="grabSplit" @pointermove="dragSplit">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7l-5 5 5 5m6-10 5 5-5 5"/></svg>
                </div>
                <input v-model.number="split" type="range" min="0" max="100" aria-label="Compare base rendering and WebGI" :aria-valuetext="split + '% base, ' + (100 - split) + '% WebGI'">
              </div>
            </div>
            </Teleport>
            <div class="subjects" role="group" aria-label="3D model">
              <button v-for="(name, id) in assets" :key="id" :class="id" :aria-pressed="wanted === id" :disabled="running" :title="name" @pointerenter="loadPreview(id)" @click="choose(id)">
                <img :src="thumbnails + id + '.webp'" alt="" width="64" height="64" decoding="async">
                <span>{{ name }}</span>
              </button>
            </div>
            <div class="controls">
              <template v-if="status !== 'error'">
                <div class="light">
                  <button v-if="cycle" class="cycle" :disabled="running || !ready"
                          :aria-label="playing ? 'Pause day cycle' : 'Play day cycle'"
                          :title="playing ? 'Pause day cycle' : 'Play day cycle'" @click="toggleCycle">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="9.5"/>
                      <path v-if="playing" d="M10 8v8m4-8v8" stroke-width="2.5"/>
                      <path v-else d="M10 8v8l6-4z" fill="currentColor" stroke="none"/>
                    </svg>
                  </button>
                  <svg v-else-if="selected === 'coupe'" viewBox="0 0 24 24" aria-hidden="true" :style="{transform:'rotate(' + (time - .5) * 210 + 'deg)'}">
                    <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2"/><path d="M2 11Q12 8 22 11M12 14v8M12 2v3"/>
                  </svg>
                  <span v-else>{{ control }}</span>
                  <input v-model.number="time" :aria-label="control" :aria-valuetext="reading" @input="stopCycle" @pointerdown="stopCycle" :disabled="running || !ready" type="range" :min="control === 'Roughness' ? .04 : 0" :max="selected === 'watch' ? .999 : 1" :step="selected === 'watch' ? 'any' : .01">
                  <output>{{ reading }}</output>
                </div>
                <button ref="layerButton" class="layers" :disabled="running || !ready" title="Inspect rendering layers" aria-label="Inspect rendering layers" @click="inspecting = true">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>
                  <span>Layers</span>
                </button>
                <button role="switch" :aria-checked="compare && enabled" :disabled="running || !ready || !enabled" @click="compare = !compare">Compare <span/></button>
              </template>
              <span v-else role="status">3D unavailable<template v-if="!studios[selected].bought"> · <a :href="modelUrl(selected)" download>Download GLB</a></template></span>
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

        <Tools id="photo" v-model:zoom="zoom" :selected="selected" :name="assets[selected]" :ready="ready" :app="app"
               :active="shooting" :failed="status === 'error'" :poster="preview" @dock="dock = $event" @activate="shooting = true"/>
        <section class="studio" aria-labelledby="light-studio">
          <a class="capture" href="https://studio.threepipe.org" tabindex="-1" aria-hidden="true"><img loading="lazy" :src="studioShot" alt=""></a>
          <div>
            <h2 id="light-studio">Light Studio <small>beta</small></h2>
            <p>A photo studio for 3D models. Place lights, choose a camera and a lens, and make photos, turntables and films.</p>
            <a href="https://studio.threepipe.org">Open Light Studio<i class="out" aria-hidden="true"></i></a>
          </div>
        </section>
        <section class="products" aria-label="Explore threepipe">
          <a :href="editor" target="_self">
            <div ref="editorPreview" class="capture" @pointermove="inspect" @pointerleave="$event.currentTarget.classList.remove('inspecting')"><img loading="lazy" :src="tweakpaneShot" alt="The mushroom lamp in the Tweakpane Editor"></div>
            <h2>3D Editor</h2>
            <p>Set up lighting, materials and cameras in the browser.</p>
          </a>
          <a href="https://cloud.threepipe.org/catalog">
            <div ref="catalogPreview" class="capture" @pointermove="inspect" @pointerleave="$event.currentTarget.classList.remove('inspecting')"><img loading="lazy" :src="catalogShot" alt="The threepipe cloud asset catalog"></div>
            <h2>Asset catalog</h2>
            <p>39,000 free models, materials, environments and more, each with its license.</p>
          </a>
        </section>
        <section class="under cloud" aria-labelledby="cloud">
          <h2 id="cloud">Keep and share in the cloud</h2>
          <ul>
            <li v-for="f in cloud" :key="f.title">
              <a :href="f.link.startsWith('/') ? withBase(f.link) : f.link">
                <h3>{{ f.title }}</h3>
                <p>{{ f.text }}</p>
              </a>
            </li>
          </ul>
        </section>
        <section ref="start" class="start">
          <div><h2>Start building</h2><a :href="withBase('/guide/getting-started.html')">Quickstart guide<i class="out" aria-hidden="true"></i></a></div>
          <button aria-label="Copy project command" @click="copy">
            <code><span aria-hidden="true" class="prompt"></span>{{ command }}</code>
            <span v-if="feedback" role="status">{{ feedback }}</span>
            <svg v-else viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/></svg>
          </button>
        </section>
        <section class="under" aria-labelledby="under-hood">
          <h2 id="under-hood">Under the hood</h2>
          <ul>
            <li v-for="f in features" :key="f.title">
              <a :href="withBase(f.link)">
                <h3>{{ f.title }}</h3>
                <p>{{ f.text }}</p>
              </a>
            </li>
          </ul>
          <p class="also">Also from us: <a href="https://3dviewer.xyz/">3D Viewer</a>, an offline app for macOS and Windows, and <a href="https://ijewel3d.com/">iJewel3D</a>, for jewellery. <a :href="withBase('/guide/features.html')">All features</a></p>
        </section>
      </main>
      <footer>
        <a class="brand" :href="withBase('/')"><img :src="withBase('/logo.svg')" alt="">threepipe</a>
        <a :href="withBase('/docs/')" target="_self">API Reference</a>
        <a :href="withBase('/guide/core-plugins.html')">Plugins</a>
        <a href="https://3dviewer.xyz/">3D Viewer<i class="out" aria-hidden="true"></i></a>
        <a href="https://github.com/repalash/threepipe">GitHub<i class="out" aria-hidden="true"></i></a>
        <a :href="withBase('/privacy.html')">Privacy</a>
        <a :href="withBase('/terms.html')">Terms</a>
      </footer>
    </div>
  </div>
</template>

<style src="./home.css"></style>
