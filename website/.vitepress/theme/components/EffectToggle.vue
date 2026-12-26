<script setup>
defineProps({label: {type: String, required: true}})
</script>

<template>
  <label class="effect-switch">
    <input type="checkbox" role="switch">
    {{ label }}
  </label>
</template>

<style scoped>
.effect-switch {display:inline-flex;align-items:center;gap:9px;font-size:14px;cursor:pointer;min-height:40px} /* the label is the tap target */
.effect-switch input {
    appearance:none;
    display:grid;
    align-items:center;
    width:34px;
    height:20px;
    border-radius:12px;
    background:var(--vp-c-text-3);
    cursor:inherit;
    padding:3px;
}
.effect-switch input::after {content:'';width:14px;height:14px;border-radius:50%;background:white}
.effect-switch input:checked {background:var(--vp-c-brand-1)}
.effect-switch input:checked::after {transform:translateX(14px);background:var(--vp-c-bg)}
.effect-switch input:focus-visible {outline:2px solid var(--vp-c-brand-1);outline-offset:3px}
@media (prefers-reduced-motion:no-preference) {
    .effect-switch input::after {transition:transform .15s}
}
@media (forced-colors:active) {
    .effect-switch input {appearance:auto}
    .effect-switch input::after {display:none}
}
</style>
