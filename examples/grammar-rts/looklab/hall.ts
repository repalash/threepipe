import {type Material, Mesh, Object3D} from 'threepipe'
import {buildKit} from '../keyart/kit.js'
import type {Building, World} from '../sim/world.js'
import {dressMaterial, KIND, type Surface} from './style.js'

/** The town centre: the building kit's hall, dressed as the cottage is (looklab/scene.ts); its front to -z, about 0, 0 */
export async function hall(): Promise<Object3D> {
    const b = {id: 9, kind: 'building', type: 'hall', owner: 0, tx: 0, tz: 0, w: 8, h: 8, rot: 0, x: 0, z: 0, y: 0, done: true} as unknown as Building
    const kit = await buildKit({players: [{colour: 0}]} as unknown as World, [b])
    const surfaces: Record<string, Surface> = {
        lime: {kind: KIND.plaster, clean: '#f3e6cc'}, thatch: {kind: KIND.thatch}, oak: {kind: KIND.painted, clean: '#ae8062'}, stone: {kind: KIND.painted, clean: '#b3aab4'}, brick: {kind: KIND.painted, clean: '#cc7a5c'},
        slate: {kind: KIND.painted, clean: '#7d84a0'}, paint: {kind: KIND.painted, accent: '#f27f66'}, iron: {kind: KIND.painted, clean: '#6a6e74'}, Glass: {kind: KIND.glass},
    }
    kit.object.traverse((c: any) => { if (c.material?.name === 'iron') c.material.metalness = 0.1; if (c.material) dressMaterial(c.material, surfaces[c.material.name] ?? {kind: KIND.plain}) })
    return kit.object
}

/** The hall taken apart by where its triangles are and what they are of: what each part of the town centre is */
export type HallPart = 'wall' | 'roof' | 'window' | 'door' | 'chimney' | 'tower' | 'base'
export function hallParts(o: Object3D): Record<HallPart | 'oneWindow', Object3D> {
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
    const first = panes.find(q => q.z1 < -5.6 && q.x0 > 1 && q.y1 < 4)
    const which = (name: string, x: number, y: number, z: number, c: Corners): HallPart => {
        if (name === 'Glass') return 'window'
        if (name === 'brick' || name === 'stone' && y > 8.5 && Math.abs(x) > 3) return 'chimney'
        if (Math.abs(x) < 2.1 && Math.abs(z) < 2.1 && (name === 'slate' ? y > 13 : y > 9)) return 'tower'
        if (name === 'slate' || name === 'oak' && y > 6.2 && Math.abs(x) > 7) return 'roof'
        if (name === 'stone') return y < 1 ? 'base' : 'window'
        if (name === 'lime') return 'wall'
        const window = panes.some(q => at(q, c))
        if (!window && c.every(v => v[2] < -5.9 && Math.abs(v[0]) < 0.95 && v[1] < 3.7)) return 'door'
        if (name === 'paint') return 'window'
        // (the frames and the hinges of the shutters stand out before the wall's own timbers)
        return window && (name === 'iron' || Math.abs(z) > 6.13 || Math.abs(x) > 6.93) ? 'window' : name === 'iron' && y > 8 ? 'chimney' : 'wall'
    }
    for (const m of meshes) {
        const name = (m.material as Material).name, sets: Partial<Record<HallPart | 'oneWindow', number[]>> = {}
        const p = m.geometry.attributes.position
        each(m, (x, y, z, a, b, c) => {
            const corners = [a, b, c].map(i => [p.getX(i), p.getY(i), p.getZ(i)] as [number, number, number]), k = which(name, x, y, z, corners)
            ;(sets[k] ??= []).push(a, b, c)
            if (k === 'window' && first && at(first, corners)) (sets.oneWindow ??= []).push(a, b, c)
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
