<script setup>
import {computed, ref, watch} from 'vue'
import {withBase} from 'vitepress'
import {useStage} from './useStage.js'
import Benchmark from './Benchmark.vue'
import Tools from './Tools.vue'

const assets = {
    courtyard: 'Courtyard', lamp: 'Mushroom lamp', coupe: 'Silver coupe',
    pagoda: 'Pagoda', copper: 'Copper', olive: 'Olive tree',
}
const selected = ref('courtyard')
const stage = ref(null)
const canvas = ref(null)
const {app, status} = useStage(canvas, selected)
const running = ref(false)
const ready = computed(() => status.value === 'ready')
const time = ref(0.8)
const gi = ref(true)
const menu = ref(false)
const copied = ref(false)
const command = 'npm create threepipe@latest'
const canExpand = ref(false)
const preview = computed(() => withBase('/home/' + selected.value + '.webp'))

watch(app, () => {canExpand.value = document.fullscreenEnabled})
watch(time, value => app.value?.setTime(value))
watch(gi, value => app.value?.setGI(value))

function choose(id) {
    selected.value = id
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
        copied.value = true
        setTimeout(() => {copied.value = false}, 2000)
    } catch {
        window.getSelection().selectAllChildren(code)
    }
}
</script>

<template>
  <div class="homepage" @keydown.esc="menu = false">
    <div class="wrap">
      <header>
        <a class="brand" href="/"><img src="/home/threepipe.svg" alt="">ThreePipe</a>
        <nav id="navigation" :class="{open: menu}" @click="menu = false">
          <a href="/guide/introduction.html">Docs</a>
          <a href="https://threepipe.org/examples/">Examples</a>
          <a href="https://cloud.threepipe.org/catalog">Catalog</a>
          <a href="https://cloud.threepipe.org/drive">Cloud</a>
          <a href="https://editor.threepipe.org/">Editor<i class="out" aria-hidden="true"></i></a>
        </nav>
        <a class="github" href="https://github.com/repalash/threepipe" aria-label="GitHub"><span class="vpi-social-github"/></a>
        <a class="primary" href="/guide/getting-started.html">Get started<i class="out" aria-hidden="true"></i></a>
        <button class="menu" :aria-expanded="menu" aria-controls="navigation" @click="menu = !menu">{{ menu ? 'Close' : 'Menu' }}</button>
      </header>
      <main>
        <section class="hero">
          <Benchmark :key="selected" v-model:running="running" :label="assets[selected]" :app="app" :gi="gi" :ready="ready"/>
          <div ref="stage" class="stage">
            <div class="viewport" :style="{'--light': time}">
              <canvas ref="canvas" :class="{ready}" :aria-label="'Drag to rotate ' + assets[selected]"></canvas>
              <img v-if="!ready" :src="preview" :alt="assets[selected]" fetchpriority="high">
            </div>
            <div class="controls">
              <select v-model="selected" :disabled="running" aria-label="3D model">
                <option v-for="(name, id) in assets" :key="id" :value="id">{{ name }}</option>
              </select>
              <template v-if="status !== 'error'">
                <label class="light">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 0v4m0 16v4M0 12h4m16 0h4M3 3l3 3m12 12 3 3M3 21l3-3M18 6l3-3"/></svg>
                  <input v-model.number="time" aria-label="Time of day" :disabled="running || !ready" type="range" min="0" max="1" step=".01">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2a10 10 0 1 0 12 12A10 10 0 0 1 10 2Z"/></svg>
                </label>
                <button role="switch" :aria-checked="gi" :disabled="running || !ready" @click="gi = !gi">WebGI <span/></button>
              </template>
              <span v-else role="status">3D unavailable · <a :href="withBase('/home/' + selected + '.glb')" download>Download GLB</a></span>
              <button v-if="canExpand && !running" aria-label="Toggle fullscreen" @click="expand">
                <svg viewBox="0 0 24 24"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg>
              </button>
            </div>
          </div>
        </section>

        <section class="shelf">
          <div class="row">
            <h2>Try a model</h2>
            <a href="https://cloud.threepipe.org/catalog">Browse asset catalog<i class="out" aria-hidden="true"></i></a>
          </div>
          <p>Select a model to explore it in the viewer.</p>
          <div class="models">
            <button v-for="id in Object.keys(assets).slice(1)" :key="id" :class="id" :aria-pressed="selected === id" :disabled="running" @click="choose(id)">
              <img :src="withBase('/home/' + id + '.webp')" alt="">{{ assets[id] }}
            </button>
          </div>
        </section>

        <Tools :selected="selected" :name="assets[selected]"/>
        <section class="start">
          <div><h2>Start building</h2><a href="/guide/getting-started.html">Quickstart guide<i class="out" aria-hidden="true"></i></a></div>
          <button aria-label="Copy project command" @click="copy">
            <code>{{ command }}</code>
            <span v-if="copied" role="status">Copied</span>
            <svg v-else viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/></svg>
          </button>
        </section>
      </main>
      <footer>
        <a class="brand" href="/"><img src="/home/threepipe.svg" alt="">ThreePipe</a>
        <a href="https://threepipe.org/docs/">API Reference</a>
        <a href="/guide/core-plugins.html">Plugins</a>
        <a href="https://3dviewer.xyz/">3D Viewer<i class="out" aria-hidden="true"></i></a>
        <a href="https://github.com/repalash/threepipe">GitHub<i class="out" aria-hidden="true"></i></a>
      </footer>
    </div>
  </div>
</template>

<style src="./home.css"></style>
