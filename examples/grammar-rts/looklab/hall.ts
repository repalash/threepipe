import * as T from 'threepipe'
import {type Material, Matrix4, Mesh, Object3D} from 'threepipe'
import {copyOf} from '../items/photos.js'
import {KIT} from '../keyart/kit.js'
import {dressMaterial, KIND, type Surface} from './style.js'

/** What a house of the kit is made by: its grammar builds it anew for any of these (metres; shares 0 … 1) */
export interface HouseLike {
    family: 'house' | 'hall'
    width: number
    depth: number
    floors: number
    /** of one floor */
    height: number
    /** of the roof, over the walls */
    rise: number
    wealth: number
    /** years */
    age: number
    condition: string
    /** how far it is built: 1 all of it */
    progress: number
    /** another one like it: other windows, chimneys, small things */
    seed: number
}
/** threepipe as the kit gets it: its photos are the small copies that come with the game (items/photos.ts) */
class Copies extends T.TextureLoader { override async loadAsync(url: string, onProgress?: (e: ProgressEvent) => void) { return super.loadAsync(await copyOf(url), onProgress) } }
const OURS = {...T, TextureLoader: Copies}
const SURFACES: Record<string, Surface> = {
    lime: {kind: KIND.plaster, clean: '#f3e6cc'}, thatch: {kind: KIND.thatch}, oak: {kind: KIND.painted, clean: '#ae8062'}, stone: {kind: KIND.painted, clean: '#b3aab4'}, brick: {kind: KIND.painted, clean: '#cc7a5c'},
    slate: {kind: KIND.painted, clean: '#7d84a0'}, paint: {kind: KIND.painted, accent: '#f27f66'}, iron: {kind: KIND.painted, clean: '#6a6e74'}, Glass: {kind: KIND.glass},
}
/** the kit's materials are one set for all that it builds: dressed once */
const dressed = new WeakSet<object>()

/** The kit and its photos, asked for before the first house is: they come while the page does other things */
export const kitSoon = () => { void import(/* @vite-ignore */ KIT + 'building.js').then(async kit => kit.generateBatch({provided: {threepipe: OURS}, mobile: true, buildings: []})).catch(() => { /* (nothing was to be built; what fails is said when a house is) */ }) }

/** A house by the building kit's grammar, dressed as the cottage scene is (looklab/scene.ts); its door to -z, about 0, 0 */
export async function house(like: HouseLike): Promise<Object3D> {
    const {seed, ...params} = like, kit = await import(/* @vite-ignore */ KIT + 'building.js')
    // (`mobile`: its photos at 1024, 6 MB of them in place of 22; the same look, there much sooner)
    const {object} = await kit.generateBatch({provided: {threepipe: OURS}, mobile: true, buildings: [{params: {...params, lod: 3, era: 1500, owner: '#3f74d6'}, seed, matrix: new Matrix4()}]})
    object.traverse((c: any) => {
        if (!c.isMesh) return
        c.castShadow = c.receiveShadow = true
        if (dressed.has(c.material)) return
        dressed.add(c.material)
        for (const map of [c.material.map, c.material.normalMap, c.material.roughnessMap]) if (map) map.anisotropy = 6
        if (c.material.name === 'iron') c.material.metalness = 0.1
        dressMaterial(c.material, SURFACES[c.material.name] ?? {kind: KIND.plain})
    })
    return object
}

