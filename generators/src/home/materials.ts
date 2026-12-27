import type {Color, PhysicalMaterial, Texture} from 'threepipe'
import type {weatherExtension as Weather} from '../lib/grammar/index.js'
import type {Threepipe} from '../lib/pixels.js'
import {FILES} from './files.js'
import type {Pal} from './types.js'
// Reuse texture sources, but keep wear and tint local to a particular house.
const sets = new WeakMap<object, Promise<Record<string, Texture>>>()
const shared = new WeakMap<object, Map<string, PhysicalMaterial>>()
const files = 'https://files.threepipe.org/a/'
const sources = {
    wood: files + '9e545d3dff81db6b/rough_wood_diff_2k.jpg',
    rock: files + '97e6f932f45220c1/rock_boulder_dry_diff_2k.jpg',
    lime: files + '8923d564282fe863/white_plaster_02_diff_2k.jpg',
    straw: FILES + 'reeds.png',
    grass: FILES + 'clover.png',
}
async function maps(tp:Threepipe): Promise<Record<string, Texture>> {
    if (!sets.has(tp)) {
        const loader = new tp.TextureLoader()
        const pending = Promise.all(Object.entries(sources).map(async([name, url]) => {
            const t = await loader.loadAsync(url)
            t.colorSpace = tp.SRGBColorSpace
            t.wrapS = t.wrapT = tp.RepeatWrapping
            if (name === 'wood')t.rotation = Math.PI / 2
            t.anisotropy = 6
            t.repeat.setScalar(1 / ({wood:1.16, rock:1.25, lime:2.6, straw:1.72, grass:3.2} as Record<string, number>)[name])
            t.userData.disposeOnIdle = false
            return [name, t]
        })).then(Object.fromEntries)
        pending.catch(()=>sets.delete(tp))
        sets.set(tp, pending)
    }
    return sets.get(tp)!
}
export async function palette(tp:Threepipe, wear:number, weatherExtension:typeof Weather): Promise<Pal> {
    const tex = await maps(tp)
    if (!shared.has(tp))shared.set(tp, new Map())
    const common = shared.get(tp)!
    const color = (hex:string)=>new tp.Color().setStyle(hex, tp.SRGBColorSpace)
    const aged = (fresh:string, old:string)=>color(fresh).lerp(color(old), wear)
    const mat = (base:string|Color, map:string|null = null, opts:Record<string, any> = {}, weather?:Parameters<typeof Weather>[1]) => {
        const key = typeof base === 'string' ? JSON.stringify([base, map, opts.roughness, opts.metalness, opts.vertexColors, opts.emissive?.getHex(), weather]) : null
        if (key && common.has(key)) return common.get(key)!
        const m = new tp.PhysicalMaterial({color: typeof base === 'string' ? color(base) : base,
            map:map && tex[map] || null, roughness:.89, ...opts})
        if (weather) m.registerMaterialExtensions([weatherExtension(tp, weather)])
        if (key){ m.userData.disposeOnIdle = false; common.set(key, m) }
        return m
    }
    const oak = {grime:.42, edges:.43, vary:.38, varyScale:1.7}
    const masonry = {damp:.58, grime:.54, edges:.32, vary:.46}
    const straw = aged('#dac8aa', '#7d96b3')
    const reed = (tint:Color)=>mat(tint, 'straw', {bumpMap:tex.straw, bumpScale:.016}, {vary:.62, varyScale:1.6, edges:.12})
    const timber = mat('#debd9f', 'wood', {}, oak)
    const stone = mat('#eee5ce', 'rock', {}, masonry)
    const iron = mat('#473e33', null, {metalness:.65, roughness:.53})
    const p: Pal = {
        Timber:timber, Logs:timber, BarrelWood:mat('#dbc099', 'wood', {}, oak),
        Fence:mat('#f9e0bf', 'wood', {}, oak), Door:mat('#f9c28b', 'wood', {}, oak),
        Shutter:mat('#bac890', 'wood', {}, oak),
        Plaster:mat('#fff5df', 'lime', {bumpMap:tex.lime, bumpScale:.022}, {grime:.58, grimeHeight:1.55, vary:.22}),
        PlasterWorn:mat(aged('#f7eedb', '#d4bf9d'), 'lime', {bumpMap:tex.lime, bumpScale:.04}, {grime:.7, grimeHeight:1.8, vary:.34}),
        Stone:stone, WellStone:stone, ChimneyStone:mat('#d1c4b1', 'rock', {}, {soot:.8, sootFrom:.55, edges:.4, vary:.5}),
        Slate:mat('#655f56', 'rock'), Glass:mat('#334448', null, {roughness:.12, metalness:.26, envMapIntensity:1.55}),
        Thatch:reed(straw), ThatchOld:reed(straw.clone().multiplyScalar(.9)),
        Hay:mat('#f6d39a', 'straw'), Earth:mat('#896044', 'rock'), Water:mat('#36483e', null, {roughness:.04}),
        Crop:mat('#64953a'), Tuft:mat('#91a446'), TuftDry:mat('#bca453'),
        Frame:mat('#cca983', 'wood'), Iron:iron, Lead:mat('#5d5b56', null, {metalness:.38, roughness:.64}),
        Rope:mat('#bc9565'), Oak:mat('#876245'), Dark:mat('#211e19'),
        ReedEnds:mat(straw.clone().multiplyScalar(.72), 'straw', {side:tp.DoubleSide}),
        Paver:mat('#ead9be', 'rock'), Grass:mat('#cfbfa8', 'grass', {vertexColors:true}),
        Leaves:mat('#ffffff', null, {side:tp.DoubleSide, vertexColors:true, emissive:color('#41411a')}),
        Blades:mat('#ffffff', null, {side:tp.DoubleSide, vertexColors:true, emissive:color('#3f4118')}),
        Bloom:mat('#ffffff', null, {side:tp.DoubleSide, vertexColors:true, emissive:color('#61463e')}),
    }
    for (const [name, m] of Object.entries(p)) if (!m.name)m.name = name
    return p
}
