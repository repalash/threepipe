<script setup>
import {ref, computed, watch} from 'vue'
import {modelUrl, posterUrl, studio} from './assets.js'
import {useStage} from './useStage.js'
import {useTravel} from './useTravel.js'
import Turntable from './Turntable.vue'

const props = defineProps({selected: String, name: String})
const tools = [
    {name: '3D Editor', text: 'Adjust materials, lights and animations.', icon: 'M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10'},
    {name: 'Catalog', text: 'Find models, materials and environments.', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'},
    {name: 'Cloud', text: 'Host files and share permanent links.', icon: 'M6 19a5 5 0 0 1-.7-10A7 7 0 0 1 19 10a4.5 4.5 0 0 1-1 9Z'},
    {name: 'Plugins', text: 'Extend the renderer.', icon: 'M12 2 2 7l10 5 10-5L12 2ZM2 12l10 5 10-5M2 17l10 5 10-5'},
]
const samples = {SheenChair: 'Sheen chair', GlassVaseFlowers: 'Glass vase', Lantern: 'Lantern'}
const catalog = 'https://cloud.threepipe.org/catalog'
const tab = ref(0)
const canvas = ref(null)
const panels = ref(null)
const progress = ref(null)
const pose = computed(() => progress.value == null ? null : Math.round(progress.value * 15))
const finishes = {Vermilion: '#c51c0b', Porcelain: '#fff3db', Cobalt: '#2543aa', Sage: '#799587', Graphite: '#343338'}
const color = ref('#c51c0b')
const roughness = ref(0.2)
const editor = 'https://editor.threepipe.org/?m=' + encodeURIComponent(modelUrl('lamp'))
const {app, status} = useStage(canvas, ref('lamp'), true, computed(() => tab.value === 0))
watch([color, roughness, status], () => app.value?.setMaterial(color.value, roughness.value))

useTravel(panels, value => { progress.value = value == null ? null : Math.round(value * 120) / 120 })
watch([progress, status, tab], () => {
    if (tab.value === 0 && status.value === 'ready') app.value.setStudioLight(progress.value ?? 0.5)
})

function navigate(event) {
    const n = tools.length
    const next = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -tab.value, End: n - 1 - tab.value}[event.key]
    if (next === undefined) return
    event.preventDefault()
    tab.value = (tab.value + next + n) % n
    event.currentTarget.querySelectorAll('button')[tab.value].focus({preventScroll: true})
}
</script>

<template>
  <section class="tools" aria-label="ThreePipe tools">
    <div class="choices" role="tablist" aria-label="Tools" :style="{'--index': tab}" @keydown="navigate">
      <button v-for="(tool, i) in tools" :id="'tool-' + i" :key="tool.name" role="tab"
              :aria-controls="'panel-' + i" :aria-selected="tab === i" :tabindex="tab === i ? 0 : -1" @click="tab = i">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="tool.icon"/></svg>
        <strong>{{ tool.name }}</strong>
        <span>{{ tool.text }}</span>
      </button>
    </div>
    <div ref="panels" class="panels">
      <div id="panel-0" role="tabpanel" aria-labelledby="tool-0" :inert="tab !== 0" class="panel workbench">
        <div class="model">
          <canvas ref="canvas" :class="{ready: status === 'ready'}" aria-label="Rotate the lamp"></canvas>
          <img v-if="status !== 'ready'" :src="studio + 'lamp.webp'" alt="Mushroom lamp">
        </div>
        <div class="material">
          <template v-if="status === 'ready'">
            <label>Color <input v-model="color" type="color"></label>
            <div class="finishes" role="group" aria-label="Enamel colors">
              <button v-for="(hex, label) in finishes" :key="hex" :title="label" :aria-label="label" :aria-pressed="color === hex"
                      :style="{'--finish': hex}" @click="color = hex"></button>
            </div>
            <label>Roughness <input v-model.number="roughness" type="range" step=".01" min=".04" max="1"> {{ roughness.toFixed(2) }}</label>
          </template>
          <p v-else>Mushroom lamp</p>
          <a :href="editor" target="_blank" rel="noopener">Open editor<i class="out" aria-hidden="true"></i></a>
        </div>
      </div>
      <div id="panel-1" role="tabpanel" aria-labelledby="tool-1" :inert="tab !== 1" class="panel collection">
        <div class="samples">
          <a v-for="(label, id) in samples" :key="id" :href="catalog + '?a=khronos/' + id" target="_blank" rel="noopener">
            <img loading="lazy" :src="'https://files.threepipe.org/p/samples/khronos/' + id + '/thumb-512.webp'" alt="">
            {{ label }}
          </a>
        </div>
        <a :href="catalog" target="_blank" rel="noopener">Browse catalog<i class="out" aria-hidden="true"></i></a>
      </div>
      <div id="panel-2" role="tabpanel" aria-labelledby="tool-2" :inert="tab !== 2" class="panel detail">
        <img v-if="selected === 'courtyard'" :src="posterUrl(selected)" alt="">
        <Turntable v-else :key="selected" :model="selected" :pose="pose"/>
        <div>
          <h2>{{ name }}</h2>
          <p>Download this model and upload it to your drive to share a link.</p>
          <a :href="modelUrl(selected)" download>Download GLB ↓</a>
          <a href="https://cloud.threepipe.org/drive" target="_blank" rel="noopener">Open drive<i class="out" aria-hidden="true"></i></a>
        </div>
      </div>
      <div id="panel-3" role="tabpanel" aria-labelledby="tool-3" :inert="tab !== 3" class="panel detail">
        <Turntable model="copper" :pose="pose"/>
        <div>
          <h2>Plugins</h2>
          <a href="/package/webgi-plugins.html">WebGI lighting<i class="out" aria-hidden="true"></i></a>
          <a href="/guide/loading-files.html">Asset import<i class="out" aria-hidden="true"></i></a>
          <a href="/guide/material-extension.html">Material extensions<i class="out" aria-hidden="true"></i></a>
          <a href="/guide/threepipe-packages.html">All plugins<i class="out" aria-hidden="true"></i></a>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.choices {display:grid;grid-auto-rows:1fr;position:relative}
