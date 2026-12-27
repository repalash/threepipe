import {ACESFilmicToneMapping, AgXToneMapping, Color, type Material, NeutralToneMapping, type ToneMapping} from 'threepipe'
import type {Lighting} from '../game.js'

// The key art's grades: whole-picture styles over every shot (the light's colours, the sky, the tone curve, the
// albedos), switched live from the page's dropdown (?grade=…). A shot's own look (shots.ts: its time, depth of field,
// bloom at dusk) stays; a grade sets what it names over it. Palash picks one; it becomes the art direction.
//
// 1 filmic: the round-one look (ACES, a warm sun, haze in the sun's colour): the baseline.
// 2 vivid: high-key daylight (Khronos PBR Neutral, a near-white ~6000 K sun over a strong blue sky fill so the
//   shadows are light and cool, a clear-sky HDRI, more exposure, a thin haze in the sky's colour, a little more
//   saturation).
// 3 stylized: stylized realism (the Anno 1800 / Age of Empires IV look): vivid's light with cleaner, more saturated
//   albedos (greener grass, whiter plaster, warmer and less brown thatch), a touch of contrast, a subtle bloom.
// 4 painterly: bright and soft (AgX, soft cool shadows under a strong sky light, a warm sun, low contrast, high
//   saturation, very light occlusion, a pale gradient haze).

export interface Grade {
    id: string
    name: string
    toneMapping: ToneMapping
    /** over the shot's lighting (game.ts Lighting) */
    lighting?: Partial<Lighting>
    /** the environment map (null: the page's own, Venice sunset) */
    env?: string
    tonemap?: {saturation?: number, contrast?: number, exposure?: number}
    /** the occlusion's strength as a factor of the shot's */
    ao?: number
    bloom?: {intensity: number, threshold: number}
    /** the terrain's lawn tint and grade */
    lawn?: string
    grass?: {saturation: number, tint: [number, number, number]}
    /** albedo factors by material name (the kit's: lime, thatch, oak, stone, slate, brick; the grammars': Plaster …) */
    albedo?: Record<string, [number, number, number]>
}

const POLYHAVEN = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/'
/** Poly Haven, CC0 (the threepipe catalog links these files): a clear midday sky, and a soft low-contrast one */
const CLEAR_SKY = POLYHAVEN + 'kloofendal_43d_clear_puresky_1k.hdr'
const SOFT_SKY = POLYHAVEN + 'syferfontein_6d_clear_puresky_1k.hdr'

/** the sun's colour at ~6000 K, the same through the day's ramp (no golden hour at the shots' 30°) */
const WHITE_SUN: Lighting['sun'] = [0xfff2e6, 0xffe9d6, 0x96bcff]
const BLUE_SKY: Lighting['sky'] = [0x8fb8ff, 0x9cb8f0, 0x95b3df]

export const GRADES: Grade[] = [
    {id: 'filmic', name: '1 · Filmic warm (now)', toneMapping: ACESFilmicToneMapping},
    {id: 'vivid', name: '2 · High-key daylight', toneMapping: NeutralToneMapping, env: CLEAR_SKY,
        lighting: {sun: WHITE_SUN, sky: BLUE_SKY, ground: [0xb3bd98, 0xc9a37f, 0x777185], haze: [0xc4d8f2, 0xc9d6ec, 0x344d71],
            sunIntensity: 0.95, fillIntensity: 1.25, envIntensity: 0.55, hazeDensity: 0.0035, exposure: 1.25},
        tonemap: {saturation: 1.12, contrast: 1.0}, ao: 0.8, lawn: '#c9d8b8'},
    {id: 'stylized', name: '3 · Stylized realism', toneMapping: NeutralToneMapping, env: CLEAR_SKY,
        lighting: {sun: WHITE_SUN, sky: BLUE_SKY, ground: [0xb3bd98, 0xc9a37f, 0x777185], haze: [0xc4d8f2, 0xc9d6ec, 0x344d71],
            sunIntensity: 0.95, fillIntensity: 1.2, envIntensity: 0.55, hazeDensity: 0.003, exposure: 1.2},
        tonemap: {saturation: 1.18, contrast: 1.08}, ao: 0.9, bloom: {intensity: 0.12, threshold: 1.1},
        lawn: '#aacd9a', grass: {saturation: 1.08, tint: [0.86, 1.0, 0.82]},
        albedo: {
            lime: [1.1, 1.1, 1.18], Plaster: [1.1, 1.1, 1.18], PlasterWhite: [1.08, 1.08, 1.15], PlasterWorn: [1.1, 1.1, 1.16], PlasterGable: [1.1, 1.1, 1.16],
            thatch: [1.14, 1.06, 0.9], Reed: [1.14, 1.06, 0.9], oak: [1.0, 0.92, 0.85], Timber: [1.0, 0.92, 0.85],
            'Meadow blades': [0.95, 1.12, 0.8], 'Garden leaves': [0.95, 1.1, 0.8], Tile: [1.12, 0.92, 0.84],
        }},
    {id: 'painterly', name: '4 · Painterly bright', toneMapping: AgXToneMapping, env: SOFT_SKY,
        lighting: {sun: [0xffeccc, 0xffdcae, 0x96bcff], sky: [0x86b0ff, 0x93b0ee, 0x95b3df], ground: [0xa9c08e, 0xc9a37f, 0x777185],
            haze: [0xc8dcf4, 0xd0daee, 0x344d71], sunIntensity: 0.9, fillIntensity: 1.5, envIntensity: 0.65, hazeDensity: 0.0032, exposure: 1.18},
        tonemap: {saturation: 1.65, contrast: 0.97}, ao: 0.35, bloom: {intensity: 0.08, threshold: 1.2},
        lawn: '#c2dcaa', grass: {saturation: 1.2, tint: [0.96, 1.04, 0.88]},
        albedo: {lime: [1.06, 1.06, 1.12], Plaster: [1.06, 1.06, 1.12], thatch: [1.15, 1.06, 0.86], Reed: [1.15, 1.06, 0.86], 'Meadow blades': [0.95, 1.1, 0.85]}},
]

/** Albedo factors on materials, undone when the grade changes (each material's own colour kept on first touch) */
export class Albedos {
    private _own = new Map<Material, Color>()
    apply(materials: Iterable<Material>, factors: Record<string, [number, number, number]> | undefined) {
        for (const m of materials) {
            const mm = m as Material & {color?: Color, emissive?: Color}
            if (!mm.color) continue
            const f = factors?.[m.name]
            if (!this._own.has(m)) { if (!f) continue; this._own.set(m, mm.color.clone()) }
            mm.color.copy(this._own.get(m)!)
            if (f) mm.color.multiply(new Color(f[0], f[1], f[2]))
            ;(m as any).setDirty?.()
        }
    }
}
