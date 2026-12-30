import {mask} from './profiles.js'
import {panel} from './recipes.js'

/** The modifiers a light can have: name, width, height (in lengths of the subject) and the housing it is drawn with. */
export const modifiers = [
    ['Strip', 0.32, 2.1, 'softbox'],
    ['Softbox', 1.65, 1.32, 'softbox'],
    ['Silk', 2.6, 1.78, 'silk'],
    ['Ribbon', 2.2, 0.24, 'panel'],
    ['Fresnel', 0.16, 0.16, 'spot'],
    ['Panel', 1, 1, 'panel'],
]

/** The lights of the "Add a light" shelf. */
export const fixtures = [
    ['Softbox', panel('Softbox', -58, 35, 2.4, 1.3, 1, -1)],
    ['Octa', {...panel('Octa', 27, 31, 2, 1.45, 1.45, -1.2, '#fff0df'), kind: 'octa'}],
    ['Strip', panel('Strip', 107, 17, 1.52, 0.22, 1.45, 0.5)],
    ['Silk', {...panel('Silk', 85, 78, 1.7, 2.14, 0.84, -1.3), kind: 'silk'}],
    ['Spot', {...panel('Spot', -28, 39, 1.77, 0.25, 0.25, 2.9, '#ffe0bd'), kind: 'spot', pattern: 1, cone: 32, feather: 0.24}],
    ['Ribbon', {...panel('Ribbon', 154, 14, 1.35, 1.41, 0.13, 0.4, '#e3ecff'), kind: 'panel'}],
    [
        'Window pattern',
        {...panel('Window pattern', -55, 22, 1.72, 0.42, 0.42, 2, '#ccdeff'), kind: 'spot', pattern: 2, cone: 36, feather: 0.06},
    ],
    ['Amber rim', {...panel('Amber rim', -140, 22, 1.67, 0.31, 1.28, 0.62, '#ff9752'), kind: 'softbox'}],
    ['Blue rim', {...panel('Blue rim', 127, 29, 1.59, 0.25, 1.32, 0.86, '#619dff'), kind: 'softbox'}],
    ['Bounce', {...panel('Bounce', 13, 1, 1.7, 1.6, 0.63, -2.3, '#fff2e2'), kind: 'panel'}],
]

/** Gives the light a modifier. Its brightness on the subject stays when it becomes a spot, or stops being one. */
export function setModifier(lamp, index) {
    const [name, w, h, kind] = modifiers[index]
    const isSpot = kind === 'spot',
        wasSpot = lamp.kind === 'spot'
    if (isSpot !== wasSpot) {
        lamp.ev = Math.min(4, Math.max(-4, lamp.ev + Math.log2((lamp.w * lamp.h) / (w * h))))
        Object.assign(lamp, isSpot ? {pattern: 1, cone: 35, feather: 0.33} : {pattern: 0})
    }
    Object.assign(lamp, {w, h, kind})
    return name
}

/** The colour of a light of this temperature, as #rrggbb. */
export function colorOfKelvin(kelvin) {
    const t = kelvin / 100,
        byte = x =>
            Math.round(Math.min(255, Math.max(0, x)))
                .toString(16)
                .padStart(2, '0')
    return (
        '#' +
        byte(t < 66 ? 255 : 329.698 * (t - 60) ** -0.1332) +
        byte(t < 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755) +
        byte(t > 66 ? 255 : 138.52 * Math.log(t - 10) - 305.04)
    )
}

/** Draws what the light throws on a wall: its pattern, feather, offset and roll. Only when one of them changed. */
export function drawBeam(canvas, {pattern, cone, roll, shift, feather, color}) {
    const signature = [pattern, cone, roll, shift, feather, color].join()
    if (canvas.dataset.signature === signature) return
    canvas.dataset.signature = signature
    const ctx = canvas.getContext('2d'),
        n = canvas.width,
        pixels = ctx.createImageData(n, n)
    const tint = [1, 3, 5].map(j => parseInt(color.slice(j, j + 2), 16)),
        beam = {x: pattern, z: feather, w: shift}
    const scale = (2.7 / n) * Math.sqrt(40 / cone),
        cos = Math.cos((roll * Math.PI) / 180),
        sin = Math.sin((roll * Math.PI) / 180)
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const x = (i + 0.5 - n / 2) * scale,
                y = (n / 2 - j - 0.5) * scale
            const light = mask(x * cos + y * sin, y * cos - x * sin, beam) ** 0.55,
                k = 4 * (n * j + i)
            for (let c = 0; c < 3; c++) pixels.data[k + c] = 14 + (tint[c] - 14) * light
            pixels.data[k + 3] = 255
        }
    ctx.putImageData(pixels, 0, 0)
}
