import {ACESFilmicToneMapping, type Color, SSAOPlugin, type ThreeViewer, TonemapPlugin} from 'threepipe'
import {BloomPlugin} from '@threepipe/webgi-plugins'
import {dress} from '../board/dress.js'
import {lighten} from '../board/lighten.js'
import type {Lighting} from '../game.js'
import {curve} from '../looklab/picture.js'
import {STRENGTH, SUN} from '../looklab/style.js'
import {WarFog} from './fog.js'

// The game in its look (looklab/: a bright painted miniature by day): clean colours in place of photographed textures,
// blue-green meadows, pale walls, violet shade, a clear sun and sky, and mist where nobody has been. The shading is on
// every material (dress.ts says what each is); here is the light through the day and the picture's own settings.

/** colours [day, golden hour, night]; the intensities are factors of the day's ramps (game.ts `_light`) */
export const LOOK_LIGHT: Lighting = {
    sun: ['#fff3e2', '#ffb070', '#9db8ff'], sky: ['#b4c0ff', '#b9b4f4', '#7f97e0'], ground: ['#a89cd8', '#d99a9a', '#5f66b4'], haze: ['#bcd9f2', '#f3c3a4', '#3d5688'],
    sunIntensity: 0.84, fillIntensity: 1.75, envIntensity: 0.12, hazeDensity: 0.0022, exposure: 1.08, nightFill: 0.12,
}

export class Look {
    /** `texels`: no image of a material over so many pixels (a phone; 0: as they are). The look paints over them: 512 is plenty */
    constructor(viewer: ThreeViewer, quality: 'low' | 'medium' | 'high', texels = 0) {
        for (const s of Object.values(STRENGTH)) s.value = 1
        // (half of a town is seen from its shaded side: lighter than the lab's one lit cottage)
        STRENGTH.shade.value = 0.62
        WarFog.dress = m => { if (texels) lighten(m, texels); dress(m) }
        curve(viewer).value = 1
        Object.assign(viewer.getPlugin(TonemapPlugin)!, {toneMapping: ACESFilmicToneMapping, exposure: LOOK_LIGHT.exposure, saturation: 0.95, contrast: 1.04})
        const ssao = viewer.getPlugin(SSAOPlugin)?.pass
        if (ssao) Object.assign(ssao, {intensity: 0.3, occlusionWorldRadius: 1.1, falloff: 1.3})
        const bloom = viewer.getPlugin(BloomPlugin)
        if (bloom) {
            bloom.enabled = quality === 'high'
            Object.assign(bloom.pass, {intensity: 0.14, threshold: 0.98})
        }
    }

    /** The sun as it is now: the shading tells sunlit from shaded by it */
    sun(color: Color, intensity: number) {
        SUN.value = (color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722) * intensity
    }
}
