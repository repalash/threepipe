import type {PhysicalMaterial} from 'threepipe'
import type {Threepipe} from '../lib/pixels.js'
import {FILES} from './files.js'
import type {Home, Pal} from './types.js'
// Four independent material regions packed into each atlas. Each map uses
// the full 0..1 geometry UV range, inset by a few pixels to avoid bleeds.
const banks = new WeakMap<object, Promise<Record<string, PhysicalMaterial>>>()
export async function decor(tp:Threepipe, p:Home, pal:Pal){
    if (!banks.has(tp)){
        const loader = new tp.TextureLoader()
        const job = Promise.all(['details', 'rooms'].map(name=>loader.loadAsync(FILES + name + '.png')))
            .then(([surface, room])=>{
                function quadrant(src, i){
                    const m = src.clone()
                    m.colorSpace = tp.SRGBColorSpace
                    m.anisotropy = 6
                    m.repeat.set(.485, .485)
                    m.offset.set(.0075 + .5 * (i % 2), .0075 + (i < 2 ? .5 : 0))
                    m.userData.disposeOnIdle = false
                    m.needsUpdate = true
                    return m
                }
                const bank:Record<string, PhysicalMaterial> = {}
                function add(key, params){
                    const m = new tp.PhysicalMaterial(params)
                    m.name = key
                    m.userData.disposeOnIdle = false
                    bank[key] = m
                }
                for (const [i, c] of ['joinery', 'flags', 'mosaic', 'linen'].entries()){
                    const map = quadrant(surface, i)
                    add(c, {map, bumpMap:map, bumpScale:i === 2 ? .006 : .013, roughness:[.62, .85, .29, .91][i], color:[0xe8dbd3, 0xc1baba, 0xeefeff, 0xfffbf5][i]})
                    const interior = quadrant(room, i)
                    add('room' + i, {map:interior, color:0x544535, emissive:0xffe8d2, emissiveMap:interior, emissiveIntensity:i === 0 ? 1.18 : .87, roughness:.24, metalness:.11, envMapIntensity:.25})
                }
                add('warm', {color:0xffce87, roughness:.38, emissive:0xff9e38, emissiveIntensity:1.85})
                add('waterline', {color:0x327169, roughness:.179, metalness:.16, transparent:true, opacity:.36, depthWrite:false, envMapIntensity:.58, side:tp.DoubleSide})
                add('still', {color:0x193d30, roughness:.25, metalness:.12, envMapIntensity:.49})
                add('slip', {color:0xfffcf4, roughness:.3, clearcoat:.45})
                add('throw', {color:0xb75c34, roughness:.85, map:bank.linen.map})
                add('velvet', {color:0x4b7972, roughness:.82, map:bank.linen.map})
                add('cushion', {color:0xfff4e2, roughness:.91, map:bank.linen.map, emissive:0x554333})
                add('lampwood', {color:0xad7960, roughness:.57, map:bank.joinery.map, emissive:0x482512})
                add('parquet', {map:bank.joinery.map, roughness:.57, color:0xc39878, emissive:0x482615})
                return bank
            })
        banks.set(tp, job)
        job.catch(()=>banks.delete(tp))
    }
    const mats = await banks.get(tp)!
    pal.decor = {...mats, interior:mats['room' + (p.style - 1)]}
    pal.Glass = pal.decor.interior
}
