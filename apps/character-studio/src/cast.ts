import {type FaceRecipe, randomFace} from '@threepipe/plugin-character-creator'

export interface Actor {name: string, recipe: FaceRecipe, picture?: string}

/** Pictures of the people below, and of the four stages, made with this studio */
export const PICTURES = 'https://files.threepipe.org/a/2d70ed2297089570/'
const actor = (name: string, recipe: FaceRecipe): Actor => ({name, recipe, picture: `${PICTURES}${name.toLowerCase()}.jpg`})

/** People to start from. All of them are invented */
export const CAST: Actor[] = [
    actor('Imani', {
        seed: 7, feminine: 1, ancestry: [0, 0.1, 0.05, 1], variety: 1.1, age: 29, neck: 0.35, shape: {lips: 0.9, cheekbones: 1.1, jawWidth: -0.3, noseWidth: 0.1}, lines: {forehead: 0},
        eyes: {color: 'dark', veins: 0.3, yellow: 0.06, white: 0.75, shine: 0.7, lashes: {amount: 2, length: 0.9, curl: 0.9}}, skin: {melanin: 1.05, blood: 0.2, clear: 0.7, lips: 0.4, moles: 5},
        hair: {amount: 2, length: 27, sides: 21, coils: 6.5, color: 'platinum', comb: 'back'}, brows: {color: 'black', amount: 1.4, width: 1.05}, top: {style: 'funnel', material: 'leather', color: '#0b0b0c'}, jewelry: {cuff: 'left', metal: 'silver'},
    }),
    actor('Mateo', merge(randomFace(41, {variety: 1.6, age: 34, feminine: 0, ancestry: [1, 0, 0.6, 0.1]}), {hair: {amount: 1, length: 42, sides: 16, curls: 0.35, color: 'black', comb: 'back'}, beard: {amount: 0.55, length: 5}, top: {style: 'crew', material: 'cotton', color: '#1c2226'}})),
    actor('Yuna', merge(randomFace(18, {variety: 1.6, age: 26, feminine: 1, ancestry: [0, 1, 0.1, 0]}), {hair: {amount: 1, length: 230, sides: 230, curls: 0.05, color: 'black', comb: 'parted', volume: 0.35}, top: {style: 'funnel', material: 'cotton', color: '#26282b'}})),
    actor('Elias', merge(randomFace(77, {variety: 1.6, age: 71, feminine: 0, ancestry: [0.2, 0, 1, 0]}), {hair: {amount: 0.8, length: 26, sides: 12, grey: 0.95, comb: 'left'}, beard: {amount: 0.8, length: 9, grey: 1}, top: {style: 'crew', material: 'cotton', color: '#23201d'}})),
    actor('Freya', merge(randomFace(52, {variety: 1.6, age: 38, feminine: 1, ancestry: [0, 0, 1, 0]}), {hair: {amount: 1, length: 190, sides: 190, curls: 0.4, color: 'ginger', comb: 'left', volume: 0.6}, skin: {freckles: 0.7}, top: {style: 'crew', material: 'leather', color: '#3a2219'}})),
    actor('Kofi', merge(randomFace(33, {variety: 1.6, age: 45, feminine: 0, ancestry: [0, 0, 0, 1]}), {hair: {amount: 1, length: 4, sides: 2, color: 'black'}, beard: {amount: 0.7, length: 3}, top: {style: 'funnel', material: 'cotton', color: '#101014'}})),
]
function merge(a: any, b: any): any {
    const out = {...a}
    for (const [k, v] of Object.entries<any>(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(out[k] ?? {}, v) : v
    return out
}
