<script setup>
import {withBase} from 'vitepress'
import {tweakpaneEditorUrl} from './assets.js'
import {computed, onBeforeUnmount, ref, watch} from 'vue'

const props = defineProps({app: Object, label: String, hint: String, ready: Boolean, enabled: Boolean, failed: Boolean})
const running = defineModel('running', {type: Boolean})
const phase = ref('')
const history = ref([])
const intervals = []
let lastDraw = 0, pendingDraw
function draw() {
    lastDraw = performance.now()
    history.value = intervals.slice()
    pendingDraw = undefined
}
const results = ref([[], []])
const unit = ref('fps')
const modes = ['Base', 'WebGI']
const frames = 60
const curves = computed(() => phase.value ? results.value : [[], history.value])
const convert = ms => unit.value === 'fps' ? 1000 / ms : ms
const peak = computed(() => Math.max(0.001, ...curves.value.flat().map(convert)))
function average(data, units = true) {
    if (!data.length) return '—'
    const mean = data.reduce((sum, ms) => sum + ms, 0) / data.length
    return convert(mean).toFixed(1) + (units ? ' ' + unit.value : '')
}

function path(data) {
    const step = 300 / Math.max(1, (phase.value ? frames : data.length) - 1)
    return data.map((ms, i) => (i ? 'L' : 'M') + i * step + ' ' + (52 - convert(ms) / peak.value * 48)).join(' ')
}

watch(() => props.app, app => app?.monitor(ms => {
    // Sample every presented frame but redraw the SVG at most 15 times/s.
    intervals.push(ms)
    if (intervals.length > frames) intervals.shift()
    if (pendingDraw === undefined) pendingDraw = setTimeout(draw, Math.max(0, 67 - (performance.now() - lastDraw)))
}), {immediate: true})
watch(() => props.label, () => {
    intervals.length = 0
    history.value = []
    phase.value = ''
})
onBeforeUnmount(() => {
    clearTimeout(pendingDraw)
    props.app?.monitor(null)
})

function finish(complete = false) {
    props.app.benchmark(null)
    phase.value = complete ? 'Results' : ''
    running.value = false
}

function measure(index) {
    phase.value = modes[index]
    let warmup = 5
    props.app.benchmark(ms => {
        if (warmup-- > 0) return
        const data = results.value[index]
        data.push(ms)
        if (data.length === frames) {
            if (index === 0) measure(1)
            else finish(true)
        }
    }, index === 1)
}

function start() {
    results.value = [[], []]
    running.value = true
    measure(0)
}
</script>

<template>
  <div class="intro">
    <div class="headings">
      <div :inert="!!phase">
      <h1>3D for the web.<br><span>In real time.</span></h1>
      <p>threepipe is an open-source toolkit for three.js. Explore real-time lighting with <a :href="withBase('/package/webgi-plugins.html')">WebGI</a>.</p>
      <div class="cta">
        <a class="primary" :href="withBase('/guide/getting-started.html')">Get started</a>
        <a class="secondary" :href="withBase('/examples/')" target="_self">Examples</a>
        <a class="secondary" :href="tweakpaneEditorUrl('lamp', withBase('/examples/'))" target="_self">Editor</a>
      </div>
      <a class="agent" :href="withBase('/guide/getting-started.html#start-with-an-agent')">Build with an agent<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></a>
      </div>
      <div :inert="!phase">
      <small role="status">{{ running ? 'Testing · ' + phase : 'Benchmark complete' }}</small>
      <div class="title">{{ label }}</div>
      <p>Same camera path, 60 frames per pass on this device.</p>
      </div>
    </div>
    <div v-if="!failed" class="chart">
      <div class="readout">
        <span>{{ unit === 'fps' ? 'Frame rate' : 'Frame time' }}</span>
        <strong v-if="!phase" title="Average of the last rendered frames">{{ average(history, false) }}</strong>
        <div class="units">
          <button v-for="key in ['fps', 'ms']" :key="key" :aria-pressed="unit === key" @click="unit = key">{{ key }}</button>
        </div>
      </div>
      <svg viewBox="0 0 300 55" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="trace" x2="0" y2="1">
            <stop stop-color="var(--gold)" stop-opacity=".24"/>
            <stop offset="1" stop-color="var(--gold)" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path v-if="!phase && history.length > 1" :d="path(history) + ' L300 55 H0 Z'" fill="url(#trace)"/>
        <path v-for="(data, i) in curves" :key="i" :d="path(data)" :stroke="i ? 'var(--gold)' : '#bfbcc1'" fill="none" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
      </svg>
      <div v-if="phase" class="legend">
        <span v-for="(mode, i) in modes" :key="mode">{{ mode }} {{ average(results[i]) }}</span>
      </div>
      <span v-else-if="label === 'Courtyard' && enabled" class="hint controls-hint">
        <span class="steer">Move to steer the sun · </span><span class="gust">Tap for wind · </span>Drag to orbit
      </span>
      <span v-else class="hint">{{ enabled ? hint : 'Enable an effect to run a comparison.' }}</span>
    </div>
    <div class="actions">
      <button v-if="running" @click="finish()"><span class="stop"/>Stop test</button>
      <button v-else-if="!failed" :disabled="!ready || !enabled" @click="start"><span class="play"/>{{ phase ? 'Run again' : 'Run benchmark' }}</button>
      <button v-if="phase && !running" @click="phase = ''">Close</button>
      <a v-else :href="withBase('/plugin/SSGIPlugin.html#basic-setup')"><svg class="code" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 7-5 5 5 5m8-10 5 5-5 5"/></svg>View code</a>
    </div>
  </div>