/** The hall taken apart by where its triangles are and what they are of: what each part of the town centre is */
export type HallPart = 'wall' | 'roof' | 'window' | 'door' | 'chimney' | 'tower' | 'base'
export function hallParts(o: Object3D, like: HouseLike): Record<HallPart | 'oneWindow', Object3D> {
    // the top of the walls, the ridge, half its width and depth
    const top = 0.55 + like.height * like.floors, ridge = top + like.rise, W = like.width / 2, D = like.depth / 2
    const meshes: Mesh[] = [], out = Object.fromEntries((['wall', 'roof', 'window', 'door', 'chimney', 'tower', 'base', 'oneWindow'] as const).map(k => [k, new Object3D()])) as Record<HallPart | 'oneWindow', Object3D>
    o.traverse(c => { if ((c as Mesh).isMesh && (c as any).isBatchedMesh) meshes.push(c as Mesh) })
    const each = (m: Mesh, f: (x: number, y: number, z: number, a: number, b: number, c: number) => void) => {
        const p = m.geometry.attributes.position, ix = m.geometry.index, r = (m as any)._drawRanges[(m as any)._drawInfo[0].geometryIndex] as {start: number, count: number}, at = (i: number) => ix ? ix.getX(i) : i
        for (let i = r.start; i < r.start + r.count; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); f((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3, a, b, c) }
    }
    // the windows: the panes, gathered, and what is about them
    const panes: {x0: number, x1: number, y0: number, y1: number, z0: number, z1: number}[] = []
    for (const m of meshes) if ((m.material as Material).name === 'Glass') each(m, (x, y, z) => {
        const w = panes.find(q => x > q.x0 - 0.7 && x < q.x1 + 0.7 && y > q.y0 - 0.7 && y < q.y1 + 0.7 && z > q.z0 - 0.7 && z < q.z1 + 0.7)
        if (w) { w.x0 = Math.min(w.x0, x); w.x1 = Math.max(w.x1, x); w.y0 = Math.min(w.y0, y); w.y1 = Math.max(w.y1, y); w.z0 = Math.min(w.z0, z); w.z1 = Math.max(w.z1, z) } else panes.push({x0: x, x1: x, y0: y, y1: y, z0: z, z1: z})
    })
    // (whole triangles only: a long beam that runs by is the wall's)
    type Corners = [number, number, number][]
    const at = (q: typeof panes[number], c: Corners) => c.every(([x, y, z]) => x > q.x0 - 0.85 && x < q.x1 + 0.85 && y > q.y0 - 0.7 && y < q.y1 + 0.6 && z > q.z0 - 0.85 && z < q.z1 + 0.85)
    const first = panes.find(q => q.z1 < -D + 0.6 && q.x0 > 0.9 && q.y1 < like.height + 0.6)
    // (its own shutters, not those of the next one)
    const next = first ? Math.min(...panes.filter(q => q !== first && Math.abs(q.z0 - first.z0) < 0.3 && Math.abs(q.y0 - first.y0) < 0.5).map(q => Math.max(q.x0 - first.x1, first.x0 - q.x1)), 9) : 9, aside = Math.min(0.85, next / 2)
    const firsts = (c: Corners) => !!first && at(first, c) && c.every(([x]) => x > first.x0 - aside && x < first.x1 + aside)
    const which = (name: string, x: number, y: number, z: number, c: Corners): HallPart => {
        if (name === 'Glass') return 'window'
        if (name === 'brick' || name === 'stone' && y > top + 0.6 && !(Math.abs(x) < 2.1 && Math.abs(z) < 2.1)) return 'chimney'
        if (Math.abs(x) < 2.1 && Math.abs(z) < 2.1 && (name === 'slate' ? y > ridge + 0.1 : y > ridge - 4 && y > top + 0.3)) return 'tower'
        if (name === 'slate' || name === 'oak' && c.every(v => v[1] > top - 1.7) && Math.abs(x) > W + 0.1) return 'roof'
        if (name === 'stone') return y < 1 ? 'base' : 'window'
        if (name === 'lime') return 'wall'
        const window = panes.some(q => at(q, c))
        if (!window && c.every(v => v[2] < -D + 0.2 && Math.abs(v[0]) < 0.95 && v[1] < 3.7)) return 'door'
        if (name === 'paint') return 'window'
        // (the frames and the hinges of the shutters stand out before the wall's own timbers)
        return window && (name === 'iron' || Math.abs(z) > D + 0.05 || Math.abs(x) > W + 0.05) ? 'window' : name === 'iron' && y > top + 0.5 ? 'chimney' : 'wall'
    }
    for (const m of meshes) {
        const name = (m.material as Material).name, sets: Partial<Record<HallPart | 'oneWindow', number[]>> = {}
        const p = m.geometry.attributes.position
        each(m, (x, y, z, a, b, c) => {
            const corners = [a, b, c].map(i => [p.getX(i), p.getY(i), p.getZ(i)] as [number, number, number]), k = which(name, x, y, z, corners)
            ;(sets[k] ??= []).push(a, b, c)
            if (k === 'window' && firsts(corners)) (sets.oneWindow ??= []).push(a, b, c)
        })
        for (const [k, ix] of Object.entries(sets) as [HallPart | 'oneWindow', number[]][]) {
            const g = m.geometry.clone()
            g.setIndex(ix)
            const own = new Mesh(g.toNonIndexed(), m.material)
            g.dispose()
            own.name = name
            own.castShadow = own.receiveShadow = true
            out[k].add(own)
        }
    }
    return out
}
