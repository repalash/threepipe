import {LinearSRGBColorSpace, PhysicalMaterial, RepeatWrapping, SRGBColorSpace, ThreeViewer, Texture} from 'threepipe'
import {asset} from './assets.js'

/** Poly Haven texture maps (CC0) for props on their own UVs, loaded once per file (through the hosted copy). */
const PH_TEX = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg'
const texCache = new Map<string, Promise<Texture | undefined>>()
/** A Poly Haven texture map (1k), repeat wrapping. */
export function phTexture(viewer: ThreeViewer, id: string, kind: 'diff' | 'nor_gl' | 'rough' | 'arm', res = '1k') {
    const url = `${PH_TEX}/${res}/${id}/${id}_${kind}_${res}.jpg`
    let p = texCache.get(url)
    if (!p) {
        p = viewer.load<any>(asset(url)).then((t: any) => {
            if (!t) return undefined
            t.wrapS = t.wrapT = RepeatWrapping
            t.colorSpace = kind === 'diff' ? SRGBColorSpace : LinearSRGBColorSpace
            t.anisotropy = 8
            t.needsUpdate = true
            return t as Texture
        }).catch(() => undefined)
        texCache.set(url, p)
    }
    return p
}


/** A PhysicalMaterial from a Poly Haven texture set (map, GL normal, roughness), on UVs in the texture's tile. */
export async function phMaterial(viewer: ThreeViewer, id: string, o: {tint?: [number, number, number], normal?: number, name?: string} = {}) {
    const m = new PhysicalMaterial({roughness: 1, metalness: 0})
    m.name = o.name ?? id
    if (o.tint) m.color.setRGB(...o.tint)
    const [map, nor, rough] = await Promise.all([phTexture(viewer, id, 'diff'), phTexture(viewer, id, 'nor_gl'), phTexture(viewer, id, 'rough')])
    if (map) m.map = map
    if (nor) { m.normalMap = nor; m.normalScale.set(o.normal ?? 1, o.normal ?? 1) }
    if (rough) m.roughnessMap = rough
    m.setDirty?.()
    return m
}