</template>

<style scoped>
.intro {max-width:28rem;z-index:1}
.headings {display:grid}
.headings > div {grid-area:1/1;align-self:center}
.headings > [inert] {visibility:hidden}
h1,.title {font-size:clamp(32px,4.1vw,62px);line-height:1.07;font-weight:500;letter-spacing:-.055em}
h1 span {color:var(--secondary,#aaa5a3)}
p {color:var(--body,#dedbdd);font-size:clamp(16px,1.4vw,20px);max-width:32ch;margin:1.15em 0;text-wrap:pretty}
small {display:block;margin-bottom:1em;color:var(--gold)}
.legend,.actions,.readout,.units {display:flex;align-items:center;gap:clamp(12px,2vw,28px);flex-wrap:wrap}
.actions {margin-top:.9em;gap:.4em 1.4em;font-size:.92em}
/* the page's calls to action: one primary, two secondary */
.cta {display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:1.4em}
.cta a {display:inline-flex;align-items:center;min-height:44px;padding:0 1.15em;border-radius:.5em;font-weight:550}
.secondary {border:1px solid color-mix(in srgb,currentColor 32%,transparent);color:inherit}
.secondary:is(:hover,:focus-visible) {border-color:var(--gold)}
/* a narrow copy column (tablets, small laptops): the primary on its own row, the two secondary under it */
@media (min-width:761px) and (max-width:1100px) {
  .cta {display:grid;grid-template-columns:1fr 1fr;max-width:19em}
  .cta .primary {grid-column:1/-1}
  .cta a {justify-content:center}
}
.agent {display:inline-flex;align-items:center;gap:.25em;min-height:40px;margin-top:.5em;font-size:.92em;color:var(--quiet,#aca8a4)}
.agent svg {width:1em;stroke:currentColor;fill:none;stroke-width:2}
/* the benchmark and its code: tools of the scene, text buttons */
.actions :is(button,a) {display:inline-flex;align-items:center;gap:.55em;min-height:40px;color:inherit}
.actions :is(button,a):is(:hover,:focus-visible) {color:var(--gold)}
.actions .code {width:1.25em;stroke:currentColor;fill:none;stroke-width:1.8}
.chart {max-width:345px;width:91%;font-size:13px;font-variant-numeric:tabular-nums;text-align:left}
.readout {gap:.7em}
.readout strong {color:var(--gold);font-weight:500}
.units {margin-left:auto;gap:.95em}
@media (pointer:coarse) {.units {gap:0} .units button {min-width:40px;min-height:40px}}
.units button {padding:.35em 0;color:var(--quiet,#aca8a4)}
.units button[aria-pressed=true] {color:var(--gold)}
.legend {gap:.85em}
.legend span::before, small::before {content:"";display:inline-block;width:7px;height:7px;background:#bfbcc1;margin-right:7px;border-radius:50%}
.legend span:last-child::before,small::before {background:var(--gold)}
.hint {color:var(--quiet,#a7a3a0);font-size:12px}
.chart > svg {width:100%;height:clamp(32px,3.7vw,60px);stroke:none;margin:.2em 0}
.play,.stop {display:inline-block}
.play {border:solid transparent;border-width:.41em 0 .41em .68em;border-left-color:currentColor}
.stop {width:.75em;height:.75em;background:currentColor}
@media (hover:none), (prefers-reduced-motion:reduce) {
    .controls-hint .steer {display:none}
}
@media (prefers-reduced-motion:reduce), (hover:hover) and (max-width:1050px) {
    .controls-hint .gust {display:none}
}
@media(max-width:760px) {
  /* the scene (order 2) comes between the copy and its frame rate */
  .intro {display:contents}
  .headings,.chart,.actions {position:relative;z-index:1}
  .headings {margin-top:1.25rem;text-align:center}
  .chart {order:3}
  .actions {order:4}
  .legend,.actions,.cta {justify-content:center}
  .cta {gap:8px}
  .cta a {padding:0 1em}
  p {margin:.8em auto}
  .chart {margin:0 auto}
  .actions {margin-top:0}
  .hint {display:block;visibility:hidden;height:1.45em}
  .hint {visibility:visible}
}
</style>
