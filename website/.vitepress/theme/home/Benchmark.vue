<script setup>
import {computed, ref} from 'vue'

const props = defineProps({app: Object, label: String, gi: Boolean, ready: Boolean})
const running = defineModel('running', {type: Boolean})
const phase = ref('')
const results = ref([[], []])
const modes = ['Direct light', 'WebGI']
const frames = 60
const peak = computed(() => Math.max(16, ...results.value.flat()))
const path = data => data.map((ms, i) => (i ? 'L' : 'M') + i * 5 + ' ' + (62 - ms / peak.value * 60)).join(' ')
const average = data => data.length ? (data.reduce((sum, ms) => sum + ms, 0) / data.length).toFixed(1) + ' ms' : '—'

function finish(complete = false) {
    props.app.benchmark(null)
    props.app.setGI(props.gi)
    phase.value = complete ? 'Results' : ''
    running.value = false
}

// Identical camera paths, equal sample counts. Skip initial shader compilation
// and never mix the two modes or present a canned performance score.
function measure(index) {
    phase.value = modes[index]
    props.app.setGI(index === 1)
    let warmup = 5
    props.app.benchmark(ms => {
        if (warmup-- > 0) return
        const data = results.value[index]
        data.push(ms)
        if (data.length === frames) {
            if (index === 0) measure(1)
            else finish(true)
        }
    })
}

function start() {
    results.value = [[], []]
    running.value = true
    measure(0)
}
</script>

<template>
  <div class="intro">
    <template v-if="!phase">
      <h1>3D for the web.<br><span>In real time.</span></h1>
      <p>ThreePipe is an open-source toolkit for three.js. Explore real-time lighting with <a href="/package/webgi-plugins.html">WebGI</a>.</p>
    </template>
    <template v-else>
      <small role="status">{{ running ? 'Testing · ' + phase : 'Benchmark complete' }}</small>
      <h1>{{ label }}</h1>
      <p>Average frame time on this device</p>
      <svg viewBox="0 0 300 65" aria-hidden="true">
        <path v-for="(data, i) in results" :key="i" :d="path(data)" :stroke="i ? 'var(--gold)' : '#bfbcc1'" fill="none" stroke-width="1.6"/>
      </svg>
      <div class="legend">
        <span v-for="(mode, i) in modes" :key="mode">{{ mode }} {{ average(results[i]) }}</span>
      </div>
    </template>
    <div class="actions">
      <button v-if="running" class="primary" @click="finish()"><span class="stop"/> Stop test</button>
      <button v-else class="primary" :disabled="!ready" @click="start"><span class="play"/> {{ phase ? 'Run again' : 'Run benchmark' }}</button>
      <button v-if="phase && !running" @click="phase = ''">Close</button>
      <a v-else href="/plugin/SSGIPlugin.html#basic-setup">&lt; / &gt; &nbsp; View code</a>
    </div>
  </div>
</template>

<style scoped>
.intro {max-width: 27rem}
h1 {font-size:clamp(32px, 4vw, 60px); line-height:1.1; font-weight:500; letter-spacing:-.05em}
h1 span {color:#aaa5a3}
p {color:#dedbdd; font-size:clamp(16px,1.4vw,20px); max-width:32ch; margin:1.2em 0; text-wrap:pretty}
small {display:block; margin-bottom:1em; color:var(--gold)}
.legend, .actions {display:flex; align-items:center; gap:clamp(12px,2.2vw,32px); flex-wrap:wrap}
.actions {margin-top:1.8em}
.legend {font-size:13px; font-variant-numeric:tabular-nums}
.legend span:last-child {color:var(--gold)}
.intro svg {width:100%; max-width:360px;stroke:none}
.play, .stop {display:inline-block;margin-right:.65em}
.play {border:solid transparent;border-width:.41em 0 .41em .68em;border-left-color:currentColor}
.stop {width:.75em;height:.75em;background:currentColor}
@media (max-width:760px) {
  .intro {margin:1.6rem auto 0;text-align:center}
  .legend,.actions {justify-content:center}
  p {margin:1em auto}
  svg {margin:auto}
}
</style>
