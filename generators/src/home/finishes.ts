import type {PhysicalMaterial} from 'threepipe'
import type {Threepipe} from '../lib/pixels.js'
import type {Home, Pal} from './types.js'
import {surfaceKeys} from './resolver.js'
// sRGB base, roughness, metallic response, texture and opacity. Textured
// finishes use metre-scaled UVs where the building skin is a swept surface.
/** colour, roughness, metalness, the texture under it, opacity */
export const swatches:Record<string, [color:string, roughness:number, metalness:number, map?:string|null, opacity?:number]> = {
    straw:['#efce95', .94, 0, 'Thatch'], terracotta:['#da7751', .72, 0, 'Plaster'],
    shale:['#555d68', .59, .15, 'Stone'], larch:['#edbf89', .69, 0, 'Timber'],
    redCopper:['#d88756', .34, .77], patina:['#499b87', .49, .44],
    silver:['#98aabc', .32, .85], graphite:['#343c46', .39, .8],
    crystal:['#90b5b7', .08, .08, null, .15], celadon:['#84aa95', .29, .09],
    pearl:['#e3dbd2', .26, .58], prism:['#7bc1cf', .14, .27, null, .31],
    limestone:['#ece0c2', .86, 0, 'Stone'], stock:['#bd6b4f', .83, 0, 'Plaster'], chalk:['#fff4e4', .95, 0, 'Plaster'],
}
/** `colours`: others than theirs, by finish */
export function finishes(tp:Threepipe, pal:Pal, colours:Record<string, string> = {}){
    const result:Record<string, PhysicalMaterial> = {}
    for (const [name, [hex, roughness, metalness, map, opacity = 1]] of Object.entries(swatches)){
        const tex = pal[map ?? '']?.map || null
        const m = new tp.PhysicalMaterial({color:new tp.Color().setStyle(colours[name] ?? hex, tp.SRGBColorSpace), roughness, metalness,
            transparent:opacity < 1, opacity, depthWrite:opacity === 1, side:tp.DoubleSide, map:tex,
            bumpMap:tex, bumpScale:tex ? .009 : 0, envMapIntensity:metalness > .3 ? 1.35 : 1})
        if (opacity < 1){m.envMapIntensity = .66;m.color.lerp(new tp.Color(0xe3caa4), .29)}
        if (name === 'prism'){m.iridescence = 1;m.iridescenceIOR = 1.65;m.iridescenceThicknessRange = [180, 610]}
        if (['crystal', 'celadon', 'pearl'].includes(name)){m.clearcoat = .63;m.clearcoatRoughness = .19}
        if (tex)m.color.multiplyScalar(map === 'Stone' ? 2.25 : map === 'Plaster' ? 1.49 : map === 'Timber' ? 2.37 : 1.17)
        m.name = 'Finish ' + name
        result[name] = m
    }
    return result
}
export function facade(p:Home){return surfaceKeys[p.skin] || ['', 'chalk', 'stock', 'limestone', 'crystal'][p.style]}
export function cover(p:Home){return surfaceKeys[p.finish] || ['', 'straw', 'shale', 'terracotta', 'pearl'][p.style]}
