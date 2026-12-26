import {
    BufferGeometry, Float32BufferAttribute, InstancedMesh, type ITexture, type MaterialExtension, Matrix4, PhysicalMaterial, Quaternion,
    SRGBColorSpace, type ThreeViewer, Vector3,
} from 'threepipe'
import {TILE} from '../sim/defs.js'
import {Ground, heightAt} from '../sim/map.js'
import {hash3, perlin2, permutation} from '../sim/rng.js'
import type {World} from '../sim/world.js'
import type {WarFog} from './fog.js'

// The meadow's ground cover: tufts of tall grass and flowering bushes on the grass, two crossed cards each, swaying a
// little, thickest where the ground is lush and away from the starts, none on lanes, sand, rock or water; a building
// placed over them clears its lot. Two instanced meshes (one a kind) over the whole map.
// The cards and the way they are drawn come from Palash's "Meadow" river port (port-wild.png's meadow grass and bloom,
// port-kit.js: the alpha test with the pale fringe thinned, the sway by the instance's place). MIT.

export const WILD = new URL('../textures/wild.png', import.meta.url).href

/** a card pair (crossed at right angles) of width 1 and height 1 standing on y = 0, on a half of the atlas */
function crossed(u0: number, u1: number): BufferGeometry {
    const p: number[] = [], uv: number[] = [], n: number[] = [], idx: number[] = []
    for (let k = 0; k < 2; k++) {
        const a = k * Math.PI / 2, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5
        const b = p.length / 3
        p.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 1, -cz)
        // (the atlas's lower half is the image: v 0..1 over it)
        uv.push(u0, 0, u1, 0, u1, 1, u0, 1)
        // lit from above (the cards' own normals make one side dark)
        for (let i = 0; i < 4; i++) n.push(0, 1, 0)
        // both windings (front faces only: a double-sided material turns the back face's normal down, and the cards'
        // backs went black under the sun)
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    return g
}

const SWAY = {meadowTime: {value: 0}}
export const MEADOW_EXTENSION: MaterialExtension = {
    extraUniforms: SWAY,
    parsVertexSnippet: 'uniform float meadowTime;',
    shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
    float meadowPhase = meadowTime * 1.3 + instanceMatrix[3].x * 0.64 + instanceMatrix[3].z * 0.73;
    transformed.x += 0.06 * sin(meadowPhase) * position.y * position.y;
    transformed.z += 0.04 * sin(meadowPhase * 0.7 + 1.3) * position.y * position.y;
#endif`)
        // a pale matte in partly covered texels: thinned before the alpha test, so tufts keep separate blades
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
    vec3 meadowRaw = texture2D(map, vMapUv).rgb;
    float meadowPale = smoothstep(0.26, 0.59, meadowRaw.b) * smoothstep(0.34, 0.69, meadowRaw.r);
    diffuseColor.a *= 1.0 - meadowPale * 0.81;
#endif`)
    },
    computeCacheKey: 'rts-meadow-1',
    isCompatible: () => true,
}

/**
 * A bush of crossed cards (the meadow's flowering bush, the atlas's right half): three card pairs turned 60° apart
 * and leaning out a little, in a unit box (x, z −0.5..0.5, y 0..1). The grammars' round "Crown" pieces of yards and
 * gardens are drawn with it (view/buildings.ts), as the Meadow port draws its shrubs
 */
