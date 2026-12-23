<script setup>
import {ref, computed, onMounted, watch} from 'vue'
import {withBase} from 'vitepress'
import {useStage} from './useStage.js'

const props = defineProps({selected: String, name: String})
const tools = [
    {name: '3D Editor', text: 'Adjust materials, lights and animations.', action: 'Open editor', icon: 'M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10'},
    {name: 'ThreePipe Cloud', text: 'Host files and share permanent links.', action: 'Open drive', url: 'https://cloud.threepipe.org/drive', icon: 'M6 19a5 5 0 0 1-.7-10A7 7 0 0 1 19 10a4.5 4.5 0 0 1-1 9Z'},
    {name: 'Plugins', text: 'Extend the renderer.', action: 'Explore plugins', url: '/guide/threepipe-packages.html', icon: 'M12 2 2 7l10 5 10-5L12 2ZM2 12l10 5 10-5M2 17l10 5 10-5'},
]
const tab = ref(0)
const canvas = ref(null)
const color = ref('#c51c0b')
const roughness = ref(0.2)
const origin = ref('https://threepipe.org')
onMounted(() => {origin.value = location.origin})
const file = computed(() => withBase('/home/' + props.selected + '.glb'))
const editor = computed(() => 'https://editor.threepipe.org/?m=' + encodeURIComponent(origin.value + withBase('/home/lamp.glb')))
const {app, status} = useStage(canvas, ref('lamp'), true)
watch([color, roughness, status], () => app.value?.setMaterial(color.value, roughness.value))
</script>

<template>
  <section class="tools" aria-label="ThreePipe tools">
    <div class="choices">
      <div v-for="(tool, i) in tools" :key="tool.name">
        <button :aria-pressed="tab === i" @click="tab = i">
          <svg viewBox="0 0 24 24"><path :d="tool.icon"/></svg>
          <strong>{{ tool.name }}</strong>
          <span>{{ tool.text }}</span>
        </button>
        <a v-if="tab === i" :href="tool.url || editor" target="_blank" rel="noopener">{{ tool.action }}<i class="out" aria-hidden="true"></i></a>
      </div>
    </div>
    <div v-show="tab === 0" class="workbench">
      <div class="model">
        <canvas ref="canvas" :class="{ready: status === 'ready'}" aria-label="Rotate the lamp"></canvas>
        <img v-if="status !== 'ready'" src="/home/lamp.webp" alt="Mushroom lamp">
      </div>
      <div v-if="status === 'ready'" class="material">
        <label>Color <input v-model="color" type="color"></label>
        <label>Roughness <input v-model.number="roughness" type="range" step=".01" min=".04" max="1"> {{ roughness.toFixed(2) }}</label>
      </div>
    </div>
    <div v-if="tab === 1" class="detail">
      <img :src="withBase('/home/' + selected + '.webp')" alt="">
      <div>
        <h2>{{ name }}</h2>
        <p>Download this model and upload it to your drive to share a link.</p>
        <a :href="file" download>Download GLB ↓</a>
      </div>
    </div>
    <div v-if="tab === 2" class="detail">
      <img src="/home/copper.webp" alt="">
      <div>
        <h2>Plugins</h2>
        <a href="/package/webgi-plugins.html">WebGI lighting<i class="out" aria-hidden="true"></i></a>
        <a href="/guide/loading-files.html">Asset import<i class="out" aria-hidden="true"></i></a>
        <a href="/guide/material-extension.html">Material extensions<i class="out" aria-hidden="true"></i></a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.choices {display:grid;gap:2em}
.choices button {display:grid;grid-template-columns:2.4rem auto;gap:4px 0;text-align:left;position:relative}
.choices button[aria-pressed=true]::before {content:'';width:7px;height:7px;border-radius:100%;background:var(--gold);position:absolute;top:.63em;left:-16px}
.choices strong {font-size:1.25em;letter-spacing:-.02em;font-weight:600}
.choices svg {width:24px;align-self:center}
.choices span {grid-column:2;color:#c8c6c4}
.choices a {margin-left:2.4rem}
.choices a,.detail a {display:block;color:var(--gold);margin-top:.5em}
.workbench,.detail {position:relative;display:flex;align-items:center;min-width:0;min-height:280px}
.workbench::before {content:'';position:absolute;inset:38% 0 0;background:linear-gradient(#fff2 1px,transparent 1px),linear-gradient(90deg,#fff2 1px,transparent 1px);background-size:42px 30px;transform:perspective(140px) rotateX(58deg);mask-image:radial-gradient(ellipse,#000,transparent 68%)}
.model {position:relative;width:67%;aspect-ratio:1.32;background:radial-gradient(ellipse 50% 10% at 50% 89%,#fe842643,transparent)}
.model canvas {mask-image:radial-gradient(ellipse 53% 52% at 50% 45%,#000 79%,transparent 100%)}
.model img {position:absolute;height:85%;top:7%;left:50%;transform:translateX(-50%)}
.material {flex:1;font-variant-numeric:tabular-nums}
.material label {display:flex;justify-content:space-between;align-items:center;gap:.55em;flex-wrap:wrap;margin-bottom:1em}
.material label:last-child {display:grid;grid-template-columns:minmax(0,1fr) 4ch}
.material input[type=range] {grid-column:1;width:100%}
.material input[type=color] {width:36px;cursor:pointer}
.detail {gap:6%}
.detail img {width:44%;max-height:260px;object-fit:contain}
@media(max-width:760px){
  .choices {gap:1.15em;margin-left:16px}
  .workbench,.detail {min-height:200px}
}
</style>
