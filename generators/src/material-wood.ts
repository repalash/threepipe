/**
 * Wood (material): growth rings around the tree's axis bent by noise, with fine grain along it: a board cut along the
 * trunk (the rings appear as flame shapes)
 */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {mapsMaterial} from './lib/material.js'
import {fbm, permutation} from './lib/noise.js'
import {mix, rgb, smoothstep, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'material-wood',
    label: 'Wood',
    output: 'material',
    version: '1',
    seed: 1,
    doc: 'A wooden board: growth rings bent by noise, fine grain along the board; it tiles along the board',
    params: {
        rings: {type: 'number', default: 12, min: 2, max: 48, step: 1, doc: 'Rings across the board'},
        distortion: {type: 'number', default: 0.6, min: 0, max: 2, step: 0.01, doc: 'How much the rings wander'},
        grain: {type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, doc: 'Fine grain along the board'},
        light: {type: 'color', default: '#c99a63', label: 'Early wood', group: 'look'},
        dark: {type: 'color', default: '#7a4a24', label: 'Late wood (rings)', group: 'look'},
        varnish: {type: 'number', default: 0.4, min: 0, max: 1, step: 0.01, doc: 'How glossy (varnished) it is', group: 'look'},
        size: {type: 'number', default: 1024, min: 256, max: 2048, step: 256, label: 'Pixels', group: 'detail'},
    },
    presets: {oak: {light: '#c99a63', dark: '#7a4a24'}, walnut: {light: '#7a5236', dark: '#3b2414', rings: 16}, pine: {light: '#e3c48f', dark: '#b27c3e', rings: 8, distortion: 0.9}},
    extras: {tags: ['material', 'wood', 'procedural']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, perm = permutation(seed)
    const light = rgb(params.light), dark = rgb(params.dark)
    const color = new Uint8Array(size * size * 4), roughness = new Float32Array(size * size), height = new Float32Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, v = (y + 0.5) / size, i = y * size + x
        // the board runs up (v); its rings are the distance across it from the axis, bent by noise stretched along it
        const bend = fbm('perlin', perm, seed, u * 3, v * 1, {octaves: 4, px: 3, py: 1}) - 0.5
        const r = (u + bend * params.distortion * 0.5) * params.rings
        const f = r - Math.floor(r)
        // late wood: a narrow dark band at the end of each year's ring
        const late = smoothstep(0.7, 0.95, f) * (1 - smoothstep(0.95, 1, f))
        const grain = fbm('value', perm, seed + 5, u * 160, v * 6, {octaves: 3, px: 160, py: 6})
        const t = Math.min(1, late * 0.85 + (grain - 0.5) * params.grain * 0.6 + 0.08)
        const c = mix(light, dark, Math.max(0, t))
        color[i * 4] = c[0]; color[i * 4 + 1] = c[1]; color[i * 4 + 2] = c[2]; color[i * 4 + 3] = 255
        height[i] = -late * 0.3 + grain * 0.1
        roughness[i] = (1 - params.varnish) * 0.75 + 0.15 + late * 0.05
    }
    return mapsMaterial(tp, {size, color, roughness, height, normalStrength: 2, name: 'Wood'})
}