export function bushGeometry(): BufferGeometry {
    const p: number[] = [], uv: number[] = [], n: number[] = [], idx: number[] = []
    for (let k = 0; k < 3; k++) {
        const a = k * Math.PI / 3, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5
        // a lean outward (the top wider than the base), alternate sides
        const lx = -Math.sin(a) * 0.12 * (k % 2 ? 1 : -1), lz = Math.cos(a) * 0.12 * (k % 2 ? 1 : -1)
        const b = p.length / 3
        p.push(-cx * 0.85, 0, -cz * 0.85, cx * 0.85, 0, cz * 0.85, cx + lx, 1, cz + lz, -cx + lx, 1, -cz + lz)
        uv.push(0.5, 0, 1, 0, 1, 1, 0.5, 1)
        for (let i = 0; i < 4; i++) n.push(0, 1, 0)
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
}

export class MeadowView {
    readonly meshes: InstancedMesh[] = []
    /** each tile's instances (kind, index), to clear a lot */
    private _at = new Map<number, [number, number][]>()

    constructor(private _viewer: ThreeViewer, private _world: World, private _fog: WarFog) {}

    async load(root: {add: (o: InstancedMesh) => void}) {
        const map = await this._viewer.load<ITexture>(WILD).catch(e => { console.warn('meadow: could not load', WILD, e); return undefined })
        if (!map) return
        map.colorSpace = SRGBColorSpace
        map.userData.disposeOnIdle = false
        const w = this._world, m = w.map
        const perm = permutation(m.seed + 404)
        // where: grass and meadow tiles, none near a start's hall or on a resource's tile
        const spots: [number, number, number, number][][] = [[], []]
        const starts = m.starts
        for (let tz = 1; tz < m.h - 1; tz++) for (let tx = 1; tx < m.w - 1; tx++) {
            const g = m.ground[tz * m.w + tx]
            if (g !== Ground.Grass && g !== Ground.Meadow) continue
            if (starts.some(s => Math.hypot(s.tx - tx, s.tz - tz) < 9)) continue
            if (w.nodeAt[tz * m.w + tx] > 0 || w.occupied[tz * m.w + tx] > 0) continue
            const lush = perlin2(perm, tx / 9, tz / 9) * 0.7 + perlin2(perm, tx / 3.1 + 7, tz / 3.1) * 0.3
            const n = lush > 0.3 ? 2 : lush > 0.08 ? 1 : 0
            for (let k = 0; k < n; k++) {
                const r = hash3(tx, tz, k + 11)
                if (r > 0.7) continue
                const kind = hash3(tx, tz, k + 31) < (lush > 0.3 ? 0.18 : 0.06) ? 1 : 0
                spots[kind].push([tx, tz, (tx + hash3(tx, tz, k + 1)) * TILE, (tz + hash3(tx, tz, k + 2)) * TILE])
            }
        }
        const kinds = [{u: [0.0, 0.5], h: 0.75, w: 1.0}, {u: [0.5, 1.0], h: 0.95, w: 1.05}]
        const mat = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(), up = new Vector3(0, 1, 0)
        kinds.forEach((k, i) => {
            const list = spots[i]
            if (!list.length) return
            // (a muted tint, as the port's: the cards' own colours are bright for a lawn seen from above)
            const material = new PhysicalMaterial({map, color: i ? '#e2e8cc' : '#d2dcb0', alphaTest: i ? 0.58 : 0.72, side: 0, roughness: 0.95, metalness: 0})
            material.name = i ? 'MeadowBloom' : 'MeadowGrass'
            ;(material as any).registerMaterialExtensions?.([MEADOW_EXTENSION])
            this._fog.apply(material)
            const mesh = new InstancedMesh(crossed(k.u[0], k.u[1]), material, list.length)
            mesh.name = material.name
            mesh.castShadow = false
            mesh.receiveShadow = true
            mesh.userData.userSelectable = false
            list.forEach(([tx, tz, x, z], j) => {
                const size = 0.7 + hash3(tx, tz, j + 5) * 0.6
                q.setFromAxisAngle(up, hash3(tx, tz, j + 6) * Math.PI)
                mat.compose(p.set(x, heightAt(m, x, z) - 0.04, z), q, s.set(k.w * size, k.h * size, k.w * size))
                mesh.setMatrixAt(j, mat)
                const key = tz * m.w + tx
                let a = this._at.get(key)
                if (!a) this._at.set(key, a = [])
                a.push([i, j])
            })
            mesh.instanceMatrix.needsUpdate = true
            mesh.computeBoundingSphere()
            this.meshes.push(mesh)
            root.add(mesh)
        })
    }

    /** A lot taken (a building placed): its tufts gone */
    clear(tx: number, tz: number, w: number, h: number) {
        const zero = new Matrix4().makeScale(0, 0, 0)
        const touched = new Set<InstancedMesh>()
        for (let z = tz - 1; z <= tz + h; z++) for (let x = tx - 1; x <= tx + w; x++) {
            const list = this._at.get(z * this._world.map.w + x)
            if (!list) continue
            for (const [i, j] of list) { const mesh = this.meshes[i]; if (mesh) { mesh.setMatrixAt(j, zero); touched.add(mesh) } }
            this._at.delete(z * this._world.map.w + x)
        }
        for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true
    }

    update(time: number) {
        SWAY.meadowTime.value = time
    }

    dispose() {
        for (const m of this.meshes) { m.removeFromParent(); m.geometry.dispose(); (m.material as PhysicalMaterial).dispose() }
        this.meshes.length = 0
    }
}
