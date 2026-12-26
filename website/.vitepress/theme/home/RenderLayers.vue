<script setup>
import {onBeforeUnmount, onMounted, ref} from 'vue'
import {withBase} from 'vitepress'

const props = defineProps({app: {type: Object, required: true}})
const emit = defineEmits(['close'])
const layers = ['Base + occlusion', 'Indirect light', 'Reflections']
const images = ref([])
const selected = ref(1)
const separation = ref(82)
const failed = ref(false)
const close = ref(null)
const section = ref(null)
const capture = new AbortController()

onMounted(async() => {
    // On a phone the layers replace the copy and the stage at their own height (home.css): keep them in view, with the
    // canvas the capture renders (the viewer pauses off screen).
    section.value.scrollIntoView({block: 'nearest', behavior: 'instant'})
    close.value.focus({preventScroll: true})
    try {
        images.value = await props.app.inspect(capture.signal)
    } catch (error) {
        if (capture.signal.aborted) return
        console.warn('Could not inspect this frame', error)
        failed.value = true
    }
})
onBeforeUnmount(() => capture.abort())

function select(index) {
    if (selected.value === index && separation.value === 0) separation.value = 82
    else {
        selected.value = index
        separation.value = 0
    }
}
</script>

<template>
  <section ref="section" class="inspection" aria-label="Inside the render">
    <div class="analysis">
      <h2>Inside the render.</h2>
      <p v-if="!images.length" role="status">{{ failed ? 'Frame interrupted. Return to the scene and try again.' : 'Capturing one view with three lighting settings…' }}</p>
      <template v-else>
        <p>Choose a layer to inspect it. Light and reflection changes are amplified 6×.</p>
        <button v-for="(label, i) in layers" :key="label" class="pass" :aria-pressed="selected === i" @click="select(i)">
          <img :src="images[i]" alt="">{{ label }}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
        </button>
        <label>Separation <input v-model.number="separation" type="range" min="0" max="100">
          <output>{{ separation }}%</output>
        </label>
      </template>
      <div class="actions">
        <button ref="close" class="primary" @click="emit('close')">Back</button>
        <a :href="withBase('/plugin/SSGIPlugin.html#basic-setup')"><svg class="code" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 7-5 5 5 5m8-10 5 5-5 5"/></svg>View code</a>
      </div>
    </div>
    <div class="stack" :class="{flat: !separation}" :style="{'--gap': separation / 100}">
      <button v-for="(label, i) in layers" :disabled="!images.length" :key="label" :style="{'--plane': 1 - i}" :aria-label="'Inspect ' + label"
              :aria-pressed="selected === i" :inert="!separation && selected !== i" @click="select(i)">
        <img v-if="images.length" :src="images[i]" alt="">
      </button>
    </div>
  </section>
</template>

<style scoped>
.inspection {position:absolute;inset:0;display:grid;grid-template-columns:35% 65%;align-items:center;z-index:1;--gold:#ffb642;--ink:#fff4e6;--studio:#16110c;color:#f6f4f2;color-scheme:dark}
.inspection::before {content:"";position:absolute;inset:0 calc(50% - 50vw) -32px;z-index:-1;background:#0c0c0e}
.analysis {z-index:1;max-width:24em}
.analysis h2 {font-size:clamp(26px,3vw,46px);letter-spacing:-.055em;line-height:1.05}
.analysis p {margin:1em 0;color:#ccc7c4;max-width:35ch;font-size:.96em}
.pass,label,.actions {display:flex;align-items:center;gap:1em}
.actions a {display:inline-flex;align-items:center;gap:.55em;min-height:40px}
.actions .code {width:1.25em}
.pass {width:100%;padding:.42em .8em .42em .42em;border-radius:.6em;text-align:left}
.pass[aria-pressed=true] {color:var(--gold);background:linear-gradient(90deg,#ffae3524,transparent)}
.pass img {width:21%;aspect-ratio:1.4;border-radius:5px;background:#181719}
.pass svg {margin-left:auto}
label {font-size:.9em;margin:1em 0 1.4em}
label output {min-width:4ch;text-align:right;font-variant-numeric:tabular-nums}
.analysis .primary {background:#fff4e6;color:#16110c}
.stack {position:relative;isolation:isolate;aspect-ratio:1.42;background:radial-gradient(ellipse 53% 15% at 50% 92%,#814c2738,transparent)}
.stack button {
    position:absolute;inset:14% 14%;background:#0d0c0c;overflow:hidden;
    transform:translateY(calc(var(--plane)*var(--gap)*40%)) rotateX(calc(64deg * min(1,var(--gap)*5))) rotateZ(calc(-35deg * min(1,var(--gap)*5)));
    border:1px solid #c4b7a88c;box-shadow:0 3px 0 #514940,0 18px 30px #000b;
}
.stack button:is(:hover,[aria-pressed=true]) {border:2px solid var(--gold);box-shadow:0 3px 0 #af5e24,0 6px 25px #ed8c3224}
.stack img {width:100%;height:100%;object-fit:contain}
.stack:not(.flat) button:not(:first-child) {background:#101012;mix-blend-mode:screen}
.stack.flat button {inset:0;border:none;opacity:0;box-shadow:none}
.stack.flat button[aria-pressed=true] {opacity:1}
@media(prefers-reduced-motion:no-preference) {
    .stack {animation:fade-in .4s}
    .stack button {transition:transform .2s var(--ease),inset .35s,opacity .25s,border-color .2s}
    .stack button:not(:first-child) {animation:separate .6s var(--ease)}
    @keyframes separate {from {transform:rotateX(64deg) rotateZ(-35deg)}}
}
@media(max-width:760px) {
    /* in the page's flow, as tall as its content (Home hides the scene it replaces, home.css) */
    .inspection {position:relative;grid-template-columns:1fr;justify-items:center;gap:.4em;padding-bottom:1.5em}
    .analysis {width:100%;max-width:27em}
    .analysis p {margin:.6em 0}
    .stack {width:min(100%,460px);grid-row:1}
    .pass img {width:3em}
    label {margin:.6em 0 1em}
}
</style>