.choices::before {content:'';position:absolute;inset:0 auto auto 0;height:25%;width:2px;background:linear-gradient(transparent 6%,var(--gold) 24% 76%,transparent 94%);transform:translateY(calc(var(--index)*100%))}
.choices button {display:grid;align-content:center;grid-template-columns:2.35em 1fr;gap:4px 0;text-align:left;padding:.95em 1.2em;color:#b1ada9}
.choices button[aria-selected=true] {color:white}
.choices button[aria-selected=true] svg {color:var(--gold)}
.choices strong {font-size:1.22em;letter-spacing:-.025em;font-weight:600}
.choices svg {width:1.4em;align-self:center}
.choices span {grid-column:2;font-size:.94em}
.choices [aria-selected=true] span {color:#cac6c2}
/* All panels contribute to the grid's intrinsic size, even when inactive. */
.panels {display:grid;min-width:0;isolation:isolate}
.panel {grid-area:1/1;display:flex;align-items:center;position:relative;min-width:0;min-height:clamp(320px,29vw,450px)}
.panel[inert] {opacity:0;pointer-events:none;visibility:hidden}
.panel a {display:block;color:var(--gold);padding-block:.45em;width:fit-content}
.panel a:hover {color:white}
.workbench::before {content:'';position:absolute;inset:38% 0 0;background:linear-gradient(#fff2 1px,transparent 1px),linear-gradient(90deg,#fff2 1px,transparent 1px);background-size:42px 30px;transform:perspective(140px) rotateX(58deg);mask-image:radial-gradient(ellipse,#000,transparent 68%);pointer-events:none}
.model {position:relative;width:67%;aspect-ratio:1.32;background:radial-gradient(ellipse 50% 10% at 50% 89%,#fe842643,transparent)}
.model canvas {mask-image:radial-gradient(ellipse 53% 52% at 50% 45%,#000 79%,transparent 100%)}
.model img {position:absolute;height:85%;top:7%;left:50%;transform:translateX(-50%)}
.material {flex:1;font-variant-numeric:tabular-nums}
.material label {display:flex;justify-content:space-between;align-items:center;gap:.55em;flex-wrap:wrap;margin-bottom:1em}
.material label:last-of-type {display:grid;grid-template-columns:minmax(0,1fr) 4ch}
.material input[type=range] {grid-column:1;width:100%}
.material input[type=color] {width:32px;height:28px;cursor:pointer}
.finishes {display:flex;align-items:center;margin:-.65em 0 1.15em;max-width:210px}
.finishes button {flex:1;min-width:0;display:grid;place-items:center;height:36px}
.finishes button::before {content:'';width:clamp(16px,1.55vw,24px);aspect-ratio:1;border-radius:50%;background:var(--finish);box-shadow:inset 0 1px 2px #fff3}
.finishes button[aria-pressed=true]::before {outline:1px solid #fff;outline-offset:3px}
.detail {gap:6%}
.detail > :is(img,.turntable) {width:44%;height:clamp(190px,20vw,300px);object-fit:contain}
.detail p {max-width:32ch;margin:.75em 0}
.collection {flex-direction:column;justify-content:center;gap:1em}
.samples {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1em;width:100%}
.samples a {width:100%;color:inherit;text-align:center}
.samples img {width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;margin-bottom:.7em}
@media(max-width:760px){
  .choices {grid-template-columns:repeat(4,minmax(0,1fr))}
  .choices::before {inset:auto auto 0 0;width:25%;height:2px;background:var(--gold);transform:translateX(calc(var(--index)*100%))}
  .choices button {grid-template-columns:1fr;justify-items:center;padding:12px 0;gap:7px}
  .choices strong {font-size:.96em}
  .choices span {display:none}
  .panel {min-height:clamp(255px,50vw,340px)}
  .model {width:58%}
  .model img {max-width:100%;object-fit:contain}
  .samples {gap:.6em;font-size:.86em}
  .detail {gap:4%}
  .detail > :is(img,.turntable) {width:40%;height:180px}
  .material label:last-of-type {display:flex}
}
@media(prefers-reduced-motion:no-preference) {
  .choices::before {transition:transform .38s var(--ease)}
  .panel {transition:opacity .35s ease .09s,transform .46s var(--ease) .06s}
  .panel[inert] {transform:translateY(8px);transition:opacity .16s,visibility 0s .16s,transform .32s var(--ease)}
  .workbench::before {background-position:0 calc(var(--travel,.5)*30px)}
  .finishes button::before {transition:transform .24s var(--ease)}
  .finishes button:hover::before {transform:scale(1.12)}
  .samples a:first-child {translate:0 calc((var(--travel,.5) - .5)*22px)}
  .samples a:last-child {translate:0 calc((.5 - var(--travel,.5))*22px)}
  .samples img {transition:transform .4s var(--ease)}
  .samples a:hover img {transform:translateY(-5px)}
}
</style>
