/**
 * A material of generated maps: colour (sRGB), roughness (in the green channel, where three.js reads it), and a normal
 * map from a height field; with `dispose` that frees them (the plugin calls it when a new build replaces this one).
 */
import type {GenerateResult} from 'threepipe'
import {dataTexture, normalImage, type Threepipe} from './pixels.js'

export interface MaterialMaps {
    size: number
    /** RGBA, sRGB */
    color: Uint8Array<ArrayBuffer>
    /** 0..1 per pixel */
    roughness: Float32Array
    /** 0..1 per pixel, for the normal map */
    height: Float32Array
    /** the height in pixels of a step from 0 to 1 (the normal map's depth) */
    normalStrength: number
    metalness?: number
    name: string
}

export function mapsMaterial(tp: Threepipe, maps: MaterialMaps): GenerateResult {
    const {size} = maps
    const rough = new Uint8Array(size * size * 4)
    for (let i = 0; i < size * size; i++) {
        rough[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, maps.roughness[i])) * 255)
        rough[i * 4 + 3] = 255
    }
    const map = dataTexture(tp, maps.color, size, true, maps.name + ' colour')
    const roughnessMap = dataTexture(tp, rough, size, false, maps.name + ' roughness')
    const normalMap = dataTexture(tp, normalImage(size, maps.height, maps.normalStrength), size, false, maps.name + ' normal')
    const material = new tp.PhysicalMaterial({name: maps.name, map, roughnessMap, normalMap, roughness: 1, metalness: maps.metalness ?? 0})
    return {material, dispose() { map.dispose(); roughnessMap.dispose(); normalMap.dispose() }}
}
