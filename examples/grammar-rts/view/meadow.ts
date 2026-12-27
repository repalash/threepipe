import {
    BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, type ITexture, type MaterialExtension, Matrix4, PhysicalMaterial, Quaternion,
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

/** The flowers: the meadow's sway, and each clump's column of the atlas (no pale-fringe thinning: white petals) */
const FLOWER_EXTENSION: MaterialExtension = {
    extraUniforms: SWAY,
    parsVertexSnippet: 'uniform float meadowTime;\nattribute float aFlower;',
    shaderExtender: (shader: {vertexShader: string}) => {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
    float flowerPhase = meadowTime * 1.5 + instanceMatrix[3].x * 0.64 + instanceMatrix[3].z * 0.73;
    transformed.x += 0.05 * sin(flowerPhase) * position.y * position.y;
#endif`).replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
    vMapUv.x += aFlower / 3.0;
#endif`)
    },
    computeCacheKey: 'rts-flowers-1',
    isCompatible: () => true,
}

/**
 * Wind in the trees (meadow.ts's sway, by the same clock: it stops while the match is paused): each tree bends with
 * the square of the height above its base, a slow sway and a quicker gust, one way across the map (turned into the
 * instance's own axes), its phase by its place. Trunks and crowns take the same bend, so they stay together
 */
export const TREE_WIND: MaterialExtension = {
    extraUniforms: SWAY,
    parsVertexSnippet: 'uniform float meadowTime;',
    shaderExtender: (shader: {vertexShader: string}) => {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
    {
        vec3 windBase = instanceMatrix[3].xyz;
        float windH = max(0.0, (instanceMatrix * vec4(transformed, 1.0)).y - windBase.y);
        float windPh = meadowTime * 0.85 + windBase.x * 0.21 + windBase.z * 0.17;
        float windS = 0.0016 * windH * windH * (0.75 + 0.25 * sin(meadowTime * 0.23 + windBase.x * 0.05));
        vec3 windW = vec3(0.8, 0.0, 0.6) * (sin(windPh) + 0.35 * sin(windPh * 2.7 + 1.1)) * windS;
        float windK = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
        transformed += transpose(mat3(instanceMatrix)) * windW / max(windK, 1e-6);
    }
#endif`)
    },
    computeCacheKey: 'rts-tree-wind-1',
    isCompatible: () => true,
}

/** A flower clump card (drawn here: stems and leaves, and blooms in one of three colours, a column of the atlas each) */
function flowerAtlas(): HTMLCanvasElement | undefined {
    if (typeof document === 'undefined') return undefined
    const c = document.createElement('canvas')
    c.width = 384
    c.height = 128
    const g = c.getContext('2d')!
    const blooms = [['#f4f1e6', '#e8c547'], ['#f0c93a', '#c98f1c'], ['#a77bc9', '#5b3a7a'], ['#c8402f', '#2a1a14']]
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    for (let col = 0; col < 3; col++) {
        const x0 = col * 128
        // stems and narrow leaves
        for (let k = 0; k < 16; k++) {
            const bx = x0 + 18 + rnd() * 92, top = 22 + rnd() * 60, lean = (rnd() - 0.5) * 22
            g.strokeStyle = ['#4c6b2c', '#5d7d34', '#3f5c25'][k % 3]
            g.lineWidth = 1.6 + rnd()
            g.beginPath(); g.moveTo(bx, 128); g.quadraticCurveTo(bx + lean * 0.3, (128 + top) / 2, bx + lean, top); g.stroke()
            if (k % 2) { g.beginPath(); g.moveTo(bx + lean * 0.15, 112); g.quadraticCurveTo(bx + lean * 0.6 + 8, 96, bx + lean + 12, 90 - rnd() * 10); g.stroke() }
            // a bloom at the top: petals round a centre (col 2 mixes violet and poppy red)
            const [petal, eye] = blooms[col === 2 && k % 3 === 0 ? 3 : col]
            const r = 3.2 + rnd() * 2.6
            g.fillStyle = petal
            for (let p = 0; p < 5; p++) { const a = p / 5 * Math.PI * 2 + k; g.beginPath(); g.ellipse(bx + lean + Math.cos(a) * r, top + Math.sin(a) * r * 0.8, r * 0.75, r * 0.5, a, 0, Math.PI * 2); g.fill() }
            g.fillStyle = eye
            g.beginPath(); g.arc(bx + lean, top, r * 0.45, 0, Math.PI * 2); g.fill()
        }
    }
    return c
}

/** A pebble: a squashed, jittered twenty-face stone (one shared geometry, scaled and turned per instance) */
function pebbleGeometry(): BufferGeometry {
    const g = new IcosahedronGeometry(0.5, 0)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
        const k = 0.8 + 0.4 * hash3(Math.round(pos.getX(i) * 100), Math.round(pos.getY(i) * 100), Math.round(pos.getZ(i) * 100))
        pos.setXYZ(i, pos.getX(i) * k, Math.max(-0.1, pos.getY(i) * k * 0.55), pos.getZ(i) * k)
    }
    g.computeVertexNormals()
    return g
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
    /** the meshes by kind (0 grass, 1 bloom, 2 flowers, 3 pebbles) */
    private _byKind: InstancedMesh[] = []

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
            this._byKind[i] = mesh
            root.add(mesh)
        })
        this._flowersAndPebbles(root, perm)
    }

    /**
     * Wild flowers in patches on the lush grass (a card clump of one of three colours: white and yellow, buttercups,
     * violets with poppies) and pebbles over the grass, meadow and bare ground (more on the dry and stony patches);
     * none near the starts, on resources or lots. Two more instanced meshes, no shadows cast
     */
    private _flowersAndPebbles(root: {add: (o: InstancedMesh) => void}, perm: Uint8Array | number[]) {
        const w = this._world, m = w.map
        const flowers: [number, number, number, number, number][] = [], pebbles: [number, number, number, number][] = []
        for (let tz = 1; tz < m.h - 1; tz++) for (let tx = 1; tx < m.w - 1; tx++) {
            const i = tz * m.w + tx, g = m.ground[i]
            if (w.nodeAt[i] > 0 || w.occupied[i] > 0) continue
            if (m.starts.some(s => Math.hypot(s.tx - tx, s.tz - tz) < 7)) continue
            const grassy = g === Ground.Grass || g === Ground.Meadow
            if (grassy) {
                // flower patches: a slow noise of its own, a clump or two a tile inside them
                const patch = perlin2(perm as any, tx / 6.5 + 31, tz / 6.5 + 17)
                if (patch > 0.32) for (let k = 0; k < (patch > 0.45 ? 2 : 1); k++) {
                    if (hash3(tx, tz, k + 51) > 0.8) continue
                    flowers.push([tx, tz, (tx + hash3(tx, tz, k + 52)) * TILE, (tz + hash3(tx, tz, k + 53)) * TILE, Math.floor(((perlin2(perm as any, tx / 17, tz / 17) + 1) * 1.5 + hash3(tx, tz, 54) * 0.6)) % 3])
                }
            }
            if (grassy || g === Ground.Sand) {
                const stony = perlin2(perm as any, tx / 5 + 3, tz / 5 + 9) + (g === Ground.Sand ? 0.25 : 0)
                if (stony > 0.15 && hash3(tx, tz, 61) < 0.55) pebbles.push([tx, tz, (tx + hash3(tx, tz, 62)) * TILE, (tz + hash3(tx, tz, 63)) * TILE])
                if (stony > 0.4 && hash3(tx, tz, 64) < 0.5) pebbles.push([tx, tz, (tx + hash3(tx, tz, 65)) * TILE, (tz + hash3(tx, tz, 66)) * TILE])
            }
        }
        const mat = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(), up = new Vector3(0, 1, 0)
        const atlas = flowerAtlas()
        if (atlas && flowers.length) {
            const map = new CanvasTexture(atlas)
            map.colorSpace = SRGBColorSpace
            map.userData.disposeOnIdle = false
            const material = new PhysicalMaterial({map, alphaTest: 0.5, side: 0, roughness: 0.9, metalness: 0})
            material.name = 'MeadowFlowers'
            ;(material as any).registerMaterialExtensions?.([FLOWER_EXTENSION])
            this._fog.apply(material)
            const geometry = crossed(0, 1 / 3)
            const col = new Float32Array(flowers.length)
            const mesh = new InstancedMesh(geometry, material, flowers.length)
            mesh.name = 'MeadowFlowers'
            mesh.castShadow = false
            mesh.receiveShadow = true
            mesh.userData.userSelectable = false
            flowers.forEach(([tx, tz, x, z, c], j) => {
                const size = 0.4 + hash3(tx, tz, j + 55) * 0.25
                q.setFromAxisAngle(up, hash3(tx, tz, j + 56) * Math.PI)
                mesh.setMatrixAt(j, mat.compose(p.set(x, heightAt(m, x, z) - 0.03, z), q, s.set(size * 1.2, size, size * 1.2)))
                col[j] = c
                this._note(tx, tz, 2, j)
            })
            geometry.setAttribute('aFlower', new InstancedBufferAttribute(col, 1))
            mesh.computeBoundingSphere()
            this.meshes.push(mesh)
            this._byKind[2] = mesh
            root.add(mesh)
        }
        if (pebbles.length) {
            const material = new PhysicalMaterial({color: '#ffffff', roughness: 0.92, metalness: 0})
            material.name = 'MeadowPebbles'
            this._fog.apply(material)
            const mesh = new InstancedMesh(pebbleGeometry(), material, pebbles.length)
            mesh.name = 'MeadowPebbles'
            mesh.castShadow = false
            mesh.receiveShadow = true
            mesh.userData.userSelectable = false
            const c = new Color(), greys = ['#8f897e', '#a39b8c', '#7d786f', '#988e7c']
            pebbles.forEach(([tx, tz, x, z], j) => {
                const size = 0.12 + hash3(tx, tz, j + 67) ** 2 * 0.35
                q.setFromAxisAngle(up, hash3(tx, tz, j + 68) * Math.PI * 2)
                mesh.setMatrixAt(j, mat.compose(p.set(x, heightAt(m, x, z) - size * 0.12, z), q, s.set(size, size, size * (0.7 + 0.5 * hash3(tx, tz, j + 69)))))
                mesh.setColorAt(j, c.set(greys[Math.floor(hash3(tx, tz, j + 70) * 4)]))
                this._note(tx, tz, 3, j)
            })
            mesh.computeBoundingSphere()
            this.meshes.push(mesh)
            this._byKind[3] = mesh
            root.add(mesh)
        }
    }

    private _note(tx: number, tz: number, kind: number, j: number) {
        const key = tz * this._world.map.w + tx
        let a = this._at.get(key)
        if (!a) this._at.set(key, a = [])
        a.push([kind, j])
    }

    /** A lot taken (a building placed): its tufts gone */
    clear(tx: number, tz: number, w: number, h: number) {
        const zero = new Matrix4().makeScale(0, 0, 0)
        const touched = new Set<InstancedMesh>()
        for (let z = tz - 1; z <= tz + h; z++) for (let x = tx - 1; x <= tx + w; x++) {
            const list = this._at.get(z * this._world.map.w + x)
            if (!list) continue
            for (const [i, j] of list) { const mesh = this._byKind[i]; if (mesh) { mesh.setMatrixAt(j, zero); touched.add(mesh) } }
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
        this._byKind.length = 0
    }
}
