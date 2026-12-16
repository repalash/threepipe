/**
 * eurorack-vco: a generic 12 HP Eurorack oscillator module, from eurorack-vco.spec.md (approved 2026-12-15).
 *
 *     node demos/eurorack-vco/build.mjs [out.json]
 *
 * Writes the command list (mm, y up, the panel's back face at z = 0, its bottom-left corner at the origin, facing +z).
 * Run it with the modelling CLI: geometry in Node, decals and materials need `--browser`.
 */
import {writeFileSync} from 'node:fs'

const out = process.argv[2] ?? 'tmp/eurorack-vco/cmds.json'
const PI = Math.PI

// ---- truth (spec section 1) ----
const W = 60.60, H = 128.5, T = 2.0 // panel, Doepfer A-100 table 1 (12 HP)
const HOLE_R = 1.6, HOLE_X = [7.5, 7.5 + 9 * 5.08], HOLE_Y = [3.0, H - 3.0] // Doepfer / SDIY: Ø3.2, 3 mm, 7.5 mm, N x HP
const KNOB_R = 12.7 / 2, KNOB_H = 16.0, KNOB_GAP = 1.0 // Davies 1900-H (DigiKey); gap chosen
const SHAFT_R = 6.35 / 2, POT_HOLE_R = 3.5
const NUT_R = 4.0, NUT_H = 1.5, BUSH_R = 3.0, BORE_R = 1.75, BUSH_PROUD = 0.8 // jack: forum measurement (secondary)
const LED_R = 1.5, LED_HOLE_R = 1.6, LED_PROUD = 2.0
const SCREW_HEAD_R = 2.75, SCREW_HEAD_H = 2.0 // spec: oval head Ø5.5 x 2.0

// ---- layout (spec section 2, panel coordinates) ----
const knobs = [
    {name: 'knob-tune', x: 15.24, y: 100, label: 'TUNE'},
    {name: 'knob-fine', x: 45.72, y: 100, label: 'FINE'},
    {name: 'knob-fm', x: 15.24, y: 74, label: 'FM'},
    {name: 'knob-pw', x: 45.72, y: 74, label: 'PW'},
]
const jacks = [
    {name: 'jack-voct', x: 10.16, y: 40, label: '1V/OCT'},
    {name: 'jack-fmin', x: 30.48, y: 40, label: 'FM IN'},
    {name: 'jack-pwin', x: 50.80, y: 40, label: 'PW IN'},
    {name: 'jack-saw', x: 10.16, y: 18, label: 'SAW'},
    {name: 'jack-sqr', x: 30.48, y: 18, label: 'SQR'},
    {name: 'jack-sin', x: 50.80, y: 18, label: 'SIN'},
]
const led = {name: 'led', x: 30.48, y: 87}

const cmds = []
const run = c => cmds.push(c)

// ---- panel with its holes (boolean) ----
run({op: 'primitive', type: 'cube', name: 'panel', width: W, height: H, depth: T, position: [W / 2, H / 2, T / 2]})
// the box's 12 edges chamfered 0.3 mm before the holes are cut
run({op: 'bevel', object: 'panel', offset: 0.3, segments: 1})
const cutter = (name, x, y, r) => run({op: 'primitive', type: 'cylinder', name, radius: r, height: T + 2, axis: 'z', segments: 48, position: [x, y, T / 2]})
let i = 0
for (const x of HOLE_X) for (const y of HOLE_Y) cutter(`cut-mount-${i++}`, x, y, HOLE_R)
for (const k of knobs) cutter(`cut-${k.name}`, k.x, k.y, POT_HOLE_R)
for (const j of jacks) cutter(`cut-${j.name}`, j.x, j.y, BUSH_R)
cutter('cut-led', led.x, led.y, LED_HOLE_R)
run({op: 'boolean', object: 'panel', with: 'cut-*', operation: 'DIFFERENCE'})

// ---- rack screws: M3 oval head, cross recess ----
i = 0
for (const x of HOLE_X) for (const y of HOLE_Y) {
    const n = `screw-${i++}`
    run({op: 'lathe', name: n, axis: 'z', center: [x, y, T], segments: 40, capEnds: true,
        // a profile running up the axis winds the surface outward
        profile: [[SCREW_HEAD_R, 0], [SCREW_HEAD_R, 0.35], [2.5, 0.9], [2.0, SCREW_HEAD_H - 0.35], [1.2, SCREW_HEAD_H - 0.08], [0, SCREW_HEAD_H]]})
    run({op: 'primitive', type: 'cube', name: `${n}-x1`, width: 3.2, height: 0.6, depth: 1.6, position: [x, y, T + SCREW_HEAD_H]})
    run({op: 'primitive', type: 'cube', name: `${n}-x2`, width: 0.6, height: 3.2, depth: 1.6, position: [x, y, T + SCREW_HEAD_H]})
    run({op: 'boolean', object: n, with: [`${n}-x1`, `${n}-x2`], operation: 'DIFFERENCE'})
}

