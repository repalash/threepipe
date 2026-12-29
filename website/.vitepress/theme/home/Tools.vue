<script setup>
import {computed, nextTick, onMounted, ref} from 'vue'
import {withBase} from 'vitepress'
import {modelUrl, tweakpaneEditorUrl} from './assets.js'
import {studios} from './studios.js'
import {useTravel} from './useTravel.js'

const props = defineProps({
    selected: String, name: String, poster: String, app: Object, active: Boolean, ready: Boolean, failed: Boolean,
})
const emit = defineEmits(['dock', 'activate'])
const zoom = defineModel('zoom', {type: Number})
const desk = ref(null)
const screen = ref(null)
const roll = ref([])
const busy = ref(false)
const message = ref('')
const model = computed(() => modelUrl(props.selected))
const editor = computed(() => tweakpaneEditorUrl(props.selected, withBase('/examples/')))
let count = 0

useTravel(desk)
onMounted(() => emit('dock', screen.value))

async function expose() {
    if (!props.ready || busy.value) return
    busy.value = true
    message.value = ''
    const subject = props.selected
    try {
        if (!props.active) {
            emit('activate')
            await nextTick()
            await new Promise(requestAnimationFrame)
        }
        const url = await props.app.photograph()
        const number = String(++count).padStart(2, '0')
        roll.value = [{url, subject, number}, ...roll.value.slice(0, 2)]
        message.value = 'Print ' + number + ' ready. Select a photo to save it.'
    } catch {
        message.value = 'Exposure interrupted. Try another shot.'
    } finally {
        busy.value = false
    }
}
</script>

<template>
  <section ref="desk" class="tools" aria-label="Photo booth">
    <div class="notes">
      <h2>Take the shot.</h2>
      <p v-if="failed && !studios[selected].bought">Open the model in the editor to compose your shot.</p>
      <p v-else>Drag to orbit {{ name === 'Copper' ? 'the copper sphere' : 'the ' + name.toLowerCase() }}. Zoom into a detail and press the red shutter.</p>
      <template v-if="!studios[selected].bought">
        <a :href="editor" target="_blank" rel="noopener">Open in 3D Editor<i class="out" aria-hidden="true"/></a>
        <a :href="model" download>Download GLB ↓</a>
      </template>
      <a href="https://cloud.threepipe.org/drive" target="_blank" rel="noopener">Host on Cloud<i class="out" aria-hidden="true"/></a>
    </div>
    <div class="equipment">
      <div class="camera">
        <div class="cap" aria-hidden="true"><b>threepipe</b><i></i><span>TP–01</span></div>
        <div ref="screen" class="finder" :style="{background: studios[selected].backdrop}" @pointerdown="!active && ready && emit('activate')">
          <img v-if="!active" :src="poster" :alt="name" loading="lazy">
          <span class="reticle" aria-hidden="true"></span>
          <span v-if="busy" class="flash"></span>
        </div>
        <div class="grip">
          <button class="shutter" :disabled="!ready || busy" aria-label="Take photo" title="Take photo" @click="expose"></button>
          <label>
            <output>{{ zoom.toFixed(1) }}×</output>
            <input v-model.number="zoom" aria-label="Lens zoom" :disabled="!ready || busy" type="range" min="1" max="2.5" step=".1">
          </label>
        </div>
      </div>
      <div class="prints">
        <div v-if="!roll.length" class="paper proof">
          <img loading="lazy" :src="poster" :style="{background: studios[selected].backdrop}" alt="">
          <span>{{ name }}</span>
        </div>
        <a v-for="(photo, i) in roll" :key="photo.number" class="paper" :style="{'--order': i}"
           :aria-label="'Save photo ' + photo.number + ' of ' + studios[photo.subject].name"
           :href="photo.url" :download="'threepipe-' + photo.subject + '-' + photo.number + '.jpg'">
          <img :src="photo.url" alt="">
          <span>{{ photo.number }} / {{ studios[photo.subject].name }} <b>↓</b></span>
        </a>
      </div>
    </div>
    <p role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.tools {position:relative;display:grid;align-items:center;grid-template-columns:28% minmax(0,1fr);isolation:isolate;padding:clamp(45px,8vw,124px) 0}
