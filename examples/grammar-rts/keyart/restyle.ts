import {Color, type ITexture, type Material, RepeatWrapping, SRGBColorSpace, NoColorSpace, TextureLoader, type Texture, Vector2} from 'threepipe'
import type {Game} from '../game.js'
import {heightAt} from '../sim/map.js'
import {GardenPlants, type MeadowMaterials} from './meadow.js'

// The key art's changes to what the game's own views draw: materials of the grammars' buildings, and nature.

const ASSETS = new URL('./assets/', import.meta.url).href
/**
 * Roof tiles: ambientCG Roofing Tiles 015 C (CC0, ambientcg.com/view?id=RoofingTiles015C: plain clay tiles, weathered
 * brown-grey with lichen), copied at 1K into keyart/assets (to list for a catalog copy on a/), for the palette's `Tile`
 * (Poly Haven clay_roof_tiles_02, whose orange read as toy-like). The transform (scale, turn) stays the palette's.
 */
export const TILES = {color: ASSETS + 'RoofingTiles015C_1K_Color.jpg', normal: ASSETS + 'RoofingTiles015C_1K_NormalGL.jpg', roughness: ASSETS + 'RoofingTiles015C_1K_Roughness.jpg'}

async function load(url: string, srgb: boolean): Promise<Texture> {
    const t = await new TextureLoader().loadAsync(url)
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = 8
    return t
}

/** The materials of the game's buildings by name (the palette's keys) */
function materials(game: Game): Map<string, Material[]> {
    const out = new Map<string, Material[]>()
    game.buildings.root.traverse((o: any) => {
        if (!o.material) return
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            const l = out.get(m.name) ?? []
            if (!l.includes(m)) l.push(m)
            out.set(m.name, l)
        }
    })
    return out
}

export async function restyleTiles(game: Game) {
    const [map, normal, rough] = await Promise.all([load(TILES.color, true), load(TILES.normal, false), load(TILES.roughness, false)])
    let n = 0
    for (const m of materials(game).get('Tile') ?? []) {
        const mm = m as any
        const old = mm.map as ITexture | null
        for (const t of [map, normal, rough]) {
            if (old) { t.repeat.copy(old.repeat); t.offset.copy(old.offset); t.rotation = old.rotation; t.center.copy(old.center ?? new Vector2()) }
            t.needsUpdate = true
        }
        mm.map = map
        mm.normalMap = normal
        mm.normalScale?.set(0.8, 0.8)
        mm.roughnessMap = rough
        mm.roughness = 1
        // the scan is already weathered: a warm grey tint, no extra fading
        mm.color = new Color().setStyle('#d8c8bc', 'srgb')
        mm.needsUpdate = true
        n++
    }
    return n
}

/** The berry thickets (treegen's elderberry, read as lettuce) drawn as the cottage editor's shrubs */
export function berriesAsShrubs(game: Game, mats: MeadowMaterials) {
    for (const m of game.nature.meshesOf('berry')) m.visible = false
    const plants = new GardenPlants(mats, 31)
    let n = 0
    const map = game.world.map
    for (const node of game.world.nodes.values()) {
        if (node.type !== 'berry') continue
        // a thicket: three to five shrubs round the node
        const k = 3 + (node.id % 3)
        for (let i = 0; i < k; i++) {
            const a = node.id * 1.7 + i * 2.3, r = i ? 0.7 + (i % 2) * 0.4 : 0
            const x = node.x + Math.cos(a) * r, z = node.z + Math.sin(a) * r
            plants.shrub(x, heightAt(map, x, z), z, 0.55 + ((node.id + i) % 4) * 0.06)
            n++
        }
    }
    plants.finish()
    return {root: plants.root, shrubs: n}
}