// ---- knobs on their pot shafts ----
for (const k of knobs) {
    run({op: 'primitive', type: 'cylinder', name: `${k.name}-shaft`, radius: SHAFT_R, height: KNOB_GAP + 6, axis: 'z', segments: 32,
        position: [k.x, k.y, T + (KNOB_GAP + 6) / 2 - 2]})
    run({op: 'part', type: 'product/dial', name: k.name, params: {radius: KNOB_R, height: KNOB_H, ribs: 36, ribDepth: 0.35, topChamfer: 0.8, skirt: 0.6},
        position: [k.x, k.y, T + KNOB_GAP], rotation: [PI / 2, 0, 0]})
}

// ---- jacks: bushing through the panel, knurled nut on the face, dark bore ----
for (const j of jacks) {
    run({op: 'lathe', name: `${j.name}-bushing`, axis: 'z', center: [j.x, j.y, 0], segments: 40, closed: true,
        profile: [[BORE_R, -1], [BUSH_R, -1], [BUSH_R, T + NUT_H + BUSH_PROUD], [BORE_R, T + NUT_H + BUSH_PROUD]]})
    run({op: 'part', type: 'product/knurled-ring', name: `${j.name}-nut`, params: {radius: NUT_R, length: NUT_H, innerRadius: BUSH_R, ribs: 40, ribDepth: 0.22, chamfer: 0.2},
        position: [j.x, j.y, T], rotation: [PI / 2, 0, 0]})
    run({op: 'primitive', type: 'cylinder', name: `${j.name}-bore`, radius: BORE_R, height: 0.2, axis: 'z', segments: 24, position: [j.x, j.y, -0.9]})
}

// ---- LED ----
run({op: 'lathe', name: 'led', axis: 'z', center: [led.x, led.y, 0], segments: 32, capEnds: true,
    profile: [[LED_R, -1], [LED_R, T + 0.8], [1.35, T + LED_PROUD - 0.6], [0.9, T + LED_PROUD - 0.15], [0, T + LED_PROUD]]})

// ---- behind the panel: PCB and power header (chosen sizes, spec section 2) ----
run({op: 'primitive', type: 'cube', name: 'pcb', width: 54, height: 108, depth: 1.6, position: [W / 2, H / 2, -14 - 0.8]})
run({op: 'primitive', type: 'cube', name: 'header', width: 13, height: 8.5, depth: 9, position: [W / 2, 22, -14 - 1.6 - 4.5]})

// ---- surfaces ----
run({op: 'material', object: 'panel', color: '#1b1c1f', metalness: 0.55, roughness: 0.42})
run({op: 'material', object: 'knob-*', preset: 'plastic-satin-black'})
// name patterns match prefixes only: suffix groups are listed by name
const metal = [...knobs.map(k => `${k.name}-shaft`), ...jacks.flatMap(j => [`${j.name}-bushing`, `${j.name}-nut`])]
run({op: 'material', object: ['screw-*', ...metal], preset: 'metal-satin'})
run({op: 'material', object: jacks.map(j => `${j.name}-bore`), preset: 'matte-black'})
run({op: 'material', object: 'led', preset: 'accent-red', emissive: '#ff2a1a', emissiveIntensity: 1.2})
run({op: 'material', object: 'pcb', color: '#1d5e36', roughness: 0.55, metalness: 0})
run({op: 'material', object: 'header', preset: 'plastic-gloss-black'})

// ---- printed legends (white print on the panel; the white line on each knob) ----
const text = (name, s, x, y, w, h, weight = '600') => run({op: 'decal', name, mode: 'plane', at: [x, y, T], normal: [0, 0, 1], size: [w, h], offset: 0.02,
    content: {text: {text: s, color: '#f2f2ee', fontFamily: 'Helvetica, Arial, sans-serif', fontWeight: weight}}, preset: 'print-white', pxPerUnit: 24})
text('print-title', 'VCO', W / 2, 118, 22, 6.5, '700')
for (const k of knobs) text(`print-${k.name}`, k.label, k.x, k.y + 10.2, 14, 3.2)
for (const j of jacks) text(`print-${j.name}`, j.label, j.x, j.y + 6.3, 15, 2.8)
for (const k of knobs) {
    run({op: 'decal', name: `print-${k.name}-line`, mode: 'plane', at: [k.x, k.y + KNOB_R * 0.5, T + KNOB_GAP + KNOB_H], normal: [0, 0, 1], size: [0.9, KNOB_R * 0.9], offset: 0.03,
        content: {svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="100"><rect width="10" height="100" fill="#f4f4f0"/></svg>'}, preset: 'print-white'})
}

writeFileSync(out, JSON.stringify(cmds, null, 1))
console.log(JSON.stringify({commands: cmds.length, out}))