.tools::before {content:'';position:absolute;inset:-5% -15%;z-index:-1;background:radial-gradient(ellipse 45% 51% at 62% 47%,color-mix(in srgb,var(--gold) 24%,#18181a) 0,#242323 45%,transparent 100%)}
.notes h2 {font-size:clamp(30px,3.2vw,48px);letter-spacing:-.055em}
.notes p {max-width:26ch;line-height:1.55;color:#c9c5c1;margin:.65em 8% 1.3em 0}
.notes a {display:block;width:fit-content;padding:.36em 0}
.notes a:first-of-type {color:var(--gold);font-weight:550}
.notes a:hover {color:white}
.equipment {display:flex;position:relative;align-items:center;container-type:inline-size;isolation:isolate}
.camera {
    width:65%;display:grid;grid-template-columns:1fr 21%;gap:1cqw 2cqw;
    padding:0 1.4cqw 2.4cqw 2.8cqw;border-radius:3cqw 4cqw 4cqw 3cqw;
    box-shadow:inset 0 0 0 .24cqw #141414, inset 0 -.5cqw .5cqw #000,0 .35cqw 0 #88847e,0 1.3cqw 0 #161514,0 3.3cqw 4cqw #000b;
    background:linear-gradient(90deg,#ffffff17,transparent 15%,#0003 92%,#fff1),
        radial-gradient(#484644 18%,transparent 45%) 0 0/.48cqw .45cqw,#21201e;
    transform:rotate(-3deg)
}
.cap {position:relative;grid-column:1/-1;display:flex;align-items:center;gap:2cqw;height:6.5cqw;margin:0 -1.4cqw 1.4cqw -2.8cqw;padding:0 4cqw;border-radius:2.8cqw 3.7cqw .3cqw .3cqw;
    background:linear-gradient(180deg,#dedad2,transparent 14%,#0002 86%,#645f57),linear-gradient(98deg,#746f69,#e8e5df 10%,#adaaa5 65%,#dfdbd5 90%,#746e69);box-shadow:0 .5cqw .5cqw #0007;color:#292725}
.cap b {font-size:2.5cqw;font-weight:750;letter-spacing:-.06em}
.cap span {font:600 1.5cqw monospace;letter-spacing:.12em;margin-left:auto}
.cap i {height:1.7cqw;width:4cqw;transform:skew(-24deg);background:linear-gradient(90deg,#b32615 32%,#ed6b28 32% 66%,#ffbf36 66%)}
.cap::before,.cap::after {content:'';position:absolute;bottom:100%;left:7%;width:16%;height:1.8cqw;border-radius:.45cqw .45cqw 0 0;background:repeating-linear-gradient(90deg,#181818 0 .21cqw,#69645e .27cqw .45cqw);box-shadow:inset 0 .25cqw #918b86,inset 0 -.38cqw #060605}
.cap::after {left:77%;width:12%;height:1.4cqw}
.finder {position:relative;aspect-ratio:1.4;min-width:0;overflow:hidden;border-radius:.6cqw;box-shadow:0 0 0 .92cqw #0a0909,0 .2cqw 0 1.1cqw #ffffff40}
.finder > img {width:100%;height:100%;object-fit:cover}
.finder :deep(.viewport) {position:absolute;inset:0}
.homepage .finder :deep(.viewport canvas) {mask-image:none}
.reticle,.flash {position:absolute;inset:0;pointer-events:none}
.reticle {inset:7%;background:linear-gradient(#fffc,#fffc) center/1px 4% no-repeat,linear-gradient(#fffc,#fffc) center/3% 1px no-repeat}
.reticle::before {content:'';position:absolute;inset:0;border:1px solid #fffc;mask-image:linear-gradient(90deg,black 5%,transparent 5% 95%,black 95%),linear-gradient(black 7%,transparent 7% 93%,black 93%);mask-composite:intersect}
.grip {display:flex;flex-direction:column;justify-content:space-evenly;align-items:center}
.shutter {width:max(34px,8.5cqw);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 45% 36%,#fe734c,#e52c13 51%,#751003 70%);box-shadow:inset 0 .25cqw .4cqw #ffb997,0 .55cqw 0 #510b01,0 .42cqw 0 .67cqw #171513,0 .4cqw 0 .87cqw #9c9890,0 1.2cqw 1.2cqw .65cqw #090808}
.shutter:hover {filter:brightness(1.15)}
.shutter:active {transform:translateY(.5cqw);filter:brightness(.9)}
.grip label {display:grid;justify-items:center;gap:1cqw;font:500 max(11px,1.65cqw) monospace}
.grip input[type=range] {width:10cqw;min-width:36px;height:4.6cqw;appearance:none;border-radius:.55cqw;box-shadow:0 .2cqw #fff3,0 -.4cqw #090908;background:linear-gradient(90deg,#000b,transparent 40% 60%,#000a),repeating-linear-gradient(90deg,#171717 0 .28cqw,#999 .3cqw .58cqw)}
/* touch: the grip keeps its look, the slider gets 40 px to tap (its padding) */
@media (pointer:coarse) {.grip input[type=range] {box-sizing:content-box;padding:calc((40px - 4.6cqw) / 2) 0;background-clip:content-box;margin-block:calc((4.6cqw - 40px) / 2)}}
.grip input::-webkit-slider-thumb {appearance:none;height:4.6cqw;width:.8cqw;background:#ffb749}
.prints {position:absolute;width:31%;right:0;display:grid;align-items:center}
.paper {--order:0;grid-area:1/1;display:block;position:relative;padding:5% 5% 8%;background:#f1ede1;box-shadow:0 1.4cqw 2cqw #0006,0 .16cqw .2cqw #0005;color:#312e29;transform:translate(calc(-5% * var(--order)),calc(-24% * var(--order))) rotate(calc(7deg - var(--order)*10deg));z-index:calc(4 - var(--order))}
.paper img {width:100%;aspect-ratio:1.4;object-fit:contain}
.proof img {object-fit:cover}
.paper span {display:flex;justify-content:space-between;align-items:center;font:500 max(10px,1.4cqw) monospace;margin-top:6%}
.paper:hover,.paper:focus-visible {z-index:6;color:#9a260b}
.paper b {font-size:1.5em}
[role=status] {position:absolute;bottom:2%;right:0;color:#dfd8ce;font-size:.9em}
@media(max-width:760px) {
    .tools {grid-template-columns:1fr;gap:38px;padding:24px 0 66px}
    .notes p {max-width:40ch;margin-bottom:.7em}
    .notes a {display:inline-block;margin-right:1.1em;font-size:.92em}
    .paper span {font-size:9px;line-height:1.1}
    .grip {gap:8px}
    .tools::before {inset:18% -30% 0}
}
@media(prefers-reduced-motion:no-preference) {
    .camera {transform:translateY(calc((.5 - var(--travel,.5))*14%)) rotate(calc(-3deg + (var(--travel,.5) - .5)*10deg))}
    .proof {transform:translateY(calc((.5 - var(--travel,.5))*-46%)) rotate(calc(var(--travel,.5)*16deg))}
    a.paper {transition:transform .5s var(--ease),scale .25s;animation:develop .75s var(--ease)}
    a.paper:hover,a.paper:focus-visible {scale:1.08}
    .flash {animation:expose .25s ease-out}
    @keyframes expose {from {background:#fff9}}
    @keyframes develop {from {translate:-70% 0;rotate:-12deg;filter:brightness(2.8) saturate(0)}}
}
</style>
